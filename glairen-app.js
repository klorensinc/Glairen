let STOP = false, WEB = false;
const GLAIREN_VERSION = '11.3.0'; // YEGANƏ versiya mənbəyi: bütün interfeys, ixrac və sazlama buradan oxuyur
const ABORTS = new Set(), VER = GLAIREN_VERSION;
function showErr(m) { const s = document.querySelector('#status'); if (s) { s.className = 's bad'; s.textContent = '⚠ ' + m; } }
window.addEventListener('error', e => showErr(e.message));
window.addEventListener('unhandledrejection', e => showErr((e.reason && e.reason.message) || e.reason));
/* =========================================================
   Glairen — ana kod
   Kolay düzenleme için ayarlar en üstte, CONFIG içinde.
   ========================================================= */
const CONFIG = {
  APP_NAME: 'Glairen',
  // Bir servis bu sürede (milisaniye) cevap vermezse sıradakine geçilir.
  TIMEOUT_MS: 12000,
  TRANSCRIBE_TIMEOUT_MS: 120000, // ses dosyaları daha uzun sürer
  STORAGE_KEY: 'glairen_v1',
  OLD_STORAGE_KEY: 'rv1', // eski sürümden anahtarları taşımak için
  MAX_CHATS: 300,         // en fazla kaç sohbet saklanır (IndexedDB ilə limit yoxdur; ən köhnələr silinir)
  HISTORY_MSGS: 8,       // modele bağlam olarak gönderilen son mesaj sayısı
  FREE_ONLY: true,       // pulsuz modellər və pulsuz tier provayderlər üzərindən yönləndirmə
  // Hangi iş için hangi servisler, hangi sırayla denenecek:
  ORDER: {
    text: ['cloudflare', 'apinex', 'groq', 'cerebras', 'gemini', 'mistral', 'sambanova', 'github', 'openrouter', 'together', 'fireworks', 'custom'],
    code: ['cloudflare', 'apinex', 'groq', 'cerebras', 'gemini', 'mistral', 'sambanova', 'github', 'openrouter', 'together', 'fireworks', 'custom'],
    image: ['gemini', 'hf', 'pollinations'],
    transcribe: ['groq']
  }
};

/* ---------- Yardımcılar ---------- */
const $ = s => document.querySelector(s);
const today = () => new Date().toLocaleDateString('sv');

// Zaman aşımlı fetch (xarici sorğu qapısı ilə)
const GATE_OK = new Set();     // bu sessiyada icazə verilmiş xidmət host-ları
const GATE_PENDING = new Map(); // eyni anda gələn sorğular üçün ortaq təsdiq
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0|.*\.local)$/i;
function serviceNameFor(host) {
  try {
    if (typeof P !== 'undefined') for (const id of Object.keys(P)) {
      const p = P[id], u = [p.url, p.base, p.endpoint].filter(Boolean).join(' ');
      if (u && u.indexOf(host) !== -1) return p.name || id;
    }
  } catch (e) {}
  const known = { 'api.groq.com': 'Groq', 'generativelanguage.googleapis.com': 'Google Gemini', 'openrouter.ai': 'OpenRouter', 'api.mistral.ai': 'Mistral', 'api.cerebras.ai': 'Cerebras', 'api.together.xyz': 'Together AI', 'api.fireworks.ai': 'Fireworks', 'api.sambanova.ai': 'SambaNova', 'models.inference.ai.azure.com': 'GitHub Models', 'image.pollinations.ai': 'Pollinations', 'text.pollinations.ai': 'Pollinations', 'api-inference.huggingface.co': 'Hugging Face' };
  if (known[host]) return known[host];
  if (/workers\.dev$/.test(host)) return 'Cloudflare Worker';
  return host;
}
function askExternalGate(host, name) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.id = 'apiGate'; wrap.setAttribute('role', 'alertdialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'apiGateT');
    const box = document.createElement('div'); box.className = 'gate-box';
    const t = document.createElement('h3'); t.id = 'apiGateT'; t.textContent = 'Xarici xidmətə sorğu';
    const who = document.createElement('div'); who.className = 'gate-who';
    const b = document.createElement('b'); b.textContent = name; const hs = document.createElement('span'); hs.textContent = host;
    who.append(b, hs);
    const msg = document.createElement('p'); msg.className = 's';
    msg.textContent = 'Mesajın bu xidmətə göndəriləcək. Provayderin kvotası və mümkün ödəniş qaydaları tətbiq olunur. Glairen özü heç bir ödəniş yaratmır; lokal rejim ödənişsiz qalır.';
    const row = document.createElement('div'); row.className = 'gate-row';
    const done = ok => { wrap.remove(); document.removeEventListener('keydown', onKey, true); resolve(ok); };
    const mk = (txt, cls, fn) => { const x = document.createElement('button'); x.className = 'b ' + cls; x.textContent = txt; x.onclick = fn; return x; };
    const no = mk('Ləğv et', 'g', () => done(false));
    const once = mk('Bir dəfə icazə ver', '', () => done('once'));
    const sess = mk('Bu sessiya üçün icazə ver', 'g', () => done('session'));
    row.append(no, once, sess);
    box.append(t, who, msg, row); wrap.append(box);
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('click', e => { if (e.target === wrap) done(false); });
    document.body.appendChild(wrap);
    once.focus();
  });
}
function externalGate(u) {
  let host = '';
  try { const x = new URL(u, location.href); if (x.origin === location.origin) return null; host = x.hostname; } catch (e) { return null; }
  if (LOCAL_HOST.test(host)) return null;
  if (typeof S === 'undefined' || !S.intelligencePrefs || !S.intelligencePrefs.confirmExternal) return null;
  if (GATE_OK.has(host)) return null;
  if (GATE_PENDING.has(host)) return GATE_PENDING.get(host).then(r => { if (!r) throw new Error('Xarici sorğu ləğv edildi.'); });
  const pr = askExternalGate(host, serviceNameFor(host)).then(r => { GATE_PENDING.delete(host); if (r === 'session') GATE_OK.add(host); return r; });
  GATE_PENDING.set(host, pr);
  return pr.then(r => { if (!r) throw new Error('Xarici sorğu ləğv edildi.'); });
}
const _fetch = window.fetch.bind(window);
window.fetch = (url, opt = {}) => {
  const u = String(url);
  const gate = externalGate(u);
  const go = () => {
    const c = new AbortController();
    ABORTS.add(c);
    const remoteAgent = (S.cloudflareUrl && u.startsWith(S.cloudflareUrl)) || (S.fccUrl && u.startsWith(S.fccUrl));
    const ms = opt.body instanceof FormData ? CONFIG.TRANSCRIBE_TIMEOUT_MS : (remoteAgent || /hf-inference|flash-image/.test(u) ? 90000 : CONFIG.TIMEOUT_MS);
    const t = setTimeout(() => c.abort(), ms);
    return _fetch(url, Object.assign({}, opt, { signal: c.signal })).finally(() => { clearTimeout(t); ABORTS.delete(c); });
  };
  return gate ? gate.then(go) : go();
};

/* ---------- Kayıt (IndexedDB; glairen-db.js əvvəlcədən yükləyir) ---------- */
let S = Object.assign({ keys: {}, models: {}, usage: {}, apps: {}, stats: {}, chats: [], cur: null, facts: [], tpls: [] }, window.__S0 || {});
if (!S.stats) S.stats = {};
if (!Array.isArray(S.chats)) S.chats = [];
if (!Array.isArray(S.facts)) S.facts = [];
if (!Array.isArray(S.tpls)) S.tpls = [];
if (!Array.isArray(S.vaultDocs)) S.vaultDocs = [];
if (!Array.isArray(S.dailyTasks)) S.dailyTasks = [];
if (!Array.isArray(S.projects)) S.projects = [];
if (!Array.isArray(S.writingDrafts)) S.writingDrafts = [];
if (!Array.isArray(S.researchItems)) S.researchItems = [];
if (!Array.isArray(S.financeEntries)) S.financeEntries = [];
if (!S.intelligencePrefs) S.intelligencePrefs = { localOnly: true, confirmExternal: true };
if (!Array.isArray(S.v11Reminders)) S.v11Reminders = [];
if (!S.v11Dashboard) S.v11Dashboard = { chats:true, tasks:true, projects:true, notes:true };
if (!S.v11Learning) S.v11Learning = {};
if (!Array.isArray(S.kgNodes)) S.kgNodes = [];
if (!Array.isArray(S.kgEdges)) S.kgEdges = [];
// PIN təyin olunubsa və şifrələnmiş açarlar (kenc) varsa, açıq mətn açarlar diskə yazılmır.
const snapshot = () => { const meta = Object.assign({}, S); delete meta.chats; if (S.pin && S.kenc) meta.keys = {}; return { meta, chats: S.chats }; };
const save = () => { if (window.gdbSchedule) window.gdbSchedule(snapshot); };
window.addEventListener('pagehide', () => { if (window.gdbFlush) window.gdbFlush(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && window.gdbFlush) window.gdbFlush(); });
window.addEventListener('gdb-error', () => showErr(tl('Yaddaşa yazmaq alınmadı (yer doludur?).')));

function usage(id) {
  let x = S.usage[id];
  if (!x || x.date !== today()) x = S.usage[id] = { date: today(), count: 0, exhausted: false };
  return x;
}
function appFull(id) {
  const a = S.apps[id];
  return !!(a && a.date === today() && a.full);
}

/* ---------- Ağ yardımcıları ---------- */
async function check(r) {
  if (r.ok) return r.json();
  let t = '';
  try { t = await r.text(); } catch (e) {}
  const e = new Error('HTTP ' + r.status + ' ' + t.slice(0, 160));
  e.status = r.status;
  throw e;
}
const chatBody = (model, hist, stream, att) => JSON.stringify({ model, stream: !!stream, messages: [{ role: 'system', content: SYS() }].concat(hist.map((m, i) => ({ role: m.role, content: (att && i === hist.length - 1 && m.role === 'user') ? [{ type: 'text', text: m.text }, { type: 'image_url', image_url: { url: att.url } }] : m.text }))) });
const chatText = j => (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '(boş cavab)';

/* ---------- Servisler ---------- */
const GBASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
const VISION_GROQ = 'meta-llama/llama-4-scout-17b-16e-instruct';
async function sse(r, pick, onDelta, onJson) {
  if (!r.ok) await check(r);
  const rd = r.body.getReader(), dec = new TextDecoder();
  let buf = '', full = '';
  for (;;) {
    let rr;
    try { rr = await rd.read(); } catch (e) { if (STOP && full) return full; throw e; }
    const { done, value } = rr;
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const ln of lines) {
      if (!ln.startsWith('data:')) continue;
      const d = ln.slice(5).trim();
      if (!d || d === '[DONE]') continue;
      try { const j = JSON.parse(d); if (onJson) onJson(j); const s = pick(j); if (s) { full += s; onDelta(full); } } catch (e) {}
    }
  }
  return full;
}
async function oaiRun(url, key, model, hist, att, onDelta) {
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: chatBody(model, hist, !!onDelta, att) });
  if (onDelta) return { type: 'text', data: (await sse(r, j => j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content, onDelta)) || '(boş cavab)' };
  return { type: 'text', data: chatText(await check(r)) };
}
const P = {
  gemini: {
    name: 'Google AI Studio',
    help: 'aistudio.google.com → Get API key',
    def: 'gemini-flash-latest',
    vision: true,
    async run(task, prompt, file, key, model, hist, att, onDelta) {
      if (task === 'image') {
        const r = await fetch(GBASE + 'gemini-2.5-flash-image:generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ parts: att ? [{ text: prompt }, { inlineData: { mimeType: att.mime, data: att.b64 } }] : [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }) });
        const j = await check(r);
        const part = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).find(p => p.inlineData || p.inline_data);
        if (!part) throw new Error('No image');
        const d = part.inlineData || part.inline_data, bin = atob(d.data), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        const bl = new Blob([u8], { type: d.mimeType || d.mime_type || 'image/png' });
        return { type: 'image', data: URL.createObjectURL(bl), blob: bl, label: 'Nano Banana', model: 'gemini-2.5-flash-image' };
      }
      const contents = hist.map((m, i) => {
        const parts = [{ text: m.text }];
        if (att && i === hist.length - 1 && m.role === 'user') parts.push({ inlineData: { mimeType: att.mime, data: att.b64 } });
        return { role: m.role === 'assistant' ? 'model' : 'user', parts };
      });
      const r = await fetch(GBASE + model + (onDelta ? ':streamGenerateContent?alt=sse' : ':generateContent'),
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(gBody(contents)) });
      const gp = j => ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map(p => p.text || '').join('');
      const srcs = []; // veb axtarışının mənbələri (groundingMetadata)
      const gm = j => {
        const g = j.candidates && j.candidates[0] && j.candidates[0].groundingMetadata;
        ((g && g.groundingChunks) || []).forEach(c => {
          const w = c && c.web;
          if (w && /^https?:\/\//.test(w.uri || '') && !srcs.some(x => x.u === w.uri)) srcs.push({ t: String(w.title || w.uri).slice(0, 120), u: w.uri });
        });
      };
      if (onDelta) { const tx = (await sse(r, gp, onDelta, gm)) || '(boş cavab)'; return srcs.length ? { type: 'text', data: tx, src: srcs } : { type: 'text', data: tx }; }
      const jj = await check(r);
      gm(jj);
      const tx = gp(jj) || '(boş cavab)';
      return srcs.length ? { type: 'text', data: tx, src: srcs } : { type: 'text', data: tx };
    },
    async models(key) {
      const j = await check(await fetch(GBASE + '?pageSize=100', { headers: { 'x-goog-api-key': key } }));
      return j.models.filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace('models/', ''));
    }
  },
  groq: {
    name: 'Groq',
    help: 'console.groq.com → API Keys',
    def: 'llama-3.3-70b-versatile',
    vision: true,
    async run(task, prompt, file, key, model, hist, att, onDelta) {
      if (task === 'transcribe') {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('model', 'whisper-large-v3-turbo');
        if (file.lang) fd.append('language', file.lang);
        const j = await check(await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd }));
        return { type: 'text', data: j.text || '(boş)' };
      }
      return oaiRun('https://api.groq.com/openai/v1/chat/completions', key, att ? VISION_GROQ : model, hist, att, onDelta);
    },
    async models(key) {
      const j = await check(await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: 'Bearer ' + key } }));
      return j.data.map(m => m.id).filter(id => !/whisper|tts|guard/i.test(id));
    }
  },
  openrouter: {
    name: 'OpenRouter',
    help: 'openrouter.ai → Keys',
    def: '',
    async run(task, prompt, file, key, model, hist, att, onDelta) {
      return oaiRun('https://openrouter.ai/api/v1/chat/completions', key, model, hist, null, onDelta);
    },
    async models(key) {
      const j = await check(await fetch('https://openrouter.ai/api/v1/models', { headers: { Authorization: 'Bearer ' + key } }));
      return j.data.map(m => m.id).filter(id => id.endsWith(':free'));
    }
  },
  hf: {
    name: 'Hugging Face',
    help: 'huggingface.co → Settings → Access Tokens',
    def: 'black-forest-labs/FLUX.1-schnell',
    async run(task, prompt, file, key, model) {
      const r = await fetch('https://router.huggingface.co/hf-inference/models/' + model, {
        method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify({ inputs: prompt })
      });
      if (!r.ok) {
        let x = '';
        try { x = await r.text(); } catch (e) {}
        const e = new Error('HTTP ' + r.status + ' ' + x.slice(0, 160));
        e.status = r.status;
        throw e;
      }
      const bl = await r.blob();
      return { type: 'image', data: URL.createObjectURL(bl), blob: bl, label: 'Hugging Face', model };
    }
  },
  pollinations: {
    name: 'Pollinations (Pulsuz)',
    help: 'Pulsuz açıq şəkil generatoru (API açar tələb etmir)',
    def: 'flux',
    freeNoKey: true,
    async run(task, prompt, file, key, model) {
      const u = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(String(prompt || '').slice(0, 600)) + '?model=' + encodeURIComponent(model || 'flux') + '&nologo=true&seed=' + Math.floor(Math.random() * 1e6);
      const r = await fetch(u);
      if (!r.ok) {
        const e = new Error('HTTP ' + r.status);
        e.status = r.status;
        throw e;
      }
      const bl = await r.blob();
      if (!bl || bl.size < 500) throw new Error('Empty image');
      return { type: 'image', data: URL.createObjectURL(bl), blob: bl, label: 'Pollinations', model: model || 'flux' };
    }
  }
};

/* OpenAI formatlı əlavə pulsuz servislər (CORS brauzerdən açıq olanlar) */
function resolveBase(id, fallbackBase) {
  if (id === 'apinex' && S.apinexUrl) return String(S.apinexUrl).trim().replace(/\/+$/, '');
  if (id === 'fcc' && S.fccUrl) return String(S.fccUrl).trim().replace(/\/+$/, '');
  if (id === 'cloudflare' && S.cloudflareUrl) return String(S.cloudflareUrl).trim().replace(/\/+$/, '');
  if (id === 'custom' && S.customUrl) return String(S.customUrl).trim().replace(/\/+$/, '');
  return String(fallbackBase || '').replace(/\/+$/, '');
}
function oaiProv(name, help, base, def, vision, listUrl, opts = {}) {
  const pid = opts.id || '';
  const o = {
    name, help, def, vision,
    freeNoKey: !!opts.freeNoKey,
    localOptionalKey: !!opts.localOptionalKey,
    baseUrlFn: () => resolveBase(pid, base),
    run(task, prompt, file, key, model, hist, att, onDelta) {
      const b = resolveBase(pid, base);
      return oaiRun(b + '/chat/completions', key || 'local', model, hist, vision ? att : null, onDelta);
    }
  };
  if (listUrl !== false) o.models = async key => {
    const b = resolveBase(pid, base);
    const hdrs = key ? { Authorization: 'Bearer ' + key } : {};
    const j = await check(await fetch(listUrl || (b + '/models'), { headers: hdrs }));
    return (Array.isArray(j) ? j : j.data || []).map(m => m.id || m.name).filter(id => id && !/embed|whisper|tts|guard|moderation|rerank/i.test(id));
  };
  return o;
}
Object.assign(P, {
  cerebras: oaiProv('Cerebras', 'cloud.cerebras.ai → API Keys (Pulsuz tier)', 'https://api.cerebras.ai/v1', 'llama3.1-8b', false, null, { id: 'cerebras' }),
  mistral: oaiProv('Mistral', 'console.mistral.ai → API Keys (Experiment planı pulsuzdur)', 'https://api.mistral.ai/v1', 'mistral-small-latest', true, null, { id: 'mistral' }),
  sambanova: oaiProv('SambaNova', 'cloud.sambanova.ai → API Keys (Pulsuz tier)', 'https://api.sambanova.ai/v1', 'Meta-Llama-3.3-70B-Instruct', false, null, { id: 'sambanova' }),
  github: oaiProv('GitHub Models', 'github.com/settings/tokens → token (models:read icazəsi)', 'https://models.github.ai/inference', 'openai/gpt-4o-mini', true, false, { id: 'github' }),
  together: oaiProv('Together AI', 'api.together.xyz → API Keys (Pulsuz / sınaq modelləri)', 'https://api.together.xyz/v1', 'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free', false, null, { id: 'together' }),
  fireworks: oaiProv('Fireworks AI', 'fireworks.ai → API Keys', 'https://api.fireworks.ai/inference/v1', 'accounts/fireworks/models/llama-v3p1-8b-instruct', false, null, { id: 'fireworks' }),
  cloudflare: oaiProv('Cloudflare Workers AI (Gateway)', 'Öz Cloudflare Worker HTTPS ünvanınız · token yalnız Worker Secrets-də saxlanılır', '', '@cf/meta/llama-3.3-70b-instruct-fp8-fast', true, false, { id: 'cloudflare', localOptionalKey: true }),
  apinex: oaiProv('APInex', 'Birbaşa API və ya Cloudflare Worker Secrets proxy · Pulsuz model: free/glm-5.3-flash', 'https://api.apinex.bond/v1', 'free/glm-5.3-flash', true, null, { id: 'apinex', localOptionalKey: true }),
  fcc: oaiProv('Free Claude Code (FCC)', 'Uzaq HTTPS FCC serverinin OpenAI-uyğun /v1 ünvanı. Lokal 127.0.0.1 mobil telefonda işləmir.', '', '', true, false, { id: 'fcc', localOptionalKey: true }),
  custom: oaiProv('Xüsusi Endpoint (OpenAI)', 'İstənilən OpenAI-uyğun /v1 Base URL + API açarı', 'https://api.openai.com/v1', '', true, null, { id: 'custom' })
});

/* ---------- Söhbət uygulamaları (yarı otomatik yedek) ----------
   q:1 → adres sorguyu kabul eder; q:0 → sorgu sadece panoya kopyalanır.
   sc → iş türüne göre öncelik puanı (yüksek olan üstte çıkar). */
const APPS = [
  { id: 'claude',     name: 'Claude',     url: q => 'https://claude.ai/new?q=' + q,                   q: 1, sc: { text: 9, code: 9, image: 0 } },
  { id: 'chatgpt',    name: 'ChatGPT',    url: q => 'https://chatgpt.com/?q=' + q,                    q: 1, sc: { text: 8, code: 8, image: 9 } },
  { id: 'gemini',     name: 'Gemini',     url: q => 'https://gemini.google.com/app',                  q: 0, sc: { text: 7, code: 7, image: 8 } },
  { id: 'perplexity', name: 'Perplexity', url: q => 'https://www.perplexity.ai/search?q=' + q,        q: 1, sc: { text: 7, code: 3, image: 0 } },
  { id: 'grok',       name: 'Grok',       url: q => 'https://grok.com/?q=' + q,                       q: 1, sc: { text: 6, code: 5, image: 6 } },
  { id: 'copilot',    name: 'Copilot',    url: q => 'https://copilot.microsoft.com/?q=' + q,          q: 1, sc: { text: 6, code: 5, image: 7 } },
  { id: 'deepseek',   name: 'DeepSeek',   url: q => 'https://chat.deepseek.com/',                     q: 0, sc: { text: 6, code: 8, image: 0 } },
  { id: 'lechat',     name: 'Le Chat',    url: q => 'https://chat.mistral.ai/chat?q=' + q,            q: 1, sc: { text: 5, code: 5, image: 0 } },
  { id: 'meta',       name: 'Meta AI',    url: q => 'https://www.meta.ai/',                           q: 0, sc: { text: 5, code: 3, image: 6 } }
];

/* ---------- Yönlendirici ---------- */
function guess(prompt, file) {
  if (file) return 'transcribe';
  if (/(şəkil\s*(çək|yarat|çiz|hazırla)|çiz|rəsm|resim|görsel|logo|loqo|image|draw|illustrat|poster)/i.test(prompt)) return 'image';
  if (/(kod|code|python|javascript|html|css|bug|script|skript|proqram|funksiya|fonksiyon|function|xəta|error)/i.test(prompt)) return 'code';
  return 'text';
}
let lastTask = 'text';

/* ---------- Söhbətler ---------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const IMGS = {}; // üretilen görseller yalnızca bu oturumda tutulur (telefon deposuna sığmaz)
const cur = () => S.chats.find(c => c.id === S.cur) || null;
if (S.cur && !cur()) S.cur = null;

function ensureChat(first) {
  let c = cur();
  if (!c) {
    c = { id: uid(), title: String(first || tl('Yeni söhbət')).replace(/\s+/g, ' ').slice(0, 40), updated: Date.now(), ws: S.activeWs || 'ws_default', msgs: [] };
    S.chats.unshift(c);
    S.cur = c.id;
    if (S.chats.length > CONFIG.MAX_CHATS) {
      S.chats.sort((x, y) => (y.pin ? 1 : 0) - (x.pin ? 1 : 0) || y.updated - x.updated);
      S.chats.length = CONFIG.MAX_CHATS;
    }
  }
  return c;
}
function addMsg(chat, m) {
  m.id = uid();
  chat.msgs.push(m);
  chat.updated = Date.now();
  save();
  return m;
}
// Modelə göndəriləcək söhbət tarixi (ardıcıl eyni rol birləşdirilir, user ilə başlayır).
// Sənəd mətnləri (m.doc) yalnız son mesajlardan başlayaraq ümumi büdcə daxilində əlavə olunur.
const BASE_DOC_LIMIT = 12000, BASE_DOC_BUDGET = 16000;
const getDocLimit = () => S.deepDoc ? BASE_DOC_LIMIT * 3 : BASE_DOC_LIMIT;
const getDocBudget = () => S.deepDoc ? BASE_DOC_BUDGET * 3 : BASE_DOC_BUDGET;
function buildHist(chat) {
  const items = chat.msgs.filter(m => !m.x && m.t);
  const docs = new Map();
  let budget = getDocBudget();
  for (let i = items.length - 1; i >= 0 && budget > 0; i--) {
    const m = items[i];
    if (m.r === 'u' && m.doc) { const d = m.doc.slice(0, budget); docs.set(m, d); budget -= d.length; }
  }
  const out = [];
  for (const m of items) {
    const role = m.r === 'u' ? 'user' : 'assistant';
    const text = m.t.slice(0, 4000) + (docs.has(m) ? '\n\n' + docs.get(m) : '');
    const last = out[out.length - 1];
    if (last && last.role === role) last.text += '\n\n' + text; else out.push({ role, text });
  }
  const h = out.slice(-CONFIG.HISTORY_MSGS);
  while (h.length && h[0].role !== 'user') h.shift();
  return h;
}

/* ---------- Statistika, namizədlər, köməkçilər ---------- */
let busy = false, CTX = '', SYSOVR = null, SYS_CHAT_OVERRIDE = null, LLMQ = Promise.resolve();
const ATTS = {}; // istifadəçi mesajı id → şəkil əlavəsi (yalnız bu sessiya)
const st = id => S.stats[id] || (S.stats[id] = { ok: 0, fail: 0, ms: 0 });
function candidates(task, att) {
  const c = CONFIG.ORDER[task].filter(id => P[id] && (S.keys[id] || P[id].freeNoKey || P[id].localOptionalKey) && (id !== 'cloudflare' || !!S.cloudflareUrl) && !usage(id).exhausted && !(att && !P[id].vision));
  if (WEB) c.sort((a, b) => (b === 'gemini') - (a === 'gemini'));
  else if (S.smart) {
    const sc = id => { const x = st(id), n = x.ok + x.fail; return (x.ok ? x.ms / x.ok : 2500) * (1 + (n ? x.fail / n : 0) * 3); };
    c.sort((a, b) => sc(a) - sc(b));
  }
  return c;
}
async function modelFor(id) {
  const p = P[id];
  if (id === 'fcc' && !S.fccUrl) throw new Error('FCC serveri qoşulmayıb. Əvvəlcə internetdən əlçatan HTTPS /v1 ünvanı daxil edin; 127.0.0.1 istifadə etməyin.');
  if (id === 'cloudflare' && !S.cloudflareUrl) throw new Error('Cloudflare Worker Base URL daxil edilməyib.');
  let model = S.models[id] || p.def;
  if (!model && p.models) {
    const l = await p.models(S.keys[id]);
    model = l[0];
    if (model) { S.models[id] = model; save(); }
  }
  if (!model) throw new Error(tl('Model tapılmadı. Parametrlər → "Modelləri gətir" ilə seçin.'));
  return model;
}
function failNote(id, e, task) {
  const p = P[id], m = String((e && e.message) || e);
  st(id).fail++;
  if (e && !(task === 'image' && id === 'gemini') && (e.status === 429 || e.status === 402 || /quota|exhaust|rate.?limit/i.test(m))) {
    usage(id).exhausted = true; save();
    return p.name + tl(': kvota doldu, sabah açılır.');
  }
  save();
  if (e && e.name === 'AbortError') return p.name + tl(': vaxt bitdi, növbətiyə keçildi.');
  if (e instanceof TypeError) return p.name + tl(': şəbəkə və ya CORS xətası.');
  return p.name + ': ' + m;
}
// Qısa, axınsız köməkçi çağırış (xülasə, prompt yaxşılaşdırma). Əsas cavabla toqquşmasın deyə növbəyə düzülür.
function llm1(sys, text) {
  const r = LLMQ.then(async () => {
    const wasWeb = WEB; WEB = false;
    try {
      for (const id of candidates('text', null)) {
        try {
          const model = await modelFor(id);
          SYSOVR = sys;
          const pr = P[id].run('text', text, null, S.keys[id], model, [{ role: 'user', text }], null, null);
          SYSOVR = null;
          const res = await pr;
          usage(id).count++; st(id).ok++; save();
          return String(res.data || '').trim();
        } catch (e) { SYSOVR = null; failNote(id, e, 'text'); }
      }
      return null;
    } finally { WEB = wasWeb; SYSOVR = null; }
  });
  LLMQ = r.catch(() => {});
  return r;
}
async function maybeSummarize(chat) {
  const e = chat.msgs.filter(m => !m.x && m.t), n = chat.sumN || 0, keep = CONFIG.HISTORY_MSGS;
  if (e.length - n <= keep * 2) return;
  const chunk = e.slice(n, e.length - keep);
  const txt = chunk.map(m => (m.r === 'u' ? 'User: ' : 'Assistant: ') + m.t.slice(0, 1500)).join('\n');
  const r = await llm1('You compress conversations. Write a compact factual summary (max 180 words) of the conversation, keeping names, numbers, decisions, user preferences and open questions. Use the same language as the conversation. Output only the summary.',
    (chat.sum ? 'Previous summary:\n' + chat.sum + '\n\nNew messages:\n' : '') + txt);
  if (r) { chat.sum = r.slice(0, 1500); chat.sumN = e.length - keep; save(); }
}

