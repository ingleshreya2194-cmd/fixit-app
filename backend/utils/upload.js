import { createWriteStream, mkdirSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { randomBytes } from 'node:crypto';

const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads';
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];

function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

export function parseMultipartData(buffer, boundary) {
  const fields = {};
  const files = [];

  const boundaryBuf = Buffer.from('--' + boundary);
  const parts = splitBuffer(buffer, boundaryBuf);

  for (const part of parts) {
    if (part.length < 4) continue;

    const headerEnd = findSequence(part, Buffer.from('\r\n\r\n'));
    if (headerEnd === -1) continue;

    const headerStr = part.slice(0, headerEnd).toString('utf8');
    const body = part.slice(headerEnd + 4);

    // Remove trailing \r\n
    const content = body.slice(0, body.length - 2);

    const nameMatch = headerStr.match(/name="([^"]+)"/);
    const filenameMatch = headerStr.match(/filename="([^"]+)"/);
    const contentTypeMatch = headerStr.match(/Content-Type:\s*([^\r\n]+)/i);

    if (!nameMatch) continue;
    const fieldName = nameMatch[1];

    if (filenameMatch) {
      const originalName = filenameMatch[1];
      const mimeType = contentTypeMatch ? contentTypeMatch[1].trim() : 'application/octet-stream';
      files.push({ fieldName, originalName, mimeType, data: content });
    } else {
      fields[fieldName] = content.toString('utf8');
    }
  }

  return { fields, files };
}

function splitBuffer(buf, delimiter) {
  const parts = [];
  let start = 0;
  let pos = findSequence(buf, delimiter, start);
  while (pos !== -1) {
    parts.push(buf.slice(start, pos));
    start = pos + delimiter.length;
    if (buf[start] === 13 && buf[start + 1] === 10) start += 2;
    pos = findSequence(buf, delimiter, start);
  }
  if (start < buf.length) parts.push(buf.slice(start));
  return parts.filter(p => p.length > 0);
}

function findSequence(buf, seq, start = 0) {
  outer: for (let i = start; i <= buf.length - seq.length; i++) {
    for (let j = 0; j < seq.length; j++) {
      if (buf[i + j] !== seq[j]) continue outer;
    }
    return i;
  }
  return -1;
}

export function saveUploadedFile(fileData, subdir = 'tickets') {
  const { originalName, mimeType, data } = fileData;

  if (!ALLOWED_TYPES.includes(mimeType)) {
    throw new Error(`File type not allowed: ${mimeType}`);
  }

  const ext = extname(originalName).toLowerCase();
  if (!ALLOWED_EXTS.includes(ext)) {
    throw new Error(`File extension not allowed: ${ext}`);
  }

  if (data.length > MAX_FILE_SIZE) {
    throw new Error(`File too large. Maximum size is 5MB`);
  }

  const dir = join(UPLOAD_DIR, subdir);
  ensureDir(dir);

  const filename = `${Date.now()}_${randomBytes(8).toString('hex')}${ext}`;
  const filepath = join(dir, filename);

  const ws = createWriteStream(filepath);
  ws.write(data);
  ws.end();

  return `/uploads/${subdir}/${filename}`;
}

export function getBoundary(contentType) {
  if (!contentType) return null;
  const match = contentType.match(/boundary=([^\s;]+)/);
  return match ? match[1] : null;
}
