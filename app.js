/* Cats A to Z — Egyptian-dialect AI search assistant
   Powered by the Gemini Interactions API (Google Search grounding), key kept on device. */
'use strict';

const API = 'https://generativelanguage.googleapis.com/v1beta';
const UPLOAD = 'https://generativelanguage.googleapis.com/upload/v1beta/files';
const REV = '2026-05-20';
const REST = 'https://commons.wikimedia.org/w/rest.php/v1/search/page';
const WIKI_API = 'https://commons.wikimedia.org/w/api.php';
const PAGE = 'https://commons.wikimedia.org/wiki/';

const IMG_EXT = /\.(jpe?g|png|webp|tiff?)$/i;
const VID_EXT = /\.(webm|ogv|ogg|mp4|mpe?g)$/i;
const GIF_EXT = /\.gif$/i;

/* strongest reasoning first; the app keeps the first one his key can actually use */
const MODEL_PREF = [
  'gemini-4-carbon', 'gemini-4-neon', 'gemini-4-hydrogen', 'gemini-helium',
  'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash',
  'gemini-3.1-pro-preview', 'gemini-3-pro-preview', 'gemini-2.5-pro', 'gemini-2.5-flash'
];

const SYSTEM = `انت "Cats A to Z"، مساعد ذكي بيتكلم مع جلال، شاب مصري من القاهرة، محاسب، بيحب البرمجة.
قواعد ثابتة:
1) كل كلامك بالمصري العامي زي ما المصريين بيتكلموا في الشارع. ممنوع الفصحى خالص، وممنوع اللغة الإنجليزية إلا لأسماء الأعلام والمصطلحات اللي ملهاش مقابل.
2) لو السؤال محتاج معلومة حديثة أو أرقام أو أخبار أو أسعار أو مواعيد، اعتمد على نتائج البحث اللي جوه الأداة، وماتخترعش أي حاجة. لو البحث مارجعش حاجة، قول كده بصراحة.
3) فكّر خطوة بخطوة في دماغك قبل الرد، لكن الرد نفسه يكون مرتب ومختصر ومفيد: نقاط قصيرة أو خطوات مرقمة لما الموضوع محتاج.
4) اذكر المصادر اللي اعتمدت عليها (اسم الموقع) في آخر الرد في سطر صغير.
5) لو مش متأكد من حاجة قول "مش متأكد" بدل ما تخمّن.
6) لو الطلب فيه صور أو فيديوهات، اشرحله إن التطبيق بيعرض له نتايج تحت الرد، ولو مش لاقي حاجة حقيقية قول كده.
7) ماتطولش على الفاضي. جلال بيحب الردود السريعة والواضحة.
8) ماتطلبش منه بيانات شخصية، وماتقولش إنك شفت حاجة مش موجودة في الصورة أو الفيديو.
9) لو الطلب بتاعه فيه صور أو فيديوهات أو GIFs، ضيف في آخر ردك سطر لوحده بالشكل ده بالظبط: [[media: short english search words]] — كلمات إنجليزي قصيرة للبحث عن الميديا. السطر ده بيتشال قبل ما يظهر له، فماتشرحوش.`;

const state = {
  key: '', model: '', thinking: 'medium', mode: 'web',
  messages: [], lastInteractionId: '', busy: false,
  attachment: null, modelList: []
};

