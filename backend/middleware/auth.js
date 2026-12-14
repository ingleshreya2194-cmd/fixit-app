import { getDb } from '../db.js';
import { parseCookies, hashToken, unauthorized, forbidden } from '../utils/helpers.js';

export function authenticate(req, res) {
  const cookies = parseCookies(req);
  const token = cookies['fixit_session'];

  if (!token) {
    unauthorized(res, 'Please sign in to continue');
    return null;
  }

  const db = getDb();
  const tokenHash = hashToken(token);

  const session = db.prepare(`
    SELECT s.user_id, s.expires_at, u.id, u.full_name, u.email, u.role,
           u.account_status, u.email_verified, u.avatar, u.phone, u.district
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.session_token_hash = ?
  `).get(tokenHash);

  if (!session) {
    unauthorized(res, 'Session expired. Please sign in again');
    return null;
  }

  if (new Date(session.expires_at) < new Date()) {
    db.prepare('DELETE FROM sessions WHERE session_token_hash = ?').run(tokenHash);
    unauthorized(res, 'Session expired. Please sign in again');
    return null;
  }

  if (session.account_status === 'suspended') {
    forbidden(res, 'Your account has been suspended. Contact support.');
    return null;
  }

  return session;
}

export function requireRole(req, res, ...roles) {
  const user = authenticate(req, res);
  if (!user) return null;

  if (!roles.includes(user.role)) {
    forbidden(res, 'You do not have permission to perform this action');
    return null;
  }

  return user;
}

export function requireAdmin(req, res) {
  return requireRole(req, res, 'admin');
}

export function requireCustomerOrProvider(req, res) {
  return requireRole(req, res, 'customer', 'provider', 'both');
}

export function optionalAuth(req) {
  const cookies = parseCookies(req);
  const token = cookies['fixit_session'];
  if (!token) return null;

  const db = getDb();
  const tokenHash = hashToken(token);

  const session = db.prepare(`
    SELECT s.user_id, u.id, u.full_name, u.email, u.role, u.account_status
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.session_token_hash = ? AND s.expires_at > datetime('now')
  `).get(tokenHash);

  return session || null;
}
