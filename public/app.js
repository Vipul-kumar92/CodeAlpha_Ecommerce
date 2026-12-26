const state = {
  user: null,
  token: localStorage.getItem('novacart_token') || null,
  products: [],
  categories: [],
  selectedCategory: 'All',
  searchQuery: '',
  sort: 'featured',
  cart: {
    items: [],
    summary: { subtotal_cents: 0, shipping_cents: 0, tax_cents: 0, total_cents: 0, total_quantity: 0 },
  },
  guestCart: JSON.parse(localStorage.getItem('novacart_guest_cart') || '[]'),
  authMode: 'login',
  pendingCheckout: false,
};

const els = {
  catalogView: document.getElementById('catalogView'),
  productDetailView: document.getElementById('productDetailView'),
  ordersView: document.getElementById('ordersView'),
  checkoutView: document.getElementById('checkoutView'),
  productGrid: document.getElementById('productGrid'),
  categoryPills: document.getElementById('categoryPills'),
  searchInput: document.getElementById('searchInput'),
  sortSelect: document.getElementById('sortSelect'),
  cartBadge: document.getElementById('cartBadge'),
  cartDrawer: document.getElementById('cartDrawer'),
  cartBackdrop: document.getElementById('cartBackdrop'),
  cartItemsContainer: document.getElementById('cartItemsContainer'),
  cartFooter: document.getElementById('cartFooter'),
  shippingProgress: document.getElementById('shippingProgress'),
  authBtn: document.getElementById('authBtn'),
  authModal: document.getElementById('authModal'),
  authForm: document.getElementById('authForm'),
  authModalTitle: document.getElementById('authModalTitle'),
  authSubmitBtn: document.getElementById('authSubmitBtn'),
  registerNameField: document.getElementById('registerNameField'),
  authName: document.getElementById('authName'),
  authEmail: document.getElementById('authEmail'),
  authPassword: document.getElementById('authPassword'),
  authError: document.getElementById('authError'),
  tabLogin: document.getElementById('tabLogin'),
  tabRegister: document.getElementById('tabRegister'),
  ordersList: document.getElementById('ordersList'),
  checkoutSummary: document.getElementById('checkoutSummary'),
  checkoutForm: document.getElementById('checkoutForm'),
  checkoutError: document.getElementById('checkoutError'),
  toastContainer: document.getElementById('toastContainer'),
};

function formatMoney(cents) {
  return `$${(Number(cents || 0) / 100).toFixed(2)}`;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = String(text ?? '');
  return div.innerHTML;
}

