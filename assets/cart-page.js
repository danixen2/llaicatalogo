let cartState = { site: null, products: [], lang: 'es', justAdded: null };

const MAX_RECS = 15;          // máximo de packs recomendados
const REC_LEAVE_DELAY = 1300; // ms que se ve "agregado" antes de que el pack se desvanezca

function versionPrice(product, version) {
  const base = Number(product.price || 0);
  return version === 'boost' ? base * 2 : base;
}

async function init() {
  cartState.lang = getLang();
  document.documentElement.lang = cartState.lang;

  renderLangSwitcher('lang-switch', cartState.lang, (newLang) => {
    cartState.lang = newLang;
    if (window.updateSiteChrome) updateSiteChrome(newLang);
    applyStaticText();
    renderCart();
    renderRecs();
  });

  const [siteRes, prodRes] = await Promise.all([
    fetch('site.json?t=' + Date.now()),
    fetch('products.json?t=' + Date.now()),
  ]);
  cartState.site = await siteRes.json();
  cartState.products = await prodRes.json();

  document.getElementById('brand-name').textContent = cartState.site.brandName || '';
  document.getElementById('footer-brand').textContent = '© ' + new Date().getFullYear() + ' ' + (cartState.site.brandName || '');

  normalizeCart();
  applyStaticText();
  renderCart();
  renderRecs();

  document.getElementById('download-pdf-btn').addEventListener('click', generateReceiptPdf);
}

// Si un pack no tiene versión Boost pero quedó guardada en el carrito de una visita anterior, lo corrige a Base.
// También asegura que los items guardados antes de la función "seleccionar" tengan un valor por defecto.
function normalizeCart() {
  const items = getCart();
  let changed = false;
  items.forEach(it => {
    if (it.selected === undefined) { it.selected = true; changed = true; }
    const product = cartState.products.find(p => p.id === it.productId);
    if (product && product.hasBoost === false && it.version === 'boost') {
      it.version = 'base';
      changed = true;
    }
  });
  if (changed) saveCart(items);
}

function applyStaticText() {
  const L = cartState.lang;
  document.getElementById('back-link').textContent = t('back_link', L);
  document.getElementById('back-link').href = 'index.html?lang=' + L;
  document.getElementById('page-title').textContent = t('cart_page_title', L);
  document.getElementById('summary-title').textContent = t('cart_page_title', L);
  document.getElementById('total-label').textContent = t('cart_total', L);
  document.getElementById('download-pdf-btn').textContent = t('download_pdf_btn', L);
}

function renderCart() {
  const L = cartState.lang;
  const items = getCart();
  const container = document.getElementById('cart-items');
  const pdfBtn = document.getElementById('download-pdf-btn');

  if (items.length === 0) {
    container.innerHTML = `<p class="empty" style="text-align:left; padding:20px 0;">${t('cart_empty', L)} <a href="index.html?lang=${L}" style="color:var(--purple-dark); font-weight:700;">${t('keep_browsing', L)}</a></p>`;
    document.getElementById('total-value').textContent = formatYen(0);
    pdfBtn.disabled = true;
    return;
  }

  let total = 0;

  container.innerHTML = items.map((item, idx) => {
    const product = cartState.products.find(p => p.id === item.productId);
    if (!product) return '';
    const price = versionPrice(product, item.version);
    const isSelected = item.selected !== false;
    if (isSelected) total += price;
    const name = localizedField(product, 'name', L);
    const hasBoost = product.hasBoost !== false;

    const versionHtml = hasBoost ? `
      <div class="version-select">
        <label><input type="radio" name="version-${idx}" value="base" ${item.version === 'base' ? 'checked' : ''} data-pid="${escapeAttr(item.productId)}" data-oldv="${escapeAttr(item.version)}"> ${t('version_base', L)} · ${formatYen(product.price)}</label>
        <label><input type="radio" name="version-${idx}" value="boost" ${item.version === 'boost' ? 'checked' : ''} data-pid="${escapeAttr(item.productId)}" data-oldv="${escapeAttr(item.version)}"> ${t('version_boost', L)} · ${formatYen(product.price * 2)}</label>
      </div>
    ` : `
      <div class="version-select"><span style="font-size:0.8rem; color:var(--text-muted); font-weight:700;">${t('version_base', L)} · ${formatYen(product.price)}</span></div>
    `;

    return `
      <div class="cart-item${isSelected ? '' : ' deselected'}${cartState.justAdded === item.productId ? ' just-added' : ''}">
        <label class="select-toggle" title="${t('include_in_total', L)}">
          <input type="checkbox" ${isSelected ? 'checked' : ''} data-select-pid="${escapeAttr(item.productId)}" data-select-v="${escapeAttr(item.version)}">
        </label>
        <img src="${escapeHtml(product.image || '')}" alt="${escapeHtml(name)}">
        <div>
          <h3>${escapeHtml(name)}</h3>
          ${versionHtml}
        </div>
        <div style="text-align:right;">
          <div class="line-price">${formatYen(price)}</div>
          <button type="button" class="remove-btn" data-remove-pid="${escapeAttr(item.productId)}" data-remove-v="${escapeAttr(item.version)}" title="${t('remove_item', L)}">✕</button>
        </div>
      </div>
    `;
  }).join('');

  document.getElementById('total-value').textContent = formatYen(total);
  pdfBtn.disabled = items.length === 0;

  container.querySelectorAll('[data-select-pid]').forEach(chk => {
    chk.addEventListener('change', (e) => {
      setCartItemSelected(e.target.dataset.selectPid, e.target.dataset.selectV, e.target.checked);
      renderCart();
    });
  });

  container.querySelectorAll('input[type="radio"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      setCartItemVersion(e.target.dataset.pid, e.target.dataset.oldv, e.target.value);
      renderCart();
    });
  });

  container.querySelectorAll('[data-remove-pid]').forEach(btn => {
    btn.addEventListener('click', () => {
      removeFromCart(btn.dataset.removePid, btn.dataset.removeV);
      updateCartBadge();
      renderCart();
      renderRecs();
    });
  });

  updateCartBadge();
}

