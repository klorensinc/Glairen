/* =========================================================
   Glairen — yaddaş qatı (IndexedDB) və yükləyici
   - Söhbətlər hər biri ayrı qeyd kimi 'c' anbarında saxlanılır (5 MB limiti yoxdur).
   - Parametrlər (açarlar, faktlar, şablonlar…) 's' anbarında 'meta' qeydidir.
   - Şəkillər 'i' anbarındadır (əvvəlki kimi).
   - Köhnə localStorage məlumatı ilk açılışda köçürülür və uğurlu olduqdan sonra silinir.
   - IndexedDB açılmasa, localStorage ehtiyat rejimi işləyir.
   ========================================================= */
(function () {
  const DBN = 'glairen', VERSION = 2, LS_KEY = 'glairen_v1', OLD_KEYS = ['glairen_v1', 'rv1'];
  window.GDB = null;
  window.__S0 = {};
  window.__GMODE = 'ls';

  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const done = tx => new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error || new Error('tx')); });

  function open() {
    return new Promise(res => {
      try {
        const q = indexedDB.open(DBN, VERSION);
        q.onupgradeneeded = () => {
          const d = q.result;
          if (!d.objectStoreNames.contains('i')) d.createObjectStore('i');
          if (!d.objectStoreNames.contains('s')) d.createObjectStore('s');
          if (!d.objectStoreNames.contains('c')) d.createObjectStore('c', { keyPath: 'id' });
        };
        q.onsuccess = () => res(q.result);
        q.onerror = q.onblocked = () => res(null);
      } catch (e) { res(null); }
    });
  }

  function lsRead() {
    for (const k of OLD_KEYS) {
      try { const t = localStorage.getItem(k); if (t) return JSON.parse(t); } catch (e) { /* zədəli JSON: keç */ }
    }
    return null;
  }

  const cache = new Map(); // söhbət id → son yazılan JSON
  let lastMeta = '', timer = null, getState = null, chain = Promise.resolve();

  async function init() {
    const d = await open();
    if (!d) { window.__S0 = lsRead() || {}; return; }
    try {
      const tx = d.transaction(['s', 'c'], 'readonly');
      const [meta, chats] = await Promise.all([req(tx.objectStore('s').get('meta')), req(tx.objectStore('c').getAll())]);
      let m = meta, cs = chats || [];
      if (!m) {
        // İlk açılış: köhnə localStorage-dan köçür
        const old = lsRead();
        if (old) {
          cs = Array.isArray(old.chats) ? old.chats.filter(c => c && c.id && Array.isArray(c.msgs)) : [];
          m = Object.assign({}, old); delete m.chats;
          const wt = d.transaction(['s', 'c'], 'readwrite');
          wt.objectStore('s').put(m, 'meta');
          cs.forEach(c => wt.objectStore('c').put(c));
          await done(wt);
          OLD_KEYS.forEach(k => { try { localStorage.removeItem(k); } catch (e) {} }); // yalnız uğurlu yazıdan sonra
        }
      }
      cs.sort((a, b) => (b.updated || 0) - (a.updated || 0));
      cs.forEach(c => cache.set(c.id, JSON.stringify(c)));
      lastMeta = m ? JSON.stringify(m) : '';
      window.GDB = d;
      window.__GMODE = 'idb';
      window.__S0 = Object.assign({}, m || {}, { chats: cs });
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    } catch (e) {
      window.GDB = null;
      window.__S0 = lsRead() || {};
    }
  }

  async function doFlush() {
    if (!getState) return;
    const { meta, chats } = getState();
    if (!window.GDB) {
      try { localStorage.setItem(LS_KEY, JSON.stringify(Object.assign({}, meta, { chats }))); } catch (e) { window.dispatchEvent(new CustomEvent('gdb-error', { detail: e })); }
      return;
    }
    const mj = JSON.stringify(meta), puts = [], ids = new Set(), dels = [];
    for (const c of chats) {
      ids.add(c.id);
      const j = JSON.stringify(c);
      if (cache.get(c.id) !== j) { cache.set(c.id, j); puts.push(c); }
    }
    for (const id of cache.keys()) if (!ids.has(id)) dels.push(id);
    if (mj === lastMeta && !puts.length && !dels.length) return;
    try {
      const tx = window.GDB.transaction(['s', 'c'], 'readwrite');
      if (mj !== lastMeta) tx.objectStore('s').put(meta, 'meta');
      puts.forEach(c => tx.objectStore('c').put(c));
      dels.forEach(id => tx.objectStore('c').delete(id));
      await done(tx);
      lastMeta = mj;
      dels.forEach(id => cache.delete(id));
    } catch (e) {
      puts.forEach(c => cache.delete(c.id)); // növbəti dəfə yenidən yazılsın
      window.dispatchEvent(new CustomEvent('gdb-error', { detail: e }));
    }
  }
  function flush() { clearTimeout(timer); timer = null; chain = chain.then(doFlush, doFlush); return chain; }
  window.gdbSchedule = fn => { getState = fn; clearTimeout(timer); timer = setTimeout(flush, 300); };
  window.gdbFlush = flush;

  init().then(() => {
    const s = document.createElement('script');
    s.src = 'glairen-app.js?v=1130';
    s.onerror = () => { document.body.insertAdjacentHTML('afterbegin', '<p style="padding:16px;color:#f87171">Glairen yüklənmədi. Səhifəni yeniləyin.</p>'); };
    document.body.appendChild(s);
  });
})();
