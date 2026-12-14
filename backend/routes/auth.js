import { getDb } from '../db.js';
import {
  parseBody, ok, created, badRequest, unauthorized, conflict, serverError,
  hashPassword, verifyPassword, generateSessionToken, hashToken, setCookie,
  clearCookie, generateOTP, hashOTP, verifyOTP, sanitize, isValidEmail,
  isValidPhone, isStrongPassword, createNotification
} from '../utils/helpers.js';
import { sendOTPEmail } from '../utils/email.js';
import { authenticate } from '../middleware/auth.js';

const OTP_EXPIRY_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const SESSION_DAYS = 7;

export async function handleAuth(req, res, pathname) {
  const path = pathname.replace('/api/auth', '');

  if (path === '/register' && req.method === 'POST') return register(req, res);
  if (path === '/verify-otp' && req.method === 'POST') return verifyOtp(req, res);
  if (path === '/resend-otp' && req.method === 'POST') return resendOtp(req, res);
  if (path === '/login' && req.method === 'POST') return login(req, res);
  if (path === '/logout' && req.method === 'POST') return logout(req, res);
  if (path === '/forgot-password' && req.method === 'POST') return forgotPassword(req, res);
  if (path === '/reset-password' && req.method === 'POST') return resetPassword(req, res);
  if (path === '/me' && req.method === 'GET') return me(req, res);

  badRequest(res, 'Auth route not found');
}

async function register(req, res) {
  try {
    const body = await parseBody(req);
    const { full_name, email, phone, password, confirm_password, role } = body;

    if (!full_name || !email || !password) return badRequest(res, 'Name, email and password are required');
    if (!isValidEmail(email)) return badRequest(res, 'Invalid email address');
    if (!isStrongPassword(password)) return badRequest(res, 'Password must be at least 8 characters');
    if (password !== confirm_password) return badRequest(res, 'Passwords do not match');
    if (phone && !isValidPhone(phone)) return badRequest(res, 'Invalid phone number');

    const db = getDb();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(sanitize(email.toLowerCase()));
    if (existing) return conflict(res, 'An account with this email already exists');

    const passwordHash = hashPassword(password);
    const userRole = ['customer', 'provider'].includes(role) ? role : 'customer';

    db.prepare(`INSERT INTO users (full_name, email, password_hash, phone, role, email_verified)
      VALUES (?, ?, ?, ?, ?, 0)`)
      .run(sanitize(full_name), sanitize(email.toLowerCase()), passwordHash, sanitize(phone || ''), userRole);

    // Send OTP - if SMTP not configured, auto-verify the email
    const smtpConfigured = process.env.SMTP_USER && process.env.SMTP_USER !== 'your_gmail@gmail.com';

    if (smtpConfigured) {
      await sendOTPForPurpose(db, sanitize(email.toLowerCase()), 'verify');
      created(res, { email: sanitize(email.toLowerCase()), requires_otp: true }, 'Account created. Please verify your email with the OTP sent.');
    } else {
      // Auto-verify when SMTP is not configured
      db.prepare('UPDATE users SET email_verified = 1 WHERE email = ?').run(sanitize(email.toLowerCase()));
      const newUser = db.prepare('SELECT id FROM users WHERE email = ?').get(sanitize(email.toLowerCase()));
      if (newUser) createNotification(db, newUser.id, 'Welcome to FIXIT!', 'Your account is ready. Start exploring services!', 'success');
      created(res, { email: sanitize(email.toLowerCase()), requires_otp: false }, 'Account created successfully! You can now sign in.');
    }
  } catch (e) {
    console.error('[Auth] Register error:', e);
    serverError(res, 'Registration failed');
  }
}

async function verifyOtp(req, res) {
  try {
    const body = await parseBody(req);
    const { email, otp, purpose } = body;

    if (!email || !otp) return badRequest(res, 'Email and OTP are required');

    const db = getDb();
    const cleanEmail = sanitize(email.toLowerCase());
    const otpPurpose = purpose || 'verify';

    const record = db.prepare(`
      SELECT * FROM otps WHERE email = ? AND purpose = ? AND used = 0
      ORDER BY created_at DESC LIMIT 1
    `).get(cleanEmail, otpPurpose);

    if (!record) return badRequest(res, 'No active OTP found. Please request a new one.');
    if (new Date(record.expires_at) < new Date()) return badRequest(res, 'OTP has expired. Please request a new one.');
    if (record.attempts >= OTP_MAX_ATTEMPTS) return badRequest(res, 'Too many attempts. Please request a new OTP.');

    db.prepare('UPDATE otps SET attempts = attempts + 1 WHERE id = ?').run(record.id);

    if (!verifyOTP(otp, record.otp_hash)) return badRequest(res, 'Invalid OTP. Please try again.');

    db.prepare('UPDATE otps SET used = 1 WHERE id = ?').run(record.id);

    if (otpPurpose === 'verify') {
      db.prepare('UPDATE users SET email_verified = 1 WHERE email = ?').run(cleanEmail);
      const user = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
      if (user) createNotification(db, user.id, 'Welcome to FIXIT!', 'Your email has been verified. Start exploring services!', 'success');
    }

    ok(res, { verified: true }, 'OTP verified successfully');
  } catch (e) {
    console.error('[Auth] Verify OTP error:', e);
    serverError(res, 'OTP verification failed');
  }
}

