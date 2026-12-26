# CodeAlpha_EcommerceStore (Task 1)

A full-stack e-commerce storefront (**NovaCart**) built with **HTML, CSS, Vanilla JavaScript**, **Node.js + Express.js**, and **SQLite** (`node:sqlite`).

## Features
- **Product Catalog & Filtering:** Browse products with live search, category filters, and sorting (featured, price low-to-high, price high-to-low, top rated).
- **Product Details Page:** Dedicated view (`#/product/:id`) with full description, specifications, stock availability, quantity selector, and related products.
- **Shopping Cart:** Slide-over cart drawer with quantity controls, free-shipping progress bar, automatic tax/shipping calculation, and guest-to-account cart synchronization on sign-in.
- **User Authentication:** Registration and login backed by `crypto.scryptSync` password hashing and HMAC-SHA256 signed tokens.
- **Order Processing & History:** Transactional checkout that validates stock, decrements inventory atomically in SQLite, creates itemized order records, and displays order history (`#/orders`).

## Quick Start
```bash
npm install
npm start
```
Open `http://localhost:3001` in your browser.

**Demo Customer Account:** `alex@demo.com` / `Demo@1234`

## Automated Verification
```bash
npm test
```