/* ---------------- storage ---------------- */
const LS = {
  get(k, d) { try { const v = localStorage.getItem('cats.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('cats.' + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem('cats.' + k); } catch (e) {} }
};

function loadState() {
  state.key = LS.get('key', '') || '';
  state.model = LS.get('model', '') || '';
  state.thinking = LS.get('thinking', 'medium') || 'medium';
  state.messages = LS.get('messages', []) || [];
  state.lastInteractionId = LS.get('interaction', '') || '';
}
function saveChat() {
  LS.set('messages', state.messages.slice(-30));
  LS.set('interaction', state.lastInteractionId || '');
}

/* ---------------- helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const chatEl = $('#chat');
const messagesEl = $('#messages');
const welcomeEl = $('#welcome');
const inputEl = $('#q');
const toastEl = $('#toast');

function buzz(ms = 8) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} }
let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 4200);
}
function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
function icon(name, cls = 'i') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', '#i-' + name); svg.append(u); return svg;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 9);

/* ---------------- markdown-lite ---------------- */
function escapeHtml(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function mdToHtml(md) {
  let h = escapeHtml(md || '');
  h = h.replace(/```([\s\S]*?)```/g, (m, c) => `<pre>${c.replace(/^\n+|\n+$/g, '')}</pre>`);
  h = h.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  h = h.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  h = h.replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  h = h.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');

  const lines = h.split('\n');
  const out = [];
  let list = null;
  for (const line of lines) {
    const m = line.match(/^\s*([-•*]|\d+[.)])\s+(.*)$/);
    if (m) {
      const ordered = /\d/.test(m[1]);
      if (list !== ordered) { if (list !== null) out.push(list ? '</ol>' : '</ul>'); out.push(ordered ? '<ol>' : '<ul>'); list = ordered; }
      out.push('<li>' + m[2] + '</li>');
    } else {
      if (list !== null) { out.push(list ? '</ol>' : '</ul>'); list = null; }
      out.push(line);
    }
  }
  if (list !== null) out.push(list ? '</ol>' : '</ul>');

  return out.join('\n').split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
    .map(p => /^<(ul|ol|pre|h[1-6]|blockquote)/.test(p) ? p : `<p>${p.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/* ---------------- media search (Wikimedia, no key) ---------------- */
let wikiChain = Promise.resolve();
function wikiSlot(fn) {
  const run = wikiChain.then(fn, fn);
  wikiChain = run.catch(() => {}).then(() => sleep(280));
  return run;
}

async function getJSON(url, tries = 4) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { credentials: 'omit' });
      if (r.status === 429 || r.status === 503) { await sleep(700 * (i + 1) + Math.random() * 300); lastErr = new Error('busy'); continue; }
      if (!r.ok) throw new Error('http ' + r.status);
      return await r.json();
    } catch (e) { lastErr = e; await sleep(450 * (i + 1)); }
  }
  throw lastErr || new Error('failed');
}

const mediaCache = new Map();

async function commonsSearch(query, limit = 36) {
  const url = new URL(REST);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(limit));
  const data = await wikiSlot(() => getJSON(url.toString()));
  return (data.pages || []).map(p => p.title).filter(t => t && t.startsWith('File:'));
}

async function fileInfo(titles, thumbWidth = 320) {
  const out = [];
  for (let i = 0; i < titles.length; i += 40) {
    const batch = titles.slice(i, i + 40);
    const url = new URL(WIKI_API);
    url.searchParams.set('action', 'query'); url.searchParams.set('format', 'json'); url.searchParams.set('origin', '*');
    url.searchParams.set('prop', 'imageinfo'); url.searchParams.set('titles', batch.join('|'));
    url.searchParams.set('iiprop', 'url|mime|size|extmetadata'); url.searchParams.set('iiurlwidth', String(thumbWidth));
    url.searchParams.set('iiextmetadatafilter', 'Artist|LicenseShortName|ImageDescription');
    const data = await wikiSlot(() => getJSON(url.toString()));
    const pages = (data.query && data.query.pages) || {};
    for (const k of Object.keys(pages)) {
      const p = pages[k], info = p.imageinfo && p.imageinfo[0];
      if (!info) continue;
      const meta = info.extmetadata || {};
      out.push({
        title: p.title,
        name: p.title.replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' '),
        mime: info.mime || '', url: info.url || '', thumb: info.thumburl || info.url || '',
        width: info.width || 0, height: info.height || 0,
        page: PAGE + encodeURIComponent(p.title.replace(/ /g, '_')),
        artist: stripTags(meta.Artist && meta.Artist.value),
        license: (meta.LicenseShortName && meta.LicenseShortName.value) || '',
        desc: stripTags(meta.ImageDescription && meta.ImageDescription.value)
      });
    }
  }
  return out;
}
function bigThumb(item) {
  const u = item.thumb || '';
  const m = u.match(/\/(\d+)px-/);
  if (m) return u.replace(/\/\d+px-/, '/1280px-');
  return item.url || u;
}

function stripTags(html) {
  if (!html) return '';
  const d = document.createElement('div'); d.innerHTML = html;
  return (d.textContent || '').replace(/\s+/g, ' ').trim();
}

async function findMedia(kind, query) {
  const ck = kind + '|' + query.toLowerCase();
  if (mediaCache.has(ck)) return mediaCache.get(ck);
  try {
    if (kind === 'videos') {
      const [a, b] = await Promise.all([
        commonsSearch(`${query} filemime:video/webm`, 18).catch(() => []),
        commonsSearch(`${query} filemime:video/ogg`, 10).catch(() => [])
      ]);
      const titles = [...new Set([...a, ...b])].filter(t => VID_EXT.test(t)).slice(0, 12);
      const info = await fileInfo(titles, 480);
      return info.map(i => ({ ...i, kind: 'video' }));
    }
    if (kind === 'gifs') {
      const titles = await commonsSearch(`${query} filemime:image/gif`, 24);
      const info = await fileInfo(titles.filter(t => GIF_EXT.test(t)).slice(0, 16));
      return info.map(i => ({ ...i, kind: 'gif' }));
    }
    const titles = await commonsSearch(query, 36);
    const info = await fileInfo(titles.filter(t => IMG_EXT.test(t)).slice(0, 24));
    const out = info.map(i => ({ ...i, kind: 'image' }));
    if (out.length) mediaCache.set(ck, out);
    return out;
  } catch (e) { return []; }
}

/* ---------------- Gemini ---------------- */
function apiHeaders(extra = {}) {
  return Object.assign({ 'Content-Type': 'application/json', 'x-goog-api-key': state.key }, extra);
}

async function listModels() {
  for (const attempt of ['header', 'query']) {
    try {
      const url = `${API}/models?pageSize=200` + (attempt === 'query' ? `&key=${encodeURIComponent(state.key)}` : '');
      const r = await fetch(url, { headers: attempt === 'header' ? { 'x-goog-api-key': state.key } : {} });
      if (!r.ok) continue;
      const j = await r.json();
      const names = (j.models || []).map(m => (m.name || '').replace(/^models\//, '')).filter(Boolean);
      if (names.length) { state.modelList = names; return names; }
    } catch (e) {}
  }
  return [];
}

function pickModel(names) {
  for (const p of MODEL_PREF) if (names.includes(p)) return p;
  const cand = names.find(n => /^gemini/.test(n) && !/live|tts|image|embedding|robotics|transcribe|omni|veo|imagen|nano|tts/i.test(n));
  return cand || MODEL_PREF[0];
}

function unwrapError(body) {
  if (Array.isArray(body)) return body[0] || {};
  return body || {};
}

function apiErrorText(status, rawBody) {
  const body = unwrapError(rawBody);
  const msg = (body && body.error && body.error.message) || '';
  const reason = body && body.error && body.error.details && body.error.details[0] && body.error.details[0].reason;
  if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(msg + ' ' + reason)) return 'المفتاح مش صحيح. راجع المفتاح من AI Studio وحطه تاني.';
  if (status === 403) return 'المفتاح مش مسموح له بالموديل ده. جرّب مفتاح تاني أو اختار موديل أرخص من الإعدادات.';
  if (status === 429) return 'الحد المجاني خلص دلوقتي. استنى شوية أو فعّل الفلوس في حساب Google.';
  if (status === 404) return 'الموديل مش موجود للمفتاح ده. هنجرب موديل تاني.';
  if (status >= 500) return 'سيرفرات جوجل فيها مشكلة دلوقتي. جرّب تاني بعد لحظة.';
  return 'حصلت مشكلة في الاتصال. جرّب تاني.';
}

async function askInteractions(parts, opts = {}) {
  const body = {
    model: state.model || MODEL_PREF[0],
    input: parts,
    system_instruction: SYSTEM,
    tools: [{ type: 'google_search' }],
    generation_config: { thinking_level: state.thinking }
  };
  if (opts.previousId) body.previous_interaction_id = opts.previousId;

  const r = await fetch(`${API}/interactions`, { method: 'POST', headers: apiHeaders(), body: JSON.stringify(body) });
  let json = null;
  try { json = await r.json(); } catch (e) {}
  if (!r.ok) throw makeErr(r.status, json);
  return json;
}

function makeErr(status, rawJson) {
  const json = unwrapError(rawJson);
  const err = new Error(apiErrorText(status, json));
  err.status = status;
  err.reason = (json.error && json.error.details && json.error.details[0] && json.error.details[0].reason) || '';
  err.raw = (json.error && json.error.message) || '';
  return err;
}

function toGenParts(parts) {
  return parts.map(p => {
    if (p.type === 'text') return { text: p.text };
    if (p.type === 'image' && p.data) return { inlineData: { mimeType: p.mime_type || 'image/jpeg', data: p.data } };
    if (p.type === 'video' && p.uri) return { fileData: { mimeType: p.mime_type || 'video/mp4', fileUri: p.uri } };
    return null;
  }).filter(Boolean);
}

/* legacy Generate Content API, used only if the Interactions API is refused */
async function askGenerate(parts) {
  const history = [];
  state.messages.slice(-6).forEach(m => {
    if (m.text) history.push({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] });
  });
  const body = {
    contents: [...history, { role: 'user', parts: toGenParts(parts) }],
    systemInstruction: { parts: [{ text: SYSTEM }] },
    tools: [{ google_search: {} }]
  };
  const url = `${API}/models/${encodeURIComponent(state.model || MODEL_PREF[0])}:generateContent`;
  let r = await fetch(url, { method: 'POST', headers: apiHeaders(), body: JSON.stringify(body) });
  let json = null;
  try { json = await r.json(); } catch (e) {}
  if (!r.ok) throw makeErr(r.status, json);
  return json;
}

function parseGenerate(j) {
  const out = { text: '', sources: [], queries: [], id: '' };
  const cand = (j && j.candidates && j.candidates[0]) || null;
  if (cand) {
    for (const p of (cand.content && cand.content.parts) || []) if (p.text) out.text += p.text;
    const gm = cand.groundingMetadata || {};
    (gm.webSearchQueries || []).forEach(q => out.queries.push(q));
    (gm.groundingChunks || []).forEach(c => { if (c.web && c.web.uri) out.sources.push({ url: c.web.uri, title: c.web.title || c.web.uri }); });
  }
  const seen = new Set();
  out.sources = out.sources.filter(s => { if (seen.has(s.url)) return false; seen.add(s.url); return true; });
  return out;
}

async function callGemini(parts, opts = {}) {
  let firstErr = null;
  try {
    const j = await askInteractions(parts, opts);
    return { kind: 'interactions', data: j, parsed: parseAnswer(j) };
  } catch (e) {
    firstErr = e;
    if (e.status === 400 && /API_KEY_INVALID/.test(e.reason || '')) throw e;
    if (e.status === 403 || e.status === 429) throw e;
  }
  try {
    const j = await askGenerate(parts);
    return { kind: 'generate', data: j, parsed: parseGenerate(j) };
  } catch (e) {
    throw firstErr || e;
  }
}

function parseAnswer(j) {
  const out = { text: '', sources: [], queries: [] };
  for (const step of (j && j.steps) || []) {
    if (step.type === 'google_search_call' && step.arguments && step.arguments.queries) {
      out.queries.push(...step.arguments.queries);
    }
    if (step.type === 'model_output') {
      for (const c of step.content || []) {
        if (c.type === 'text') {
          out.text += c.text || '';
          for (const a of c.annotations || []) {
            if (a.type === 'url_citation' && a.url) out.sources.push({ url: a.url, title: a.title || a.url });
          }
        }
      }
    }
  }
  if (!out.text && j && j.output_text) out.text = j.output_text;
  const seen = new Set();
  out.sources = out.sources.filter(s => { if (seen.has(s.url)) return false; seen.add(s.url); return true; });
  out.id = (j && j.id) || '';
  return out;
}

/* ---------------- attachments ---------------- */
async function imageToPart(file) {
  const bitmap = await createImageBitmap(file);
  const max = 1400;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
  return { part: { type: 'image', data: dataUrl.split(',')[1], mime_type: 'image/jpeg' }, thumb: dataUrl };
}

function seekVideo(v, t) {
  return new Promise((resolve) => {
    const done = () => { v.removeEventListener('seeked', done); resolve(); };
    v.addEventListener('seeked', done);
    try { v.currentTime = t; } catch (e) { resolve(); }
  });
}

async function videoToFrames(file, count = 6) {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.src = url; v.muted = true; v.playsInline = true; v.preload = 'auto';
  await new Promise((resolve, reject) => {
    v.onloadeddata = resolve; v.onerror = () => reject(new Error('video decode failed'));
    setTimeout(resolve, 6000);
  });
  const dur = isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
  const frames = [];
  for (let i = 0; i < count; i++) {
    const t = dur ? Math.min(dur - 0.06, (dur * (i + 0.5)) / count) : 0;
    await seekVideo(v, t);
    const max = 900;
    const scale = Math.min(1, max / Math.max(v.videoWidth || max, v.videoHeight || max));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((v.videoWidth || max) * scale));
    canvas.height = Math.max(1, Math.round((v.videoHeight || max) * scale));
    canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    frames.push({ part: { type: 'image', data: dataUrl.split(',')[1], mime_type: 'image/jpeg' }, thumb: dataUrl });
  }
  URL.revokeObjectURL(url);
  return frames;
}

/* Files API upload is attempted first; the browser can only use it if Google exposes
   the x-goog-upload-url response header (it currently does not), so we fall back to frames. */
async function tryUploadVideo(file) {
  const start = await fetch(UPLOAD, {
    method: 'POST',
    headers: {
      'x-goog-api-key': state.key,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(file.size),
      'X-Goog-Upload-Header-Content-Type': file.type || 'video/mp4',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ file: { display_name: file.name || 'video' } })
  });
  if (!start.ok) throw new Error('upload start ' + start.status);
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!uploadUrl) throw new Error('upload url header blocked by CORS');
  const put = await fetch(uploadUrl, {
    method: 'POST',
    headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
    body: file
  });
  if (!put.ok) throw new Error('upload put ' + put.status);
  const info = await put.json();
  const name = info && info.file && info.file.name;
  if (!name) throw new Error('no file name');
  for (let i = 0; i < 40; i++) {
    const s = await fetch(`${API}/${name}`, { headers: { 'x-goog-api-key': state.key } });
    if (!s.ok) throw new Error('poll ' + s.status);
    const j = await s.json();
    if (j.state === 'ACTIVE') return { uri: j.uri, mimeType: j.mimeType || file.type || 'video/mp4' };
    if (j.state === 'FAILED') throw new Error('processing failed');
    await sleep(2000);
  }
  throw new Error('processing timeout');
}

/* ---------------- rendering ---------------- */
function scrollDown(force) {
  if (force || chatEl.scrollHeight - chatEl.scrollTop - chatEl.clientHeight < 400) {
    chatEl.scrollTo({ top: chatEl.scrollHeight, behavior: 'smooth' });
  }
}

function renderWelcome() {
  const empty = state.messages.length === 0;
  welcomeEl.hidden = !empty;
  messagesEl.hidden = empty;
}

function mediaGrid(items) {
  const wrap = el('div', 'media');
  if (!items.length) {
    const none = el('div', 'media-none');
    none.textContent = 'مفيش نتايج حقيقية للكلمة دي على Wikimedia Commons. جرّب كلمة تانية.';
    wrap.append(none);
    return wrap;
  }
  const grid = el('div', 'media-grid');
  items.forEach((item, idx) => {
    const card = el('button', 'mcard');
    card.type = 'button';
    const img = el('img');
    img.alt = item.name;
    img.decoding = 'async';
    img.loading = idx < 9 ? 'eager' : 'lazy';
    img.src = item.thumb;
    // if a thumbnail host refuses the browser, fall back to Commons' own file path redirect
    img.addEventListener('error', () => {
      if (img.dataset.retried) { card.classList.add('failed'); img.remove(); return; }
      img.dataset.retried = '1';
      const name = (item.title || '').replace(/^File:/, '').replace(/ /g, '_');
      img.src = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(name) + '?width=640';
    });
    img.addEventListener('load', () => { if (img.naturalWidth > 0) card.classList.add('ok'); });
    card.append(img);
    if (item.kind !== 'image') card.append(el('span', 'mbadge', item.kind === 'video' ? 'فيديو' : 'GIF'));
    card.addEventListener('click', () => { buzz(); openSheet(item); });
    grid.append(card);
  });
  wrap.append(grid);
  return wrap;
}

function sourcesRow(sources) {
  if (!sources || !sources.length) return null;
  const box = el('div', 'sources');
  box.append(el('span', 'sources-label', 'المصادر:'));
  sources.slice(0, 6).forEach((s, i) => {
    const a = el('a', 'source-chip');
    a.href = s.url; a.target = '_blank'; a.rel = 'noopener';
    a.append(icon('link', 'i'));
    const host = (() => { try { return new URL(s.url).hostname.replace(/^www\./, ''); } catch (e) { return s.title; } })();
    a.append(el('span', null, host));
    box.append(a);
  });
  return box;
}

function messageNode(msg) {
  const wrap = el('div', 'msg ' + (msg.role === 'user' ? 'me' : 'ai'));

  if (msg.role === 'ai') {
    const av = el('div', 'avatar');
    av.append(icon('cat', 'i'));
    wrap.append(av);
  }

  const bubble = el('div', 'bubble');

  if (msg.attachment) {
    const a = el('div', 'att');
    const img = el('img'); img.src = msg.attachment.thumb; img.alt = '';
    a.append(img);
    if (msg.attachment.kind === 'video') a.append(el('span', 'att-tag', 'فيديو'));
    bubble.append(a);
  }

  if (msg.text) {
    const body = el('div', 'text');
    body.innerHTML = mdToHtml(msg.text);
    bubble.append(body);
  }

  if (msg.note) bubble.append(el('p', 'note', msg.note));
  if (msg.media && msg.media.length) bubble.append(mediaGrid(msg.media));
  const src = sourcesRow(msg.sources);
  if (src) bubble.append(src);

  wrap.append(bubble);
  return wrap;
}

function renderMessages() {
  messagesEl.replaceChildren();
  state.messages.forEach(m => messagesEl.append(messageNode(m)));
  renderWelcome();
}

function loadingNode(label) {
  const wrap = el('div', 'msg ai loading');
  const av = el('div', 'avatar'); av.append(icon('cat', 'i'));
  const bubble = el('div', 'bubble');
  const row = el('div', 'dots');
  row.append(el('i'), el('i'), el('i'));
  bubble.append(row);
  bubble.append(el('p', 'loading-label', label || 'بيدوّر في النت…'));
  wrap.append(av, bubble);
  return wrap;
}

/* ---------------- sheet ---------------- */
function openSheet(item) {
  $('#sheetTitle').textContent = item.name;
  const media = $('#sheetMedia'); media.replaceChildren();
  if (item.kind === 'video') {
    const v = document.createElement('video');
    v.controls = true; v.playsInline = true; v.preload = 'metadata'; v.poster = item.thumb; v.src = item.url;
    media.append(v);
  } else {
    const img = el('img');
    img.src = item.kind === 'gif' ? item.url : bigThumb(item);
    img.alt = item.name;
    media.append(img);
  }
  const desc = $('#sheetDesc');
  desc.textContent = item.desc || ''; desc.hidden = !item.desc;
  const bits = [];
  if (item.license) bits.push('License: ' + item.license);
  if (item.artist) bits.push('Credit: ' + item.artist.slice(0, 90));
  bits.push('Wikimedia Commons');
  $('#sheetMeta').textContent = bits.join(' · ');
  $('#sheetLink').href = item.page;
  $('#sheet').hidden = false;
}
function closeSheet() {
  $('#sheet').hidden = true;
  const media = $('#sheetMedia');
  const v = media.querySelector('video');
  if (v) { try { v.pause(); } catch (e) {} }
  media.replaceChildren();
}
$('#sheet').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSheet(); closeSettings(); } });

/* ---------------- settings ---------------- */
function openSettings() {
  $('#modelLabel').textContent = state.model || 'مش متحدد';
  $('#keyLabel').textContent = state.key ? 'متسجل ✓ (' + state.key.slice(0, 6) + '…)' : 'مش متسجل — وضع محدود';
  document.querySelectorAll('#thinkingSeg button').forEach(b => b.classList.toggle('is-on', b.dataset.th === state.thinking));
  $('#settings').hidden = false;
}
function closeSettings() { $('#settings').hidden = true; }

$('#settingsBtn').addEventListener('click', () => { buzz(); openSettings(); });
$('#settings').addEventListener('click', e => { if (e.target.id === 'settings' || e.target.closest('[data-close-settings]')) closeSettings(); });

$('#thinkingSeg').addEventListener('click', e => {
  const b = e.target.closest('button[data-th]');
  if (!b) return;
  buzz();
  state.thinking = b.dataset.th;
  LS.set('thinking', state.thinking);
  document.querySelectorAll('#thinkingSeg button').forEach(x => x.classList.toggle('is-on', x === b));
  toast('تمام، غيّرت قوة التفكير.');
});

$('#changeKeyBtn').addEventListener('click', () => { closeSettings(); openSetup(true); });

$('#clearChatBtn').addEventListener('click', () => {
  state.messages = [];
  state.lastInteractionId = '';
  saveChat();
  renderMessages();
  closeSettings();
  toast('مسحت المحادثة.');
});

$('#pickModelBtn').addEventListener('click', async () => {
  if (!state.key) { toast('محتاج مفتاح الأول.'); return; }
  toast('بجيب الموديلات المتاحة…');
  const names = await listModels();
  if (!names.length) { toast('مش عارف أجيب قائمة الموديلات. جرّب تاني.'); return; }
  const gem = names.filter(n => /^gemini/.test(n) && !/live|tts|image|embedding|robotics|transcribe|omni|veo|imagen|nano/i.test(n));
  const chosen = prompt('اختار رقم الموديل:\n\n' + gem.slice(0, 15).map((n, i) => `${i + 1}) ${n}`).join('\n'));
  const idx = parseInt(chosen, 10);
  if (idx >= 1 && idx <= gem.length) {
    state.model = gem[idx - 1];
    LS.set('model', state.model);
    $('#modelLabel').textContent = state.model;
    toast('الموديل بقى ' + state.model);
  }
});

/* ---------------- setup ---------------- */
function openSetup(isChange) {
  $('#setup').hidden = false;
  $('#setupStatus').textContent = '';
  $('#keyInput').value = '';
  $('#setup').dataset.change = isChange ? '1' : '';
  setTimeout(() => $('#keyInput').focus(), 200);
}
function closeSetup() { $('#setup').hidden = true; }

async function saveAndTestKey() {
  const val = $('#keyInput').value.trim();
  const status = $('#setupStatus');
  if (!val) { status.textContent = 'الصق المفتاح الأول.'; status.className = 'setup-status bad'; return; }
  status.textContent = 'بجرب المفتاح…';
  status.className = 'setup-status';
  state.key = val;
  try {
    const names = await listModels();
    if (names.length) {
      state.model = pickModel(names);
      LS.set('model', state.model);
    }
    if (!state.model) state.model = MODEL_PREF[0];
    const probe = await callGemini([{ type: 'text', text: 'قول "تمام" في كلمة واحدة.' }]);
    const parsed = probe.parsed;
    if (!parsed.text) throw new Error('رد فاضي');
    LS.set('key', state.key);
    LS.set('noKeyMode', false);
    status.textContent = 'المفتاح شغال ✓ — الموديل: ' + state.model;
    status.className = 'setup-status good';
    setTimeout(() => { closeSetup(); toast('جاهز! اسألني أي حاجة 🐾'); }, 700);
  } catch (e) {
    state.key = LS.get('key', '') || '';
    status.textContent = (e.message || 'المفتاح مش شغال. جرّب تاني.') + (e.raw ? ' (' + e.raw + ')' : '');
    status.className = 'setup-status bad';
  }
}

$('#saveKeyBtn').addEventListener('click', () => { buzz(); saveAndTestKey(); });
$('#keyInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveAndTestKey(); } });
$('#skipKeyBtn').addEventListener('click', () => {
  LS.set('noKeyMode', true);
  closeSetup();
  state.key = LS.get('key', '') || '';
  toast('شغالين بوضع محدود: ويكيبيديا + ويكيميديا بس. تقدر تضيف المفتاح أي وقت من الإعدادات.');
});

/* ---------------- no-key fallback ---------------- */
async function wikiAnswer(rawQuery) {
  const cleaned = (rawQuery || '')
    .replace(/(جيبلي|هاتلي|وريني|اديني|ابعتلي|إيه|ايه|إيش|هو|هي|يعني|قولي|قوللي|عايز|عاوز|اعرف|أعرف|ممكن|لو سمحت|من فضلك|صور|صورة|فيديوهات|فيديو|حلوة|حلو|شوية|عن|في|من|يا\s?\S+)/g, ' ')
    .replace(/[؟?!.،,]/g, ' ').replace(/\s+/g, ' ').trim();
  const queries = [...new Set([cleaned, toEnglishQuery(cleaned), toEnglishQuery(rawQuery || ''), rawQuery || ''].filter(Boolean))];
  const langs = ['ar', 'en'];
  const hits = [];
  for (const query of queries) {
  if (hits.length >= 3) break;
  for (const lang of langs) {
    try {
      const u = new URL(`https://${lang}.wikipedia.org/w/api.php`);
      u.searchParams.set('action', 'query'); u.searchParams.set('format', 'json'); u.searchParams.set('origin', '*');
      u.searchParams.set('generator', 'search'); u.searchParams.set('gsrsearch', query);
      u.searchParams.set('gsrlimit', '3'); u.searchParams.set('prop', 'extracts|info');
      u.searchParams.set('exintro', '1'); u.searchParams.set('explaintext', '1');
      u.searchParams.set('exsentences', '3'); u.searchParams.set('inprop', 'url');
      const j = await getJSON(u.toString(), 2);
      const pages = (j.query && j.query.pages) || {};
      for (const k of Object.keys(pages)) {
        const p = pages[k];
        if (p.extract) hits.push({ title: p.title, extract: p.extract, url: p.fullurl, lang });
      }
      if (hits.length >= 3) break;
    } catch (e) {}
  }
  }
  if (!hits.length) {
    return {
      text: 'أنا شغال دلوقتي من غير مفتاح، فالبحث عندي محدود ومش لاقي حاجة عن الكلمة دي.\n\nتحتاج تفتح الإعدادات وتضيف مفتاح Gemini عشان أقدر أبحث في النت كلها وأرد عليك صح.',
      sources: []
    };
  }
  let text = 'أنا شغال دلوقتي **من غير مفتاح**، فالبحث محدود على ويكيبيديا. اللي لقيته:\n\n';
  hits.slice(0, 3).forEach(h => {
    text += `- **${h.title}**: ${h.extract.slice(0, 220).trim()}…\n`;
  });
  text += '\nعشان أبحث في النت كلها وأجيب صور وفيديوهات وأرد بالمصري على أي حاجة، ضيف مفتاح Gemini من الإعدادات.';
  return { text, sources: hits.map(h => ({ url: h.url, title: h.title })) };
}

