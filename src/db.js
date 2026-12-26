const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./auth');

function initDatabase(dbPath) {
  const resolvedPath = dbPath || path.join(__dirname, '..', 'data', 'store.db');
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      compare_at_cents INTEGER,
      stock INTEGER NOT NULL DEFAULT 0,
      rating REAL NOT NULL DEFAULT 4.5,
      review_count INTEGER NOT NULL DEFAULT 0,
      badge TEXT,
      image_url TEXT NOT NULL,
      short_description TEXT NOT NULL,
      description TEXT NOT NULL,
      specs_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'Confirmed',
      subtotal_cents INTEGER NOT NULL,
      shipping_cents INTEGER NOT NULL,
      tax_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      shipping_name TEXT NOT NULL,
      shipping_address TEXT NOT NULL,
      shipping_city TEXT NOT NULL,
      shipping_postal TEXT NOT NULL,
      payment_last4 TEXT NOT NULL DEFAULT '4242',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      unit_price_cents INTEGER NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0)
    );
  `);

  seedDatabase(db);
  return db;
}

function seedDatabase(db) {
  const productCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (productCount === 0) {
    const insertProduct = db.prepare(`
      INSERT INTO products (
        slug, name, category, price_cents, compare_at_cents, stock,
        rating, review_count, badge, image_url, short_description, description, specs_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedProducts = [
      {
        slug: 'aura-anc-headphones',
        name: 'Aura Studio ANC Headphones',
        category: 'Audio',
        price_cents: 18900,
        compare_at_cents: 22900,
        stock: 18,
        rating: 4.8,
        review_count: 142,
        badge: 'Bestseller',
        image_url: '/images/headphones.svg',
        short_description: 'Adaptive hybrid noise cancellation with 42-hour battery life and spatial audio.',
        description:
          'Engineered with custom 40mm beryllium drivers, Aura Studio delivers studio-grade clarity across deep lows and crisp highs. Memory-foam protein leather ear cushions and multipoint Bluetooth 5.4 keep you comfortable and connected through back-to-back focus sessions.',
        specs: ['40mm Custom Drivers', '42h Battery (ANC On)', 'USB-C Fast Charge (10m = 5h)', 'Bluetooth 5.4 Multipoint'],
      },
      {
        slug: 'keychron-tactile-keyboard',
        name: 'Nova75 Wireless Mechanical Keyboard',
        category: 'Workspace',
        price_cents: 14900,
        compare_at_cents: 16900,
        stock: 12,
        rating: 4.9,
        review_count: 96,
        badge: 'Top Rated',
        image_url: '/images/keyboard.svg',
        short_description: 'Hot-swappable 75% aluminum mechanical keyboard with gasket mount.',
        description:
          'Built on a CNC-machined aluminum frame with acoustic silicone dampening, the Nova75 provides a buttery tactile typing feel. Switch seamlessly between 3 Bluetooth devices, 2.4GHz low-latency wireless, or wired USB-C.',
        specs: ['75% Compact Layout', 'Hot-Swappable Switches', 'PBT Double-Shot Keycaps', '4000mAh Battery'],
      },
      {
        slug: 'pulse-smartwatch-pro',
        name: 'Pulse Horizon Smartwatch',
        category: 'Wearables',
        price_cents: 24900,
        compare_at_cents: 27900,
        stock: 9,
        rating: 4.7,
        review_count: 84,
        badge: 'New Arrival',
        image_url: '/images/watch.svg',
        short_description: 'AMOLED sapphire display, dual-band GPS, and 10-day battery endurance.',
        description:
          'Track workouts, recovery readiness, heart-rate variability, and sleep stages without daily charging anxiety. Housed in lightweight titanium with 5ATM water resistance and quick-release fluoroelastomer bands.',
        specs: ['1.43" AMOLED Sapphire', 'Dual-Band GPS', '5ATM Water Resistant', '10-Day Battery'],
      },
      {
        slug: 'lumina-desk-lamp',
        name: 'Lumina Asymmetric Desk Bar',
        category: 'Workspace',
        price_cents: 7900,
        compare_at_cents: null,
        stock: 25,
        rating: 4.6,
        review_count: 63,
        badge: null,
        image_url: '/images/lamp.svg',
        short_description: 'Glare-free monitor light bar with wireless rotary dimmer puck.',
        description:
          'Illuminates your desk surface without reflecting off your screen. Adjust color temperature smoothly from warm 2700K evening amber to crisp 6500K daylight using the weighted wireless aluminum dial.',
        specs: ['CRI 95+ True Color', '2700K-6500K Stepless', 'Wireless Rotary Dial', 'USB-C Powered'],
      },
      {
        slug: 'nomad-leather-sleeve',
        name: 'Nomad Everyday Tech Sling',
        category: 'Accessories',
        price_cents: 6800,
        compare_at_cents: 8500,
        stock: 30,
        rating: 4.8,
        review_count: 118,
        badge: 'Save 20%',
        image_url: '/images/bag.svg',
        short_description: 'Weatherproof recycled ballistic nylon sling with magnetic buckle.',
        description:
          'Designed for daily commutes and weekend travel. Features a microfiber-lined tablet pocket, quick-access key tether, hidden passport sleeve, and YKK AquaGuard zippers.',
        specs: ['6L Capacity', '1680D Recycled Nylon', 'Fits 11" Tablet', 'Magnetic Quick-Release'],
      },
      {
        slug: 'zenith-gan-charger',
        name: 'Zenith 140W GaN USB-C Hub',
        category: 'Electronics',
        price_cents: 8900,
        compare_at_cents: null,
        stock: 22,
        rating: 4.7,
        review_count: 71,
        badge: null,
        image_url: '/images/charger.svg',
        short_description: '4-port GaN power station capable of fast-charging two laptops simultaneously.',
        description:
          'Replace bulky power bricks with one compact gallium-nitride station. Intelligent PD 3.1 load balancing allocates up to 140W across three USB-C ports and one USB-A port while monitoring temperature 100 times per second.',
        specs: ['140W PD 3.1 Output', '3x USB-C + 1x USB-A', 'GaN Thermal Shield', 'Foldable Prongs'],
      },
      {
        slug: 'echo-portable-speaker',
        name: 'Echo Mini Waterproof Speaker',
        category: 'Audio',
        price_cents: 9500,
        compare_at_cents: 11500,
        stock: 15,
        rating: 4.6,
        review_count: 52,
        badge: null,
        image_url: '/images/speaker.svg',
        short_description: '360-degree acoustic radiator with IP67 dust and water protection.',
        description:
          'Compact enough to clip to a backpack yet engineered with dual passive bass radiators for room-filling sound. Pair two units wirelessly for true stereo separation.',
        specs: ['IP67 Waterproof', '18h Playtime', 'Stereo Pairing', 'USB-C Charge'],
      },
      {
        slug: 'verge-ergo-mouse',
        name: 'Verge Precision Wireless Mouse',
        category: 'Workspace',
        price_cents: 8400,
        compare_at_cents: 9900,
        stock: 7,
        rating: 4.9,
        review_count: 109,
        badge: 'Low Stock',
        image_url: '/images/mouse.svg',
        short_description: 'Mag-speed electromagnetic scroll wheel with 8000 DPI glass-track sensor.',
        description:
          'Crafted for developers and creators who live in long documents and timelines. Features whisper-quiet switches, thumb gesture controls, and tracks reliably even on clear glass desks.',
        specs: ['8000 DPI Optical Sensor', 'Mag-Speed Scroll Wheel', '70-Day USB-C Battery', '3-Device Switch'],
      },
    ];

    for (const p of seedProducts) {
      insertProduct.run(
        p.slug,
        p.name,
        p.category,
        p.price_cents,
        p.compare_at_cents,
        p.stock,
        p.rating,
        p.review_count,
        p.badge,
        p.image_url,
        p.short_description,
        p.description,
        JSON.stringify(p.specs)
      );
    }
  }

  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount === 0) {
    const demoPasswordHash = hashPassword('Demo@1234');
    const result = db
      .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run('Alex Rivera', 'alex@demo.com', demoPasswordHash);
    const demoUserId = Number(result.lastInsertRowid);

    const firstProduct = db.prepare('SELECT id, name, price_cents FROM products ORDER BY id LIMIT 1').get();
    if (firstProduct) {
      const subtotal = firstProduct.price_cents;
      const shipping = 0;
      const tax = Math.round(subtotal * 0.08);
      const total = subtotal + shipping + tax;
      const orderRes = db
        .prepare(
          `INSERT INTO orders (
            order_number, user_id, status, subtotal_cents, shipping_cents, tax_cents, total_cents,
            shipping_name, shipping_address, shipping_city, shipping_postal, payment_last4
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'ORD-2026-1001',
          demoUserId,
          'Delivered',
          subtotal,
          shipping,
          tax,
          total,
          'Alex Rivera',
          '742 Evergreen Terrace, Suite 4B',
          'Austin, TX',
          '78701',
          '4242'
        );

      db.prepare(
        `INSERT INTO order_items (order_id, product_id, product_name, unit_price_cents, quantity)
         VALUES (?, ?, ?, ?, ?)`
      ).run(Number(orderRes.lastInsertRowid), firstProduct.id, firstProduct.name, firstProduct.price_cents, 1);
    }
  }
}

module.exports = { initDatabase };