// ---------- Packs que te podrían gustar ----------

// Texto sin tildes ni mayúsculas, para comparar tags y títulos.
function normText(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// ¿El tag aparece como palabra dentro de alguno de los títulos del pack? (así se reconoce el nombre de la idol)
function tagInTitle(tag, product) {
  const tg = normText(tag);
  if (tg.length < 2) return false;
  const titles = normText([product.name, product.name_en, product.name_ja].filter(Boolean).join(' | '));
  if (/^[a-z0-9 ]+$/.test(tg)) {
    const esc = tg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^a-z0-9])' + esc + '($|[^a-z0-9])').test(titles);
  }
  return titles.includes(tg); // japonés u otros alfabetos
}

// Orden: 1) idol/protagonista (tag que también está en el título), 2) otros tags en común, 3) mismo grupo idol.
// Los packs que ya están en el carrito nunca se recomiendan. Con el carrito vacío no hay recomendaciones.
function computeRecommendations(cartItems, products, max) {
  const inCart = new Set(cartItems.map(it => it.productId));
  const cartProducts = products.filter(p => inCart.has(p.id));
  if (cartProducts.length === 0) return [];

  const mainTags = new Set();   // idol / protagonista de lo que tiene en el carrito
  const otherTags = new Set();
  const cats = new Set();
  cartProducts.forEach(p => {
    if (p.category) cats.add(p.category);
    (p.tags || []).forEach(tag => {
      const k = normText(tag);
      if (!k) return;
      if (tagInTitle(tag, p)) mainTags.add(k); else otherTags.add(k);
    });
  });

  const scored = [];
  products.forEach(p => {
    if (inCart.has(p.id)) return;
    const own = new Set((p.tags || []).map(normText).filter(Boolean));
    let main = 0, tags = 0;
    own.forEach(k => {
      // Si el nombre es protagonista en el carrito Y aparece en este pack (en su título o como tag), cuenta como idol.
      if (mainTags.has(k)) main++;
      else if (otherTags.has(k)) tags++;
    });
    // Nombre de idol del carrito presente en el título de este pack aunque no lo tenga como tag.
    mainTags.forEach(k => { if (!own.has(k) && tagInTitle(k, p)) main++; });
    const cat = p.category && cats.has(p.category) ? 1 : 0;
    if (main + tags + cat === 0) return;
    scored.push({ p, main, tags, cat, date: p.publishedAt ? new Date(p.publishedAt).getTime() : 0 });
  });

  scored.sort((a, b) => (b.main - a.main) || (b.tags - a.tags) || (b.cat - a.cat) || (b.date - a.date));
  return scored.slice(0, max).map(s => s.p);
}

const recState = { pending: new Set(), shown: new Set() };

