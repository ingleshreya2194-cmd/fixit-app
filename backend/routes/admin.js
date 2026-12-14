import { getDb } from '../db.js';
import {
  ok, badRequest, notFound, serverError, parseBody, createNotification
} from '../utils/helpers.js';
import { requireAdmin } from '../middleware/auth.js';

export async function handleAdmin(req, res, pathname) {
  const path = pathname.replace('/api/admin', '');

  if (path === '/dashboard' && req.method === 'GET') return getDashboard(req, res);
  if (path === '/analytics' && req.method === 'GET') return getAnalytics(req, res);
  if (path === '/users' && req.method === 'GET') return getUsers(req, res);
  if (path === '/providers' && req.method === 'GET') return getProviders(req, res);
  if (path === '/requests' && req.method === 'GET') return getRequests(req, res);
  if (path === '/disputes' && req.method === 'GET') return getDisputes(req, res);
  if (path === '/reviews' && req.method === 'GET') return getReviews(req, res);

  const matchUserStatus = path.match(/^\/users\/(\d+)\/status$/);
  if (matchUserStatus && req.method === 'PUT') return updateUserStatus(req, res, parseInt(matchUserStatus[1]));

  const matchProviderVerify = path.match(/^\/providers\/(\d+)\/verification$/);
  if (matchProviderVerify && req.method === 'PUT') return updateProviderVerification(req, res, parseInt(matchProviderVerify[1]));

  const matchProviderDocs = path.match(/^\/providers\/(\d+)\/documents$/);
  if (matchProviderDocs && req.method === 'GET') return getProviderDocuments(req, res, parseInt(matchProviderDocs[1]));

  const matchDisputeResolve = path.match(/^\/disputes\/(\d+)\/resolve$/);
  if (matchDisputeResolve && req.method === 'POST') return resolveDispute(req, res, parseInt(matchDisputeResolve[1]));

  const matchReviewModerate = path.match(/^\/reviews\/(\d+)\/moderate$/);
  if (matchReviewModerate && req.method === 'PUT') return moderateReview(req, res, parseInt(matchReviewModerate[1]));

  badRequest(res, 'Admin route not found');
}

function getDashboard(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const db = getDb();

    const stats = {
      total_users: db.prepare("SELECT COUNT(*) as c FROM users WHERE role != 'admin'").get().c,
      total_customers: db.prepare("SELECT COUNT(*) as c FROM users WHERE role IN ('customer','both')").get().c,
      total_providers: db.prepare("SELECT COUNT(*) as c FROM providers").get().c,
      approved_providers: db.prepare("SELECT COUNT(*) as c FROM providers WHERE verification_status = 'approved'").get().c,
      pending_verifications: db.prepare("SELECT COUNT(*) as c FROM providers WHERE verification_status = 'pending'").get().c,
      total_tickets: db.prepare("SELECT COUNT(*) as c FROM requests").get().c,
      pending_tickets: db.prepare("SELECT COUNT(*) as c FROM requests WHERE status = 'pending'").get().c,
      accepted_tickets: db.prepare("SELECT COUNT(*) as c FROM requests WHERE status = 'accepted'").get().c,
      in_progress_tickets: db.prepare("SELECT COUNT(*) as c FROM requests WHERE status = 'in_progress'").get().c,
      completed_tickets: db.prepare("SELECT COUNT(*) as c FROM requests WHERE status = 'completed'").get().c,
      total_reviews: db.prepare("SELECT COUNT(*) as c FROM reviews").get().c,
      open_disputes: db.prepare("SELECT COUNT(*) as c FROM disputes WHERE status = 'open'").get().c
    };

    const recent_tickets = db.prepare(`
      SELECT r.ticket_reference, r.title, r.status, r.created_at,
             u.full_name as customer_name, c.name as category_name
      FROM requests r JOIN users u ON u.id = r.customer_id JOIN categories c ON c.id = r.category_id
      ORDER BY r.created_at DESC LIMIT 10
    `).all();

    const pending_providers = db.prepare(`
      SELECT p.id, p.main_trade, p.verification_status, p.created_at,
             u.full_name, u.email
      FROM providers p JOIN users u ON u.id = p.user_id
      WHERE p.verification_status = 'pending'
      ORDER BY p.created_at ASC LIMIT 10
    `).all();

    ok(res, { stats, recent_tickets, pending_providers });
  } catch (e) {
    console.error('[Admin] Dashboard error:', e);
    serverError(res, 'Failed to fetch dashboard');
  }
}

