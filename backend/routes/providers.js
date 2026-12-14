import { getDb } from '../db.js';
import {
  ok, created, badRequest, notFound, forbidden, serverError,
  parseBody, sanitize, haversineDistance, createNotification
} from '../utils/helpers.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { parseMultipartData, saveUploadedFile, getBoundary } from '../utils/upload.js';

export async function handleProviders(req, res, pathname) {
  const path = pathname.replace('/api/providers', '');

  if (path === '' && req.method === 'GET') return listProviders(req, res);
  if (path === '/profile' && req.method === 'POST') return createProfile(req, res);
  if (path === '/profile' && req.method === 'PUT') return updateProfile(req, res);
  if (path === '/availability' && req.method === 'PUT') return updateAvailability(req, res);
  if (path === '/documents' && req.method === 'POST') return uploadDocuments(req, res);
  if (path === '/jobs' && req.method === 'GET') return getAvailableJobs(req, res);

  const matchId = path.match(/^\/(\d+)$/);
  if (matchId) {
    const id = parseInt(matchId[1]);
    if (req.method === 'GET') return getProviderById(req, res, id);
  }

  const matchReviews = path.match(/^\/(\d+)\/reviews$/);
  if (matchReviews) {
    const id = parseInt(matchReviews[1]);
    if (req.method === 'GET') return getProviderReviews(req, res, id);
  }

  badRequest(res, 'Provider route not found');
}

function listProviders(req, res) {
  try {
    const db = getDb();
    const url = new URL(req.url, 'http://localhost');
    const category = url.searchParams.get('category');
    const lat = parseFloat(url.searchParams.get('lat'));
    const lon = parseFloat(url.searchParams.get('lon'));
    const maxDist = parseFloat(url.searchParams.get('distance')) || 50;
    const minRating = parseFloat(url.searchParams.get('rating')) || 0;
    const search = url.searchParams.get('search') || '';

    let query = `
      SELECT p.*, u.full_name, u.email, u.phone, u.avatar, u.district,
             c.name as category_name, c.slug as category_slug
      FROM providers p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.verification_status = 'approved' AND u.account_status = 'active'
    `;
    const params = [];

    if (category) { query += ' AND c.slug = ?'; params.push(category); }
    if (minRating > 0) { query += ' AND p.average_rating >= ?'; params.push(minRating); }
    if (search) { query += ' AND (u.full_name LIKE ? OR p.main_trade LIKE ? OR p.skills LIKE ?)'; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }

    let providers = db.prepare(query).all(...params);

    if (!isNaN(lat) && !isNaN(lon)) {
      providers = providers
        .map(p => ({
          ...p,
          distance: p.latitude && p.longitude
            ? haversineDistance(lat, lon, p.latitude, p.longitude)
            : null
        }))
        .filter(p => p.distance === null || p.distance <= maxDist)
        .sort((a, b) => (a.distance ?? 999) - (b.distance ?? 999));
    }

    ok(res, { providers });
  } catch (e) {
    console.error('[Providers] List error:', e);
    serverError(res, 'Failed to fetch providers');
  }
}

function getProviderById(req, res, id) {
  try {
    const db = getDb();
    const provider = db.prepare(`
      SELECT p.*, u.full_name, u.email, u.phone, u.avatar, u.district,
             c.name as category_name, c.slug as category_slug
      FROM providers p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.id = ? AND p.verification_status = 'approved'
    `).get(id);

    if (!provider) return notFound(res, 'Provider not found');
    ok(res, { provider });
  } catch (e) {
    serverError(res, 'Failed to fetch provider');
  }
}