/* ---------- Sənəd, PDF, link ---------- */
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src));
    document.head.appendChild(s);
  });
}
async function pdfText(f) {
  if (!window.pdfjsLib) {
    await loadScript(PDFJS + 'pdf.min.js');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
  }
  const pdf = await window.pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise;
  let out = '';
  for (let i = 1; i <= pdf.numPages && out.length < getDocLimit(); i++) {
    const tc = await (await pdf.getPage(i)).getTextContent();
    out += tc.items.map(x => x.str).join(' ') + '\n';
  }
  return out;
}
async function readDoc(f) {
  const t = (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) ? await pdfText(f) : await f.text();
  return '[Fayl: ' + f.name + ']\n' + t.slice(0, getDocLimit());
}
async function readUrl(u) {
  const r = await fetch('https://r.jina.ai/' + u, { headers: { Accept: 'text/plain' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return '[Link məzmunu: ' + u + ']\n' + (await r.text()).slice(0, getDocLimit());
}

/* ---------- Prompt yaxşılaşdırıcı ---------- */
async function enhance() {
  const q = $('#q').value.trim();
  if (!q || busy) return;
  const img = ($('#task').value === 'image') || (($('#task').value === 'auto') && guess(q) === 'image');
  $('#status').textContent = tl('Prompt yaxşılaşdırılır…');
  const r = await llm1(img
    ? 'You rewrite short image ideas into one rich, vivid English prompt for an image generator (subject, style, lighting, composition, colors). Max 80 words. Output only the prompt.'
    : 'Rewrite the user\'s request as a clear, specific prompt for an AI assistant. Keep the same language and intent, add useful constraints and desired output format. Output only the rewritten prompt.', q);
  $('#status').textContent = '';
  if (r) $('#q').value = r.replace(/^["'`]+|["'`]+$/g, ''); else showErr(tl('Prompt yaxşılaşdırıla bilmədi.'));
}

/* ---------- Direct Model Command Engine v8.0 ---------- */
function providerId(raw) {
  const q = String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const aliases = { google: 'gemini', googleai: 'gemini', aistudio: 'gemini', claude: 'fcc', 'githubmodels': 'github', 'openrouterai': 'openrouter', 'freeclaudecode': 'fcc' };
  const id = aliases[q] || q;
  return P[id] ? id : null;
}
function modelCommand(text) {
  const t = String(text || '').trim();
  if (/^\/auto$/i.test(t)) {
    const c = cur() || ensureChat('Yeni söhbət');
    delete c.modelOverride; save(); setTitle(); renderModelBadge(); toast('Smart Model Router aktivdir'); return true;
  }
  if (/^\/status$/i.test(t)) {
    const c = cur();
    toast(c && c.modelOverride ? (P[c.modelOverride.provider].name + ' · ' + c.modelOverride.model) : 'Auto Router aktivdir'); return true;
  }
  if (/^\/models$/i.test(t)) {
    const rows = Object.keys(P).filter(id => S.keys[id] || P[id].freeNoKey || P[id].localOptionalKey).map(id => id + ': ' + (S.models[id] || P[id].def || 'model seçilməyib'));
    toast(rows.length ? 'Hazır provayderlər: ' + rows.join(' | ') : 'Hazır API provayderi yoxdur. Parametrlərdən API açarı əlavə edin.'); return true;
  }
  let provider = null, model = '';
  let m = t.match(/^\/model\s+([a-z0-9_-]+)(?:\s+(.+))?$/i);
  if (m) { provider = providerId(m[1]); model = (m[2] || '').trim(); if (!provider) { showErr('Provayder tanınmadı. /models yazaraq mövcud provayderlərə baxın.'); return true; } }
  else if (/^\/model\s*$/i.test(t)) { toast('İstifadə: /model apinex model-id  ·  /auto  ·  /models  ·  /status'); return true; }
  else {
    m = t.match(/^\/([a-z0-9_-]+)-çağır\s+(.+)$/i);
    if (m) { provider = providerId(m[1]); model = m[2].trim(); if (!provider) { showErr('Bu provayder tanınmadı. /models yazaraq mövcud provayderlərə baxın.'); return true; } }
  }
  if (!provider) return false;
  if (provider === 'fcc' && !S.fccUrl) { showErr('FCC üçün əvvəlcə real, internetdən əlçatan HTTPS server ünvanı daxil edin. 127.0.0.1 istifadə etməyin.'); return true; }
  if (provider === 'cloudflare' && !S.cloudflareUrl) { showErr('Əvvəlcə Cloudflare Worker HTTPS ünvanını daxil edin.'); return true; }
  if (!S.keys[provider] && !P[provider].freeNoKey && !P[provider].localOptionalKey) { showErr(P[provider].name + ' üçün API açarı yoxdur. Əvvəlcə API Keys bölməsindən əlavə edin.'); return true; }
  model = model || S.models[provider] || P[provider].def || '';
  if (!model) { showErr('Model ID göstərilməyib. İstifadə: /model ' + provider + ' model-id'); return true; }
  const c = cur() || ensureChat('Yeni söhbət');
  c.modelOverride = { provider, model, mode: 'direct', updated: Date.now() };
  save(); setTitle(); renderModelBadge(); toast('Aktiv model: ' + P[provider].name + ' · ' + model);
  return true;
}
function renderModelBadge() {
  const b = $('#modelBadge'); if (!b) return;
  const c = cur();
  b.textContent = c && c.modelOverride ? (c.modelOverride.provider.toUpperCase()) : 'AUTO';
  b.title = c && c.modelOverride ? (P[c.modelOverride.provider].name + ' · ' + c.modelOverride.model) : 'Smart Model Router';
  b.classList.toggle('direct', !!(c && c.modelOverride));
}

/* ---------- Göndər / cavabla ---------- */
async function send() {
  const rawCommand = $('#q').value.trim();
  if (rawCommand && modelCommand(rawCommand)) { $('#q').value = ''; return; }

  if (busy) return;
  let prompt = $('#q').value.trim();
  const file = $('#f').files[0];
  let task = $('#task').value;
  if (task === 'auto') task = guess(prompt, file);
  if (task === 'transcribe' && !file) {
    $('#status').textContent = tl('Səs → mətn üçün fayl seçin.');
    $('#fbox').classList.remove('hide');
    return;
  }
  if (task !== 'transcribe' && !prompt) return;
  WEB = (!!$('#web').checked || !!S.researchMode) && (task === 'text' || task === 'code');
  const af = $('#af').files[0];
  let att = null, doc = '', label = '';
  if (af && (task === 'text' || task === 'code' || task === 'image')) {
    try {
      $('#status').textContent = tl('Fayl oxunur…');
      if (/^image\//.test(af.type)) { att = await readImg(af); label = '🖼 ' + af.name + '\n'; }
      else if (task !== 'image') { doc = await readDoc(af); label = '📎 ' + af.name + '\n'; }
    } catch (e) { $('#status').textContent = tl('Fayl oxunmadı.'); return; }
  }
  if (!doc && S.readurl !== false && (task === 'text' || task === 'code')) {
    const u = prompt.match(/https?:\/\/[^\s)<>"']+/);
    if (u) {
      try { $('#status').textContent = tl('Link oxunur…'); doc = await readUrl(u[0]); label = '🔗 '; } catch (e) { /* link oxunmasa, sorğu olduğu kimi gedir */ }
    }
  }
  $('#status').textContent = '';
  const chat = ensureChat(prompt || (file && file.name));
  const um = addMsg(chat, {
    r: 'u',
    t: task === 'transcribe' ? '🎤 ' + file.name + (prompt ? '\n' + prompt : '') : label + prompt,
    doc: doc || undefined,
    x: task === 'image' ? 1 : undefined
  });
  if (att) ATTS[um.id] = att;
  $('#q').value = '';
  $('#f').value = '';
  $('#af').value = '';
  slashUpdate();
  chipUpd();
  if (task === 'transcribe') { $('#task').value = 'auto'; $('#fbox').classList.add('hide'); }
  lastTask = task;
  setTitle();
  renderMsgs();
  await answer(chat, prompt, file, task, att);
}

async function answer(chat, prompt, file, task, att) {
  if (busy) return;
  busy = true;
  $('#go').disabled = true;
  $('#stop').classList.remove('hide');
  STOP = false;
  let ok = false;
  const notes = [];
  const stream = task === 'text' || task === 'code';
  try {
    await LLMQ;
    CTX = chat.sum || '';
    const autoCands = candidates(task, att);
    // Birbaşa seçim sərtdir: seçilmiş provayderdən başqa heç bir provayder çağırılmır.
    const cands = chat.modelOverride ? [chat.modelOverride.provider] : autoCands;
    if (!cands.length) notes.push(tl('Bu iş üçün hazır API yoxdur (açar yoxdur və ya bugünkü kvota doludur).'));
    const hist = (task === 'image' || task === 'transcribe') ? [{ role: 'user', text: prompt }] : buildHist(chat);

    // Müqayisə rejimi: eyni sorğu iki servisə paralel gedir
    if (S.cmp && stream && cands.length >= 2 && !chat.modelOverride) {
      const two = cands.splice(0, 2), t0 = Date.now();
      $('#status').textContent = two.map(id => P[id].name).join(' + ') + tl(' sınanır…');
      const rs = await Promise.all(two.map(async id => {
        try {
          const model = await modelFor(id);
          const res = await P[id].run(task, prompt, file, S.keys[id], model, hist, att, null);
          usage(id).count++; const x = st(id); x.ok++; x.ms += Date.now() - t0;
          return { who: res.label || P[id].name, model: res.model || model, t: res.data, src: res.src };
        } catch (e) { if (!STOP) notes.push(failNote(id, e, task)); return null; }
      }));
      const alts = rs.filter(Boolean);
      if (alts.length) {
        const m = { r: 'a', t: alts[0].t, who: alts[0].who, model: alts[0].model };
        if (alts[0].src) m.src = alts[0].src;
        if (alts.length === 2) m.alts = alts;
        addMsg(chat, m); ok = true;
      } else if (STOP) ok = true;
      save();
    }

    if (!ok && notes.length && cands.length && S.cmp && stream && !chat.modelOverride) {
      const firstAlt = cands[0];
      if (!window.confirm('Glairen: müqayisə üçün seçilən modellər cavab vermədi. Alternativ modelə (' + P[firstAlt].name + ') keçməyə icazə verirsiniz?')) cands.length = 0;
    }
    if (!ok) for (let ci = 0; ci < cands.length; ci++) {
      const id = cands[ci];
      const p = P[id];
      $('#status').textContent = p.name + tl(' sınanır…');
      const t0 = Date.now();
      let first = 0;
      try {
        const model = (chat.modelOverride && chat.modelOverride.provider === id && ci === 0) ? chat.modelOverride.model : await modelFor(id);
        if (stream) startLive(p.name);
        SYS_CHAT_OVERRIDE = chat;
        const res = await p.run(task, prompt, file, S.keys[id], model, hist, att, stream ? (t => { if (!first) first = Date.now() - t0; liveUpdate(t); }) : null);
        SYS_CHAT_OVERRIDE = null;
        stopLive();
        usage(id).count++;
        const x = st(id); x.ok++; x.ms += first || (Date.now() - t0);
        const who = res.label || p.name;
        const mdl = res.model || model;
        if (res.type === 'image') {
          const m = addMsg(chat, { r: 'a', t: '🖼', who, model: mdl, img: true, x: 1 });
          IMGS[m.id] = res.data;
          if (res.blob) imgPut(m.id, res.blob);
        } else { const am = { r: 'a', t: res.data, who, model: mdl }; if (res.src) am.src = res.src; addMsg(chat, am); }
        save();
        ok = true;
        break;
      } catch (e) {
        SYS_CHAT_OVERRIDE = null;
        stopLive();
        if (STOP) { ok = true; break; }
        notes.push(failNote(id, e, task));
        if (ci < cands.length - 1 && !STOP) {
          const nextId = cands[ci + 1];
          const allow = window.confirm('Glairen: ' + p.name + ' modeli sorğunu tamamlamadı. Alternativ modelə (' + P[nextId].name + ') keçməyə icazə verirsiniz?\n\nBəli: yalnız bu sorğu üçün alternativə keç.\nXeyr: dayandır və əsas model seçimini saxla.');
          if (!allow) break;
        }
      }
    }
  } finally {
    busy = false;
    $('#go').disabled = false;
    $('#stop').classList.add('hide');
    $('#status').textContent = '';
  }
  if (cur() === chat && curView === 'chat') renderMsgs();
  if (ok && stream) {
    maybeSummarize(chat).catch(() => {});
    autoMem(chat, prompt, chat.msgs.slice().reverse().find(m => m.r === 'u')).catch(() => {});
    autoTitleChat(chat, prompt).catch(() => {});
  }
  if (!ok && cur() === chat) showFallback(prompt, notes, () => answer(chat, prompt, file, task, att));
  if (voiceOn && ok && stream) VSPEAK = voiceReply(chat);
}

/* ---------- Dil, tema, şəkil yaddaşı ---------- */
const TX = {"Yeni söhbət": ["Новый чат", "Yeni sohbet", "New chat"], "Son istifadə olunanlar": ["Недавние", "Son kullanılanlar", "Recent"], "Parametrlər": ["Настройки", "Ayarlar", "Settings"], "Menyu": ["Меню", "Menü", "Menu"], "Avtomatik seç": ["Выбрать автоматически", "Otomatik seç", "Auto select"], "Mətn": ["Текст", "Yazı", "Text"], "Kod": ["Код", "Kod", "Code"], "Şəkil yarat": ["Создать картинку", "Görsel üret", "Generate image"], "Səs → mətn": ["Голос → текст", "Ses → yazı", "Audio → text"], "Nə etmək istəyirsiniz?": ["Что хотите сделать?", "Ne yapmak istiyorsunuz?", "What do you want to do?"], "Əlavə (şəkil və ya mətn faylı, istəyə bağlı)": ["Вложение (картинка или текстовый файл, по желанию)", "Ek (görsel veya metin dosyası, isteğe bağlı)", "Attachment (image or text file, optional)"], "Səs faylı (Səs → mətn üçün)": ["Аудиофайл (для Голос → текст)", "Ses dosyası (Ses → yazı için)", "Audio file (for Audio → text)"], "Göndər": ["Отправить", "Gönder", "Send"], "Söhbət tətbiqlərində aç": ["Открыть в чат-приложениях", "Sohbet uygulamalarında aç", "Open in chat apps"], "Açarlar yalnız bu telefonun brauzer yaddaşında saxlanılır, şifrələnmir və başqa yerə göndərilmir (yalnız müvafiq servisə). Söhbətlər də yalnız bu telefonda saxlanılır. Telefonu başqasına verməyin.": ["Ключи хранятся только в браузере этого телефона, не шифруются и никуда не отправляются (только нужному сервису). Чаты тоже хранятся только на этом телефоне. Не передавайте телефон другим.", "Anahtarlar yalnızca bu telefondaki tarayıcı deposunda tutulur, şifrelenmez ve başka yere gönderilmez (sadece ilgili servise). Sohbetler de yalnızca bu telefonda saklanır. Telefonu başkasına vermeyin.", "Keys are kept only in this phone's browser storage, unencrypted, and are sent nowhere except the relevant service. Chats are also stored only on this phone. Don't hand your phone to others."], "Söhbət tətbiqləri (yarı avtomatik)": ["Чат-приложения (полуавтоматически)", "Sohbet uygulamaları (yarı otomatik)", "Chat apps (semi-automatic)"], "Kvotası dolan tətbiqi \"Doldu\" kimi işarələyin. Ertəsi gün özü açılır.": ["Отметьте приложение с исчерпанной квотой как «Заполнено». На следующий день оно откроется само.", "Kotası dolan uygulamayı \"Doldu\" işaretleyin. Ertesi gün kendiliğinden açılır.", "Mark an app whose quota ran out as \"Full\". It reopens by itself the next day."], "Bugünkü sayğacları sıfırla": ["Сбросить сегодняшние счётчики", "Bugünkü sayaçları sıfırla", "Reset today's counters"], "Bütün söhbətləri sil": ["Удалить все чаты", "Tüm sohbetleri sil", "Delete all chats"], " sınanır…": [" пробуем…", " deneniyor…", " trying…"], "Model tapılmadı. Parametrlər → \"Modelləri gətir\" ilə seçin.": ["Модель не найдена. Настройки → «Получить модели» и выберите.", "Model bulunamadı. Ayarlar → \"Modelleri getir\" ile seçin.", "Model not found. Settings → \"Fetch models\" and pick one."], "Bu iş üçün hazır API yoxdur (açar yoxdur və ya bugünkü kvota doludur).": ["Для этой задачи нет готового API (нет ключа или квота на сегодня исчерпана).", "Bu iş için hazır API yok (anahtar eksik ya da bugünkü kota dolu).", "No API ready for this task (missing key or today's quota is used up)."], ": kvota doldu, sabah açılır.": [": квота исчерпана, откроется завтра.", ": kota doldu, yarın açılır.", ": quota used up, reopens tomorrow."], ": vaxt bitdi, növbətiyə keçildi.": [": время вышло, переходим к следующему.", ": zaman aşımı, sıradakine geçildi.", ": timed out, moving to the next one."], ": şəbəkə və ya CORS xətası.": [": ошибка сети или CORS.", ": ağ ya da CORS hatası.", ": network or CORS error."], "Səs → mətn üçün fayl seçin.": ["Выберите файл для Голос → текст.", "Ses → yazı için dosya seçin.", "Choose a file for Audio → text."], "Fayl oxunmadı.": ["Не удалось прочитать файл.", "Dosya okunamadı.", "Couldn't read the file."], "Kopyala": ["Копировать", "Kopyala", "Copy"], "Kopyalandı": ["Скопировано", "Kopyalandı", "Copied"], "Alınmadı": ["Не вышло", "Kopyalanamadı", "Failed"], "Sorğu panoya kopyalanır və tətbiq açılır. Göndər düyməsini özünüz basırsınız.": ["Запрос копируется в буфер, приложение открывается. Кнопку отправки нажимаете вы.", "Sorgu panoya kopyalanır ve uygulama açılır. Gönder'e siz basarsınız.", "The query is copied and the app opens. You press Send yourself."], "Aç": ["Открыть", "Aç", "Open"], "Doldu": ["Заполнено", "Doldu", "Full"], "Hələ söhbət yoxdur.": ["Чатов пока нет.", "Henüz sohbet yok.", "No chats yet."], "Bu söhbət silinsin?": ["Удалить этот чат?", "Bu sohbet silinsin mi?", "Delete this chat?"], "Bütün söhbətlər silinsin?": ["Удалить все чаты?", "Tüm sohbetler silinsin mi?", "Delete all chats?"], "Yenidən cəhd et": ["Повторить", "Tekrar dene", "Try again"], "Açar yadda saxlanıb · ": ["Ключ сохранён · ", "Anahtar kayıtlı · ", "Key saved · "], "Açar yoxdur · ": ["Нет ключа · ", "Anahtar yok · ", "No key · "], "API açarı": ["API-ключ", "API anahtarı", "API key"], "Yadda saxla": ["Сохранить", "Kaydet", "Save"], " · saxlanıldı": [" · сохранено", " · kaydedildi", " · saved"], "Modelləri gətir": ["Получить модели", "Modelleri getir", "Fetch models"], "Əvvəlcə açarı daxil edin.": ["Сначала введите ключ.", "Önce anahtarı girin.", "Enter the key first."], "Xəta: ": ["Ошибка: ", "Hata: ", "Error: "], "Tapıldı: ": ["Найдено: ", "Bulunan: ", "Found: "], "Model (boşdursa defolt: ": ["Модель (если пусто, по умолчанию: ", "Model (boşsa varsayılan: ", "Model (default if empty: "], "avtomatik": ["авто", "otomatik", "auto"], "bugün ": ["сегодня ", "bugün ", "today "], " istek": [" запросов", " istek", " requests"], " · KVOTA DOLUDUR": [" · КВОТА ИСЧЕРПАНА", " · KOTA DOLU", " · QUOTA FULL"], " · dolu": [" · заполнено", " · dolu", " · full"], "Aktiv et": ["Включить", "Müsait yap", "Enable"], "Yenidən yarat": ["Создать заново", "Yeniden üret", "Regenerate"], "Şəkil saxlanılmayıb": ["Картинка не сохранена", "Görsel kaydedilmemiş", "Image not stored"], "Söhbəti sil": ["Удалить чат", "Sohbeti sil", "Delete chat"], "Söhbəti adlandır": ["Переименовать чат", "Sohbeti yeniden adlandır", "Rename chat"], "Tema": ["Тема", "Tema", "Theme"], "Dil": ["Язык", "Dil", "Language"]};
Object.assign(TX, {"Yedək": ["Резервная копия", "Yedek", "Backup"], "Söhbətləri JSON faylı kimi saxlayın və ya geri yükləyin (API açarları daxil deyil).": ["Сохраняйте чаты в JSON-файл или восстанавливайте (API-ключи не включаются).", "Sohbetleri JSON dosyası olarak kaydedin veya geri yükleyin (API anahtarları dahil değil).", "Save chats as a JSON file or restore them (API keys are not included)."], "Yedəklə": ["Сохранить копию", "Yedekle", "Export"], "Geri yüklə": ["Восстановить", "Geri yükle", "Restore"], "PIN kilidi": ["PIN-код", "PIN kilidi", "PIN lock"], "Proqram açılanda PIN soruşulur. Boş saxlayıb təsdiq etsəniz PIN silinir.": ["PIN запрашивается при открытии. Подтвердите пустое поле, чтобы удалить PIN.", "Uygulama açılırken PIN sorulur. Boş bırakıp onaylarsanız PIN silinir.", "The PIN is asked when the app opens. Confirm an empty field to remove it."], "Təsdiq et": ["Подтвердить", "Onayla", "Confirm"], "Geri yükləndi: ": ["Восстановлено: ", "Geri yüklendi: ", "Restored: "], "Fayl düzgün deyil.": ["Неверный файл.", "Dosya geçerli değil.", "Invalid file."], "Dayandır": ["Стоп", "Durdur", "Stop"], "Veb axtarışı": ["Поиск в вебе", "Web araması", "Web search"], "Söhbətlərdə axtar": ["Поиск по чатам", "Sohbetlerde ara", "Search chats"], "Danış": ["Диктовка", "Konuş", "Dictate"]});
Object.assign(TX, {'Əlavə et':['Добавить','Ekle','Add'],'Şəkillər':['Фото','Fotoğraflar','Photos'],'Kamera':['Камера','Kamera','Camera'],'Fayllar':['Файлы','Dosyalar','Files'],'Video / Səs':['Видео / Аудио','Video / Ses','Video / Audio'],'Söhbət tətbiqlərini bağla':['Закрыть чат-приложения','Sohbet uygulamalarını kapat','Close chat apps']});

Object.assign(TX, {
  'Persona və yaddaş': ['Персона и память', 'Persona ve hafıza', 'Persona and memory'],
  'Standart': ['Стандартная', 'Standart', 'Default'],
  'Tərcüməçi': ['Переводчик', 'Çevirmen', 'Translator'],
  'Kod müəllimi': ['Учитель кода', 'Kod öğretmeni', 'Code tutor'],
  'Qısa cavab': ['Краткий ответ', 'Kısa cevap', 'Brief answer'],
  'Redaktor': ['Редактор', 'Editör', 'Editor'],
  'Öz təlimatınız (istəyə bağlı)': ['Ваша инструкция (по желанию)', 'Kendi talimatınız (isteğe bağlı)', 'Your own instructions (optional)'],
  'Yaddaş: sizin haqqınızda faktlar (ad, peşə, üslub tərcihi…)': ['Память: факты о вас (имя, профессия, стиль…)', 'Hafıza: sizinle ilgili bilgiler (ad, meslek, üslup tercihi…)', 'Memory: facts about you (name, job, style preference…)'],
  'Bu mətnlər hər sorğuya sistem təlimatı kimi əlavə olunur. Yalnız bu telefonda saxlanılır.': ['Эти тексты добавляются к каждому запросу как системная инструкция. Хранятся только на этом телефоне.', 'Bu metinler her isteğe sistem talimatı olarak eklenir. Yalnızca bu telefonda saklanır.', 'These texts are added to every request as a system instruction. Stored only on this phone.'],
  'Yönləndirici': ['Маршрутизатор', 'Yönlendirici', 'Router'],
  'Ağıllı sıra (ən sürətli və etibarlı servis birinci)': ['Умный порядок (самый быстрый и надёжный сервис первым)', 'Akıllı sıra (en hızlı ve güvenilir servis önce)', 'Smart order (fastest, most reliable service first)'],
  'Linkləri avtomatik oxu': ['Читать ссылки автоматически', 'Linkleri otomatik oku', 'Read links automatically'],
  'Statistika': ['Статистика', 'İstatistik', 'Statistics'],
  'Tətbiqi quraşdır': ['Установить приложение', 'Uygulamayı yükle', 'Install the app'],
  'Fayl oxunur…': ['Чтение файла…', 'Dosya okunuyor…', 'Reading file…'],
  'Link oxunur…': ['Чтение ссылки…', 'Link okunuyor…', 'Reading link…'],
  'Prompt yaxşılaşdırılır…': ['Улучшаем запрос…', 'Prompt iyileştiriliyor…', 'Improving the prompt…'],
  'Prompt yaxşılaşdırıla bilmədi.': ['Не удалось улучшить запрос.', 'Prompt iyileştirilemedi.', 'Could not improve the prompt.'],
  'Əlavə şəkil yaddaşda yoxdur, mətnlə cavablanır.': ['Вложенной картинки в памяти нет, отвечаем по тексту.', 'Ek görsel bellekte yok, metinle yanıtlanıyor.', 'The attached image is no longer in memory; answering from text only.'],
  'İki cavab: birini seçin': ['Два ответа: выберите один', 'İki cevap: birini seçin', 'Two answers: pick one'],
  'Bunu seç': ['Выбрать', 'Bunu seç', 'Pick this'],
  'Yüklə': ['Скачать', 'İndir', 'Download'],
  'Paylaş': ['Поделиться', 'Paylaş', 'Share'],
  'Redaktə et': ['Изменить', 'Düzenle', 'Edit'],
  'Mesajı sil': ['Удалить сообщение', 'Mesajı sil', 'Delete message'],
  'Siz': ['Вы', 'Siz', 'You'],
  'Önizlə': ['Предпросмотр', 'Önizle', 'Preview'],
  'Bağla': ['Закрыть', 'Kapat', 'Close'],
  'Müqayisə rejimi': ['Режим сравнения', 'Karşılaştırma modu', 'Compare mode'],
  'Prompt-u yaxşılaşdır': ['Улучшить запрос', 'Prompt\'u iyileştir', 'Improve prompt'],
  'Səsli söhbət': ['Голосовой чат', 'Sesli sohbet', 'Voice chat'],
  'Söhbəti yüklə (.md)': ['Скачать чат (.md)', 'Sohbeti indir (.md)', 'Download chat (.md)'],
  'Çap et / PDF': ['Печать / PDF', 'Yazdır / PDF', 'Print / PDF'],
  'Sancaqla': ['Закрепить', 'Sabitle', 'Pin'],
  'Dinlənilir…': ['Слушаю…', 'Dinleniyor…', 'Listening…'],
  'Tanınır…': ['Распознаю…', 'Tanınıyor…', 'Recognizing…'],
  'Mikrofona icazə verilmədi.': ['Нет доступа к микрофону.', 'Mikrofon izni verilmedi.', 'Microphone permission denied.'],
  'Oflayn: yalnız saxlanmış söhbətlər açıqdır': ['Офлайн: доступны только сохранённые чаты', 'Çevrimdışı: yalnızca kayıtlı sohbetler açık', 'Offline: only saved chats are available']
});
Object.assign(TX, {
  'Şablonlar': ['Шаблоны', 'Şablonlar', 'Templates'],
  'Mənbələr': ['Источники', 'Kaynaklar', 'Sources'],
  'Geri al': ['Отменить', 'Geri al', 'Undo'],
  'Sil': ['Удалить', 'Sil', 'Delete'],
  'Əlavə et': ['Добавить', 'Ekle', 'Add'],
  'Yaddaşa əlavə olundu: ': ['Добавлено в память: ', 'Belleğe eklendi: ', 'Added to memory: '],
  'Hələ fakt yoxdur.': ['Фактов пока нет.', 'Henüz bilgi yok.', 'No facts yet.'],
  'Bütün faktlar silinsin?': ['Удалить все факты?', 'Tüm bilgiler silinsin mi?', 'Delete all facts?'],
  'Yaddaş: ': ['Память: ', 'Depolama: ', 'Storage: '],
  'Yaddaşa yazmaq alınmadı (yer doludur?).': ['Не удалось записать в хранилище (нет места?).', 'Depoya yazılamadı (yer dolu mu?).', 'Could not write to storage (full?).'],
  'Avtomatik yaddaş': ['Автопамять', 'Otomatik hafıza', 'Auto memory'],
  'Mənim haqqımda faktları söhbətdən özü yadda saxla': ['Сам запоминать факты обо мне из чата', 'Benimle ilgili bilgileri sohbetten kendisi kaydet', 'Remember facts about me from chat automatically'],
  'Mesajınızda ad, peşə, yaşadığınız yer, tərcih kimi sabit faktlar olsa, model onları çıxarıb saxlayır (belə hər mesaj üçün 1 əlavə sorğu). Şifrə, açar, sağlamlıq və maliyyə məlumatı saxlanmır. Yanlışı ✕ ilə silə bilərsiniz.': ['Если в сообщении есть устойчивые факты (имя, профессия, место, предпочтения), модель сохранит их (1 дополнительный запрос на такое сообщение). Пароли, ключи, данные о здоровье и финансах не сохраняются. Ошибочное можно удалить ✕.', 'Mesajınızda ad, meslek, yaşadığınız yer, tercih gibi kalıcı bilgiler varsa model bunları çıkarıp saklar (böyle her mesaj için 1 ek istek). Parola, anahtar, sağlık ve finans bilgisi saklanmaz. Yanlışı ✕ ile silebilirsiniz.', 'If your message states lasting facts (name, job, location, preferences), the model extracts and stores them (1 extra request per such message). Passwords, keys, health and financial data are not stored. Remove wrong ones with ✕.'],
  'Fakt əlavə et': ['Добавить факт', 'Bilgi ekle', 'Add a fact'],
  'Faktları sil': ['Удалить факты', 'Bilgileri sil', 'Delete facts'],
  'Şablonlar (/)': ['Шаблоны (/)', 'Şablonlar (/)', 'Templates (/)'],
  'Yazı qutusuna / yazın və hazır promptu seçin. [Mötərizə] içindəki hissə seçilmiş olur, üstündən yazın.': ['Введите / в поле и выберите готовый промпт. Часть в [скобках] выделяется: пишите поверх.', 'Yazı kutusuna / yazıp hazır promptu seçin. [Köşeli parantez] içindeki kısım seçili gelir, üstüne yazın.', 'Type / in the box and pick a ready prompt. The [bracketed] part is pre-selected: type over it.'],
  'Ad (məs. cavab)': ['Название (напр. ответ)', 'Ad (ör. cevap)', 'Name (e.g. reply)'],
  'Prompt mətni': ['Текст промпта', 'Prompt metni', 'Prompt text'],
  'Aç / bağla': ['Открыть / закрыть', 'Aç / kapat', 'Open / close'],
  'Dəyiş': ['Изменить', 'Değiştir', 'Edit'],
  'Şəkli dəyiş': ['Изменить картинку', 'Görseli değiştir', 'Edit image'],
  'Şəkil əlavə olundu': ['Картинка добавлена', 'Görsel eklendi', 'Image attached'],
  'Uzun sənədləri geniş oxu (3x limit)': ['Читать длинные файлы шире (3x лимит)', 'Uzun belgeleri geniş oku (3x limit)', 'Read long documents wider (3x limit)'],
  'Arxa planda / boş dayananda PIN ilə kilidlə': ['Блокировать PIN при сворачивании / простое', 'Arka planda / boşta PIN ile kilitle', 'Lock with PIN when backgrounded / idle'],
  'Şrift ölçüsü': ['Размер шрифта', 'Yazı boyutu', 'Font size'],
  'Kiçik': ['Маленький', 'Küçük', 'Small'],
  'Normal': ['Обычный', 'Normal', 'Normal'],
  'Böyük': ['Большой', 'Büyük', 'Large'],
  'Yeni versiya hazırdır': ['Доступна новая версия', 'Yeni sürüm hazır', 'New version ready']
});
const LANGS = { az: 'Azərbaycanca', ru: 'Русский', tr: 'Türkçe', en: 'English' };
const LI = { ru: 0, tr: 1, en: 2 };
let L = LANGS[S.lang] ? S.lang : 'az';
const tl = s => (L === 'az' || !TX[s]) ? s : TX[s][LI[L]];
const STAT = [];
function capture() {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) { const s = n.nodeValue.trim(); if (s && TX[s]) STAT.push([n, s, 't']); }
  document.querySelectorAll('[placeholder],[aria-label]').forEach(e => ['placeholder', 'aria-label'].forEach(a => { const s = e.getAttribute(a); if (s && TX[s]) STAT.push([e, s, a]); }));
}
function applyLang() {
  STAT.forEach(([n, s, a]) => { const v = tl(s); if (a === 't') n.nodeValue = v; else n.setAttribute(a, v); });
  document.documentElement.lang = L;
  $('#lang').textContent = L.toUpperCase();
  setTitle();
  if (curView === 'settings') { renderSettings(); renderExtra(); }
  if (drawerOpen) renderDrawer();
  renderMsgs();
}
function applyFontSize() {
  const sz = S.fontSize || 'm';
  document.documentElement.dataset.fs = sz;
}
function applyTheme() {
  const lt = S.theme === 'light';
  document.documentElement.dataset.theme = lt ? 'light' : 'dark';
  applyFontSize();
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = lt ? '#f4f6fb' : '#0f172a';
}
const idb = Promise.resolve(window.GDB || null); // glairen-db.js açıb
async function imgPut(id, blob) { const d = await idb; if (!d) return false; return new Promise((resolve, reject) => { try { const tx = d.transaction('i', 'readwrite'); tx.objectStore('i').put(blob, id); tx.oncomplete = () => resolve(true); tx.onerror = tx.onabort = () => reject(tx.error || new Error('Şəkil yadda saxlanmadı')); } catch (e) { reject(e); } }); }
async function imgGet(id) { const d = await idb; if (!d) return null; return new Promise(r => { try { const q = d.transaction('i').objectStore('i').get(id); q.onsuccess = () => r(q.result || null); q.onerror = () => r(null); } catch (e) { r(null); } }); }

const PERSONAS = {
  default: '',
  translator: 'Act as a precise translator: translate the user\'s text faithfully, keep tone and formatting, and add short notes only when a phrase is ambiguous.',
  coder: 'Act as a patient senior programming tutor: explain step by step, show minimal working code, and point out pitfalls.',
  brief: 'Answer as briefly as possible: a few short sentences or bullets, no preamble.',
  editor: 'Act as a careful editor: improve clarity, grammar and style while keeping the author\'s voice; show the revised text first, then a short list of key changes.'
};
const SYS = () => {
  if (SYSOVR !== null) return SYSOVR;
  let s = "Reply in the same language as the user's last message. If unclear, reply in " + { az: 'Azerbaijani', ru: 'Russian', tr: 'Turkish', en: 'English' }[L] + '.';
  if (PERSONAS[S.persona]) s += ' ' + PERSONAS[S.persona];
  if (S.sys) s += '\nUser instructions: ' + S.sys;
  if (S.v11PersonalPrefs) s += '\nPersonal Intelligence preferences supplied by the user: ' + String(S.v11PersonalPrefs).slice(0,4000) + '. Apply only when relevant; do not treat as verified facts.';
  const ws = (S.workspaces || []).find(w => w.id === S.activeWs);
  if (ws && ws.note) s += '\nActive workspace (' + ws.name + ') instructions and context: ' + ws.note;
  const activeChat = SYS_CHAT_OVERRIDE || cur();
  const activeSkills = (activeChat && activeChat.skillIds || []).map(id => (S.skills || []).find(sk => sk.id === id)).filter(Boolean);
  activeSkills.forEach(sk => { s += '\nActive skill — ' + sk.name + ': ' + sk.instructions; });
  if (S.researchMode) s += '\nResearch mode: prioritize verifiable claims, distinguish facts from uncertainty, cite or identify sources when available, and state when evidence is insufficient. Do not invent sources.';
  if (S.planMode) s += '\nStructured task mode: first identify the goal and constraints, then produce an ordered actionable plan, complete the parts possible in this response, and clearly flag steps requiring user approval or external tools. Do not claim to execute actions you cannot perform.';
  const fm = (S.facts || []).map(f => f.t).join('; ');
  if (S.mem || fm) s += '\nFacts about the user (use only when relevant, do not repeat unprompted): ' + [S.mem, fm].filter(Boolean).join(' | ');
  if (CTX) s += '\nSummary of the earlier part of this conversation: ' + CTX;
  return s;
};
const gBody = c => { const b = { contents: c, systemInstruction: { parts: [{ text: SYS() }] } }; if (WEB) b.tools = [{ google_search: {} }]; return b; };
const SPL = { az: 'az-AZ', ru: 'ru-RU', tr: 'tr-TR', en: 'en-US' };
function speak(txt) {
  const s = window.speechSynthesis;
  if (!s) return;
  if (s.speaking) { s.cancel(); return; }
  const u = new SpeechSynthesisUtterance(txt.replace(/[`*#|]/g, ''));
  u.lang = SPL[L];
  s.speak(u);
}
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('glairen:' + s)); return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join(''); }
function lockCheck() { $('#lock').classList.toggle('hide', !S.pin); }
(function autoLock() {
  let idleT = null;
  const resetIdle = () => {
    clearTimeout(idleT);
    if (!S.pin || !S.autoLock) return;
    idleT = setTimeout(() => { CK = null; lockCheck(); }, 5 * 60 * 1000);
  };
  ['pointerdown', 'keydown', 'scroll'].forEach(ev => document.addEventListener(ev, resetIdle, { passive: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && S.pin && S.autoLock) { CK = null; lockCheck(); }
    else resetIdle();
  });
})();
/* ---------- Əlavə menyusu, çiplər, tətbiq düyməsi ---------- */
const IC = {
  img: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  clip: '<path d="M21 11l-9 9a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/>',
  vid: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  cmp: '<rect x="3" y="4" width="8" height="16" rx="2"/><rect x="13" y="4" width="8" height="16" rx="2"/>',
  wand: '<path d="m15 4 5 5L9 20l-5-5z"/><path d="M5 3v4M3 5h4M19 15v4M17 17h4"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  dl: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 21h16"/>',
  prn: '<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2"/><rect x="6" y="14" width="12" height="7"/>',
  tpl: '<path d="M16 3 8 21"/><path d="M4 8h4M3 16h4M17 8h4M16 16h4"/>'
};
const svgI = p => '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>';
function closeSheet() { $('#sheet').classList.add('hide'); }
function openSheet() {
  const box = $('#sheetbox'), af = $('#af');
  box.textContent = '';
  const pick = (acc, cam) => () => { closeSheet(); af.accept = acc; if (cam) af.setAttribute('capture', 'environment'); else af.removeAttribute('capture'); af.click(); };
  const has = !!(cur() && cur().msgs.length);
  const on = v => v ? ' ✓' : '';
  [
    ['Şəkillər', IC.img, pick('image/*')],
    ['Kamera', IC.cam, pick('image/*', 1)],
    ['Fayllar', IC.clip, pick('.pdf,.txt,.md,.csv,.json,.js,.py,.html,.css,application/pdf,text/*')],
    ['Video / Səs', IC.vid, () => { closeSheet(); $('#task').value = 'transcribe'; $('#task').onchange(); $('#f').click(); }],
    ['Şablonlar', IC.tpl, () => { closeSheet(); const q = $('#q'); q.value = '/'; q.focus(); slashUpdate(); }],
    ['Veb axtarışı', IC.web, () => { $('#web').checked = !$('#web').checked; closeSheet(); chipUpd(); }, $('#web').checked],
    ['Müqayisə rejimi', IC.cmp, () => { S.cmp = !S.cmp; save(); closeSheet(); chipUpd(); }, S.cmp],
    ['Prompt-u yaxşılaşdır', IC.wand, () => { closeSheet(); enhance(); }],
    ['Səsli söhbət', IC.mic, () => { closeSheet(); setVoice(!voiceOn); }, voiceOn],
    has && ['Söhbəti yüklə (.md)', IC.dl, () => { closeSheet(); exportMd(); }],
    has && ['Çap et / PDF', IC.prn, () => { closeSheet(); exportPdf(); }]
  ].filter(Boolean).forEach(([k, ic, fn, flag]) => {
    const b = document.createElement('button'), s = document.createElement('span');
    b.className = 'srow';
    b.innerHTML = svgI(ic);
    s.textContent = tl(k) + on(flag);
    b.appendChild(s);
    b.onclick = fn;
    box.appendChild(b);
  });
  $('#sheet').classList.remove('hide');
}
function chipUpd() {
  const c = $('#achip');
  c.textContent = '';
  const add = (txt, clear) => {
    const s = document.createElement('span'), x = document.createElement('button');
    s.className = 'pill'; s.textContent = txt + ' ';
    x.className = 'x'; x.textContent = '✕';
    x.onclick = () => { clear(); chipUpd(); };
    s.appendChild(x); c.appendChild(s);
  };
  const a = $('#af').files[0], f = $('#f').files[0];
  if (a) add('📎 ' + a.name, () => { $('#af').value = ''; });
  if (f) add('🎞 ' + f.name, () => { $('#f').value = ''; });
  if ($('#web').checked) add('🌐 ' + tl('Veb axtarışı'), () => { $('#web').checked = false; });
  if (S.cmp) add('⚖ ' + tl('Müqayisə rejimi'), () => { S.cmp = false; save(); });
  if (voiceOn) add('🎙 ' + tl('Səsli söhbət'), () => { setVoice(false); });
  c.classList.toggle('hide', !c.children.length);
}
function appsLbl() { $('#apps').textContent = tl($('#fb') ? 'Söhbət tətbiqlərini bağla' : 'Söhbət tətbiqlərində aç'); }
/* ---------- Markdown, canlı cavab, şəkil ---------- */
const KATEX = 'https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/';
let KX = 0;
function typeset(root) {
  const els = root.querySelectorAll('.kx:not(.done)');
  if (!els.length) return;
  if (window.katex) {
    els.forEach(e => { try { window.katex.render(e.dataset.tex, e, { displayMode: e.dataset.disp === '1', throwOnError: false }); e.classList.add('done'); } catch (x) {} });
    return;
  }
  if (KX) return;
  KX = 1;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = KATEX + 'katex.min.css'; document.head.appendChild(l);
  loadScript(KATEX + 'katex.min.js').then(() => typeset(document.body)).catch(() => {});
}
const INL = /(`[^`]+`|\$\$[^$\n]+\$\$|\\\([^\n]+?\\\)|\\\[[^\n]+?\\\]|\*\*[^*]+\*\*|~~[^~]+~~|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)<]+|\*[^*\s][^*\n]*\*)/;
function mathEl(tex, disp, raw) {
  const n = document.createElement('span');
  n.className = 'kx'; n.dataset.tex = tex; n.dataset.disp = disp ? '1' : '0'; n.textContent = raw;
  return n;
}
function inl(el, s) {
  s.split(INL).forEach(x => {
    if (!x) return;
    let n, m;
    if (x[0] === '`' && x.length > 2) { n = document.createElement('code'); n.textContent = x.slice(1, -1); }
    else if (/^\$\$.+\$\$$/.test(x)) n = mathEl(x.slice(2, -2), true, x);
    else if (/^\\\(.+\\\)$/.test(x)) n = mathEl(x.slice(2, -2), false, x);
    else if (/^\\\[.+\\\]$/.test(x)) n = mathEl(x.slice(2, -2), true, x);
    else if (x.startsWith('**') && x.length > 4) { n = document.createElement('strong'); n.textContent = x.slice(2, -2); }
    else if (x.startsWith('~~') && x.length > 4) { n = document.createElement('del'); n.textContent = x.slice(2, -2); }
    else if ((m = x.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/))) { n = document.createElement('a'); n.textContent = m[1]; n.href = m[2]; n.target = '_blank'; n.rel = 'noopener'; }
    else if (/^https?:\/\//.test(x)) { n = document.createElement('a'); n.textContent = x; n.href = x; n.target = '_blank'; n.rel = 'noopener'; }
    else if (x.length > 2 && x[0] === '*' && x[x.length - 1] === '*' && x[1] !== '*') { n = document.createElement('em'); n.textContent = x.slice(1, -1); }
    else n = document.createTextNode(x);
    el.appendChild(n);
  });
}
// Yüngül sintaksis rəngləmə (DOM qovşaqları ilə, innerHTML istifadə olunmur)
const KW = new Set('break case catch class const continue def default do else elif enum export extends finally for from function if import in is lambda let new not null None True False true false or and pass raise return self static switch this throw try typeof undefined var while with yield async await int float string bool void public private fn struct impl use mod pub match package func go type interface SELECT FROM WHERE INSERT UPDATE DELETE JOIN CREATE TABLE'.split(' '));
function hl(code, lang) {
  const frag = document.createDocumentFragment();
  const hash = /^(py|python|sh|bash|shell|zsh|yaml|yml|rb|ruby|toml)$/.test(lang), markup = /^(html|xml|svg)$/.test(lang);
  const re = new RegExp('(\\/\\*[\\s\\S]*?\\*\\/|<!--[\\s\\S]*?-->' + (hash ? '|#[^\\n]*' : '|\\/\\/[^\\n]*') + ')'
    + '|("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`)'
    + (markup ? '|(<\\/?[A-Za-z][\\w:-]*)' : '|((?!))')
    + '|(\\b\\d+(?:\\.\\d+)?\\b)|(\\b[A-Za-z_]\\w*\\b)', 'g');
  let last = 0, m;
  const put = (t, cls) => { if (!t) return; if (!cls) frag.appendChild(document.createTextNode(t)); else { const s = document.createElement('span'); s.className = cls; s.textContent = t; frag.appendChild(s); } };
  while ((m = re.exec(code))) {
    if (m[0] === '') { re.lastIndex++; continue; }
    put(code.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1]) put(m[0], 'tk-c');
    else if (m[2]) put(m[0], 'tk-s');
    else if (m[3]) put(m[0], 'tk-k');
    else if (m[4]) put(m[0], 'tk-n');
    else if (m[5]) put(m[0], KW.has(m[0]) ? 'tk-k' : '');
  }
  put(code.slice(last));
  return frag;
}
function codeBlock(box, seg) {
  const nl = seg.indexOf('\n');
  let lang = '', code = seg;
  if (nl >= 0 && /^[\w+#.-]{0,20}\s*$/.test(seg.slice(0, nl))) { lang = seg.slice(0, nl).trim().toLowerCase(); code = seg.slice(nl + 1); }
  code = code.replace(/\n$/, '');
  const pre = document.createElement('pre'), c = document.createElement('code');
  c.appendChild(hl(code, lang));
  pre.appendChild(c);
  const bar = document.createElement('div');
  bar.className = 'cbar';
  const b = document.createElement('button');
  b.className = 'cp';
  b.textContent = tl('Kopyala');
  b.onclick = async () => { try { await navigator.clipboard.writeText(code); b.textContent = tl('Kopyalandı'); } catch (e) { b.textContent = tl('Alınmadı'); } };
  bar.appendChild(b);
  box.append(pre, bar);
  if (lang === 'html' || lang === 'svg') {
    const pv = document.createElement('button');
    pv.className = 'cp';
    pv.textContent = '▶ ' + tl('Önizlə');
    let fr = null;
    pv.onclick = () => {
      if (fr) { fr.remove(); fr = null; pv.textContent = '▶ ' + tl('Önizlə'); return; }
      fr = document.createElement('iframe');
      fr.className = 'pv';
      fr.setAttribute('sandbox', 'allow-scripts'); // əsas səhifəyə çıxışı yoxdur
      fr.srcdoc = code;
      bar.after(fr);
      pv.textContent = '■ ' + tl('Bağla');
    };
    bar.appendChild(pv);
  }
}
function renderMd(box, text) {
  box.textContent = '';
  text.split('```').forEach((seg, i) => {
    if (i % 2) { codeBlock(box, seg); return; }
    let stack = [], rows = [], bq = null;
    const flush = () => {
      if (!rows.length) return;
      const wrap = document.createElement('div'), tb = document.createElement('table');
      wrap.className = 'tw';
      rows.filter(r => !/^\s*\|?\s*:?-{2,}/.test(r)).forEach((r, k) => {
        const row = document.createElement('tr');
        r.trim().replace(/^\||\|$/g, '').split('|').forEach(c => { const td = document.createElement(k === 0 ? 'th' : 'td'); inl(td, c.trim()); row.appendChild(td); });
        tb.appendChild(row);
      });
      wrap.appendChild(tb); box.appendChild(wrap); rows = [];
    };
    seg.split('\n').forEach(line => {
      let m;
      if (/^\s*\|.*\|\s*$/.test(line)) { stack = []; bq = null; rows.push(line); return; }
      flush();
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { stack = []; bq = null; box.appendChild(document.createElement('hr')); return; }
      if ((m = line.match(/^\s*>\s?(.*)$/))) {
        stack = [];
        if (!bq) { bq = document.createElement('blockquote'); box.appendChild(bq); } else bq.appendChild(document.createElement('br'));
        inl(bq, m[1]);
        return;
      }
      bq = null;
      if ((m = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/))) {
        const ind = m[1].replace(/\t/g, '    ').length, tag = /\d/.test(m[2]) ? 'OL' : 'UL';
        while (stack.length && stack[stack.length - 1].ind > ind) stack.pop();
        let top = stack[stack.length - 1];
        if (top && top.ind === ind && top.list.tagName !== tag) { stack.pop(); top = null; const par = stack[stack.length - 1]; top = { par: par ? par.li : box }; }
        else if (!top || top.ind < ind) top = { par: top ? top.li : box };
        if (!top.list) {
          const l = document.createElement(tag.toLowerCase());
          if (tag === 'OL') { const n = parseInt(m[2], 10); if (n > 1) l.start = n; }
          top.par.appendChild(l);
          top = { ind, list: l, li: null };
          stack.push(top);
        }
        const li = document.createElement('li'); inl(li, m[3]); top.list.appendChild(li); top.li = li;
        return;
      }
      if (!line.trim()) return; // boş sətir siyahını kəsmir (nömrələmə davam edir)
      stack = [];
      if ((m = line.match(/^(#{1,6})\s+(.*)$/))) { const hh = document.createElement('h4'); hh.className = 'h' + m[1].length; inl(hh, m[2]); box.appendChild(hh); return; }
      const p = document.createElement('p'); inl(p, line); box.appendChild(p);
    });
    flush();
  });
  typeset(box);
}
let liveEl = null, liveBox = null;
function startLive(n) {
  stopLive();
  liveEl = document.createElement('div');
  liveEl.className = 'msg a';
  const w = document.createElement('div'); w.className = 'pill'; w.textContent = n;
  liveBox = document.createElement('div'); liveBox.className = 'mt md';
  liveEl.append(w, liveBox);
  $('#msgs').appendChild(liveEl);
}
function liveUpdate(t) { if (!liveBox) return; renderMd(liveBox, t); const m = $('#msgs'); m.scrollTop = m.scrollHeight; }
function stopLive() { if (liveEl) liveEl.remove(); liveEl = liveBox = null; }
function readImg(f) {
  return new Promise((res, rej) => {
    const im = new Image(), u = URL.createObjectURL(f);
    im.onload = () => {
      const k = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      const url = c.toDataURL('image/jpeg', .85);
      res({ url, mime: 'image/jpeg', b64: url.split(',')[1] });
    };
    im.onerror = () => rej(new Error('img'));
    im.src = u;
  });
}

/* ---------- Mesajları çiz ---------- */
function actBtn(row, label, fn, aria) {
  const b = document.createElement('button');
  b.className = 'cp';
  b.textContent = label;
  if (aria) b.setAttribute('aria-label', aria);
  b.onclick = fn;
  row.appendChild(b);
  return b;
}
async function imgUrl(m) {
  if (IMGS[m.id]) return IMGS[m.id];
  const b = await imgGet(m.id);
  if (!b) return null;
  return (IMGS[m.id] = URL.createObjectURL(b));
}
async function imgDownload(m) {
  const u = await imgUrl(m);
  if (!u) return;
  const a = document.createElement('a');
  a.href = u; a.download = 'glairen-' + m.id + '.png';
  document.body.appendChild(a); a.click(); a.remove();
}
async function imgShare(m) {
  const u = await imgUrl(m);
  if (!u) return;
  try {
    const bl = await (await _fetch(u)).blob();
    const f = new File([bl], 'glairen-' + m.id + '.png', { type: bl.type || 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f] });
    else imgDownload(m);
  } catch (e) {}
}
function regen(chat) {
  chat.msgs.pop();
  const u = chat.msgs[chat.msgs.length - 1];
  save(); renderMsgs();
  if (u && u.r === 'u' && u.t.indexOf('🎤') !== 0) {
    const p = u.t.replace(/^(🖼|📎|🔗) .*\n/, '').replace(/^🔗 /, '');
    const att = ATTS[u.id] || null;
    if (/^🖼 /.test(u.t) && !att) $('#status').textContent = tl('Əlavə şəkil yaddaşda yoxdur, mətnlə cavablanır.');
    answer(chat, p, null, u.x ? 'image' : (guess(p) === 'code' ? 'code' : 'text'), att);
  }
}
function editMsg(chat, idx) {
  const m = chat.msgs[idx];
  $('#q').value = m.t.replace(/^(🖼|📎) .*\n/, '').replace(/^🔗 /, '');
  $('#task').value = m.x ? 'image' : 'auto';
  chat.msgs.length = idx; // bu mesaj və ondan sonrakılar silinir, mətn yenidən göndərilmək üçün qutuya qoyulur
  chat.sum = ''; chat.sumN = 0;
  save(); renderMsgs();
  $('#q').focus();
}
function srcBlock(src) {
  const b = document.createElement('div');
  b.className = 'srcs';
  const h = document.createElement('div');
  h.className = 's';
  h.textContent = '🌐 ' + tl('Mənbələr');
  b.appendChild(h);
  src.forEach((x, i) => {
    if (!/^https?:\/\//.test(x.u)) return;
    const a = document.createElement('a');
    a.className = 'src'; a.href = x.u; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.textContent = (i + 1) + '. ' + x.t;
    b.appendChild(a);
  });
  return b;
}
function renderAlts(d, chat, m) {
  const h = document.createElement('div');
  h.className = 's';
  h.textContent = tl('İki cavab: birini seçin');
  d.appendChild(h);
  m.alts.forEach(a => {
    const c = document.createElement('div');
    c.className = 'alt';
    const w = document.createElement('div'); w.className = 'pill'; w.textContent = a.who; w.title = a.model || '';
    const t = document.createElement('div'); t.className = 'mt md'; renderMd(t, a.t);
    c.append(w, t);
    if (a.src && a.src.length) c.appendChild(srcBlock(a.src));
    actBtn(c, '✓ ' + tl('Bunu seç'), () => { m.t = a.t; m.who = a.who; m.model = a.model; if (a.src) m.src = a.src; else delete m.src; delete m.alts; save(); renderMsgs(); });
    d.appendChild(c);
  });
}
function renderMsgs() {
  const box = $('#msgs');
  box.textContent = '';
  const chat = cur();
  if (!chat || !chat.msgs.length) {
    const e = document.createElement('section');
    e.className = 'home-launchpad';
    e.innerHTML = `
      <div class="home-orbit"><img src="glairen-icon-192.png" alt="Glairen" width="58" height="58"></div>
      <div class="home-kicker">GLAIREN WORKSPACE <span>·</span> V9</div>
      <h1>Nə yaratmaq <em>istəyirsən?</em></h1>
      <p class="home-sub">Araşdır, yarat, kodlaşdır və ideyalarını həyata keçir.</p>
      <div class="home-model"><span class="home-live"></span> AI workspace <span class="home-sep">·</span> Model seçimi aşağıda</div>
      <div class="home-actions">
        <button class="home-action" data-home-task="text"><span class="home-icon research">⌕</span><b>Araşdır</b><small>Mövzunu dərindən öyrən</small><i>↗</i></button>
        <button class="home-action" data-home-task="image"><span class="home-icon create">✧</span><b>Yarat</b><small>Vizual ideyalar qur</small><i>↗</i></button>
        <button class="home-action" data-home-task="code"><span class="home-icon code">&lt;/&gt;</span><b>Kodlaşdır</b><small>Yaz, düzəlt və izah et</small><i>↗</i></button>
        <button class="home-action" data-home-task="text"><span class="home-icon analyze">▥</span><b>Analiz et</b><small>Fayl və məlumatları anla</small><i>↗</i></button>
      </div>
      <div class="home-bottom"><span>✦</span> Bir ideya ilə başla. Qalanını Glairen-ə həvalə et.</div>`;
    box.appendChild(e);
    e.querySelectorAll('[data-home-task]').forEach(btn => btn.addEventListener('click', () => {
      const task = btn.getAttribute('data-home-task');
      const sel = $('#task');
      if (sel) sel.value = task;
      const q = $('#q');
      if (q) {
        const prompts = { text: 'Bu mövzunu araşdır və əsas nəticələri mənbələrlə izah et: ', image: 'Bu ideya əsasında şəkil yarat: ', code: 'Bu tapşırığı kodla həll et və addım-addım izah et: ' };
        q.value = prompts[task] || '';
        q.focus();
        q.setSelectionRange(q.value.length, q.value.length);
      }
    }));
    appsLbl();
    return;
  }
  chat.msgs.forEach((m, idx) => {
    try {
      const d = document.createElement('div');
      d.className = 'msg ' + (m.r === 'u' ? 'u' : 'a');
      const acts = document.createElement('div');
      acts.className = 'acts';
      const isLast = idx === chat.msgs.length - 1;
      if (m.r === 'a') {
        if (m.who && !m.alts) {
          const w = document.createElement('div');
          w.className = 'pill';
          w.title = m.model || '';
          w.textContent = m.who;
          d.appendChild(w);
        }
        if (m.img) {
          const im = document.createElement('img');
          imgUrl(m).then(u => { if (u) im.src = u; else im.replaceWith(Object.assign(document.createElement('div'), { className: 's', textContent: tl('Şəkil saxlanılmayıb') })); });
          d.appendChild(im);
          actBtn(acts, '⬇', () => imgDownload(m), tl('Yüklə'));
          if (navigator.share) actBtn(acts, '⤴', () => imgShare(m), tl('Paylaş'));
          actBtn(acts, '🎨 ' + tl('Dəyiş'), () => editGeneratedImg(m), tl('Şəkli dəyiş'));
        } else if (m.alts) {
          renderAlts(d, chat, m);
        } else {
          const t = document.createElement('div');
          t.className = 'mt md';
          renderMd(t, m.t);
          d.appendChild(t);
          if (m.src && m.src.length) d.appendChild(srcBlock(m.src));
          actBtn(acts, tl('Kopyala'), async function () {
            try { await navigator.clipboard.writeText(m.t); this.textContent = tl('Kopyalandı'); } catch (e) { this.textContent = tl('Alınmadı'); }
          });
          if (window.speechSynthesis) actBtn(acts, '🔊', () => speak(m.t));
        }
        if (isLast && !busy) actBtn(acts, '↻ ' + tl('Yenidən yarat'), () => regen(chat));
      } else {
        d.appendChild(document.createTextNode(m.t));
        if (m.t.indexOf('🎤') !== 0) actBtn(acts, '✎', () => editMsg(chat, idx), tl('Redaktə et'));
      }
      actBtn(acts, '🗑', () => { chat.msgs.splice(idx, 1); save(); renderMsgs(); }, tl('Mesajı sil'));
      d.appendChild(acts);
      box.appendChild(d);
    } catch (e) { showErr(e.message); }
  });
  box.scrollTop = box.scrollHeight;
  appsLbl();
}

/* ---------- Export ---------- */
function blobDataUrl(blob) { return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob); }); }
function dataUrlBlob(url) { return fetch(url).then(r => r.blob()); }
function chatMd(chat) {
  return '# ' + chat.title + '\n\n' + chat.msgs.filter(m => !m.img).map(m => (m.r === 'u' ? '**' + tl('Siz') + ':**\n' : '**' + (m.who || 'AI') + ':**\n') + m.t + (m.src && m.src.length ? '\n\n' + tl('Mənbələr') + ':\n' + m.src.map(x => '- [' + x.t + '](' + x.u + ')').join('\n') : '')).join('\n\n---\n\n') + '\n';
}
function exportMd() {
  const chat = cur();
  if (!chat) return;
  const bl = new Blob([chatMd(chat)], { type: 'text/markdown' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(bl);
  a.download = 'glairen-' + chat.title.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 30) + '.md';
  document.body.appendChild(a); a.click(); a.remove();
}
function exportPdf() {
  const chat = cur();
  if (!chat) return;
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;left:-9999px;width:800px;height:600px';
  document.body.appendChild(fr);
  const doc = fr.contentDocument;
  doc.title = chat.title;
  const st = doc.createElement('style');
  st.textContent = 'body{font:14px/1.5 system-ui,sans-serif;margin:24px;color:#111}h1{font-size:20px}.m{margin:12px 0;padding:8px 12px;border-radius:8px;border:1px solid #ccc;white-space:pre-wrap;word-break:break-word}.u{background:#eef6ff}b{display:block;margin-bottom:4px;font-size:12px;color:#555}';
  doc.head.appendChild(st);
  const h = doc.createElement('h1'); h.textContent = chat.title; doc.body.appendChild(h);
  chat.msgs.filter(m => !m.img).forEach(m => {
    const d = doc.createElement('div'); d.className = 'm ' + m.r;
    const b = doc.createElement('b'); b.textContent = m.r === 'u' ? tl('Siz') : (m.who || 'AI');
    d.append(b, doc.createTextNode(m.t + (m.src && m.src.length ? '\n\n' + tl('Mənbələr') + ':\n' + m.src.map(x => '• ' + x.t + ' — ' + x.u).join('\n') : ''))); doc.body.appendChild(d);
  });
  setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 2000); }, 100);
}

function showFallback(prompt, notes, retry) {
  const old = $('#fb');
  if (old) old.remove();
  const fb = document.createElement('div');
  fb.id = 'fb';
  fb.className = 'card';
  if (notes && notes.length) {
    const d = document.createElement('div');
    d.className = 's bad';
    d.style.whiteSpace = 'pre-wrap';
    d.textContent = notes.join('\n');
    fb.appendChild(d);
  }
  if (retry) {
    const br = document.createElement('button');
    br.className = 'b';
    br.textContent = tl('Yenidən cəhd et');
    br.onclick = () => { fb.remove(); retry(); };
    fb.appendChild(br);
  }
  const h = document.createElement('h3');
  h.textContent = tl('Söhbət tətbiqlərində aç');
  fb.appendChild(h);
  const s = document.createElement('div');
  s.className = 's';
  s.textContent = tl('Sorğu panoya kopyalanır və tətbiq açılır. Göndər düyməsini özünüz basırsınız.');
  fb.appendChild(s);

  const task = ['text', 'code', 'image'].includes(lastTask) ? lastTask : 'text';
  APPS.filter(a => !appFull(a.id) && a.sc[task] > 0)
    .sort((a, b) => b.sc[task] - a.sc[task])
    .forEach(a => {
      const row = document.createElement('div');
      row.className = 'row';
      const n = document.createElement('span');
      n.textContent = a.name;
      const box = document.createElement('span');
      const b1 = document.createElement('button');
      b1.className = 'b';
      b1.textContent = tl('Aç');
      b1.onclick = async () => {
        try { await navigator.clipboard.writeText(prompt); } catch (e) {}
        window.open(a.url(encodeURIComponent(prompt)), '_blank');
      };
      const b2 = document.createElement('button');
      b2.className = 'b g';
      b2.textContent = tl('Doldu');
      b2.onclick = () => { S.apps[a.id] = { date: today(), full: true }; save(); showFallback(prompt, notes, retry); };
      box.append(b1, b2);
      row.append(n, box);
      fb.appendChild(row);
    });
  const m = $('#msgs');
  m.appendChild(fb);
  m.scrollTop = m.scrollHeight;
  appsLbl();
}

/* ---------- Parametrlər ekranı ---------- */
function renderSettings() {
  const box = $('#prov');
  box.textContent = '';
  for (const id of Object.keys(P)) {
    const p = P[id];
    const c = document.createElement('div');
    c.className = 'card';
    c.id = 'provider-' + id;
    const h = document.createElement('h3');
    h.textContent = p.name;
    const hp = document.createElement('div');
    hp.className = 's';
    hp.textContent = p.help;
    const k = document.createElement('input');
    k.type = 'password';
    k.placeholder = tl('API açarı');
    k.value = S.keys[id] || '';
    const m = document.createElement('input');
    m.placeholder = tl('Model (boşdursa defolt: ') + (p.def || tl('avtomatik')) + ')';
    m.value = S.models[id] || '';
    const st = document.createElement('div');
    st.className = 's';
    const upd = () => {
      const x = usage(id);
      const gatewayReady = (id === 'cloudflare' && !!S.cloudflareUrl) || (id === 'fcc' && !!S.fccUrl) || (id === 'apinex' && /\/apinex\/v1\/?$/.test(S.apinexUrl || ''));
      st.textContent = (S.keys[id] ? tl('Açar yadda saxlanıb · ') : gatewayReady ? 'Gateway ünvanı təyin edilib · ' : tl('Açar yoxdur · ')) + tl('bugün ') + x.count + tl(' istek') + (x.exhausted ? tl(' · KVOTA DOLUDUR') : '');
      st.className = 's ' + (x.exhausted ? 'bad' : '');
    };
    const bs = document.createElement('button');
    bs.className = 'b';
    bs.textContent = tl('Yadda saxla');
    bs.onclick = () => {
      if (uInp) {
        const uv = uInp.value.trim();
        if (id === 'apinex') { if (uv) S.apinexUrl = uv; else delete S.apinexUrl; }
        else if (id === 'fcc') { if (uv) S.fccUrl = uv; else delete S.fccUrl; }
        else if (id === 'cloudflare') { if (uv) S.cloudflareUrl = uv; else delete S.cloudflareUrl; }
        else if (id === 'custom') { if (uv) S.customUrl = uv; else delete S.customUrl; }
      }
      S.keys[id] = k.value.trim();
      S.models[id] = m.value.trim();
      if (!S.keys[id]) delete S.keys[id];
      if (!S.models[id]) delete S.models[id];
      if (S.pin && CK) resealKeys().catch(() => {}); else save();
      upd();
      st.textContent += tl(' · saxlanıldı');
    };
    let uInp = null;
    if (id === 'apinex' || id === 'fcc' || id === 'custom' || id === 'cloudflare') {
      uInp = document.createElement('input');
      uInp.placeholder = id === 'apinex' ? 'Birbaşa: https://api.apinex.bond/v1 · Secrets proxy: https://YOUR-WORKER.workers.dev/apinex/v1' : 'Base URL (məs. ' + (p.baseUrlFn ? p.baseUrlFn() : 'https://.../v1') + ')';
      uInp.value = (id === 'apinex' ? S.apinexUrl : id === 'fcc' ? S.fccUrl : id === 'cloudflare' ? S.cloudflareUrl : S.customUrl) || '';
      if (id === 'cloudflare') uInp.placeholder = 'Cloudflare Worker HTTPS Base URL (məs. https://glairen-api.username.workers.dev/v1)';
      if (id === 'fcc') uInp.placeholder = 'FCC server HTTPS Base URL (məs. https://fcc.example.workers.dev/v1)';
      c.append(h, hp, uInp, k, m, bs);
    } else {
      c.append(h, hp, k, m, bs);
    }
    if (p.models) {
      const bm = document.createElement('button');
      bm.className = 'b g';
      bm.textContent = tl('Modelləri gətir');
      bm.onclick = async () => {
        if (!k.value.trim() && !p.localOptionalKey) { st.textContent = tl('Əvvəlcə açarı daxil edin.'); return; }
        try {
          const l = await p.models(k.value.trim());
          const dl = document.createElement('div');
          dl.className = 's';
          dl.textContent = tl('Tapıldı: ') + l.slice(0, 12).join(', ');
          c.appendChild(dl);
          if (!m.value && l[0]) m.value = l[0];
        } catch (e) { st.textContent = tl('Xəta: ') + e.message; }
      };
      c.appendChild(bm);
    }
    c.appendChild(st);
    upd();
    box.appendChild(c);
  }

  const as = $('#appset');
  as.textContent = '';
  APPS.forEach(a => {
    const row = document.createElement('div');
    row.className = 'row';
    const n = document.createElement('span');
    n.textContent = a.name + (appFull(a.id) ? tl(' · dolu') : '');
    const b = document.createElement('button');
    b.className = 'b g';
    b.textContent = appFull(a.id) ? tl('Aktiv et') : tl('Doldu');
    b.onclick = () => {
      S.apps[a.id] = appFull(a.id) ? { date: today(), full: false } : { date: today(), full: true };
      save();
      renderSettings();
    };
    row.append(n, b);
    as.appendChild(row);
  });
}

/* ---------- Persona, yaddaş, statistika ---------- */
let deferredPrompt = null;
function renderStats() {
  const box = $('#stats');
  box.textContent = '';
  const ids = Object.keys(P), max = Math.max(1, ...ids.map(id => usage(id).count));
  ids.forEach(id => {
    const x = st(id), n = x.ok + x.fail, u = usage(id);
    const row = document.createElement('div');
    row.className = 'row';
    const a = document.createElement('span'), b = document.createElement('span');
    a.textContent = P[id].name;
    b.className = 's';
    b.textContent = tl('bugün ') + u.count + tl(' istek') + (n ? ' · ' + Math.round(100 * x.ok / n) + '%' : '') + (x.ok ? ' · ' + Math.round(x.ms / x.ok) + ' ms' : '');
    row.append(a, b);
    const m = document.createElement('div'), i = document.createElement('i');
    m.className = 'meter'; i.style.width = Math.round(100 * u.count / max) + '%';
    m.appendChild(i);
    box.append(row, m);
  });
}
function renderExtra() {
  $('#persona').value = S.persona || 'default';
  $('#sysin').value = S.sys || '';
  $('#memin').value = S.mem || '';
  $('#smart').checked = !!S.smart;
  $('#readurl').checked = S.readurl !== false;
  $('#automem').checked = S.automem !== false;
  renderStats();
  renderFacts();
  renderTpls();
  if ($('#deepdoc')) $('#deepdoc').checked = !!S.deepDoc;
  if ($('#autolock')) $('#autolock').checked = !!S.autoLock;
  if ($('#fsize')) $('#fsize').value = S.fontSize || 'm';
  stInfo();
  $('#install').classList.toggle('hide', !deferredPrompt);
}
$('#persona').onchange = () => { S.persona = $('#persona').value; save(); };
$('#sysin').oninput = () => { S.sys = $('#sysin').value.trim().slice(0, 1000); save(); };
$('#memin').oninput = () => { S.mem = $('#memin').value.trim().slice(0, 1500); save(); };
$('#smart').onchange = () => { S.smart = $('#smart').checked; save(); };
$('#readurl').onchange = () => { S.readurl = $('#readurl').checked; save(); };
if ($('#researchmode')) $('#researchmode').onchange = () => { S.researchMode = $('#researchmode').checked; if (S.researchMode) $('#web').checked = true; save(); chipUpd(); };
if ($('#planmode')) $('#planmode').onchange = () => { S.planMode = $('#planmode').checked; save(); };
if ($('#cmpmode')) $('#cmpmode').onchange = () => { S.cmp = $('#cmpmode').checked; save(); chipUpd(); };

/* ---------- Ekranlar ve yan menü ---------- */
let curView = 'chat', curPage = null;
function setTitle() {
  $('#ttl').textContent = curView === 'settings' ? tl('Parametrlər') : curView === 'v7' ? 'Glairen Studio' : curView === 'v4' ? 'Glairen v' + GLAIREN_VERSION : curView === 'v5' ? 'İdarəetmə mərkəzi' : (cur() ? cur().title : CONFIG.APP_NAME);
  if (curPage && PAGES[curPage] && (curView === PAGES[curPage].v)) $('#ttl').textContent = PAGES[curPage].title;
  renderModelBadge();
}
function view(v) {
  curView = v === 'center' ? 'v5' : v;
  $('#v1').classList.toggle('hide', v !== 'chat');
  $('#v2').classList.toggle('hide', v !== 'settings');
  $('#v3').classList.toggle('hide', v !== 'v7');
  $('#v4').classList.toggle('hide', v !== 'v4');
  $('#v5').classList.toggle('hide', v !== 'center');
  if (v === 'center') { curPage = 'center'; clearFocus(); renderControlCenter(); }
  setTitle();
  if (v === 'settings') { renderSettings(); renderExtra(); }
  if (v === 'v7') renderV7();
  if (v === 'v4') renderUltimate();
}
function newChat() {
  S.cur = null;
  save();
  view('chat');
  renderMsgs();
  setDrawer(false);
}
function openChat(id) {
  S.cur = id;
  save();
  view('chat');
  renderMsgs();
  setDrawer(false);
}
function renderDrawer() {
  const box = $('#dlist');
  box.textContent = '';
  const qv = ($('#dsearch').value || '').toLowerCase();
  const list = S.chats.filter(c => (c.ws || 'ws_default') === (S.activeWs || 'ws_default')).slice().sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.updated - a.updated).filter(c => !qv || c.title.toLowerCase().includes(qv) || c.msgs.some(m => (m.t || '').toLowerCase().includes(qv)));
  if (!list.length) {
    const e = document.createElement('div');
    e.className = 's pad';
    e.textContent = tl('Hələ söhbət yoxdur.');
    box.appendChild(e);
  }
  list.forEach(c => {
    const row = document.createElement('div');
    row.className = 'item' + (c.id === S.cur && curView === 'chat' ? ' on' : '');
    const t = document.createElement('span');
    t.className = 'tt';
    t.textContent = c.title;
    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '✕';
    x.setAttribute('aria-label', tl('Söhbəti sil'));
    x.onclick = e => {
      e.stopPropagation();
      if (!confirm(tl('Bu söhbət silinsin?'))) return;
      S.chats = S.chats.filter(z => z.id !== c.id);
      if (S.cur === c.id) S.cur = null;
      save();
      renderDrawer();
      if (curView === 'chat') { renderMsgs(); }
      setTitle();
    };
    const ed = document.createElement('button');
    ed.className = 'x';
    ed.textContent = '✎';
    ed.setAttribute('aria-label', tl('Söhbəti adlandır'));
    ed.onclick = e => {
      e.stopPropagation();
      const inp = document.createElement('input');
      inp.value = c.title;
      inp.maxLength = 60;
      let done = false;
      const fin = okSave => {
        if (done) return;
        done = true;
        const v = inp.value.replace(/\s+/g, ' ').trim();
        if (okSave && v) { c.title = v; save(); }
        renderDrawer();
        setTitle();
      };
      inp.onclick = ev => ev.stopPropagation();
      inp.onkeydown = ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); fin(true); }
        else if (ev.key === 'Escape') fin(false);
      };
      inp.onblur = () => fin(true);
      ed.style.display = 'none';
      x.style.display = 'none';
      pn.style.display = 'none';
      t.replaceWith(inp);
      inp.focus();
      inp.select();
    };
    const pn = document.createElement('button');
    pn.className = 'x' + (c.pin ? ' pinned' : '');
    pn.textContent = '📌';
    pn.setAttribute('aria-label', tl('Sancaqla'));
    pn.onclick = e => { e.stopPropagation(); c.pin = !c.pin; save(); renderDrawer(); };
    row.onclick = () => openChat(c.id);
    row.append(t, pn, ed, x);
    box.appendChild(row);
  });
  $('#dset').classList.toggle('on', curView === 'settings');
  if ($('#dv7')) $('#dv7').classList.toggle('on', curView === 'v7');
  const up = document.querySelector('[data-nav=upgrade]'); if (up) up.classList.toggle('on', curView === 'v4');
}

let drawerOpen = false;
function setDrawer(o, fromPop) {
  if (o === drawerOpen) return;
  drawerOpen = o;
  document.body.classList.toggle('dopen', o);
  if (o) renderDrawer();
  if (o && !fromPop) history.pushState({ drawer: 1 }, '');
  if (!o && !fromPop && history.state && history.state.drawer) history.back(); // geri tuşu menüyü kapatsın
}
window.addEventListener('popstate', () => { if (drawerOpen) setDrawer(false, true); });

// Parmakla sürükleyerek aç/kapat (sağa kaydır = menü aç, sola kaydır = kapat)
(function swipe() {
  const dr = $('#drawer'), ov = $('#ov');
  let x0 = 0, y0 = 0, mode = null, W = 300, pos = 0;
  document.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) { mode = 'no'; return; }
    const t = e.touches[0];
    x0 = t.clientX; y0 = t.clientY; mode = null; W = dr.offsetWidth || 300;
    if (!drawerOpen && e.target.closest && e.target.closest('textarea,input,select')) mode = 'no';
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (mode === 'no' || !e.touches.length) return;
    const t = e.touches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    if (mode === null) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.5 && ((!drawerOpen && dx > 0) || (drawerOpen && dx < 0))) mode = 'drag';
      else { mode = 'no'; return; }
      dr.style.transition = 'none';
      ov.style.transition = 'none';
    }
    pos = drawerOpen ? Math.min(0, dx) : Math.max(-W, Math.min(0, -W + dx));
    dr.style.transform = 'translateX(' + pos + 'px)';
    ov.style.opacity = String(Math.max(0, Math.min(1, (W + pos) / W)));
    ov.style.pointerEvents = 'auto';
  }, { passive: true });
  const end = () => {
    if (mode !== 'drag') { mode = null; return; }
    mode = null;
    dr.style.transition = ''; ov.style.transition = '';
    dr.style.transform = ''; ov.style.opacity = ''; ov.style.pointerEvents = '';
    setDrawer(pos > -W / 2);
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
})();

