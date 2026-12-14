import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

// Load env
import { readFile } from 'node:fs/promises';
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

// Load .env manually
try {
  const envContent = readFileSync(join(ROOT, '.env'), 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
} catch {}

import { initDb } from './db.js';
import { handleAuth } from './routes/auth.js';
import { handleCategories } from './routes/categories.js';
import { handleProviders } from './routes/providers.js';
import { handleRequests } from './routes/requests.js';
import { handleNotifications } from './routes/notifications.js';
import { handleAdmin } from './routes/admin.js';
import { sendJSON } from './utils/helpers.js';

const PORT = parseInt(process.env.PORT || '3000');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf'
};

// Rate limiting (simple in-memory)
const rateLimitMap = new Map();
function rateLimit(ip, limit = 100, windowMs = 60000) {
  const now = Date.now();
  const key = ip;
  const entry = rateLimitMap.get(key) || { count: 0, reset: now + windowMs };
  if (now > entry.reset) { entry.count = 0; entry.reset = now + windowMs; }
  entry.count++;
  rateLimitMap.set(key, entry);
  return entry.count > limit;
}

function serveStatic(res, filePath) {
  try {
    if (!existsSync(filePath)) return false;
    const stat = statSync(filePath);
    if (!stat.isFile()) return false;

    const ext = extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = readFileSync(filePath);

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
    });
    res.end(content);
    return true;
  } catch {
    return false;
  }
}

function setCORSHeaders(res, req) {
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

const server = createServer(async (req, res) => {
  const ip = req.socket.remoteAddress || 'unknown';
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  setCORSHeaders(res, req);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Rate limiting for auth endpoints
  if (pathname.startsWith('/api/auth') && rateLimit(ip, 30, 60000)) {
    sendJSON(res, 429, { success: false, message: 'Too many requests. Please wait.' });
    return;
  }

  try {
    // API Routes
    if (pathname.startsWith('/api/auth')) return await handleAuth(req, res, pathname);
    if (pathname.startsWith('/api/categories')) return handleCategories(req, res, pathname);
    if (pathname.startsWith('/api/providers') || pathname === '/api/providers/jobs') return await handleProviders(req, res, pathname);
    if (pathname.startsWith('/api/requests')) return await handleRequests(req, res, pathname);
    if (pathname.startsWith('/api/notifications')) return handleNotifications(req, res, pathname);
    if (pathname.startsWith('/api/admin')) return await handleAdmin(req, res, pathname);

    // Serve uploaded files
    if (pathname.startsWith('/uploads/')) {
      const filePath = join(ROOT, pathname);
      if (serveStatic(res, filePath)) return;
      res.writeHead(404); res.end('Not found');
      return;
    }

    // Serve frontend static files
    const frontendDir = join(ROOT, 'frontend');

    // Map clean URLs to HTML files
    const pageMap = {
      '/': 'index.html',
      '/categories': 'pages/categories.html',
      '/find-pros': 'pages/find-pros.html',
      '/login': 'pages/auth.html',
      '/register': 'pages/auth.html',
      '/dashboard': 'pages/dashboard.html',
      '/provider-dashboard': 'pages/provider-dashboard.html',
      '/admin': 'pages/admin.html',
      '/ticket': 'pages/dashboard.html',
    };

    if (pageMap[pathname]) {
      const filePath = join(frontendDir, pageMap[pathname]);
      if (serveStatic(res, filePath)) return;
    }

    // Try exact path
    let filePath = join(frontendDir, pathname === '/' ? 'index.html' : pathname);
    if (serveStatic(res, filePath)) return;

    // Try with .html extension
    if (!extname(pathname)) {
      filePath = join(frontendDir, pathname + '.html');
      if (serveStatic(res, filePath)) return;
    }

    // SPA fallback - serve index.html for unknown routes
    const indexPath = join(frontendDir, 'index.html');
    if (serveStatic(res, indexPath)) return;

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');

  } catch (err) {
    console.error('[Server] Unhandled error:', err);
    sendJSON(res, 500, { success: false, message: 'Internal server error' });
  }
});

// Initialize DB and start server
initDb();

server.listen(PORT, () => {
  console.log(`\n🔧 FIXIT Server running at http://localhost:${PORT}`);
  console.log(`📁 Frontend: http://localhost:${PORT}/`);
  console.log(`🔑 Admin: http://localhost:${PORT}/admin`);
  console.log(`📡 API: http://localhost:${PORT}/api/`);
  console.log(`\nAdmin credentials: ${process.env.ADMIN_EMAIL} / ${process.env.ADMIN_PASSWORD}\n`);
});

server.on('error', (err) => {
  console.error('[Server] Error:', err);
  process.exit(1);
});
