const assert = require('node:assert/strict');
const { createApp } = require('../server');

async function run() {
  const { app, db } = createApp({ dbPath: ':memory:' });
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Health & Catalog
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);

    const listRes = await fetch(`${base}/api/products`);
    assert.equal(listRes.status, 200);
    const { products } = await listRes.json();
    assert.ok(products.length >= 8, 'Expected seeded products');

    const detailRes = await fetch(`${base}/api/products/${products[0].id}`);
    assert.equal(detailRes.status, 200);
    const detailData = await detailRes.json();
    assert.equal(detailData.product.id, products[0].id);
    assert.ok(Array.isArray(detailData.related));

    // 2. Register & Login
    const regRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Taylor Test', email: 'taylor@test.com', password: 'Password123' }),
    });
    assert.equal(regRes.status, 201);
    const { token, user } = await regRes.json();
    assert.ok(token);
    assert.equal(user.email, 'taylor@test.com');

    // 3. Cart operations
    const targetProduct = products[1];
    const initialStock = targetProduct.stock;

    const addRes = await fetch(`${base}/api/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ productId: targetProduct.id, quantity: 2 }),
    });
    assert.equal(addRes.status, 200);
    const cartData = await addRes.json();
    assert.equal(cartData.summary.total_quantity, 2);

    // 4. Checkout & Stock Decrement
    const orderRes = await fetch(`${base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        shippingName: 'Taylor Test',
        shippingAddress: '100 Market St',
        shippingCity: 'San Francisco, CA',
        shippingPostal: '94105',
        cardNumber: '4242 4242 4242 4242',
      }),
    });
    assert.equal(orderRes.status, 201);
    const { order } = await orderRes.json();
    assert.equal(order.items.length, 1);
    assert.equal(order.items[0].quantity, 2);

    const updatedProductRes = await fetch(`${base}/api/products/${targetProduct.id}`);
    const updatedProductData = await updatedProductRes.json();
    assert.equal(updatedProductData.product.stock, initialStock - 2);

    const cartAfterRes = await fetch(`${base}/api/cart`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const cartAfter = await cartAfterRes.json();
    assert.equal(cartAfter.summary.total_quantity, 0);

    console.log('Task 1 (CodeAlpha_EcommerceStore) verification passed!');
  } finally {
    server.close();
    db.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