async function createProfile(req, res) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const body = await parseBody(req);
    const db = getDb();

    const existing = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
    if (existing) return badRequest(res, 'Provider profile already exists. Use PUT to update.');

    const { main_trade, category_id, skills, experience, hourly_rate, description, latitude, longitude, service_radius, work_address } = body;

    if (!main_trade) return badRequest(res, 'Main trade is required');

    db.prepare(`INSERT INTO providers (user_id, main_trade, category_id, skills, experience, hourly_rate, description, latitude, longitude, service_radius, work_address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(user.id, sanitize(main_trade), category_id || null, sanitize(skills || ''),
        parseInt(experience) || 0, parseFloat(hourly_rate) || 0, sanitize(description || ''),
        parseFloat(latitude) || null, parseFloat(longitude) || null,
        parseInt(service_radius) || 10, sanitize(work_address || ''));

    if (user.role === 'customer') {
      db.prepare("UPDATE users SET role = 'both' WHERE id = ?").run(user.id);
    }

    createNotification(db, user.id, 'Provider Profile Created', 'Your provider profile has been submitted for verification. We will review it shortly.', 'info');

    created(res, {}, 'Provider profile created. Pending admin verification.');
  } catch (e) {
    console.error('[Providers] Create profile error:', e);
    serverError(res, 'Failed to create provider profile');
  }
}

async function updateProfile(req, res) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const body = await parseBody(req);
    const db = getDb();

    const provider = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
    if (!provider) return notFound(res, 'Provider profile not found');

    const { main_trade, category_id, skills, experience, hourly_rate, description, latitude, longitude, service_radius, work_address } = body;

    db.prepare(`UPDATE providers SET
      main_trade=COALESCE(?,main_trade), category_id=COALESCE(?,category_id),
      skills=COALESCE(?,skills), experience=COALESCE(?,experience),
      hourly_rate=COALESCE(?,hourly_rate), description=COALESCE(?,description),
      latitude=COALESCE(?,latitude), longitude=COALESCE(?,longitude),
      service_radius=COALESCE(?,service_radius), work_address=COALESCE(?,work_address),
      updated_at=datetime('now') WHERE user_id=?`)
      .run(main_trade, category_id, skills, experience != null ? parseInt(experience) : null,
        hourly_rate != null ? parseFloat(hourly_rate) : null, description,
        latitude != null ? parseFloat(latitude) : null, longitude != null ? parseFloat(longitude) : null,
        service_radius != null ? parseInt(service_radius) : null, work_address, user.id);

    ok(res, {}, 'Profile updated');
  } catch (e) {
    serverError(res, 'Failed to update profile');
  }
}

async function updateAvailability(req, res) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const body = await parseBody(req);
    const db = getDb();
    db.prepare('UPDATE providers SET availability = ? WHERE user_id = ?').run(body.availability ? 1 : 0, user.id);
    ok(res, {}, 'Availability updated');
  } catch (e) {
    serverError(res, 'Failed to update availability');
  }
}

async function uploadDocuments(req, res) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    const provider = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
    if (!provider) return notFound(res, 'Provider profile not found');

    const boundary = getBoundary(req.headers['content-type']);
    if (!boundary) return badRequest(res, 'Invalid multipart request');

    const { parseMultipart } = await import('../utils/helpers.js');
    const rawBuffer = await parseMultipart(req);
    const { files, fields } = parseMultipartData(rawBuffer, boundary);

    const saved = [];
    for (const file of files) {
      const filePath = saveUploadedFile(file, 'documents');
      const docType = fields.document_type || file.fieldName || 'id_proof';
      db.prepare('INSERT INTO provider_documents (provider_id, document_type, file_path) VALUES (?, ?, ?)').run(provider.id, docType, filePath);
      saved.push(filePath);
    }

    ok(res, { files: saved }, 'Documents uploaded successfully');
  } catch (e) {
    console.error('[Providers] Upload docs error:', e);
    serverError(res, e.message || 'Failed to upload documents');
  }
}

function getAvailableJobs(req, res) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    const provider = db.prepare('SELECT * FROM providers WHERE user_id = ?').get(user.id);
    if (!provider) return notFound(res, 'Provider profile not found');
    if (provider.verification_status !== 'approved') return forbidden(res, 'Your profile is not yet approved');

    const openRequests = db.prepare(`
      SELECT r.*, c.name as category_name, c.slug as category_slug,
             u.full_name as customer_name, u.district as customer_district
      FROM requests r
      JOIN categories c ON c.id = r.category_id
      JOIN users u ON u.id = r.customer_id
      WHERE r.status = 'pending' AND r.provider_id IS NULL
      ORDER BY r.created_at DESC
    `).all();

    const eligible = openRequests
      .filter(req => {
        if (provider.category_id && req.category_id !== provider.category_id) return false;
        if (!provider.availability) return false;
        if (provider.latitude && provider.longitude && req.latitude && req.longitude) {
          const dist = haversineDistance(provider.latitude, provider.longitude, req.latitude, req.longitude);
          if (dist > (provider.service_radius || 10)) return false;
          req.distance = Math.round(dist * 10) / 10;
        }
        return true;
      })
      .sort((a, b) => (a.distance ?? 999) - (b.distance ?? 999));

    ok(res, { jobs: eligible });
  } catch (e) {
    console.error('[Providers] Get jobs error:', e);
    serverError(res, 'Failed to fetch available jobs');
  }
}

function getProviderReviews(req, res, id) {
  try {
    const db = getDb();
    const reviews = db.prepare(`
      SELECT rv.*, u.full_name as customer_name, u.avatar as customer_avatar,
             r.ticket_reference, r.title as job_title
      FROM reviews rv
      JOIN users u ON u.id = rv.customer_id
      JOIN requests r ON r.id = rv.request_id
      WHERE rv.provider_id = ? AND rv.is_moderated = 0
      ORDER BY rv.created_at DESC
    `).all(id);

    ok(res, { reviews });
  } catch (e) {
    serverError(res, 'Failed to fetch reviews');
  }
}