function renderRecs() {
  const box = document.getElementById('recs');
  if (!box) return;
  const L = cartState.lang;
  const recs = computeRecommendations(getCart(), cartState.products, MAX_RECS);

  if (recs.length === 0) { box.classList.add('hidden'); box.innerHTML = ''; recState.shown = new Set(); return; }

  const previouslyShown = recState.shown;
  recState.shown = new Set(recs.map(p => p.id));

  box.classList.remove('hidden');
  box.innerHTML = `
    <h2 class="recs-title">💜 ${escapeHtml(t('recs_title', L))}</h2>
    <div class="recs-list">
      ${recs.map(p => {
        const name = localizedField(p, 'name', L);
        return `
        <div class="rec-item${previouslyShown.size && !previouslyShown.has(p.id) ? ' entering' : ''}" data-rec-id="${escapeAttr(p.id)}">
          <a class="rec-link" href="producto.html?id=${encodeURIComponent(p.id)}&lang=${L}">
            <img class="rec-thumb" src="${escapeHtml(p.image || '')}" alt="" loading="lazy">
            <span class="rec-name">${escapeHtml(name)}</span>
          </a>
          <button type="button" class="rec-add" data-rec-add="${escapeAttr(p.id)}" title="${escapeAttr(t('add_to_cart', L))}" aria-label="${escapeAttr(t('add_to_cart', L))}">🛒</button>
        </div>`;
      }).join('')}
    </div>`;

  box.querySelectorAll('[data-rec-add]').forEach(btn => {
    btn.addEventListener('click', () => addRecommended(btn));
  });
}

function showToast(message) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2400);
}

function addRecommended(btn) {
  const id = btn.dataset.recAdd;
  const row = btn.closest('.rec-item');
  if (!addToCart(id, 'base')) return;            // ya estaba: no se repite

  btn.disabled = true;
  btn.textContent = '✓';
  row.classList.add('added');
  showToast(t('toast_pack_added', cartState.lang));

  // El pack aparece resaltado en el carrito y el contador "salta".
  cartState.justAdded = id;
  renderCart();
  setTimeout(() => { if (cartState.justAdded === id) cartState.justAdded = null; }, 1800);
  const badge = document.getElementById('cart-badge');
  if (badge) { badge.classList.remove('bump'); void badge.offsetWidth; badge.classList.add('bump'); }

  // Unos segundos después se desvanece de las recomendaciones y entra otro.
  recState.pending.add(id);
  setTimeout(() => {
    row.classList.add('leaving');
    setTimeout(() => {
      recState.pending.delete(id);
      if (recState.pending.size === 0) renderRecs(); // si hay otros en proceso, se actualiza cuando terminen
    }, 450);
  }, REC_LEAVE_DELAY);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}
function escapeAttr(str) { return (str || '').replace(/"/g, '&quot;'); }

// ---------- Carga de imágenes para el PDF (con opción a blanco y negro) ----------

// Carga una imagen y la recorta al centro para que encaje EXACTO en el rectángulo destino
// sin deformarse (equivalente a "object-fit: cover" en CSS). circular=true además la recorta en círculo.
async function loadCoverImageDataUrl(url, { grayscale = false, targetAspect = 1, circular = false, outWidth = 1200 } = {}) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('No se pudo descargar la imagen');
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    const bw = bitmap.width, bh = bitmap.height;
    const srcAspect = bw / bh;

    let sx = 0, sy = 0, sw = bw, sh = bh;
    if (srcAspect > targetAspect) {
      sw = bh * targetAspect;
      sx = (bw - sw) / 2;
    } else if (srcAspect < targetAspect) {
      sh = bw / targetAspect;
      sy = (bh - sh) / 2;
    }

    const outHeight = Math.round(outWidth / targetAspect);
    const canvas = document.createElement('canvas');
    canvas.width = outWidth;
    canvas.height = outHeight;
    const ctx = canvas.getContext('2d');

    if (circular) {
      ctx.beginPath();
      ctx.arc(outWidth / 2, outHeight / 2, Math.min(outWidth, outHeight) / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
    }

    if (grayscale) ctx.filter = 'grayscale(100%)';
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outWidth, outHeight);
    return canvas.toDataURL('image/png');
  } catch (e) {
    console.warn('No se pudo incrustar la imagen en el PDF (posiblemente el hosting de la imagen no permite CORS):', e);
    return null;
  }
}

// ---------- Generación del PDF (siempre en inglés, salvo el pie de página) ----------

