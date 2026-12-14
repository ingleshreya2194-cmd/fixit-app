import { getDb } from '../db.js';
import {
  ok, created, badRequest, notFound, forbidden, serverError,
  parseBody, sanitize, generateTicketRef, createNotification
} from '../utils/helpers.js';
import { authenticate } from '../middleware/auth.js';
import { parseMultipartData, saveUploadedFile, getBoundary } from '../utils/upload.js';
import { parseMultipart } from '../utils/helpers.js';

const VALID_TRANSITIONS = {
  pending: ['accepted'],
  accepted: ['in_progress', 'pending'],
  in_progress: ['completed']
};

export async function handleRequests(req, res, pathname) {
  const path = pathname.replace('/api/requests', '');

  if (path === '' && req.method === 'POST') return createRequest(req, res);
  if (path === '/my' && req.method === 'GET') return getMyRequests(req, res);

  const matchId = path.match(/^\/([^/]+)$/);
  if (matchId) {
    const id = matchId[1];
    if (req.method === 'GET') return getRequest(req, res, id);
    if (req.method === 'PUT') return updateRequest(req, res, id);
  }

  const matchAction = path.match(/^\/([^/]+)\/(.+)$/);
  if (matchAction) {
    const [, id, action] = matchAction;
    if (action === 'accept' && req.method === 'POST') return acceptRequest(req, res, id);
    if (action === 'reject' && req.method === 'POST') return rejectRequest(req, res, id);
    if (action === 'status' && req.method === 'PUT') return updateStatus(req, res, id);
    if (action === 'cancel' && req.method === 'POST') return cancelRequest(req, res, id);
    if (action === 'messages' && req.method === 'GET') return getMessages(req, res, id);
    if (action === 'messages' && req.method === 'POST') return sendMessage(req, res, id);
    if (action === 'proposals' && req.method === 'POST') return sendProposal(req, res, id);
    if (action === 'proposals' && req.method === 'GET') return getProposals(req, res, id);
    if (action === 'reviews' && req.method === 'POST') return submitReview(req, res, id);
  }

  badRequest(res, 'Request route not found');
}

