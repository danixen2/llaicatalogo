const state = {
  site: null, products: [], activeCat: 'all', activeTag: null,
  query: '', lang: 'es', sort: 'newest', priceMin: null, priceMax: null,
  page: 1,
};

const PAGE_SIZE = 30; // packs por página

async function init() {
  state.lang = getLang();
  const urlParams = new URLSearchParams(location.search);
  const tagFromUrl = urlParams.get('tag');
  if (tagFromUrl) state.activeTag = tagFromUrl;
  // Viene de buscar desde otra página (Enter en la barra de búsqueda).
  const queryFromUrl = (urlParams.get('q') || '').trim();
  if (queryFromUrl) {
    state.query = queryFromUrl.toLowerCase();
    document.getElementById('search').value = queryFromUrl;
  }

  const [siteRes, prodRes] = await Promise.all([
    fetch('site.json?t=' + Date.now()),
    fetch('products.json?t=' + Date.now()),
  ]);
  state.site = await siteRes.json();
  state.products = await prodRes.json();

  renderLangSwitcher('lang-switch', state.lang, (newLang) => {
    state.lang = newLang;
    if (window.updateSiteChrome) updateSiteChrome(newLang);
    renderAll();
  });

  renderAll();
  updateCartBadge();

  document.getElementById('search').addEventListener('input', (e) => {
    state.query = e.target.value.toLowerCase().trim();
    state.page = 1;
    renderGrid();
  });

  document.getElementById('sort-select').addEventListener('change', (e) => {
    state.sort = e.target.value;
    state.page = 1;
    renderGrid();
  });

  // Botón "Filtros" (solo se ve en el celular): abre y cierra el panel.
  const filtersToggle = document.getElementById('filters-toggle');
  filtersToggle.addEventListener('click', () => {
    const open = document.getElementById('filters').classList.toggle('open');
    filtersToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  document.getElementById('price-apply-btn').addEventListener('click', () => {
    const min = document.getElementById('price-min').value;
    const max = document.getElementById('price-max').value;
    state.priceMin = min !== '' ? Number(min) : null;
    state.priceMax = max !== '' ? Number(max) : null;
    state.page = 1;
    renderGrid();
    closeFiltersOnPhone();
  });

  document.getElementById('price-clear-btn').addEventListener('click', () => {
    state.priceMin = null;
    state.priceMax = null;
    document.getElementById('price-min').value = '';
    document.getElementById('price-max').value = '';
    state.page = 1;
    renderGrid();
  });
}

function renderAll() {
  applyStaticText();
  applySiteSettings();
  renderCategories();
  renderTagCloud();
  renderGrid();
}

// En el celular el panel de filtros se pliega después de elegir uno, para volver a ver los packs.
function closeFiltersOnPhone() {
  if (!window.matchMedia || !window.matchMedia('(max-width: 860px)').matches) return;
  const box = document.getElementById('filters');
  box.classList.remove('open');
  document.getElementById('filters-toggle').setAttribute('aria-expanded', 'false');
}

function updateFiltersBadge() {
  const n = (state.activeCat !== 'all' ? 1 : 0) + (state.activeTag ? 1 : 0)
    + (state.priceMin !== null ? 1 : 0) + (state.priceMax !== null ? 1 : 0);
  const el = document.getElementById('filters-count');
  el.textContent = String(n);
  el.classList.toggle('hidden', n === 0);
}

function applyStaticText() {
  const L = state.lang;
  document.getElementById('filters-toggle-label').textContent = t('filters_btn', L);
  document.getElementById('categorias-title').textContent = '🎤 ' + t('categorias_title', L);
  document.getElementById('tags-title').textContent = '🏷️ ' + t('tags_title', L);
  document.getElementById('ver-todos-tags').textContent = t('ver_todos_tags', L);
  document.getElementById('ver-todos-tags').href = 'tags.html?lang=' + L;
  document.getElementById('price-filter-title').textContent = '💴 ' + t('price_filter_title', L);
  document.getElementById('price-min-label').textContent = t('price_min', L);
  document.getElementById('price-max-label').textContent = t('price_max', L);
  document.getElementById('price-apply-btn').textContent = t('price_apply', L);
  document.getElementById('price-clear-btn').textContent = t('price_clear', L);
  document.getElementById('grid-title').textContent = '✨ ' + t('packs_title', L);
  document.getElementById('muestras-title').textContent = '🎁 ' + t('muestras_title', L);
  document.getElementById('muestras-desc').textContent = t('muestras_desc', L);
  document.getElementById('samples-btn').textContent = t('ver_muestras_btn', L);
  document.getElementById('como-funciona-title').textContent = '💫 ' + t('como_funciona_title', L);
  document.getElementById('como-funciona-text').textContent = t('how_it_works_text', L);
  document.getElementById('duda-title').textContent = '💌 ' + t('duda_title', L);
  document.getElementById('contact-text').textContent = t('duda_desc_generic', L);
  document.getElementById('contact-btn').textContent = t('contactar_btn', L);
  document.getElementById('pedidos-title').textContent = t('pedidos_title', L);
  document.getElementById('pedidos-btn').textContent = t('pedido_btn', L);
  document.getElementById('sort-label').textContent = t('sort_label', L);
  const sortSelect = document.getElementById('sort-select');
  sortSelect.options[0].textContent = t('sort_newest', L);
  sortSelect.options[1].textContent = t('sort_oldest', L);
  sortSelect.options[2].textContent = t('sort_price_asc', L);
  sortSelect.options[3].textContent = t('sort_price_desc', L);
  sortSelect.value = state.sort;
  document.documentElement.lang = L;
}

function applySiteSettings() {
  const s = state.site;
  const L = state.lang;
  document.getElementById('brand-name').textContent = s.brandName || '';
  document.getElementById('site-title').textContent = s.siteTitle || '';
  document.getElementById('tagline').textContent = s.tagline || '';
  document.getElementById('seal-text').textContent = s.sealText || '';
  document.getElementById('footer-brand').textContent = '© ' + new Date().getFullYear() + ' ' + (s.brandName || '') + ' — ' + t('footer_hecho', L);
  document.getElementById('disclaimer-box').textContent = t('disclaimer_text', L);

  const badgesEl = document.getElementById('badges');
  badgesEl.innerHTML = (s.badges || []).map(b => `<span class="badge-pill">${escapeHtml(b)}</span>`).join('');

  const avatarImg = document.getElementById('avatar-img');
  const avatarPlaceholder = document.getElementById('avatar-placeholder');
  if (s.avatarImage) {
    avatarImg.src = s.avatarImage;
    avatarImg.classList.remove('hidden');
    avatarPlaceholder.style.display = 'none';
  } else {
    avatarImg.classList.add('hidden');
    avatarPlaceholder.style.display = 'flex';
  }

  const bannerImg = document.getElementById('hero-banner-img');
  if (s.heroImage) { bannerImg.src = s.heroImage; bannerImg.classList.remove('hidden'); }
  else { bannerImg.classList.add('hidden'); }

  if (s.freeSamplesLink) {
    document.getElementById('samples-btn').href = s.freeSamplesLink;
    // Las muestras viven en un sitio externo: se abren en otra pestaña para no sacar al visitante del catálogo.
    const samplesBtn = document.getElementById('samples-btn');
    samplesBtn.target = '_blank';
    samplesBtn.rel = 'noopener';
  }

  const pedidosBtn = document.getElementById('pedidos-btn');
  document.getElementById('pedidos-desc').textContent = t('order_text', L);
  if (s.orderLink) { pedidosBtn.href = s.orderLink; pedidosBtn.style.display = ''; }
  else { pedidosBtn.style.display = 'none'; }

  const langParam = '?lang=' + L;
  document.getElementById('contact-btn').href = 'contacto.html' + langParam;
}

function renderCategories() {
  const list = document.getElementById('cat-list');
  const counts = {};
  state.products.forEach(p => { counts[p.category] = (counts[p.category] || 0) + 1; });

  let html = `<li><button class="${state.activeCat === 'all' ? 'active' : ''}" data-cat="all">${t('todos', state.lang)} <span class="count">${state.products.length}</span></button></li>`;
  (state.site.categories || []).forEach(cat => {
    html += `<li><button class="${state.activeCat === cat.id ? 'active' : ''}" data-cat="${cat.id}">${cat.icon || ''} ${escapeHtml(cat.label)} <span class="count">${counts[cat.id] || 0}</span></button></li>`;
  });
  list.innerHTML = html;

  list.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeCat = btn.dataset.cat;
      list.querySelectorAll('button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.page = 1;
      renderGrid();
      closeFiltersOnPhone();
    });
  });
}