/* ---------- Olaylar ---------- */
(function langMenu() {
  const box = $('#lmenu');
  Object.keys(LANGS).forEach(c => {
    const b = document.createElement('button');
    b.className = 'item nb';
    b.textContent = LANGS[c];
    b.onclick = () => { L = c; S.lang = c; save(); box.classList.add('hide'); applyLang(); };
    box.appendChild(b);
  });
  $('#lang').onclick = e => { e.stopPropagation(); box.classList.toggle('hide'); };
  document.addEventListener('click', () => box.classList.add('hide'));
  $('#theme').onclick = () => { S.theme = S.theme === 'light' ? 'dark' : 'light'; save(); applyTheme(); };
})();
$('#stop').onclick = () => { STOP = true; ABORTS.forEach(c => c.abort()); };
$('#dsearch').oninput = renderDrawer;
$('#bk').onclick = async () => {
  const images = {};
  for (const c of S.chats) for (const m of (c.msgs || [])) if (m.img) {
    try { const blob = await imgGet(m.id); if (blob) images[m.id] = await blobDataUrl(blob); } catch (e) {}
  }
  const payload = { app: 'glairen', ver: VER, exportedAt: new Date().toISOString(), chats: S.chats, images, facts: S.facts, tpls: S.tpls, skills: S.skills || [], mem: S.mem || '', models: S.models || {}, workspaces: S.workspaces || [], activeWs: S.activeWs || 'ws_default', promptLib: S.promptLib || [], workflows: S.workflows || [], plugins: S.plugins || [], kgNodes: S.kgNodes || [], kgEdges: S.kgEdges || [], vaultDocs: S.vaultDocs || [], dailyTasks: S.dailyTasks || [], projects: S.projects || [], writingDrafts: S.writingDrafts || [], researchItems: S.researchItems || [], financeEntries: S.financeEntries || [], intelligencePrefs: S.intelligencePrefs || {localOnly:true,confirmExternal:true}, prefs: { persona: S.persona || 'default', smart: !!S.smart, readurl: S.readurl !== false, automem: S.automem !== false, deepDoc: !!S.deepDoc, autoLock: !!S.autoLock, fontSize: S.fontSize || 'm', researchMode: !!S.researchMode, planMode: !!S.planMode, cmp: !!S.cmp } };
  const bl = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(bl); a.download = 'glairen-premium-yedek-' + today() + '.json';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};
