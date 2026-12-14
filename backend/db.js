import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const DB_PATH = process.env.DB_PATH || './fixit.db';

let db;

export function getDb() {
  if (!db) {
    db = new DatabaseSync(DB_PATH);
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('PRAGMA synchronous = NORMAL');
  }
  return db;
}

export function initDb() {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT,
      role TEXT NOT NULL DEFAULT 'customer',
      district TEXT,
      address TEXT,
      avatar TEXT,
      account_status TEXT NOT NULL DEFAULT 'active',
      email_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      session_token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS otps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      purpose TEXT NOT NULL DEFAULT 'verify',
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT,
      icon TEXT,
      starting_price REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS providers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      main_trade TEXT NOT NULL,
      category_id INTEGER,
      skills TEXT,
      experience INTEGER DEFAULT 0,
      hourly_rate REAL DEFAULT 0,
      description TEXT,
      average_rating REAL DEFAULT 0,
      review_count INTEGER DEFAULT 0,
      verification_status TEXT NOT NULL DEFAULT 'pending',
      availability INTEGER NOT NULL DEFAULT 1,
      latitude REAL,
      longitude REAL,
      service_radius INTEGER DEFAULT 10,
      work_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id)
    );

    CREATE TABLE IF NOT EXISTS provider_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider_id INTEGER NOT NULL,
      document_type TEXT NOT NULL,
      file_path TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_reference TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL,
      provider_id INTEGER,
      category_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      photographs TEXT DEFAULT '[]',
      urgency TEXT NOT NULL DEFAULT 'normal',
      latitude REAL,
      longitude REAL,
      address TEXT NOT NULL,
      district TEXT,
      pincode TEXT,
      appointment_date TEXT,
      time_slot TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      proposed_amount REAL,
      final_amount REAL,
      payment_method TEXT DEFAULT 'cash',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES providers(id),
      FOREIGN KEY (category_id) REFERENCES categories(id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      message TEXT NOT NULL,
      message_type TEXT NOT NULL DEFAULT 'text',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS price_proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      note TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL,
      provider_id INTEGER NOT NULL,
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      comment TEXT,
      is_moderated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES requests(id),
      FOREIGN KEY (customer_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES providers(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'info',
      related_request_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (related_request_id) REFERENCES requests(id)
    );

    CREATE TABLE IF NOT EXISTS disputes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      raised_by INTEGER NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      admin_note TEXT,
      resolved_by INTEGER,
      resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (request_id) REFERENCES requests(id),
      FOREIGN KEY (raised_by) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(session_token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_requests_customer ON requests(customer_id);
    CREATE INDEX IF NOT EXISTS idx_requests_provider ON requests(provider_id);
    CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status);
    CREATE INDEX IF NOT EXISTS idx_messages_request ON messages(request_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_otps_email ON otps(email);
  `);

  seedCategories(db);
  seedAdmin(db);

  console.log('[DB] Database initialized successfully');
  return db;
}

function seedCategories(db) {
  const count = db.prepare('SELECT COUNT(*) as c FROM categories').get();
  if (count.c > 0) return;

  const categories = [
    { name: 'Plumbing Services', slug: 'plumbing', description: 'Pipe repairs, leaks, drainage, water heater installation and all plumbing needs.', icon: '🔧', starting_price: 299 },
    { name: 'Electrical Works', slug: 'electrical', description: 'Wiring, switchboard repairs, fan installation, short circuits and electrical safety.', icon: '⚡', starting_price: 349 },
    { name: 'Carpentry & Woodwork', slug: 'carpentry', description: 'Furniture repair, door/window fixing, custom woodwork and cabinet installation.', icon: '🪚', starting_price: 399 },
    { name: 'AC Repair & HVAC', slug: 'ac-hvac', description: 'AC servicing, gas refill, installation, cooling issues and HVAC maintenance.', icon: '❄️', starting_price: 499 },
    { name: 'Appliance Repair', slug: 'appliance', description: 'Washing machine, refrigerator, microwave, TV and all home appliance repairs.', icon: '🔌', starting_price: 299 },
    { name: 'Painting & Waterproofing', slug: 'painting', description: 'Interior/exterior painting, wall textures, waterproofing and surface finishing.', icon: '🎨', starting_price: 999 },
    { name: 'Cleaning Services', slug: 'cleaning', description: 'Deep cleaning, sofa cleaning, bathroom sanitization and post-construction cleanup.', icon: '🧹', starting_price: 599 },
    { name: 'Other Home Repairs', slug: 'other', description: 'Any other home repair or maintenance service not listed above.', icon: '🏠', starting_price: 199 }
  ];

  const stmt = db.prepare(`INSERT INTO categories (name, slug, description, icon, starting_price) VALUES (?, ?, ?, ?, ?)`);
  for (const c of categories) {
    stmt.run(c.name, c.slug, c.description, c.icon, c.starting_price);
  }
  console.log('[DB] Categories seeded');
}

function seedAdmin(db) {
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@fixit.com';
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
  if (existing) return;

  const adminPass = process.env.ADMIN_PASSWORD || 'Admin@123456';
  const hash = createHash('sha256').update(adminPass + 'fixit_salt_2024').digest('hex');

  db.prepare(`INSERT INTO users (full_name, email, password_hash, role, account_status, email_verified)
    VALUES (?, ?, ?, 'admin', 'active', 1)`).run('Administrator', adminEmail, hash);
  console.log('[DB] Admin user seeded:', adminEmail);
}