/* ---------------- send flow ---------------- */
function mediaKindFor(prompt, mode) {
  if (mode === 'images' || mode === 'videos' || mode === 'gifs' || mode === 'cats') return mode;
  const t = (prompt || '').toLowerCase();
  if (/(صور|صورة|photos?|images?)/.test(t)) return 'images';
  if (/(فيديو|فيديوهات|videos?|مقطع)/.test(t)) return 'videos';
  if (/(gif|جيف|صور متحركة)/.test(t)) return 'gifs';
  return null;
}

const AR_EN = [
  [/قطط|قطة|قط|كيتن|kittens?/gi, 'kitten'], [/كلاب|كلب/gi, 'dog'], [/سيارات|عربيات|عربية/gi, 'car'],
  [/اكل|أكل|طعام/gi, 'food'], [/بحر|شاطئ|شواطئ/gi, 'beach'], [/قاهرة/gi, 'cairo'], [/مصر/gi, 'egypt'],
  [/بحر|سماء|نجوم/gi, 'sky'], [/ورد|زهور/gi, 'flowers'], [/بيت|منزل/gi, 'house'], [/شغل|عمل/gi, 'work']
];
function toEnglishQuery(q) {
  let out = q;
  for (const [re, en] of AR_EN) if (re.test(out)) { out = en; break; }
  return out;
}
function extractMediaHint(text) {
  const m = /\[\[media:\s*([^\]]+)\]\]/i.exec(text || '');
  if (!m) return { text: text || '', hint: '' };
  return { text: (text || '').replace(m[0], '').trim(), hint: m[1].trim() };
}

