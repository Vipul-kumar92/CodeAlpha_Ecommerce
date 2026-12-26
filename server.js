const path = require('node:path');
const express = require('express');
const { initDatabase } = require('./src/db');
const { createAuthRouter } = require('./src/routes/auth');
const { createProductsRouter } = require('./src/routes/products');
const { createCartRouter } = require('./src/routes/cart');
const { createOrdersRouter } = require('./src/routes/orders');

function createApp({ dbPath } = {}) {
  const db = initDatabase(dbPath);
  const app = express();

  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'CodeAlpha_EcommerceStore' });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/products', createProductsRouter(db));
  app.use('/api/cart', createCartRouter(db));
  app.use('/api/orders', createOrdersRouter(db));

  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: 'API endpoint not found.' });
    }
    return res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  return { app, db };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3001);
  const { app } = createApp();
  app.listen(port, () => {
    console.log(`CodeAlpha E-commerce Store listening at http://localhost:${port}`);
  });
}

module.exports = { createApp };