function showToast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast${isError ? ' error' : ''}`;
  el.textContent = message;
  els.toastContainer.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function apiFetch(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

function computeGuestCartSnapshot() {
  const items = [];
  for (const entry of state.guestCart) {
    const product = state.products.find((p) => p.id === entry.productId);
    if (!product) continue;
    items.push({
      product_id: product.id,
      quantity: Math.min(entry.quantity, product.stock),
      name: product.name,
      slug: product.slug,
      category: product.category,
      price_cents: product.price_cents,
      stock: product.stock,
      image_url: product.image_url,
    });
  }
  const subtotal_cents = items.reduce((sum, i) => sum + i.price_cents * i.quantity, 0);
  const shipping_cents = subtotal_cents === 0 || subtotal_cents >= 15000 ? 0 : 900;
  const tax_cents = Math.round(subtotal_cents * 0.08);
  const total_cents = subtotal_cents + shipping_cents + tax_cents;
  const total_quantity = items.reduce((sum, i) => sum + i.quantity, 0);
  return { items, summary: { subtotal_cents, shipping_cents, tax_cents, total_cents, total_quantity } };
}

function saveGuestCart() {
  localStorage.setItem('novacart_guest_cart', JSON.stringify(state.guestCart));
}

async function refreshCart() {
  if (state.user && state.token) {
    state.cart = await apiFetch('/api/cart');
  } else {
    state.cart = computeGuestCartSnapshot();
  }
  els.cartBadge.textContent = state.cart.summary.total_quantity;
  renderCartDrawer();
}

async function addToCart(productId, quantity = 1) {
  try {
    if (state.user && state.token) {
      state.cart = await apiFetch('/api/cart', {
        method: 'POST',
        body: JSON.stringify({ productId, quantity }),
      });
    } else {
      const product = state.products.find((p) => p.id === productId);
      if (!product) return;
      const existing = state.guestCart.find((i) => i.productId === productId);
      const nextQty = (existing ? existing.quantity : 0) + quantity;
      if (nextQty > product.stock) {
        throw new Error(`Only ${product.stock} unit(s) available.`);
      }
      if (existing) existing.quantity = nextQty;
      else state.guestCart.push({ productId, quantity });
      saveGuestCart();
      state.cart = computeGuestCartSnapshot();
    }
    els.cartBadge.textContent = state.cart.summary.total_quantity;
    renderCartDrawer();
    openCartDrawer();
    showToast('Added to shopping cart');
  } catch (err) {
    showToast(err.message, true);
  }
}

async function updateCartQty(productId, quantity) {
  try {
    if (state.user && state.token) {
      state.cart = await apiFetch(`/api/cart/${productId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity }),
      });
    } else {
      if (quantity <= 0) {
        state.guestCart = state.guestCart.filter((i) => i.productId !== productId);
      } else {
        const product = state.products.find((p) => p.id === productId);
        if (product && quantity > product.stock) {
          throw new Error(`Only ${product.stock} unit(s) available.`);
        }
        const existing = state.guestCart.find((i) => i.productId === productId);
        if (existing) existing.quantity = quantity;
      }
      saveGuestCart();
      state.cart = computeGuestCartSnapshot();
    }
    els.cartBadge.textContent = state.cart.summary.total_quantity;
    renderCartDrawer();
    if (!els.checkoutView.classList.contains('hidden')) {
      renderCheckoutSummary();
    }
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderCartDrawer() {
  const { items, summary } = state.cart;
  const freeShippingThreshold = 15000;
  if (summary.subtotal_cents === 0) {
    els.shippingProgress.textContent = 'Free express shipping on orders over $150.00';
  } else if (summary.subtotal_cents >= freeShippingThreshold) {
    els.shippingProgress.textContent = 'You unlocked FREE express shipping!';
  } else {
    const remaining = freeShippingThreshold - summary.subtotal_cents;
    els.shippingProgress.textContent = `Add ${formatMoney(remaining)} more for free express shipping`;
  }

  if (items.length === 0) {
    els.cartItemsContainer.innerHTML = `<p class="muted">Your cart is currently empty. Add items from the catalog to begin.</p>`;
    els.cartFooter.innerHTML = '';
    return;
  }

  els.cartItemsContainer.innerHTML = items
    .map(
      (item) => `
      <div class="cart-item">
        <img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.name)}" />
        <div class="cart-item-info">
          <div class="cart-item-title">${escapeHtml(item.name)}</div>
          <div class="muted">${formatMoney(item.price_cents)} each</div>
          <div class="cart-item-controls">
            <div class="qty-stepper">
              <button type="button" onclick="window.__cartQty(${item.product_id}, ${item.quantity - 1})">-</button>
              <span>${item.quantity}</span>
              <button type="button" onclick="window.__cartQty(${item.product_id}, ${item.quantity + 1})">+</button>
            </div>
            <button type="button" class="btn btn-danger btn-sm" onclick="window.__cartQty(${item.product_id}, 0)">Remove</button>
          </div>
        </div>
      </div>
    `
    )
    .join('');

  els.cartFooter.innerHTML = `
    <div class="summary-row"><span>Subtotal</span><span>${formatMoney(summary.subtotal_cents)}</span></div>
    <div class="summary-row"><span>Shipping</span><span>${summary.shipping_cents === 0 ? 'Free' : formatMoney(summary.shipping_cents)}</span></div>
    <div class="summary-row"><span>Estimated Tax (8%)</span><span>${formatMoney(summary.tax_cents)}</span></div>
    <div class="summary-row total"><span>Total</span><span>${formatMoney(summary.total_cents)}</span></div>
    <button type="button" class="btn btn-primary btn-block" id="proceedCheckoutBtn">Proceed to Checkout</button>
  `;

  document.getElementById('proceedCheckoutBtn').addEventListener('click', () => {
    closeCartDrawer();
    if (!state.user) {
      state.pendingCheckout = true;
      openAuthModal('login');
      showToast('Please sign in or create an account to complete checkout.');
      return;
    }
    navigate('#/checkout');
  });
}

