const express = require('express');

function formatProduct(row) {
  let specs = [];
  try {
    specs = JSON.parse(row.specs_json || '[]');
  } catch {
    specs = [];
  }
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    price_cents: row.price_cents,
    compare_at_cents: row.compare_at_cents,
    stock: row.stock,
    rating: row.rating,
    review_count: row.review_count,
    badge: row.badge,
    image_url: row.image_url,
    short_description: row.short_description,
    description: row.description,
    specs,
  };
}

function createProductsRouter(db) {
  const router = express.Router();

  router.get('/categories', (_req, res) => {
    const rows = db
      .prepare('SELECT category, COUNT(*) AS count FROM products GROUP BY category ORDER BY category ASC')
      .all();
    res.json({ categories: rows });
  });

  router.get('/', (req, res) => {
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();
    const sort = String(req.query.sort || 'featured').trim();

    const conditions = [];
    const params = [];

    if (search) {
      conditions.push('(name LIKE ? OR short_description LIKE ? OR category LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    if (category && category !== 'All') {
      conditions.push('category = ?');
      params.push(category);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    let orderClause = 'ORDER BY id ASC';
    if (sort === 'price_asc') orderClause = 'ORDER BY price_cents ASC';
    else if (sort === 'price_desc') orderClause = 'ORDER BY price_cents DESC';
    else if (sort === 'rating') orderClause = 'ORDER BY rating DESC, review_count DESC';

    const rows = db
      .prepare(`SELECT * FROM products ${whereClause} ${orderClause}`)
      .all(...params);

    res.json({ products: rows.map(formatProduct) });
  });

  router.get('/:id', (req, res) => {
    const idParam = Number(req.params.id);
    const row = Number.isInteger(idParam)
      ? db.prepare('SELECT * FROM products WHERE id = ?').get(idParam)
      : db.prepare('SELECT * FROM products WHERE slug = ?').get(req.params.id);

    if (!row) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const relatedRows = db
      .prepare('SELECT * FROM products WHERE category = ? AND id != ? ORDER BY rating DESC LIMIT 3')
      .all(row.category, row.id);

    return res.json({
      product: formatProduct(row),
      related: relatedRows.map(formatProduct),
    });
  });

  return router;
}

module.exports = { createProductsRouter };
