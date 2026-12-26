const express = require('express');
const { requireAuth } = require('../auth');

function getCartSnapshot(db, userId) {
  const items = db
    .prepare(
      `SELECT ci.product_id, ci.quantity, p.name, p.slug, p.category, p.price_cents, p.stock, p.image_url
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       WHERE ci.user_id = ?
       ORDER BY ci.id ASC`
    )
    .all(userId);

  const subtotal_cents = items.reduce((sum, item) => sum + item.price_cents * item.quantity, 0);
  const shipping_cents = subtotal_cents === 0 || subtotal_cents >= 15000 ? 0 : 900;
  const tax_cents = Math.round(subtotal_cents * 0.08);
  const total_cents = subtotal_cents + shipping_cents + tax_cents;
  const total_quantity = items.reduce((sum, item) => sum + item.quantity, 0);

  return {
    items,
    summary: {
      subtotal_cents,
      shipping_cents,
      tax_cents,
      total_cents,
      total_quantity,
    },
  };
}

function createCartRouter(db) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    res.json(getCartSnapshot(db, req.user.userId));
  });

  router.post('/', (req, res) => {
    const productId = Number(req.body?.productId);
    const quantity = Math.max(1, Math.floor(Number(req.body?.quantity || 1)));

    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Valid productId is required.' });
    }

    const product = db.prepare('SELECT id, stock, name FROM products WHERE id = ?').get(productId);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const existing = db
      .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?')
      .get(req.user.userId, productId);

    const desiredQty = (existing ? existing.quantity : 0) + quantity;
    if (desiredQty > product.stock) {
      return res.status(400).json({
        error: `Only ${product.stock} unit(s) of ${product.name} available in stock.`,
      });
    }

    if (existing) {
      db.prepare(
        "UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE user_id = ? AND product_id = ?"
      ).run(desiredQty, req.user.userId, productId);
    } else {
      db.prepare('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)').run(
        req.user.userId,
        productId,
        desiredQty
      );
    }

    return res.json(getCartSnapshot(db, req.user.userId));
  });

  router.patch('/:productId', (req, res) => {
    const productId = Number(req.params.productId);
    const quantity = Math.floor(Number(req.body?.quantity));

    if (!Number.isInteger(productId) || Number.isNaN(quantity)) {
      return res.status(400).json({ error: 'Invalid productId or quantity.' });
    }

    if (quantity <= 0) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(
        req.user.userId,
        productId
      );
      return res.json(getCartSnapshot(db, req.user.userId));
    }

    const product = db.prepare('SELECT id, stock, name FROM products WHERE id = ?').get(productId);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    if (quantity > product.stock) {
      return res.status(400).json({
        error: `Only ${product.stock} unit(s) of ${product.name} available in stock.`,
      });
    }

    const existing = db
      .prepare('SELECT id FROM cart_items WHERE user_id = ? AND product_id = ?')
      .get(req.user.userId, productId);

    if (existing) {
      db.prepare(
        "UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE user_id = ? AND product_id = ?"
      ).run(quantity, req.user.userId, productId);
    } else {
      db.prepare('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)').run(
        req.user.userId,
        productId,
        quantity
      );
    }

    return res.json(getCartSnapshot(db, req.user.userId));
  });

  router.delete('/:productId', (req, res) => {
    const productId = Number(req.params.productId);
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(
      req.user.userId,
      productId
    );
    return res.json(getCartSnapshot(db, req.user.userId));
  });

  router.post('/sync', (req, res) => {
    const guestItems = Array.isArray(req.body?.items) ? req.body.items : [];
    for (const entry of guestItems) {
      const productId = Number(entry?.productId);
      const qty = Math.floor(Number(entry?.quantity || 0));
      if (!Number.isInteger(productId) || qty <= 0) continue;

      const product = db.prepare('SELECT id, stock FROM products WHERE id = ?').get(productId);
      if (!product || product.stock <= 0) continue;

      const existing = db
        .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?')
        .get(req.user.userId, productId);

      const mergedQty = Math.min(product.stock, (existing ? existing.quantity : 0) + qty);
      if (existing) {
        db.prepare(
          "UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE user_id = ? AND product_id = ?"
        ).run(mergedQty, req.user.userId, productId);
      } else {
        db.prepare('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)').run(
          req.user.userId,
          productId,
          mergedQty
        );
      }
    }

    return res.json(getCartSnapshot(db, req.user.userId));
  });

  return router;
}

module.exports = { createCartRouter, getCartSnapshot };
