import { getDb } from '../db.js';
import { ok, badRequest, serverError } from '../utils/helpers.js';
import { authenticate } from '../middleware/auth.js';

export function handleNotifications(req, res, pathname) {
  const path = pathname.replace('/api/notifications', '');

  if (path === '' && req.method === 'GET') return getNotifications(req, res);
  if (path === '/read-all' && req.method === 'PUT') return markAllRead(req, res);

  const match = path.match(/^\/(\d+)\/read$/);
  if (match && req.method === 'PUT') return markRead(req, res, parseInt(match[1]));

  badRequest(res, 'Notification route not found');
}

function getNotifications(req, res) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    const notifications = db.prepare(`
      SELECT * FROM notifications WHERE user_id = ?
      ORDER BY created_at DESC LIMIT 50
    `).all(user.id);

    const unread = db.prepare('SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0').get(user.id);

    ok(res, { notifications, unread_count: unread.count });
  } catch (e) {
    serverError(res, 'Failed to fetch notifications');
  }
}

function markRead(req, res, id) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, user.id);
    ok(res, {}, 'Marked as read');
  } catch (e) {
    serverError(res, 'Failed to mark notification');
  }
}

function markAllRead(req, res) {
  const user = authenticate(req, res);
  if (!user) return;

  try {
    const db = getDb();
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(user.id);
    ok(res, {}, 'All notifications marked as read');
  } catch (e) {
    serverError(res, 'Failed to mark notifications');
  }
}