async function generateReceiptPdf() {
  const btn = document.getElementById('download-pdf-btn');
  const originalLabel = btn.textContent;
  btn.disabled = true;
  btn.textContent = '…';

  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });

    // Fuente japonesa (subset) para el pie de página trilingüe.
    doc.addFileToVFS('NotoSansJP-subset.ttf', NOTO_SANS_JP_SUBSET_BASE64);
    doc.addFont('NotoSansJP-subset.ttf', 'NotoSansJP', 'normal');

    const items = getCart().filter(it => it.selected !== false);
    if (items.length === 0) { alert('No hay packs seleccionados para incluir en el recibo.'); return; }
    const brandName = cartState.site.brandName || 'Catalog';
    const pageWidth = doc.internal.pageSize.getWidth();
    const marginX = 40;
    let y = 50;

    const logoStyle = cartState.site.receiptLogoStyle || 'none';
    const bannerStyle = cartState.site.receiptBannerStyle || 'none';

    // Banner (ancho completo, arriba de todo) — se recorta al centro para no deformarse.
    if (bannerStyle !== 'none' && cartState.site.heroImage) {
      const bannerH = 90;
      const dataUrl = await loadCoverImageDataUrl(cartState.site.heroImage, {
        grayscale: bannerStyle === 'grayscale',
        targetAspect: pageWidth / bannerH,
      });
      if (dataUrl) {
        doc.addImage(dataUrl, 'PNG', 0, 0, pageWidth, bannerH);
        y = bannerH + 30;
      }
    }

    // Logo circular + nombre de marca
    let textX = marginX;
    let logoBottom = y;
    if (logoStyle !== 'none' && cartState.site.avatarImage) {
      const logoSize = 46;
      const dataUrl = await loadCoverImageDataUrl(cartState.site.avatarImage, {
        grayscale: logoStyle === 'grayscale',
        targetAspect: 1,
        circular: true,
        outWidth: 300,
      });
      if (dataUrl) {
        doc.addImage(dataUrl, 'PNG', marginX, y, logoSize, logoSize);
        textX = marginX + logoSize + 12;
        logoBottom = y + logoSize;
      }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text(brandName, textX, y + 20);

    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(110);
    doc.text('Order Summary', textX, y + 38);

    y = Math.max(y + 55, logoBottom + 20);

    const dateStr = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date());
    doc.setFontSize(9);
    doc.text('Date: ' + dateStr, marginX, y);
    y += 26;

    doc.setDrawColor(220);
    doc.setTextColor(30);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Item', marginX, y);
    doc.text('Version', 330, y);
    doc.text('Price', pageWidth - marginX, y, { align: 'right' });
    y += 6;
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 18;

    doc.setFont('helvetica', 'normal');
    let total = 0;

    items.forEach(item => {
      const product = cartState.products.find(p => p.id === item.productId);
      if (!product) return;
      const price = versionPrice(product, item.version);
      total += price;
      const nameEn = localizedField(product, 'name', 'en');
      const versionEn = item.version === 'boost' ? 'Boost Pack' : 'Base Pack';

      if (y > 740) { doc.addPage(); y = 55; }

      const nameLines = doc.splitTextToSize(nameEn, 260);
      doc.text(nameLines, marginX, y);
      doc.text(versionEn, 330, y);
      doc.text(formatYen(price), pageWidth - marginX, y, { align: 'right' });
      y += Math.max(16, nameLines.length * 13) + 6;
    });

    y += 6;
    doc.setDrawColor(220);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 22;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('Total', marginX, y);
    doc.text(formatYen(total), pageWidth - marginX, y, { align: 'right' });
    y += 46;

    if (y > 660) { doc.addPage(); y = 55; }

    doc.setDrawColor(230);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 24;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(90);

    const esLine = 'Gracias por tu recibo, por favor unite a mi servidor de Discord para contactarme y coordinar el pago de los productos seleccionados.';
    const enLine = 'Thank you for your receipt \u2014 please join my Discord server to contact me and arrange payment for the selected products.';
    const jaLine = '\u30ec\u30b7\u30fc\u30c8\u3092\u3042\u308a\u304c\u3068\u3046\u3054\u3056\u3044\u307e\u3059\u3002\u3054\u9023\u7d61\u3068\u304a\u652f\u6255\u3044\u306e\u8abf\u6574\u306b\u3064\u3044\u3066\u306f\u3001Discord\u30b5\u30fc\u30d0\u30fc\u306b\u3054\u53c2\u52a0\u304f\u3060\u3055\u3044\u3002';

    doc.setFont('helvetica', 'normal');
    [esLine, enLine].forEach(line => {
      const wrapped = doc.splitTextToSize(line, pageWidth - marginX * 2);
      if (y + wrapped.length * 12 > 800) { doc.addPage(); y = 55; }
      doc.text(wrapped, marginX, y);
      y += wrapped.length * 12 + 8;
    });

    doc.setFont('NotoSansJP', 'normal');
    const jaWrapped = doc.splitTextToSize(jaLine, pageWidth - marginX * 2);
    if (y + jaWrapped.length * 13 > 800) { doc.addPage(); y = 55; }
    doc.text(jaWrapped, marginX, y);
    y += jaWrapped.length * 13 + 10;

    const discordLink = cartState.site.receiptDiscordLink;
    if (discordLink) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(90, 60, 160);
      doc.textWithLink('Discord: ' + discordLink, marginX, y, { url: discordLink });
    }

    doc.save('order-summary.pdf');
  } catch (err) {
    console.error(err);
    alert('Hubo un problema generando el PDF. Probá de nuevo.');
  } finally {
    btn.disabled = false;
    btn.textContent = originalLabel;
  }
}

init();