window.__cartQty = (productId, qty) => updateCartQty(productId, qty);

function openCartDrawer() {
  els.cartBackdrop.classList.remove('hidden');
  els.cartDrawer.classList.remove('hidden');
}

function closeCartDrawer() {
  els.cartBackdrop.classList.add('hidden');
  els.cartDrawer.classList.add('hidden');
}

function showView(viewEl) {
  [els.catalogView, els.productDetailView, els.ordersView, els.checkoutView].forEach((v) =>
    v.classList.add('hidden')
  );
  viewEl.classList.remove('hidden');
}

function renderCategories() {
  const names = ['All', ...state.categories.map((c) => c.category)];
  els.categoryPills.innerHTML = names
    .map(
      (cat) => `
      <button type="button" class="pill-btn ${state.selectedCategory === cat ? 'active' : ''}" data-category="${escapeHtml(cat)}">
        ${escapeHtml(cat)}
      </button>
    `
    )
    .join('');

  els.categoryPills.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedCategory = btn.dataset.category;
      renderCategories();
      loadProducts();
    });
  });
}

function renderProductCard(p) {
  return `
    <article class="product-card">
      <div class="product-thumb" onclick="window.__openProduct(${p.id})">
        <img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" />
        ${p.badge ? `<span class="product-badge">${escapeHtml(p.badge)}</span>` : ''}
      </div>
      <div class="product-body">
        <div class="product-meta">
          <span>${escapeHtml(p.category)}</span>
          <span>★ ${p.rating.toFixed(1)} (${p.review_count})</span>
        </div>
        <h3 class="product-title" onclick="window.__openProduct(${p.id})">${escapeHtml(p.name)}</h3>
        <p class="product-desc">${escapeHtml(p.short_description)}</p>
        <div class="product-footer">
          <div class="price-block">
            <span class="price-now">${formatMoney(p.price_cents)}</span>
            ${p.compare_at_cents ? `<span class="price-was">${formatMoney(p.compare_at_cents)}</span>` : ''}
          </div>
          <button type="button" class="btn btn-primary btn-sm" ${p.stock <= 0 ? 'disabled' : ''} onclick="window.__addCart(${p.id})">
            ${p.stock <= 0 ? 'Out of Stock' : 'Add to Cart'}
          </button>
        </div>
      </div>
    </article>
  `;
}

window.__openProduct = (id) => navigate(`#/product/${id}`);
window.__addCart = (id) => addToCart(id, 1);

async function loadProducts() {
  const params = new URLSearchParams();
  if (state.searchQuery) params.set('search', state.searchQuery);
  if (state.selectedCategory !== 'All') params.set('category', state.selectedCategory);
  if (state.sort) params.set('sort', state.sort);

  const data = await apiFetch(`/api/products?${params.toString()}`);
  if (state.selectedCategory === 'All' && !state.searchQuery) {
    state.products = data.products;
  }

  if (data.products.length === 0) {
    els.productGrid.innerHTML = `<div class="card"><p class="muted">No products matched your filter. Try clearing the search query.</p></div>`;
    return;
  }
  els.productGrid.innerHTML = data.products.map(renderProductCard).join('');
}

