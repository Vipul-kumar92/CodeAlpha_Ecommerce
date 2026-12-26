const express = require('express');
const { requireAuth } = require('../auth');

function attachOrderItems(db, orders) {
  const getItems = db.prepare(
    `SELECT oi.product_id, oi.product_name, oi.unit_price_cents, oi.quantity, p.image_url
     FROM order_items oi
     LEFT JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = ?`
  );
  return orders.map((order) => ({
    ...order,
    items: getItems.all(order.id),
  }));
}

function createOrdersRouter(db) {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    const orders = db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC')
      .all(req.user.userId);
    return res.json({ orders: attachOrderItems(db, orders) });
  });

  router.get('/:id', (req, res) => {
    const order = db
      .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
      .get(Number(req.params.id), req.user.userId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    return res.json({ order: attachOrderItems(db, [order])[0] });
  });

  router.post('/', (req, res) => {
    const shippingName = String(req.body?.shippingName || '').trim();
    const shippingAddress = String(req.body?.shippingAddress || '').trim();
    const shippingCity = String(req.body?.shippingCity || '').trim();
    const shippingPostal = String(req.body?.shippingPostal || '').trim();
    const cardNumber = String(req.body?.cardNumber || '4242').replace(/\s+/g, '');

    if (!shippingName || !shippingAddress || !shippingCity || !shippingPostal) {
      return res.status(400).json({ error: 'All shipping address fields are required.' });
    }

    const paymentLast4 = cardNumber.slice(-4).padStart(4, '4');

    try {
      db.exec('BEGIN IMMEDIATE;');

      const cartRows = db
        .prepare(
          `SELECT ci.product_id, ci.quantity, p.name, p.price_cents, p.stock
           FROM cart_items ci
           JOIN products p ON p.id = ci.product_id
           WHERE ci.user_id = ?`
        )
        .all(req.user.userId);

      if (cartRows.length === 0) {
        db.exec('ROLLBACK;');
        return res.status(400).json({ error: 'Your shopping cart is empty.' });
      }

      for (const item of cartRows) {
        if (item.quantity > item.stock) {
          db.exec('ROLLBACK;');
          return res.status(400).json({
            error: `Insufficient stock for ${item.name}. Available: ${item.stock}.`,
          });
        }
      }

      const subtotal = cartRows.reduce((sum, item) => sum + item.price_cents * item.quantity, 0);
      const shipping = subtotal >= 15000 ? 0 : 900;
      const tax = Math.round(subtotal * 0.08);
      const total = subtotal + shipping + tax;

      const orderNumber = `ORD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString().slice(-3)}`;

      const orderRes = db
        .prepare(
          `INSERT INTO orders (
            order_number, user_id, status, subtotal_cents, shipping_cents, tax_cents, total_cents,
            shipping_name, shipping_address, shipping_city, shipping_postal, payment_last4
          ) VALUES (?, ?, 'Confirmed', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          orderNumber,
          req.user.userId,
          subtotal,
          shipping,
          tax,
          total,
          shippingName,
          shippingAddress,
          shippingCity,
          shippingPostal,
          paymentLast4
        );

      const orderId = Number(orderRes.lastInsertRowid);
      const insertOrderItem = db.prepare(
        'INSERT INTO order_items (order_id, product_id, product_name, unit_price_cents, quantity) VALUES (?, ?, ?, ?, ?)'
      );
      const decrementStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');

      for (const item of cartRows) {
        insertOrderItem.run(orderId, item.product_id, item.name, item.price_cents, item.quantity);
        decrementStock.run(item.quantity, item.product_id);
      }

      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.userId);
      db.exec('COMMIT;');

      const createdOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
      return res.status(201).json({ order: attachOrderItems(db, [createdOrder])[0] });
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore rollback error if not in transaction
      }
      return res.status(500).json({ error: 'Order processing failed.', details: err.message });
    }
  });

  return router;
}

module.exports = { createOrdersRouter };