function getAnalytics(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const db = getDb();

    const by_category = db.prepare(`
      SELECT c.name, c.slug, COUNT(r.id) as count
      FROM categories c LEFT JOIN requests r ON r.category_id = c.id
      GROUP BY c.id ORDER BY count DESC
    `).all();

    const by_status = db.prepare(`
      SELECT status, COUNT(*) as count FROM requests GROUP BY status
    `).all();

    const monthly_trend = db.prepare(`
      SELECT strftime('%Y-%m', created_at) as month, COUNT(*) as count
      FROM requests WHERE created_at >= date('now', '-6 months')
      GROUP BY month ORDER BY month ASC
    `).all();

    const user_growth = db.prepare(`
      SELECT strftime('%Y-%m', created_at) as month, COUNT(*) as count
      FROM users WHERE created_at >= date('now', '-6 months') AND role != 'admin'
      GROUP BY month ORDER BY month ASC
    `).all();

    const top_providers = db.prepare(`
      SELECT u.full_name, p.main_trade, p.average_rating, p.review_count,
             COUNT(r.id) as completed_jobs
      FROM providers p JOIN users u ON u.id = p.user_id
      LEFT JOIN requests r ON r.provider_id = p.id AND r.status = 'completed'
      WHERE p.verification_status = 'approved'
      GROUP BY p.id ORDER BY completed_jobs DESC LIMIT 10
    `).all();

    ok(res, { by_category, by_status, monthly_trend, user_growth, top_providers });
  } catch (e) {
    serverError(res, 'Failed to fetch analytics');
  }
}

function getUsers(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const db = getDb();
    const url = new URL(req.url, 'http://localhost');
    const search = url.searchParams.get('search') || '';
    const role = url.searchParams.get('role') || '';
    const page = parseInt(url.searchParams.get('page')) || 1;
    const limit = 20;
    const offset = (page - 1) * limit;

    let query = `SELECT id, full_name, email, phone, role, district, account_status, email_verified, created_at FROM users WHERE role != 'admin'`;
    const params = [];

    if (search) { query += ' AND (full_name LIKE ? OR email LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
    if (role) { query += ' AND role = ?'; params.push(role); }

    query += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const users = db.prepare(query).all(...params);
    const total = db.prepare(`SELECT COUNT(*) as c FROM users WHERE role != 'admin'${search ? ' AND (full_name LIKE ? OR email LIKE ?)' : ''}${role ? ' AND role = ?' : ''}`).get(...params.slice(0, -2)).c;

    ok(res, { users, total, page, pages: Math.ceil(total / limit) });
  } catch (e) {
    serverError(res, 'Failed to fetch users');
  }
}

function getProviders(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const db = getDb();
    const url = new URL(req.url, 'http://localhost');
    const status = url.searchParams.get('status') || '';
    const search = url.searchParams.get('search') || '';

    let query = `SELECT p.*, u.full_name, u.email, u.phone, u.account_status, c.name as category_name
      FROM providers p JOIN users u ON u.id = p.user_id LEFT JOIN categories c ON c.id = p.category_id WHERE 1=1`;
    const params = [];

    if (status) { query += ' AND p.verification_status = ?'; params.push(status); }
    if (search) { query += ' AND (u.full_name LIKE ? OR u.email LIKE ? OR p.main_trade LIKE ?)'; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }

    query += ' ORDER BY p.created_at DESC';
    const providers = db.prepare(query).all(...params);

    ok(res, { providers });
  } catch (e) {
    serverError(res, 'Failed to fetch providers');
  }
}

function getProviderDocuments(req, res, providerId) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const db = getDb();
    const docs = db.prepare('SELECT * FROM provider_documents WHERE provider_id = ?').all(providerId);
    ok(res, { documents: docs });
  } catch (e) {
    serverError(res, 'Failed to fetch documents');
  }
}

async function updateUserStatus(req, res, userId) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const body = await parseBody(req);
    const { status } = body;

    if (!['active', 'suspended'].includes(status)) return badRequest(res, 'Invalid status');

    const db = getDb();
    db.prepare('UPDATE users SET account_status = ? WHERE id = ?').run(status, userId);

    if (status === 'suspended') {
      createNotification(db, userId, 'Account Suspended', 'Your account has been suspended. Contact support for assistance.', 'warning');
    }

    ok(res, {}, `User ${status}`);
  } catch (e) {
    serverError(res, 'Failed to update user status');
  }
}