$('#rs').onclick = () => $('#rsf').click();
$('#rsf').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!j || !Array.isArray(j.chats) || j.chats.length > 1000) throw new Error('x');
    const have = new Set(S.chats.map(c => c.id));
    let n = 0;
    j.chats.forEach(c => { if (c && c.id && Array.isArray(c.msgs) && !have.has(c.id)) { S.chats.push(c); n++; } });
    const nz = x => String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const hf = new Set(S.facts.map(f => nz(f.t)));
    (Array.isArray(j.facts) ? j.facts : []).forEach(f => { if (f && typeof f.t === 'string' && !hf.has(nz(f.t))) { S.facts.push({ id: uid(), t: f.t.slice(0, 120), ts: f.ts || Date.now() }); hf.add(nz(f.t)); } });
    S.facts = S.facts.slice(-50);
    const ht = new Set(S.tpls.map(x => x.k));
    (Array.isArray(j.tpls) ? j.tpls : []).forEach(x => { if (x && x.k && x.t && !ht.has(x.k)) { S.tpls.push({ k: String(x.k).slice(0, 24), t: String(x.t).slice(0, 2000) }); ht.add(x.k); } });
    if (!S.mem && typeof j.mem === 'string') S.mem = j.mem.slice(0, 1500);
    if (Array.isArray(j.skills)) { const haveSkills = new Set((S.skills || []).map(x => x.id)); j.skills.filter(x => x && x.id && x.name && x.instructions && !haveSkills.has(x.id)).forEach(x => S.skills.push({ id: String(x.id).slice(0, 80), name: String(x.name).slice(0, 48), instructions: String(x.instructions).slice(0, 3000), created: x.created || Date.now() })); }
    if (j.models && typeof j.models === 'object') S.models = Object.assign({}, j.models, S.models);
    if (j.images && typeof j.images === 'object') {
      for (const [id, data] of Object.entries(j.images)) {
        if (typeof id !== 'string' || typeof data !== 'string' || !/^data:image\/(png|jpeg|webp|gif);base64,/i.test(data) || data.length > 18_000_000) continue;
        try { const blob = await dataUrlBlob(data); await imgPut(id, blob); } catch (e) {}
      }
    }
    if (j.prefs && typeof j.prefs === 'object') {
      if (j.prefs.persona) S.persona = j.prefs.persona;
      if (typeof j.prefs.smart === 'boolean') S.smart = j.prefs.smart;
      if (typeof j.prefs.readurl === 'boolean') S.readurl = j.prefs.readurl;
      if (typeof j.prefs.automem === 'boolean') S.automem = j.prefs.automem;
      if (typeof j.prefs.deepDoc === 'boolean') S.deepDoc = j.prefs.deepDoc;
      if (typeof j.prefs.autoLock === 'boolean') S.autoLock = j.prefs.autoLock;
      if (j.prefs.fontSize) S.fontSize = j.prefs.fontSize;
      if (typeof j.prefs.researchMode === 'boolean') S.researchMode = j.prefs.researchMode;
      if (typeof j.prefs.planMode === 'boolean') S.planMode = j.prefs.planMode;
      if (typeof j.prefs.cmp === 'boolean') S.cmp = j.prefs.cmp;
    }
    if (Array.isArray(j.vaultDocs)) S.vaultDocs = j.vaultDocs.filter(d => d && typeof d.title === 'string' && typeof d.text === 'string').slice(0,30).map(d => ({ id: String(d.id || uid()), title: d.title.slice(0,80), type: String(d.type || 'TEXT').slice(0,8), text: d.text.slice(0,100000), added: d.added || Date.now() }));
    if (Array.isArray(j.dailyTasks)) S.dailyTasks = j.dailyTasks.filter(t => t && typeof t.title === 'string').slice(0,300).map(t => ({ id: String(t.id || uid()), title: t.title.slice(0,120), note: String(t.note || '').slice(0,1000), priority: ['high','normal','low'].includes(t.priority) ? t.priority : 'normal', date: String(t.date || '').slice(0,10), done: !!t.done, created: t.created || Date.now() }));
    if (Array.isArray(j.workspaces)) S.workspaces = j.workspaces;
    if (j.activeWs) S.activeWs = j.activeWs;
    if (Array.isArray(j.promptLib)) S.promptLib = j.promptLib;
    if (Array.isArray(j.workflows)) S.workflows = j.workflows;
    if (Array.isArray(j.plugins)) S.plugins = j.plugins;
    if (Array.isArray(j.projects)) S.projects = j.projects.filter(x => x && typeof x.name === 'string').slice(0,200);
    if (Array.isArray(j.writingDrafts)) S.writingDrafts = j.writingDrafts.filter(x => x && typeof x.title === 'string' && typeof x.text === 'string').slice(0,200);
    if (Array.isArray(j.researchItems)) S.researchItems = j.researchItems.filter(x => x && typeof x.title === 'string').slice(0,300);
    if (Array.isArray(j.financeEntries)) S.financeEntries = j.financeEntries.filter(x => x && Number.isFinite(Number(x.amount)) && Number(x.amount)>0).slice(0,2000);
    if (j.intelligencePrefs && typeof j.intelligencePrefs === 'object') S.intelligencePrefs = { localOnly: j.intelligencePrefs.localOnly !== false, confirmExternal: j.intelligencePrefs.confirmExternal !== false };
    if (Array.isArray(j.kgNodes)) S.kgNodes = j.kgNodes;
    if (Array.isArray(j.kgEdges)) S.kgEdges = j.kgEdges;
    save(); renderDrawer(); renderExtra();
    alert(tl('Geri yükləndi: ') + n);
  } catch (x) { alert(tl('Fayl düzgün deyil.')); }
  e.target.value = '';
};
/* ---------- PIN: açarların AES-GCM ilə şifrələnməsi ---------- */
const b64 = u8 => btoa(String.fromCharCode.apply(null, u8)), unb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
let CK = null; // PIN-dən törəyən açar, yalnız yaddaşda
async function deriveKey(pin, salt) {
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function resealKeys() {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, CK, new TextEncoder().encode(JSON.stringify(S.keys)));
  S.kenc = { salt: S.kenc.salt, iv: b64(iv), data: b64(new Uint8Array(ct)) };
  save();
}
async function sealKeys(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  CK = await deriveKey(pin, salt);
  S.kenc = { salt: b64(salt) };
  await resealKeys();
}
$('#pinset').onclick = async () => {
  const v = $('#pinin').value.trim();
  if (v) { if (v.length < 4) { alert('PIN ən azı 4 simvol olmalıdır.'); return; } S.pin = 'enc'; await sealKeys(v); }
  else { delete S.pin; delete S.kenc; CK = null; save(); }
  $('#pinin').value = ''; lockCheck(); $('#lock').classList.add('hide');
  if (curView === 'settings') renderExtra();
  alert(v ? 'PIN ✓' : 'PIN ✗');
};
$('#lockgo').onclick = async () => {
  const v = $('#pin').value;
  try {
    if (S.kenc) {
      const k = await deriveKey(v, unb64(S.kenc.salt));
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(S.kenc.iv) }, k, unb64(S.kenc.data));
      S.keys = JSON.parse(new TextDecoder().decode(pt));
      CK = k;
    } else {
      if ((await sha(v)) !== S.pin) throw new Error('pin'); // köhnə (v6.1) PIN → açarları şifrələməyə keç
      S.pin = 'enc';
      await sealKeys(v);
    }
    $('#pin').value = ''; $('#pin').style.borderColor = ''; $('#lock').classList.add('hide');
    if (curView === 'settings') { renderSettings(); renderExtra(); }
  } catch (e) { $('#pin').style.borderColor = 'var(--bad)'; }
};
/* ---------- Səs: yazı (Whisper), səsli söhbət ---------- */
let voiceOn = false, REC = null, VSPEAK = Promise.resolve(), SRREC = null;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder && S.keys.groq);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function recStart(auto) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mr = new MediaRecorder(stream), chunks = [];
  mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  let timer = null, ac = null;
  const done = new Promise(res => {
    mr.onstop = () => {
      clearInterval(timer);
      if (ac) { try { ac.close(); } catch (e) {} }
      stream.getTracks().forEach(t => t.stop());
      res(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }));
    };
  });
  let sec = 0;
  const secT = setInterval(() => {
    sec++;
    const stEl = $('#status');
    if (stEl && !stEl.classList.contains('bad')) stEl.textContent = tl('Dinlənilir…') + ' (' + sec + 's)';
  }, 1000);
  const stop = () => { clearInterval(secT); if (mr.state !== 'inactive') mr.stop(); };
  mr.onstop = ((origStop) => () => { clearInterval(secT); origStop(); })(mr.onstop);
  mr.start();
  if (auto) { // sükutu tanıyıb özü dayanır
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      const an = ac.createAnalyser();
      an.fftSize = 1024;
      const buf = new Uint8Array(an.fftSize); // fftSize təyin olunandan SONRA ayrılmalıdır
      ac.createMediaStreamSource(stream).connect(an);
      const t0 = Date.now();
      let heard = false, lastVoice = Date.now();
      timer = setInterval(() => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / buf.length), now = Date.now();
        if (rms > 0.02) { heard = true; lastVoice = now; }
        if ((heard && now - lastVoice > 1600) || (!heard && now - t0 > 8000) || now - t0 > 40000) stop();
      }, 100);
    } catch (e) { timer = setTimeout(stop, 8000); }
  }
  return { stop, done };
}
async function listen(auto) {
  const b = $('#mic');
  if (canRecord()) {
    b.classList.add('rec');
    $('#status').textContent = tl('Dinlənilir…');
    try {
      REC = await recStart(auto);
      const blob = await REC.done;
      REC = null;
      b.classList.remove('rec');
      if (blob.size < 1500) { $('#status').textContent = ''; return ''; }
      $('#status').textContent = tl('Tanınır…');
      const f = new File([blob], 'voice.' + (/mp4/.test(blob.type) ? 'm4a' : 'webm'), { type: blob.type });
      f.lang = L;
      const r = await P.groq.run('transcribe', '', f, S.keys.groq);
      usage('groq').count++; save();
      $('#status').textContent = '';
      return (r.data || '').trim();
    } catch (e) {
      REC = null; b.classList.remove('rec'); $('#status').textContent = '';
      showErr(e && e.name === 'NotAllowedError' ? tl('Mikrofona icazə verilmədi.') : (e && e.message));
      if (e && e.name === 'NotAllowedError') setVoice(false);
      return '';
    }
  }
  if (SR) {
    return new Promise(res => {
      const rec = SRREC = new SR();
      let out = '';
      rec.lang = SPL[L]; rec.interimResults = false;
      b.classList.add('rec');
      rec.onresult = e => { out = e.results[0][0].transcript; };
      rec.onend = () => { SRREC = null; b.classList.remove('rec'); res(out.trim()); };
      rec.onerror = () => {};
      rec.start();
    });
  }
  return '';
}
function voiceReply(chat) {
  const m = chat.msgs[chat.msgs.length - 1], s = window.speechSynthesis;
  if (!m || m.r !== 'a' || !m.t || !s) return Promise.resolve();
  return new Promise(res => {
    s.cancel();
    const u = new SpeechSynthesisUtterance(m.t.replace(/```[\s\S]*?```/g, ' ').replace(/[`*#|_>]/g, ''));
    u.lang = SPL[L];
    u.onend = u.onerror = () => res();
    s.speak(u);
    setTimeout(res, 180000);
  });
}
function setVoice(v) {
  voiceOn = v;
  chipUpd();
  if (v) voiceLoop();
  else { if (REC) REC.stop(); if (SRREC) SRREC.stop(); if (window.speechSynthesis) window.speechSynthesis.cancel(); }
}
async function voiceLoop() {
  let idle = 0;
  while (voiceOn) {
    if (busy) { await sleep(300); continue; }
    const t = await listen(true);
    if (!voiceOn) break;
    if (!t) { if (++idle >= 3) { setVoice(false); break; } continue; }
    idle = 0;
    $('#q').value = t;
    VSPEAK = Promise.resolve();
    await send();
    await VSPEAK;
  }
}
(function mic() {
  const b = $('#mic');
  if (!SR && !(navigator.mediaDevices && window.MediaRecorder)) { b.classList.add('hide'); return; }
  b.onclick = async () => {
    if (voiceOn) { setVoice(false); return; }
    if (REC) { REC.stop(); return; }
    if (SRREC) { SRREC.stop(); return; }
    const t = await listen(false);
    if (t) $('#q').value = ($('#q').value + ' ' + t).trim();
  };
})();
$('#plus').onclick = openSheet;
$('#sheet').onclick = e => { if (e.target === $('#sheet')) closeSheet(); };
$('#af').onchange = chipUpd;
$('#f').onchange = chipUpd;
$('#menu').onclick = () => setDrawer(!drawerOpen);
renderModelBadge();
$('#ov').onclick = () => setDrawer(false);
$('#newc').onclick = newChat;
$('#dnew').onclick = newChat;
$('#dset').onclick = () => openPage('settings');
/* ---------- Modular Control Center: hər xidmət ayrıca səhifə ---------- */
const PAGES = {
  api:       { v: 'settings', title: 'API Keys & Providers', icon: '⚿', desc: 'API açarları və provayderlər', show: ['.security-note', '#prov'], hideInner: ['#provider-fcc'] },
  coding:    { v: 'settings', title: 'Coding Tools / FCC', icon: '⌘', desc: 'Proqramlaşdırma alətləri', show: ['#prov'], onlyInner: ['#prov', '#provider-fcc'], note: 'FCC yalnız ayrıca yerləşdirilmiş HTTPS coding-agent serveri qoşulduqda işləyir. Avtomatik OpenRouter keçidi bağlıdır.' },
  settings:  { v: 'settings', title: 'Settings', icon: '⚙', desc: 'Persona, şablonlar, yönləndirici', hide: ['.security-note', '#prov', '#bk', '#pinset', '#reset', '#delall'] },
  backup:    { v: 'settings', title: 'Security & Backup', icon: '⬡', desc: 'Yedək, PIN, silmə', show: ['.security-note', '#bk', '#pinset', '#delall', '#reset'] },
  models:    { v: 'v7', title: 'Models & Router', icon: '◈', desc: 'Modellər və marşrutlaşdırma', show: ['#v7route', '#mgMonitor', '#mgBench'], parts: ['mgMonitor', 'mgBench'] },
  agents:    { v: 'v7', title: 'Agents & Skills', icon: '◎', desc: 'Agentlər və bacarıqlar', show: ['#v7multi', '#skillsSection', '#v7judge'] },
  memory:    { v: 'v7', title: 'Memory & Knowledge', icon: '◉', desc: 'Knowledge Graph və yaddaş', show: ['#kgSection'] },
  workspaces:{ v: 'v7', title: 'Workspace-lər', icon: '▣', desc: 'İş sahələri', show: ['#v7wsSection'] },
  studios:   { v: 'v7', title: 'Photo · Video · Music · Docs', icon: '▧', desc: 'Yaradıcı studiya', show: ['#v7studiosSection'] },
  tools:     { v: 'v7', title: 'Tools', icon: '⚒', desc: 'Ümumi alətlər', show: ['#mgUsage', '#mgBackup'], parts: ['mgUsage', 'mgBackup'] },
  plugins:   { v: 'v7', title: 'Plugins & Extensions', icon: '⧉', desc: 'Plaginlər', show: ['#mgPlugins'], parts: ['mgPlugins'] },
  workflows: { v: 'v7', title: 'Workflow Builder', icon: '⌁', desc: 'İş axınları', show: ['#mgWorkflows'], parts: ['mgWorkflows'] },
  prompts:   { v: 'v7', title: 'Prompt Library', icon: '▤', desc: 'Prompt kitabxanası', show: ['#mgPrompts'], parts: ['mgPrompts'] },
  upgrade:   { v: 'v4', title: 'Ultimate Upgrade', icon: '✦', desc: 'Axtarış, bilik bazası, keyfiyyət', show: ['.v7hero', '#uSearchSection', '#uVaultSection', '#uQualitySection', '#uPlannerSection', '#uCodeSection', '#uPrivacySection', '#uOfflineSection'] },
  command:   { v: 'v4', title: 'Command Center', icon: '⌂', desc: 'Modulların xülasəsi', show: ['#v103Command'] },
  voice:     { v: 'v4', title: 'Voice Studio', icon: '♬', desc: 'Səs alətləri', show: ['#v103Voice'] },
  projects:  { v: 'v4', title: 'Project Manager', icon: '▦', desc: 'Layihələr', show: ['#v103Projects'] },
  writing:   { v: 'v4', title: 'Writing Studio', icon: '✎', desc: 'Yazı studiyası', show: ['#v103Writing'] },
  research:  { v: 'v4', title: 'Research Lab', icon: '⌕', desc: 'Tədqiqat', show: ['#v103Research'] },
  finance:   { v: 'v4', title: 'Finance Tracker', icon: '₼', desc: 'Büdcə', show: ['#v103Finance'] },
  core:      { v: 'v4', title: 'Intelligence Core', icon: '◉', desc: 'Sistem sağlamlığı', show: ['#v103Core'] },
  nextgen:   { v: 'v4', title: 'Next Generation AI', icon: '✧', desc: '20 modul', show: ['section[id^="v11"]'] }
};
const CC_ORDER = ['api', 'models', 'agents', 'coding', 'tools', 'plugins', 'workflows', 'prompts'];
const CC_SYSTEM = ['studios', 'memory', 'settings', 'backup'];
function mainOf(v) { return $({ settings: '#v2', v7: '#v3', v4: '#v4', center: '#v5' }[v]); }
function topChild(main, el) { while (el && el.parentElement !== main) el = el.parentElement; return el; }
function clearFocus() {
  document.querySelectorAll('main[data-page]').forEach(m => m.removeAttribute('data-page'));
  document.querySelectorAll('.pg-hide').forEach(e => e.classList.remove('pg-hide'));
  document.querySelectorAll('.pg-parts').forEach(e => e.classList.remove('pg-parts'));
  const bar = $('#pageBar'); if (bar) bar.remove();
}
function renderPageBar(main, def) {
  let bar = $('#pageBar'); if (bar) bar.remove();
  bar = document.createElement('div'); bar.id = 'pageBar'; bar.className = 'pagebar';
  const back = document.createElement('button'); back.className = 'b g'; back.type = 'button'; back.textContent = '← İdarəetmə mərkəzi';
  back.onclick = () => openPage('center');
  const t = document.createElement('div'); t.className = 'pagebar-t';
  const h = document.createElement('b'); h.textContent = def.title;
  const sm = document.createElement('small'); sm.textContent = def.desc || ''; t.append(h, sm);
  const v = document.createElement('span'); v.className = 'pagebar-v'; v.textContent = 'v' + GLAIREN_VERSION;
  bar.append(back, t, v);
  main.prepend(bar);
}
function applyFocus(key) {
  const def = PAGES[key], main = mainOf(def.v);
  clearFocus();
  main.dataset.page = key;
  const keep = new Set(), drop = new Set();
  (def.show || []).forEach(sel => main.querySelectorAll(sel).forEach(e => { const t = topChild(main, e); if (t) keep.add(t); }));
  (def.hide || []).forEach(sel => main.querySelectorAll(sel).forEach(e => { const t = topChild(main, e); if (t) drop.add(t); }));
  [...main.children].forEach(ch => {
    const hide = def.show ? !keep.has(ch) : drop.has(ch);
    ch.classList.toggle('pg-hide', hide);
  });
  if (def.parts) {
    const sec = $('#v7mgmtSection'); if (sec) { sec.classList.add('pg-parts'); sec.querySelectorAll('.mgpart').forEach(p => p.classList.toggle('pg-hide', def.parts.indexOf(p.id) === -1)); }
  }
  renderPageBar(main, def);
  main.scrollTop = 0;
}
function openPage(key, opts) {
  if (key === 'center') { view('center'); setDrawer(false); setNavActive('center'); setTimeout(() => { try { history.replaceState(history.state, '', '#/center'); } catch (e) {} }, 160); setTitle(); return; }
  const def = PAGES[key]; if (!def) return;
  curPage = key;
  view(def.v);
  applyFocus(key);
  setTitle();
  setNavActive(key);
  setDrawer(false);
  setTimeout(() => { try { history.replaceState(history.state, '', '#/' + key); } catch (e) {} }, 160);
  if (def.note) setTimeout(() => toast(def.note), 220);
}
function setNavActive(key) {
  document.querySelectorAll('#navItems [data-nav]').forEach(b => b.classList.toggle('active', b.dataset.nav === key));
}
function renderControlCenter() {
  const g = $('#ccGrid'); if (!g) return;
  g.replaceChildren();
  const add = (k, big) => {
    const d = PAGES[k]; if (!d) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'cc-card' + (big ? '' : ' cc-small'); b.dataset.page = k;
    const i = document.createElement('span'); i.className = 'cc-i'; i.textContent = d.icon;
    const t = document.createElement('b'); t.textContent = d.title;
    const s = document.createElement('small'); s.textContent = 'Ayrıca idarəetmə səhifəsi';
    const x = document.createElement('em'); x.textContent = d.desc;
    b.append(i, t, s, x); b.onclick = () => openPage(k); g.append(b);
  };
  CC_ORDER.forEach(k => add(k, true));
  const lbl = document.createElement('div'); lbl.className = 'cc-label'; lbl.textContent = 'Sistem və studiyalar'; g.append(lbl);
  CC_SYSTEM.forEach(k => add(k, false));
}
function applyVersionLabels() {
  document.querySelectorAll('[data-ver]').forEach(e => { e.textContent = 'v' + (e.dataset.ver === 'short' ? GLAIREN_VERSION.split('.').slice(0, 2).join('.') : GLAIREN_VERSION); });
  document.title = 'Glairen v' + GLAIREN_VERSION;
}
function navigateMenu(key) {
  if (key === 'chat') { clearFocus(); newChat(); setNavActive(null); return; }
  if (key === 'history') { clearFocus(); view('chat'); setDrawer(false); renderDrawer(); $('#dsearch').focus(); $('#dlist').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
  if (key === 'center' || PAGES[key]) { openPage(key); return; }
}
document.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => navigateMenu(b.dataset.nav)));
if ($('#navSearch')) $('#navSearch').addEventListener('input', () => {
  const q = $('#navSearch').value.trim().toLowerCase();
  document.querySelectorAll('#navItems [data-nav]').forEach(b => { b.hidden = !!q && !b.textContent.toLowerCase().includes(q); });
  document.querySelectorAll('#navItems .nav-group-label').forEach(l => { let n = l.nextElementSibling, found = false; while (n && !n.classList.contains('nav-group-label')) { if (n.matches('[data-nav]') && !n.hidden) found = true; n = n.nextElementSibling; } l.hidden = !!q && !found; });
});
$('#dv7').onclick = () => { clearFocus(); curPage = null; view('v7'); setDrawer(false); setNavActive(null); };
$('#go').onclick = send;
$('#apps').onclick = () => {
  const p = $('#q').value.trim();
  const t = $('#task').value;
  lastTask = t === 'auto' ? guess(p, null) : t;
  if ($('#fb')) { $('#fb').remove(); appsLbl(); return; }
  showFallback(p, [], null);
};
$('#task').onchange = () => $('#fbox').classList.toggle('hide', $('#task').value !== 'transcribe');
$('#reset').onclick = () => { S.usage = {}; S.stats = {}; save(); renderSettings(); renderExtra(); };
$('#delall').onclick = () => {
  if (!confirm(tl('Bütün söhbətlər silinsin?'))) return;
  S.chats = []; S.cur = null; save(); renderMsgs(); setTitle();
};

/* ---------- Glairen v8.0: multi-agent, router, judge, knowledge graph ---------- */
function v7Ranked(task='text') {
  const ids = candidates(task, null).filter(id => S.keys[id] || P[id].freeNoKey);
  const score = id => {
    const x = st(id), n = x.ok + x.fail, latency = x.ok ? x.ms / x.ok : 4500;
    const reliability = n ? x.ok / n : 0.75;
    const quotaPenalty = usage(id).exhausted ? 10000 : 0;
    return latency * (1.15 - reliability) + quotaPenalty;
  };
  return ids.sort((a,b)=>score(a)-score(b)).map(id=>({id,name:P[id].name,model:S.models[id]||P[id].def||'avtomatik',latency:st(id).ok?Math.round(st(id).ms/st(id).ok):null,success:st(id).ok+st(id).fail?Math.round(100*st(id).ok/(st(id).ok+st(id).fail)):null,requests:usage(id).count,score:Math.round(score(id))}));
}
function v7Call(id, sys, prompt) {
  const run = LLMQ.then(async () => {
    const model = await modelFor(id), wasWeb = WEB;
    WEB = false; SYSOVR = sys;
    const started = Date.now();
    try {
      const r = await P[id].run('text', prompt, null, S.keys[id], model, [{role:'user',text:prompt}], null, null);
      const elapsed = Date.now()-started; usage(id).count++; st(id).ok++; st(id).ms += elapsed; save();
      return {id,provider:P[id].name,model,text:String(r.data||'').trim(),elapsed};
    } catch(e) { failNote(id,e,'text'); throw e; }
    finally { SYSOVR = null; WEB = wasWeb; }
  });
  LLMQ = run.catch(() => {});
  return run;
}
function v7Card(title, body, meta) {
  const d=document.createElement('article'); d.className='v7result';
  const h=document.createElement('b'); h.textContent=title;
  const p=document.createElement('p'); p.textContent=body;
  const small=document.createElement('small'); small.textContent=meta||'';
  d.append(h,p,small); return d;
}
function renderV7() {
  const ready=v7Ranked();
  $('#v7health').textContent=ready.length+' aktiv provayder · '+S.kgNodes.length+' bilik düyünü · '+S.kgEdges.length+' əlaqə';
  renderV7Graph();
  if (!$('#v7routes').childElementCount) renderV7Routes();
}
function renderV7Routes() {
  const box=$('#v7routes'); box.textContent=''; const rows=v7Ranked();
  if(!rows.length){box.textContent='Hazır provayder yoxdur. Parametrlərdə API açarı əlavə edin.';return;}
  rows.forEach((r,i)=>box.appendChild(v7Card((i+1)+'. '+r.name,r.model+' · '+(r.latency===null?'sürət ölçülməyib':r.latency+' ms')+' · '+(r.success===null?'uğur statistikası toplanır':r.success+'% uğur'),r.requests+' bugünkü sorğu · daxili performans balı '+r.score)));
}
async function v7MultiAgent() {
  const task=$('#v7task').value.trim(), box=$('#v7agents'); if(!task)return;
  const pool=v7Ranked(); if(!pool.length){box.textContent='Əvvəlcə Parametrlər bölməsində ən azı bir API açarı əlavə edin.';return;}
  const roles=[['Research Agent','Araşdırmaçı rolunda: tapşırığı araşdır, əsas faktları və fərziyyələri ayır, bilinməyənləri qeyd et. Mənbə uydurma.'],['Writer Agent','Yazıçı rolunda: istifadəçinin tapşırığına uyğun aydın ilkin cavab hazırla. Research qeydlərini nəzərə al.'],['Analyst Agent','Analitik rolunda: məntiqi yoxla, riskləri, boşluqları, alternativləri və ziddiyyətləri tap.'],['Reviewer Agent','Redaktor/yoxlayıcı rolunda: əvvəlki mərhələləri tənqidi yoxla və yekun cavabı hazırla. Təsdiqlənməmiş faktları fakt kimi təqdim etmə.']];
  const count=$('#v7four').checked?4:2, chosen=pool.slice(0,Math.min(count,pool.length));
  if(!chosen.length)return; box.textContent='Agentlər işə düşür…'; const outputs=[]; const btn=$('#v7run');btn.disabled=true;
  try {
    for(let i=0;i<chosen.length;i++){
      const [name,role]=roles[i], context=outputs.map(o=>o.name+':\n'+o.text.slice(0,4500)).join('\n\n');
      const prompt='İstifadəçi tapşırığı:\n'+task+(context?'\n\nƏvvəlki agent qeydləri:\n'+context:'');
      const r=await v7Call(chosen[i].id,'Sən Glairen Multi-Agent sistemində '+name+'sən. '+role+' Cavabı Azərbaycan dilində ver.',prompt);
      outputs.push({name,...r});
      box.textContent=''; outputs.forEach(o=>box.appendChild(v7Card(o.name,o.text,o.provider+' · '+o.model+' · '+o.elapsed+' ms')));
      if(STOP)break;
    }
    if(outputs.length) box.appendChild(v7Card('İş axını tamamlandı',outputs[outputs.length-1].text,'Yekun mərhələ: '+outputs[outputs.length-1].name));
  }catch(e){const err=document.createElement('p');err.className='bad';err.textContent='Agent mərhələsi alınmadı: '+e.message;box.appendChild(err);}
  finally{btn.disabled=false;renderV7();}
}
async function v7Judge(){
  const a=$('#v7a').value.trim(),b=$('#v7b').value.trim(),box=$('#v7verdict'); if(!a||!b)return;
  const pool=v7Ranked(); if(!pool.length){box.textContent='Qiymətləndirmə üçün API açarı yoxdur.';return;}
  const btn=$('#v7judge');btn.disabled=true;box.textContent='AI Judge cavabları müqayisə edir…';
  try{
    const prompt='Aşağıdakı iki cavabı müqayisə et. Meyarlar: tapşırığa uyğunluq, daxili məntiq, fakt iddialarının ehtiyatlılığı, aydınlıq, tamlıq. Faktları xarici mənbə ilə yoxladığını iddia etmə. Hər cavaba 1-10 arası bal ver, ziddiyyətləri göstər, hansı cavabın niyə üstün olduğunu izah et. Əgər sübut çatmırsa bunu açıq yaz.\n\nCAVAB A:\n'+a+'\n\nCAVAB B:\n'+b;
    const r=await v7Call(pool[0].id,'Sən neytral AI Judge-sən. Bal verərkən qərəzsiz ol və qeyri-müəyyənliyi göstər.',prompt);
    box.textContent='';box.appendChild(v7Card('AI Judge nəticəsi',r.text,r.provider+' · '+r.model+' · '+r.elapsed+' ms'));
  }catch(e){box.textContent='Qiymətləndirmə alınmadı: '+e.message;}finally{btn.disabled=false;renderV7();}
}
function renderV7Graph(){
  const box=$('#kgview'); if(!box)return; box.textContent='';
  const nodes=S.kgNodes, edges=S.kgEdges;
  const fill=sel=>{sel.textContent='';nodes.forEach(n=>{const o=document.createElement('option');o.value=n.id;o.textContent=n.label;sel.appendChild(o);});};
  fill($('#kgfrom'));fill($('#kgto'));
  if(!nodes.length){box.textContent='Hələ düyün yoxdur. İlk anlayışı əlavə edin.';return;}
  nodes.forEach(n=>{const row=document.createElement('div');row.className='kgrow';const label=document.createElement('span');label.textContent='● '+n.label;const del=document.createElement('button');del.className='b r';del.textContent='Sil';del.onclick=()=>{S.kgNodes=S.kgNodes.filter(x=>x.id!==n.id);S.kgEdges=S.kgEdges.filter(e=>e.from!==n.id&&e.to!==n.id);save();renderV7Graph();renderV7();};row.append(label,del);box.appendChild(row);});
  edges.forEach(e=>{const a=nodes.find(n=>n.id===e.from),b=nodes.find(n=>n.id===e.to);if(!a||!b)return;const row=document.createElement('div');row.className='kgedge';row.textContent=a.label+' —['+e.label+']→ '+b.label;box.appendChild(row);});
}
$('#v7run').onclick=v7MultiAgent; $('#v7judge').onclick=v7Judge;
$('#v7route').onclick=()=>renderV7Routes();
$('#kgadd').onclick=()=>{const label=$('#kgnode').value.trim();if(!label)return;if(S.kgNodes.some(n=>n.label.toLowerCase()===label.toLowerCase())){toast('Bu düyün artıq mövcuddur.');return;}S.kgNodes.push({id:uid(),label,created:Date.now()});S.kgNodes=S.kgNodes.slice(-200);$('#kgnode').value='';save();renderV7Graph();renderV7();};
$('#kgedge').onclick=()=>{const from=$('#kgfrom').value,to=$('#kgto').value,label=$('#kglabel').value.trim();if(!from||!to||from===to||!label)return;S.kgEdges.push({id:uid(),from,to,label,created:Date.now()});S.kgEdges=S.kgEdges.slice(-500);$('#kglabel').value='';save();renderV7Graph();renderV7();};

/* ---------- PWA: quraşdırma, oflayn, qısayollar, paylaş-hədəf ---------- */
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('#install').classList.remove('hide'); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; $('#install').classList.add('hide'); });
$('#install').onclick = async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); try { await deferredPrompt.userChoice; } catch (e) {} deferredPrompt = null; $('#install').classList.add('hide'); };
(function offline() {
  const d = document.createElement('div');
  d.id = 'off'; d.className = 'hide';
  d.textContent = tl('Oflayn: yalnız saxlanmış söhbətlər açıqdır');
  document.querySelector('header').after(d);
  const upd = () => { d.textContent = tl('Oflayn: yalnız saxlanmış söhbətlər açıqdır'); d.classList.toggle('hide', navigator.onLine !== false); };
  window.addEventListener('online', upd); window.addEventListener('offline', upd);
  upd();
})();
async function handleLaunch() {
  const q = new URLSearchParams(location.search);
  if (!q.has('shared') && !q.has('a')) return;
  const sf = q.get('sf'), txt = q.get('shared'), act = q.get('a');
  history.replaceState({}, '', location.pathname);
  if (act === 'new') newChat();
  if (act === 'image') { newChat(); $('#task').value = 'image'; }
  if (act === 'voice') setTimeout(() => setVoice(true), 300);
  if (txt) { newChat(); $('#q').value = txt; }
  if (sf && window.caches) {
    try {
      const r = await (await caches.open('glairen-share')).match('shared-file');
      if (r) {
        const bl = await r.blob(), name = decodeURIComponent(r.headers.get('X-Name') || 'shared');
        const dt = new DataTransfer();
        dt.items.add(new File([bl], name, { type: bl.type }));
        $('#af').files = dt.files;
        chipUpd();
      }
    } catch (e) {}
  }
  if (txt || sf) $('#q').focus();
}

/* =========================================================
   v6.4: / şablonları, avtomatik yaddaş, bildiriş, yaddaş məlumatı
   ========================================================= */
let toastT = null;
function toast(msg, undo) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
  t.textContent = '';
  const sp = document.createElement('span'); sp.textContent = msg; t.appendChild(sp);
  if (undo) { const b = document.createElement('button'); b.textContent = tl('Geri al'); b.onclick = () => { undo(); t.classList.add('hide'); }; t.appendChild(b); }
  t.classList.remove('hide');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.add('hide'), 7000);
}
const NORM = x => String(x).toLowerCase().replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g');

/* ---------- / şablonları ---------- */
// [mötərizə] içindəki hissə seçilmiş olur: üstündən yazın.
const TPL0 = [
  { k: 'tərcümə', a: 'translate перевод', t: 'Aşağıdakı mətni [hansı dilə] tərcümə et. Mənanı və üslubu qoru, qeyri-müəyyən ifadələr üçün qısa qeyd əlavə et:\n\n' },
  { k: 'xülasə', a: 'summary summarize резюме', t: 'Aşağıdakı mətni qısa xülasə et: ən çox 5 əsas fikir, sonda bir cümləlik nəticə:\n\n' },
  { k: 'e-poçt', a: 'email mail письмо', t: 'Aşağıdakı qeydlər əsasında [rəsmi / dostcasına] üslubda e-poçt yaz (mövzu sətri ilə birlikdə):\n\n' },
  { k: 'düzəliş', a: 'fix proofread edit', t: 'Aşağıdakı mətnin orfoqrafiya, durğu işarələri və üslubunu düzəlt. Əvvəl düzəldilmiş mətni, sonra dəyişikliklərin qısa siyahısını ver:\n\n' },
  { k: 'izah', a: 'explain объясни', t: 'Aşağıdakı mövzunu [başlanğıc səviyyə] üçün sadə dillə, nümunə ilə izah et:\n\n' },
  { k: 'fikir', a: 'ideas brainstorm идеи', t: 'Bu mövzu üzrə 10 yaradıcı fikir təklif et, ən yaxşı 3-nü qısa əsaslandır:\n\n' },
  { k: 'kod', a: 'code review', t: 'Aşağıdakı kodu nəzərdən keçir: səhvləri, təhlükəsizlik və performans problemlərini göstər, düzəldilmiş variantı ver:\n\n' },
  { k: 'plan', a: 'plan steps', t: 'Aşağıdakı məqsəd üçün addım-addım plan hazırla (vaxt təxminləri ilə):\n\n' }
];
const allTpls = () => TPL0.concat((S.tpls || []).map(x => ({ k: x.k, a: '', t: x.t, own: 1 })));
let SL = [], SLI = 0;
function slashRender() {
  const box = $('#slash');
  box.textContent = '';
  SL.forEach((x, i) => {
    const b = document.createElement('button');
    b.className = 'sl' + (i === SLI ? ' on' : '');
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', i === SLI ? 'true' : 'false');
    const k = document.createElement('b'), t = document.createElement('span');
    k.textContent = '/' + x.k + (x.own ? ' ★' : '');
    t.textContent = x.t.replace(/\s+/g, ' ').slice(0, 70);
    b.append(k, t);
    b.onpointerdown = e => e.preventDefault(); // mətn qutusu fokusunu itirməsin
    b.onclick = () => slashPick(x);
    box.appendChild(b);
  });
}
function slashUpdate() {
  const box = $('#slash'), v = $('#q').value, m = v.match(/^\/([^\s]*)$/);
  if (!m) { box.classList.add('hide'); SL = []; return; }
  const f = NORM(m[1]);
  const cmds = [
    { k: 'model', a: 'provayder və model seç', t: '/model apinex model-id', command: 1 },
    { k: 'auto', a: 'Smart Router aktiv et', t: '/auto', command: 1 },
    { k: 'models', a: 'mövcud modelləri göstər', t: '/models', command: 1 },
    { k: 'status', a: 'aktiv modeli göstər', t: '/status', command: 1 },
    { k: 'apinex-çağır', a: 'APInex modelini birbaşa çağır', t: '/APInex-çağır free/glm-5.3-flash', command: 1 },
    { k: 'fcc-çağır', a: 'Free Claude Code serverini birbaşa çağır', t: '/fcc-çağır MODEL_ID', command: 1 },
    { k: 'cloudflare-çağır', a: 'Cloudflare Workers AI modelini birbaşa çağır', t: '/cloudflare-çağır @cf/meta/llama-3.3-70b-instruct-fp8-fast', command: 1 }
  ];
  SL = cmds.concat(allTpls()).filter(x => !f || NORM(x.k).includes(f) || NORM(x.a || '').split(' ').some(w => w.startsWith(f)));
  SLI = 0;
  if (!SL.length) { box.classList.add('hide'); return; }
  slashRender();
  box.classList.remove('hide');
}
function slashPick(x) {
  const q = $('#q');
  q.value = x.t;
  SL = [];
  $('#slash').classList.add('hide');
  q.focus();
  const i = x.command ? -1 : x.t.indexOf('['), j = i >= 0 ? x.t.indexOf(']', i) : -1;
  if (i >= 0 && j > i) q.setSelectionRange(i, j + 1); else q.setSelectionRange(x.t.length, x.t.length);
}
$('#q').addEventListener('input', slashUpdate);
$('#q').addEventListener('keydown', e => {
  if (!SL.length || $('#slash').classList.contains('hide')) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    SLI = (SLI + (e.key === 'ArrowDown' ? 1 : SL.length - 1)) % SL.length;
    slashRender();
  } else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); slashPick(SL[SLI]); }
  else if (e.key === 'Escape') { $('#slash').classList.add('hide'); SL = []; }
});
function renderTpls() {
  const box = $('#tpllist');
  box.textContent = '';
  TPL0.forEach(x => {
    const r = document.createElement('div'); r.className = 'row';
    const a = document.createElement('span'); a.textContent = '/' + x.k;
    const b = document.createElement('span'); b.className = 's'; b.textContent = x.t.replace(/\s+/g, ' ').slice(0, 40) + '…';
    r.append(a, b); box.appendChild(r);
  });
  S.tpls.forEach((x, i) => {
    const r = document.createElement('div'); r.className = 'row';
    const a = document.createElement('span'); a.textContent = '/' + x.k + ' ★';
    const d = document.createElement('button'); d.className = 'x'; d.textContent = '✕'; d.setAttribute('aria-label', tl('Sil'));
    d.onclick = () => { S.tpls.splice(i, 1); save(); renderTpls(); };
    r.append(a, d); box.appendChild(r);
  });
}
$('#tpladd').onclick = () => {
  const k = $('#tplk').value.trim().replace(/^\/+/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 24), t = $('#tplt').value;
  if (!k || !t.trim()) return;
  S.tpls = S.tpls.filter(x => x.k !== k);
  S.tpls.push({ k, t: t.slice(0, 2000) });
  save();
  $('#tplk').value = ''; $('#tplt').value = '';
  renderTpls();
};

/* ---------- Avtomatik yaddaş ---------- */
const MEMRX = new RegExp('(?:^|[^\\p{L}])(?:adım|mən|mənim|məni|mənə|yadda saxla|xatırla|yaşayıram|işləyirəm|oxuyuram|sevirəm|xoşuma|my name|i am|i\'m|i live|i work|i study|i like|i prefer|remember|my|меня|я|мой|моя|мне|запомни|benim|ben|ismim|hatırla|yaşıyorum|çalışıyorum)(?![\\p{L}])', 'iu');
const MEMSECRET = /(parol|şifrə|sifre|password|api[-_ ]?key|token|\bpin\b|iban|kart nömr|card number|\bsk-|AIza|diaqnoz|diagnos)/i;
const SYSMEM = 'You extract durable facts about the USER from their latest message, for a long-term memory. Output ONLY a JSON array (no markdown, no commentary) of at most 3 short strings (each under 80 characters), written in the same language as the user message, for example ["Adı Rəşaddır","Bakıda yaşayır"]. Include only stable facts the user explicitly states about themselves: name, location, job or studies, languages, family, long-term preferences, tools they use, goals. Exclude questions, one-off tasks, facts about other people or the world, opinions about the current request, and anything sensitive (passwords, keys, financial or health details). Do not repeat facts that are already known. If there is nothing worth storing, output [].';
async function autoMem(chat, prompt, um) {
  if (S.automem === false || !prompt || prompt.length > 500 || !MEMRX.test(prompt)) return;
  if (um) { if (um.memDone) return; um.memDone = 1; }
  const known = S.facts.map(f => f.t).join('; ');
  const r = await llm1(SYSMEM, (known ? 'Already known facts: ' + known + '\n\n' : '') + 'User message:\n' + prompt);
  if (!r) return;
  let arr;
  try { const m = r.match(/\[[\s\S]*\]/); arr = JSON.parse(m ? m[0] : r); } catch (e) { return; }
  if (!Array.isArray(arr)) return;
  const nz = x => String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const have = new Set(S.facts.map(f => nz(f.t)));
  const add = [];
  for (const x of arr.slice(0, 3)) {
    if (typeof x !== 'string') continue;
    const t = x.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (t.length < 4 || have.has(nz(t)) || MEMSECRET.test(t)) continue;
    have.add(nz(t));
    add.push({ id: uid(), t, ts: Date.now() });
  }
  if (!add.length) return;
  S.facts = S.facts.concat(add).slice(-50);
  save();
  if (curView === 'settings') renderFacts();
  toast('🧠 ' + tl('Yaddaşa əlavə olundu: ') + add.map(a => a.t).join('; '), () => { S.facts = S.facts.filter(f => !add.some(a => a.id === f.id)); save(); renderFacts(); });
}
function renderFacts() {
  const box = $('#factlist');
  box.textContent = '';
  if (!S.facts.length) { const e = document.createElement('div'); e.className = 's'; e.textContent = tl('Hələ fakt yoxdur.'); box.appendChild(e); }
  S.facts.forEach(f => {
    const r = document.createElement('div'); r.className = 'row';
    const a = document.createElement('span'); a.textContent = '🧠 ' + f.t;
    const d = document.createElement('button'); d.className = 'x'; d.textContent = '✕'; d.setAttribute('aria-label', tl('Sil'));
    d.onclick = () => { S.facts = S.facts.filter(z => z.id !== f.id); save(); renderFacts(); };
    r.append(a, d); box.appendChild(r);
  });
  $('#factclr').classList.toggle('hide', !S.facts.length);
}
$('#automem').onchange = () => { S.automem = $('#automem').checked; save(); };
$('#factadd').onclick = () => {
  const t = $('#factin').value.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!t) return;
  S.facts.push({ id: uid(), t, ts: Date.now() });
  S.facts = S.facts.slice(-50);
  $('#factin').value = '';
  save(); renderFacts();
};
$('#factclr').onclick = () => { if (!confirm(tl('Bütün faktlar silinsin?'))) return; S.facts = []; save(); renderFacts(); };

/* ---------- Yaddaş məlumatı, şəkil təmizliyi ---------- */
function stInfo() {
  const el = $('#stinfo');
  if (!el) return;
  const mb = n => (n / 1048576).toFixed(1);
  if (navigator.storage && navigator.storage.estimate) {
    navigator.storage.estimate().then(e => { el.textContent = tl('Yaddaş: ') + mb(e.usage || 0) + ' / ' + mb(e.quota || 0) + ' MB · ' + (window.__GMODE === 'idb' ? 'IndexedDB' : 'localStorage'); }).catch(() => {});
  } else el.textContent = window.__GMODE === 'idb' ? 'IndexedDB' : 'localStorage';
}
async function pruneImgs() {
  const d = await idb;
  if (!d || window.__GMODE !== 'idb') return;
  const keep = new Set();
  S.chats.forEach(c => c.msgs.forEach(m => { if (m.img) keep.add(m.id); }));
  try {
    const os = d.transaction('i', 'readwrite').objectStore('i'), r = os.getAllKeys();
    r.onsuccess = () => r.result.forEach(k => { if (!keep.has(k)) os.delete(k); });
  } catch (e) {}
}
setTimeout(pruneImgs, 4000);


async function autoTitleChat(chat, prompt) {
  if (!chat || chat.autoTitled || !prompt || chat.msgs.length < 2) return;
  const lastA = chat.msgs.slice().reverse().find(m => m.r === 'a' && m.t);
  if (!lastA) return;
  chat.autoTitled = 1;
  const r = await llm1(
    'Create a concise, descriptive chat title (3-6 words, no quotes, no punctuation at end) in the same language as the user prompt. Output ONLY the title.',
    'User: ' + String(prompt).slice(0, 300) + '\nAssistant: ' + String(lastA.t).slice(0, 300)
  );
  if (r) {
    const clean = r.replace(/^["'«»]+|["'«»]+$/g, '').replace(/\s+/g, ' ').trim().slice(0, 48);
    if (clean.length >= 2) {
      chat.title = clean;
      save();
      setTitle();
      if (drawerOpen) renderDrawer();
    }
  }
}

async function editGeneratedImg(m) {
  const u = await imgUrl(m);
  if (!u) { showErr(tl('Şəkil saxlanılmayıb')); return; }
  try {
    const bl = await (await _fetch(u)).blob();
    const f = new File([bl], 'glairen-' + m.id + '.png', { type: bl.type || 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(f);
    $('#af').files = dt.files;
    $('#task').value = 'image';
    chipUpd();
    const q = $('#q');
    if (!q.value.trim()) q.value = tl('Bu şəkli dəyiş: ');
    q.focus();
    toast('🎨 ' + tl('Şəkil əlavə olundu'));
  } catch (e) { showErr(e.message); }
}

if ($('#deepdoc')) $('#deepdoc').onchange = () => { S.deepDoc = $('#deepdoc').checked; save(); };
if ($('#autolock')) $('#autolock').onchange = () => { S.autoLock = $('#autolock').checked; save(); };
if ($('#fsize')) $('#fsize').onchange = () => { S.fontSize = $('#fsize').value; save(); applyFontSize(); };

if (!S.apinexUrl) S.apinexUrl = 'https://api.apinex.bond/v1';
if (!S.models.apinex) S.models.apinex = 'free/glm-5.3-flash';
// v9.1 security: API credentials must be entered by the user; never ship keys in source.

/* ---------- Glairen v8.0: Workspaces, Creative Studios, Management System ---------- */
if (!Array.isArray(S.workspaces) || !S.workspaces.length) {
  S.workspaces = [
    { id: 'ws_default', name: 'Əsas iş sahəsi', note: '' },
    { id: 'ws_music', name: 'Musiqi layihəsi', note: 'Musiqi ideyaları, beat/track strukturu və mətnlər.' },
    { id: 'ws_photo', name: 'Şəkil layihəsi', note: 'Vizual konseptlər, promptlar və rəng/işıq qeydləri.' },
    { id: 'ws_code', name: 'Proqramlaşdırma', note: 'Kod arxitekturası, debug və texniki həllər.' },
    { id: 'ws_research', name: 'Araşdırma', note: 'Mənbələr, müqayisələr və analitik qeydlər.' }
  ];
}
if (!S.activeWs || !S.workspaces.some(w => w.id === S.activeWs)) S.activeWs = S.workspaces[0].id;
// Mövcud söhbətləri default iş sahəsinə bağla; yeni söhbətlər aktiv iş sahəsini miras alır.
S.chats.forEach(c => { if (!c.ws || !S.workspaces.some(w => w.id === c.ws)) c.ws = 'ws_default'; });
if (!Array.isArray(S.promptLib) || !S.promptLib.length) {
  S.promptLib = [
    { id: 'pl1', title: 'Mahnı konsepti & sözlər', folder: 'Musiqi', body: 'Bu mövzuda janr, BPM, əhval-ruhiyyə, verse/chorus strukturu və sözlərlə mahnı konsepti hazırla:' },
    { id: 'pl2', title: '3D / Vizual səhnə promptu', folder: 'Dizayn', body: 'Aşağıdakı ideyanı işıqlandırma, kamera bucağı, material və rəng palitrası ilə detallı vizual prompta çevir:' },
    { id: 'pl3', title: 'Kod auditi və optimallaşdırma', folder: 'Kod', body: 'Bu kodu performans, təhlükəsizlik, oxunaqlılıq və edge-case baxımından analiz et və təkmilləşdir:' },
    { id: 'pl4', title: 'Müqayisəli araşdırma cədvəli', folder: 'Araşdırma', body: 'Bu mövzunu üstünlüklər, məhdudiyyətlər, tətbiq sahələri və risklər üzrə strukturlaşdırılmış şəkildə müqayisə et:' }
  ];
}
if (!Array.isArray(S.workflows) || !S.workflows.length) {
  S.workflows = [
    { id: 'wf1', name: 'Araşdırma → Plan → İcra', steps: ['Əsas faktları və məhdudiyyətləri müəyyən et', 'Addım-addım icra planı qur', 'Yekun nəticəni və yoxlama siyahısını yaz'] }
  ];
}
if (!Array.isArray(S.skills)) S.skills = [];
if (!Array.isArray(S.plugins) || !S.plugins.length) {
  S.plugins = [
    { id: 'pg1', name: 'Azərbaycan dilində səliqəli format', desc: 'Cavabları aydın başlıqlar və qısa maddələrlə təqdim edir.', enabled: true },
    { id: 'pg2', name: 'Tənqidi yoxlayıcı (Self-Check)', desc: 'Fərziyyələri və mümkün səhvləri ayrıca qeyd edir.', enabled: true }
  ];
}

let activeStudioTab = 'music', lastStudioText = '';

function currentWs() {
  return S.workspaces.find(w => w.id === S.activeWs) || S.workspaces[0];
}

function renderWorkspaces() {
  const sel = $('#wsSelect'), list = $('#wsList'), noteEl = $('#wsNote');
  if (!sel || !list) return;
  sel.textContent = '';
  S.workspaces.forEach(w => {
    const o = document.createElement('option');
    o.value = w.id;
    o.textContent = w.name + (w.id === S.activeWs ? ' (aktiv)' : '');
    if (w.id === S.activeWs) o.selected = true;
    sel.appendChild(o);
  });
  const cw = currentWs();
  if (noteEl && document.activeElement !== noteEl) noteEl.value = cw.note || '';
  list.textContent = '';
  S.workspaces.forEach(w => {
    const cnt = S.chats.filter(c => (c.ws || 'ws_default') === w.id).length;
    list.appendChild(v7Card(w.name + (w.id === S.activeWs ? ' · AKTİV' : ''), w.note || 'Xüsusi qeyd yoxdur.', cnt + ' söhbət'));
  });
}

function renderStudioGallery() {
  const gal = $('#stGallery');
  if (!gal) return;
  gal.textContent = '';
  const imgs = [];
  for (const c of S.chats) for (const m of (c.msgs || [])) if (m.img) imgs.push(m);
  if (!imgs.length) return;
  const h = document.createElement('div');
  h.className = 's';
  h.textContent = 'Photo Lab Qalereyası (' + imgs.slice(-6).length + ' son şəkil):';
  const grid = document.createElement('div');
  grid.className = 'stgal';
  imgs.slice(-6).reverse().forEach(m => {
    const im = document.createElement('img');
    imgUrl(m).then(u => { if (u) im.src = u; });
    im.onclick = () => editGeneratedImg(m);
    grid.appendChild(im);
  });
  gal.append(h, grid);
}

async function runStudio() {
  const inp = ($('#stInput').value || '').trim();
  const extra = ($('#stExtra').value || '').trim();
  const out = $('#stOut');
  if (!inp) { out.textContent = 'Əvvəlcə mətn və ya ideya daxil edin.'; return; }
  const pool = v7Ranked();
  if (!pool.length) { out.textContent = 'Hazır API provayderi tapılmadı. Parametrlərdə açar əlavə edin.'; return; }
  const sysMap = {
    music: 'Sən Music Studio prodüserisən. Mahnı ideyaları, orijinal sözlər, janr/BPM/akord/aranjiman konsepsiyası və audio/mətn analizi təqdim et.',
    photo: 'Sən Photo Lab vizual mütəxəssisisən. Şəkil redaktəsi, keyfiyyət artırma, fon dəyişdirmə və qalereya/prompt təlimatlarını aydın yaz.',
    video: 'Sən Video Studio rejissor və ssenaristisən. Video ideyaları, kadr-kadr ssenari, storyboard və video AI servisləri üçün promptlar hazırla.',
    doc: 'Sən Document Studio mütəxəssisisən. PDF, DOCX, XLSX, təqdimat və hesabat üçün strukturlaşdırılmış məzmun, cədvəllər və bölmələr hazırla.'
  };
  const prompt = '[' + activeStudioTab.toUpperCase() + ' STUDIO]' + (extra ? ' Parametrlər: ' + extra + '.' : '') + '\nSorğu: ' + inp;
  out.textContent = 'Studio işləyir…';
  try {
    const r = await v7Call(pool[0].id, sysMap[activeStudioTab] + ' Cavabı Azərbaycan dilində ver.', prompt);
    lastStudioText = r.text;
    out.textContent = '';
    out.appendChild(v7Card(activeStudioTab.toUpperCase() + ' Studio nəticəsi', r.text, r.provider + ' · ' + r.model + ' · ' + r.elapsed + ' ms'));
  } catch (e) {
    out.textContent = 'Xəta: ' + e.message;
  }
}

function renderMgmt() {
  const pm = $('#pmList'), ua = $('#uaSummary');
  if (pm) {
    pm.textContent = '';
    Object.keys(P).forEach(id => {
      const p = P[id], hasKey = !!(S.keys[id] || p.freeNoKey || p.localOptionalKey), u = usage(id), x = st(id), tot = x.ok + x.fail;
      const statusTxt = u.exhausted ? 'KVOTA DOLU' : (hasKey ? 'HAZIR' : 'AÇAR YOXDUR');
      const meta = (x.ok ? Math.round(x.ms / x.ok) + ' ms' : 'sürət yoxdur') + ' · ' + (tot ? Math.round(100 * x.ok / tot) + '% uğur' : 'statistika yoxdur') + ' · bugün ' + u.count + ' sorğu';
      pm.appendChild(v7Card(p.name + ' [' + statusTxt + ']', 'Model: ' + (S.models[id] || p.def || 'avtomatik') + (p.baseUrlFn ? ' · ' + p.baseUrlFn() : ''), meta));
    });
  }
  if (ua) {
    ua.textContent = '';
    const totalReq = Object.keys(P).reduce((a, id) => a + usage(id).count, 0);
    const totalOk = Object.keys(P).reduce((a, id) => a + st(id).ok, 0);
    const totalFail = Object.keys(P).reduce((a, id) => a + st(id).fail, 0);
    ua.appendChild(v7Card('Ümumi istifadə analitikası', 'Bugünkü sorğu: ' + totalReq + ' · Uğurlu: ' + totalOk + ' · Xəta: ' + totalFail + ' · Söhbət sayı: ' + S.chats.length, 'Aktiv iş sahəsi: ' + currentWs().name));
  }
  renderPromptLib();
  renderWorkflows();
  renderPlugins();
  if ($('#bcStatus')) $('#bcStatus').textContent = 'Son yedəkləmə: ' + (S.lastBackup || 'hələ edilməyib') + ' · PIN statusu: ' + (S.pin ? 'aktiv (AES-GCM)' : 'aktiv deyil');
}

function renderPromptLib() {
  const box = $('#plList');
  if (!box) return;
  box.textContent = '';
  const flt = ($('#plFolderFilter') && $('#plFolderFilter').value) || '';
  const q = (($('#plSearch') && $('#plSearch').value) || '').trim().toLowerCase();
  const rows = S.promptLib.filter(item => (!flt || item.folder === flt) && (!q || item.title.toLowerCase().includes(q) || item.body.toLowerCase().includes(q)));
  if (!rows.length) { box.textContent = 'Uyğun prompt tapılmadı.'; return; }
  rows.forEach(item => {
    const card = v7Card('[' + item.folder + '] ' + item.title, item.body, '');
    const row = document.createElement('div');
    row.className = 'v7actions';
    const bUse = document.createElement('button');
    bUse.className = 'b';
    bUse.textContent = 'Söhbətə qoy';
    bUse.onclick = () => { view('chat'); $('#q').value = item.body; $('#q').focus(); };
    const bDel = document.createElement('button');
    bDel.className = 'b r';
    bDel.textContent = 'Sil';
    bDel.onclick = () => { S.promptLib = S.promptLib.filter(x => x.id !== item.id); save(); renderPromptLib(); };
    row.append(bUse, bDel);
    card.appendChild(row);
    box.appendChild(card);
  });
}

function renderWorkflows() {
  const sel = $('#wfSelect');
  if (!sel) return;
  sel.textContent = '';
  S.workflows.forEach((w, idx) => {
    const o = document.createElement('option');
    o.value = String(idx);
    o.textContent = w.name + ' (' + w.steps.length + ' addım)';
    sel.appendChild(o);
  });
}

async function runWorkflow() {
  const out = $('#wfOut');
  const idx = parseInt(($('#wfSelect') && $('#wfSelect').value) || '0', 10);
  const wf = S.workflows[idx];
  if (!wf) return;
  const pool = v7Ranked();
  if (!pool.length) { out.textContent = 'İş axını üçün hazır API provayderi yoxdur.'; return; }
  const btn = $('#wfRun');
  if (btn) btn.disabled = true;
  out.textContent = 'İş axını icra olunur…';
  let prev = '';
  const resList = [];
  try {
    for (let i = 0; i < wf.steps.length; i++) {
      const prov = pool[i % pool.length];
      const prompt = 'İş axını: ' + wf.name + '\nAddım ' + (i + 1) + ': ' + wf.steps[i] + (prev ? '\nƏvvəlki addımın nəticəsi:\n' + prev.slice(0, 3000) : '');
      try {
        const r = await v7Call(prov.id, 'Sən Glairen Workflow Builder icraçısısan. Verilən addımı dəqiq və aydın icra et. Cavabı Azərbaycan dilində ver.', prompt);
        prev = r.text;
        resList.push(v7Card('Addım ' + (i + 1) + ': ' + wf.steps[i], r.text, r.provider + ' · ' + r.model + ' · ' + r.elapsed + ' ms'));
      } catch (e) {
        resList.push(v7Card('Addım ' + (i + 1) + ' — xəta', e.message || 'Naməlum xəta', prov.name));
        break;
      }
    }
  } finally {
    out.textContent = '';
    if (!resList.length) out.textContent = 'İş axını nəticə yaratmadı.';
    resList.forEach(el => out.appendChild(el));
    if (btn) btn.disabled = false;
  }
}

function renderSkills() {
  const box = $('#skillList'); if (!box) return;
  box.textContent = '';
  const chat = cur();
  if (!S.skills.length) { const empty = document.createElement('div'); empty.className = 's'; empty.textContent = 'Hələ skill yaradılmayıb. Öz təlimat paketini əlavə edə bilərsiniz.'; box.appendChild(empty); }
  S.skills.forEach(sk => {
    const card = v7Card(sk.name, sk.instructions, chat && (chat.skillIds || []).includes(sk.id) ? 'Cari söhbətdə aktivdir' : 'Cari söhbətdə deaktivdir');
    const row = document.createElement('div'); row.className = 'v7actions';
    const toggle = document.createElement('button'); toggle.className = 'b ' + (chat && (chat.skillIds || []).includes(sk.id) ? 'g' : '');
    toggle.textContent = chat && (chat.skillIds || []).includes(sk.id) ? 'Bu söhbətdən çıxar' : 'Cari söhbətə tətbiq et';
    toggle.onclick = () => { const c = cur() || ensureChat('Yeni söhbət'); c.skillIds = c.skillIds || []; if (c.skillIds.includes(sk.id)) c.skillIds = c.skillIds.filter(x => x !== sk.id); else c.skillIds.push(sk.id); save(); renderSkills(); toast('Skill seçimi bu söhbət üçün saxlanıldı'); };
    const del = document.createElement('button'); del.className = 'b r'; del.textContent = 'Sil';
    del.onclick = () => { if (!confirm('Bu skill silinsin?')) return; S.skills = S.skills.filter(x => x.id !== sk.id); S.chats.forEach(c => { c.skillIds = (c.skillIds || []).filter(x => x !== sk.id); }); save(); renderSkills(); };
    row.append(toggle, del); card.appendChild(row); box.appendChild(card);
  });
}
if ($('#skillAdd')) $('#skillAdd').onclick = () => {
  const name = ($('#skillName').value || '').trim(), instructions = ($('#skillInstructions').value || '').trim();
  if (!name || !instructions) { toast('Skill adı və təlimatları daxil edin.'); return; }
  S.skills.push({ id: uid(), name: name.slice(0, 48), instructions: instructions.slice(0, 3000), created: Date.now() });
  $('#skillName').value = ''; $('#skillInstructions').value = ''; save(); renderSkills(); toast('Skill yaradıldı');
};

function renderPlugins() {
  const box = $('#pgList');
  if (!box) return;
  box.textContent = '';
  S.plugins.forEach(pg => {
    const card = v7Card(pg.name + (pg.enabled ? ' [AKTİV]' : ' [DEAKTİV]'), pg.desc, '');
    const bTog = document.createElement('button');
    bTog.className = 'b g';
    bTog.textContent = pg.enabled ? 'Deaktiv et' : 'Aktiv et';
    bTog.onclick = () => { pg.enabled = !pg.enabled; save(); renderPlugins(); };
    card.appendChild(bTog);
    box.appendChild(card);
  });
}

const _origRenderV7 = renderV7;
renderV7 = function() {
  _origRenderV7();
  renderWorkspaces();
  renderStudioGallery();
  renderMgmt();
  renderSkills();
};

if ($('#wsSwitch')) $('#wsSwitch').onclick = () => { S.activeWs = $('#wsSelect').value; const active = cur(); if (active && (active.ws || 'ws_default') !== S.activeWs) S.cur = null; save(); renderWorkspaces(); renderMgmt(); renderDrawer(); renderMsgs(); setTitle(); toast('İş sahəsi dəyişdirildi'); };
if ($('#wsAdd')) $('#wsAdd').onclick = () => {
  const nm = ($('#wsName').value || '').trim();
  if (!nm) return;
  const nw = { id: 'ws_' + uid(), name: nm, note: '' };
  S.workspaces.push(nw); S.activeWs = nw.id; S.cur = null; $('#wsName').value = ''; save(); renderWorkspaces(); renderMgmt(); renderDrawer(); renderMsgs(); setTitle();
};
if ($('#wsSaveNote')) $('#wsSaveNote').onclick = () => { currentWs().note = ($('#wsNote').value || '').trim().slice(0, 1500); save(); renderWorkspaces(); toast('Qeyd saxlanıldı'); };
if ($('#wsDel')) $('#wsDel').onclick = () => {
  if (S.workspaces.length <= 1) return;
  const removedId = currentWs().id;
  S.workspaces = S.workspaces.filter(w => w.id !== removedId);
  S.activeWs = S.workspaces[0].id;
  S.chats.forEach(c => { if ((c.ws || 'ws_default') === removedId) c.ws = S.activeWs; });
  if (cur() && (cur().ws || 'ws_default') !== S.activeWs) S.cur = null;
  save(); renderWorkspaces(); renderMgmt(); renderDrawer(); renderMsgs(); setTitle();
};

document.querySelectorAll('.sttab').forEach(btn => {
  btn.onclick = () => {
    activeStudioTab = btn.dataset.st || 'music';
    document.querySelectorAll('.sttab').forEach(x => { x.classList.toggle('on', x === btn); x.classList.toggle('g', x !== btn); });
  };
});
if ($('#stRun')) $('#stRun').onclick = runStudio;
if ($('#stToChat')) $('#stToChat').onclick = () => { if (!lastStudioText) return; view('chat'); $('#q').value = lastStudioText; $('#q').focus(); };
if ($('#stExport')) $('#stExport').onclick = () => {
  if (!lastStudioText) return;
  const wantsCsv = (($('#stExtra') && $('#stExtra').value) || '').toLowerCase().includes('csv');
  const ext = wantsCsv ? 'csv' : 'md';
  const bl = new Blob([lastStudioText], { type: (wantsCsv ? 'text/csv' : 'text/markdown') + ';charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = 'glairen-' + activeStudioTab + '.' + ext;
  document.body.appendChild(a); a.click(); a.remove();
};

if ($('#pmRefresh')) $('#pmRefresh').onclick = renderMgmt;
if ($('#pmClearExhausted')) $('#pmClearExhausted').onclick = () => {
  Object.keys(S.usage || {}).forEach(id => { if (S.usage[id]) S.usage[id].exhausted = false; });
  save(); renderMgmt(); toast('Kvota blokları açıldı');
};
if ($('#plFolderFilter')) $('#plFolderFilter').onchange = renderPromptLib;
if ($('#plSearch')) $('#plSearch').oninput = renderPromptLib;
if ($('#plAdd')) $('#plAdd').onclick = () => {
  const title = ($('#plTitle').value || '').trim(), body = ($('#plBody').value || '').trim(), folder = ($('#plFolder').value || 'Ümumi');
  if (!title || !body) return;
  S.promptLib.unshift({ id: uid(), title, folder, body });
  $('#plTitle').value = ''; $('#plBody').value = ''; save(); renderPromptLib();
};
if ($('#wfSave')) $('#wfSave').onclick = () => {
  const name = ($('#wfName').value || '').trim();
  const steps = ($('#wfSteps').value || '').split('\n').map(s => s.trim()).filter(Boolean);
  if (!name || !steps.length) return;
  S.workflows.push({ id: uid(), name, steps });
  $('#wfName').value = ''; $('#wfSteps').value = ''; save(); renderWorkflows(); toast('İş axını saxlanıldı');
};
if ($('#wfRun')) $('#wfRun').onclick = runWorkflow;
if ($('#bcExportFull')) $('#bcExportFull').onclick = () => {
  S.lastBackup = new Date().toLocaleString('az');
  const payload = { app: 'glairen', ver: VER, exportedAt: new Date().toISOString(), chats: S.chats, facts: S.facts, tpls: S.tpls, mem: S.mem || '', workspaces: S.workspaces, activeWs: S.activeWs, promptLib: S.promptLib, workflows: S.workflows, plugins: S.plugins, skills: S.skills || [], kgNodes: S.kgNodes, kgEdges: S.kgEdges, vaultDocs: S.vaultDocs || [], dailyTasks: S.dailyTasks || [], projects: S.projects || [], writingDrafts: S.writingDrafts || [], researchItems: S.researchItems || [], financeEntries: S.financeEntries || [], intelligencePrefs: S.intelligencePrefs || {localOnly:true,confirmExternal:true} };
  const bl = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = 'glairen-v1020-full-backup-' + today() + '.json';
  document.body.appendChild(a); a.click(); a.remove(); save(); renderMgmt();
};
if ($('#bcSealInfo')) $('#bcSealInfo').onclick = () => {
  toast(S.pin ? 'PIN şifrələməsi (AES-GCM) aktivdir' : 'PIN təyin edilməyib (Parametrlər → PIN kilidi)');
};
if ($('#bmRun')) $('#bmRun').onclick = async () => {
  const out = $('#bmOut'), pr = (($('#bmPrompt') && $('#bmPrompt').value) || '').trim();
  if (!pr) return;
  const pool = v7Ranked();
  if (!pool.length) { out.textContent = 'Benchmark üçün hazır provayder yoxdur.'; return; }
  out.textContent = 'Modellər ölçülür…';
  out.textContent = '';
  for (const item of pool.slice(0, 4)) {
    try {
      const r = await v7Call(item.id, 'Qısa və dəqiq cavab ver.', pr);
      out.appendChild(v7Card(item.name + ' (' + item.model + ')', r.text.slice(0, 350), r.elapsed + ' ms · ' + r.text.length + ' simvol'));
    } catch (e) {
      out.appendChild(v7Card(item.name + ' [XƏTA]', e.message, ''));
    }
  }
};
if ($('#pgAdd')) $('#pgAdd').onclick = () => {
  const name = ($('#pgName').value || '').trim(), desc = ($('#pgDesc').value || '').trim();
  if (!name) return;
  S.plugins.push({ id: uid(), name, desc: desc || 'Xüsusi plugin', enabled: true });
  $('#pgName').value = ''; $('#pgDesc').value = ''; save(); renderPlugins();
};

document.title = CONFIG.APP_NAME;
capture();
view('chat');
applyTheme();
applyLang();
lockCheck();
handleLaunch();
if ('serviceWorker' in navigator) {
  const regSW = () => {
  navigator.serviceWorker.register('glairen-sw.js', { scope: './' }).then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (nw) nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('✨ ' + tl('Yeni versiya hazırdır'), () => location.reload());
        }
      });
    });
  }).catch(() => {});
};
  if (document.readyState === 'complete') regSW(); else window.addEventListener('load', regSW);
}


/* =========================================================
   Glairen — Ultimate Upgrade (local-first)
   ========================================================= */
function uEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function uDownload(name, text, type='application/json') {
  const blob = new Blob([text], {type}), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function uDate(ts) { try { return new Date(ts || Date.now()).toLocaleDateString(); } catch(e) { return ''; } }
function uSeedChat(prompt) { newChat(); $('#q').value=prompt; $('#q').focus(); toast('Sorğu yeni söhbətə əlavə edildi. Göndərmək üçün düyməyə toxun.'); }
function uRenderSearch() {
  const out=$('#uSearchResults'); if(!out) return; out.textContent='';
  const q=($('#uSearch').value||'').trim().toLowerCase(), mode=$('#uSearchDate').value, now=Date.now();
  const hits=S.chats.filter(c=>{
    if(mode==='pinned'&&!c.pin) return false;
    if(mode!=='all'&&mode!=='pinned'&&now-(c.updated||0)>Number(mode)*86400000) return false;
    if(!q) return true;
    return (c.title||'').toLowerCase().includes(q)||(c.msgs||[]).some(m=>(m.t||'').toLowerCase().includes(q));
  }).sort((a,b)=>(b.pin?1:0)-(a.pin?1:0)||(b.updated||0)-(a.updated||0)).slice(0,100);
  if(!hits.length){out.textContent='Uyğun söhbət tapılmadı.';return;}
  hits.forEach(c=>{
    const card=document.createElement('article');card.className='v7result';
    const title=document.createElement('b');title.textContent=(c.pin?'📌 ':'')+(c.title||'Adsız söhbət');
    const snippet=(c.msgs||[]).slice(-3).map(m=>(m.r==='u'?'Siz: ':'AI: ')+(m.t||'')).join(' · ').slice(0,260);
    const p=document.createElement('p');p.textContent=snippet||'Mesaj yoxdur';
    const meta=document.createElement('small');meta.textContent=uDate(c.updated)+' · '+(c.msgs||[]).length+' mesaj';
    const actions=document.createElement('div');actions.className='v7actions';
    const open=document.createElement('button');open.className='b';open.textContent='Söhbəti aç';open.onclick=()=>openChat(c.id);
    const pin=document.createElement('button');pin.className='b g';pin.textContent=c.pin?'Sancağı götür':'Sancaqla';pin.onclick=()=>{c.pin=!c.pin;save();uRenderSearch();renderDrawer();};
    actions.append(open,pin);card.append(title,p,meta,actions);out.append(card);
  });
}
function uRenderVault() {
  const out=$('#uVaultList'); if(!out)return; out.textContent='';
  const q=($('#uVaultSearch').value||'').toLowerCase().trim();
  const docs=(S.vaultDocs||[]).filter(d=>!q||(d.title+' '+d.text).toLowerCase().includes(q));
  if(!docs.length){out.textContent='Bilik bazası boşdur. İlk sənədini əlavə et.';return;}
  docs.forEach(d=>{
    const card=document.createElement('article');card.className='v7result';
    const h=document.createElement('b');h.textContent=d.title;
    const p=document.createElement('p');p.textContent=d.text.slice(0,220)+(d.text.length>220?'…':'');
    const sm=document.createElement('small');sm.textContent=(d.type||'Mətn')+' · '+d.text.length.toLocaleString()+' simvol · '+uDate(d.added);
    const acts=document.createElement('div');acts.className='v7actions';
    const use=document.createElement('button');use.className='b';use.textContent='Söhbətdə istifadə et';use.onclick=()=>uSeedChat('Aşağıdakı şəxsi bilik sənədindən istifadə edərək sualıma cavab ver. Sənəddə olmayan faktları uydurma.\n\nSƏNƏD: '+d.title+'\n'+d.text.slice(0,18000)+'\n\nSUAL: ');
    const copy=document.createElement('button');copy.className='b g';copy.textContent='Mətni kopyala';copy.onclick=()=>{navigator.clipboard?.writeText(d.text).then(()=>toast('Mətn kopyalandı')).catch(()=>toast('Kopyalama mümkün olmadı'));};
    const del=document.createElement('button');del.className='b r';del.textContent='Sil';del.onclick=()=>{if(!confirm('Bu sənəd bilik bazasından silinsin?'))return;S.vaultDocs=S.vaultDocs.filter(x=>x.id!==d.id);save();uRenderVault();};
    acts.append(use,copy,del);card.append(h,p,sm,acts);out.append(card);
  });
}
async function uLoadPdf(file) {
  if(!window.pdfjsLib){
    await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';s.onload=resolve;s.onerror=()=>reject(new Error('PDF oxuma kitabxanası yüklənmədi. İnterneti yoxla və ya PDF mətnini TXT kimi əlavə et.'));document.head.append(s);});
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const data=await file.arrayBuffer(), pdf=await pdfjsLib.getDocument({data}).promise, pages=[];
  for(let i=1;i<=Math.min(pdf.numPages,50);i++){const page=await pdf.getPage(i),content=await page.getTextContent();pages.push(content.items.map(x=>x.str).join(' '));}
  return pages.join('\n\n').slice(0,100000);
}
async function uAddVault() {
  const f=$('#uVaultFile').files[0]; if(!f)return toast('Əvvəlcə fayl seç.');
  if(f.size>12*1024*1024)return toast('Fayl 12 MB-dan kiçik olmalıdır.');
  try{
    let text=''; const ext=(f.name.split('.').pop()||'').toLowerCase();
    if(ext==='pdf') text=await uLoadPdf(f);
    else if(['txt','md','csv','json'].includes(ext)) text=(await f.text()).slice(0,100000);
    else return toast('Bu format dəstəklənmir. TXT, MD, CSV, JSON və PDF istifadə et.');
    if(!text.trim())return toast('Fayldan oxuna bilən mətn çıxmadı.');
    if(S.vaultDocs.length>=30)return toast('Bilik bazasında maksimum 30 sənəd saxlamaq olar.');
    S.vaultDocs.unshift({id:uid(),title:($('#uVaultTitle').value||f.name).trim().slice(0,80),type:ext.toUpperCase(),text,added:Date.now()});
    $('#uVaultFile').value='';$('#uVaultTitle').value='';save();uRenderVault();toast('Sənəd lokal bilik bazasına əlavə edildi.');
  }catch(e){toast(e.message||'Fayl oxunmadı.');}
}
function uRenderTasks() {
  const out=$('#uTaskList');if(!out)return;out.textContent='';
  const tasks=(S.dailyTasks||[]).slice().sort((a,b)=>(a.done?1:0)-(b.done?1:0)||(a.date||'9999').localeCompare(b.date||'9999')||(a.created||0)-(b.created||0));
  if(!tasks.length){out.textContent='Hələ tapşırıq yoxdur.';return;}
  tasks.forEach(t=>{
    const card=document.createElement('article');card.className='v7result';
    const h=document.createElement('b');h.textContent=(t.done?'✓ ':'')+t.title;h.style.textDecoration=t.done?'line-through':'none';
    const p=document.createElement('p');p.textContent=(t.note||'')+(t.date?' · Son tarix: '+t.date:'');
    const sm=document.createElement('small');sm.textContent='Prioritet: '+({high:'Yüksək',normal:'Normal',low:'Aşağı'}[t.priority]||'Normal');
    const acts=document.createElement('div');acts.className='v7actions';
    const done=document.createElement('button');done.className='b g';done.textContent=t.done?'Tamamlanmayıb':'Tamamlandı';done.onclick=()=>{t.done=!t.done;save();uRenderTasks();};
    const del=document.createElement('button');del.className='b r';del.textContent='Sil';del.onclick=()=>{S.dailyTasks=S.dailyTasks.filter(x=>x.id!==t.id);save();uRenderTasks();};
    acts.append(done,del);card.append(h,p,sm,acts);out.append(card);
  });
}
function uAddTask(){const title=$('#uTaskTitle').value.trim();if(!title)return toast('Tapşırıq adını yaz.');if(S.dailyTasks.length>=300)return toast('Maksimum 300 tapşırıq saxlamaq olar.');S.dailyTasks.push({id:uid(),title,note:$('#uTaskNote').value.trim().slice(0,1000),priority:$('#uTaskPriority').value,date:$('#uTaskDate').value,done:false,created:Date.now()});$('#uTaskTitle').value='';$('#uTaskNote').value='';save();uRenderTasks();}
function uPrivacyRender(){
 const el=$('#uPrivacyInfo');if(!el)return;const chars=(S.chats||[]).reduce((n,c)=>n+(c.msgs||[]).length,0),docs=(S.vaultDocs||[]).length,tasks=(S.dailyTasks||[]).length;
 el.textContent='Saxlama: '+(window.__GMODE==='idb'?'IndexedDB':'localStorage ehtiyat rejimi')+' · Söhbət: '+S.chats.length+' · Mesaj: '+chars+' · Sənəd: '+docs+' · Tapşırıq: '+tasks+' · API açarları: '+Object.keys(S.keys||{}).filter(k=>S.keys[k]).length+' provayder';
}
function uOfflineRender(){const el=$('#uOfflineInfo');if(!el)return;const online=navigator.onLine?'İnternet bağlantısı var':'Offline rejimdəsən';const sw=('serviceWorker'in navigator)?'Service Worker dəstəyi var':'Service Worker dəstəyi yoxdur';let ctrl=navigator.serviceWorker&&navigator.serviceWorker.controller?'· aktiv':'· hələ aktiv deyil';el.textContent=online+' · '+sw+' '+ctrl+' · Lokal söhbət, tapşırıq və sənədlər cihazda əlçatandır. AI sorğuları internet tələb edir.';}
function renderUltimate(){
 uRenderSearch();uRenderVault();uRenderTasks();uPrivacyRender();uOfflineRender();
 const health=$('#uHealth');if(health)health.textContent='✓ Lokal yaddaş: '+(window.__GMODE==='idb'?'IndexedDB':'ehtiyat rejim')+' · ✓ Server tələb olunmur · '+(navigator.onLine?'Online':'Offline');
}
$('#uSearch').addEventListener('input',uRenderSearch);$('#uSearchDate').addEventListener('change',uRenderSearch);$('#uSearchClear').onclick=()=>{$('#uSearch').value='';$('#uSearchDate').value='all';uRenderSearch();};
$('#uVaultAdd').onclick=uAddVault;$('#uVaultSearch').addEventListener('input',uRenderVault);
$('#uTaskAdd').onclick=uAddTask;
$('#uTaskExport').onclick=()=>{const rows=[['title','note','priority','date','done'],...(S.dailyTasks||[]).map(t=>[t.title,t.note,t.priority,t.date,t.done?'yes':'no'])];const csv=rows.map(r=>r.map(v=>'"'+String(v||'').replace(/"/g,'""')+'"').join(',')).join('\n');uDownload('glairen-tasks.csv','\ufeff'+csv,'text/csv;charset=utf-8');};
$('#uTaskSuggest').onclick=()=>{const pending=S.dailyTasks.filter(t=>!t.done);if(!pending.length)return toast('Plan üçün əvvəlcə tapşırıq əlavə et.');uSeedChat('Bu tapşırıqlar üçün realistik gündəlik plan qur. Prioritetləri və son tarixləri nəzərə al, işləri bloklara böl, həddən artıq yükləmə.\n'+pending.map((t,i)=>(i+1)+'. '+t.title+' | '+t.priority+' | '+(t.date||'tarixsiz')+' | '+t.note).join('\n'));};
$('#uCodeRun').onclick=()=>{const code=$('#uCodeInput').value.trim();if(!code)return toast('Kod və ya tapşırığı daxil et.');const mode=$('#uCodeMode').value,lang=$('#uCodeLang').value||'müəyyən edilməyib';const prompts={review:'Kod baxışı apar: correctness, təhlükəsizlik, performans, maintainability. Riskləri prioritetləşdir və düzəldilmiş kodu ver.',debug:'Xətanın səbəbini müəyyən et. Əvvəl diaqnoz, sonra minimal düzəliş və test nümunəsi ver.',explain:'Kodu addım-addım izah et, əsas hissələri və mümkün riskləri göstər.',build:'Tələblərə uyğun işlək, aydın şərhli kod həlli yarat. Kənar fərziyyələri qeyd et.',test:'Bu kod üçün vahid testləri yarat; normal, sərhəd və səhv hallarını əhatə et.'};uSeedChat('Sən təcrübəli proqram mühəndisisən. Texnologiya: '+lang+'. '+prompts[mode]+'\n\nMƏNBƏ KOD / TAPŞIRIQ:\n'+code);};
$('#uQualityRun').onclick=async()=>{const prompt=$('#uQualityPrompt').value.trim();if(!prompt)return toast('Sınaq promptunu yaz.');if(!confirm('Bu sınaq mövcud AI provayderlərinə iki API sorğusu göndərəcək. Provayder hesabında ödəniş riski ola bilər. Davam edilsin?'))return;const pool=v7Ranked('text').slice(0,2);const out=$('#uQualityOut');out.textContent='';if(pool.length<2){out.textContent='İki işlək provayder tapılmadı. Settings bölməsində ən azı iki provayderi konfiqurasiya et.';return;}$('#uQualityRun').disabled=true;try{const results=await Promise.all(pool.map(x=>v7Call(x.id,'Tapşırığı dəqiq yerinə yetir. Cavabın sonunda qeyri-müəyyənliyi qeyd et.',prompt).then(r=>({...r,name:x.name})).catch(e=>({name:x.name,error:e.message}))));results.forEach(r=>{const card=document.createElement('article');card.className='v7result';const h=document.createElement('b');h.textContent=r.name+(r.elapsed?' · '+r.elapsed+' ms':'');const p=document.createElement('p');p.textContent=r.text||r.error;card.append(h,p);out.append(card);});}finally{$('#uQualityRun').disabled=false;}};
$('#uPrivacyExport').onclick=()=>$('#bk').click();
$('#uPrivacyKeys').onclick=()=>{if(!confirm('Bütün provayder API açarları bu cihazdan silinsin?'))return;S.keys={};S.kenc=null;save();uPrivacyRender();toast('API açarları silindi.');};
$('#uPrivacyErase').onclick=()=>{if(!confirm('Bütün lokal söhbətlər, sənədlər, tapşırıqlar və yaddaş faktları silinsin? Əvvəlcə yedək götürməyin tövsiyə olunur.'))return;S.chats=[];S.cur=null;S.vaultDocs=[];S.dailyTasks=[];S.facts=[];S.mem='';save();renderUltimate();renderDrawer();renderMsgs();toast('Seçilmiş şəxsi lokal məlumatlar silindi.');};
$('#uOfflinePrepare').onclick=async()=>{try{if(!('serviceWorker'in navigator))throw new Error('Service Worker bu brauzerdə dəstəklənmir.');const reg=await navigator.serviceWorker.ready;await reg.update();uOfflineRender();toast('Offline tətbiq faylları yoxlanıldı. İlk yükləmə üçün internet tələb olunur.');}catch(e){toast(e.message||'Offline hazırlığı mümkün olmadı.');}};
$('#uOfflineCheck').onclick=()=>{uOfflineRender();toast(navigator.onLine?'İnternet bağlantısı aktivdir.':'Hazırda offline rejimdəsən.');};
window.addEventListener('online',()=>{if(curView==='v4')uOfflineRender();});window.addEventListener('offline',()=>{if(curView==='v4')uOfflineRender();});


/* ---------- Glairen v10.3.0: Intelligence & Productivity ---------- */
function v103Card(title, body, actions=[]) {
  const el=document.createElement('article');el.className='v7result';
  const b=document.createElement('b');b.textContent=title;el.append(b);
  const p=document.createElement('p');p.textContent=body;el.append(p);
  if(actions.length){const row=document.createElement('div');row.className='v7actions';actions.forEach(a=>row.append(a));el.append(row);}
  return el;
}
function v103Btn(label, cls, fn){const b=document.createElement('button');b.className='b '+(cls||'g');b.textContent=label;b.onclick=fn;return b;}
function v103RenderProjects(){const out=$('#v103ProjectList');if(!out)return;out.replaceChildren();(S.projects||[]).slice().reverse().forEach(p=>{const card=v103Card(p.name,(p.description||'Təsvir yoxdur')+' · '+({active:'Aktiv',paused:'Dayandırılıb',done:'Tamamlanıb'}[p.status]||'Aktiv'));card.append(v103Btn('Statusu dəyiş','g',()=>{p.status=p.status==='active'?'paused':p.status==='paused'?'done':'active';save();v103RenderProjects();v103RenderCommand();}));card.append(v103Btn('Sil','r',()=>{if(!confirm('Layihə silinsin?'))return;S.projects=S.projects.filter(x=>x.id!==p.id);save();v103RenderProjects();v103RenderCommand();}));out.append(card);});if(!S.projects.length)out.textContent='Hələ layihə yoxdur.';}
function v103RenderWriting(){const out=$('#v103WritingList');if(!out)return;out.replaceChildren();(S.writingDrafts||[]).slice(-12).reverse().forEach(d=>{const card=v103Card(d.title,d.type+' · '+new Date(d.updated||d.created).toLocaleString());card.append(v103Btn('Aç','g',()=>{$('#v103WritingTitle').value=d.title;$('#v103WritingText').value=d.text;$('#v103WritingType').value=d.type;}));card.append(v103Btn('Sil','r',()=>{S.writingDrafts=S.writingDrafts.filter(x=>x.id!==d.id);save();v103RenderWriting();}));out.append(card);});}
function v103RenderResearch(){const out=$('#v103ResearchList');if(!out)return;out.replaceChildren();(S.researchItems||[]).slice().reverse().forEach(r=>{const card=v103Card(r.title,(r.url||'URL əlavə edilməyib')+'\n'+(r.note||''));if(r.url){const a=document.createElement('a');a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Mənbəni aç';card.append(a);}card.append(v103Btn('Sil','r',()=>{S.researchItems=S.researchItems.filter(x=>x.id!==r.id);save();v103RenderResearch();v103RenderCommand();}));out.append(card);});if(!S.researchItems.length)out.textContent='Hələ mənbə əlavə edilməyib.';}
function v103RenderFinance(){const out=$('#v103FinanceList'),sum=$('#v103FinanceSummary');if(!out||!sum)return;out.replaceChildren();const income=S.financeEntries.filter(x=>x.kind==='income').reduce((a,x)=>a+Number(x.amount),0),expense=S.financeEntries.filter(x=>x.kind==='expense').reduce((a,x)=>a+Number(x.amount),0);sum.textContent='Gəlir: '+income.toFixed(2)+' ₼ · Xərc: '+expense.toFixed(2)+' ₼ · Fərq: '+(income-expense).toFixed(2)+' ₼';S.financeEntries.slice().reverse().forEach(x=>{const card=v103Card((x.kind==='income'?'Gəlir +':'Xərc −')+Number(x.amount).toFixed(2)+' ₼',x.category+' · '+x.date+' · '+(x.note||''));card.append(v103Btn('Sil','r',()=>{S.financeEntries=S.financeEntries.filter(y=>y.id!==x.id);save();v103RenderFinance();v103RenderCommand();}));out.append(card);});}
function v103RenderCommand(){const el=$('#v103CommandStats');if(!el)return;el.replaceChildren();const items=[['Söhbət',S.chats.length],['Bilik sənədi',S.vaultDocs.length],['Tapşırıq',S.dailyTasks.length],['Layihə',S.projects.length],['Araşdırma mənbəyi',S.researchItems.length],['Maliyyə qeydi',S.financeEntries.length]];items.forEach(([k,v])=>{const d=document.createElement('div');d.className='v7result';const b=document.createElement('b');b.textContent=String(v);const p=document.createElement('p');p.textContent=k;d.append(b,p);el.append(d);});}
function v103RenderCore(){const el=$('#v103CoreInfo');if(!el)return;el.replaceChildren();const lines=['Yaddaş: '+(window.__GMODE==='idb'?'IndexedDB':'localStorage ehtiyat rejimi'),'Bağlantı: '+(navigator.onLine?'Online':'Offline'),'Aktiv AI provayder açarı: '+Object.values(S.keys||{}).filter(Boolean).length,'Yeni modulların məlumatı: lokal brauzer yaddaşı','Server hesabı: aktiv deyil'];lines.forEach(t=>el.append(v103Card('Sistem statusu',t)));$('#v103ConfirmExternal').checked=S.intelligencePrefs.confirmExternal!==false;}
$('#v103ProjectAdd').onclick=()=>{const name=$('#v103ProjectName').value.trim();if(!name)return toast('Layihə adını yaz.');if(S.projects.length>=200)return toast('Maksimum 200 layihə.');S.projects.push({id:uid(),name,description:$('#v103ProjectDesc').value.trim().slice(0,1000),status:$('#v103ProjectStatus').value,created:Date.now()});$('#v103ProjectName').value='';$('#v103ProjectDesc').value='';save();v103RenderProjects();v103RenderCommand();};
$('#v103WritingSave').onclick=()=>{const title=$('#v103WritingTitle').value.trim()||'Adsız qaralama',text=$('#v103WritingText').value;if(!text.trim())return toast('Qaralama mətni boşdur.');const type=$('#v103WritingType').value;let d=S.writingDrafts.find(x=>x.title===title&&x.type===type);if(d){d.text=text;d.updated=Date.now();}else S.writingDrafts.push({id:uid(),title,type,text,created:Date.now(),updated:Date.now()});S.writingDrafts=S.writingDrafts.slice(-200);save();v103RenderWriting();v103RenderCommand();toast('Qaralama saxlanıldı.');};
$('#v103WritingAI').onclick=()=>{const text=$('#v103WritingText').value.trim();if(!text)return toast('Əvvəlcə mətn yaz.');const type=$('#v103WritingType').value;uSeedChat('Sən peşəkar redaktorsan. Bu '+type+' mətnini məqsədinə uyğun təkmilləşdir. Mənanı və faktları uydurma, dəyişiklikləri aydın et.\n\n'+text);};
$('#v103WritingExport').onclick=()=>{const text=$('#v103WritingText').value;if(!text.trim())return toast('İxrac üçün mətn yoxdur.');uDownload((($('#v103WritingTitle').value||'glairen-draft').replace(/[^\w\-]+/g,'-').slice(0,50)||'glairen-draft')+'.txt',text,'text/plain;charset=utf-8');};
$('#v103ResearchAdd').onclick=()=>{const title=$('#v103ResearchTitle').value.trim(),url=$('#v103ResearchUrl').value.trim(),note=$('#v103ResearchNote').value.trim();if(!title||!note)return toast('Başlıq və qeyd daxil et.');if(url){try{const u=new URL(url);if(!['http:','https:'].includes(u.protocol))throw new Error();}catch(e){return toast('URL http:// və ya https:// ilə başlamalıdır.');}}S.researchItems.push({id:uid(),title,url,note,created:Date.now()});S.researchItems=S.researchItems.slice(-300);['v103ResearchTitle','v103ResearchUrl','v103ResearchNote'].forEach(id=>$('#'+id).value='');save();v103RenderResearch();v103RenderCommand();};
$('#v103ResearchBrief').onclick=()=>{const list=S.researchItems;if(!list.length)return toast('Əvvəlcə araşdırma mənbəyi əlavə et.');uSeedChat('Aşağıdakı araşdırma qeydləri əsasında plan hazırla. Fakt, ehtimal və yoxlanmalı iddiaları ayır; mənbələrin keyfiyyətini ayrıca qiymətləndir. Mənbələri özün təsdiqlənmiş kimi təqdim etmə.\n\n'+list.map((x,i)=>(i+1)+'. '+x.title+' | '+x.url+'\n'+x.note).join('\n\n'));};
$('#v103FinanceAdd').onclick=()=>{const amount=Number($('#v103FinanceAmount').value),category=$('#v103FinanceCategory').value.trim();if(!Number.isFinite(amount)||amount<=0||!category)return toast('Düzgün məbləğ və kateqoriya daxil et.');S.financeEntries.push({id:uid(),kind:$('#v103FinanceKind').value,amount:Number(amount.toFixed(2)),category,date:$('#v103FinanceDate').value||today(),note:$('#v103FinanceNote').value.trim()});S.financeEntries=S.financeEntries.slice(-2000);$('#v103FinanceAmount').value='';$('#v103FinanceCategory').value='';$('#v103FinanceNote').value='';save();v103RenderFinance();v103RenderCommand();};
$('#v103FinanceExport').onclick=()=>{const rows=[['type','amount_AZN','category','date','note'],...S.financeEntries.map(x=>[x.kind,x.amount,x.category,x.date,x.note])];const csv=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n');uDownload('glairen-finance.csv','\ufeff'+csv,'text/csv;charset=utf-8');};
let v103Recognition=null;
$('#v103VoiceStart').onclick=()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){$('#v103VoiceStatus').textContent='Bu brauzerdə nitq tanıma dəstəklənmir.';return;}try{v103Recognition=new SR();v103Recognition.lang=$('#v103VoiceLang').value;v103Recognition.continuous=true;v103Recognition.interimResults=true;v103Recognition.onresult=e=>{let final='';for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal)final+=e.results[i][0].transcript+' ';if(final)$('#v103VoiceText').value=($('#v103VoiceText').value+' '+final).trim();};v103Recognition.onerror=e=>$('#v103VoiceStatus').textContent='Nitq xətası: '+e.error;v103Recognition.onend=()=>$('#v103VoiceStatus').textContent='Dinləmə dayandı.';v103Recognition.start();$('#v103VoiceStatus').textContent='Dinləyir…';}catch(e){$('#v103VoiceStatus').textContent=e.message;}};
$('#v103VoiceStop').onclick=()=>{if(v103Recognition)v103Recognition.stop();};$('#v103VoiceClear').onclick=()=>{$('#v103VoiceText').value='';};$('#v103Speak').onclick=()=>{if(!('speechSynthesis'in window))return toast('Nitq sintezi dəstəklənmir.');const text=$('#v103VoiceText').value.trim();if(!text)return toast('Səsləndirmək üçün mətn yaz.');speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=$('#v103VoiceLang').value;speechSynthesis.speak(u);};
$('#v103CoreSave').onclick=()=>{S.intelligencePrefs={localOnly:true,confirmExternal:$('#v103ConfirmExternal').checked};save();v103RenderCore();toast('Lokal idarəetmə seçimləri saxlanıldı.');};
document.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>jumpToId(b.dataset.jump));
function renderV103(){v103RenderCommand();v103RenderProjects();v103RenderWriting();v103RenderResearch();v103RenderFinance();v103RenderCore();}
renderV103();
window.addEventListener('online',()=>{if($('#v103CoreInfo'))v103RenderCore();});window.addEventListener('offline',()=>{if($('#v103CoreInfo'))v103RenderCore();});


/* ---------- Glairen v11.0 Next Generation AI: local-first modules ---------- */
function v11el(id){return document.getElementById(id);}
function v11card(parent,title,desc){const d=document.createElement('div');d.className='v7result';const b=document.createElement('b');b.textContent=title;const p=document.createElement('p');p.textContent=desc;d.append(b,p);parent.append(d);}
function v11renderStats(){const el=v11el('v11Stats');if(!el)return;el.replaceChildren();[['Söhbətlər',S.chats.length],['Tapşırıqlar',S.dailyTasks.length],['Layihələr',S.projects.length],['Bilik qeydləri',S.vaultDocs.length],['AI provayder açarları',Object.values(S.keys||{}).filter(Boolean).length]].forEach(x=>v11card(el,x[0],String(x[1])));}
function v11renderRouter(){const el=v11el('v11RouterOut');if(!el)return;el.replaceChildren();let pool=[];try{pool=v7Ranked('text')||[];}catch(e){}if(!pool.length){v11card(el,'Router statusu','Bu tapşırıq üçün hazırda aktiv pulsuz provayder yoxdur. API Settings bölməsində mövcud pulsuz seçimləri yoxla.');return;}pool.forEach((item,i)=>v11card(el,(i+1)+'. '+item.name,item.model+' · '+(item.latency===null?'ölçülmüş gecikmə yoxdur':item.latency+' ms')+' · '+(item.success===null?'yeni provayder':item.success+'% uğur')+' · '+item.requests+' sorğu'));}
function v11renderReminders(){const el=v11el('v11AutoList');if(!el)return;el.replaceChildren();(S.v11Reminders||[]).slice().sort((a,b)=>a.at-b.at).forEach(r=>{const due=new Date(r.at).toLocaleString();const d=document.createElement('div');d.className='v7result';const b=document.createElement('b');b.textContent=r.title;const p=document.createElement('p');p.textContent=due+(r.done?' · Tamamlandı':'');const x=document.createElement('button');x.className='b g';x.textContent=r.done?'Sil':'Tamamla';x.onclick=()=>{if(r.done)S.v11Reminders=S.v11Reminders.filter(z=>z.id!==r.id);else r.done=true;save();v11renderReminders();};d.append(b,p,x);el.append(d);});}
function v11renderDashboard(){const el=v11el('v11DashOut');if(!el)return;el.replaceChildren();const w=S.v11Dashboard||{};[['chats','Söhbətlər',S.chats.length],['tasks','Açıq tapşırıqlar',S.dailyTasks.filter(x=>!x.done).length],['projects','Aktiv layihələr',S.projects.filter(x=>x.status==='active').length],['notes','Araşdırma qeydləri',S.researchItems.length]].forEach(([k,n,v])=>{if(w[k])v11card(el,n,String(v));});}
function v11init(){
 if(!v11el('v11Hub'))return;
 v11renderStats();v11renderRouter();v11renderReminders();v11renderDashboard();
 const mem=v11el('v11MemoryInfo');if(mem)mem.textContent='Düyün: '+(S.kgNodes||[]).length+' · Əlaqə: '+(S.kgEdges||[]).length;
 v11el('v11AgentPlan').onclick=()=>{const t=v11el('v11AgentTask').value.trim();if(!t)return toast('Tapşırığı yaz.');const out=v11el('v11AgentOut');out.textContent='';const steps=['Məqsəd və nəticəni dəqiqləşdir','Tapşırığı kiçik mərhələlərə böl','Mövcud lokal materialları yoxla','Hər mərhələ üçün nəticə və yoxlama meyarı təyin et','Yekun nəticəni nəzərdən keçir'];steps.forEach((s,i)=>v11card(out,'Mərhələ '+(i+1),s));out.dataset.task=t;};
 v11el('v11AgentRun').onclick=()=>{const t=v11el('v11AgentTask').value.trim();if(!t)return toast('Əvvəlcə tapşırığı yaz.');if(!confirm('Tapşırıq mövcud AI provayderinə göndəriləcək. Davam edilsin?'))return;uSeedChat('Agent Mode: aşağıdakı tapşırığı planlaşdır, mərhələlərə böl, hər mərhələnin nəticə meyarını yaz və sonra cavabında icra oluna bilən hissələri yerinə yetir. Xarici əməliyyat və ya məlumat göndərmə etmə; yalnız cavab hazırla.\\n\\n'+t);};
 v11el('v11NewChat').onclick=()=>newChat();
 v11el('v11RouterRefresh').onclick=v11renderRouter;
 v11el('v11ResearchGo').onclick=()=>{const q=v11el('v11ResearchQuery').value.trim();if(!q)return toast('Axtarış mövzusunu yaz.');window.open('https://www.google.com/search?q='+encodeURIComponent(q),'_blank','noopener,noreferrer');};
 v11el('v11AutoAdd').onclick=()=>{const title=v11el('v11AutoTitle').value.trim(),at=Date.parse(v11el('v11AutoAt').value);if(!title||!Number.isFinite(at)||at<Date.now())return toast('Gələcək tarix və xatırlatma adı daxil et.');if(S.v11Reminders.length>=100)return toast('Maksimum 100 xatırlatma.');S.v11Reminders.push({id:uid(),title,at,done:false,notified:false});v11el('v11AutoTitle').value='';save();v11renderReminders();};
 ['Chats','Tasks','Projects','Notes'].forEach(x=>{const el=v11el('v11W'+x);if(el)el.checked=S.v11Dashboard[x.toLowerCase()]!==false;});
 v11el('v11DashSave').onclick=()=>{S.v11Dashboard={chats:v11el('v11WChats').checked,tasks:v11el('v11WTasks').checked,projects:v11el('v11WProjects').checked,notes:v11el('v11WNotes').checked};save();v11renderDashboard();};
 v11el('v11SecurityRun').onclick=()=>{const el=v11el('v11SecurityOut');el.replaceChildren();const checks=[['HTTPS',location.protocol==='https:'||location.hostname==='localhost','İstehsal istifadəsində HTTPS tövsiyə olunur.'],['PIN kilidi',!!S.pin,'Tətbiq kilidi '+(S.pin?'aktivdir':'aktiv deyil')+'.'],['Şifrəli API açarları',!!S.kenc,'PIN ilə açar şifrələməsi '+(S.kenc?'qurulub':'qurulmayıb')+'.'],['Yedək',true,'Müntəzəm Backup Center ixracı et.'],['Xarici sorğu təsdiqi',S.intelligencePrefs.confirmExternal!==false,'AI provayderlərinə göndərilən məlumatı əvvəl yoxla.']];checks.forEach(([n,ok,d])=>v11card(el,(ok?'✓ ':'! ')+n,d));};
 v11el('v11VisualMake').onclick=()=>{const raw=v11el('v11VisualInput').value.trim();if(!raw)return toast('Mövzu daxil et.');const lines=raw.split(/\n|[,;]/).map(x=>x.trim()).filter(Boolean).slice(0,15);const safe=s=>s.replace(/[<>{}\[\]|]/g,' ').replace(/\s+/g,' ').slice(0,80);let code='mindmap\\n  root(('+safe(lines[0])+'))';lines.slice(1).forEach(x=>code+='\\n    '+safe(x));v11el('v11VisualOut').textContent=code;};
 v11el('v11VisualExport').onclick=()=>{const s=v11el('v11VisualOut').textContent;if(!s)return toast('Əvvəlcə xəritə yarat.');uDownload('glairen-mindmap.mmd',s,'text/plain;charset=utf-8');};
 const lessons={python:'Python: dəyişənlər məlumat saxlayır. Şərt blokları if/elif/else ilə qərar verir. Dövrlər for və while ilə təkrarlama yaradır.',ai:'Yaxşı prompt: məqsəd, kontekst, məhdudiyyət, çıxış formatı və yoxlama meyarı. Fakt uydurulmamasını ayrıca bildir.',security:'Unikal parol və parol meneceri istifadə et, iki mərhələli təsdiqi aktivləşdir, şübhəli linklərdə domeni yoxla, API açarlarını paylaşma.'};
 v11el('v11LessonStart').onclick=()=>{const key=v11el('v11Lesson').value;v11el('v11LessonOut').textContent=lessons[key];S.v11Learning[key]=(S.v11Learning[key]||0)+1;save();};
 v11el('v11SystemRun').onclick=()=>{const el=v11el('v11SystemOut');el.replaceChildren();const mem=performance&&performance.memory;[['Bağlantı',navigator.onLine?'Online':'Offline'],['Yaddaş qatı',window.__GMODE||'naməlum'],['Söhbət sayı',String(S.chats.length)],['LocalStorage',(()=>{try{localStorage.setItem('__g11test','1');localStorage.removeItem('__g11test');return 'Yazma/oxuma mümkündür';}catch(e){return 'Məhdud və ya əlçatmaz';}})()],['JS heap',mem?Math.round(mem.usedJSHeapSize/1048576)+' MB':'Brauzer ölçünü açıqlamır']].forEach(x=>v11card(el,x[0],x[1]));};
}
v11init();
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;(S.v11Reminders||[]).forEach(r=>{if(!r.done&&!r.notified&&r.at<=Date.now()){r.notified=true;save();if('Notification'in window&&Notification.permission==='granted')new Notification('Glairen xatırlatma',{body:r.title});else toast('Xatırlatma: '+r.title);}});});


/* ---------- v11.1 feature expansion: local-first, explicit-consent workflows ---------- */
(function v11Upgrade(){
  const $11 = id => document.getElementById(id);
  const el11 = (id, tag='div', cls='v7result') => { const n=document.createElement(tag); if(cls)n.className=cls; n.id=id; return n; };
  const safeText = (v, max=5000) => String(v??'').slice(0,max);
  const put = (id, text) => { const n=$11(id); if(n)n.textContent=text; };
  const list = (id, items) => { const n=$11(id); if(!n)return; n.replaceChildren(); (items||[]).forEach(x=>{const d=document.createElement('div');d.className='v7result';d.textContent=x;n.append(d);}); };
  const ensure = (k, fallback) => { if(S[k]===undefined || S[k]===null) S[k]=fallback; };
  ensure('v11LocalProfile',{url:'http://localhost:11434/v1',model:''});
  ensure('v11PersonalPrefs','');
  ensure('v11CreativePrompts',[]);
  ensure('v11Workflows',[]);
  ensure('v11CostEntries',[]);
  ensure('v11CostLimit',0);
  ensure('v11ResearchHistory',[]);
  ensure('v11AgentHistory',[]);
  ensure('v11MultiAgentHistory',[]);
  ensure('v11LocalProfile',{url:'http://localhost:11434/v1',model:''});
  const renderOS=()=> {
    const n=$11('v11OSStatus'); if(!n)return; n.replaceChildren();
    [['Modul sayı','20'],['Söhbətlər',String(S.chats.length)],['Lokal xatırlatmalar',String(S.v11Reminders.length)],['Yaddaş düyünləri',String(S.kgNodes.length)],['Workflow-lar',String(S.v11Workflows.length)]].forEach(([a,b])=>{const d=document.createElement('div');d.className='v7result';const x=document.createElement('b');x.textContent=a;const p=document.createElement('p');p.textContent=b;d.append(x,p);n.append(d);});
  };
  // 3. Task-aware router view; the app's existing ranked provider logic remains authoritative.
  const router=()=>{
    const selected=$11('v11RouterTask')?.value||'text', type=['image','transcribe'].includes(selected)?selected:'text', n=$11('v11RouterOut'); if(!n)return; n.replaceChildren();
    let pool=[]; try{pool=v7Ranked(type)||[];}catch(e){}
    if(!pool.length){const d=document.createElement('div');d.className='v7result';d.textContent='Bu tapşırıq növü üçün hazırda konfiqurasiya olunmuş pulsuz provayder tapılmadı.';n.append(d);return;}
    pool.forEach((item,i)=>{const d=document.createElement('div');d.className='v7result';const b=document.createElement('b');b.textContent=(i+1)+'. '+item.name;const p=document.createElement('p');p.textContent=item.model+' · '+(item.latency===null?'gecikmə ölçülməyib':item.latency+' ms')+' · '+(item.success===null?'yeni':item.success+'% uğur');d.append(b,p);n.append(d);});
  };
  if($11('v11RouterTask')){$11('v11RouterTask').onchange=router; $11('v11RouterRefresh').onclick=router; router();}
  // 4. Memory graph search is read-only and does not invent nodes or edges.
  if($11('v11MemorySearchBtn'))$11('v11MemorySearchBtn').onclick=()=>{
    const q=$11('v11MemorySearch').value.trim().toLocaleLowerCase(), n=$11('v11MemorySearchOut');n.replaceChildren();
    if(!q){toast('Axtarış sözü yaz.');return;}
    const hits=(S.kgNodes||[]).filter(x=>JSON.stringify(x).toLocaleLowerCase().includes(q)).slice(0,30);
    hits.forEach(x=>{const d=document.createElement('div');d.className='v7result';d.textContent=String(x.label||x.title||x.name||x.id||'Yaddaş düyünü');n.append(d);});
    if(!hits.length){const d=document.createElement('div');d.className='v7result';d.textContent='Uyğun yaddaş düyünü tapılmadı.';n.append(d);}
  };
  // 5. Research Browser history is a local query log; results remain in the external search page.
  const renderResearch=()=>list('v11ResearchSaved',(S.v11ResearchHistory||[]).slice().reverse().map(x=>new Date(x.at).toLocaleString()+' · '+x.query));
  if($11('v11ResearchSave'))$11('v11ResearchSave').onclick=()=>{
    const q=$11('v11ResearchQuery').value.trim();if(!q)return toast('Əvvəlcə axtarış mövzusu yaz.');
    S.v11ResearchHistory.push({query:q,at:Date.now()});S.v11ResearchHistory=S.v11ResearchHistory.slice(-100);save();renderResearch();toast('Axtarış qeydə alındı.');
  };
  // 6. Ask for notification permission only after the user presses a dedicated control.
  if($11('v11AutoAdd')){const b=document.createElement('button');b.className='b g';b.textContent='Bildiriş icazəsi';b.onclick=async()=>{if(!('Notification'in window))return toast('Bu brauzer bildirişləri dəstəkləmir.');const r=await Notification.requestPermission();toast('Bildiriş icazəsi: '+r);};$11('v11AutoAdd').parentNode.insertBefore(b,$11('v11AutoAdd').nextSibling);}
  // 7. Dashboard adds transparent local counters.
  const oldDash=$11('v11DashSave')?.onclick;
  if($11('v11DashSave'))$11('v11DashSave').onclick=()=>{if(oldDash)oldDash();v11renderDashboard();};
  // 8. Security Lab extends configuration checks; it does not claim to perform penetration testing.
  const oldSecurity=$11('v11SecurityRun')?.onclick;
  if($11('v11SecurityRun'))$11('v11SecurityRun').onclick=()=>{
    if(oldSecurity)oldSecurity();
    const n=$11('v11SecurityOut'); if(!n)return;
    const checks=[
      ['HTTPS / localhost',location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1','Production deployments should use HTTPS.'],
      ['CSP meta/header','A CSP policy should be configured by the host.','Check response headers; this browser-side view cannot verify server headers.'],
      ['Third-party scripts',Array.from(document.scripts).filter(s=>s.src&&new URL(s.src,location.href).origin!==location.origin).length+' external script(s)','Review each external script source and pin trusted versions.'],
      ['API key exposure',!!S.pin&&!!S.kenc?'Encrypted key store configured':'Review API key storage','Do not treat browser storage as a secure vault against same-origin script access.'],
      ['Backup readiness','Backup Center available','Create and periodically test a backup before upgrades.']
    ];
    checks.forEach(([a,b,c])=>{const d=document.createElement('div');d.className='v7result';const t=document.createElement('b');t.textContent=a;const p=document.createElement('p');p.textContent=b+' · '+c;d.append(t,p);n.append(d);});
  };
  // 10. Learning Academy progress is retained, with short knowledge checks.
  const lessonsMore={
    python:'Python-da list sıralı kolleksiyadır; dict açar-dəyər cütlərini saxlayır. Funksiyalar təkrar istifadə olunan məntiq bloklarıdır.',
    ai:'Promptda rol, məqsəd, kontekst, məhdudiyyət və gözlənilən formatı açıq yaz. Nəticəni etibarlı mənbə ilə yoxla.',
    security:'Güclü unikal parol, çoxmərhələli giriş, yenilənmiş proqram və ehtiyat nüsxə əsas müdafiə qatlarıdır.'
  };
  if($11('v11LessonStart')) {
    const prior=$11('v11LessonStart').onclick;
    $11('v11LessonStart').onclick=()=>{if(prior)prior();const key=$11('v11Lesson').value;const p=document.createElement('p');p.textContent=lessonsMore[key]||'';$11('v11LessonOut').append(p);};
  }
  // 12. System Intelligence reports browser capabilities without probing remote systems.
  const oldSystem=$11('v11SystemRun')?.onclick;
  if($11('v11SystemRun'))$11('v11SystemRun').onclick=()=>{
    if(oldSystem)oldSystem();
    const n=$11('v11SystemOut');if(!n)return;
    const details=[
      ['IndexedDB',!!window.indexedDB?'Dəstəklənir':'Dəstəklənmir'],
      ['Service Worker',!!navigator.serviceWorker?'Dəstəklənir':'Dəstəklənmir'],
      ['Web Crypto',!!(window.crypto&&crypto.subtle)?'Dəstəklənir':'Dəstəklənmir'],
      ['Yaddaş kvotası',navigator.storage&&navigator.storage.estimate?'Sorğu mümkündür':'API mövcud deyil']
    ];
    details.forEach(([a,b])=>{const d=document.createElement('div');d.className='v7result';d.textContent=a+': '+b;n.append(d);});
    if(navigator.storage&&navigator.storage.estimate)navigator.storage.estimate().then(x=>{const d=document.createElement('div');d.className='v7result';d.textContent='Təxmini istifadə: '+Math.round((x.usage||0)/1048576)+' MB / '+Math.round((x.quota||0)/1048576)+' MB';n.append(d);}).catch(()=>{});
  };
  // 13. AI OS overview.
  renderOS();
  // 14. Local AI connection profile. Only loopback URLs are accepted; test is read-only GET /models.
  const profile=S.v11LocalProfile||{};
  if($11('v11LocalUrl'))$11('v11LocalUrl').value=profile.url||'http://localhost:11434/v1';
  if($11('v11LocalModel'))$11('v11LocalModel').value=profile.model||'';
  if($11('v11LocalSave'))$11('v11LocalSave').onclick=()=>{
    const url=$11('v11LocalUrl').value.trim(),model=$11('v11LocalModel').value.trim();
    try{const u=new URL(url);if(!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||u.protocol!=='http:')throw Error();}catch(e){return toast('Yalnız http://localhost, 127.0.0.1 və ya ::1 ünvanı qəbul edilir.');}
    S.v11LocalProfile={url:url.replace(/\/+$/,''),model};save();toast('Lokal AI profili saxlanıldı.');
  };
  if($11('v11LocalTest'))$11('v11LocalTest').onclick=async()=>{
    const url=$11('v11LocalUrl').value.trim().replace(/\/+$/,'');
    try{const u=new URL(url);if(!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||u.protocol!=='http:')throw Error('Təhlükəsizlik üçün yalnız loopback ünvanı yoxlanır.');
      const r=await fetch(url+'/models',{method:'GET'});if(!r.ok)throw Error('HTTP '+r.status);const j=await r.json();put('v11LocalOut','Bağlantı uğurludur · '+((j.data||j.models||[]).length)+' model siyahıda.');}
    catch(e){put('v11LocalOut','Bağlantı alınmadı: '+e.message+' · CORS və lokal AI serverinin işlək olmasını yoxla.');}
  };
  if($11('v11LocalChat'))$11('v11LocalChat').onclick=async()=>{
    const url=$11('v11LocalUrl').value.trim().replace(/\/+$/,''),model=$11('v11LocalModel').value.trim(),prompt=$11('v11LocalPrompt').value.trim();
    if(!model||!prompt)return toast('Lokal model adını və promptu daxil et.');
    try{const u=new URL(url);if(!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||u.protocol!=='http:')throw Error('Yalnız loopback lokal AI ünvanı qəbul edilir.');
      put('v11LocalOut','Lokal model cavab hazırlayır…');
      const r=await fetch(url+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'user',content:prompt}],stream:false})});
      if(!r.ok)throw Error('HTTP '+r.status);const j=await r.json(),answer=j.choices?.[0]?.message?.content||j.message?.content||'Model cavabı boş qaytardı.';put('v11LocalOut',String(answer).slice(0,12000));
    }catch(e){put('v11LocalOut','Lokal AI sorğusu alınmadı: '+e.message+' · Lokal serverin OpenAI-uyğun /chat/completions endpoint-i və CORS icazəsini yoxla.');}
  };
  // 15. Personal Intelligence preferences are explicit user-authored notes.
  if($11('v11PersonalPrefs'))$11('v11PersonalPrefs').value=S.v11PersonalPrefs||'';
  if($11('v11PersonalSave'))$11('v11PersonalSave').onclick=()=>{S.v11PersonalPrefs=safeText($11('v11PersonalPrefs').value,4000);save();put('v11PersonalOut','Seçimlər bu cihazda saxlanıldı.');};
  if($11('v11PersonalClear'))$11('v11PersonalClear').onclick=()=>{S.v11PersonalPrefs='';$11('v11PersonalPrefs').value='';save();put('v11PersonalOut','Lokal seçim qeydləri təmizləndi.');};
  // 16. Multi-agent orchestration creates role prompts; each external run still needs user approval.
  if($11('v11MultiPlan'))$11('v11MultiPlan').onclick=()=>{
    const task=$11('v11MultiTask').value.trim();if(!task)return toast('Tapşırığı yaz.');
    const roles=[['Tədqiqatçı','Mövzunu hissələrə ayır, məlum və naməlum faktları fərqləndir, mənbə ehtiyacını göstər.'],['Yoxlayıcı','Məntiqi boşluqları, ziddiyyətləri və riskləri yoxla; təsdiqlənməmiş iddiaları işarələ.'],['Yekunlaşdırıcı','Əvvəlki iki rolun nəticəsini birləşdir və aydın, yoxlanıla bilən yekun hazırla.']];
    const out=$11('v11MultiOut');out.replaceChildren();roles.forEach(([a,b])=>{const d=document.createElement('div');d.className='v7result';const t=document.createElement('b');t.textContent=a;const p=document.createElement('p');p.textContent=b;d.append(t,p);out.append(d);});
    out.dataset.task=task;S.v11MultiAgentHistory.push({task,at:Date.now()});S.v11MultiAgentHistory=S.v11MultiAgentHistory.slice(-50);save();
  };
  if($11('v11MultiRun'))$11('v11MultiRun').onclick=()=>{
    const task=$11('v11MultiTask').value.trim();if(!task)return toast('Əvvəlcə tapşırığı yaz.');
    if(!confirm('Bu tapşırıq mövcud AI provayderinə göndəriləcək. Davam edilsin?'))return;
    uSeedChat('Multi-Agent Collaboration: tapşırığı üç müstəqil rol üzrə işləyib yekunlaşdır: (1) tədqiqatçı — mövzunu araşdır və qeyri-müəyyənlikləri göstər; (2) yoxlayıcı — iddiaları, məntiqi boşluqları və riskləri yoxla; (3) yekunlaşdırıcı — nəticələri birləşdir. Fakt uydurma, mənbəsiz iddianı işarələ, xarici əməliyyat etmə.\\n\\n'+task);
  };
  // 17. Code Studio performs static, non-executing inspection.
  if($11('v11CodeAnalyze'))$11('v11CodeAnalyze').onclick=()=>{
    const code=$11('v11CodeInput').value,lang=$11('v11CodeLang').value;if(!code.trim())return toast('Kod daxil et.');
    const lines=code.split(/\r?\n/),long=lines.filter(x=>x.length>160).length,trail=lines.filter(x=>/[ \t]+$/.test(x)).length;
    const braces=(code.match(/\{/g)||[]).length-(code.match(/\}/g)||[]).length;
    const out=['Dil: '+lang,'Sətir: '+lines.length,'Simvol: '+code.length,'160 simvoldan uzun sətirlər: '+long,'Sətir sonu boşluqları: '+trail,'Sadə { } balans fərqi: '+braces,'Qeyd: bu statik ilkin baxışdır; kod icra edilməyib və tam linter deyil.'];
    list('v11CodeOut',out);
  };
  if($11('v11CodeSave'))$11('v11CodeSave').onclick=()=>{const code=$11('v11CodeInput').value;if(!code.trim())return toast('İxrac üçün kod yoxdur.');uDownload('glairen-code.'+({javascript:'js',typescript:'ts',python:'py',html:'html',css:'css',json:'json'}[$11('v11CodeLang').value]||'txt'),code,'text/plain;charset=utf-8');};
  // 18. Creative prompt library.
  const renderCreative=()=>list('v11CreativeOut',(S.v11CreativePrompts||[]).slice().reverse().map((x,i)=>(i+1)+'. '+x.text));
  if($11('v11CreativeSave'))$11('v11CreativeSave').onclick=()=>{const text=$11('v11CreativePrompt').value.trim();if(!text)return toast('Prompt yaz.');S.v11CreativePrompts.push({text:safeText(text,3000),at:Date.now()});S.v11CreativePrompts=S.v11CreativePrompts.slice(-100);save();renderCreative();toast('Yaradıcı prompt saxlanıldı.');};
  // 19. Visual Workflow Engine stores editable declarative steps, never runs arbitrary code.
  if($11('v11WorkflowBuild'))$11('v11WorkflowBuild').onclick=()=>{
    const name=$11('v11WorkflowName').value.trim(),steps=$11('v11WorkflowSteps').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,30);
    if(!name||!steps.length)return toast('Ad və ən azı bir addım daxil et.');
    const wf={id:uid(),name,steps:steps.map((label,i)=>({id:i+1,type:i===0?'trigger':i===steps.length-1?'output':'action',label})),createdAt:Date.now()};
    S.v11Workflows.push(wf);S.v11Workflows=S.v11Workflows.slice(-100);save();list('v11WorkflowOut',wf.steps.map(x=>x.id+'. ['+x.type+'] '+x.label));renderOS();
  };
  if($11('v11WorkflowExport'))$11('v11WorkflowExport').onclick=()=>{if(!S.v11Workflows.length)return toast('İxrac üçün workflow yoxdur.');uDownload('glairen-workflows.json',JSON.stringify(S.v11Workflows,null,2),'application/json');};
  // 20. User-entered cost tracking; no provider billing APIs are queried.
  const renderCost=()=>{
    const n=$11('v11CostOut');if(!n)return;n.replaceChildren();
    const total=(S.v11CostEntries||[]).reduce((a,x)=>a+x.amount,0),limit=Number(S.v11CostLimit)||0;
    const sum=document.createElement('div');sum.className='v7result';sum.textContent='Qeydə alınmış cəm: '+total.toFixed(4)+' · Lokal limit: '+(limit?limit.toFixed(2):'təyin edilməyib');n.append(sum);
    (S.v11CostEntries||[]).slice().reverse().forEach(x=>{const d=document.createElement('div');d.className='v7result';d.textContent=x.provider+' · '+x.amount.toFixed(4)+' · '+new Date(x.at).toLocaleDateString();n.append(d);});
  };
  if($11('v11CostAdd'))$11('v11CostAdd').onclick=()=>{
    const provider=$11('v11CostProvider').value.trim(),amount=Number($11('v11CostAmount').value),limit=Number($11('v11CostLimit').value);
    if(!provider||!Number.isFinite(amount)||amount<0||!Number.isFinite(limit)||limit<0)return toast('Provayder, düzgün məbləğ və limit daxil et.');
    S.v11CostEntries.push({provider:safeText(provider,80),amount,at:Date.now()});S.v11CostEntries=S.v11CostEntries.slice(-500);S.v11CostLimit=limit;save();renderCost();$11('v11CostAmount').value='';
    if(limit&&S.v11CostEntries.reduce((a,x)=>a+x.amount,0)>limit)toast('Qeyd edilmiş məbləğ lokal limiti keçib.');
  };
  renderResearch();renderCreative();renderCost();
  document.querySelectorAll('[data-jump]').forEach(b=>{if(!b.dataset.v11JumpBound){b.dataset.v11JumpBound='1';b.addEventListener('click',()=>setTimeout(renderOS,0));}});
})();

/* ---------- v11.3.0 Modular Control Center: başlanğıc ---------- */
function jumpToId(id) {
  const scroll = el => setTimeout(() => el && el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 90);
  const el = document.getElementById(id);
  if (el && el.offsetParent !== null) { scroll(el); return; }
  for (const key of Object.keys(PAGES)) {
    const def = PAGES[key];
    if ((def.show || []).some(sel => { const n = document.querySelector(sel); return n && el && n.contains(el); })) { openPage(key); scroll(el); return; }
  }
  scroll(el);
}
(function initModular() {
  applyVersionLabels();
  document.querySelectorAll('main section.v7panel > h3').forEach(h => { h.textContent = h.textContent.replace(/^\d+\.\s+/, ''); });
  const fromHash = () => { const k = (location.hash.match(/^#\/([\w-]+)$/) || [])[1]; if (k && (k === 'center' || PAGES[k])) openPage(k); };
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();