function renderTagCloud() {
  const counts = {};
  state.products.forEach(p => (p.tags || []).forEach(tag => { counts[tag] = (counts[tag] || 0) + 1; }));
  const top10 = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(e => e[0]);

  const el = document.getElementById('tag-cloud');
  if (top10.length === 0) { el.innerHTML = ''; return; }

  el.innerHTML = top10.map(tag => `
    <button type="button" class="tag ${state.activeTag === tag ? 'active' : ''}" data-tag="${escapeAttr(tag)}">${escapeHtml(tag)}</button>
  `).join('');

  el.querySelectorAll('.tag').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeTag = state.activeTag === btn.dataset.tag ? null : btn.dataset.tag;
      renderTagCloud();
      state.page = 1;
      renderGrid();
      closeFiltersOnPhone();
    });
  });
}

function sortProducts(list, mode) {
  const copy = [...list];
  copy.sort((a, b) => {
    if (mode === 'price-asc') return (a.price ?? 0) - (b.price ?? 0);
    if (mode === 'price-desc') return (b.price ?? 0) - (a.price ?? 0);
    const da = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
    const db = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
    return mode === 'oldest' ? da - db : db - da;
  });
  return copy;
}

function renderGrid() {
  updateFiltersBadge();
  const grid = document.getElementById('grid-content');
  let visible = state.products;

  if (state.activeCat !== 'all') visible = visible.filter(p => p.category === state.activeCat);
  if (state.activeTag) visible = visible.filter(p => (p.tags || []).includes(state.activeTag));
  if (state.query) {
    visible = visible.filter(p =>
      localizedField(p, 'name', state.lang).toLowerCase().includes(state.query) ||
      (p.tags || []).some(tag => tag.toLowerCase().includes(state.query))
    );
  }
  if (state.priceMin !== null) visible = visible.filter(p => (p.price ?? 0) >= state.priceMin);
  if (state.priceMax !== null) visible = visible.filter(p => (p.price ?? 0) <= state.priceMax);

  visible = sortProducts(visible, state.sort);

  if (visible.length === 0) {
    grid.innerHTML = `<p class="empty">${t('empty_msg', state.lang)}</p>`;
    renderPagination(0);
    return;
  }

  // Páginas: los filtros y el orden ya se aplicaron a TODOS los packs; acá solo se corta la lista.
  const totalPages = Math.ceil(visible.length / PAGE_SIZE);
  if (state.page > totalPages) state.page = totalPages;
  if (state.page < 1) state.page = 1;
  visible = visible.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);

  const catMap = {};
  (state.site.categories || []).forEach(c => catMap[c.id] = c.label);

  grid.innerHTML = visible.map(p => `
    <div class="card">
      <a href="producto.html?id=${encodeURIComponent(p.id)}&lang=${state.lang}" style="text-decoration:none; color:inherit;">
        <div class="thumb-wrap">
          <img class="thumb" src="${escapeHtml(p.image || '')}" alt="${escapeHtml(localizedField(p, 'name', state.lang))}" loading="lazy">
          <span class="cat-badge">${escapeHtml(catMap[p.category] || p.category || '')}</span>
        </div>
      </a>
      <div class="body">
        <a href="producto.html?id=${encodeURIComponent(p.id)}&lang=${state.lang}" style="text-decoration:none; color:inherit;">
          <h3>${escapeHtml(localizedField(p, 'name', state.lang))}</h3>
        </a>
        <div class="tags">${(p.tags || []).slice(0, 3).map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div>
        <div class="meta-row">
          <span class="pub-date">${escapeHtml(formatDate(p.publishedAt, state.lang))}</span>
          <span class="price-tag">${escapeHtml(formatYen(p.price))}</span>
        </div>
        <a class="more-btn" href="producto.html?id=${encodeURIComponent(p.id)}&lang=${state.lang}" style="text-decoration:none;">${t('ver_mas', state.lang)}</a>
        <button type="button" class="cart-add-btn" data-add-id="${escapeAttr(p.id)}">🛒 ${t('add_to_cart', state.lang)}</button>
      </div>
    </div>
  `).join('');

  grid.querySelectorAll('[data-add-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      const added = addToCart(btn.dataset.addId, 'base');
      updateCartBadge();
      clearTimeout(btn._resetTimer);
      btn.classList.remove('added', 'in-cart');
      if (added) {
        btn.textContent = '✓ ' + t('added_to_cart', state.lang);
        btn.classList.add('added');
      } else {
        btn.textContent = 'ℹ️ ' + t('already_in_cart', state.lang);
        btn.classList.add('in-cart');
      }
      btn._resetTimer = setTimeout(() => {
        btn.textContent = '🛒 ' + t('add_to_cart', state.lang);
        btn.classList.remove('added', 'in-cart');
      }, added ? 1400 : 2200);
    });
  });

  renderPagination(totalPages);
}