async function resendOtp(req, res) {
  try {
    const body = await parseBody(req);
    const { email, purpose } = body;

    if (!email) return badRequest(res, 'Email is required');

    const db = getDb();
    const cleanEmail = sanitize(email.toLowerCase());

    // Check cooldown - 60 seconds
    const recent = db.prepare(`
      SELECT created_at FROM otps WHERE email = ? AND purpose = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(cleanEmail, purpose || 'verify');

    if (recent) {
      const diff = (Date.now() - new Date(recent.created_at).getTime()) / 1000;
      if (diff < 60) return badRequest(res, `Please wait ${Math.ceil(60 - diff)} seconds before requesting a new OTP`);
    }

    await sendOTPForPurpose(db, cleanEmail, purpose || 'verify');
    ok(res, {}, 'OTP sent successfully');
  } catch (e) {
    serverError(res, 'Failed to resend OTP');
  }
}

async function login(req, res) {
  try {
    const body = await parseBody(req);
    const { email, password } = body;

    if (!email || !password) return badRequest(res, 'Email and password are required');

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(sanitize(email.toLowerCase()));

    if (!user || !verifyPassword(password, user.password_hash)) {
      return unauthorized(res, 'Invalid email or password');
    }

    if (user.account_status === 'suspended') {
      return unauthorized(res, 'Your account has been suspended. Contact support.');
    }

    if (!user.email_verified && user.role !== 'admin') {
      return unauthorized(res, 'Please verify your email before signing in');
    }

    // Clean old sessions
    db.prepare(`DELETE FROM sessions WHERE user_id = ? AND expires_at < datetime('now')`).run(user.id);

    const token = generateSessionToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000).toISOString();

    db.prepare('INSERT INTO sessions (user_id, session_token_hash, expires_at) VALUES (?, ?, ?)').run(user.id, tokenHash, expiresAt);

    setCookie(res, 'fixit_session', token, { maxAge: SESSION_DAYS * 24 * 3600 });

    const provider = db.prepare('SELECT id, verification_status FROM providers WHERE user_id = ?').get(user.id);

    ok(res, {
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        avatar: user.avatar,
        district: user.district,
        has_provider_profile: !!provider,
        provider_status: provider?.verification_status || null
      }
    }, 'Signed in successfully');
  } catch (e) {
    console.error('[Auth] Login error:', e);
    serverError(res, 'Login failed');
  }
}

async function logout(req, res) {
  try {
    const { parseCookies, hashToken } = await import('../utils/helpers.js');
    const cookies = parseCookies(req);
    const token = cookies['fixit_session'];

    if (token) {
      const db = getDb();
      db.prepare('DELETE FROM sessions WHERE session_token_hash = ?').run(hashToken(token));
    }

    clearCookie(res, 'fixit_session');
    ok(res, {}, 'Signed out successfully');
  } catch (e) {
    serverError(res, 'Logout failed');
  }
}

async function forgotPassword(req, res) {
  try {
    const body = await parseBody(req);
    const { email } = body;

    if (!email) return badRequest(res, 'Email is required');

    const db = getDb();
    const cleanEmail = sanitize(email.toLowerCase());
    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);

    // Always respond OK to prevent email enumeration
    if (user) {
      await sendOTPForPurpose(db, cleanEmail, 'reset');
    }

    ok(res, {}, 'If an account exists with this email, an OTP has been sent.');
  } catch (e) {
    serverError(res, 'Failed to process request');
  }
}

async function resetPassword(req, res) {
  try {
    const body = await parseBody(req);
    const { email, otp, new_password, confirm_password } = body;

    if (!email || !otp || !new_password) return badRequest(res, 'Email, OTP and new password are required');
    if (!isStrongPassword(new_password)) return badRequest(res, 'Password must be at least 8 characters');
    if (new_password !== confirm_password) return badRequest(res, 'Passwords do not match');

    const db = getDb();
    const cleanEmail = sanitize(email.toLowerCase());

    const record = db.prepare(`
      SELECT * FROM otps WHERE email = ? AND purpose = 'reset' AND used = 0
      ORDER BY created_at DESC LIMIT 1
    `).get(cleanEmail);

    if (!record || new Date(record.expires_at) < new Date()) return badRequest(res, 'Invalid or expired OTP');
    if (!verifyOTP(otp, record.otp_hash)) return badRequest(res, 'Invalid OTP');

    db.prepare('UPDATE otps SET used = 1 WHERE id = ?').run(record.id);
    db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(hashPassword(new_password), cleanEmail);
    db.prepare(`DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ?)`).run(cleanEmail);

    ok(res, {}, 'Password reset successfully. Please sign in.');
  } catch (e) {
    serverError(res, 'Password reset failed');
  }
}

async function me(req, res) {
  const user = authenticate(req, res);
  if (!user) return;

  const db = getDb();
  const provider = db.prepare('SELECT id, verification_status, main_trade, availability FROM providers WHERE user_id = ?').get(user.id);

  ok(res, {
    user: {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      avatar: user.avatar,
      district: user.district,
      has_provider_profile: !!provider,
      provider_status: provider?.verification_status || null,
      provider_id: provider?.id || null
    }
  });
}

async function sendOTPForPurpose(db, email, purpose) {
  const otp = generateOTP();
  const otpHash = hashOTP(otp);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000).toISOString();

  db.prepare('INSERT INTO otps (email, otp_hash, purpose, expires_at) VALUES (?, ?, ?, ?)').run(email, otpHash, purpose, expiresAt);

  await sendOTPEmail(email, otp, purpose);
}