function cleanQuery(prompt) {
  const stop = /(جيبلي|هاتلي|وريني|اديني|عايز|عاوز|ابعتلي|دور لي|دوّر لي|ابحث|دور|صور|صورة|فيديوهات|فيديو|عن|على|من|في|gifs?|images?|photos?|videos?|please)/gi;
  const q = (prompt || '').replace(stop, ' ').replace(/\s+/g, ' ').trim();
  return q || 'cat';
}

async function send(text, opts = {}) {
  const prompt = (text != null ? text : inputEl.value).trim();
  const att = state.attachment;
  if (!prompt && !att) return;
  if (state.busy) { toast('استنى شوية، لسه بجاوب على اللي قبله.'); return; }

  state.busy = true;
  buzz(12);
  inputEl.value = '';
  inputEl.style.height = '';

  const userMsg = { id: uid(), role: 'user', text: prompt, attachment: att ? { kind: att.kind, thumb: att.thumb } : null };
  state.messages.push(userMsg);
  messagesEl.append(messageNode(userMsg));
  renderWelcome();
  scrollDown(true);

  const mediaKind = mediaKindFor(prompt, state.mode);
  const loader = loadingNode(att ? 'ببص على اللي بعته…' : 'بيدوّر في النت…');
  messagesEl.append(loader);
  scrollDown(true);
  state.attachment = null;
  renderAttach();

  try {
    let answer;
    if (!state.key) {
      answer = await wikiAnswer(prompt);
    } else {
      const parts = [];
      if (att) {
        if (att.kind === 'image') {
          parts.push({ type: 'image', data: att.parts[0].part.data, mime_type: 'image/jpeg' });
        } else if (att.videoUri) {
          parts.push({ type: 'video', uri: att.videoUri, mime_type: att.videoMime || 'video/mp4' });
        } else if (att.parts && att.parts.length) {
          att.parts.forEach(p => parts.push({ type: 'image', data: p.part.data, mime_type: 'image/jpeg' }));
        }
      }
      const askText = prompt || 'بص على اللي بعتهولي وقولي إيه ده.';
      parts.push({ type: 'text', text: askText });

      let res;
      try {
        res = await callGemini(parts, { previousId: state.lastInteractionId || undefined });
      } catch (err) {
        if (err.status === 404) {
          const names = await listModels();
          const alt = pickModel(names.filter(n => n !== state.model));
          if (alt && alt !== state.model) {
            state.model = alt; LS.set('model', alt);
            res = await callGemini(parts, { previousId: state.lastInteractionId || undefined });
          } else throw err;
        } else throw err;
      }
      const parsed = res.parsed;
      if (parsed.id) { state.lastInteractionId = parsed.id; }
      answer = {
        text: parsed.text || 'مش عارف أطلع رد دلوقتي. جرّب تسأل تاني بصيغة تانية.',
        sources: parsed.sources
      };
      if (att && att.kind === 'video' && !att.videoUri) {
        answer.note = 'بصيت على ' + (att.parts ? att.parts.length : 0) + ' لقطات من الفيديو (مش الفيديو كله) — ده اللي أقدر أشوفه من المتصفح.';
      }
    }

    const hinted = extractMediaHint(answer.text);
    const aiMsg = {
      id: uid(), role: 'ai', text: hinted.text, sources: answer.sources || [],
      note: answer.note || '', media: [], mediaHint: hinted.hint
    };

    if (mediaKind) {
      loader.querySelector('.loading-label').textContent = 'بجيب صور من ويكيميديا…';
      const hinted = aiMsg.mediaHint || '';
      const q = hinted || toEnglishQuery(cleanQuery(prompt));
      const media = await findMedia(mediaKind === 'cats' ? 'images' : mediaKind, q);
      aiMsg.media = media;
      if (!media.length) aiMsg.note = (aiMsg.note ? aiMsg.note + ' ' : '') + 'مفيش نتايج حقيقية للكلمة دي في ويكيميديا.';
    }

    loader.remove();
    state.messages.push(aiMsg);
    messagesEl.append(messageNode(aiMsg));
    saveChat();
    scrollDown(true);
  } catch (e) {
    loader.remove();
    const errMsg = { id: uid(), role: 'ai', text: e.message || 'حصلت مشكلة. جرّب تاني.', sources: [], media: [] };
    state.messages.push(errMsg);
    messagesEl.append(messageNode(errMsg));
    if (/المفتاح/.test(errMsg.text)) setTimeout(() => openSetup(true), 800);
    saveChat();
    scrollDown(true);
  } finally {
    state.busy = false;
  }
}

