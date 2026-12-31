const CART_KEY = 'catalogo_cart_v1';

function getCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    // Un mismo pack no puede estar dos veces: si un carrito viejo ya lo tenía repetido, nos quedamos con el primero.
    const seen = new Set();
    return parsed.filter(it => {
      if (!it || seen.has(it.productId)) return false;
      seen.add(it.productId);
      return true;
    });
  } catch (e) { return []; }
}

function saveCart(items) {
  try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch (e) { /* almacenamiento no disponible */ }
}

function isInCart(productId) {
  return getCart().some(it => it.productId === productId);
}

// version: 'base' | 'boost'
// Un pack solo puede estar una vez en el carrito (sea Base o Boost).
// Devuelve true si lo agregó, false si ya estaba.
function addToCart(productId, version) {
  const items = getCart();
  if (items.some(it => it.productId === productId)) return false;
  items.push({ productId, version: version || 'base', selected: true });
  saveCart(items);
  return true;
}

function removeFromCart(productId, version) {
  const items = getCart().filter(it => !(it.productId === productId && it.version === version));
  saveCart(items);
  return items;
}

function setCartItemVersion(productId, oldVersion, newVersion) {
  const items = getCart();
  const item = items.find(it => it.productId === productId && it.version === oldVersion);
  if (item) item.version = newVersion;
  saveCart(items);
  return items;
}

// Marca o desmarca un producto sin sacarlo de la lista (para "probar" combinaciones sin perder el pack).
function setCartItemSelected(productId, version, selected) {
  const items = getCart();
  const item = items.find(it => it.productId === productId && it.version === version);
  if (item) item.selected = selected;
  saveCart(items);
  return items;
}

function cartCount() { return getCart().length; }

function updateCartBadge(lang) {
  const badge = document.getElementById('cart-badge');
  if (!badge) return;
  const count = cartCount();
  if (count > 0) { badge.textContent = String(count); badge.classList.remove('hidden'); }
  else { badge.classList.add('hidden'); }
  if (typeof refreshCartFab === 'function') refreshCartFab();
}