async function createRequest(req, res) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    let fields = {};
    let photos = [];

    const contentType = req.headers['content-type'] || '';

    if (contentType.includes('multipart/form-data')) {
      const boundary = getBoundary(contentType);
      if (!boundary) return badRequest(res, 'Invalid multipart request');
      const rawBuffer = await parseMultipart(req);
      const parsed = parseMultipartData(rawBuffer, boundary);
      fields = parsed.fields;

      for (const file of parsed.files) {
        try {
          const path = saveUploadedFile(file, 'tickets');
          photos.push(path);
        } catch (e) {
          return badRequest(res, e.message);
        }
      }
    } else {
      fields = await parseBody(req);
    }

    const { category_id, title, description, urgency, latitude, longitude, address, district, pincode, appointment_date, time_slot } = fields;

    if (!category_id || !title || !description || !address) {
      return badRequest(res, 'Category, title, description and address are required');
    }

    const category = db.prepare('SELECT id FROM categories WHERE id = ? AND is_active = 1').get(parseInt(category_id));
    if (!category) return badRequest(res, 'Invalid category');

    const ticketRef = generateTicketRef();

    db.prepare(`INSERT INTO requests (ticket_reference, customer_id, category_id, title, description,
      photographs, urgency, latitude, longitude, address, district, pincode, appointment_date, time_slot)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(ticketRef, user.id, parseInt(category_id), sanitize(title), sanitize(description),
        JSON.stringify(photos), urgency || 'normal',
        parseFloat(latitude) || null, parseFloat(longitude) || null,
        sanitize(address), sanitize(district || ''), sanitize(pincode || ''),
        appointment_date || null, time_slot || null);

    const request = db.prepare('SELECT * FROM requests WHERE ticket_reference = ?').get(ticketRef);

    createNotification(db, user.id, 'Ticket Created', `Your repair request "${sanitize(title)}" has been submitted. Ticket: ${ticketRef}`, 'success', request.id);

    created(res, { ticket_reference: ticketRef, request_id: request.id }, 'Repair request submitted successfully');
  } catch (e) {
    console.error('[Requests] Create error:', e);
    serverError(res, 'Failed to create request');
  }
}

function getMyRequests(req, res) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    const url = new URL(req.url, 'http://localhost');
    const status = url.searchParams.get('status');
    const mode = url.searchParams.get('mode') || 'customer';

    let query, params;

    if (mode === 'provider') {
      const provider = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
      if (!provider) return ok(res, { requests: [] });

      query = `SELECT r.*, c.name as category_name, u.full_name as customer_name, u.phone as customer_phone, u.district as customer_district
        FROM requests r JOIN categories c ON c.id = r.category_id JOIN users u ON u.id = r.customer_id
        WHERE r.provider_id = ?${status ? ' AND r.status = ?' : ''} ORDER BY r.updated_at DESC`;
      params = status ? [provider.id, status] : [provider.id];
    } else {
      query = `SELECT r.*, c.name as category_name,
        p.id as provider_profile_id, pu.full_name as provider_name, pu.phone as provider_phone,
        prov.average_rating as provider_rating
        FROM requests r JOIN categories c ON c.id = r.category_id
        LEFT JOIN providers prov ON prov.id = r.provider_id
        LEFT JOIN users pu ON pu.id = prov.user_id
        WHERE r.customer_id = ?${status ? ' AND r.status = ?' : ''} ORDER BY r.created_at DESC`;
      params = status ? [user.id, status] : [user.id];
    }

    const requests = db.prepare(query).all(...params);
    ok(res, { requests });
  } catch (e) {
    serverError(res, 'Failed to fetch requests');
  }
}

function getRequest(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    const isRef = id.startsWith('FX-');

    const request = db.prepare(`
      SELECT r.*, c.name as category_name, c.slug as category_slug,
        cu.full_name as customer_name, cu.phone as customer_phone, cu.avatar as customer_avatar,
        prov.id as provider_profile_id, pu.full_name as provider_name, pu.phone as provider_phone,
        pu.avatar as provider_avatar, prov.average_rating as provider_rating,
        prov.main_trade as provider_trade
      FROM requests r
      JOIN categories c ON c.id = r.category_id
      JOIN users cu ON cu.id = r.customer_id
      LEFT JOIN providers prov ON prov.id = r.provider_id
      LEFT JOIN users pu ON pu.id = prov.user_id
      WHERE ${isRef ? 'r.ticket_reference' : 'r.id'} = ?
    `).get(isRef ? id : parseInt(id));

    if (!request) return notFound(res, 'Request not found');

    const provider = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
    const isCustomer = request.customer_id === user.id;
    const isProvider = provider && request.provider_id === provider.id;
    const isAdmin = user.role === 'admin';

    if (!isCustomer && !isProvider && !isAdmin) return forbidden(res, 'Access denied');

    ok(res, { request });
  } catch (e) {
    serverError(res, 'Failed to fetch request');
  }
}

async function acceptRequest(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    const provider = db.prepare('SELECT * FROM providers WHERE user_id = ?').get(user.id);
    if (!provider) return forbidden(res, 'Provider profile required');
    if (provider.verification_status !== 'approved') return forbidden(res, 'Your profile is not yet approved');

    const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(parseInt(id));
    if (!request) return notFound(res, 'Request not found');
    if (request.status !== 'pending') return badRequest(res, 'This request is no longer available');
    if (request.provider_id) return badRequest(res, 'This request has already been accepted');

    // Atomic update to prevent race condition
    const result = db.prepare(`
      UPDATE requests SET provider_id = ?, status = 'accepted', updated_at = datetime('now')
      WHERE id = ? AND status = 'pending' AND provider_id IS NULL
    `).run(provider.id, parseInt(id));

    if (result.changes === 0) return badRequest(res, 'Request was just accepted by another provider');

    createNotification(db, request.customer_id, 'Provider Accepted Your Request',
      `A professional has accepted your repair request "${request.title}". Ticket: ${request.ticket_reference}`, 'success', request.id);

    ok(res, {}, 'Request accepted successfully');
  } catch (e) {
    console.error('[Requests] Accept error:', e);
    serverError(res, 'Failed to accept request');
  }
}

async function rejectRequest(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    const provider = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
    if (!provider) return forbidden(res, 'Provider profile required');

    const request = db.prepare('SELECT * FROM requests WHERE id = ? AND provider_id = ?').get(parseInt(id), provider.id);
    if (!request) return notFound(res, 'Request not found or not assigned to you');

    db.prepare(`UPDATE requests SET provider_id = NULL, status = 'pending', updated_at = datetime('now') WHERE id = ?`).run(parseInt(id));

    createNotification(db, request.customer_id, 'Provider Declined Request',
      `The provider has declined your request "${request.title}". It is now open for other professionals.`, 'warning', request.id);

    ok(res, {}, 'Request rejected');
  } catch (e) {
    serverError(res, 'Failed to reject request');
  }
}

async function updateStatus(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const body = await parseBody(req);
    const { status, final_amount } = body;

    const db = getDb();
    const provider = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
    if (!provider) return forbidden(res, 'Provider profile required');

    const request = db.prepare('SELECT * FROM requests WHERE id = ? AND provider_id = ?').get(parseInt(id), provider.id);
    if (!request) return notFound(res, 'Request not found or not assigned to you');

    const allowed = VALID_TRANSITIONS[request.status] || [];
    if (!allowed.includes(status)) return badRequest(res, `Cannot transition from ${request.status} to ${status}`);

    const updates = { status, updated_at: "datetime('now')" };
    if (status === 'completed' && final_amount != null) {
      db.prepare(`UPDATE requests SET status = ?, final_amount = ?, updated_at = datetime('now') WHERE id = ?`)
        .run(status, parseFloat(final_amount), parseInt(id));
    } else {
      db.prepare(`UPDATE requests SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, parseInt(id));
    }

    const messages = {
      in_progress: 'Work has started on your repair request',
      completed: 'Your repair has been marked as completed',
      pending: 'The provider has released your request back to open'
    };

    if (messages[status]) {
      createNotification(db, request.customer_id, `Job ${status.replace('_', ' ')}`,
        `${messages[status]}. Ticket: ${request.ticket_reference}`, status === 'completed' ? 'success' : 'info', request.id);
    }

    ok(res, {}, 'Status updated');
  } catch (e) {
    serverError(res, 'Failed to update status');
  }
}