async function renderProductDetails(id) {
  showView(els.productDetailView);
  els.productDetailView.innerHTML = `<div class="card">Loading product details...</div>`;
  try {
    const { product, related } = await apiFetch(`/api/products/${id}`);
    let detailQty = 1;

    els.productDetailView.innerHTML = `
      <div class="detail-back">
        <button type="button" class="btn btn-secondary" id="backToCatalogBtn">&larr; Back to Catalog</button>
      </div>
      <div class="detail-grid">
        <div class="detail-image">
          <img src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.name)}" />
        </div>
        <div>
          <div class="product-meta">
            <span>${escapeHtml(product.category)}</span>
            <span>★ ${product.rating.toFixed(1)} (${product.review_count} reviews)</span>
          </div>
          <h1>${escapeHtml(product.name)}</h1>
          <div class="price-block" style="margin: 12px 0;">
            <span class="price-now" style="font-size:1.5rem;">${formatMoney(product.price_cents)}</span>
            ${product.compare_at_cents ? `<span class="price-was">${formatMoney(product.compare_at_cents)}</span>` : ''}
          </div>
          <p>${escapeHtml(product.description)}</p>
          <p class="muted">Availability: <strong>${product.stock > 0 ? `${product.stock} in stock` : 'Out of stock'}</strong></p>
          <ul class="detail-specs">
            ${product.specs.map((spec) => `<li>${escapeHtml(spec)}</li>`).join('')}
          </ul>
          <div class="detail-actions">
            <div class="qty-stepper">
              <button type="button" id="detailQtyMinus">-</button>
              <span id="detailQtyValue">1</span>
              <button type="button" id="detailQtyPlus">+</button>
            </div>
            <button type="button" class="btn btn-primary" id="detailAddBtn" ${product.stock <= 0 ? 'disabled' : ''}>
              ${product.stock <= 0 ? 'Out of Stock' : 'Add to Cart'}
            </button>
          </div>
        </div>
      </div>

      ${
        related.length > 0
          ? `<div class="related-section">
              <h3>More in ${escapeHtml(product.category)}</h3>
              <div class="product-grid">${related.map(renderProductCard).join('')}</div>
            </div>`
          : ''
      }
    `;

    document.getElementById('backToCatalogBtn').addEventListener('click', () => navigate('#/'));
    document.getElementById('detailQtyMinus').addEventListener('click', () => {
      detailQty = Math.max(1, detailQty - 1);
      document.getElementById('detailQtyValue').textContent = detailQty;
    });
    document.getElementById('detailQtyPlus').addEventListener('click', () => {
      detailQty = Math.min(Math.max(1, product.stock), detailQty + 1);
      document.getElementById('detailQtyValue').textContent = detailQty;
    });
    document.getElementById('detailAddBtn').addEventListener('click', () => addToCart(product.id, detailQty));
  } catch (err) {
    els.productDetailView.innerHTML = `<div class="card"><p class="form-error">${escapeHtml(err.message)}</p><button class="btn btn-secondary mt-16" onclick="location.hash='#/'">Return to Store</button></div>`;
  }
}

function renderCheckoutSummary() {
  const { items, summary } = state.cart;
  if (items.length === 0) {
    els.checkoutSummary.innerHTML = `<p class="muted">Your cart is empty.</p>`;
    return;
  }
  els.checkoutSummary.innerHTML = `
    <h3>Order Summary</h3>
    <div style="margin-bottom: 14px;">
      ${items
        .map(
          (i) => `
          <div class="order-line">
            <span>${escapeHtml(i.name)} &times; ${i.quantity}</span>
            <strong>${formatMoney(i.price_cents * i.quantity)}</strong>
          </div>
        `
        )
        .join('')}
    </div>
    <div class="summary-row"><span>Subtotal</span><span>${formatMoney(summary.subtotal_cents)}</span></div>
    <div class="summary-row"><span>Shipping</span><span>${summary.shipping_cents === 0 ? 'Free' : formatMoney(summary.shipping_cents)}</span></div>
    <div class="summary-row"><span>Tax (8%)</span><span>${formatMoney(summary.tax_cents)}</span></div>
    <div class="summary-row total"><span>Order Total</span><span>${formatMoney(summary.total_cents)}</span></div>
  `;
}

