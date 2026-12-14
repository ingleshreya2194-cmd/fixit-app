import { createHash, randomBytes } from 'node:crypto';

// ── Password hashing ──────────────────────────────────────────────
const SALT = 'fixit_salt_2024';

export function hashPassword(password) {
  return createHash('sha256').update(password + SALT).digest('hex');
}

export function verifyPassword(password, hash) {
  return hashPassword(password) === hash;
}

// ── Session tokens ────────────────────────────────────────────────
export function generateSessionToken() {
  return randomBytes(48).toString('hex');
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

// ── OTP ───────────────────────────────────────────────────────────
export function generateOTP() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function hashOTP(otp) {
  return createHash('sha256').update(otp + SALT).digest('hex');
}

export function verifyOTP(otp, hash) {
  return hashOTP(otp) === hash;
}

// ── Ticket reference ──────────────────────────────────────────────
export function generateTicketRef() {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(3).toString('hex').toUpperCase();
  return `FX-${ts}-${rand}`;
}

// ── Haversine distance (km) ───────────────────────────────────────
export function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRad(deg) { return deg * (Math.PI / 180); }

// ── Input sanitization ────────────────────────────────────────────
export function sanitize(str) {
  if (typeof str !== 'string') return str;
  return str.trim().replace(/[<>]/g, '');
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isValidPhone(phone) {
  return /^[6-9]\d{9}$/.test(phone.replace(/\s/g, ''));
}

export function isStrongPassword(password) {
  return password && password.length >= 8;
}

// ── HTTP response helpers ─────────────────────────────────────────
export function sendJSON(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

export function ok(res, data = {}, message = 'Success') {
  sendJSON(res, 200, { success: true, message, ...data });
}

export function created(res, data = {}, message = 'Created') {
  sendJSON(res, 201, { success: true, message, ...data });
}

export function badRequest(res, message = 'Bad request') {
  sendJSON(res, 400, { success: false, message });
}

export function unauthorized(res, message = 'Unauthorized') {
  sendJSON(res, 401, { success: false, message });
}

export function forbidden(res, message = 'Forbidden') {
  sendJSON(res, 403, { success: false, message });
}

export function notFound(res, message = 'Not found') {
  sendJSON(res, 404, { success: false, message });
}

export function conflict(res, message = 'Conflict') {
  sendJSON(res, 409, { success: false, message });
}

export function serverError(res, message = 'Internal server error') {
  sendJSON(res, 500, { success: false, message });
}

// ── Body parser ───────────────────────────────────────────────────
export function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

// ── Multipart form parser (for file uploads) ──────────────────────
export function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// ── Cookie helpers ────────────────────────────────────────────────
export function parseCookies(req) {
  const cookies = {};
  const header = req.headers.cookie || '';
  header.split(';').forEach(part => {
    const [k, ...v] = part.trim().split('=');
    if (k) cookies[k.trim()] = decodeURIComponent(v.join('='));
  });
  return cookies;
}

export function setCookie(res, name, value, options = {}) {
  const maxAge = options.maxAge || 7 * 24 * 3600;
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  const cookie = `${name}=${encodeURIComponent(value)}; HttpOnly; SameSite=Strict; Max-Age=${maxAge}; Path=/${secure}`;
  const existing = res.getHeader('Set-Cookie') || [];
  const arr = Array.isArray(existing) ? existing : [existing];
  res.setHeader('Set-Cookie', [...arr, cookie]);
}

export function clearCookie(res, name) {
  res.setHeader('Set-Cookie', `${name}=; HttpOnly; SameSite=Strict; Max-Age=0; Path=/`);
}

// ── Notification helper ───────────────────────────────────────────
export function createNotification(db, userId, title, message, type = 'info', requestId = null) {
  try {
    db.prepare(`INSERT INTO notifications (user_id, title, message, type, related_request_id)
      VALUES (?, ?, ?, ?, ?)`).run(userId, title, message, type, requestId);
  } catch (e) {
    console.error('[Notification] Failed:', e.message);
  }
}