async function cancelRequest(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    const request = db.prepare('SELECT * FROM requests WHERE id = ? AND customer_id = ?').get(parseInt(id), user.id);
    if (!request) return notFound(res, 'Request not found');
    if (!['pending'].includes(request.status)) return badRequest(res, 'Only pending requests can be cancelled');

    db.prepare(`UPDATE requests SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?`).run(parseInt(id));
    ok(res, {}, 'Request cancelled');
  } catch (e) {
    serverError(res, 'Failed to cancel request');
  }
}

async function updateRequest(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const body = await parseBody(req);
    const db = getDb();
    const request = db.prepare('SELECT * FROM requests WHERE id = ? AND customer_id = ?').get(parseInt(id), user.id);
    if (!request) return notFound(res, 'Request not found');
    if (request.status !== 'pending') return badRequest(res, 'Only pending requests can be edited');

    const { title, description, urgency, appointment_date, time_slot } = body;
    db.prepare(`UPDATE requests SET title=COALESCE(?,title), description=COALESCE(?,description),
      urgency=COALESCE(?,urgency), appointment_date=COALESCE(?,appointment_date),
      time_slot=COALESCE(?,time_slot), updated_at=datetime('now') WHERE id=?`)
      .run(title, description, urgency, appointment_date, time_slot, parseInt(id));

    ok(res, {}, 'Request updated');
  } catch (e) {
    serverError(res, 'Failed to update request');
  }
}

function getMessages(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(parseInt(id));
    if (!request) return notFound(res, 'Request not found');

    const provider = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
    const isCustomer = request.customer_id === user.id;
    const isProvider = provider && request.provider_id === provider.id;
    const isAdmin = user.role === 'admin';

    if (!isCustomer && !isProvider && !isAdmin) return forbidden(res, 'Access denied');

    const messages = db.prepare(`
      SELECT m.*, u.full_name as sender_name, u.avatar as sender_avatar, u.role as sender_role
      FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE m.request_id = ? ORDER BY m.created_at ASC
    `).all(parseInt(id));

    // Mark messages as read
    if (isCustomer || isProvider) {
      db.prepare(`UPDATE messages SET is_read = 1 WHERE request_id = ? AND sender_id != ?`).run(parseInt(id), user.id);
    }

    ok(res, { messages });
  } catch (e) {
    serverError(res, 'Failed to fetch messages');
  }
}

async function sendMessage(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const body = await parseBody(req);
    const { message, message_type } = body;

    if (!message || !message.trim()) return badRequest(res, 'Message cannot be empty');

    const db = getDb();
    const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(parseInt(id));
    if (!request) return notFound(res, 'Request not found');

    const provider = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
    const isCustomer = request.customer_id === user.id;
    const isProvider = provider && request.provider_id === provider.id;

    if (!isCustomer && !isProvider && user.role !== 'admin') return forbidden(res, 'Access denied');

    db.prepare('INSERT INTO messages (request_id, sender_id, message, message_type) VALUES (?, ?, ?, ?)')
      .run(parseInt(id), user.id, sanitize(message), message_type || 'text');

    // Notify the other party
    const recipientId = isCustomer
      ? (provider ? db.prepare('SELECT user_id FROM providers WHERE id = ?').get(request.provider_id)?.user_id : null)
      : request.customer_id;

    if (recipientId) {
      createNotification(db, recipientId, 'New Message', `New message on ticket ${request.ticket_reference}`, 'message', request.id);
    }

    ok(res, {}, 'Message sent');
  } catch (e) {
    serverError(res, 'Failed to send message');
  }
}