async function renderOrdersView() {
  showView(els.ordersView);
  if (!state.user) {
    els.ordersList.innerHTML = `
      <div class="card">
        <p>Please sign in to view your order history.</p>
        <button type="button" class="btn btn-primary mt-16" id="ordersSignInBtn">Sign In</button>
      </div>
    `;
    document.getElementById('ordersSignInBtn').addEventListener('click', () => openAuthModal('login'));
    return;
  }

  els.ordersList.innerHTML = `<div class="card">Loading your orders...</div>`;
  try {
    const { orders } = await apiFetch('/api/orders');
    if (orders.length === 0) {
      els.ordersList.innerHTML = `<div class="card"><p class="muted">You haven't placed any orders yet.</p></div>`;
      return;
    }

    els.ordersList.innerHTML = orders
      .map(
        (order) => `
        <article class="order-card">
          <div class="order-top">
            <div>
              <strong>${escapeHtml(order.order_number)}</strong>
              <div class="muted" style="font-size:0.84rem;">Placed on ${escapeHtml(order.created_at)} &bull; Ship to ${escapeHtml(order.shipping_name)}, ${escapeHtml(order.shipping_city)}</div>
            </div>
            <div style="text-align:right;">
              <span class="status-pill">${escapeHtml(order.status)}</span>
              <div style="font-weight:700;margin-top:4px;">${formatMoney(order.total_cents)}</div>
            </div>
          </div>
          ${order.items
            .map(
              (item) => `
              <div class="order-line">
                <span>${escapeHtml(item.product_name)} &times; ${item.quantity}</span>
                <span>${formatMoney(item.unit_price_cents * item.quantity)}</span>
              </div>
            `
            )
            .join('')}
        </article>
      `
      )
      .join('');
  } catch (err) {
    els.ordersList.innerHTML = `<div class="card form-error">${escapeHtml(err.message)}</div>`;
  }
}

function updateAuthButton() {
  if (state.user) {
    els.authBtn.textContent = `${state.user.name.split(' ')[0]} (Sign Out)`;
  } else {
    els.authBtn.textContent = 'Sign In';
  }
}

function openAuthModal(mode = 'login') {
  state.authMode = mode;
  els.authError.classList.add('hidden');
  if (mode === 'register') {
    els.tabRegister.classList.add('active');
    els.tabLogin.classList.remove('active');
    els.registerNameField.classList.remove('hidden');
    els.authName.required = true;
    els.authModalTitle.textContent = 'Create Your Account';
    els.authSubmitBtn.textContent = 'Create Account';
  } else {
    els.tabLogin.classList.add('active');
    els.tabRegister.classList.remove('active');
    els.registerNameField.classList.add('hidden');
    els.authName.required = false;
    els.authModalTitle.textContent = 'Sign In to NovaCart';
    els.authSubmitBtn.textContent = 'Sign In';
  }
  els.authModal.classList.remove('hidden');
}

function closeAuthModal() {
  els.authModal.classList.add('hidden');
}

async function handleLoginSuccess(data) {
  state.token = data.token;
  state.user = data.user;
  localStorage.setItem('novacart_token', data.token);
  updateAuthButton();
  closeAuthModal();

  if (state.guestCart.length > 0) {
    await apiFetch('/api/cart/sync', {
      method: 'POST',
      body: JSON.stringify({ items: state.guestCart }),
    });
    state.guestCart = [];
    saveGuestCart();
  }

  await refreshCart();
  showToast(`Welcome back, ${data.user.name}!`);

  if (state.pendingCheckout) {
    state.pendingCheckout = false;
    navigate('#/checkout');
  } else if (!els.ordersView.classList.contains('hidden')) {
    renderOrdersView();
  }
}

function navigate(hash) {
  if (window.location.hash !== hash) {
    window.location.hash = hash;
  } else {
    handleRoute();
  }
}

async function handleRoute() {
  const hash = window.location.hash || '#/';
  if (hash.startsWith('#/product/')) {
    const id = hash.replace('#/product/', '');
    await renderProductDetails(id);
  } else if (hash === '#/orders') {
    await renderOrdersView();
  } else if (hash === '#/checkout') {
    if (!state.user) {
      state.pendingCheckout = true;
      openAuthModal('login');
      return;
    }
    showView(els.checkoutView);
    if (state.user && !document.getElementById('shippingName').value) {
      document.getElementById('shippingName').value = state.user.name;
    }
    renderCheckoutSummary();
  } else {
    showView(els.catalogView);
    await loadProducts();
  }
}