// Números de página con "…" cuando son muchas: 1 … 4 5 [6] 7 8 … 20
function pageList(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  if (current <= 3) { pages.add(2); pages.add(3); pages.add(4); }
  if (current >= total - 2) { pages.add(total - 1); pages.add(total - 2); pages.add(total - 3); }
  const sorted = [...pages].filter(p => p >= 1 && p <= total).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push('…');
    out.push(p);
  });
  return out;
}

function renderPagination(totalPages) {
  const nav = document.getElementById('pagination');
  if (!nav) return;
  if (totalPages <= 1) { nav.innerHTML = ''; return; }
  const L = state.lang;
  const cur = state.page;

  let html = `<button type="button" class="page-btn page-arrow" data-page="${cur - 1}" ${cur === 1 ? 'disabled' : ''} aria-label="${t('page_prev', L)}">‹ <span class="page-arrow-text">${t('page_prev', L)}</span></button>`;
  pageList(cur, totalPages).forEach(p => {
    if (p === '…') html += '<span class="page-gap">…</span>';
    else html += `<button type="button" class="page-btn ${p === cur ? 'active' : ''}" data-page="${p}" aria-label="${t('page_word', L)} ${p}" ${p === cur ? 'aria-current="page"' : ''}>${p}</button>`;
  });
  html += `<button type="button" class="page-btn page-arrow" data-page="${cur + 1}" ${cur === totalPages ? 'disabled' : ''} aria-label="${t('page_next', L)}"><span class="page-arrow-text">${t('page_next', L)}</span> ›</button>`;

  nav.setAttribute('aria-label', t('pagination_label', L));
  nav.innerHTML = html;
  nav.querySelectorAll('.page-btn:not([disabled])').forEach(btn => {
    btn.addEventListener('click', () => {
      state.page = Number(btn.dataset.page);
      renderGrid();
      document.getElementById('grid-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

function escapeAttr(str) { return (str || '').replace(/"/g, '&quot;'); }

init();