async function sendProposal(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const body = await parseBody(req);
    const { amount, note } = body;

    if (!amount || isNaN(parseFloat(amount))) return badRequest(res, 'Valid amount is required');

    const db = getDb();
    const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(parseInt(id));
    if (!request) return notFound(res, 'Request not found');

    const provider = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
    const isProvider = provider && request.provider_id === provider.id;
    const isCustomer = request.customer_id === user.id;

    if (!isProvider && !isCustomer) return forbidden(res, 'Access denied');

    db.prepare('INSERT INTO price_proposals (request_id, sender_id, amount, note) VALUES (?, ?, ?, ?)')
      .run(parseInt(id), user.id, parseFloat(amount), sanitize(note || ''));

    db.prepare('UPDATE requests SET proposed_amount = ?, updated_at = datetime(\'now\') WHERE id = ?').run(parseFloat(amount), parseInt(id));

    const recipientId = isCustomer
      ? (provider ? db.prepare('SELECT user_id FROM providers WHERE id = ?').get(request.provider_id)?.user_id : null)
      : request.customer_id;

    if (recipientId) {
      createNotification(db, recipientId, 'New Price Proposal', `A price of ₹${amount} has been proposed for ticket ${request.ticket_reference}`, 'proposal', request.id);
    }

    ok(res, {}, 'Price proposal sent');
  } catch (e) {
    serverError(res, 'Failed to send proposal');
  }
}

function getProposals(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(parseInt(id));
    if (!request) return notFound(res, 'Request not found');

    const provider = db.prepare('SELECT id FROM providers WHERE user_id = ?').get(user.id);
    const isCustomer = request.customer_id === user.id;
    const isProvider = provider && request.provider_id === provider.id;

    if (!isCustomer && !isProvider && user.role !== 'admin') return forbidden(res, 'Access denied');

    const proposals = db.prepare(`
      SELECT pp.*, u.full_name as sender_name, u.role as sender_role
      FROM price_proposals pp JOIN users u ON u.id = pp.sender_id
      WHERE pp.request_id = ? ORDER BY pp.created_at DESC
    `).all(parseInt(id));

    ok(res, { proposals });
  } catch (e) {
    serverError(res, 'Failed to fetch proposals');
  }
}

async function submitReview(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const body = await parseBody(req);
    const { rating, comment } = body;

    if (!rating || rating < 1 || rating > 5) return badRequest(res, 'Rating must be between 1 and 5');

    const db = getDb();
    const request = db.prepare('SELECT * FROM requests WHERE id = ? AND customer_id = ?').get(parseInt(id), user.id);
    if (!request) return notFound(res, 'Request not found');
    if (request.status !== 'completed') return badRequest(res, 'Only completed requests can be reviewed');

    const existing = db.prepare('SELECT id FROM reviews WHERE request_id = ?').get(parseInt(id));
    if (existing) return badRequest(res, 'You have already reviewed this request');

    db.prepare('INSERT INTO reviews (request_id, customer_id, provider_id, rating, comment) VALUES (?, ?, ?, ?, ?)')
      .run(parseInt(id), user.id, request.provider_id, parseInt(rating), sanitize(comment || ''));

    // Update provider average rating
    const stats = db.prepare('SELECT AVG(rating) as avg, COUNT(*) as cnt FROM reviews WHERE provider_id = ?').get(request.provider_id);
    db.prepare('UPDATE providers SET average_rating = ?, review_count = ? WHERE id = ?').run(stats.avg, stats.cnt, request.provider_id);

    const providerUser = db.prepare('SELECT user_id FROM providers WHERE id = ?').get(request.provider_id);
    if (providerUser) {
      createNotification(db, providerUser.user_id, 'New Review Received', `You received a ${rating}-star review for ticket ${request.ticket_reference}`, 'review', request.id);
    }

    ok(res, {}, 'Review submitted successfully');
  } catch (e) {
    console.error('[Requests] Review error:', e);
    serverError(res, 'Failed to submit review');
  }
}