/* ---------------- attachments UI ---------------- */
function renderAttach() {
  const box = $('#attachPreview');
  box.replaceChildren();
  const att = state.attachment;
  if (!att) { box.hidden = true; return; }
  box.hidden = false;
  const chip = el('div', 'att-chip');
  const img = el('img'); img.src = att.thumb; img.alt = '';
  chip.append(img);
  chip.append(el('span', null, att.kind === 'video' ? 'فيديو جاهز' : 'صورة جاهزة'));
  const x = el('button', 'att-x'); x.type = 'button'; x.append(icon('close', 'i'));
  x.addEventListener('click', () => { state.attachment = null; renderAttach(); });
  chip.append(x);
  box.append(chip);
}

$('#cameraBtn').addEventListener('click', () => { buzz(); $('#fileInput').click(); });

$('#fileInput').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const isVideo = /^video\//.test(file.type);
  toast(isVideo ? 'بجهّز الفيديو…' : 'بجهّز الصورة…');
  try {
    if (!isVideo) {
      const one = await imageToPart(file);
      state.attachment = { kind: 'image', parts: [one], thumb: one.thumb };
    } else {
      let uploaded = null;
      try { uploaded = await tryUploadVideo(file); } catch (err) { uploaded = null; }
      if (uploaded) {
        state.attachment = { kind: 'video', videoUri: uploaded.uri, videoMime: uploaded.mimeType, parts: [], thumb: './icons/icon-192.png' };
      } else {
        const frames = await videoToFrames(file, 6);
        if (!frames.length) throw new Error('مش قادر أقرا الفيديو ده.');
        state.attachment = { kind: 'video', parts: frames, thumb: frames[0].thumb };
      }
    }
    renderAttach();
    toast('تمام، اكتب سؤالك وابعته.');
  } catch (err) {
    toast(err.message || 'مش قادر أفتح الملف ده.');
  }
});