function bindEvents() {
  els.brandLink.addEventListener('click', (e) => {
    e.preventDefault();
    navigate('#/');
  });
  document.getElementById('navCatalogBtn').addEventListener('click', () => navigate('#/'));
  document.getElementById('navOrdersBtn').addEventListener('click', () => navigate('#/orders'));
  document.getElementById('backToShopFromOrders').addEventListener('click', () => navigate('#/'));
  document.getElementById('backToShopFromCheckout').addEventListener('click', () => navigate('#/'));

  document.getElementById('openCartBtn').addEventListener('click', openCartDrawer);
  document.getElementById('closeCartBtn').addEventListener('click', closeCartDrawer);
  els.cartBackdrop.addEventListener('click', closeCartDrawer);

  els.authBtn.addEventListener('click', () => {
    if (state.user) {
      state.user = null;
      state.token = null;
      localStorage.removeItem('novacart_token');
      updateAuthButton();
      refreshCart();
      showToast('Signed out');
      if (!els.ordersView.classList.contains('hidden')) renderOrdersView();
    } else {
      openAuthModal('login');
    }
  });

  document.getElementById('closeAuthModal').addEventListener('click', closeAuthModal);
  els.tabLogin.addEventListener('click', () => openAuthModal('login'));
  els.tabRegister.addEventListener('click', () => openAuthModal('register'));

  document.getElementById('fillDemoBtn').addEventListener('click', async () => {
    openAuthModal('login');
    els.authEmail.value = 'alex@demo.com';
    els.authPassword.value = 'Demo@1234';
    els.authForm.dispatchEvent(new Event('submit', { cancelable: true }));
  });

  els.authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.authError.classList.add('hidden');
    try {
      const endpoint = state.authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        state.authMode === 'register'
          ? {
              name: els.authName.value.trim(),
              email: els.authEmail.value.trim(),
              password: els.authPassword.value,
            }
          : {
              email: els.authEmail.value.trim(),
              password: els.authPassword.value,
            };
      const data = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      await handleLoginSuccess(data);
    } catch (err) {
      els.authError.textContent = err.message;
      els.authError.classList.remove('hidden');
    }
  });

  els.checkoutForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.checkoutError.classList.add('hidden');
    const payload = {
      shippingName: document.getElementById('shippingName').value.trim(),
      shippingAddress: document.getElementById('shippingAddress').value.trim(),
      shippingCity: document.getElementById('shippingCity').value.trim(),
      shippingPostal: document.getElementById('shippingPostal').value.trim(),
      cardNumber: document.getElementById('cardNumber').value.trim(),
    };
    try {
      const { order } = await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshCart();
      await loadProducts();
      showToast(`Order ${order.order_number} confirmed!`);
      navigate('#/orders');
    } catch (err) {
      els.checkoutError.textContent = err.message;
      els.checkoutError.classList.remove('hidden');
    }
  });

  let searchTimer;
  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.searchQuery = els.searchInput.value.trim();
      if (window.location.hash && window.location.hash !== '#/') {
        navigate('#/');
      } else {
        loadProducts();
      }
    }, 200);
  });

  els.sortSelect.addEventListener('change', () => {
    state.sort = els.sortSelect.value;
    loadProducts();
  });

  window.addEventListener('hashchange', handleRoute);
}

async function init() {
  bindEvents();

  if (state.token) {
    try {
      const { user } = await apiFetch('/api/auth/me');
      state.user = user;
    } catch {
      state.token = null;
      localStorage.removeItem('novacart_token');
    }
  }
  updateAuthButton();

  const catData = await apiFetch('/api/products/categories');
  state.categories = catData.categories;
  renderCategories();

  await loadProducts();
  await refreshCart();
  await handleRoute();
}

init();
