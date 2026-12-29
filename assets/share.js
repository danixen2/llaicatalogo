// Pestaña "Compartir" del panel admin: genera UN solo .html con todo el catálogo,
// usando los datos GUARDADOS en GitHub (no los cambios sin guardar).
// Se engancha solo al panel: no hace falta tocar admin.html salvo agregar 2 líneas <script>.
// Requiere assets/offline-builder.js cargado antes.
(function () {
  const CFG_KEY = 'catalogo_ia_gh_config_v2';

  function loadCfg() {
    try { return JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch (e) { return null; }
  }

  function setShareStatus(msg, type) {
    const el = document.getElementById('share-status');
    if (!el) return;
    el.textContent = msg;
    el.className = 'status ' + (type || 'info');
  }

  // Lee un archivo tal como está GUARDADO en GitHub (rama configurada), usando tu token.
  // Si falla la red, el mensaje dice exactamente qué archivo no se pudo leer.
  async function fetchSavedFile(cfg, path) {
    const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}?ref=${encodeURIComponent(cfg.branch || 'main')}`;
    const headers = { 'Authorization': `token ${cfg.token}`, 'Accept': 'application/vnd.github+json' };
    async function get(u) {
      let r;
      try { r = await fetch(u, { headers, cache: 'no-store' }); }
      catch (e) { throw new Error(`No pude conectar con GitHub al leer "${path}" (${e.message}). Revisá tu internet y probá de nuevo.`); }
      if (r.status === 404) throw new Error(`No encuentro "${path}" en tu repositorio. ¿Ya lo subiste a GitHub?`);
      if (!r.ok) throw new Error(`GitHub no me dejó leer "${path}" (error ${r.status}). Revisá que el token siga vigente.`);
      return r.text();
    }
    function decode(b64) {
      const bin = atob(b64.replace(/\s/g, ''));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8').decode(bytes);
    }
    const text = await get(url);
    let data = null;
    try { data = JSON.parse(text); } catch (e) { /* no es JSON: GitHub mandó el archivo tal cual */ }
    if (data && !Array.isArray(data) && data.encoding === 'base64' && data.content) return decode(data.content);
    if (data && !Array.isArray(data) && data.encoding && data.sha) {
      // Archivos de más de 1 MB: GitHub no manda el contenido, así que lo pedimos como "blob".
      const blob = JSON.parse(await get(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/git/blobs/${data.sha}`));
      if (blob && blob.content) return decode(blob.content);
    } else if (text) {
      return text; // el archivo llegó directo (HTML, JS, CSS o JSON)
    }
    throw new Error(`No pude leer el contenido de "${path}".`);
  }

  async function buildAndDownload() {
    const cfg = loadCfg();
    const btn = document.getElementById('build-offline-btn');
    if (!cfg || !cfg.token) { setShareStatus('Primero conectá el panel con tu token de GitHub.', 'error'); return; }
    if (typeof buildOfflineHtml !== 'function') { setShareStatus('Falta cargar assets/offline-builder.js en admin.html.', 'error'); return; }

    btn.disabled = true;
    try {
      setShareStatus('Leyendo tus datos guardados en GitHub…', 'info');
      const [siteText, productsText] = await Promise.all([
        fetchSavedFile(cfg, 'site.json'),
        fetchSavedFile(cfg, 'products.json')
      ]);
      let site, products;
      try { site = JSON.parse(siteText); } catch (e) { throw new Error('site.json guardado en GitHub no es un JSON válido: ' + e.message); }
      try { products = JSON.parse(productsText); } catch (e) { throw new Error('products.json guardado en GitHub no es un JSON válido: ' + e.message); }
      if (!Array.isArray(products)) throw new Error('products.json no tiene el formato esperado (lista de packs).');

      setShareStatus('Juntando las páginas y el código del sitio desde GitHub…', 'info');
      const sources = {};
      await Promise.all(OFFLINE_SOURCE_FILES.map(async name => {
        sources[name] = await fetchSavedFile(cfg, name);
      }));

      const html = buildOfflineHtml({ sources, site, products, generatedAt: new Date() });
      const d = new Date();
      const pad = n => String(n).padStart(2, '0');
      const fileName = `catalogo-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.html`;

      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);

      const mb = (blob.size / 1048576).toFixed(2);
      setShareStatus(`✅ Listo: ${fileName} (${mb} MB, ${products.length} packs). Ya podés enviarlo.`, 'success');
    } catch (e) {
      setShareStatus('❌ ' + e.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function mount() {
    const tabs = document.querySelector('#editor .tabs');
    const editor = document.getElementById('editor');
    if (!tabs || !editor || document.querySelector('[data-panel="share"]')) return;

    const tabBtn = document.createElement('button');
    tabBtn.className = 'btn-outline tab-btn';
    tabBtn.dataset.tab = 'share';
    tabBtn.textContent = '📦 Compartir';
    tabs.appendChild(tabBtn);

    const panel = document.createElement('div');
    panel.className = 'tab-panel hidden';
    panel.dataset.panel = 'share';
    panel.innerHTML = `
      <div class="field" style="background:#fff; border:1px solid var(--line); border-radius:14px; padding:18px;">
        <h2 style="margin-top:0;">Versión para compartir</h2>
        <p>Genera <b>un solo archivo .html</b> con todo tu catálogo (packs, filtros, idiomas, carrito y recibo PDF) para enviarlo por Discord, WhatsApp, etc.</p>
        <ul class="help" style="line-height:1.6;">
          <li>Usa los datos <b>ya guardados en GitHub</b>. Si editaste algo, primero pulsá “Guardar”.</li>
          <li>Es una <b>foto de hoy</b>: si cambiás packs, generalo y envialo de nuevo. El archivo muestra su fecha de versión.</li>
          <li>Las <b>imágenes de los packs</b>, las fuentes y los botones (comprar, muestra, Discord) necesitan internet.</li>
          <li>Tus seguidores lo abren con doble clic en su navegador.</li>
        </ul>
        <button class="btn-solid" id="build-offline-btn" type="button">Descargar página para compartir</button>
        <div id="share-status" class="status info" style="margin-top:12px;">Listo para generar.</div>
      </div>`;
    editor.appendChild(panel);

    tabBtn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      tabBtn.classList.add('active');
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
      panel.classList.remove('hidden');
    });
    document.getElementById('build-offline-btn').addEventListener('click', buildAndDownload);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
