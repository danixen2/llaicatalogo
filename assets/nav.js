// Barra blanca de navegación + pie de página con redes, compartidos por TODAS las páginas.
// Cada página solo necesita un <div id="site-nav"></div> y un <footer class="site-footer">.
// Requiere assets/i18n.js (usa getLang, t y localizedField).
(function () {
  const S = {
    site: null, sitePromise: null,
    products: null, productsPromise: null,
    lang: 'es', isHome: false,
    results: [], active: -1, query: '',
  };

  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function loadSite() {
    if (!S.sitePromise) {
      S.sitePromise = fetch('site.json?t=' + Date.now()).then(r => r.json()).then(j => (S.site = j)).catch(() => (S.site = {}));
    }
    return S.sitePromise;
  }
  function loadProducts() {
    if (!S.productsPromise) {
      S.productsPromise = fetch('products.json?t=' + Date.now()).then(r => r.json()).then(j => (S.products = Array.isArray(j) ? j : [])).catch(() => (S.products = []));
    }
    return S.productsPromise;
  }

  // Navegar sin tocar "location" (así también funciona dentro del archivo para compartir).
  function goTo(url) {
    const a = document.createElement('a');
    a.href = url;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // ---------- Barra ----------

  function navHtml() {
    return `
      <nav class="topnav wrap">
        <a class="nav-link" id="nav-home" href="index.html"></a>
        <a class="nav-link hidden" id="nav-store" target="_blank" rel="noopener"></a>
        <a class="nav-link hidden" id="nav-patreon" target="_blank" rel="noopener"></a>
        <a class="nav-link hidden" id="nav-samples" target="_blank" rel="noopener"></a>
        <a class="nav-link hidden" id="nav-discord" target="_blank" rel="noopener"></a>
        <a class="nav-link" id="nav-contact" href="contacto.html"></a>
        <a class="nav-link cart-nav-btn" id="nav-cart" href="carrito.html">
          <span id="nav-cart-label"></span>
          <span class="cart-badge hidden" id="cart-badge">0</span>
        </a>
        <div class="nav-search">
          <input class="search" id="search" type="text" autocomplete="off" spellcheck="false">
          <div class="search-results hidden" id="search-results" role="listbox"></div>
        </div>
        <div class="lang-switch" id="lang-switch"></div>
      </nav>`;
  }

  // Dominio "base" de un link (para comparar tienda/patreon/pixiv/discord con la lista de Contacto).
  const HOST_ALIAS = { 'discord.gg': 'discord.com', 'discordapp.com': 'discord.com' };
  function baseHost(url) {
    try {
      const h = new URL(url, 'https://x.invalid/').hostname.toLowerCase().replace(/^www\./, '');
      if (!h || h === 'x.invalid') return '';
      const base = h.split('.').slice(-2).join('.');
      return HOST_ALIAS[base] || base;
    } catch (e) { return ''; }
  }

  // Busca en "Contacto" un enlace al mismo sitio que tenga imagen, y devuelve esa imagen.
  function iconFor(href) {
    const host = baseHost(href);
    if (!host) return '';
    const hit = ((S.site && S.site.contactLinks) || []).find(c => c && c.icon && baseHost(c.link) === host);
    return hit ? hit.icon : '';
  }

  function setLink(id, href, emoji, label) {
    const a = document.getElementById(id);
    if (!a) return;
    a.textContent = '';
    const icon = iconFor(href);
    const fallback = () => { const s = document.createElement('span'); s.textContent = emoji; return s; };
    if (icon) {
      const img = document.createElement('img');
      img.className = 'nav-ico';
      img.alt = '';
      img.src = icon;
      img.addEventListener('error', () => { img.replaceWith(fallback()); });
      a.appendChild(img);
    } else {
      a.appendChild(fallback());
    }
    a.appendChild(document.createTextNode(' ' + label));
    if (href) { a.href = href; a.classList.remove('hidden'); }
    else a.classList.add('hidden');
  }

  function applyLang(lang) {
    S.lang = lang || getLang();
    const L = S.lang;
    const q = '?lang=' + L;
    const site = S.site || {};

    const home = document.getElementById('nav-home');
    if (!home) return;
    home.textContent = '🏠 ' + t('nav_home', L);
    home.href = 'index.html' + q;
    setLink('nav-store', site.storeLink, '🛍️', t('nav_store', L));
    setLink('nav-patreon', site.patreonLink, '🎗️', t('nav_patreon', L));
    setLink('nav-samples', site.freeSamplesLink, '🌟', t('nav_samples', L));
    setLink('nav-discord', site.discordLink || site.receiptDiscordLink, '💬', t('nav_discord', L));
    const contact = document.getElementById('nav-contact');
    contact.textContent = '✉️ ' + t('nav_contact', L);
    contact.href = 'contacto.html' + q;
    document.getElementById('nav-cart').href = 'carrito.html' + q;
    document.getElementById('nav-cart-label').textContent = '🛒 ' + t('nav_cart', L);
    document.getElementById('search').placeholder = t('search_placeholder', L);

    // Marca la sección actual según lo que haya en la página.
    home.classList.toggle('active', S.isHome);
    contact.classList.toggle('active', !!document.getElementById('contact-list'));
    document.getElementById('nav-cart').classList.toggle('active', !!document.getElementById('cart-items'));

    renderFooterContact();
    if (typeof updateCartBadge === 'function') updateCartBadge(L);
  }

  // ---------- Buscador con resultados desplegables (solo fuera del inicio) ----------

  function matches(q) {
    const L = S.lang;
    const byName = [], byTag = [];
    (S.products || []).forEach(p => {
      const name = localizedField(p, 'name', L).toLowerCase();
      if (name.includes(q)) byName.push(p);
      else if ((p.tags || []).some(tag => String(tag).toLowerCase().includes(q))) byTag.push(p);
    });
    return byName.concat(byTag);
  }

  function closeResults() {
    const box = document.getElementById('search-results');
    if (box) box.classList.add('hidden');
    S.active = -1;
  }

  function renderResults() {
    const box = document.getElementById('search-results');
    if (!box) return;
    const L = S.lang;
    const q = S.query;
    if (!q) { closeResults(); return; }

    const all = matches(q);
    S.results = all.slice(0, 6);
    S.active = -1;

    let html = '';
    if (all.length === 0) {
      html = `<div class="sr-empty">${esc(t('empty_msg', L))}</div>`;
    } else {
      html = S.results.map((p, i) => `
        <a class="sr-item" role="option" data-i="${i}" href="producto.html?id=${encodeURIComponent(p.id)}&lang=${L}">
          <img class="sr-thumb" src="${esc(p.image || '')}" alt="" loading="lazy">
          <span class="sr-title">${esc(localizedField(p, 'name', L))}</span>
        </a>`).join('');
      if (all.length > S.results.length) {
        html += `<a class="sr-all" href="index.html?q=${encodeURIComponent(S.query)}&lang=${L}">${esc(t('search_see_all', L))} (${all.length}) →</a>`;
      }
    }
    box.innerHTML = html;
    box.classList.remove('hidden');
  }

  function highlight(idx) {
    const items = document.querySelectorAll('#search-results .sr-item');
    items.forEach(el => el.classList.remove('active'));
    S.active = idx;
    if (idx >= 0 && items[idx]) { items[idx].classList.add('active'); items[idx].scrollIntoView({ block: 'nearest' }); }
  }

  function setupSearch() {
    const input = document.getElementById('search');
    if (!input) return;

    // En el inicio, home.js se encarga de filtrar en tiempo real: aquí solo evitamos el desplegable.
    if (S.isHome) {
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
      return;
    }

    input.addEventListener('input', async () => {
      S.query = input.value.toLowerCase().trim();
      if (!S.query) { closeResults(); return; }
      await loadProducts();
      if (input.value.toLowerCase().trim() === S.query) renderResults();
    });
    input.addEventListener('focus', () => { loadProducts(); if (S.query) renderResults(); });

    input.addEventListener('keydown', (e) => {
      const n = S.results.length;
      if (e.key === 'ArrowDown' && n) { e.preventDefault(); highlight((S.active + 1) % n); }
      else if (e.key === 'ArrowUp' && n) { e.preventDefault(); highlight(S.active <= 0 ? n - 1 : S.active - 1); }
      else if (e.key === 'Escape') { closeResults(); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        const q = input.value.trim();
        if (S.active >= 0 && S.results[S.active]) {
          goTo('producto.html?id=' + encodeURIComponent(S.results[S.active].id) + '&lang=' + S.lang);
        } else if (q) {
          goTo('index.html?q=' + encodeURIComponent(q) + '&lang=' + S.lang);
        }
      }
    });

    document.addEventListener('click', (e) => {
      const wrap = document.querySelector('.nav-search');
      if (wrap && !wrap.contains(e.target)) closeResults();
    });
  }

  // ---------- Pie de página: contacto y redes ----------

  function renderFooterContact() {
    const footerWrap = document.querySelector('footer.site-footer .wrap');
    if (!footerWrap) return;
    let box = footerWrap.querySelector('.footer-contact');
    const links = ((S.site && S.site.contactLinks) || []).filter(c => c && c.label);
    if (links.length === 0) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement('div');
      box.className = 'footer-contact';
      footerWrap.appendChild(box);
    }
    box.innerHTML = `
      <p class="footer-contact-title">${esc(t('footer_contact_title', S.lang))}</p>
      <ul class="footer-contact-list">
        ${links.map(c => `
          <li><a href="${esc(c.link || '#')}" target="_blank" rel="noopener" title="${esc(c.label)}">
            ${c.icon ? `<img src="${esc(c.icon)}" alt="">` : '<span class="fc-fallback">🔗</span>'}
            <span class="fc-label">${esc(c.label)}</span>
          </a></li>`).join('')}
      </ul>`;
  }

  // ---------- Montaje ----------

  function mount() {
    const holder = document.getElementById('site-nav');
    if (!holder || holder.querySelector('nav.topnav')) return;

    S.isHome = !!document.getElementById('grid-content');
    holder.innerHTML = navHtml();
    S.lang = getLang();
    applyLang(S.lang);          // textos ya (los enlaces opcionales aparecen cuando llegue site.json)
    setupSearch();
    loadSite().then(() => applyLang(S.lang));
  }

  window.mountSiteChrome = mount;
  // Para páginas que cambian de idioma sin recargarse (inicio y carrito).
  window.updateSiteChrome = function (lang) { applyLang(lang); };

  mount(); // el script va al final del <body>: el #site-nav ya existe
})();
