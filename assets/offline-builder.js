// Genera UN solo archivo .html con todo el catálogo adentro (versión "liviana":
// las imágenes de los packs siguen siendo links, así que necesitan internet para verse).
// Lo usa el panel admin (en el navegador). Es una función pura: recibe textos y devuelve el HTML.

const OFFLINE_PAGES = {
  index:    { html: 'index.html',    script: 'assets/home.js' },
  producto: { html: 'producto.html', script: 'assets/product.js' },
  carrito:  { html: 'carrito.html',  script: 'assets/cart-page.js' },
  tags:     { html: 'tags.html',     script: 'assets/tags.js' },
  contacto: { html: 'contacto.html', script: 'assets/contact.js' },
};

const OFFLINE_SOURCE_FILES = [
  'index.html', 'producto.html', 'carrito.html', 'tags.html', 'contacto.html',
  'assets/style.css',
  'assets/i18n.js', 'assets/rte.js', 'assets/cart.js', 'assets/nav.js',
  'assets/home.js', 'assets/product.js', 'assets/tags.js', 'assets/contact.js', 'assets/cart-page.js',
  'assets/vendor/jspdf.umd.min.js', 'assets/vendor/notosansjp-subset.js',
];

// ---------- Código que viaja DENTRO del archivo generado ----------
// (se copia con .toString(), por eso no puede usar variables de afuera)

// Se ejecuta primero: deja listo el almacenamiento, la "ubicación" falsa y los datos embebidos.
function offlineRuntimeBoot(DATA) {
  try {
    window.localStorage.setItem('__offline_probe', '1');
    window.localStorage.removeItem('__offline_probe');
  } catch (e) {
    // Algunos navegadores bloquean localStorage en archivos locales: usamos memoria (el carrito dura mientras la pestaña esté abierta).
    var mem = {};
    var fake = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      setItem: function (k, v) { mem[k] = String(v); },
      removeItem: function (k) { delete mem[k]; },
      clear: function () { mem = {}; }
    };
    try { Object.defineProperty(window, 'localStorage', { value: fake, configurable: true }); } catch (e2) {}
  }

  var BASE = 'https://offline.invalid/';
  var PAGE_RE = /^(index|producto|carrito|tags|contacto)$/;
  var route = { page: 'index', search: '' };

  function parseHash() {
    var h = window.location.hash || '';
    if (h.indexOf('#/') !== 0) return { page: 'index', search: '' };
    var rest = h.slice(2);
    var q = rest.indexOf('?');
    var page = q === -1 ? rest : rest.slice(0, q);
    var search = q === -1 ? '' : rest.slice(q);
    if (!PAGE_RE.test(page)) page = 'index';
    return { page: page, search: search };
  }

  // Reemplaza a "location" dentro de los scripts de las páginas: lee y escribe la ruta interna.
  window.__LOC = {
    get search() { return route.search; },
    get href() { return BASE + route.page + '.html' + route.search; },
    set href(v) {
      var u;
      try { u = new URL(String(v), BASE); } catch (e) { return; }
      var m = u.pathname.match(/\/(index|producto|carrito|tags|contacto)\.html$/);
      window.location.hash = '#/' + (m ? m[1] : 'index') + u.search;
    }
  };
  window.__offline = { route: route, parseHash: parseHash };

  // Los scripts piden site.json y products.json: se los damos desde los datos embebidos.
  function jsonResponse(obj) {
    return {
      ok: true, status: 200,
      json: function () { return Promise.resolve(JSON.parse(JSON.stringify(obj))); },
      text: function () { return Promise.resolve(JSON.stringify(obj)); }
    };
  }
  var realFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : ((input && input.url) || '');
    if (/^site\.json(\?|$)/.test(url)) return Promise.resolve(jsonResponse(DATA.site));
    if (/^products\.json(\?|$)/.test(url)) return Promise.resolve(jsonResponse(DATA.products));
    return realFetch ? realFetch(input, init) : Promise.reject(new Error('fetch no disponible'));
  };
}

// Se ejecuta al final: arma el "navegador" interno entre las páginas.
function offlineRuntimeStart(META) {
  var app = document.getElementById('app');
  var off = window.__offline;
  var PAGES = window.__PAGES;

  function addStamp() {
    var wrap = document.querySelector('footer.site-footer .wrap');
    if (!wrap) return;
    var day = String(META.generatedAt || '').slice(0, 10);
    var s = document.createElement('span');
    s.className = 'offline-stamp';
    s.title = 'Última actualización · Last update · 最終更新';
    s.textContent = '\uD83D\uDDD3\uFE0F ' + (typeof formatDate === 'function' ? formatDate(day, getLang()) : day);
    wrap.appendChild(s);
  }

  function render() {
    var r = off.parseHash();
    off.route.page = r.page;
    off.route.search = r.search;
    var tpl = document.getElementById('tpl-' + r.page);
    app.innerHTML = '';
    app.appendChild(tpl.content.cloneNode(true));
    var title = tpl.getAttribute('data-title');
    if (title) document.title = title;
    try { window.scrollTo(0, 0); } catch (e) {}
    if (window.mountSiteChrome) window.mountSiteChrome();
    addStamp();
    try { PAGES[r.page](); } catch (e) { console.error(e); }
  }

  // Los links del sitio apuntan a "producto.html?id=..." etc.: los convertimos en navegación interna.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    var m = href.match(/^(index|producto|carrito|tags|contacto)\.html(\?[^#]*)?$/);
    if (m) {
      e.preventDefault();
      window.location.hash = '#/' + m[1] + (m[2] || '');
      return;
    }
    if (href.charAt(0) === '#' && href.indexOf('#/') !== 0) {
      e.preventDefault();
      var el = href.length > 1 ? document.getElementById(href.slice(1)) : null;
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth' });
    }
  }, true);

  window.addEventListener('hashchange', render);
  render();
}