async function updateProviderVerification(req, res, providerId) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const body = await parseBody(req);
    const { status, note } = body;

    if (!['approved', 'rejected', 'pending'].includes(status)) return badRequest(res, 'Invalid status');

    const db = getDb();
    db.prepare('UPDATE providers SET verification_status = ? WHERE id = ?').run(status, providerId);

    const provider = db.prepare('SELECT user_id FROM providers WHERE id = ?').get(providerId);
    if (provider) {
      const messages = {
        approved: 'Congratulations! Your provider profile has been approved. You can now receive job requests.',
        rejected: 'Your provider profile verification was not approved. Please contact support for details.',
        pending: 'Your provider profile is under review.'
      };
      createNotification(db, provider.user_id, `Profile ${status.charAt(0).toUpperCase() + status.slice(1)}`, messages[status], status === 'approved' ? 'success' : 'warning');
    }

    ok(res, {}, `Provider ${status}`);
  } catch (e) {
    serverError(res, 'Failed to update provider verification');
  }
}

function getRequests(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const db = getDb();
    const url = new URL(req.url, 'http://localhost');
    const status = url.searchParams.get('status') || '';
    const category = url.searchParams.get('category') || '';
    const search = url.searchParams.get('search') || '';
    const page = parseInt(url.searchParams.get('page')) || 1;
    const limit = 20;
    const offset = (page - 1) * limit;

    let query = `SELECT r.*, c.name as category_name, u.full_name as customer_name,
      pu.full_name as provider_name
      FROM requests r JOIN categories c ON c.id = r.category_id JOIN users u ON u.id = r.customer_id
      LEFT JOIN providers prov ON prov.id = r.provider_id LEFT JOIN users pu ON pu.id = prov.user_id
      WHERE 1=1`;
    const params = [];

    if (status) { query += ' AND r.status = ?'; params.push(status); }
    if (category) { query += ' AND c.slug = ?'; params.push(category); }
    if (search) { query += ' AND (r.ticket_reference LIKE ? OR r.title LIKE ? OR u.full_name LIKE ?)'; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }

    query += ` ORDER BY r.created_at DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const requests = db.prepare(query).all(...params);
    ok(res, { requests, page });
  } catch (e) {
    serverError(res, 'Failed to fetch requests');
  }
}

function getDisputes(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const db = getDb();
    const disputes = db.prepare(`
      SELECT d.*, r.ticket_reference, r.title as request_title,
             u.full_name as raised_by_name
      FROM disputes d JOIN requests r ON r.id = d.request_id JOIN users u ON u.id = d.raised_by
      ORDER BY d.created_at DESC
    `).all();

    ok(res, { disputes });
  } catch (e) {
    serverError(res, 'Failed to fetch disputes');
  }
}

async function resolveDispute(req, res, id) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const body = await parseBody(req);
    const { note, status } = body;

    const db = getDb();
    db.prepare(`UPDATE disputes SET status = ?, admin_note = ?, resolved_by = ?, resolved_at = datetime('now') WHERE id = ?`)
      .run(status || 'resolved', note || '', admin.id, id);

    ok(res, {}, 'Dispute resolved');
  } catch (e) {
    serverError(res, 'Failed to resolve dispute');
  }
}

function getReviews(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const db = getDb();
    const reviews = db.prepare(`
      SELECT rv.*, u.full_name as customer_name, pu.full_name as provider_name,
             r.ticket_reference
      FROM reviews rv JOIN users u ON u.id = rv.customer_id
      JOIN providers p ON p.id = rv.provider_id JOIN users pu ON pu.id = p.user_id
      JOIN requests r ON r.id = rv.request_id
      ORDER BY rv.created_at DESC
    `).all();

    ok(res, { reviews });
  } catch (e) {
    serverError(res, 'Failed to fetch reviews');
  }
}

async function moderateReview(req, res, id) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const body = await parseBody(req);
    const db = getDb();
    db.prepare('UPDATE reviews SET is_moderated = ? WHERE id = ?').run(body.moderate ? 1 : 0, id);
    ok(res, {}, 'Review moderated');
  } catch (e) {
    serverError(res, 'Failed to moderate review');
  }
}