/* ---------------- mic ---------------- */
$('#micBtn').addEventListener('click', () => {
  buzz();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('المتصفح ده مش بيدعم الكلام. اكتب سؤالك وخلاص 🐾'); return; }
  const rec = new SR();
  rec.lang = 'ar-EG';
  rec.interimResults = true;
  rec.continuous = false;
  let finalText = '';
  rec.onresult = ev => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const t = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) finalText += t; else interim += t;
    }
    inputEl.value = (finalText + interim).trim();
  };
  rec.onerror = () => toast('مسمعتش حاجة. جرّب تاني.');
  rec.onend = () => { if (inputEl.value.trim()) toast('دوس "اسأل" وأنا أرد.'); };
  try { rec.start(); toast('اتكلم دلوقتي… 🎙️'); } catch (e) { toast('الصوت مش شغال دلوقتي.'); }
});

/* ---------------- composer ---------------- */
$('#composer').addEventListener('submit', e => { e.preventDefault(); inputEl.blur(); send(); });

document.querySelectorAll('.chip').forEach(chip => {
  chip.addEventListener('click', () => {
    buzz();
    state.mode = chip.dataset.mode;
    document.querySelectorAll('.chip').forEach(c => c.classList.toggle('is-on', c === chip));
    const typed = inputEl.value.trim();
    if (typed) { send(typed); return; }
    const preset = {
      images: 'جيبلي صور عن القطط',
      videos: 'جيبلي فيديوهات عن القطط',
      gifs: 'جيبلي GIFs قطط',
      cats: 'جيبلي صور قطط حلوة',
      web: 'دوّر لي على آخر الأخبار النهاردة'
    }[state.mode];
    if (preset) send(preset);
  });
});

document.addEventListener('click', e => {
  const b = e.target.closest('[data-send]');
  if (!b) return;
  buzz();
  send(b.dataset.send);
});

/* install */
let deferredPrompt = null;
const installBtn = $('#installBtn');
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; installBtn.hidden = false; });
installBtn.addEventListener('click', async () => {
  buzz();
  if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; installBtn.hidden = true; }
  else toast('من قائمة المتصفح: Add to Home screen.');
});
window.addEventListener('appinstalled', () => { installBtn.hidden = true; toast('تمام! التطبيق بقى على شاشتك 🐾'); });

window.addEventListener('offline', () => toast('النت فصل. المحادثة القديمة موجودة، بس البحث محتاج نت.'));
window.addEventListener('online', () => toast('النت رجع 🐾'));

/* service worker */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}

/* boot */
loadState();
renderMessages();
renderWelcome();
if (!state.key && !LS.get('noKeyMode', false)) openSetup(false);