// ---------- Utilidades del generador ----------

function offlineSafeJson(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function offlineEscapeScript(text) {
  return String(text).replace(/<\/(script)/gi, '<\\/$1');
}

function offlineEscapeAttr(text) {
  return String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function offlineExtractBody(html) {
  var m = String(html).match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  var body = m ? m[1] : String(html);
  return body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').trim();
}

function offlineExtractTitle(html) {
  var m = String(html).match(/<title>([\s\S]*?)<\/title>/i);
  return m ? m[1].trim() : '';
}

// En el archivo no hay URL real: "location" se reemplaza por la ruta interna.
function offlineAdaptScript(src) {
  return String(src).replace(/\blocation\.(search|href)\b/g, '__LOC.$1');
}

// ---------- Función principal ----------

function buildOfflineHtml(opts) {
  var sources = opts.sources;
  var site = opts.site;
  var products = opts.products;
  var generatedAt = opts.generatedAt || new Date().toISOString();

  OFFLINE_SOURCE_FILES.forEach(function (name) {
    if (typeof sources[name] !== 'string') throw new Error('Falta el archivo: ' + name);
  });

  var templates = Object.keys(OFFLINE_PAGES).map(function (page) {
    var html = sources[OFFLINE_PAGES[page].html];
    return '<template id="tpl-' + page + '" data-title="' + offlineEscapeAttr(offlineExtractTitle(html)) + '">' +
      offlineExtractBody(html) + '</template>';
  }).join('\n');

  var pageFunctions = Object.keys(OFFLINE_PAGES).map(function (page) {
    return page + ': function () {\n' + offlineAdaptScript(sources[OFFLINE_PAGES[page].script]) + '\n}';
  }).join(',\n');

  var brand = (site && (site.brandName || site.siteTitle)) || 'Catálogo';
  var extraCss =
    '.hidden{display:none !important;}' +
    '.offline-stamp{font-size:.78rem;opacity:.9;}';

  var parts = [];
  parts.push('<!DOCTYPE html>');
  parts.push('<html lang="es">');
  parts.push('<head>');
  parts.push('<meta charset="UTF-8">');
  parts.push('<meta name="viewport" content="width=device-width, initial-scale=1.0">');
  parts.push('<title>' + offlineEscapeAttr(brand) + ' — Catálogo</title>');
  parts.push('<!-- Versión para compartir generada el ' + String(generatedAt).slice(0, 10) + '. Las imágenes y las tipografías se cargan desde internet. -->');
  parts.push('<link rel="preconnect" href="https://fonts.googleapis.com">');
  parts.push('<link href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;700&family=Nunito:wght@400;600;700;800&display=swap" rel="stylesheet">');
  parts.push('<style>' + sources['assets/style.css'] + '</style>');
  parts.push('<style>' + extraCss + '</style>');
  parts.push('</head>');
  parts.push('<body>');
  parts.push('<div id="app"></div>');
  parts.push(templates);

  parts.push('<script>(' + offlineRuntimeBoot.toString() + ')(' + offlineSafeJson({ site: site, products: products }) + ');</script>');
  parts.push('<script>' + offlineEscapeScript(sources['assets/vendor/jspdf.umd.min.js']) + '</script>');
  parts.push('<script>' + offlineEscapeScript(sources['assets/vendor/notosansjp-subset.js']) + '</script>');
  parts.push('<script>' + offlineEscapeScript(offlineAdaptScript(sources['assets/i18n.js'])) + '</script>');
  parts.push('<script>' + offlineEscapeScript(offlineAdaptScript(sources['assets/rte.js'])) + '</script>');
  parts.push('<script>' + offlineEscapeScript(offlineAdaptScript(sources['assets/cart.js'])) + '</script>');
  parts.push('<script>' + offlineEscapeScript(offlineAdaptScript(sources['assets/nav.js'])) + '</script>');
  parts.push('<script>window.__PAGES = {\n' + offlineEscapeScript(pageFunctions) + '\n};</script>');
  parts.push('<script>(' + offlineRuntimeStart.toString() + ')(' + offlineSafeJson({ generatedAt: generatedAt }) + ');</script>');
  parts.push('</body>');
  parts.push('</html>');

  return parts.join('\n');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buildOfflineHtml, OFFLINE_SOURCE_FILES };
}
