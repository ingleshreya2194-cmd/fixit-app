import { getDb } from '../db.js';
import { ok, notFound, badRequest, parseBody, serverError } from '../utils/helpers.js';
import { requireAdmin } from '../middleware/auth.js';

export function handleCategories(req, res, pathname) {
  const path = pathname.replace('/api/categories', '');

  if (path === '' && req.method === 'GET') return getCategories(req, res);
  if (path === '' && req.method === 'POST') return createCategory(req, res);

  const match = path.match(/^\/(\d+)$/);
  if (match) {
    const id = parseInt(match[1]);
    if (req.method === 'GET') return getCategoryById(req, res, id);
    if (req.method === 'PUT') return updateCategory(req, res, id);
  }

  badRequest(res, 'Category route not found');
}

function getCategories(req, res) {
  try {
    const db = getDb();
    const url = new URL(req.url, 'http://localhost');
    const activeOnly = url.searchParams.get('active') !== 'false';

    const categories = db.prepare(`
      SELECT c.*, 
        (SELECT COUNT(*) FROM providers p WHERE p.category_id = c.id AND p.verification_status = 'approved' AND p.availability = 1) as provider_count
      FROM categories c
      ${activeOnly ? 'WHERE c.is_active = 1' : ''}
      ORDER BY c.id ASC
    `).all();

    ok(res, { categories });
  } catch (e) {
    serverError(res, 'Failed to fetch categories');
  }
}

function getCategoryById(req, res, id) {
  try {
    const db = getDb();
    const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    if (!category) return notFound(res, 'Category not found');
    ok(res, { category });
  } catch (e) {
    serverError(res, 'Failed to fetch category');
  }
}

async function createCategory(req, res) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const body = await parseBody(req);
    const { name, slug, description, icon, starting_price } = body;

    if (!name || !slug) return badRequest(res, 'Name and slug are required');

    const db = getDb();
    db.prepare(`INSERT INTO categories (name, slug, description, icon, starting_price) VALUES (?, ?, ?, ?, ?)`)
      .run(name, slug, description || '', icon || '🔧', parseFloat(starting_price) || 0);

    ok(res, {}, 'Category created');
  } catch (e) {
    serverError(res, 'Failed to create category');
  }
}

async function updateCategory(req, res, id) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const body = await parseBody(req);
    const { name, description, icon, starting_price, is_active } = body;

    const db = getDb();
    db.prepare(`UPDATE categories SET name=COALESCE(?,name), description=COALESCE(?,description),
      icon=COALESCE(?,icon), starting_price=COALESCE(?,starting_price),
      is_active=COALESCE(?,is_active) WHERE id=?`)
      .run(name, description, icon, starting_price != null ? parseFloat(starting_price) : null,
        is_active != null ? (is_active ? 1 : 0) : null, id);

    ok(res, {}, 'Category updated');
  } catch (e) {
    serverError(res, 'Failed to update category');
  }
}
