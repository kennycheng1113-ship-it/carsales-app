'use strict';
/* Car Sales app — cars + brochures, loan calculator, customer records.
   All data is stored on the phone (IndexedDB + localStorage). */

// ================= storage =================
const DB_NAME = 'carsales', DB_VER = 1;
let dbPromise;
function db() {
  if (!dbPromise) dbPromise = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('cars')) d.createObjectStore('cars', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('customers')) d.createObjectStore('customers', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbPromise;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    let out;
    if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('aborted'));
  });
}
const all = s => tx(s, 'readonly', st => st.getAll());
const get = (s, id) => tx(s, 'readonly', st => st.get(id));
const put = (s, o) => tx(s, 'readwrite', st => st.put(o));
const rawDel = (s, id) => tx(s, 'readwrite', st => st.delete(id));
const tomb = () => JSON.parse(localStorage.getItem('carsales_deleted') || '{}');
// remember deletions so a sync doesn't bring them back from the other device
const del = (s, id) => { const t = tomb(); t[id] = Date.now(); localStorage.setItem('carsales_deleted', JSON.stringify(t)); return rawDel(s, id); };

const S_KEY = 'carsales_settings';
const DEFAULTS = { dealer: '', sales: 'Kenny Cheng', phone: '012-6815153', rate: 3.0, years: 9, downPct: 10, method: 'flat', insRate: 2.8, banks: '', lang: 'zh' };
function getSettings() {
  let s;
  try { s = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(S_KEY) || '{}')); }
  catch (e) { s = Object.assign({}, DEFAULTS); }
  const lic = license();
  if (lic) { s.sales = lic.n || ''; s.dealer = lic.d || ''; s.phone = lic.p || ''; }
  return s;
}
function saveSettings(s) { localStorage.setItem(S_KEY, JSON.stringify(s)); }

// ================= licence (offline, device-bound) =================
// Ed25519 PUBLIC key only. The matching private key lives solely in the seller's
// licence generator (tools/license-generator.html) and is never shipped in the app.
const LIC_PUB = '0yjUXoL+HfOpsyg7RwqvYccZNMSnyYmfUPB4W+08hno=';
const LIC_KEY = 'carsales_license';
function _b64ToBytes(b64) {
  b64 = String(b64).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
// Stable per-device id: native ANDROID_ID on the phone, else a random id kept
// on this install (so a copied/forwarded app won't match another device).
function deviceId() {
  try { if (window.Android && Android.deviceId) { const d = Android.deviceId(); if (d) return 'A:' + d; } } catch (e) {}
  let id = localStorage.getItem('carsales_devid');
  if (!id) { id = 'R:' + Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('carsales_devid', id); }
  return id;
}
// Verify "base64(payload).base64(sig)" against this device. Returns payload or null.
function verifyLicense(str) {
  try {
    if (!str || !window.nacl) return null;
    str = String(str).trim();
    const dot = str.indexOf('.');
    if (dot < 1) return null;
    const payloadBytes = _b64ToBytes(str.slice(0, dot)), sig = _b64ToBytes(str.slice(dot + 1));
    if (!nacl.sign.detached.verify(payloadBytes, sig, _b64ToBytes(LIC_PUB))) return null;
    const p = JSON.parse(new TextDecoder().decode(payloadBytes));
    if (p.dev !== deviceId()) return null;
    if (p.exp && today() > p.exp) return null;
    return p;
  } catch (e) { return null; }
}
let _lic;  // undefined=unknown, null=none, object=valid
function license() { if (_lic === undefined) _lic = verifyLicense(localStorage.getItem(LIC_KEY) || ''); return _lic; }
function isLicensed() { return !!license(); }
function setLicense(str) { const p = verifyLicense(str); if (!p) return null; localStorage.setItem(LIC_KEY, String(str).trim()); _lic = p; return p; }

async function viewActivate() {
  header('激活 Activation', { back: !!stack.length });
  const lic = license(), dev = deviceId();
  M().innerHTML = `
    <div class="card">
      <p class="muted" style="margin:0 0 .6em">${lic ? '✅ 这台手机已激活。' : '顾客管理需要激活授权。把下面的「设备号」发给卖家，卖家会回你一串授权码。'}</p>
      <label>设备号 Device ID</label>
      <div class="kv"><span></span><b id="devid" style="word-break:break-all;text-align:right">${esc(dev)}</b></div>
      <button class="btn block" id="copyDev">📋 复制设备号</button>
    </div>
    <div class="card form">
      <label for="licstr">授权码 Licence</label>
      <textarea id="licstr" placeholder="把卖家给你的授权码贴在这里" style="min-height:4.5em"></textarea>
      <button class="btn primary block" id="actBtn2">${lic ? '更换授权' : '激活'}</button>
      ${lic ? `<div class="hint">当前授权：${esc(lic.n || '')}${lic.exp ? ' · 到期 ' + esc(lic.exp) : ' · 永久'}</div>` : ''}
    </div>`;
  $('#copyDev').onclick = () => { try { navigator.clipboard.writeText(dev); } catch (e) {} toast('设备号已复制'); };
  $('#actBtn2').onclick = () => {
    const el = document.getElementById('licstr');
    const p = setLicense((el && el.value || '').trim());
    if (!p) { toast('授权码无效，或不是这台手机的'); return; }
    toast('激活成功 ✅'); location.reload();
  };
}


// ================= helpers =================
const $ = s => document.querySelector(s);
const M = () => $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
const round2 = n => Math.round(n * 100) / 100;
const money = n => 'RM ' + round2(n).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const VRANK = ['prime', 'premium', 'premium plus'];
function carSort(a, b) {
  const m = [a.brand, a.model].join(' ').localeCompare([b.brand, b.model].join(' '));
  if (m) return m;
  const ra = VRANK.indexOf(String(a.variant || '').toLowerCase()), rb = VRANK.indexOf(String(b.variant || '').toLowerCase());
  if (ra >= 0 && rb >= 0) return ra - rb;
  return String(a.variant || '').localeCompare(String(b.variant || ''));
}
const carName = c => c ? [c.brand && !(c.model || '').toLowerCase().startsWith(c.brand.toLowerCase()) ? c.brand : '', c.model, c.variant].filter(Boolean).join(' ') + (c.year ? ` (${c.year})` : '') : '';
const field = (id, label, val, type = 'text', extra = '') =>
  `<label for="${id}">${label}</label><input id="${id}" type="${type}" value="${esc(val)}" ${type === 'number' ? 'inputmode="decimal" step="any"' : ''} ${extra}>`;
const area = (id, label, val, ph = '') => `<label for="${id}">${label}</label><textarea id="${id}" placeholder="${esc(ph)}">${esc(val)}</textarea>`;
const kv = (label, val) => (val === undefined || val === null || val === '') ? '' : `<div class="kv"><span>${label}</span><b>${esc(val)}</b></div>`;
const empty = (icon, text) => `<div class="empty"><i>${icon}</i>${text}</div>`;
const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
// open the customer's own WhatsApp chat with the text ready
function sendWa(phone, text) { openUrl('https://wa.me/' + waNumber(phone) + '?text=' + encodeURIComponent(trI18n(text))); }
function shareText(text) {
  text = trI18n(text);
  if (window.Android) Android.shareText(text);
  else if (navigator.share) navigator.share({ text }).catch(() => {});
  else { navigator.clipboard && navigator.clipboard.writeText(text); toast('已复制'); }
}
// iPhone / browser version (served over https, e.g. GitHub Pages); PC version is served over http by the PC server
const IS_WEB = !window.Android && location.protocol === 'https:';
const dataUrlBlob = (dataUrl, mime) => { const bin = atob(dataUrl.split(',')[1] || ''), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: mime }); };
// Browser: open the share sheet (WhatsApp, Files…); else download. iOS refuses share() once the tap is "too old"
// (after a slow PDF build), so then we show a button for a fresh tap.
function webShareFile(name, mime, blob) {
  const file = new File([blob], name, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    const go = () => navigator.share({ files: [file] }).catch(e => { if (e.name === 'NotAllowedError') tapToShare(name, go); });
    return go();
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); toast('已存到 Downloads: ' + name);
}
function tapToShare(name, go) {
  document.querySelectorAll('.tapshare').forEach(b => b.remove());
  const b = document.createElement('button'); b.className = 'btn tapshare'; b.textContent = '📤 点这里发送：' + name;
  b.onclick = () => { b.remove(); go(); }; document.body.appendChild(b); setTimeout(() => b.remove(), 20000);
}
function saveTextFile(name, mime, text) {
  if (window.Android) { Android.shareTextFile(name, mime, text); return; }
  webShareFile(name, mime, new Blob([text], { type: mime }));
}
function openUrl(url) {
  if (window.Android) Android.openUrl(url); else window.open(url, '_blank');
}
function openDataFile(name, dataUrl, mime) {
  const b64 = dataUrl.split(',')[1] || '';
  if (window.Android) { Android.openBase64(name, mime, b64); return; }
  const blob = dataUrlBlob(dataUrl, mime);  // synchronous, so Safari still sees the tap and allows the new tab
  if (!window.open(URL.createObjectURL(blob), '_blank')) webShareFile(name, mime, blob);
}
function shareDataFile(name, dataUrl, mime) {
  const b64 = dataUrl.split(',')[1] || '';
  if (window.Android) { Android.shareBase64(name, mime, b64); return; }
  webShareFile(name, mime, dataUrlBlob(dataUrl, mime));
}
// PDF brochure: either bundled in the app (b.asset) or added by the user (b.data)
function brochureFile(b, view, to) {
  const name = b.name || 'brochure.pdf';
  if (b.url) {  // online brochure (e.g. Toyota): open it, or send the link with our contact line
    const t = `${name}\n${b.url}\n\n${contactLine(getSettings())}`;
    if (view) openUrl(b.url); else if (to) sendWa(to, t); else shareText(t);
    return;
  }
  if (!view && window.Android && Android.setShareTo) Android.setShareTo(to ? waNumber(to) : '');
  if (!view) { shareStampedBrochure(b, name); return; }
  if (b.asset) {
    if (window.Android) Android.assetFile(b.asset, name, 'application/pdf', view);
    else window.open(b.asset, '_blank');
  } else if (view) openDataFile(name, b.data, 'application/pdf');
  else shareDataFile(name, b.data, 'application/pdf');
}
// Sharing a brochure: stamp our name / phone / dealer along the bottom of every page first
function contactLine(s) {
  // shortcut: built-in PDF font is Latin-only, so non-Latin characters (e.g. 中文 names) are dropped
  return ['Your sales advisor: ' + s.sales, 'Tel / WhatsApp: ' + s.phone, s.dealer].filter(x => x && !/: $/.test(x)).join('   |   ').replace(/[^\x20-\x7E]/g, '').trim();
}
async function shareStampedBrochure(b, name) {
  const line = contactLine(getSettings());
  try {
    toast('准备中…');
    const bytes = await (await fetch(b.asset || b.data)).arrayBuffer();
    const pdf = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
    const font = await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
    for (const p of pdf.getPages()) {
      const { width } = p.getSize(), fs = Math.max(8, Math.min(14, width / 60)), h = fs * 2;
      const tw = font.widthOfTextAtSize(line, fs), size = tw > width - 20 ? fs * (width - 20) / tw : fs;
      p.drawRectangle({ x: 0, y: 0, width, height: h, color: PDFLib.rgb(0.08, 0.27, 0.79) });
      p.drawText(line, { x: (width - font.widthOfTextAtSize(line, size)) / 2, y: (h - size) / 2 + size * 0.15, size, font, color: PDFLib.rgb(1, 1, 1) });
    }
    shareDataFile(name, await pdf.saveAsBase64({ dataUri: true }), 'application/pdf');
  } catch (e) {
    toast('加不了名字，改发原版');  // encrypted / odd PDFs: still let the brochure go out
    if (b.asset && window.Android) Android.assetFile(b.asset, name, 'application/pdf', false); else if (b.data) shareDataFile(name, b.data, 'application/pdf');
  }
}
console.assert(contactLine({ sales: 'Kenny Cheng', phone: '012-6815153', dealer: 'Jewel Sonic' }) === 'Your sales advisor: Kenny Cheng   |   Tel / WhatsApp: 012-6815153   |   Jewel Sonic', 'contactLine');
const priceStr = p => num(p) > 0 ? money(p) : '价钱未填';
function readDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
}
function readText(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsText(file); });
}
async function compressImage(file, max = 1800, q = 0.85) {
  const url = await readDataURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const w = img.naturalWidth, h = img.naturalHeight;
  const s = Math.min(1, max / Math.max(w, h));
  if (s === 1 && file.size < 1.2e6) return url;
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * s); cv.height = Math.round(h * s);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', q);
}
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');

// ================= modal / overlay =================
let overlay = null;
function modal(html) {
  closeModal();
  const o = document.createElement('div');
  o.className = 'overlay';
  o.innerHTML = `<div class="sheet">${html}</div>`;
  o.addEventListener('click', e => { if (e.target === o) closeModal(); });
  document.body.appendChild(o);
  overlay = o;
  return o;
}
function closeModal() {
  if (overlay) { const o = overlay; overlay = null; o.remove(); if (o._onclose) o._onclose(); }
}
function ask(msg, okText = '确定', danger = true) {
  return new Promise(res => {
    const o = modal(`<p>${esc(msg)}</p><div class="row"><button class="btn" data-a="0">取消</button><button class="btn ${danger ? 'danger' : 'primary'}" data-a="1">${okText}</button></div>`);
    let done = false;
    const finish = v => { if (!done) { done = true; res(v); } };
    o._onclose = () => finish(false);
    o.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const v = b.dataset.a === '1'; finish(v); closeModal(); });
  });
}
function openViewer(images, start) {
  closeModal();
  let i = start;
  const o = document.createElement('div');
  o.className = 'viewer';
  const draw = () => {
    o.innerHTML = `<div class="vbar"><button data-v="close">✕ 关闭</button><span>${i + 1} / ${images.length}</span>
      <span><button data-v="prev">‹</button> <button data-v="next">›</button> <button data-v="share">📤</button></span></div>
      <img src="${images[i].data}">`;
    o.scrollTop = 0;
  };
  o.addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (!b) { if (e.target.tagName === 'IMG') o.classList.toggle('zoom'); return; }
    const v = b.dataset.v;
    if (v === 'close') closeModal();
    else if (v === 'prev' && i > 0) { i--; o.classList.remove('zoom'); draw(); }
    else if (v === 'next' && i < images.length - 1) { i++; o.classList.remove('zoom'); draw(); }
    else if (v === 'share') shareDataFile((images[i].name || 'brochure').replace(/\.\w+$/, '') + '.jpg', images[i].data, 'image/jpeg');
  });
  draw();
  document.body.appendChild(o);
  overlay = o;
}

// ================= navigation =================
let tab = 'cars';
let curBrand = '';  // picked on every app start; the whole app then shows only this brand
const brandCars = async () => (await all('cars')).filter(c => !curBrand || brandOf(c) === curBrand);
async function viewBrandPick() {
  const cars = await all('cars'), brands = [...new Set(cars.map(brandOf))].sort(), last = localStorage.getItem('cur_brand');
  if (brands.length < 2) { curBrand = brands[0] || ''; if (curBrand) render(); return; }
  header('选择牌子 Brand');
  M().innerHTML = brands.map(b => `<button class="card brandpick ${b === last ? 'last' : ''}" data-b="${esc(b)}">
    ${BRAND_LOGOS[b.toLowerCase()] ? `<img src="${BRAND_LOGOS[b.toLowerCase()]}">` : `<span class="bname">${esc(b)}</span>`}
    <small>🚗 ${cars.filter(c => brandOf(c) === b).length}</small></button>`).join('');
  M().onclick = e => { const el = e.target.closest('[data-b]'); if (!el) return; M().onclick = null;
    curBrand = el.dataset.b; localStorage.setItem('cur_brand', curBrand); carQuery = ''; loan.carId = ''; goTab(tab); };
}
const stack = [];
function header(title, opts = {}) {
  $('#title').textContent = title;
  $('#backBtn').classList.toggle('hidden', !opts.back);
  $('#topAction').innerHTML = (curBrand && !opts.back ? `<button class="hbtn" id="brandSw">${esc(curBrand)} ▾</button> ` : '') + (opts.action || '');
  if ($('#brandSw')) $('#brandSw').onclick = () => { curBrand = ''; stack.length = 0; render(); };
}
function render() {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  window.scrollTo(0, 0);
  const view = stack.length ? stack[stack.length - 1] : !curBrand ? viewBrandPick : ((tab === 'customers' && !isLicensed()) ? viewActivate : VIEWS[tab]);
  Promise.resolve(view()).catch(e => { console.error(e); toast('出错: ' + e.message); });
}
function push(fn) { stack.push(fn); render(); }
function goTab(t) { tab = t; stack.length = 0; render(); }
window.handleBack = function () {
  if (overlay) { closeModal(); return true; }
  if (stack.length) { stack.pop(); render(); return true; }
  if (tab !== 'cars') { goTab('cars'); return true; }
  return false;
};

// ================= cars =================
let carQuery = '', carBrand = '';
async function viewCars() {
  header('车辆 & 价钱', { action: '<button class="hbtn" id="addCar">＋ 新增</button>' });
  const cars = (await brandCars()).sort(carSort);
  const brands = [...new Set(cars.map(c => (c.brand || '').trim()).filter(Boolean))].sort();
  if (!brands.includes(carBrand)) carBrand = '';
  M().innerHTML = `<div class="search"><input id="q" type="search" placeholder="🔍 搜索车款…" value="${esc(carQuery)}"></div>
    ${brands.length > 1 ? `<div class="chips" id="brands"></div>` : ''}<div id="list"></div>`;
  const draw = () => {
    const q = carQuery.toLowerCase();
    if ($('#brands')) $('#brands').innerHTML = [['', '全部'], ...brands.map(b => [b, b])].map(([k, l]) =>
      `<button class="chip ${carBrand === k ? 'on' : ''}" data-b="${esc(k)}"><span>${esc(l)}</span> (${cars.filter(c => !k || (c.brand || '').trim() === k).length})</button>`).join('');
    const list = cars.filter(c => (!carBrand || (c.brand || '').trim() === carBrand) && carName(c).toLowerCase().includes(q));
    $('#list').innerHTML = list.length ? list.map(c => `
      <div class="card car" data-id="${c.id}">
        ${c.photo ? `<img src="${c.photo}">` : '<div class="ph">🚗</div>'}
        <div class="info"><b>${esc(carName(c))}</b>
          <div class="price">${priceStr(c.price)}</div>
          ${c.promo ? `<div class="promo">🎁 ${esc(c.promo)}</div>` : ''}
          <small>📄 ${(c.brochures || []).length} brochure</small></div>
      </div>`).join('')
      : (cars.length ? empty('🔍', '找不到') : empty('🚗', '还没有车辆<br>按右上角「＋ 新增」加车款、价钱和 brochure'));
  };
  $('#q').oninput = e => { carQuery = e.target.value; draw(); };
  if ($('#brands')) $('#brands').onclick = e => { const b = e.target.closest('[data-b]'); if (b) { carBrand = b.dataset.b; draw(); } };
  $('#list').onclick = e => { const el = e.target.closest('[data-id]'); if (el) push(() => viewCarDetail(el.dataset.id)); };
  $('#addCar').onclick = () => push(() => viewCarForm(null));
  draw();
}

// Loan inputs for a car: its own rebate / promo financing rate if set, otherwise the defaults
function carLoanDefaults(c) {
  const s = getSettings();
  return {
    discount: num(c.rebate) > 0 ? num(c.rebate) : '',
    rate: num(c.loanRate) > 0 ? num(c.loanRate) : s.rate,
    years: num(c.loanYears) > 0 ? Math.min(9, Math.round(num(c.loanYears))) : s.years,
    insured: num(c.insured) > 0 ? num(c.insured) : '',
  };
}
function priceText(c) {
  const s = getSettings(), d = carLoanDefaults(c);
  const r = loanCalc({ price: c.price, discount: d.discount, down: s.downPct, downMode: 'pct', rate: d.rate, years: d.years, method: s.method });
  let t = `🚗 ${carName(c)}`;
  if (c.price > 0) {
    t += `\n💰 OTR 价钱: ${money(c.price)}（不含保险）`;
    if (num(c.rebate) > 0) t += `\n🔥 特价: ${money(c.price - num(c.rebate))}（省 ${money(num(c.rebate))}）`;
  }
  if (c.promo) t += `\n🎁 ${c.promo}`;
  if (c.price > 0) t += `\n📅 月供约 ${money(r.monthly)}（首付 ${s.downPct}%，${d.years} 年，利率 ${d.rate}%）`;
  return t + signature();
}
function signature() {
  const s = getSettings();
  const parts = [s.sales, s.dealer, s.phone].filter(Boolean);
  return parts.length ? `\n\n— ${parts.join(' | ')}` : '';
}

async function viewCarDetail(id) {
  const c = await get('cars', id);
  if (!c) { stack.pop(); render(); return; }
  header(carName(c), { back: true, action: '<button class="hbtn" id="edit">编辑</button>' });
  const br = c.brochures || [];
  const pdfs = br.filter(isPdf), imgs = br.filter(b => !isPdf(b));
  M().innerHTML = `
    <img class="hero ${c.photo ? '' : 'hidden'}" id="heroImg" src="${c.photo || ''}">
    ${carColours(c).length ? `<div class="chips" id="colChips">${carColours(c).map(x => `<button class="chip" data-col="${esc(x)}">${colourPhoto(c, x) ? '📷 ' : ''}${esc(x)}</button>`).join('')}</div>` : ''}
    <div class="card"><h2>${esc(carName(c))}</h2>
      <div class="bigprice">${priceStr(c.price)}</div>
      ${c.price > 0 ? '<div class="muted">OTR 不含保险</div>' : '<div class="muted">按右上角「编辑」填价钱</div>'}
      ${c.price > 0 && num(c.rebate) > 0 ? `<div class="promo" style="font-size:17px;font-weight:700">🔥 特价 ${money(c.price - num(c.rebate))}（省 ${money(num(c.rebate))}）</div>` : ''}
      ${num(c.loanRate) > 0 ? `<div class="promo">🏦 优惠贷款利率 ${num(c.loanRate)}%${num(c.loanYears) > 0 ? `（${num(c.loanYears)} 年）` : ''}</div>` : ''}
      ${num(c.roadTax) > 0 ? `<div class="muted">🧾 路税 ${money(c.roadTax)} / 一年</div>` : ''}
      ${c.promo ? `<div class="promo">🎁 ${esc(c.promo)}</div>` : ''}
      ${c.notes ? `<p class="notes">${esc(c.notes)}</p>` : ''}</div>
    <div class="row"><button class="btn primary" id="calc">🧮 算贷款</button><button class="btn" id="share">📤 分享价钱</button></div>
    <h3 class="sec">Brochure (${br.length})</h3>
    ${pdfs.length ? `<div class="card" id="pdfs">${pdfs.map((b, i) => `<div class="listitem">📄<span>${esc(b.name)}</span>
        <button class="btn small" data-po="${i}">打开</button><button class="btn small wa" data-ps="${i}">分享</button></div>`).join('')}</div>` : ''}
    ${imgs.length ? `<div class="grid" id="grid">${imgs.map((b, i) => `<div class="thumb" data-i="${i}"><img src="${b.data}"></div>`).join('')}</div>` : ''}
    ${br.length ? '' : '<p class="muted">还没有 brochure。按「编辑」加图片（可以直接拍照）或 PDF。</p>'}`;
  $('#edit').onclick = () => push(() => viewCarForm(id));
  if ($('#colChips')) $('#colChips').onclick = e => { const b = e.target.closest('[data-col]'); if (!b) return; const on = !b.classList.contains('on'); M().querySelectorAll('#colChips .chip').forEach(x => x.classList.remove('on')); b.classList.toggle('on', on); const src = (on && colourPhoto(c, b.dataset.col)) || c.photo; if (on && !colourPhoto(c, b.dataset.col)) toast('这个颜色还没有真车照片'); $('#heroImg').src = src || ''; $('#heroImg').classList.toggle('hidden', !src); };
  $('#share').onclick = () => shareText(priceText(c));
  $('#calc').onclick = () => {
    Object.assign(loan, { carId: c.id, price: c.price || '' }, carLoanDefaults(c));
    goTab('loan');
  };
  const g = $('#grid');
  if (g) g.onclick = e => {
    const el = e.target.closest('[data-i]'); if (el) openViewer(imgs, +el.dataset.i);
  };
  const p = $('#pdfs');
  if (p) p.onclick = e => {
    const o = e.target.closest('[data-po]'), s = e.target.closest('[data-ps]');
    if (o) brochureFile(pdfs[+o.dataset.po], true);
    if (s) brochureFile(pdfs[+s.dataset.ps], false);
  };
}
// Customer page: pick a car, then send its brochure / price / loan quote straight to this customer's WhatsApp
async function sendToCustomer(c, save) {
  const cars = (await all('cars')).sort((a, b) => carName(a).localeCompare(carName(b)));
  if (!cars.length) { toast('还没有车'); return; }
  const o = modal(`<h3 style="margin-top:0">发给 ${esc(c.name)}</h3>
    <select id="stCar">${cars.map(x => `<option value="${esc(x.id)}" ${x.id === c.carId ? 'selected' : ''}>${esc(carName(x))}</option>`).join('')}</select>
    <div id="stBtns"></div>`);
  const log = async t => { c.logs = c.logs || []; c.logs.unshift({ date: today(), text: t }); await save(); };
  const draw = () => {
    const car = cars.find(x => x.id === o.querySelector('#stCar').value), q = (c.quotes || []).find(x => x.carId === car.id);
    const pdfs = (car.brochures || []).filter(isPdf);
    o.querySelector('#stBtns').innerHTML = `<div class="row"><button class="btn wa" data-k="price">💰 价钱</button>
      <button class="btn wa" data-k="loan">🧮 ${q ? '贷款报价' : '月供'}</button></div>
      ${pdfs.map((b, i) => `<button class="btn block" data-b="${i}">📄 ${esc(b.name)}</button>`).join('') || '<p class="muted">这辆车没有 brochure</p>'}`;
    o.querySelector('#stBtns').onclick = async e => {
      const k = e.target.closest('[data-k]'), bb = e.target.closest('[data-b]');
      if (k) { sendWa(c.phone, k.dataset.k === 'loan' && q ? quoteText(q) : priceText(car)); await log(`发了 ${carName(car)} ${k.dataset.k === 'loan' ? '贷款' : '价钱'}`); }
      if (bb) { const b = pdfs[+bb.dataset.b]; brochureFile(b, false, c.phone); await log(`发了 ${b.name || 'brochure'}`); }
      if (k || bb) closeModal();
    };
  };
  o.querySelector('#stCar').onchange = draw; draw();
}

async function viewCarForm(id) {
  const c = id ? await get('cars', id) : { id: uid(), brochures: [] };
  if (!c) { stack.pop(); render(); return; }
  let photo = c.photo || '';
  const brochures = [...(c.brochures || [])];
  header(id ? '编辑车辆' : '新增车辆', { back: true });
  M().innerHTML = `<div class="card form">
    ${field('brand', '品牌 Brand *', c.brand, 'text', 'placeholder="例: Proton / Perodua / Honda"')}
    ${field('model', '型号 Model *', c.model, 'text', 'placeholder="例: X50"')}
    ${field('variant', '版本 Variant', c.variant, 'text', 'placeholder="例: 1.5 TGDi Flagship"')}
    ${field('year', '年份 Year', c.year, 'number')}
    ${field('price', '价钱 Price (RM) *', c.price || '', 'number')}
    ${field('rebate', '回扣 / 特价折扣 Rebate (RM)', c.rebate || '', 'number', 'placeholder="例: 7000"')}
    ${field('loanRate', '优惠贷款利率 % （没有就留空）', c.loanRate || '', 'number', 'placeholder="例: 1.93"')}
    ${field('loanYears', '优惠贷款年数', c.loanYears || '', 'number', 'placeholder="例: 5"')}
    ${field('roadTax', '每年路税 Road tax (RM)', c.roadTax || '', 'number', 'placeholder="价钱表上的 Road Tax"')}
    ${field('insured', '建议保额 Sum insured (RM)', c.insured || '', 'number', 'placeholder="价钱表上的 Recommended Sum Insured"')}
    ${field('promo', '优惠 Promotion', c.promo, 'text', 'placeholder="例: 送 tinted + 1 年保养"')}
    ${area('notes', '备注 / 规格 Notes', c.notes, '颜色、规格、库存…')}
  </div>
  <h3 class="sec">车子照片</h3>
  <div class="card"><div id="photoBox"></div>
    <div class="row"><label class="btn">📷 选照片 / 拍照<input type="file" id="photoIn" accept="image/*" hidden></label>
    <button class="btn danger" id="photoDel">移除</button></div></div>
  <h3 class="sec">Brochure（图片或 PDF，可多选）</h3>
  <div class="card"><div class="grid" id="brList"></div>
    <label class="btn block">➕ 加 brochure<input type="file" id="brIn" accept="image/*,application/pdf" multiple hidden></label></div>
  <button class="btn primary block" id="save">💾 保存</button>
  ${id ? '<button class="btn danger block" id="del">🗑 删除这辆车</button>' : ''}`;

  const drawPhoto = () => {
    $('#photoBox').innerHTML = photo ? `<img class="photoPrev" src="${photo}">` : '<p class="muted">没有照片</p>';
    $('#photoDel').classList.toggle('hidden', !photo);
  };
  const drawBr = () => {
    $('#brList').innerHTML = brochures.length ? brochures.map((b, i) => isPdf(b)
      ? `<div class="thumb">📄<span>${esc(b.name)}</span><button class="x" data-rm="${i}">✕</button></div>`
      : `<div class="thumb"><img src="${b.data}"><button class="x" data-rm="${i}">✕</button></div>`).join('')
      : '<p class="muted" style="grid-column:1/-1">还没有</p>';
  };
  drawPhoto(); drawBr();

  $('#photoIn').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    toast('处理中…');
    try { photo = await compressImage(f, 1280, 0.82); drawPhoto(); } catch (err) { toast('读不到这张照片'); }
    e.target.value = '';
  };
  $('#photoDel').onclick = () => { photo = ''; drawPhoto(); };
  $('#brIn').onchange = async e => {
    const files = [...e.target.files]; if (!files.length) return;
    toast(`处理 ${files.length} 个文件…`);
    for (const f of files) {
      try {
        if (isPdf(f)) brochures.push({ name: f.name || 'brochure.pdf', type: 'application/pdf', data: await readDataURL(f) });
        else brochures.push({ name: f.name || 'page.jpg', type: 'image/jpeg', data: await compressImage(f, 2400, 0.85) });
      } catch (err) { toast('读不到: ' + (f.name || '文件')); }
    }
    e.target.value = '';
    drawBr();
  };
  $('#brList').onclick = e => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    brochures.splice(+b.dataset.rm, 1); drawBr();
  };
  $('#save').onclick = async () => {
    const brand = val('brand'), model = val('model');
    if (!brand && !model) { toast('请填品牌或型号'); return; }
    Object.assign(c, {
      brand, model, variant: val('variant'), year: val('year'), price: num(val('price')),
      rebate: num(val('rebate')), loanRate: num(val('loanRate')), loanYears: num(val('loanYears')), insured: num(val('insured')), roadTax: num(val('roadTax')),
      promo: val('promo'), notes: val('notes'), photo, brochures, updatedAt: Date.now()
    });
    try { await put('cars', c); } catch (err) { toast('保存失败（文件可能太大）: ' + err.message); return; }
    toast('已保存');
    stack.pop();
    if (!id) stack.push(() => viewCarDetail(c.id));
    render();
  };
  if (id) $('#del').onclick = async () => {
    if (!await ask(`确定删除「${carName(c)}」？brochure 也会一起删除。`, '删除')) return;
    await del('cars', id);
    toast('已删除');
    stack.length = 0; render();
  };
}

// ================= loan =================
const loan = { carId: '', price: '', discount: '', discTI: '', discGov: '', discJS: '', down: null, downMode: 'pct', rate: null, years: null, method: null,
  insured: '', ncd: 0, insAmt: '', extra: '', budget: '', cash: '' };

function loanCalc(o) {
  const price = num(o.price), disc = num(o.discount) + num(o.discTI) + num(o.discGov) + num(o.discJS);
  const net = Math.max(0, price - disc);
  const down = Math.min(net, o.downMode === 'pct' ? net * num(o.down) / 100 : num(o.down));
  const P = Math.max(0, net - down);
  const years = Math.max(1, +o.years || 1), n = years * 12;
  const r = num(o.rate);
  let monthly, interest;
  if (o.method === 'flat') {
    interest = P * r / 100 * years;
    monthly = (P + interest) / n;
  } else {
    const i = r / 100 / 12;
    monthly = i ? P * i / (1 - Math.pow(1 + i, -n)) : P / n;
    interest = monthly * n - P;
  }
  return { price, disc, net, down, downPct: net ? down / net * 100 : 0, P, years, n, rate: r, method: o.method, monthly, interest, total: P + interest };
}
// Effective annual rate (reducing balance equivalent) for a given monthly payment
function effRate(P, monthly, n) {
  if (P <= 0 || monthly * n <= P) return 0;
  let lo = 0, hi = 1;
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2;
    const pm = P * mid / (1 - Math.pow(1 + mid, -n));
    if (pm > monthly) hi = mid; else lo = mid;
  }
  return lo * 12 * 100;
}
const methodName = m => m === 'flat' ? 'Flat rate' : 'Reducing balance';

// Bank list from Settings: one "Name rate" per line
function bankList() {
  return String(getSettings().banks || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^(.*?)[\s:：=]+([0-9.]+)\s*%?$/);
    return m ? { name: m[1].trim(), rate: num(m[2]) } : null;
  }).filter(b => b && b.name && b.rate > 0);
}
// Largest loan a monthly budget can pay
function maxLoan(monthly, rate, years, method) {
  const n = years * 12, r = num(rate);
  if (monthly <= 0) return 0;
  if (method === 'flat') return monthly * n / (1 + r / 100 * years);
  const i = r / 100 / 12;
  return i ? monthly * (1 - Math.pow(1 + i, -n)) / i : monthly * n;
}

function quoteText(q) {
  let t = '🚗 贷款报价 Loan Quotation\n';
  if (q.carName) t += `车款: ${q.carName}\n`;
  t += `车价: ${money(q.price)}\n`;
  if (q.disc) t += `折扣: -${money(q.disc)}\n`;
  t += `首付: ${money(q.down)} (${round2(q.downPct)}%)\n`;
  t += `贷款额: ${money(q.P)}\n`;
  t += `利率: ${q.rate}% (${methodName(q.method)})\n`;
  t += `年数: ${q.years} 年 (${q.n} 个月)\n`;
  t += `\n👉 月供: ${money(q.monthly)}\n`;
  t += `总利息: ${money(q.interest)}\n总还款: ${money(q.total)}\n`;
  if (q.ins && q.ins.total > 0) {
    t += `\n🛡 保险 Insurance: ${money(q.ins.total)}\n`;
    t += `💵 提车要准备: 约 ${money(q.cash)}（首付 + 保险${q.extra ? ' + 其他' : ''}）\n`;
  }
  t += `\n*仅供参考，以银行批准及保险公司报价为准`;
  return t + signature();
}

// Road tax, Peninsular Malaysia, private car (JPJ rates)
// EV (BEV): by motor kW, 2026 table: steps per 10 kW within each band; > 1,010 kW flat RM20,000
function roadTaxEV(kw) {
  kw = num(kw);
  if (kw <= 0) return 0;
  if (kw <= 50) return 20;
  if (kw <= 100) return 20 + 10 * Math.ceil((kw - 50) / 10);
  if (kw > 1010) return 20000;
  const bands = [[100, 80, 20], [210, 305, 30], [310, 615, 50], [410, 1140, 100], [510, 2165, 150],
    [610, 3690, 200], [710, 5715, 250], [810, 8240, 300], [910, 11265, 350]]; // [start kW, base RM, RM per 10 kW]
  for (let i = bands.length - 1; i >= 0; i--) {
    const [S, B, I] = bands[i];
    if (kw > S) return B + I * (Math.ceil(round2(kw - S) / 10) - 1);
  }
  return 0;
}
// Petrol / hybrid / PHEV: by engine cc (saloon, individually owned)
function roadTaxCC(cc) {
  cc = num(cc);
  if (cc <= 0) return 0;
  if (cc <= 1000) return 20;
  if (cc <= 1200) return 55;
  if (cc <= 1400) return 70;
  if (cc <= 1600) return 90;
  if (cc <= 1800) return 200 + 0.4 * (cc - 1600);
  if (cc <= 2000) return 280 + 0.5 * (cc - 1800);
  if (cc <= 2500) return 380 + 1.0 * (cc - 2000);
  if (cc <= 3000) return 880 + 2.5 * (cc - 2500);
  return 2130 + 4.5 * (cc - 3000);
}
const tax = { type: 'ev', value: '' };

let loanMode = 'calc';
async function viewLoan() {
  const st = getSettings();
  if (loan.rate === null) loan.rate = st.rate;
  if (loan.years === null) loan.years = st.years;
  if (loan.method === null) loan.method = st.method;
  if (loan.down === null) { loan.down = st.downPct; loan.downMode = 'pct'; }
  const cars = (await brandCars()).sort(carSort);
  if (loan.carId && !cars.some(c => c.id === loan.carId)) loan.carId = '';
  header('贷款计算 Loan', { action: '<button class="hbtn" id="reset">重设</button>' });
  const yearsSeg = `<label>年数 Tenure (years)</label>
    <div class="seg" id="years">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(y => `<button data-v="${y}">${y}</button>`).join('')}</div>`;
  const methodSeg = `<label>算法 Method</label>
    <div class="seg" id="method"><button data-v="flat">Flat rate<br><small>马来西亚车贷</small></button><button data-v="reducing">Reducing<br><small>递减余额</small></button></div>`;
  const modeSeg = `<div class="seg" id="mode" style="margin-bottom:10px"><button data-v="calc">🧮 算月供</button><button data-v="afford">💡 反算车价</button><button data-v="tax">🧾 路税</button></div>`;
  const slider = (id, min, max, step, v) => `<input type="range" class="slider" id="${id}" min="${min}" max="${max}" step="${step}" value="${esc(v)}">`;

  if (loanMode === 'tax') {
    M().innerHTML = `${modeSeg}<div class="card form">
      <label>车种</label>
      <div class="seg" id="taxType"><button data-v="ev">⚡ 电动车 EV<br><small>按 kW 算</small></button><button data-v="cc">⛽ 汽油 / Hybrid / PHEV<br><small>按 cc 算</small></button></div>
      <label for="taxVal" id="taxLbl"></label>
      <input id="taxVal" type="number" inputmode="decimal" step="any" value="${esc(tax.value)}">
      <div class="hint">西马（Semenanjung）私人车 / 公司车价钱。EV 用 2026 年 JPJ 新算法（按马达 kW）。</div>
    </div>
    <div id="result"></div>
    <h3 class="sec">我们车款的路税（价钱表）</h3>
    <div class="card">${cars.filter(c => num(c.roadTax) > 0).map(c => kv(esc(carName(c)), money(c.roadTax) + ' / 一年')).join('') || '<p class="muted" style="margin:0">车款还没填路税</p>'}
      <div class="hint">第一年路税已经包括在 OTR 价钱里面。</div></div>`;
    const draw = () => {
      document.querySelectorAll('#taxType button').forEach(b => b.classList.toggle('on', b.dataset.v === tax.type));
      $('#taxLbl').textContent = tax.type === 'ev' ? '马达功率 Motor power (kW)' : '引擎容量 Engine (cc)';
      $('#taxVal').placeholder = tax.type === 'ev' ? '例: 160' : '例: 1497';
      const v = num(tax.value);
      const amt = tax.type === 'ev' ? roadTaxEV(v) : roadTaxCC(v);
      $('#result').innerHTML = v > 0 ? `<div class="card result"><div class="lbl">每年路税 Road tax</div><div class="monthly">${money(amt)}</div>
        <div class="muted">${v} ${tax.type === 'ev' ? 'kW · 电动车' : 'cc · 汽油 / Hybrid'} · 西马私人车</div></div>`
        : empty('🧾', tax.type === 'ev' ? '输入马达 kW（看 brochure 规格表）' : '输入引擎 cc');
    };
    $('#mode').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.v === loanMode) return; loanMode = b.dataset.v; render(); };
    $('#taxType').onclick = e => { const b = e.target.closest('button'); if (!b) return; tax.type = b.dataset.v; draw(); };
    $('#taxVal').oninput = e => { tax.value = e.target.value; draw(); };
    $('#reset').onclick = () => { tax.value = ''; render(); };
    document.querySelectorAll('#mode button').forEach(b => b.classList.toggle('on', b.dataset.v === loanMode));
    draw();
    return;
  }

  if (loanMode === 'afford') {
    M().innerHTML = `${modeSeg}<div class="card form">
      ${field('budget', '顾客每月能供多少？(RM)', loan.budget, 'number', 'placeholder="例: 1500"')}
      ${field('cash', '顾客有多少钱付首付？(RM)', loan.cash, 'number', 'placeholder="例: 10000"')}
      ${field('rate', '利率 Interest rate (% 每年)', loan.rate, 'number')}
      ${slider('rateS', 0, 10, 0.01, loan.rate)}
      ${yearsSeg}${methodSeg}
    </div><div id="result"></div>`;
  } else {
    M().innerHTML = `${modeSeg}<div class="card form">
      <label for="car">车款</label>
      <select id="car"><option value="">— 手动输入价钱 —</option>
        ${cars.map(c => `<option value="${c.id}" ${c.id === loan.carId ? 'selected' : ''}>${esc(carName(c))} — ${priceStr(c.price)}</option>`).join('')}</select>
      ${field('price', '车价 Price (RM)', loan.price, 'number')}
      ${field('discount', 'Official Rebate (RM)', loan.discount, 'number', 'placeholder="0"')}
      ${field('discTI', 'Trade-in Rebate (RM)', loan.discTI, 'number', 'placeholder="0"')}
      ${field('discGov', 'Government & Corporate Rebate (RM)', loan.discGov, 'number', 'placeholder="0"')}
      ${field('discJS', 'Dealer Rebate (RM)', loan.discJS, 'number', 'placeholder="0"')}
      <label for="down">首付 Down payment</label>
      <div class="inline"><input id="down" type="number" inputmode="decimal" step="any" value="${esc(loan.down)}">
        <div class="seg" id="downMode"><button data-v="pct">%</button><button data-v="rm">RM</button></div></div>
      <div class="hint" id="downHint"></div>
      ${slider('downS', 0, 100, 1, (loan.downMode === 'pct' ? num(loan.down) : Math.round(loanCalc(loan).downPct)))}
      ${field('rate', '利率 Interest rate (% 每年)', loan.rate, 'number')}
      ${slider('rateS', 0, 10, 0.01, loan.rate)}
      ${yearsSeg}${methodSeg}
    </div>
    <h3 class="sec">保险 & 提车费用</h3>
    <div class="card form">
      ${field('insAmt', '保险 Insurance (RM)', loan.insAmt, 'number', 'placeholder="保险公司报的价"')}
      ${field('extra', '其他费用 (tinted、配件等) RM', loan.extra, 'number', 'placeholder="0"')}
    </div>
    <div id="result"></div>`;
  }

  const segOn = () => {
    document.querySelectorAll('#mode button').forEach(b => b.classList.toggle('on', b.dataset.v === loanMode));
    document.querySelectorAll('#downMode button').forEach(b => b.classList.toggle('on', b.dataset.v === loan.downMode));
    document.querySelectorAll('#years button').forEach(b => b.classList.toggle('on', +b.dataset.v === +loan.years));
    document.querySelectorAll('#method button').forEach(b => b.classList.toggle('on', b.dataset.v === loan.method));
  };

  // ---- calculate monthly ----
  const fullCalc = () => {
    const r = loanCalc(loan);
    const ins = { total: num(loan.insAmt) }; // typed by the salesperson: it differs per customer
    const extra = num(loan.extra);
    return Object.assign(r, { ins, extra, cash: r.down + ins.total + extra });
  };
  const calc = () => {
    const r = fullCalc();
    $('#downHint').textContent = loan.downMode === 'pct' ? `= ${money(r.down)}` : `= ${round2(r.downPct)}%`;
    if (r.net <= 0) { $('#result').innerHTML = empty('🧮', '输入车价就会算出月供'); return; }
    const eir = r.method === 'flat' ? effRate(r.P, r.monthly, r.n) : 0;
    const rows = [5, 6, 7, 8, 9].map(y => { const x = loanCalc(Object.assign({}, loan, { years: y })); return `<tr class="${+loan.years === y ? 'on' : ''}"><td>${y} 年</td><td>${money(x.monthly)}</td><td>${money(x.interest)}</td></tr>`; }).join('');
    // bank comparison: car's promo rate + banks from Settings
    const car = cars.find(x => x.id === loan.carId);
    const banks = [];
    if (car && num(car.loanRate) > 0) banks.push({ name: `${brandOf(car)} 优惠${num(car.loanYears) ? `（${num(car.loanYears)} 年）` : ''}`, rate: num(car.loanRate) });
    banks.push(...bankList());
    const bankRows = banks.map(b => { const x = loanCalc(Object.assign({}, loan, { rate: b.rate })); return { b, x }; })
      .sort((a, b) => a.x.monthly - b.x.monthly)
      .map(({ b, x }, i) => `<tr class="${i === 0 ? 'on' : ''}"><td>${esc(b.name)}</td><td>${b.rate}%</td><td>${money(x.monthly)}</td><td>${money(x.interest)}</td></tr>`).join('');
    $('#result').innerHTML = `<div class="card result">
      <div class="lbl">每月供款 Monthly</div>
      <div class="monthly">${money(r.monthly)}</div>
      <div class="muted">${r.years} 年 × 12 = ${r.n} 个月 · ${methodName(r.method)}</div>
      <div style="margin-top:8px">
        ${r.disc ? kv('车价', money(r.price)) + kv('折扣', '-' + money(r.disc)) : ''}
        ${kv('净车价', money(r.net))}
        ${kv('首付', `${money(r.down)} (${round2(r.downPct)}%)`)}
        ${kv('贷款额 Loan amount', money(r.P))}
        ${kv('总利息 Total interest', money(r.interest))}
        ${kv('总还款 Total payable', money(r.total))}
        ${eir ? kv('实际年利率 (EIR) 约', round2(eir) + '%') : ''}
      </div></div>
    <div class="card"><div class="lbl" style="color:var(--mu);font-size:14px">💵 提车要准备的现金（估算）</div>
      <div class="bigprice">${money(r.cash)}</div>
      ${kv('首付', money(r.down))}
      ${r.ins.total ? kv('保险 Insurance', money(r.ins.total)) : ''}
      ${r.extra ? kv('其他费用', money(r.extra)) : ''}
      ${kv('第一个月供', money(r.monthly))}
      ${car && num(car.roadTax) > 0 ? kv('之后每年: 路税 + 保险 约', `${money(num(car.roadTax) + r.ins.total)}（路税 ${money(car.roadTax)}）`) : ''}</div>
    <div class="card"><table class="cmp"><tr><th>年数</th><th>月供</th><th>总利息</th></tr>${rows}</table></div>
    <h3 class="sec">银行利率对比（${r.years} 年）</h3>
    <div class="card">${bankRows ? `<table class="cmp"><tr><th>银行</th><th>利率</th><th>月供</th><th>总利息</th></tr>${bankRows}</table><div class="hint">最便宜的排第一。点银行名可以用那个利率。</div>`
      : '<p class="muted" style="margin:0">还没有银行利率。去「设置 → 银行利率」加，例如: Maybank 2.6</p>'}</div>
    <div class="row"><button class="btn" id="shareQ">📤 分享报价</button><button class="btn primary" id="saveQ">💾 存到顾客</button></div>
    <button class="btn block" id="eppQ">🎁 做精美月供图（发给顾客）</button>`;
    $('#eppQ').onclick = () => push(() => viewEpp(null, { carId: loan.carId, rebate: num(loan.discount), ti: num(loan.discTI) || '', gov: num(loan.discGov) || '', js: num(loan.discJS) || '', down: r.downPct, rate: r.rate, ins: num(loan.insAmt) || '' }));
    const tbl = $('#result').querySelectorAll('table.cmp')[1];
    if (tbl) tbl.onclick = e => {
      const tr = e.target.closest('tr'); if (!tr || !tr.cells[1] || tr.cells[0].tagName === 'TH') return;
      loan.rate = num(tr.cells[1].textContent); $('#rate').value = loan.rate; if ($('#rateS')) $('#rateS').value = loan.rate; calc(); toast('已换成 ' + tr.cells[0].textContent);
    };
    $('#shareQ').onclick = () => shareText(quoteText(currentQuote()));
    $('#saveQ').onclick = () => saveQuoteToCustomer(currentQuote());
  };
  const currentQuote = () => {
    const c = cars.find(x => x.id === loan.carId);
    return Object.assign(fullCalc(), { id: uid(), date: today(), carId: loan.carId, carName: c ? carName(c) : '' });
  };

  // ---- affordability ----
  const afford = () => {
    const budget = num(loan.budget), cash = num(loan.cash), years = +loan.years;
    if (budget <= 0) { $('#result').innerHTML = empty('💡', '输入顾客每月能供多少，<br>就会算出他买得起多少钱的车'); return; }
    const P = maxLoan(budget, loan.rate, years, loan.method);
    const maxPrice = P + cash;
    const list = cars.filter(c => num(c.price) > 0).map(c => {
      const net = num(c.price) - num(c.rebate);
      const x = loanCalc({ price: net, discount: 0, down: Math.min(cash, net), downMode: 'rm', rate: loan.rate, years, method: loan.method });
      return { c, net, x, ok: x.monthly <= budget + 0.005 };
    }).sort((a, b) => a.net - b.net);
    $('#result').innerHTML = `<div class="card result">
      <div class="lbl">顾客买得起的车价（最高）</div>
      <div class="monthly">${money(maxPrice)}</div>
      <div class="muted">${years} 年 · ${loan.rate}% ${methodName(loan.method)}</div>
      <div style="margin-top:8px">${kv('最多可以贷', money(P))}${kv('+ 首付', money(cash))}${kv('每月供', money(budget))}</div></div>
    ${list.length ? `<h3 class="sec">推荐车款（用现在的利率算，已扣回扣）</h3>
      <div id="afList">${list.map(({ c, net, x, ok }) => `<div class="card" data-id="${c.id}" style="${ok ? '' : 'opacity:.55'}">
        <div class="top"><b>${ok ? '✅' : '❌'} ${esc(carName(c))}</b><span class="price">${money(net)}</span></div>
        <div class="muted">月供 ${money(x.monthly)}${ok ? '' : `（超出 ${money(x.monthly - budget)}）`}</div></div>`).join('')}</div>
      <div class="hint">点车款可以去「算月供」看详细。</div>` : ''}`;
    const l = $('#afList');
    if (l) l.onclick = e => {
      const el = e.target.closest('[data-id]'); if (!el) return;
      const c = cars.find(x => x.id === el.dataset.id);
      Object.assign(loan, { carId: c.id, price: c.price, discount: num(c.rebate) || '', insured: num(c.insured) || '', down: Math.min(num(loan.cash), num(c.price) - num(c.rebate)), downMode: 'rm' });
      loanMode = 'calc'; render();
    };
  };
  const update = () => loanMode === 'afford' ? afford() : calc();

  $('#mode').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.v === loanMode) return; loanMode = b.dataset.v; render(); };
  ['price', 'discount', 'discTI', 'discGov', 'discJS', 'down', 'rate', 'insAmt', 'extra', 'budget', 'cash'].forEach(k => { const el = $('#' + k); if (el) el.oninput = e => { loan[k] = e.target.value; syncSliders(); update(); }; });
  // sliders: drag to change down payment % / interest rate
  const syncSliders = () => {
    if ($('#rateS')) $('#rateS').value = num(loan.rate);
    if ($('#downS')) $('#downS').value = (loan.downMode === 'pct' ? num(loan.down) : Math.round(loanCalc(loan).downPct));
  };
  if ($('#rateS')) $('#rateS').oninput = e => { loan.rate = e.target.value; $('#rate').value = loan.rate; update(); };
  if ($('#downS')) $('#downS').oninput = e => {
    loan.downMode = 'pct'; loan.down = e.target.value; $('#down').value = loan.down; segOn(); update();
  };
  if ($('#ncd')) $('#ncd').onchange = e => { loan.ncd = num(e.target.value); update(); };
  if ($('#car')) $('#car').onchange = e => {
    loan.carId = e.target.value;
    const c = cars.find(x => x.id === loan.carId);
    if (c) { Object.assign(loan, { price: c.price || '' }, carLoanDefaults(c)); render(); return; }
    update();
  };
  if ($('#downMode')) $('#downMode').onclick = e => {
    const b = e.target.closest('button'); if (!b || b.dataset.v === loan.downMode) return;
    const r = loanCalc(loan);
    loan.downMode = b.dataset.v;
    loan.down = loan.downMode === 'pct' ? round2(r.downPct) : Math.round(r.down);
    $('#down').value = loan.down;
    segOn(); update();
  };
  $('#years').onclick = e => { const b = e.target.closest('button'); if (!b) return; loan.years = +b.dataset.v; segOn(); update(); };
  $('#method').onclick = e => { const b = e.target.closest('button'); if (!b) return; loan.method = b.dataset.v; segOn(); update(); };
  $('#reset').onclick = () => {
    Object.assign(loan, { carId: '', price: '', discount: '', discTI: '', discGov: '', discJS: '', down: null, rate: null, years: null, method: null, insured: '', ncd: 0, insAmt: '', extra: '', budget: '', cash: '' });
    render();
  };
  segOn(); update();
}

async function saveQuoteToCustomer(q) {
  const list = (await all('customers')).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const o = modal(`<h3>存到哪个顾客？</h3>
    <button class="btn primary block" id="pnew" style="margin:0 0 10px">＋ 新顾客</button>
    <input id="pq" type="search" placeholder="🔍 搜索名字 / 电话">
    <div id="plist"></div>`);
  const draw = () => {
    const s = o.querySelector('#pq').value.toLowerCase();
    const f = list.filter(c => (c.name + ' ' + (c.phone || '')).toLowerCase().includes(s));
    o.querySelector('#plist').innerHTML = f.map(c => `<div class="pick" data-id="${c.id}"><b>${esc(c.name)}</b><small>${esc(c.phone || '')}</small></div>`).join('')
      || '<p class="muted">没有顾客</p>';
  };
  o.querySelector('#pq').oninput = draw;
  o.querySelector('#pnew').onclick = () => {
    closeModal();
    tab = 'customers'; stack.length = 0;
    push(() => viewCustomerForm(null, { quotes: [q], carId: q.carId || '' }));
  };
  o.querySelector('#plist').onclick = async e => {
    const el = e.target.closest('[data-id]'); if (!el) return;
    const c = await get('customers', el.dataset.id);
    c.quotes = c.quotes || []; c.quotes.unshift(q);
    if (!c.carId && q.carId) c.carId = q.carId;
    c.updatedAt = Date.now();
    await put('customers', c);
    closeModal();
    toast('已存到 ' + c.name);
  };
  draw();
}

// ================= customers =================
const STATUS = {
  new: ['新顾客', '#1546c9'],
  follow: ['跟进中', '#d97a00'],
  booked: ['已订车', '#7b3fe4'],
  lou: ['LOU 出了', '#0a8fa8'],
  arrived: ['车到了', '#b5129a'],
  delivered: ['已交车', '#1a9b5b'],
  lost: ['没成交', '#8a8f9c'],
};
// move status forward only (never back): new→follow→booked→lou→arrived→delivered
const setStatus = (c, s) => { if (c.status !== s) { c.status = s; c.statusAt = Object.assign({}, c.statusAt, { [s]: today() }); } };
const advance = (c, s) => { const o = ['new', 'follow', 'booked', 'lou', 'arrived', 'delivered']; if (o.indexOf(c.status || 'new') < o.indexOf(s) && c.status !== 'lost') setStatus(c, s); };
// this month's bookings / deliveries; customers from before status dates were kept count by last update
const monthCount = (list, s, ym = today().slice(0, 7)) => list.filter(c => {
  const d = (c.statusAt || {})[s] || (c.status === s && c.updatedAt ? new Date(c.updatedAt - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10) : '');
  return d.startsWith(ym);
}).length;
console.assert(monthCount([{ statusAt: { booked: today() } }, { statusAt: { booked: '2000-01-01' } }, { status: 'booked' }], 'booked') === 1, 'monthCount');
const badge = s => { const x = STATUS[s] || STATUS.new; return `<span class="badge" style="background:${x[1]}">${x[0]}</span>`; };
const isDue = c => c.followUp && c.followUp <= today() && !['delivered', 'lost'].includes(c.status);
const custCar = (c, carMap) => [c.carId && carMap[c.carId], c.carText].filter(Boolean).join(' · ');
function saveToContacts(c, carMap) {
  const car = carMap ? custCar(c, carMap) : (c.carText || '');
  if (!window.Android || !Android.addContact) {  // iPhone / browser: open a contact card (vCard) → "Create New Contact"
    const v = s => String(s || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, ' ');
    const vcf = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + v(c.name), 'N:' + v(c.name) + ';;;;', c.phone && 'TEL;TYPE=CELL:' + v(c.phone), c.email && 'EMAIL:' + v(c.email),
      'NOTE:' + v(['Car Sales', car, c.source].filter(Boolean).join(' · ')), 'END:VCARD'].filter(Boolean).join('\r\n');
    const blob = new Blob([vcf], { type: 'text/vcard' }), name = (c.name || 'contact').replace(/[\\/:*?"<>|]/g, '') + '.vcf';
    if (!window.open(URL.createObjectURL(blob), '_blank')) webShareFile(name, 'text/vcard', blob);
    return;
  }
  Android.addContact(c.name || '', c.phone || '', c.email || '', ['Car Sales', car, c.source].filter(Boolean).join(' · '));
}
function waNumber(p) { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '6' + d; return d; }

let custQuery = '', custFilter = 'all', custBrand = '';
async function viewCustomers() {
  header('顾客 Customers', { action: '<button class="hbtn" id="addC">＋ 新增</button>' });
  const list = await all('customers');
  const cars = await all('cars');
  const carMap = Object.fromEntries(cars.map(c => [c.id, carName(c)]));
  const carById = Object.fromEntries(cars.map(c => [c.id, c]));
  const bOf = c => carById[c.carId] ? brandOf(carById[c.carId]) : '';  // brand follows the car the customer is interested in
  if (curBrand) list.splice(0, list.length, ...list.filter(c => !bOf(c) || bOf(c) === curBrand));
  const brands = [...new Set(list.map(bOf).filter(Boolean))].sort();
  if (!brands.includes(custBrand)) custBrand = '';
  M().innerHTML = `<div class="search"><input id="q" type="search" placeholder="🔍 搜索名字 / 电话 / IC / 车款…" value="${esc(custQuery)}"></div>
    ${brands.length > 1 ? '<div class="chips" id="cbrands"></div>' : ''}<div class="chips" id="chips"></div><div id="list"></div>`;
  if (list.length) $('#chips').insertAdjacentHTML('beforebegin', `<div class="card stats"><span>📊 本月</span><b>${monthCount(list, 'booked')}</b><small>订车</small><b>${monthCount(list, 'delivered')}</b><small>交车</small><b>${list.filter(c => (c.createdAt ? new Date(c.createdAt) : new Date(0)).toISOString().slice(0, 7) === today().slice(0, 7)).length}</b><small>新顾客</small></div>`);
  const chipDefs = [['all', '全部'], ['due', '⏰ 要跟进'], ...Object.entries(STATUS).map(([k, v]) => [k, v[0]])];
  const inBrand = c => !custBrand || bOf(c) === custBrand;
  const match = (c, f) => !inBrand(c) ? false : f === 'all' || (f === 'due' ? isDue(c) : (c.status || 'new') === f);
  const draw = () => {
    if ($('#cbrands')) $('#cbrands').innerHTML = [['', '全部牌子'], ...brands.map(b => [b, b])].map(([k, l]) =>
      `<button class="chip ${custBrand === k ? 'on' : ''}" data-b="${esc(k)}"><span>${esc(l)}</span> (${list.filter(c => !k || bOf(c) === k).length})</button>`).join('');
    $('#chips').innerHTML = chipDefs.map(([k, l]) => `<button class="chip ${custFilter === k ? 'on' : ''}" data-f="${k}"><span>${l}</span> (${list.filter(c => match(c, k)).length})</button>`).join('');
    const q = custQuery.toLowerCase();
    const f = list.filter(c => match(c, custFilter))
      .filter(c => [c.name, c.phone, c.ic, c.email, custCar(c, carMap)].join(' ').toLowerCase().includes(q))
      .sort((a, b) => (isDue(b) - isDue(a)) || ((b.updatedAt || 0) - (a.updatedAt || 0)));
    $('#list').innerHTML = f.length ? f.map(c => `
      <div class="card" data-id="${c.id}">
        <div class="top"><b>${brandTag(bOf(c))}${esc(c.name)}</b>${badge(c.status)}</div>
        <div class="muted">${esc([c.phone, custCar(c, carMap)].filter(Boolean).join(' · '))}</div>
        ${c.followUp && !['delivered', 'lost'].includes(c.status) ? `<div class="${isDue(c) ? 'due' : 'muted'}">⏰ 跟进: ${esc(c.followUp)}${isDue(c) ? '（到期）' : ''}</div>` : ''}
      </div>`).join('')
      : (list.length ? empty('🔍', '找不到') : empty('👥', '还没有顾客<br>按右上角「＋ 新增」'));
  };
  $('#q').oninput = e => { custQuery = e.target.value; draw(); };
  if ($('#cbrands')) $('#cbrands').onclick = e => { const b = e.target.closest('[data-b]'); if (b) { custBrand = b.dataset.b; draw(); } };
  $('#chips').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { custFilter = b.dataset.f; draw(); } };
  $('#list').onclick = e => { const el = e.target.closest('[data-id]'); if (el) push(() => viewCustomer(el.dataset.id)); };
  $('#addC').onclick = () => push(() => viewCustomerForm(null));
  draw();
}

async function viewCustomer(id) {
  const c = await get('customers', id);
  if (!c) { stack.pop(); render(); return; }
  const carMap = Object.fromEntries((await all('cars')).map(x => [x.id, carName(x)]));
  c.quotes = c.quotes || []; c.logs = c.logs || [];
  header('顾客资料', { back: true, action: '<button class="hbtn" id="edit">编辑</button>' });
  const tel = (c.phone || '').replace(/[^0-9+]/g, '');
  const cp = colourPhoto(await get('cars', c.carId || ''), c.colour);
  M().innerHTML = `
    ${cp ? `<img class="hero" src="${cp}">` : ''}
    <div class="card"><div class="top"><h2>${esc(c.name)}</h2>${tel ? '<button class="btn small wa" id="sendTo">📤 发给他</button>' : ''}${badge(c.status)}</div>
      ${kv('📱 电话', c.phone)}${kv('🪪 IC', c.ic)}${kv('✉️ Email', c.email)}${kv('🏠 地址', c.address)}
      ${kv('🚗 有兴趣的车', custCar(c, carMap))}${kv('🎨 颜色', c.colour)}${kv('📍 来源', c.source)}${kv('⏰ 跟进日期', c.followUp)}
      ${kv('🗓 建档日期', c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-GB') : '')}
      ${c.notes ? `<p class="notes">${esc(c.notes)}</p>` : ''}</div>
    ${tel ? `<div class="row"><button class="btn primary" id="call">📞 打电话</button><button class="btn wa" id="wa">💬 WhatsApp</button></div><button class="btn block" id="toContacts">📇 存到电话簿</button>` : ''}
    <div class="row"><button class="btn" id="st">🏷 改状态</button><button class="btn" id="fu">⏰ 跟进日期</button></div>
    <h3 class="sec">跟进记录</h3>
    <div class="card"><div class="inline"><input id="logIn" placeholder="例: 打了电话，星期六来试车"><button class="btn primary" id="logAdd">加</button></div>
      <div id="logs">${c.logs.map((l, i) => `<div class="log"><small>${esc(l.date)}</small>${esc(l.text)}<button class="x" data-dl="${i}">✕</button></div>`).join('')}</div></div>
    <h3 class="sec">贷款报价 (${c.quotes.length})</h3>
    <div id="quotes">${c.quotes.map((q, i) => `<div class="card">
        <div class="top"><b>${esc(q.carName || '车')}</b><small>${esc(q.date)}</small></div>
        <div>月供 <b class="price">${money(q.monthly)}</b> × ${q.years} 年</div>
        <small>车价 ${money(q.net)} · 首付 ${money(q.down)} · 贷款 ${money(q.P)} · ${q.rate}% ${methodName(q.method)}</small>
        <div class="row"><button class="btn small" data-sq="${i}">📤 分享</button><button class="btn small danger" data-dq="${i}">删除</button></div>
      </div>`).join('') || '<p class="muted">还没有。去「贷款」页算好后按「存到顾客」。</p>'}</div>
    <h3 class="sec">📄 VSO · 月供图</h3>
    <div class="row"><button class="btn primary" id="vso">📄 ${c.vso ? '打开 VSO' : '填写 VSO'}</button><button class="btn" id="epp">🎁 扣 Rebate 月供图</button></div>
    <div class="row"><button class="btn" id="bal">💰 LOU 出了 · 算余额</button><button class="btn" id="ehak">🚗 车到了 · EHAK 信</button></div>
    <button class="btn block" id="refund">💸 Refund 退款表（Full loan / Cancel）</button>
    <h3 class="sec">📁 顾客文件 (${(c.files || []).length})</h3>
    <div class="card"><div id="files">${(c.files || []).map((f, i) => `<div class="log"><small>${esc(f.date)}</small>${isPdf(f) ? '📄' : '🖼'} <a href="#" data-of="${i}">${esc(f.name)}</a><button class="x" data-df="${i}">✕</button></div>`).join('') || '<p class="muted">放 IC、糧單、银行批准信、VSO 签名照等</p>'}</div>
      <div class="row"><label class="btn">＋ 加文件 / 拍照<input type="file" id="fileIn" accept="image/*,application/pdf" multiple hidden></label>
      <button class="btn primary" id="mkPdf">📑 合成一个 PDF</button></div></div>
    <button class="btn danger block" id="del">🗑 删除顾客</button>`;
  $('#vso').onclick = () => push(() => viewVso(id));
  $('#epp').onclick = () => push(() => viewEpp(id));
  $('#bal').onclick = () => push(() => viewBal(id));
  $('#ehak').onclick = () => push(() => viewEhak(id));
  $('#refund').onclick = () => push(() => viewRefund(id));
  $('#fileIn').onchange = async e => {
    c.files = c.files || [];
    for (const f of e.target.files) {
      const data = isPdf(f) ? await readDataURL(f) : await compressImage(f, 2000, 0.85);
      c.files.push({ name: f.name || ('photo-' + Date.now() + '.jpg'), type: isPdf(f) ? 'application/pdf' : 'image/jpeg', data, date: today() });
    }
    await save(); toast('已加入'); render();
  };
  $('#files').onclick = async e => {
    const o = e.target.closest('[data-of]');
    if (o) { e.preventDefault(); const f = c.files[+o.dataset.of]; isPdf(f) ? openDataFile(f.name, f.data, 'application/pdf') : openViewer([f], 0); return; }
    const d = e.target.closest('[data-df]');
    if (d && await ask('删除这个文件？', '删除')) { c.files.splice(+d.dataset.df, 1); await save(); render(); }
  };
  $('#mkPdf').onclick = () => mergeCustomerPdf(c);

  const save = async () => { c.updatedAt = Date.now(); await put('customers', c); };
  $('#edit').onclick = () => push(() => viewCustomerForm(id));
  if (tel) {
    $('#call').onclick = () => openUrl('tel:' + tel);
    $('#wa').onclick = () => openUrl('https://wa.me/' + waNumber(c.phone));
    $('#toContacts').onclick = () => saveToContacts(c, carMap);
    $('#sendTo').onclick = () => sendToCustomer(c, save);
  }
  $('#st').onclick = () => {
    const o = modal(`<h3>改状态</h3>${Object.entries(STATUS).map(([k, v]) => `<div class="pick" data-s="${k}">${badge(k)} ${k === c.status ? '✓' : ''}</div>`).join('')}`);
    o.querySelector('.sheet').onclick = async e => {
      const el = e.target.closest('[data-s]'); if (!el) return;
      setStatus(c, el.dataset.s); await save(); closeModal(); render();
    };
  };
  $('#fu').onclick = () => {
    const o = modal(`<h3>跟进日期</h3><input type="date" id="fuIn" value="${esc(c.followUp || '')}">
      <div class="row"><button class="btn" data-d="1">明天</button><button class="btn" data-d="3">3 天后</button><button class="btn" data-d="7">1 星期</button></div>
      <div class="row"><button class="btn danger" id="fuClr">清除</button><button class="btn primary" id="fuOk">确定</button></div>`);
    o.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
      const d = new Date(); d.setDate(d.getDate() + +b.dataset.d);
      o.querySelector('#fuIn').value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    });
    o.querySelector('#fuClr').onclick = async () => { c.followUp = ''; await save(); closeModal(); render(); };
    o.querySelector('#fuOk').onclick = async () => {
      c.followUp = o.querySelector('#fuIn').value;
      if (c.followUp && (c.status || 'new') === 'new') c.status = 'follow';
      await save(); closeModal(); render();
    };
  };
  $('#logAdd').onclick = async () => {
    const t = val('logIn'); if (!t) return;
    c.logs.unshift({ date: today(), text: t }); await save(); render();
  };
  $('#logs').onclick = async e => {
    const b = e.target.closest('[data-dl]'); if (!b) return;
    if (!await ask('删除这条记录？', '删除')) return;
    c.logs.splice(+b.dataset.dl, 1); await save(); render();
  };
  $('#quotes').onclick = async e => {
    const s = e.target.closest('[data-sq]');
    if (s) { shareText(quoteText(c.quotes[+s.dataset.sq])); return; }
    const d = e.target.closest('[data-dq]');
    if (d) {
      if (!await ask('删除这个报价？', '删除')) return;
      c.quotes.splice(+d.dataset.dq, 1); await save(); render();
    }
  };
  $('#del').onclick = async () => {
    if (!await ask(`确定删除顾客「${c.name}」？所有记录会不见。`, '删除')) return;
    await del('customers', id); toast('已删除'); stack.pop(); render();
  };
}

async function viewCustomerForm(id, preset = {}) {
  const c = id ? await get('customers', id)
    : Object.assign({ id: uid(), status: 'new', quotes: [], logs: [], createdAt: Date.now() }, preset);
  if (!c) { stack.pop(); render(); return; }
  const cars = (await brandCars()).sort(carSort);
  header(id ? '编辑顾客' : '新增顾客', { back: true });
  M().innerHTML = `<div class="card form">
    ${field('name', '名字 Name *', c.name)}
    ${field('phone', '电话 Phone', c.phone, 'tel', 'placeholder="例: 012-3456789"')}
    ${field('ic', 'IC / 身份证号码', c.ic)}
    ${field('email', 'Email', c.email, 'email')}
    ${area('address', '地址 Address', c.address)}
    <label for="carId">有兴趣的车</label>
    <select id="carId"><option value="">— 没选 —</option>${cars.map(x => `<option value="${x.id}" ${x.id === c.carId ? 'selected' : ''}>${esc(carName(x))}</option>`).join('')}</select>
    <label for="colour">颜色 Colour</label><select id="colour">${colourOpts(cars.find(x => x.id === c.carId), c.colour)}</select>
    ${field('carText', '其他车款 / 要求', c.carText)}
    ${field('source', '来源 Source', c.source, 'text', 'placeholder="Walk-in / Facebook / 朋友介绍…" list="srcList"')}
    <datalist id="srcList"><option>Walk-in</option><option>Facebook</option><option>Instagram</option><option>TikTok</option><option>Mudah</option><option>${getSettings().lang === 'en' ? 'Referral' : '朋友介绍 Referral'}</option><option>Roadshow</option></datalist>
    <label for="status">状态</label>
    <select id="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === (c.status || 'new') ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>
    ${field('followUp', '跟进日期 Follow-up', c.followUp, 'date')}
    ${area('notes', '备注 Notes', c.notes, '预算、trade-in、贷款情况…')}
  </div>
  <button class="btn primary block" id="save">💾 保存</button>`;
  $('#carId').onchange = () => { $('#colour').innerHTML = colourOpts(cars.find(x => x.id === val('carId')), val('colour')); };
  $('#save').onclick = async () => {
    const name = val('name');
    if (!name) { toast('请填名字'); return; }
    Object.assign(c, {
      name, phone: val('phone'), ic: val('ic'), email: val('email'), address: val('address'),
      carId: val('carId'), colour: val('colour'), carText: val('carText'), source: val('source'), status: val('status'),
      followUp: val('followUp'), notes: val('notes'), updatedAt: Date.now()
    });
    await put('customers', c);
    toast('已保存');
    if (!id && c.phone && window.Android) saveToContacts(c, Object.fromEntries(cars.map(x => [x.id, carName(x)])));  // new customer → straight to phone contacts
    stack.pop();
    if (!id) stack.push(() => viewCustomer(c.id));
    render();
  };
}

// ================= VSO (Vehicle Sales Order) =================
// OTR (private) = selling price + road tax + registration + number plate + HP endorsement RM50 (Proton price lists; see vsoDefaults)
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const icAge = ic => {
  const d = String(ic || '').replace(/\D/g, ''); if (d.length < 6) return '';
  const now = new Date(), yy = +d.slice(0, 2), mm = +d.slice(2, 4), dd = +d.slice(4, 6);
  const y = yy + (yy > now.getFullYear() % 100 ? 1900 : 2000);
  let age = now.getFullYear() - y; if (now.getMonth() + 1 < mm || (now.getMonth() + 1 === mm && now.getDate() < dd)) age--;
  return age > 0 && age < 120 ? age : '';
};
const ageBand = a => !a ? '' : a < 21 ? '<21' : a <= 30 ? '21-30' : a <= 40 ? '31-40' : a <= 50 ? '41-50' : '>50';
const PROFILE = {
  marital: ['婚姻', ['Single', 'Married']],
  race: ['种族', ['Malay', 'Indian', 'Chinese', 'Others']],
  income: ['收入 (RM)', ['<1,000', '1,000-2,999', '3,000-4,999', '5,000-6,999', '>7,000']],
  buyer: ['买家类型', ['New Car Buyer', 'Replacement Car Buyer', 'Additional Car Buyer']],
  job: ['职业', ['Civil Servant', 'Retired', 'Private Employee', 'Homemaker', 'Self Employed', 'Student', 'Others']],
  age: ['年龄', ['<21', '21-30', '31-40', '41-50', '>50']],
  channel: ['联络方式', ['Email', 'Phone', 'SMS', 'Direct Mail']],
};
// checkbox centres on forms/vso.jpg (1100×1650)
const VSO_BOX = {
  marital: { Single: [615, 765], Married: [723, 765] },
  race: { Malay: [615, 792], Indian: [723, 792], Chinese: [816, 792], Others: [912, 792] },
  income: { '<1,000': [615, 820], '1,000-2,999': [762, 820], '3,000-4,999': [912, 818], '5,000-6,999': [615, 847], '>7,000': [762, 847] },
  buyer: { 'New Car Buyer': [615, 875], 'Replacement Car Buyer': [803, 875], 'Additional Car Buyer': [615, 902] },
  job: { 'Civil Servant': [615, 930], Retired: [762, 930], 'Private Employee': [912, 932], Homemaker: [615, 957], 'Self Employed': [762, 957], Student: [912, 958], Others: [615, 986] },
  age: { '<21': [616, 1013], '21-30': [704, 1013], '31-40': [800, 1013], '41-50': [892, 1013], '>50': [985, 1013] },
  channel: { Email: [725, 1061], Phone: [842, 1061], SMS: [950, 1061], 'Direct Mail': [725, 1087] },
};
const VSO_NUMS = ['nsp', 'inspect', 'metallic', 'acc', 'plate', 'otherAmt', 'rebate', 'rebateTI', 'rebateGov', 'rebateJS', 'reg', 'roadTax', 'hpFee', 'ins', 'insured', 'booking', 'loan'];

function vsoDefaults(c, car) {
  const s = getSettings(), q = (c.quotes || [])[0];
  const price = num(car && car.price), rt = num(car && car.roadTax);
  const d = new Date();
  // official private fees: PHEV reg RM150 + plate RM50; EV (e.MAS 5/7) reg RM300 + EV plate RM98
  // cars that carry their own fees (Toyota seeds: reg / plate / Puspakom) use them as-is
  const phev = /phev/i.test(car ? car.id + carName(car) : c.carText || '');
  const reg = car && car.reg != null ? num(car.reg) : phev ? 150 : 300, plate = car && car.plate != null ? num(car.plate) : phev ? 50 : 98;
  const insp = num(car && car.insp);
  const v = {
    vsoNo: '', date: today(), model: car ? carName(car) : (c.carText || ''), year: String(d.getFullYear()), colour: c.colour || '',
    finance: '', loan: q ? round2(q.P) : '', years: q ? q.years : (car && car.loanYears) || s.years,
    nsp: price ? round2(price - rt - reg - plate - insp - 50) : '', inspect: insp || '', metallic: '', acc: '', plate: price && plate ? plate : '', otherName: '', otherAmt: '',
    rebate: num(car && car.rebate) || '', rebateTI: '', rebateGov: '', rebateJS: '', reg, roadTax: rt || '', hpFee: 50,
    ins: '', insured: num(car && car.insured) || '', insCo: '', coverNote: '', ncb: '',
    booking: '', receipt: '', delivMonth: '', delivYear: String(d.getFullYear()),
    marital: '', race: '', income: '', buyer: 'New Car Buyer', job: '', age: ageBand(icAge(c.ic)), channel: 'Phone',
  };
  if (q && !price) { v.nsp = round2(q.price); v.rebate = q.disc || ''; }
  return v;
}
const REBATES = [['rebate', 'Official'], ['rebateTI', 'Trade-in'], ['rebateGov', 'Gov & Corp'], ['rebateJS', 'Dealer']];
const rebateSum = v => REBATES.reduce((s, [k]) => s + num(v[k]), 0);
function vsoTotals(v) {
  const n = k => num(v[k]);
  const sales = n('nsp');
  const A = sales + n('inspect') + n('metallic') + n('acc') + n('plate') + n('otherAmt') - rebateSum(v);
  const B = n('reg') + n('roadTax') + n('hpFee') + n('ins');
  const total = A + B, amount = total - n('booking'), fin = n('loan');
  return { sales, A, B, total, amount, fin, cust: amount - fin };
}

// Dealer header on the VSO, saved per brand (Toyota's company/address never touches Proton's)
const DEALER_KEY = 'carsales_dealers';
const getDealers = () => { try { return JSON.parse(localStorage.getItem(DEALER_KEY) || '{}'); } catch (e) { return {}; } };
const brandOf = car => ((car && car.brand) || 'e.MAS').trim() || 'e.MAS';
const isEmas = b => /^e\.?mas$/i.test(b);  // the VSO template is the e.MAS (Jewel Sonic) one
const protonForm = b => isEmas(b) || /^proton$/i.test(b);  // the template is a Proton form: keep its logo and Proton contacts
const getDealer = brand => getDealers()[brand.toLowerCase()] || null;  // null = keep what the template prints
const BRAND_LOGOS = { 'e.mas': 'logos/emas.png', proton: 'logos/proton.png', mazda: 'logos/mazda.png', byd: 'logos/byd.png', chery: 'logos/chery.png', jaecoo: 'logos/jaecoo.png', jetour: 'logos/jetour.png', zeekr: 'logos/zeekr.png', xpeng: 'logos/xpeng.png', mitsubishi: 'logos/mitsubishi.png', toyota: 'logos/toyota.png', honda: 'logos/honda.png', perodua: 'logos/perodua.png' };  // bundled logos; a logo the user uploads wins
const brandTag = b => !b ? '' : BRAND_LOGOS[b.toLowerCase()] ? `<img class="btag" src="${BRAND_LOGOS[b.toLowerCase()]}" alt="${esc(b)}">` : `<span class="btag t">${esc(b)}</span>`;
const brandLogo = (brand, d) => (d && d.logo) || BRAND_LOGOS[brand.toLowerCase()] || '';
function setDealer(brand, d) { const all = getDealers(); all[brand.toLowerCase()] = d; localStorage.setItem(DEALER_KEY, JSON.stringify(all)); }

const JS_DEALER = { company: 'JEWEL SONIC SDN BHD (1355257-P)', address: '2AT-8, GROUND FLOOR\nIOI CITY MALL, LEBUH IRC, IOI RESORT CITY\n62502 PUTRAJAYA, WILAYAH PERSEKUTUAN', tel: '03-89586262 HP: 011-16228871', bank: 'RHB BANK 2160 3900 0069 07\nIOI PUTRAJAYA' };
const dealerFor = brand => getDealer(brand) || (isEmas(brand) ? JS_DEALER : { company: '', address: '', tel: '' });
async function dealerOf(c) { const car = c.carId ? await get('cars', c.carId) : null; return dealerFor(brandOf(car)); }
const dealerHead = d => [d.company, ...(d.address || '').split('\n')].map(s => s.trim()).filter(Boolean);
async function viewVso(id) {
  const c = await get('customers', id);
  if (!c) { stack.pop(); render(); return; }
  const cars = (await brandCars()).sort(carSort);
  const car = cars.find(x => x.id === c.carId);
  const v = Object.assign(vsoDefaults(c, car), c.vso || {});
  const brand = brandOf(car), dl = dealerFor(brand);
  header('VSO · ' + c.name, { back: true });
  const f = (k, label, type = 'text', ph = '') => field('v_' + k, label, v[k], type, `${type === 'number' ? 'inputmode="decimal"' : ''} placeholder="${esc(ph)}"`);
  const sel = k => `<label for="v_${k}">${PROFILE[k][0]}</label><select id="v_${k}"><option value="">—</option>${PROFILE[k][1].map(o => `<option ${o === v[k] ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  M().innerHTML = `<div id="vsoWrap">
    <p class="muted">顾客名字、IC、地址、电话、Email 会自动从顾客资料拿。价钱已按价钱表拆好，全部可以改。</p>
    <div class="card form"><h3>经销商 Dealer · ${esc(brand)}</h3>
      <p class="muted" style="margin:0">填一次就记住，以后 ${esc(brand)} 的 VSO 都用这个，不影响其他牌子。</p>
      ${field('d_company', '公司名 Company (含注册号)', dl.company)}
      ${area('d_address', '地址 Address（最多 3 行）', dl.address)}
      ${field('d_tel', '电话 Tel', dl.tel)}
      ${field('d_email', 'Email（VSO 底部 Please Note 用）', dl.email || '', 'email')}
      ${area('d_bank', '银行户口 Bank account（Balance 表用）', dl.bank || '')}
      ${protonForm(brand) ? '' : `<label>${esc(brand)} Logo（右上角）</label>
      <div class="row"><img id="d_logoImg" src="${brandLogo(brand, dl)}" style="max-height:60px;max-width:160px;${brandLogo(brand, dl) ? '' : 'display:none'}">
        <label class="btn">🖼 选 Logo 图<input type="file" id="d_logo" accept="image/*" hidden></label></div>`}</div>
    <div class="card form"><h3>车 & 贷款</h3>
      ${f('vsoNo', 'VSO No')}${f('date', '日期 Date', 'date')}
      ${f('model', 'Model / Description')}${f('year', 'Year Make')}<label for="v_colour">颜色 Colour</label><select id="v_colour">${colourOpts(car, v.colour)}</select>
      ${f('finance', 'Finance Company 银行', 'text', '例: Maybank')}${f('loan', 'Loan 贷款额 (RM)', 'number', 'Full loan 就填全额')}${f('years', 'Period 年', 'number')}
      ${f('booking', 'Booking Fee (RM)', 'number')}${f('receipt', 'Booking 收据号码')}</div>
    <div class="card form"><h3>价钱 (RM)</h3>
      ${f('nsp', 'Net Selling Price', 'number')}${f('inspect', 'Inspection & Handling', 'number')}${f('metallic', 'Metallic Paint', 'number')}
      ${f('acc', 'Accessories Package', 'number')}${f('plate', 'Number Plate', 'number')}${f('otherName', 'OTHER 名称')}${f('otherAmt', 'OTHER (RM)', 'number')}
      ${f('rebate', 'Official Rebate', 'number')}${f('rebateTI', 'Trade-in Rebate', 'number')}${f('rebateGov', 'Government & Corporate Rebate', 'number')}${f('rebateJS', 'Dealer Rebate', 'number')}${f('reg', 'Registration Fee', 'number')}${f('roadTax', 'Road Tax', 'number')}${f('hpFee', 'H.P Ownership Claim Fee', 'number')}
      ${f('ins', '保险 Insurance Payment', 'number')}${f('insured', 'Insured Value', 'number')}${f('insCo', 'Insurance Company')}${f('coverNote', 'Cover Note No')}${f('ncb', 'NCB %', 'number')}
      <div id="vTot"></div></div>
    <div class="card form"><h3>Customer Profile</h3>${Object.keys(PROFILE).map(sel).join('')}
      ${f('delivMonth', '交车月份 Delivery month', 'text', '例: January')}${f('delivYear', '交车年份', 'number')}</div>
    <div class="row"><button class="btn" id="vSave">💾 保存</button><button class="btn primary" id="vPdf">📄 生成 VSO PDF</button></div></div>`;
  const read = () => {
    for (const k of Object.keys(v)) { const el = document.getElementById('v_' + k); if (el) v[k] = el.value.trim(); }
    return v;
  };
  const tot = () => {
    const t = vsoTotals(read());
    $('#vTot').innerHTML = `${kv('Total Sales Price (A)', money(t.A))}${kv('Sub Total (B)', money(t.B))}${kv('Total (A+B)', money(t.total))}
      ${kv('Balance Finance', money(t.fin))}${t.cust < 0 ? kv('退现金给顾客 Refund', money(-t.cust)) : kv('Balance Customer', money(t.cust))}`;
  };
  $('#vsoWrap').addEventListener('input', tot); tot();
  const persist = async () => {
    const d = { company: val('d_company'), address: $('#d_address').value.trim(), tel: val('d_tel') };
    if (val('d_email')) d.email = val('d_email');
    if ($('#d_bank').value.trim()) d.bank = $('#d_bank').value.trim();
    if (dl.logo) d.logo = dl.logo;
    if (d.logo || getDealer(brand) || JSON.stringify(d) !== JSON.stringify(dl)) setDealer(brand, d);
    c.vso = read(); if (num(c.vso.booking)) advance(c, 'booked'); c.updatedAt = Date.now(); await put('customers', c); };
  $('#vSave').onclick = async () => { await persist(); toast('已保存'); };
  if ($('#d_logo')) $('#d_logo').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { dl.logo = await compressImage(f, 400, 0.9); $('#d_logoImg').src = dl.logo; $('#d_logoImg').style.display = ''; await persist(); toast('Logo 已保存'); }
    catch (err) { toast('读不到这张图'); }
  };
  $('#vPdf').onclick = async () => {
    await persist();
    toast('生成中…');
    try {
      const url = await vsoPdf(c, c.vso);
      shareDataFile(`VSO ${c.vso.vsoNo || ''} ${c.name}.pdf`.replace(/\s+/g, ' '), url, 'application/pdf');
    } catch (e) { toast('出错: ' + e.message); }
  };
}

async function vsoCanvas(c, v) {
  const s = getSettings(), t = vsoTotals(v);
  const img = await loadImg('forms/vso.jpg');
  const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  const g = cv.getContext('2d');
  g.drawImage(img, 0, 0);
  g.fillStyle = '#fff'; g.fillRect(712, 188, 94, 36);   // clear the hand-written number on the template
  const car = c.carId ? await get('cars', c.carId) : null, brand = brandOf(car), dl = getDealer(brand);
  if (dl || !isEmas(brand)) {
    // replace the printed Jewel Sonic header / branch name with this brand's saved dealer
    g.fillStyle = '#fff'; g.fillRect(40, 70, 560, 108); g.fillRect(770, 230, 278, 20);
    const d = dl || { company: '', address: '', tel: '' };
    g.fillStyle = '#000'; g.textBaseline = 'alphabetic';
    g.font = 'bold 17px sans-serif'; g.fillText(d.company, 52, 92, 540);
    g.font = '14px sans-serif';
    d.address.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 3).forEach((l, i) => g.fillText(l, 52, 113 + i * 20, 540));
    if (d.tel) g.fillText('TEL : ' + d.tel, 52, 173, 540);
    g.font = 'bold 13px sans-serif'; g.fillText(d.company.replace(/\s*\(.*?\)\s*/g, ' ').trim(), 778, 245, 265);
    vsoNote(g, d, protonForm(brand));
    if (!protonForm(brand)) {  // Proton logo → brand name
      g.fillStyle = '#fff'; g.fillRect(890, 45, 165, 135);
      if (brandLogo(brand, d)) {
        const lg = await loadImg(brandLogo(brand, d)), sc = Math.min(160 / lg.naturalWidth, 125 / lg.naturalHeight);
        const w = lg.naturalWidth * sc, h = lg.naturalHeight * sc;
        g.drawImage(lg, 970 - w / 2, 112 - h / 2, w, h);
      } else { g.fillStyle = '#000'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText(brand.toUpperCase(), 970, 125, 160); g.textAlign = 'left'; }
    }
  }
  g.fillStyle = '#0b2a8a'; g.textBaseline = 'alphabetic';
  const txt = (x, y, str, size = 15, max) => { if (str === '' || str == null) return; g.font = `${size}px sans-serif`; g.fillText(String(str), x, y, max); };
  const rm = (y, val, x = 440) => { if (!num(val) && val !== 0) return; g.font = '15px sans-serif'; g.textAlign = 'right'; g.fillText(round2(num(val)).toLocaleString('en-MY', { minimumFractionDigits: 2 }), x, y); g.textAlign = 'left'; };
  const addr = String(c.address || '').replace(/\s*\n\s*/g, ', ');
  const lines = []; let cur = '';
  for (const w of addr.split(' ')) { const tryL = cur ? cur + ' ' + w : w; g.font = '14px sans-serif'; if (g.measureText(tryL).width > 455 && cur) { lines.push(cur); cur = w; } else cur = tryL; }
  if (cur) lines.push(cur);
  txt(715, 214, v.vsoNo, 18); txt(925, 213, v.date ? v.date.split('-').reverse().join('/') : '', 14);
  txt(172, 245, c.name); txt(172, 270, c.ic);
  lines.slice(0, 3).forEach((l, i) => txt(172, 293 + i * 21, l, 14, 455));
  txt(172, 357, c.phone); txt(172, 382, c.email, 14, 380);
  txt(733, 270, s.sales || DEFAULTS.sales); txt(690, 292, s.phone || DEFAULTS.phone);
  txt(762, 334, v.finance); txt(690, 357, num(v.loan) ? money(v.loan) : '');
  txt(697, 382, v.years ? v.years + ' years' : ''); txt(842, 382, v.years ? num(v.years) * 12 : '');
  txt(742, 405, v.model, 14, 305); txt(642, 427, v.year); txt(835, 427, v.colour, 14, 210);
  rm(449, v.nsp); rm(604, t.sales); rm(630, v.inspect); rm(655, v.metallic); rm(681, v.acc); rm(707, v.plate);
  txt(105, 733, v.otherName, 14, 230); rm(733, v.otherAmt);
  // breakdown on the blank row above 'Less Rebate', total on the rebate row
  const rb = REBATES.filter(([k]) => num(v[k])); if (rb.length > 1) txt(70, 784, rb.map(([k, l]) => l + ' ' + round2(num(v[k])).toLocaleString('en-MY')).join(' + '), 12, 265);
  if (rebateSum(v)) rm(809, -rebateSum(v));
  rm(835, t.A); rm(886, t.A);
  rm(912, v.reg); rm(937, v.roadTax); rm(963, v.hpFee); rm(989, v.ins);
  txt(275, 1009, num(v.insured) ? round2(num(v.insured)).toLocaleString('en-MY') : '', 14);
  txt(268, 1030, v.insCo, 14, 180); txt(225, 1048, v.coverNote, 12, 85); txt(375, 1048, v.ncb, 13);
  rm(1072, t.B); rm(1098, t.total);
  rm(475, t.total, 1045); txt(592, 578, v.receipt, 13, 125); rm(579, v.booking, 1045);
  rm(657, t.amount, 1045); if (t.cust < 0) { g.font = '15px sans-serif'; g.textAlign = 'right'; g.fillText('Refund ' + round2(-t.cust).toLocaleString('en-MY', { minimumFractionDigits: 2 }), 1045, 683); g.textAlign = 'left'; } else rm(683, t.cust, 1045); rm(709, t.fin, 1045);
  g.font = 'bold 22px sans-serif'; g.textAlign = 'center';
  for (const k of Object.keys(VSO_BOX)) { const p = VSO_BOX[k][v[k]]; if (p) g.fillText('✓', p[0], p[1] + 8); }
  g.textAlign = 'left';
  txt(255, 1355, v.delivMonth, 13); txt(384, 1355, String(v.delivYear || '').slice(-2), 13);
  return cv;
}
// the printed 'Please Note' names Jewel Sonic and Proton's contacts: redraw it with this dealer's
function vsoNoteText(d, emas) {
  const co = (d.company || '').replace(/\s*\(.*?\)\s*/g, ' ').trim() || 'the Company';
  const contact = emas ? 'by email at customercare@proton.com or telephone 1-800-888-398'
    : [d.email && 'by email at ' + d.email, d.tel && 'telephone ' + d.tel].filter(Boolean).join(' or ') || 'at the Sales Office';
  return [`All cheques should be made payable to ${co}. If any payment to the company is made by CASH, then insist on an Official Receipt immediately. Upon any payment to the company, you should insist on an Official Receipt and if you have not received any Official Receipt within 7 days of payment, please notify the Sales Office immediately.`,
    `The Company may use the information provided herein for any purpose related to the sale of the vehicle, and/or accessories to you and any other purpose as reasonably determined by the Company or ${emas ? 'the DRB HICOM Group' : 'its related companies'} from time to time. The company may disclose the information provided herein to any third party in order to carry out the abovementioned purposes. The information we have requested in this form is obligatory and your failure to provide accurately the information requested herein may result in the Company not being able to carry out the sale of the vehicle and/or accessories to you. Should you wish to access and correct the information you have provided herein, please contact the Company ${contact}.`,
    emas ? 'I have read the Personal Data Protection Notice at (http://www.proton.com/pdpa) and agree to my personal information being processed in accordance with the said Notice.'
      : "I have read the Company's Personal Data Protection Notice and agree to my personal information being processed in accordance with the said Notice."];
}
function vsoNote(g, d, emas) {
  g.fillStyle = '#fff'; g.fillRect(48, 1137, 1010, 160);
  g.fillStyle = '#000'; g.font = '12px sans-serif'; g.textBaseline = 'alphabetic';
  let y = 1150;
  for (const para of vsoNoteText(d, emas)) {
    let cur = '';
    for (const w of para.split(' ')) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > 1000 && cur) { g.fillText(cur, 55, y); y += 15; cur = w; } else cur = t; }
    g.fillText(cur, 55, y); y += 22;
  }
}
console.assert(vsoNoteText({ company: 'ABC Motor Sdn Bhd (123-X)', tel: '03-1234', email: 'a@b.my' }, false).join(' ').match(/ABC Motor Sdn Bhd\.[\s\S]*a@b\.my or telephone 03-1234/) && !/proton|Jewel|DRB/i.test(vsoNoteText({ company: 'X' }, false).join(' ')), 'vsoNoteText');

async function vsoPdf(c, v) {
  const cv = await vsoCanvas(c, v);
  const pdf = await PDFLib.PDFDocument.create();
  const jpg = await pdf.embedJpg(cv.toDataURL('image/jpeg', 0.92));
  const page = pdf.addPage([528, 792]);
  page.drawImage(jpg, { x: 0, y: 0, width: 528, height: 792 });
  return pdf.saveAsBase64({ dataUri: true });
}

// ================= Vehicle Balance Payment Form (after the bank's LOU) =================
// rows follow the dealer's Excel form; [key, label, section] — 'p' adds to price, 'd' is a discount
const BAL_ROWS = [['nsp', 'Gov.App.nett selling Price', 'p'], ['reg', 'Regn Fee/Transfer Fee', 'p'], ['roadTax', 'Road Tax', 'p'], ['own', 'Ownership Claim', 'p'],
  ['inter', 'Interchange fee', 'p'], ['plate', 'Number Plate', 'p'], ['pusp', 'Puspakom Fees (B2)', 'p'], ['ins', 'Insurance Premium', 'p'], ['acc', 'Accessories', 'p'],
  ['charger', 'Charger 22KW', 'p'], ['admin', 'Others (Admin CC)', 'p'],
  ['pronet', 'Pronet Discount', 'd'], ['gov', 'Government Rebate', 'd'], ['ucm', 'UCM Trade In Rebate', 'd'], ['js', 'Dealer Rebate', 'd'], ['othDisc', 'Others', 'd']];
const BAL_PAY = [['deposit', 'Deposit'], ['pay1', 'Balance payment'], ['pay2', 'Balance payment'], ['pay3', 'Balance payment']];
function balDefaults(c, car) {
  const v = Object.assign(vsoDefaults(c, car), c.vso || {});
  return { date: today(), vsoNo: v.vsoNo, model: v.model, year: v.year, chassis: (c.ehak && c.ehak.chassis) || '', colour: v.colour,
    nsp: v.nsp, reg: v.reg, roadTax: v.roadTax, own: v.hpFee, inter: '', plate: v.plate, pusp: '', ins: v.ins, insCo: v.insCo, acc: v.acc, charger: '', admin: '',
    pronet: v.rebate, gov: v.rebateGov, ucm: v.rebateTI, js: v.rebateJS, othDisc: '',
    loan: v.loan, months: num(v.years) ? num(v.years) * 12 : '', rate: '', bank: v.finance,
    deposit: v.booking, depOR: v.receipt, pay1: '', pay1OR: '', pay2: '', pay2OR: '', pay3: '', pay3OR: '', remark: '' };
}
function balTotals(b) {
  const sum = s => BAL_ROWS.filter(r => r[2] === s).reduce((a, [k]) => a + num(b[k]), 0);
  const total = sum('p'), afterDisc = total - sum('d'), afterLoan = afterDisc - num(b.loan);
  return { total, afterDisc, afterLoan, short: afterLoan - BAL_PAY.reduce((a, [k]) => a + num(b[k]), 0) };
}
console.assert(balTotals({ nsp: 123152, reg: 300, own: 50, plate: 98, pusp: 200, ins: 3899.6, pronet: 4000, gov: 1000, ucm: 5000, loan: 108000, deposit: 100 }).short.toFixed(2) === '9599.60', 'balTotals');

async function viewBal(id) {
  const c = await get('customers', id);
  if (!c) { stack.pop(); render(); return; }
  const car = await get('cars', c.carId || '');
  const b = Object.assign(balDefaults(c, car), c.bal || {});
  header('Balance · ' + c.name, { back: true });
  const f = (k, label, type = 'number') => field('b_' + k, label, b[k], type, type === 'number' ? 'inputmode="decimal"' : '');
  M().innerHTML = `<div id="balWrap">
    <p class="muted">资料从 VSO 自动带过来，全部可以改。LOU 批的贷款额填在 Loan Amt。</p>
    <div class="card form"><h3>车</h3>${f('date', '日期 Date', 'date')}${f('vsoNo', 'VSO No', 'text')}${f('model', 'Model', 'text')}${f('year', 'YM', 'text')}
      ${f('chassis', 'Chassis No', 'text')}<label for="b_colour">颜色 Colour</label><select id="b_colour">${colourOpts(car, b.colour)}</select></div>
    <div class="card form"><h3>价钱 (RM)</h3>${BAL_ROWS.filter(r => r[2] === 'p').map(([k, l]) => f(k, l)).join('')}${f('insCo', 'Insurance Co', 'text')}</div>
    <div class="card form"><h3>Discount (RM)</h3>${BAL_ROWS.filter(r => r[2] === 'd').map(([k, l]) => f(k, l)).join('')}</div>
    <div class="card form"><h3>Loan (LOU)</h3>${f('loan', 'Loan Amt (RM)')}${f('months', 'Months')}${f('rate', 'Rate %')}${f('bank', 'Bank', 'text')}</div>
    <div class="card form"><h3>已付 Payment</h3>${BAL_PAY.map(([k, l]) => f(k, l + ' (RM)') + f(k + 'OR', 'OR No', 'text')).join('')}${f('remark', 'Remarks', 'text')}</div>
    <div class="card" id="bTot"></div>
    <div class="row"><button class="btn" id="bSave">💾 保存</button><button class="btn primary" id="bPdf">📄 生成 PDF</button></div></div>`;
  const read = () => { for (const k of Object.keys(b)) { const el = document.getElementById('b_' + k); if (el) b[k] = el.value.trim(); } return b; };
  const tot = () => {
    const t = balTotals(read());
    $('#bTot').innerHTML = kv('Total', money(t.total)) + kv('扣 Discount 后', money(t.afterDisc)) + kv('扣 Loan 后 顾客要付', money(t.afterLoan))
      + (t.short > 0 ? kv('还欠 Short payment', money(t.short)) : t.short < 0 ? kv('多付 Overpaid', money(-t.short)) : kv('已付清 Fully paid', money(0)));
  };
  $('#balWrap').addEventListener('input', tot); tot();
  const persist = async () => { c.bal = read(); advance(c, 'lou'); c.updatedAt = Date.now(); await put('customers', c); };
  $('#bSave').onclick = async () => { await persist(); toast('已保存'); };
  $('#bPdf').onclick = async () => {
    await persist(); toast('生成中…');
    try { shareDataFile(`Balance Payment ${c.name}.pdf`, await balPdf(c, c.bal), 'application/pdf'); } catch (e) { toast('出错: ' + e.message); }
  };
}

async function balPdf(c, b) {
  const s = getSettings(), t = balTotals(b), dl = await dealerOf(c);
  const W = 1240, H = 1754, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#000';
  const tx = (x, y, str, size = 22, bold = '', align = 'left') => { if (str === '' || str == null) return; g.font = `${bold} ${size}px sans-serif`; g.textAlign = align; g.fillText(String(str), x, y); };
  const amt = v => num(v) || v === 0 ? round2(num(v)).toLocaleString('en-MY', { minimumFractionDigits: 2 }) : '';
  const line = (x1, y1, x2, y2, w = 1) => { g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  [...dealerHead(dl), dl.tel ? 'TEL : ' + dl.tel : ''].filter(Boolean).forEach((l, i) => tx(90, 90 + i * 32, l, i ? 22 : 28, i ? '' : 'bold'));
  tx(W / 2, 260, 'Vehicle Balance Payment Form', 34, 'bold', 'center'); line(90, 280, W - 90, 280, 2);
  const info = [['Sales Executive', s.sales || DEFAULTS.sales, 'Date', b.date ? b.date.split('-').reverse().join('/') : ''], ['Customer Name', c.name, 'VSO No', b.vsoNo],
    ['Model', b.model, 'YM', b.year], ['Chassis No & Colour', [b.chassis, b.colour].filter(Boolean).join(' / '), '', '']];
  info.forEach(([a, av, d, dv], i) => { const y = 330 + i * 38; tx(90, y, a + ' :', 22); tx(340, y, av, 22, 'bold'); tx(800, y, d ? d + ' :' : '', 22); tx(900, y, dv, 22, 'bold'); });
  const X = 760; let y = 510; tx(X, y - 40, '(RM)', 22, 'bold', 'right');
  const row = (label, v, opt = {}) => { tx(90 + (opt.ind || 0), y, label, 22, opt.bold ? 'bold' : ''); if (opt.minus) tx(560, y, '(minus)', 18); tx(X, y, amt(v), 22, opt.bold ? 'bold' : '', 'right'); if (opt.note) tx(800, y, opt.note, 20); if (opt.rule) line(X - 200, y + 10, X, y + 10); y += opt.gap || 36; };
  BAL_ROWS.filter(r => r[2] === 'p').forEach(([k, l]) => row(l, b[k], { note: k === 'ins' && b.insCo ? 'Ins. co : ' + b.insCo : '' }));
  y -= 20; line(X - 200, y, X, y); y += 34; row('Total', t.total, { bold: true });
  tx(90, y, 'Discount', 22, 'bold'); y += 36;
  BAL_ROWS.filter(r => r[2] === 'd').forEach(([k, l]) => num(b[k]) ? row(l, b[k], { minus: true, ind: 20 }) : 0);
  y -= 20; line(X - 200, y, X, y); y += 34; row('Total', t.afterDisc, { bold: true });
  row(`Loan Amt (${b.months || '__'} mths x ${b.rate || '__'}%)`, b.loan, { minus: true, note: b.bank ? 'Bank: ' + b.bank : '' });
  y -= 20; line(X - 200, y, X, y); y += 34; row('Total', t.afterLoan, { bold: true });
  BAL_PAY.forEach(([k, l]) => (num(b[k]) || k === 'deposit') ? row(`${l} (OR ${b[k + 'OR'] || ''})`, b[k], { minus: true }) : 0);
  y -= 20; line(X - 200, y, X, y, 2); y += 38;
  row(t.short > 0 ? 'Short payment (balance to pay)' : t.short < 0 ? 'Overpaid' : 'Fully paid', Math.abs(t.short), { bold: true });
  if (b.remark) { tx(90, y, 'Remarks: ' + b.remark, 20); y += 36; }
  (dl.bank ? [...dl.bank.split('\n'), dl.company ? '(Payable to ' + dl.company + ')' : ''] : []).filter(Boolean).forEach((l, i) => tx(820, y + 20 + i * 30, l, 20, i ? '' : 'bold'));
  y += 170; tx(90, y, 'Approved for Registration: ______________________', 22); tx(820, y, 'Date : ____________', 22);
  tx(90, y + 50, 'Manager/DP name : ______________________', 22);
  return a4Pdf(cv);
}
async function a4Pdf(cv) {
  const pdf = await PDFLib.PDFDocument.create();
  const jpg = await pdf.embedJpg(cv.toDataURL('image/jpeg', 0.92));
  pdf.addPage([595.28, 841.89]).drawImage(jpg, { x: 0, y: 0, width: 595.28, height: 841.89 });
  return pdf.saveAsBase64({ dataUri: true });
}

// ================= e-Hakmilik letter to the bank (when the car arrives) =================
async function viewEhak(id) {
  const c = await get('customers', id);
  if (!c) { stack.pop(); render(); return; }
  const car = await get('cars', c.carId || '');
  const v = Object.assign(vsoDefaults(c, car), c.vso || {});
  const e = Object.assign({ bank: v.finance, date: today(), model: v.model, engine: '', chassis: (c.bal && c.bal.chassis) || '', colour: v.colour, by: getSettings().sales || DEFAULTS.sales }, c.ehak || {});
  header('EHAK · ' + c.name, { back: true });
  const f = (k, label, type = 'text') => field('e_' + k, label, e[k], type, k === 'engine' || k === 'chassis' ? 'autocapitalize="characters"' : '');
  M().innerHTML = `<div class="card form">
      <p class="muted">名字、IC 从顾客资料拿。车到了填 Engine No 和 Chassis No，生成 PDF 交给银行。</p>
      ${f('bank', 'To 银行 Bank')}${f('date', '日期 Date', 'date')}${f('model', 'Make / Model')}${f('engine', 'Engine No.')}${f('chassis', 'Chassis No.')}
      <label for="e_colour">颜色 Colour</label><select id="e_colour">${colourOpts(car, e.colour)}</select>${f('by', 'Prepared by')}</div>
    <div class="row"><button class="btn" id="eSave">💾 保存</button><button class="btn primary" id="ePdf">📄 生成 PDF</button></div>`;
  const persist = async () => { for (const k of Object.keys(e)) { const el = document.getElementById('e_' + k); if (el) e[k] = el.value.trim(); } c.ehak = e; if (e.chassis) advance(c, 'arrived'); c.updatedAt = Date.now(); await put('customers', c); };
  $('#eSave').onclick = async () => { await persist(); toast('已保存'); };
  $('#ePdf').onclick = async () => {
    await persist();
    if (!e.engine || !e.chassis) toast('Engine No / Chassis No 还没填');
    try { shareDataFile(`EHAK ${c.name}.pdf`, await ehakPdf(c, e), 'application/pdf'); } catch (err) { toast('出错: ' + err.message); }
  };
}
async function ehakPdf(c, e) {
  const dl = await dealerOf(c);
  const W = 1240, cv = document.createElement('canvas'); cv.width = W; cv.height = 1754;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, 1754); g.fillStyle = '#000';
  const tx = (x, y, s, size = 26, bold = '', align = 'left') => { if (!s) return; g.font = `${bold} ${size}px sans-serif`; g.textAlign = align; g.fillText(String(s), x, y, W - x - 110); };
  dealerHead(dl).slice(0, 4).forEach((l, i) => tx(W / 2, 150 + i * 38, l, i ? 26 : 32, i ? '' : 'bold', 'center'));
  g.lineWidth = 2; g.beginPath(); g.moveTo(110, 300); g.lineTo(W - 110, 300); g.stroke();
  tx(110, 380, 'To : ' + (e.bank || '').toUpperCase()); tx(820, 380, 'Date : ' + (e.date ? e.date.split('-').reverse().join('/') : ''));
  tx(110, 480, 'Dear Sir,');
  tx(110, 570, 'Confirmation of Vehicle Details for JPJ Registration via e-Hakmilik', 28, 'bold');
  tx(110, 650, 'Please be informed that we have allocated a vehicle for the following customer for JPJ');
  tx(110, 690, 'registration purpose :-');
  [['Name of Customer', c.name], ['Customer I/C No.', c.ic], ['Make / Model', e.model], ['Engine No.', e.engine], ['Chassis No.', e.chassis], ['Colour', e.colour]]
    .forEach(([l, val], i) => { const y = 790 + i * 70; tx(110, y, l); tx(400, y, ':'); tx(440, y, String(val || '').toUpperCase(), 30, 'bold'); });
  tx(110, 1310, 'Thank you.');
  tx(110, 1400, '-This is computer generated no signature required-');
  tx(110, 1480, 'Prepared by : ' + (e.by || ''));
  return a4Pdf(cv);
}

// ================= Refund application form (full-loan rebate refund or cancelled booking) =================
const REFUND_REASONS = ['Full loan rebate refund', 'Cancel booking - deposit refund', 'Overpaid refund'];
function refundGuess(c, car) {
  // full loan: the negative customer balance on the balance form / VSO is what we owe back
  if (c.bal) { const s = balTotals(c.bal).short; if (s < 0) return [round2(-s), REFUND_REASONS[0]]; }
  if (c.vso) { const v = vsoTotals(Object.assign(vsoDefaults(c, car), c.vso)); if (v.cust < 0) return [round2(-v.cust), REFUND_REASONS[0]]; if (num(c.vso.booking)) return [num(c.vso.booking), REFUND_REASONS[1]]; }
  return ['', ''];
}
async function viewRefund(id) {
  const c = await get('customers', id);
  if (!c) { stack.pop(); render(); return; }
  const car = await get('cars', c.carId || '');
  const [amt, why] = refundGuess(c, car);
  const r = Object.assign({ vehNo: '', sa: getSettings().sales || DEFAULTS.sales, name: c.name || '', phone: c.phone || '', email: c.email || '', invoice: '', amount: amt, reason: why,
    accName: String(c.name || '').toUpperCase(), relation: '', bank: '', accNo: '', date: today() }, c.refund || {});
  header('Refund · ' + c.name, { back: true });
  const f = (k, label, type = 'text', extra = '') => field('r_' + k, label, r[k], type, extra);
  M().innerHTML = `<div class="card form"><h3>A. Customer</h3>
      ${f('vehNo', 'Vehicle No (车牌)')}${f('sa', 'SA')}${f('name', 'Customer Name')}${f('phone', 'Contact No', 'tel')}${f('email', 'Email (IBG 必填)', 'email')}</div>
    <div class="card form"><h3>B. Request</h3>
      ${f('invoice', 'Invoice No')}${f('amount', 'Amount (RM)', 'number', 'inputmode="decimal"')}
      ${f('reason', 'Reason', 'text', 'list="rReasons"')}<datalist id="rReasons">${REFUND_REASONS.map(x => `<option value="${x}">`).join('')}</datalist></div>
    <div class="card form"><h3>C. Payment (IBG)</h3>
      <p class="muted">户口必须是顾客本人的名字，不然要另外填 Alternative Payee form。记得附上银行户口 statement 头页和 IC。</p>
      ${f('accName', 'Account Holder Name')}${f('relation', 'Relationship（不是本人才填）')}${f('bank', 'Bank Name')}${f('accNo', 'Account Number', 'text', 'inputmode="numeric"')}${f('date', '日期 Date', 'date')}</div>
    <div class="row"><button class="btn" id="rSave">💾 保存</button><button class="btn primary" id="rPdf">📄 生成 PDF</button></div>`;
  const persist = async () => { for (const k of Object.keys(r)) { const el = document.getElementById('r_' + k); if (el) r[k] = el.value.trim(); } c.refund = r; c.updatedAt = Date.now(); await put('customers', c); };
  $('#rSave').onclick = async () => { await persist(); toast('已保存'); };
  $('#rPdf').onclick = async () => {
    await persist();
    try { shareDataFile(`Refund ${c.name}.pdf`, await refundPdf(r, await dealerOf(c)), 'application/pdf'); } catch (e) { toast('出错: ' + e.message); }
  };
}
async function refundPdf(r, dl) {
  const W = 1240, cv = document.createElement('canvas'); cv.width = W; cv.height = 1754;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, 1754); g.fillStyle = '#000'; g.strokeStyle = '#000';
  const tx = (x, y, s, size = 22, bold = '', align = 'left') => { if (s === '' || s == null) return; g.font = `${bold} ${size}px sans-serif`; g.textAlign = align; g.fillText(String(s), x, y); };
  const ln = (x1, y1, x2, y2, w = 1) => { g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  const L = 90, R = W - 90, V = 420;
  const sec = (y, s) => { g.fillStyle = '#e8e8e8'; g.fillRect(L, y - 28, R - L, 38); g.fillStyle = '#000'; tx(L + 10, y, s, 22, 'bold'); };
  const fld = (y, label, val, x = L + 10, vx = V, bold = 'bold', w = R) => { tx(x, y, label, 20); tx(vx, y, val, 24, bold); ln(vx - 10, y + 10, w, y + 10); };
  tx(W / 2, 110, (dl && dl.company) || '', 32, 'bold', 'center');
  tx(W / 2, 170, 'REFUND APPLICATION FORM', 28, 'bold', 'center'); tx(W / 2, 205, '( Terms: 30 working days )', 20, '', 'center');
  sec(280, 'A. CUSTOMER CONTACT DETAILS');
  fld(340, 'Vehicle No **', r.vehNo, L + 10, V, 'bold', 760); fld(340, 'SA', r.sa, 790, 850);
  fld(395, 'Customer Name **', r.name); fld(450, 'Contact No **', r.phone); fld(505, 'Email Address', r.email, L + 10, V, '');
  tx(L + 10, 532, '(compulsory if requesting IBG payment)', 16);
  sec(610, 'B. REQUEST DETAILS'); tx(L + 420, 610, '(Please attach supporting documentation where applicable)', 16);
  fld(670, 'Invoice No', r.invoice); fld(725, 'Total Amount Paid **', num(r.amount) ? 'RM ' + round2(num(r.amount)).toLocaleString('en-MY', { minimumFractionDigits: 2 }) : '');
  fld(780, 'REASONS **', r.reason);
  sec(870, 'C. PAYMENT DETAILS only IBG');
  tx(L + 10, 915, "Refund can only be paid into an account in the customer's name unless the Refund Request", 17);
  tx(L + 10, 940, '- Alternative Payee form is completed and attached to this Refund Request', 17);
  fld(1000, 'Account Holders Name **', String(r.accName || '').toUpperCase()); fld(1055, 'Relationship', r.relation, L + 10, V, '');
  fld(1110, 'Bank Name **', String(r.bank || '').toUpperCase()); fld(1170, 'Account Number **', r.accNo);
  tx(L + 10, 1260, 'Signature **', 20); ln(V - 10, 1270, 700, 1270);
  tx(L + 10, 1320, 'Date', 20); tx(V, 1320, r.date ? r.date.split('-').reverse().join('/') : '', 22); ln(V - 10, 1330, 700, 1330);
  tx(750, 1240, 'Remark :', 18, 'bold'); tx(750, 1270, '1) Attach header of bank statement', 17); tx(750, 1295, '    as supporting document', 17); tx(750, 1325, '2) Attach customer IC copy', 17);
  sec(1420, 'OFFICE USE ONLY');
  tx(L + 10, 1480, 'Refund Amount :  RM', 20); ln(V - 10, 1490, 700, 1490);
  tx(L + 10, 1535, 'Refund Type :  CHQ / IBG', 20);
  tx(L + 10, 1640, 'Verified By :', 20); ln(L + 10, 1610, 560, 1610); tx(L + 10, 1670, 'Account Department', 18);
  tx(700, 1640, 'Approved By :', 20); ln(700, 1610, R, 1610); tx(700, 1670, 'Manager', 18);
  return a4Pdf(cv);
}
console.assert(REFUND_REASONS.length === 3);

// All of a customer's files (plus the VSO if filled) in one PDF, e.g. for the loan submission
async function mergeCustomerPdf(c) {
  const files = c.files || [];
  if (!files.length && !c.vso) { toast('还没有文件'); return; }
  toast('合成中…');
  try {
    const out = await PDFLib.PDFDocument.create();
    const A4 = [595.28, 841.89];
    if (c.vso) {
      const cv = await vsoCanvas(c, c.vso);
      const jpg = await out.embedJpg(cv.toDataURL('image/jpeg', 0.92));
      out.addPage([528, 792]).drawImage(jpg, { x: 0, y: 0, width: 528, height: 792 });
    }
    for (const f of files) {
      if (isPdf(f)) {
        const src = await PDFLib.PDFDocument.load(f.data.split(',')[1], { ignoreEncryption: true });
        (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
      } else {
        const im = /^data:image\/png/.test(f.data) ? await out.embedPng(f.data) : await out.embedJpg(f.data);
        const page = out.addPage(A4), m = 24;
        const sc = Math.min((A4[0] - 2 * m) / im.width, (A4[1] - 2 * m) / im.height);
        const w = im.width * sc, h = im.height * sc;
        page.drawImage(im, { x: (A4[0] - w) / 2, y: (A4[1] - h) / 2, width: w, height: h });
      }
    }
    shareDataFile(`${c.name} ${trI18n("贷款文件")} ${today()}.pdf`, await out.saveAsBase64({ dataUri: true }), 'application/pdf');
  } catch (e) { toast('出错: ' + e.message + '（加密的 PDF 可能合不了）'); }
}

// ================= monthly instalment after rebate → shareable image =================
// id null = opened from the Loan page: no customer, start from the loan calculator's numbers
async function viewEpp(id, pre) {
  const c = id ? await get('customers', id) : { name: '', carId: loan.carId };
  if (!c) { stack.pop(); render(); return; }
  const s = getSettings();
  const cars = (await brandCars()).sort(carSort);
  const st = { carId: c.carId || (cars[0] && cars[0].id) || '', rebate: '', rebates: [], down: s.downPct, rate: '', years: [5, 7, 9] };
  header(c.name ? '月供图 · ' + c.name : '月供图', { back: true });
  const pickCar = () => cars.find(x => x.id === st.carId);
  const fill = () => { const car = pickCar(); st.rebate = num(car && car.rebate); st.rate = num(car && car.loanRate) || s.rate; };
  fill(); const p = pre || {}; if (p.rebate !== undefined) Object.assign(st, p);
  M().innerHTML = `<div class="card form">
      <label for="eCar">车款</label><select id="eCar">${cars.map(x => `<option value="${x.id}" ${x.id === st.carId ? 'selected' : ''}>${esc(carName(x))}</option>`).join('')}</select>
      ${field('eReb', '这个月 Official Rebate (RM)', st.rebate, 'number', 'inputmode="decimal"')}
      ${field('eRebTI', 'Trade-in Rebate (RM)', p.ti || '', 'number', 'inputmode="decimal"')}
      ${field('eRebGov', 'Government & Corporate Rebate (RM)', p.gov || '', 'number', 'inputmode="decimal"')}
      ${field('eRebJS', 'Dealer Rebate (RM)', p.js || '', 'number', 'inputmode="decimal"')}
      ${field('eIns', '保险 Insurance (RM) — 填了图上才写 OTR', p.ins || '', 'number', 'inputmode="decimal"')}
      ${field('eDown', '首付 % （Full loan 填 0）', st.down, 'number', 'inputmode="decimal"')}
      <div class="row"><button class="btn small" data-dp="0">Full loan</button><button class="btn small" data-dp="10">10%</button><button class="btn small" data-dp="20">20%</button></div>
      <label>银行</label><div class="chips" id="eBanks"></div>
      ${field('eRate', '利率 % (flat)', st.rate, 'number', 'inputmode="decimal"')}
      ${field('eYears', '年数（用逗号分开）', st.years.join(', '))}
      <button class="btn small" id="eSaveReb">💾 把这个 rebate 存到车款（这个月都用）</button></div>
    <img id="ePrev" class="photoPrev">
    <div class="row"><button class="btn primary" id="eShare">📤 分享图片</button></div>`;
  const read = () => {
    st.carId = val('eCar'); st.rebates = [['Official Rebate', 'eReb'], ['Trade-in Rebate', 'eRebTI'], ['Gov & Corporate Rebate', 'eRebGov'], ['Dealer Rebate', 'eRebJS']].map(([l, k]) => [l, num(val(k))]).filter(r => r[1] > 0); st.rebate = st.rebates.reduce((s, r) => s + r[1], 0); st.down = num(val('eDown')); st.rate = num(val('eRate'));
    st.ins = num(val('eIns'));
    st.years = val('eYears').split(/[,，\s]+/).map(Number).filter(n => n > 0 && n <= 12).slice(0, 4);
  };
  const banks = () => { const car = pickCar(), b = []; if (car && num(car.loanRate) > 0) b.push({ name: brandOf(car) + ' promo', rate: num(car.loanRate) }); return b.concat(bankList()); };
  const drawBanks = () => { $('#eBanks').innerHTML = banks().map((b, i) => `<button class="chip ${b.name === st.bank ? 'on' : ''}" data-bk="${i}">${esc(b.name)} ${b.rate}%</button>`).join('') || '<small class="muted">去「设置」填银行利率，这里就会出现按钮</small>'; };
  $('#eBanks').onclick = e => { const k = e.target.closest('[data-bk]'); if (!k) return; const b = banks()[+k.dataset.bk]; st.bank = b.name; $('#eRate').value = b.rate; drawBanks(); draw(); };
  let url = '';
  const draw = async () => { read(); url = await eppImage(pickCar(), st, c); $('#ePrev').src = url; };
  $('#eCar').onchange = () => { st.carId = val('eCar'); fill(); st.bank = ''; drawBanks(); $('#eReb').value = st.rebate; $('#eRate').value = st.rate; draw(); };
  M().querySelectorAll('[data-dp]').forEach(b => b.onclick = () => { $('#eDown').value = b.dataset.dp; draw(); });
  ['eReb', 'eRebTI', 'eRebGov', 'eRebJS', 'eIns', 'eDown', 'eYears'].forEach(k => $('#' + k).oninput = draw);
  $('#eRate').oninput = () => { st.bank = ''; drawBanks(); draw(); };
  drawBanks();
  $('#eSaveReb').onclick = async () => { read(); const car = pickCar(); if (!car) return; car.rebate = num(val('eReb')); car.updatedAt = Date.now(); await put('cars', car); toast('已存到 ' + carName(car)); };
  $('#eShare').onclick = () => url && shareDataFile(`${carName(pickCar())} ${trI18n("月供")}.png`, url, 'image/png');
  draw();
}

async function eppImage(car, st, cust) {
  const W = 1080, H = 1350, s = getSettings(), GOLD = '#f5c96a', CYAN = '#7fe6f5', SOFT = '#c9d6ea', LINE = 'rgba(160,190,230,0.28)';
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const sp = px => { if ('letterSpacing' in g) g.letterSpacing = px + 'px'; };
  const rm0 = v => 'RM ' + Math.round(v).toLocaleString('en-MY');
  const T = (str, x, y, font, color, align = 'left', max) => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(str, x, y, max); };
  const HZ = 478; // horizon
  // night sky + horizon glow
  let gr = g.createLinearGradient(0, 0, 0, HZ); gr.addColorStop(0, '#0a1838'); gr.addColorStop(0.7, '#1b3a74'); gr.addColorStop(1, '#2a4f8e');
  g.fillStyle = gr; g.fillRect(0, 0, W, HZ);
  gr = g.createRadialGradient(860, HZ, 10, 860, HZ, 380); gr.addColorStop(0, 'rgba(255,150,80,0.75)'); gr.addColorStop(0.5, 'rgba(230,110,90,0.25)'); gr.addColorStop(1, 'rgba(230,110,90,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, HZ);
  // skyline silhouette with lit windows
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  g.fillStyle = '#0d1a33';
  for (let x = 0; x < W; x += 22 + rnd() * 30) { const h = 18 + rnd() * (x > 620 ? 90 : 40), w = 16 + rnd() * 26; g.fillRect(x, HZ - h, w, h); }
  const tower = cx => { g.beginPath(); g.moveTo(cx - 26, HZ); g.lineTo(cx - 22, HZ - 170); g.lineTo(cx - 14, HZ - 200); g.lineTo(cx - 8, HZ - 225); g.lineTo(cx, HZ - 290); g.lineTo(cx + 8, HZ - 225); g.lineTo(cx + 14, HZ - 200); g.lineTo(cx + 22, HZ - 170); g.lineTo(cx + 26, HZ); g.fill(); };
  g.fillStyle = '#16264a'; tower(905); tower(965); g.fillRect(905, HZ - 130, 60, 6);
  g.fillStyle = 'rgba(255,214,140,0.85)';
  for (let i = 0; i < 260; i++) { const x = rnd() * W, y = HZ - rnd() * (x > 880 && x < 990 ? 160 : 60); g.fillRect(x, y, 2, 2); }
  // floor with reflections
  gr = g.createLinearGradient(0, HZ, 0, 700); gr.addColorStop(0, '#13284d'); gr.addColorStop(1, '#071430');
  g.fillStyle = gr; g.fillRect(0, HZ, W, H - HZ);
  for (let i = 0; i < 40; i++) { const x = rnd() * W; g.fillStyle = `rgba(255,200,130,${0.04 + rnd() * 0.08})`; g.fillRect(x, HZ + 4, 2 + rnd() * 2, 30 + rnd() * 60); }
  // cyan light streaks from the left
  g.lineWidth = 2.5;
  for (let i = 0; i < 6; i++) { g.strokeStyle = `rgba(90,220,255,${0.75 - i * 0.1})`; g.beginPath(); g.moveTo(-20, 270 + i * 14); g.bezierCurveTo(140, 290 + i * 12, 220, 330 + i * 10, 300, 360 + i * 8); g.stroke(); }
  for (let i = 0; i < 3; i++) { g.strokeStyle = `rgba(90,220,255,${0.6 - i * 0.15})`; g.beginPath(); g.moveTo(980, 420 + i * 8); g.bezierCurveTo(1020, 425 + i * 8, 1060, 430 + i * 9, W + 10, 436 + i * 9); g.stroke(); }
  if (!car) { T('Please select a car', 60, 120, '40px sans-serif', '#fff'); return cv.toDataURL('image/png'); }
  // car + mirrored reflection
  const photo = car.photo;
  if (photo) {
    try {
      const im = await loadImg(photo), k = Math.min(960 / im.naturalWidth, 380 / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k, x = (W - w) / 2 + 20, by = 600;
      const sh = g.createRadialGradient(x + w / 2, by, 10, x + w / 2, by, w / 2); sh.addColorStop(0, 'rgba(0,0,0,0.75)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.translate(0, by); g.scale(1, 0.1); g.fillStyle = sh; g.beginPath(); g.arc(x + w / 2, 0, w / 2, 0, 7); g.fill(); g.restore();
      g.save(); g.globalAlpha = 0.22; g.translate(0, by * 2); g.scale(1, -1); g.drawImage(im, x, by - h, w, h); g.restore();
      g.drawImage(im, x, by - h, w, h);
    } catch (e) { /* no photo */ }
  }
  // fade the lower half into a solid panel for the text
  gr = g.createLinearGradient(0, 600, 0, 700); gr.addColorStop(0, 'rgba(7,20,48,0)'); gr.addColorStop(1, 'rgba(7,20,48,1)');
  g.fillStyle = gr; g.fillRect(0, 600, W, 100); g.fillStyle = '#071430'; g.fillRect(0, 700, W, H - 700);
  // title block
  sp(10); T((car.brand || 'e.MAS').toUpperCase(), 62, 66, 'bold 30px sans-serif', '#fff'); sp(0);
  T(car.model || '', 56, 168, 'bold 124px sans-serif', '#fff', 'left', 560);
  if (car.variant) T(car.variant, 62, 220, '44px sans-serif', CYAN);
  const d = new Date();
  sp(6); T(d.toLocaleDateString('en-MY', { month: 'long', year: 'numeric' }).toUpperCase(), 1018, 64, 'bold 26px sans-serif', GOLD, 'right'); sp(0);
  g.fillStyle = GOLD; g.fillRect(944, 80, 74, 3);
  T('Offer Details', 1018, 130, 'bold 40px sans-serif', '#fff', 'right');
  // monthly instalments
  const price = num(car.price), full = st.down <= 0, ys = st.years.length ? st.years : [5, 7, 9], longest = Math.max(...ys);
  const calc = yr => loanCalc({ price, discount: full ? 0 : st.rebate, down: st.down, downMode: 'pct', rate: st.rate, years: yr, method: 'flat' });
  const L = 62, R = 1018, hr = y => { g.fillStyle = LINE; g.fillRect(L, y, R - L, 2); };
  T('Monthly instalments', L, 672, 'bold 40px sans-serif', '#fff');
  T(`${st.bank ? st.bank + ' · ' : ''}${st.rate}% p.a.`, R, 672, '32px sans-serif', SOFT, 'right');
  hr(694);
  const n = ys.length, cw = (R - L) / n;
  ys.forEach((yr, i) => {
    const cx = L + cw * i + cw / 2, hi = yr === longest;
    if (i) { g.fillStyle = LINE; g.fillRect(L + cw * i, 714, 2, 96); }
    sp(5); T(yr + ' YEARS', cx, 742, 'bold 24px sans-serif', hi ? GOLD : CYAN, 'center'); sp(0);
    T(rm0(Math.ceil(calc(yr).monthly)), cx, 800, `bold ${n > 3 ? 50 : 62}px sans-serif`, hi ? GOLD : '#fff', 'center', cw - 20);
  });
  hr(820);
  T(full ? 'Full loan, no down payment' : `${st.down}% down payment (${rm0((price - st.rebate) * st.down / 100)})`, L, 866, 'bold 30px sans-serif', '#fff', 'left', 460);
  const ins = num(st.ins); // OTR only when insurance is included; else it's just the car price
  T(ins ? 'OTR (private)   ' + rm0(price + ins) : 'Price (excl. insurance)   ' + rm0(price), R, 866, 'bold 30px sans-serif', '#fff', 'right', 460);
  hr(892);
  // rebates in two columns
  const rb = st.rebates && st.rebates.length ? st.rebates : (st.rebate > 0 ? [['Rebate', st.rebate]] : []);
  let y = 892;
  if (rb.length) {
    const half = (R - L) / 2, rows = Math.ceil(rb.length / 2);
    rb.forEach(([l, v], i) => {
      const col = rb.length === 1 ? 0 : i % 2, row = rb.length === 1 ? 0 : Math.floor(i / 2), x0 = L + col * (half + 28), x1 = rb.length === 1 ? R : x0 + half - 28, yy = 942 + row * 48;
      T(l.replace(' Rebate', ' rebate'), x0, yy, '30px sans-serif', SOFT, 'left', x1 - x0 - 150);
      T(rm0(v), x1, yy, 'bold 30px sans-serif', '#fff', 'right');
    });
    if (rb.length > 1) { g.fillStyle = LINE; g.fillRect(L + half, 912, 2, rows * 48 - 4); }
    y = 912 + rows * 48 + 10;
    gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, 'rgba(90,220,255,0)'); gr.addColorStop(0.5, 'rgba(90,220,255,0.6)'); gr.addColorStop(1, 'rgba(90,220,255,0)');
    g.fillStyle = gr; g.fillRect(0, y, W, 2);
  }
  // headline figure
  const refund = Math.max(0, st.rebate - ins); // full loan: insurance comes out of the rebate refund
  const big = full ? refund : price - st.rebate + ins, label = full ? (refund ? 'Cash refund after delivery' : 'Full loan amount') : (ins ? 'Nett OTR price' : 'Nett price');
  const by2 = y + 76;
  const bigTxt = rm0(full && !refund ? price : big); g.font = 'bold 72px sans-serif'; const bw2 = g.measureText(bigTxt).width, upTo = full && refund;
  T(bigTxt, R, by2 + 6, 'bold 72px sans-serif', CYAN, 'right');
  if (upTo) T('up to', R - bw2 - 18, by2, '32px sans-serif', CYAN, 'right');
  T(label, L, by2, 'bold 40px sans-serif', '#fff', 'left', R - L - bw2 - (upTo ? 120 : 30));
  g.fillStyle = 'rgba(90,220,255,0.25)'; g.fillRect(0, by2 + 36, W, 2);
  // WhatsApp pill
  const py = 1140, ph = 102;
  gr = g.createLinearGradient(L, 0, R, 0); gr.addColorStop(0, '#86f2d2'); gr.addColorStop(1, '#3fdcb2');
  g.fillStyle = gr; g.beginPath(); g.roundRect(L, py, R - L, ph, ph / 2); g.fill();
  const ink = '#0b2a3a'; g.strokeStyle = ink; g.lineWidth = 5;
  g.beginPath(); g.arc(L + 78, py + ph / 2, 24, 0.75 * Math.PI, 2.6 * Math.PI); g.lineTo(L + 58, py + ph / 2 + 22); g.closePath(); g.stroke();
  T('✆', L + 78, py + ph / 2 + 11, 'bold 30px sans-serif', ink, 'center');
  T('WhatsApp ' + (s.sales || DEFAULTS.sales), L + 126, py + 66, 'bold 40px sans-serif', ink, 'left', 470);
  g.fillStyle = 'rgba(11,42,58,0.35)'; g.fillRect(L + 612, py + 24, 2, ph - 48);
  T(s.phone || DEFAULTS.phone, L + 612 + (R - L - 612) / 2, py + 68, 'bold 50px sans-serif', ink, 'center', R - L - 640);
  // fine print
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
  T(`Valid until ${last}. T&C apply. Subject to eligibility and bank approval.`, W / 2, 1290, '22px sans-serif', SOFT, 'center', W - 80);
  T(ins ? `Private registration in Peninsular Malaysia. Includes 1st-year insurance ${rm0(ins)}.` : 'Private registration in Peninsular Malaysia. Insurance excluded.', W / 2, 1322, '22px sans-serif', SOFT, 'center', W - 80);
  return cv.toDataURL('image/png');
}

// ================= settings & backup =================
async function viewSettings() {
  const _lcs = license();
  const s = getSettings();
  header('设置 Settings');
  const [cars, custs] = [await all('cars'), await all('customers')];
  M().innerHTML = `
    <div class="card form"><label for="lang">🌐 语言 Language</label><select id="lang"><option value="zh" ${s.lang !== 'en' ? 'selected' : ''}>中文</option><option value="en" ${s.lang === 'en' ? 'selected' : ''}>English</option></select></div>
    <h3 class="sec">授权 Activation</h3>
    <div class="card">
      <div class="kv"><span>授权状态</span><b>${_lcs ? '✅ 已激活' : '⚠️ 未激活'}</b></div>
      ${_lcs ? kv('授权给', _lcs.n) + (_lcs.exp ? kv('到期', _lcs.exp) : '') : '<p class="muted" style="margin:.2em 0 .6em">顾客管理需要激活。设备号和授权在这里输入。</p>'}
      <button class="btn block" id="actOpen">${_lcs ? '更换授权 / 看设备号' : '去激活'}</button>
    </div>
    <h3 class="sec">🤝 同行 SA 名录</h3>
    <div class="card"><p class="muted" style="margin:0 0 .6em">顾客要别的牌子？直接 WhatsApp 那个牌子的 SA 问货和价钱。</p>
      <button class="btn block" id="saDir">打开同行 SA 名录</button></div>
    <h3 class="sec">我的资料（分享时显示在下面）</h3>
    <div class="card form">${field('sales', '销售员名字', s.sales, 'text', _lcs ? 'readonly' : '')}${field('dealer', '公司 / 展销厅', s.dealer, 'text', _lcs ? 'readonly' : '')}${field('phone', '电话', s.phone, 'tel', _lcs ? 'readonly' : '')}
      ${_lcs ? '<div class="hint">🔒 已授权锁定；要改名字或电话，请找卖家重发一份授权。</div>' : ''}</div>
    <h3 class="sec">贷款预设</h3>
    <div class="card form">${field('rate', '利率 % (每年)', s.rate, 'number')}${field('downPct', '首付 %', s.downPct, 'number')}
      <label for="years">年数</label><select id="years">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(y => `<option ${y === +s.years ? 'selected' : ''}>${y}</option>`).join('')}</select>
      <label for="method">算法</label><select id="method"><option value="flat" ${s.method === 'flat' ? 'selected' : ''}>Flat rate（马来西亚车贷）</option><option value="reducing" ${s.method === 'reducing' ? 'selected' : ''}>Reducing balance（递减余额）</option></select></div>
    <h3 class="sec">银行利率（贷款页会一起对比）</h3>
    <div class="card form">${area('banks', '每行一家银行: 名字 + 利率', s.banks, 'Maybank 2.6\nPublic Bank 2.55\nCIMB 2.7')}
      <div class="hint">利率常常变，请用你从银行拿到的最新利率。</div></div>
    <button class="btn primary block" id="save">💾 保存设置</button>
    <h3 class="sec">资料备份</h3>
    <div class="card">
      <p class="muted">目前有 <b>${cars.length}</b> 辆车、<b>${custs.length}</b> 个顾客。<br>
      所有资料只存在这台手机里。卸载 app 或「清除数据」会全部不见，请定期备份（存到 Google Drive 或 WhatsApp 给自己）。换手机时用「还原」导入。</p>
      <button class="btn block" id="exp">📤 备份全部资料 (.json)</button>
      <label class="btn block">📥 从备份还原<input type="file" id="imp" hidden></label>
      <button class="btn block" id="csv">📊 导出顾客名单 (Excel CSV)</button>
    </div>
    ${IS_WEB ? "" : `<h3 class="sec">🔄 同步电脑（同一个 Wi-Fi）</h3>
    <div class="card form">${IS_PC ? '<div id="pcInfo" class="muted">读取中…</div>'
      : field('pcAddr', '电脑地址', s.pcAddr || '', 'text', 'placeholder="例: 192.168.1.10"') + field('pcKey', '同步密码', s.pcKey || '', 'text', 'inputmode="numeric"')
        + '<div class="hint">地址和密码在电脑版的「设置」看得到。打开 app 时会自动同步一次。</div>'}
      <div class="hint">上次同步: ${esc(localStorage.getItem('carsales_lastSync') || '还没有')}</div>
      <button class="btn block" id="syncBtn">🔄 现在同步</button></div>`}`;
  if (IS_PC) fetch('/sync-info').then(r => r.json()).then(i => {
    $('#pcInfo').innerHTML = !i.lan ? '⚠️ 还没开启手机同步：请在电脑的 Car Sales 文件夹双击「Enable Phone Sync.bat」（一次就好）。'
      : `手机「设置」填：<br>电脑地址 <b>${esc(i.ips.join(' 或 '))}</b><br>同步密码 <b>${esc(i.key)}</b>${i.publicNet ? '<br>⚠️ 你的 Wi-Fi 在 Windows 是 Public，手机连不到。去 Windows 设置 → 网络 → 把这个 Wi-Fi 改成 Private。' : ''}`;
  }).catch(() => { $('#pcInfo').textContent = '读不到同步资料（请用 Car Sales 桌面图标打开）'; });
  if ($('#syncBtn')) $('#syncBtn').onclick = async () => {
    if (!IS_PC) saveSettings({ ...getSettings(), pcAddr: val('pcAddr'), pcKey: val('pcKey') });
    toast('同步中…'); if (await syncNow()) render();
  };
  $('#lang').onchange = () => { saveSettings(Object.assign(getSettings(), { lang: val('lang') })); location.reload(); };
  $('#actOpen').onclick = () => push(viewActivate);
  $('#saDir').onclick = () => push(viewSaDir);
  $('#save').onclick = () => {
    const _id = license() ? {} : { sales: val('sales'), dealer: val('dealer'), phone: val('phone') };
    saveSettings({ ...getSettings(), ..._id,
      rate: num(val('rate')), downPct: num(val('downPct')), years: +val('years') || 9, method: val('method'),
      banks: val('banks'), lang: val('lang')
    });
    if (val('lang') !== (s.lang || 'zh')) { location.reload(); return; }
    Object.assign(loan, { down: null, rate: null, years: null, method: null });
    toast('设置已保存');
  };
  $('#exp').onclick = async () => {
    toast('准备备份…');
    const data = { app: 'carsales', version: 1, exported: new Date().toISOString(), settings: getSettings(), cars: await all('cars'), customers: await all('customers') };
    localStorage.setItem('carsales_lastBackup', today());
    saveTextFile(`carsales-backup-${today()}.json`, 'application/json', JSON.stringify(data));
  };
  $('#imp').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let data;
    try { data = JSON.parse(await readText(f)); } catch (err) { toast('这不是备份文件'); return; }
    if (!data || data.app !== 'carsales') { toast('这不是 Car Sales 的备份文件'); return; }
    const nc = (data.cars || []).length, nu = (data.customers || []).length;
    if (!await ask(`导入 ${nc} 辆车、${nu} 个顾客？相同的资料会被备份里的覆盖，其他资料保留。`, '导入', false)) return;
    for (const c of data.cars || []) await put('cars', c);
    for (const c of data.customers || []) await put('customers', c);
    if (data.settings) saveSettings(Object.assign(getSettings(), data.settings));
    toast('还原完成'); render();
  };
  $('#csv').onclick = async () => {
    const carMap = Object.fromEntries(cars.map(c => [c.id, carName(c)]));
    const cols = ['名字', '电话', 'IC', 'Email', '地址', '有兴趣的车', '状态', '跟进日期', '来源', '最新月供报价', '备注', '建档日期'];
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = custs.map(c => [c.name, c.phone, c.ic, c.email, c.address, custCar(c, carMap), (STATUS[c.status] || STATUS.new)[0], c.followUp, c.source,
      c.quotes && c.quotes[0] ? `${money(c.quotes[0].monthly)} x ${c.quotes[0].years}年` : '', c.notes,
      c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-GB') : ''].map(q).join(','));
    saveTextFile(`customers-${today()}.csv`, 'text/csv', '\ufeff' + [cols.map(q).join(','), ...rows].join('\r\n'));
  };
}

// ================= preloaded models (Proton e.MAS brochures + Peninsular Malaysia price lists) =================
const BR5 = { name: 'PROTON e.MAS 5 Brochure.pdf', type: 'application/pdf', asset: 'brochures/emas5.pdf' };
const PL5 = { name: 'PROTON e.MAS 5 Price List (Semenanjung).pdf', type: 'application/pdf', asset: 'brochures/emas5-price.pdf' };
const BR7 = { name: 'PROTON e.MAS 7 Brochure 2026.pdf', type: 'application/pdf', asset: 'brochures/emas7-2026.pdf' };
const PL7 = { name: 'PROTON e.MAS 7 Price List (Semenanjung).pdf', type: 'application/pdf', asset: 'brochures/emas7-price.pdf' };
const BR7P = { name: 'PROTON e.MAS 7 PHEV Brochure.pdf', type: 'application/pdf', asset: 'brochures/emas7phev.pdf' };
const PL7P = { name: 'PROTON e.MAS 7 PHEV Price List (Semenanjung).pdf', type: 'application/pdf', asset: 'brochures/emas7phev-price.pdf' };

const WARRANTY = '保修: 6 年无限里程整车 / 8 年或 160,000km 高压电池和组件';
const PP5 = 'e.MAS 5 Power Pack:\n• 送 7kW 家用充电器 + 3-pin 充电器\n• 5 年无限上网\n• 5 年贷款利率 1.93%（指定银行）\n• Carsome trade-in 补贴 RM1,000（到 2026 年 12 月底）';
const carColours = car => { const n = car ? carName(car) : ''; const l = /PHEV/.test(n) ? COL7P : /e\.MAS 7/.test(n) ? COL7 : /e\.MAS 5/.test(n) ? COL5 : ''; return l ? l.split('\n')[0].replace('颜色: ', '').split('、') : []; };
const COLOUR_PHOTOS = new Set(["emas5-graphite-silver","emas5-jade-green","emas5-marble-cream","emas5-quartz-rose","emas5-slate-grey","emas7-lithium-white","emas7-obsidian-black","emas7-platinum-silver","emas7-quartz-rose","emas7-slate-grey","emas7-turquoise-green","phev-aquamarine-blue","phev-emerald-green","phev-galena-grey","phev-lithium-white","phev-mercury-silver","phev-obsidian-black"]);
const colourPhoto = (car, colour) => { if (!car || !colour) return ''; const n = carName(car), k = (/PHEV/.test(n) ? 'phev' : /e\.MAS 7/.test(n) ? 'emas7' : 'emas5') + '-' + colour.toLowerCase().trim().replace(/\s+/g, '-'); return COLOUR_PHOTOS.has(k) ? 'colours/' + k + '.webp' : ''; };
const colourOpts = (car, cur) => `<option value="">— 没选 —</option>${carColours(car).concat(cur && !carColours(car).includes(cur) ? [cur] : []).map(o => `<option ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('')}`;
const COL5 = '颜色: Jade Green、Marble Cream、Quartz Rose、Graphite Silver、Slate Grey';
const PP7 = 'e.MAS 7 Power Pack+:\n• 送 7kW 家用充电器 (RM1,500)\n• 送 V2L 转接头 (RM500)\n• 5 年无限上网 (RM1,800)\n• Trade-in 回扣 RM5,000\n• 送 Tonneau cover';
const COL7 = '颜色: Platinum Silver、Turquoise Green、Slate Grey、Quartz Rose、Lithium White、Obsidian Black\n内装: Indigo Blue / Alabaster White（白内装只限 Turquoise Green & Quartz Rose 的 Premium / Premium Plus）';
const PP7P = 'e.MAS 7 PHEV Launch Power Pack:\n• 送 7kW 家用充电器\n• 5 年每月 2GB 上网\n• 5 年贷款利率低至 1.68%（指定银行）\n• Carsome trade-in 补贴 RM1,000（到 2026 年 12 月底）';
const COL7P = '颜色: Aquamarine Blue、Obsidian Black、Galena Grey、Lithium White、Mercury Silver、Emerald Green\n内装: Alabaster White / Onyx Black';
const priceBlock = (otr, otrCo, sp, spCo, ins, label = 'Special Launch Price') =>
  `💰 OTR 不含保险: 私人 RM${otr} / 公司 RM${otrCo}\n🔥 ${label}: 私人 RM${sp} / 公司 RM${spCo}\n🛡 建议保额 (私人): RM${ins}`;

const SEED_CARS = [
  { id: 'emas5-prime', brand: 'e.MAS', model: 'e.MAS 5', variant: 'Prime', photo: 'photos/emas5-prime.webp',
    price: 59800, insured: 56000, roadTax: 30, rebate: 3000, loanRate: 1.93, loanYears: 5, brochures: [BR5, PL5],
    promo: 'Power Pack: 送 7kW 充电器 · 贷款 1.93% (5 年) · Carsome trade-in RM1,000',
    notes: '纯电 EV · CATL LFP 电池 30.12 kWh\n续航 WLTP 225 km / NEDC 285 km\n58 kW · 130 Nm · 0-50km/h 4.4 秒\n快充 DC 53 kW (30-80% 约 21 分钟) · AC 6.6 kW\n后驱 RWD · Halogen 头灯\n\n' +
      priceBlock('59,800', '60,000', '56,800', '57,000', '56,000') + '\n\n' + PP5 + '\n\n' + COL5 + '\n' + WARRANTY },
  { id: 'emas5-premium', brand: 'e.MAS', model: 'e.MAS 5', variant: 'Premium', photo: 'photos/emas5-premium.webp',
    price: 72800, insured: 69000, roadTax: 60, rebate: 3000, loanRate: 1.93, loanYears: 5, brochures: [BR5, PL5],
    promo: 'Power Pack: 送 7kW 充电器 · 贷款 1.93% (5 年) · Carsome trade-in RM1,000',
    notes: '纯电 EV · CATL LFP 电池 40.16 kWh\n续航 WLTP 325 km / NEDC 385 km\n85 kW · 160 Nm · 0-50km/h 3.9 秒\n快充 DC 71 kW (30-80% 约 21 分钟) · AC 6.6 kW\n后驱 RWD · LED 头灯 · ADAS 驾驶辅助 · 360° 摄像头\n\n' +
      priceBlock('72,800', '73,000', '69,800', '70,000', '69,000') + '\n\n' + PP5 + '\n\n' + COL5 + '\n' + WARRANTY },
  { id: 'emas7-prime', brand: 'e.MAS', model: 'e.MAS 7', variant: 'Prime', photo: 'photos/emas7-prime.webp',
    price: 103800, insured: 96000, roadTax: 180, rebate: 7000, brochures: [BR7, PL7],
    promo: 'Launch Rebate RM7,000 · Power Pack+ 送充电器、V2L、Trade-in RM5,000',
    notes: '纯电 SUV · AEGIS 刀片电池 49.52 kWh\n续航 WLTP 345 km / NEDC 410 km\n160 kW · 320 Nm · 0-100km/h 6.9 秒 · 极速 175 km/h\n快充 DC 80 kW (30-80% 约 20 分钟) · AC 11 kW (10-100% 4.9 小时)\n18 寸 225/55 R18 · 车重 1,662 kg · 15.4" 2.5K 屏幕\n\n' +
      priceBlock('103,800', '104,000', '96,800', '97,000', '96,000', 'Launch Rebate RM7,000') + '\n\n' + PP7 + '\n\n' + COL7 + '\n' + WARRANTY },
  { id: 'emas7-premium', brand: 'e.MAS', model: 'e.MAS 7', variant: 'Premium', photo: 'photos/emas7-premium.webp',
    price: 119800, insured: 112000, roadTax: 180, rebate: 7000, brochures: [BR7, PL7],
    promo: 'Launch Rebate RM7,000 · Power Pack+ 送充电器、V2L、Trade-in RM5,000',
    notes: '纯电 SUV · AEGIS 刀片电池 60.22 kWh\n续航 WLTP 410 km / NEDC 470 km\n160 kW · 320 Nm · 0-100km/h 7.1 秒 · 极速 175 km/h\n快充 DC 100 kW (30-80% 约 20 分钟) · AC 11 kW (10-100% 6.1 小时)\n19 寸 235/50 R19 · 车重 1,765 kg\n全景天窗 · 电动尾门 · HUD 抬头显示 · 前座通风 · 16 喇叭 Flyme 音响 · 256 色氛围灯\n\n' +
      priceBlock('119,800', '120,000', '112,800', '113,000', '112,000', 'Launch Rebate RM7,000') + '\n\n' + PP7 + '\n\n' + COL7 + '\n' + WARRANTY },
  { id: 'emas7-premiumplus', brand: 'e.MAS', model: 'e.MAS 7', variant: 'Premium Plus', photo: 'photos/emas7-premiumplus.webp',
    price: 125800, insured: 118000, roadTax: 180, rebate: 7000, brochures: [BR7, PL7],
    promo: 'Launch Rebate RM7,000 · Power Pack+ 送充电器、V2L、Trade-in RM5,000',
    notes: '纯电 SUV · 最高配 · AEGIS 刀片电池 68.39 kWh\n续航 WLTP 450 km / NEDC 525 km\n160 kW · 320 Nm · 0-100km/h 7.6 秒 · 极速 175 km/h\n快充 DC 115 kW (30-80% 约 20 分钟) · AC 11 kW (10-100% 6.7 小时)\n19 寸 235/50 R19 · 车重 1,815 kg\n\n比 Premium 多:\n• 前座通风 + 按摩座椅\n• 副驾 4 向电动座椅 + 记忆功能 · 副驾腿托\n• 新 ADAS: Evasive Manoeuvre Assist、Front Cross-Traffic Alert、Active Lane Change Assist\n\n' +
      priceBlock('125,800', '126,000', '118,800', '119,000', '118,000', 'Launch Rebate RM7,000') + '\n\n' + PP7 + '\n\n' + COL7 + '\n' + WARRANTY },
  { id: 'emas7phev-prime', brand: 'e.MAS', model: 'e.MAS 7 PHEV', variant: 'Prime', photo: 'photos/phev-prime.webp',
    price: 109800, insured: 105000, roadTax: 120, rebate: 4000, loanRate: 1.68, loanYears: 5, brochures: [BR7P, PL7P],
    promo: 'Launch Power Pack: 送 7kW 充电器 · 贷款低至 1.68% (5 年) · Carsome trade-in RM1,000',
    notes: 'PHEV 插电混动 · 1.5L 引擎 + 电动马达 (前驱 FWD)\n电池 18.4 kWh LFP · 纯电续航 105 km (NEDC)\n总续航 1,000 km · 油耗 4.3 L/100km (NEDC)\n综合 193 kW · 262 Nm · 0-100km/h 8.0 秒\n快充 DC 30 kW · AC 6.6 kW · 18 寸轮胎 · 油箱 51 L\n\n' +
      priceBlock('109,800', '110,150', '105,800', '106,150', '105,000') + '\n\n' + PP7P + '\n\n' + COL7P },
  { id: 'emas7phev-premium', brand: 'e.MAS', model: 'e.MAS 7 PHEV', variant: 'Premium', photo: 'photos/phev-premium.webp',
    price: 123800, insured: 119000, roadTax: 120, rebate: 4000, loanRate: 1.68, loanYears: 5, brochures: [BR7P, PL7P],
    promo: 'Launch Power Pack: 送 7kW 充电器 · 贷款低至 1.68% (5 年) · Carsome trade-in RM1,000',
    notes: 'PHEV 插电混动 · 1.5L 引擎 + 电动马达 (前驱 FWD)\n电池 29.8 kWh LFP · 纯电续航 170 km (NEDC)\n总续航 1,065 km · 油耗 4.4 L/100km (NEDC)\n综合 193 kW · 262 Nm · 0-100km/h 8.2 秒\n快充 DC 60 kW · AC 6.6 kW · 19 寸轮胎 · 油箱 51 L\n\n' +
      priceBlock('123,800', '124,150', '119,800', '120,150', '119,000') + '\n\n' + PP7P + '\n\n' + COL7P },
  { id: 'emas7phev-premiumplus', brand: 'e.MAS', model: 'e.MAS 7 PHEV', variant: 'Premium Plus', photo: 'photos/phev-premiumplus.webp',
    price: 129800, insured: 125000, roadTax: 120, rebate: 4000, loanRate: 1.68, loanYears: 5, brochures: [BR7P, PL7P],
    promo: 'Launch Power Pack: 送 7kW 充电器 · 贷款低至 1.68% (5 年) · Carsome trade-in RM1,000',
    notes: 'PHEV 插电混动 · 最高配\n电池 29.8 kWh LFP · 纯电续航 170 km (NEDC)\n总续航 1,065 km · 油耗 4.4 L/100km (NEDC)\n综合 193 kW · 262 Nm · 0-100km/h 8.2 秒\n快充 DC 60 kW · AC 6.6 kW · 19 寸轮胎 · 油箱 51 L\n（详细配置看 brochure 规格表）\n\n' +
      priceBlock('129,800', '130,150', '125,800', '126,150', '125,000') + '\n\n' + PP7P + '\n\n' + COL7P },
];

// First line of the notes the earlier app versions preloaded; notes that still start with it
// were never edited by the user and can be replaced with the new ones.
// ---- Toyota (UMW Toyota price lists, Peninsular Malaysia, Individual Private) ----
// Brochures are 6-10 MB each, so they are links to toyota.com.my instead of being bundled.
const TB = 'https://www.toyota.com.my/content/dam/malaysia/model-brochures/brochures/';
const TP = 'https://www.toyota.com.my/content/dam/malaysia/price-list-maintenance-packages/';
// [id, model, variant, photo, selling, puspakom, roadTax, reg, OTR, sumInsured, spec, brochure, priceList]
const TOYOTA_ROWS = [
  ['vios-15e', 'Vios', '1.5E AT', 'vios', 90310, 0, 90, 150, 90600, 90000, '1,496 cc 汽油', 'vios/october-2026/toyota-vios-e-brochure.pdf', 'vios-hev/july-2026/1.0-pm(ip)-vios.pdf'],
  ['vios-15g', 'Vios', '1.5G AT', 'vios', 96310, 0, 90, 150, 96600, 96000, '1,496 cc 汽油', 'vios/october-2026/toyota-vios-e-brochure.pdf', 'vios-hev/july-2026/1.0-pm(ip)-vios.pdf'],
  ['vios-hev', 'Vios', '1.5 HEV AT', 'vios-hev', 103610, 0, 90, 150, 103900, 103000, '1,496 cc Hybrid', 'vios-hev/april-2026/toyota-vios-hev-e-brochure.pdf', 'vios-hev/july-2026/1.0-pm(ip)-vios.pdf'],
  ['vios-hev-grs', 'Vios', '1.5 HEV GR Sport AT', 'vios-hev', 109610, 0, 90, 150, 109900, 109000, '1,496 cc Hybrid', 'vios-hev-grs/april-2026/toyota-vios-hev-gr-sport-e-brochure.pdf', 'vios-hev/july-2026/1.0-pm(ip)-vios.pdf'],
  ['yaris-15e', 'Yaris', '1.5E AT', 'yaris', 90110, 0, 90, 150, 90400, 90000, '1,496 cc 汽油', 'yaris/november-2026/v4/yaris-e-brochure.pdf', 'yaris/november-2026/1.0-pm(ipte)-yaris-price-list.pdf'],
  ['yaris-15g', 'Yaris', '1.5G AT', 'yaris', 96110, 0, 90, 150, 96400, 96000, '1,496 cc 汽油', 'yaris/november-2026/v4/yaris-e-brochure.pdf', 'yaris/november-2026/1.0-pm(ipte)-yaris-price-list.pdf'],
  ['yariscross-15s', 'Yaris Cross', '1.5S', 'yaris-cross', 99580, 0, 120, 150, 99900, 99000, '1,496 cc 汽油', 'yaris-cross/october-2026/all-new-yaris-cross-hev-e-brochure.pdf', 'toyota-yaris-cros-and-hev/july-2026/1.0-pm(ip)-yaris-cross.pdf'],
  ['yariscross-hev', 'Yaris Cross', '1.5S HEV', 'yaris-cross', 109580, 0, 120, 150, 109900, 109000, '1,496 cc Hybrid', 'yaris-cross/october-2026/all-new-yaris-cross-hev-e-brochure.pdf', 'toyota-yaris-cros-and-hev/july-2026/1.0-pm(ip)-yaris-cross.pdf'],
  ['veloz', 'Veloz', '1.5 AT', 'veloz', 94710, 0, 90, 150, 95000, 94000, '1,496 cc 汽油 · 7 座', 'veloz/november-2026/veloz-e-brochure.pdf', 'veloz/july-2026/1.0-pm-veloz-price-list.pdf'],
  ['corolla-18g', 'Corolla', '1.8G AT', 'corolla', 144120.8, 50, 279.2, 300, 144800, 144000, '1,798 cc 汽油', 'corolla/march-2026/v3/corolla-e-brochure.pdf', 'corolla/july-2026/1.0-pm-(ipte)-corolla.pdf'],
  ['corolla-grs', 'Corolla', '1.8 GR Sport AT', 'corolla', 149120.8, 50, 279.2, 300, 149800, 149000, '1,798 cc 汽油', 'corolla-gr-sport/october-2026/corolla-gr-sport-brochure.pdf', 'corolla/july-2026/1.0-pm-(ipte)-corolla.pdf'],
  ['cc-18v', 'Corolla Cross', '1.8V AT', 'corolla-cross', 133090.6, 0, 359.4, 300, 133800, 133000, '1,798 cc 汽油', 'corolla-cross-hev/2026/october/corolla-cross-hev-e-brochure.pdf', 'corolla-cross/july-2026/v2/1.0-pm(ip)-corolla-cross-price-list.pdf'],
  ['cc-hev', 'Corolla Cross', '1.8 HEV AT', 'corolla-cross', 140090.6, 0, 359.4, 300, 140800, 140000, '1,798 cc Hybrid', 'corolla-cross-hev/2026/october/corolla-cross-hev-e-brochure.pdf', 'corolla-cross/july-2026/v2/1.0-pm(ip)-corolla-cross-price-list.pdf'],
  ['cc-hev-grs', 'Corolla Cross', '1.8 HEV GR Sport AT', 'corolla-cross', 148090.6, 0, 359.4, 300, 148800, 148000, '1,798 cc Hybrid', 'corolla-cross-hev-gr/2026/october/corolla-cross-hev-gr-sport-e-brochure.pdf', 'corolla-cross/july-2026/v2/1.0-pm(ip)-corolla-cross-price-list.pdf'],
  ['camry-25v', 'Camry', '2.5V AT', 'camry', 220533, 50, 867, 300, 221800, 220000, '2,487 cc 汽油', '', 'camry-hev-and-ice/july-2026/1.0-pm-(ipte)-camry.pdf'],
  ['camry-hev', 'Camry', '2.5 HEV', 'camry', 247533, 50, 867, 300, 248800, 247000, '2,487 cc Hybrid', '', 'camry-hev-and-ice/july-2026/1.0-pm-(ipte)-camry.pdf'],
  ['zenix-20v', 'Innova Zenix', '2.0V', 'zenix', 164226.5, 50, 373.5, 300, 165000, 164000, '1,987 cc 汽油 · 7 座', 'august-2025/innova-zenix/v2/Innova-Zenix-e-Brochure.pdf', 'zenix/july-2026/1.0-pm-(ipte)-innova-zenix.pdf'],
  ['zenix-hev', 'Innova Zenix', '2.0 HEV', 'zenix', 201226.5, 50, 373.5, 300, 202000, 201000, '1,987 cc Hybrid · 7 座', 'august-2025/innova-zenix/v2/Innova-Zenix-e-Brochure.pdf', 'zenix/july-2026/1.0-pm-(ipte)-innova-zenix.pdf'],
  ['harrier-hev', 'Harrier', '2.5 HEV', 'harrier', 287770.4, 50, 829.6, 300, 289000, 287000, '2,487 cc Hybrid', 'harrier-hev/october-2026/v4/harrier-hev-e-brochure.pdf', 'harrier-hev/november-2026/1.0-pm-ipte-cpte-harrier.pdf'],
  ['fortuner-24', 'Fortuner', '2.4 AT 4x4', 'fortuner', 194775.6, 0, 754.4, 300, 195880, 194000, '2,393 cc Diesel', 'fortuner/2026/july/v2/fortuner-e-brochure.pdf', 'fortuner/july-2026/v4/1.0-pm-(ipte)-fortuner-price-list.pdf'],
  ['fortuner-27srz', 'Fortuner', '2.7 SRZ AT 4x4', 'fortuner', 201379.6, 0, 1150.4, 300, 202880, 201000, '2,694 cc 汽油', 'fortuner/2026/july/v2/fortuner-e-brochure.pdf', 'fortuner/july-2026/v4/1.0-pm-(ipte)-fortuner-price-list.pdf'],
  ['fortuner-28vrz', 'Fortuner', '2.8 VRZ AT 4x4', 'fortuner', 240282, 0, 1248, 300, 241880, 240000, '2,755 cc Diesel', 'fortuner/2026/july/v2/fortuner-e-brochure.pdf', 'fortuner/july-2026/v4/1.0-pm-(ipte)-fortuner-price-list.pdf'],
  ['hilux-sc24', 'Hilux', 'S/Cab 2.4 MT 4x4', 'hilux', 103775.6, 0, 754.4, 300, 104880, 103000, '2,393 cc Diesel', 'hilux/2026/october/hilux-gr-s-rogue-e-brochure.pdf', 'hilux/july-2026/v3/1.0-pm-(ipte)-hilux-price-list.pdf'],
  ['hilux-dc24e-mt', 'Hilux', 'D/Cab 2.4E MT 4x4', 'hilux', 116775.6, 0, 754.4, 300, 117880, 116000, '2,393 cc Diesel', 'hilux/2026/october/hilux-gr-s-rogue-e-brochure.pdf', 'hilux/july-2026/v3/1.0-pm-(ipte)-hilux-price-list.pdf'],
  ['hilux-dc24e-at', 'Hilux', 'D/Cab 2.4E AT 4x4', 'hilux', 118775.6, 0, 754.4, 300, 119880, 118000, '2,393 cc Diesel', 'hilux/2026/october/hilux-gr-s-rogue-e-brochure.pdf', 'hilux/july-2026/v3/1.0-pm-(ipte)-hilux-price-list.pdf'],
  ['hilux-dc24v', 'Hilux', 'D/Cab 2.4V AT 4x4', 'hilux', 148475.6, 0, 754.4, 300, 149580, 148000, '2,393 cc Diesel', 'hilux/2026/october/hilux-gr-s-rogue-e-brochure.pdf', 'hilux/july-2026/v3/1.0-pm-(ipte)-hilux-price-list.pdf'],
  ['hilux-rogue', 'Hilux', 'D/Cab 2.8 Rogue AT 4x4', 'hilux', 161482, 0, 1248, 300, 163080, 161000, '2,755 cc Diesel', 'hilux/2026/october/hilux-gr-s-rogue-e-brochure.pdf', 'hilux/july-2026/v3/1.0-pm-(ipte)-hilux-price-list.pdf'],
  ['hilux-grs', 'Hilux', 'D/Cab 2.8 GR Sport AT 4x4', 'hilux', 171682, 0, 1248, 300, 173280, 171000, '2,755 cc Diesel', 'hilux/2026/october/hilux-gr-s-rogue-e-brochure.pdf', 'hilux/july-2026/v3/1.0-pm-(ipte)-hilux-price-list.pdf'],
  ['hilux-bev', 'Hilux', 'D/Cab BEV 4x4', 'hilux-bev', 225740, 50, 160, 300, 226300, 225000, '电动 EV · 144 kW', 'hilux-bev/april-2026/hilux-bev-e-brochure.pdf', 'hilux-bev/march-2026/v2/1.0-pm-(ipte-cpte)-hilux-bev-price-list.pdf'],
  ['bz4x', 'bZ4X', '', 'bz4x', 219400, 50, 200, 300, 220000, 219000, '电动 EV · 167 kW', 'bz4x/march-2026/bz4x-e-brochure.pdf', 'bz4x/march-2026/1.0-pm-bz4x-price-list.pdf'],
  ['urban-cruiser', 'Urban Cruiser', '', 'urban-cruiser', 197480, 50, 120, 300, 198000, 197000, '电动 EV · 128 kW', 'urban-cruiser/march-2026/urban-cruiser-bev-e-brochure.pdf', 'urban-cruiser/march-2026/1.0-pm-urban-cruiser-price-list.pdf'],
  ['vellfire-25', 'Vellfire', '2.5 AT', 'vellfire', 446764.8, 50, 835.2, 300, 448000, 446000, '2,494 cc 汽油', 'alphard-and-vellfire/november-2026/vellfire-alphard-e-brochure.pdf', 'vellfire/august-2026/1.0-pm-toyota-vellfire-price-list.pdf'],
  ['vellfire-hev', 'Vellfire', '2.5 HEV Executive Lounge', 'vellfire', 548670.4, 50, 829.6, 300, 549900, 548000, '2,487 cc Hybrid', 'alphard-and-vellfire/november-2026/vellfire-alphard-e-brochure.pdf', 'vellfire/august-2026/1.0-pm-toyota-vellfire-price-list.pdf'],
  ['alphard', 'Alphard', '2.4T Executive Lounge', 'alphard', 546845.6, 50, 754.4, 300, 548000, 547000, '2,393 cc Turbo 汽油', 'alphard-and-vellfire/november-2026/vellfire-alphard-e-brochure.pdf', 'alphard/august-2026/1.0-pm-toyota-alphard-price-list.pdf'],
  ['gr86-mt', 'GR86', '2.4 M/T', 'gr86', 294833, 50, 767, 300, 296000, 295000, '2,387 cc 汽油', 'gr-86/v2/gr86-brochure.pdf', 'gr-86/august-2026/1.0-pm(ip)-gr86-26.pdf'],
  ['gr86-at', 'GR86', '2.4 A/T', 'gr86', 304833, 50, 767, 300, 306000, 305000, '2,387 cc 汽油', 'gr-86/v2/gr86-brochure.pdf', 'gr-86/august-2026/1.0-pm(ip)-gr86-26.pdf'],
  ['grcorolla-mt', 'GR Corolla', '1.6T M/T', 'gr-corolla', 368342.8, 50, 207.2, 300, 368950, 368000, '1,618 cc Turbo 汽油', 'gr-corolla/january-2026/v3/GR-Corolla-Brochure.pdf', 'gr-corolla/jan-2026/1.0-pm(ip)-gr-corolla-price-list.pdf'],
  ['grcorolla-at', 'GR Corolla', '1.6T A/T', 'gr-corolla', 378342.8, 50, 207.2, 300, 378950, 378000, '1,618 cc Turbo 汽油', 'gr-corolla/january-2026/v3/GR-Corolla-Brochure.pdf', 'gr-corolla/jan-2026/1.0-pm(ip)-gr-corolla-price-list.pdf'],
  ['gryaris-mt', 'GR Yaris', '1.6 M/T', 'gr-yaris', 314992.8, 50, 207.2, 300, 315600, 315000, '1,618 cc Turbo 汽油', 'gr-yaris/october-2026/gr-yaris-e-brochure.pdf', 'gr-yaris/march-2026/1.0-pm(ip)-gr-yaris-price-list.pdf'],
  ['gryaris-at', 'GR Yaris', '1.6 A/T', 'gr-yaris', 324992.8, 50, 207.2, 300, 325600, 325000, '1,618 cc Turbo 汽油', 'gr-yaris/october-2026/gr-yaris-e-brochure.pdf', 'gr-yaris/march-2026/1.0-pm(ip)-gr-yaris-price-list.pdf'],
  ['hiace-slwb', 'Hiace', 'SLWB 2.8D AT Window Van', 'hiace-slwb', 170352, 50, 1248, 300, 172000, 170000, '2,755 cc Diesel', 'new-hiace/june-2025/Hiace-eBrochure.pdf', 'all-new-hiace/september-2026/v2/1.0-pm-(ipte)(cpte)-hiace-slwb.pdf'],
];
const TOYOTA_SEEDS = TOYOTA_ROWS.map(([id, model, variant, ph, sell, insp, rt, reg, otr, ins, spec, br, pl]) => ({
  id: 'toyota-' + id, brand: 'Toyota', model, variant, photo: `photos/toyota-${ph}.webp`,
  price: otr, insured: ins, roadTax: rt, reg, plate: 0, insp,
  brochures: [br && { name: `Toyota ${model} Brochure`, type: 'application/pdf', url: TB + br }, { name: `Toyota ${model} Price List (Semenanjung)`, type: 'application/pdf', url: TP + pl }].filter(Boolean),
  notes: `${spec}\n\n西马 Individual Private：\nSelling Price RM${sell.toLocaleString('en-MY', { minimumFractionDigits: 2 })}` +
    (insp ? `\nPuspakom RM${insp}` : '') + `\n路税 RM${rt.toFixed(2)} · 注册 RM${reg} · Ownership RM50\nOTR (没保险) RM${otr.toLocaleString('en-MY')} · 保额 RM${ins.toLocaleString('en-MY')}\n公司名下注册费 RM500`,
}));
console.assert(TOYOTA_ROWS.every(r => Math.abs(r[4] + r[5] + r[6] + r[7] + 50 - r[8]) < 0.01), 'Toyota OTR breakdown');
SEED_CARS.push(...TOYOTA_SEEDS);

// ================= Honda (Peninsular, private, OTR without insurance — honda.com.my loan calculator Dec 2026) =================
const HB = 'https://www.honda.com.my/asset/pixelvault/';
const HONDA_BR = { city: '2026-10/ebdaa8e1216c46f1dd8f37204c46eb0561c589eb15833.pdf', 'city-hatchback': '2026-10/5920397786050504d2624489b32d5a2f84eaf10028107.pdf',
  civic: '2026-12/735924fbf0033088142388367475b4bdd29f1f2c55447.pdf', crv: '2026-10/d29259926808486610f34bbb0a85ce764f965d3020441.pdf',
  hrv: '2026-11/5b143921a03dacc60e60c504e22c23abe89feabd49428.pdf', wrv: '2026-10/a534a8a02d8769faf758103c634de02369b7d01e60791.pdf',
  'type-r': '2023-09/2d0dd4ebe368dc06749810ee0c088aa50cb4074552697.pdf', en1: '2025-05/c82354af5074e4fdbc9b7cae37af48ef6a0648de79408.pdf',
  prelude: '2026-12/0dcba71456195ac6a08592698b27b8b132a65e03680.pdf' };
// [id, model, variant, photo/brochure key, OTR w/o insurance, cc (or kW for EV), spec]
const HONDA_ROWS = [
  ['city-15e', 'City', '1.5L E', 'city', 89900, 1498, '1.5L i-VTEC 汽油'],
  ['city-15v', 'City', '1.5L V', 'city', 94900, 1498, '1.5L i-VTEC 汽油'],
  ['city-15rs', 'City', '1.5L RS', 'city', 99900, 1498, '1.5L i-VTEC 汽油'],
  ['city-ehev-rs', 'City', '1.5L e:HEV RS', 'city', 111900, 1498, '1.5L e:HEV Hybrid'],
  ['cityhb-15v', 'City Hatchback', '1.5L V', 'city-hatchback', 95900, 1498, '1.5L i-VTEC 汽油'],
  ['cityhb-15rs', 'City Hatchback', '1.5L RS', 'city-hatchback', 100900, 1498, '1.5L i-VTEC 汽油'],
  ['cityhb-ehev-rs', 'City Hatchback', '1.5L e:HEV RS', 'city-hatchback', 112900, 1498, '1.5L e:HEV Hybrid'],
  ['civic-15rs', 'Civic', '1.5L RS', 'civic', 149900, 1498, '1.5L VTEC Turbo'],
  ['civic-ehev-rs', 'Civic', '2.0L e:HEV RS', 'civic', 167900, 1993, '2.0L e:HEV Hybrid'],
  ['crv-15v', 'CR-V', '1.5L V', 'crv', 181900, 1498, '1.5L VTEC Turbo'],
  ['crv-ehev-e', 'CR-V', '2.0L e:HEV E', 'crv', 178200, 1993, '2.0L e:HEV Hybrid'],
  ['crv-ehev-rs', 'CR-V', '2.0L e:HEV RS', 'crv', 195900, 1993, '2.0L e:HEV Hybrid'],
  ['hrv-15s', 'HR-V', '1.5L S', 'hrv', 115900, 1498, '1.5L i-VTEC 汽油'],
  ['hrv-15te', 'HR-V', '1.5L T E', 'hrv', 130900, 1498, '1.5L VTEC Turbo'],
  ['hrv-15tv', 'HR-V', '1.5L T V', 'hrv', 137900, 1498, '1.5L VTEC Turbo'],
  ['hrv-ehev-rs', 'HR-V', '1.5L e:HEV RS', 'hrv', 143900, 1498, '1.5L e:HEV Hybrid'],
  ['wrv-15e', 'WR-V', '1.5L E', 'wrv', 94900, 1498, '1.5L i-VTEC 汽油'],
  ['wrv-15v', 'WR-V', '1.5L V', 'wrv', 98900, 1498, '1.5L i-VTEC 汽油'],
  ['wrv-15rs', 'WR-V', '1.5L RS', 'wrv', 104900, 1498, '1.5L i-VTEC 汽油'],
  ['type-r', 'Civic Type R', '2.0L Turbo', 'type-r', 399900, 1996, '2.0L VTEC Turbo · 6MT'],
  ['en1', 'e:N1', 'EV', 'en1', 150060, 'ev:150', '纯电 EV · 150 kW'],
  ['prelude', 'Prelude', '2.0L e:HEV', 'prelude', 278000, 1993, '2.0L e:HEV Hybrid'],
];
// shortcut: Honda only publishes the OTR total; road tax is computed and reg follows Toyota's pattern (≤1.5L RM150, else RM300), so the VSO breakdown is an estimate — the total matches the official OTR.
const HONDA_SEEDS = HONDA_ROWS.map(([id, model, variant, ph, otr, cc, spec]) => {
  const ev = String(cc).startsWith('ev:'), rt = ev ? roadTaxEV(+cc.slice(3)) : roadTaxCC(cc), reg = !ev && cc <= 1500 ? 150 : 300;
  return {
    id: 'honda-' + id, brand: 'Honda', model, variant, photo: `photos/honda-${ph}.webp`,
    price: otr, insured: Math.floor(otr / 1000) * 1000, roadTax: rt, reg, plate: 0, insp: 0,
    brochures: [{ name: `Honda ${model} Brochure`, type: 'application/pdf', url: HB + HONDA_BR[ph] }],
    notes: `${spec}\n\n西马 Individual Private：\nOTR (没保险) RM${otr.toLocaleString('en-MY')}（Honda 官网）\n路税约 RM${rt.toFixed(2)} · 注册约 RM${reg} · Ownership RM50（估计）\n保额按车价估计，请以保险公司为准`,
  };
});
console.assert(HONDA_SEEDS.length === 22 && HONDA_SEEDS.every(s => s.roadTax > 0 && HB + HONDA_BR[s.photo.slice(13, -4)]), 'Honda seeds');
SEED_CARS.push(...HONDA_SEEDS);

// ================= Perodua (Peninsular, private, OTR with sales tax, without insurance — perodua.com.my Dec 2026) =================
const PB = 'https://www.perodua.com.my/files/';
// [id, model, variant, photo key, OTR w/o insurance, cc, spec]
const PERODUA_ROWS = [
  ['axia-e', 'Axia', '1.0 E', 'axia', 22000, 998, '1.0L 汽油'],
  ['axia-g', 'Axia', '1.0 G', 'axia', 33900, 998, '1.0L 汽油'],
  ['axia-x', 'Axia', '1.0 X', 'axia', 38500, 998, '1.0L 汽油'],
  ['axia-se', 'Axia', '1.0 SE', 'axia', 43000, 998, '1.0L 汽油'],
  ['axia-av', 'Axia', '1.0 AV', 'axia', 49000, 998, '1.0L 汽油'],
  ['bezza-gm', 'Bezza', '1.0 G (Manual)', 'bezza', 34580, 998, '1.0L 汽油 · 手排'],
  ['bezza-ga', 'Bezza', '1.0 G (Auto)', 'bezza', 36580, 998, '1.0L 汽油'],
  ['bezza-x', 'Bezza', '1.3 X', 'bezza', 43980, 1329, '1.3L 汽油'],
  ['bezza-av', 'Bezza', '1.3 AV', 'bezza', 49980, 1329, '1.3L 汽油'],
  ['myvi-13g-nopsda', 'Myvi', '1.3 G (Without PSDA)', 'myvi', 46500, 1329, '1.3L 汽油 · D-CVT'],
  ['myvi-13g', 'Myvi', '1.3 G', 'myvi', 48500, 1329, '1.3L 汽油 · D-CVT'],
  ['myvi-15x', 'Myvi', '1.5 X', 'myvi', 50900, 1496, '1.5L 汽油 · D-CVT'],
  ['myvi-15h', 'Myvi', '1.5 H', 'myvi', 54900, 1496, '1.5L 汽油 · D-CVT'],
  ['myvi-15av', 'Myvi', '1.5 AV', 'myvi', 59900, 1496, '1.5L 汽油 · D-CVT'],
  ['ativa-x', 'Ativa', '1.0T X', 'ativa', 62500, 998, '1.0L Turbo'],
  ['ativa-h', 'Ativa', '1.0T H', 'ativa', 67300, 998, '1.0L Turbo · Metallic（Special Metallic +RM500）'],
  ['ativa-av', 'Ativa', '1.0T AV', 'ativa', 72600, 998, '1.0L Turbo · Metallic（Special Metallic +RM500 / 2-Tone +RM800）'],
  ['aruz-15x', 'Aruz', '1.5 X', 'aruz', 68900, 1496, '1.5L 汽油 · 7 人座'],
  ['aruz-15av', 'Aruz', '1.5 AV', 'aruz', 73900, 1496, '1.5L 汽油 · 7 人座'],
  ['alza-x', 'Alza', '1.5 X', 'alza', 62500, 1496, '1.5L 汽油 · 7 人座 MPV'],
  ['alza-h', 'Alza', '1.5 H', 'alza', 68000, 1496, '1.5L 汽油 · 7 人座 MPV'],
  ['alza-av', 'Alza', '1.5 AV', 'alza', 75500, 1496, '1.5L 汽油 · 7 人座 MPV'],
  ['traz-x', 'Traz', '1.5 X', 'traz', 76100, 1496, '1.5L 汽油 SUV'],
  ['traz-h', 'Traz', '1.5 H', 'traz', 81100, 1496, '1.5L 汽油 SUV'],
  ['traz-h2t', 'Traz', '1.5 H 2-Tone', 'traz', 82000, 1496, '1.5L 汽油 SUV'],
];
// shortcut: Perodua only publishes the OTR total; road tax is computed and reg follows Toyota's ≤1.5L RM150 pattern, so the VSO breakdown is an estimate — the total matches the official OTR.
const PERODUA_SEEDS = PERODUA_ROWS.map(([id, model, variant, ph, otr, cc, spec]) => {
  const rt = roadTaxCC(cc), reg = cc <= 1500 ? 150 : 300, M = ph[0].toUpperCase() + ph.slice(1);
  return {
    id: 'perodua-' + id, brand: 'Perodua', model, variant, photo: `photos/perodua-${ph}.webp`,
    price: otr, insured: Math.floor(otr / 1000) * 1000, roadTax: rt, reg, plate: 0, insp: 0,
    brochures: [{ name: `Perodua ${model} Brochure`, type: 'application/pdf', url: `${PB}${M}_Brochure.pdf` }],
    notes: `${spec}\n\n西马 Individual Private：\nOTR (含 Sales Tax，没保险) RM${otr.toLocaleString('en-MY')}（Perodua 官网）\n路税约 RM${rt.toFixed(2)} · 注册约 RM${reg} · Ownership RM50（估计）\n保额按车价估计，请以保险公司为准`,
  };
});
console.assert(PERODUA_SEEDS.length === 25 && PERODUA_SEEDS.every(s => s.roadTax > 0 && s.price > 20000), 'Perodua seeds');
SEED_CARS.push(...PERODUA_SEEDS);

// ================= Proton (Peninsular, Individual Private, OTR without insurance — proton.com price lists Dec 2026) =================
const PRB = 'https://cms-assets.proton.com/proton-cms-blob/media/';
// [model key, brochure, price list (blank = none published)]
const PROTON_DOCS = {
  saga: ['40ehguyc/all-new-saga-leaflet.pdf', 'ip4lyxes/all-new-proton-saga-pricelist_pm.pdf'],
  s70: ['4crprdug/2026-protons70_combine_brochure_sd.pdf', 'wzjbgkbt/proton-s70mc2_pm_22092026.pdf'],
  s70rs: ['jypbvvjm/2027-protons70rs-brochure.pdf', '3lxaxh4u/pm-2027-proton-s70-rs-pricelist-01122026.pdf'],
  x50: ['axmbrvrf/all-new-proton-x50-leaflet.pdf', 'mi4dqgcv/all-new-proton-x50-pricelist_pm.pdf'],
  x50se: ['cqklceii/x50-se_leaflet_hd.pdf', ''],
  x70: ['egudkist/2026-proton-x70-brochure.pdf', 'y52ki4nr/pm_pricelist-2026-proton-x70-28-jan.pdf'],
  x90: ['lzkpxp31/2026-proton-x90-leaflet.pdf', 'lzlh4qil/pm_pricelist-2026-proton-x90-11-mar.pdf'],
};
// [id, model, variant, key, OTR w/o insurance, road tax, sum insured, intro rebate, spec]; reg 150 + plate 50 + ownership 50 on every price list
const PROTON_ROWS = [
  ['saga-std', 'Saga', '1.5 Standard', 'saga', 38990, 90, 39000, 0, '1.5L 汽油'],
  ['saga-exe', 'Saga', '1.5 Executive', 'saga', 44990, 90, 45000, 0, '1.5L 汽油'],
  ['saga-pre', 'Saga', '1.5 Premium', 'saga', 49990, 90, 50000, 0, '1.5L 汽油'],
  ['s70-lite', 'S70', '1.5 Lite', 's70', 59800, 90, 60000, 3000, '1.5L 汽油'],
  ['s70-prime', 'S70', '1.5 Prime', 's70', 62800, 90, 63000, 3000, '1.5L 汽油'],
  ['s70rs-pre', 'S70 RS', '1.5TD Premium', 's70rs', 80800, 90, 81000, 5000, '1.5L Turbo'],
  ['s70rs-sl', 'S70 RS', '1.5TD Sportline', 's70rs', 84800, 90, 85000, 5000, '1.5L Turbo'],
  ['x50-exe', 'X50', '1.5TD Executive', 'x50', 89800, 120, 90000, 0, '1.5L Turbo SUV'],
  ['x50-pre', 'X50', '1.5TD Premium', 'x50', 101800, 120, 102000, 0, '1.5L Turbo SUV'],
  ['x50-flag', 'X50', '1.5TD Flagship', 'x50', 113300, 120, 113000, 0, '1.5L Turbo SUV'],
  ['x50se', 'X50', 'Sport Edition', 'x50se', 100300, 120, 101000, 0, '1.5L Turbo SUV · 介绍价（Sport Edition Exclusive Package 另加 RM1,999）'],
  ['x70-exe', 'X70', '1.5TD Executive', 'x70', 106800, 120, 107000, 0, '1.5L Turbo SUV'],
  ['x70-pre', 'X70', '1.5TD Premium', 'x70', 119800, 120, 120000, 0, '1.5L Turbo SUV'],
  ['x90-lite', 'X90', '1.5TD Lite', 'x90', 106800, 120, 107000, 7000, '1.5L Turbo 48V · 7 人座'],
  ['x90-prime', 'X90', '1.5TD Prime', 'x90', 116800, 120, 117000, 7000, '1.5L Turbo 48V · 7 人座'],
  ['x90-primex', 'X90', '1.5TD Prime X', 'x90', 122800, 120, 123000, 7000, '1.5L Turbo 48V · 7 人座'],
];
const PROTON_SEEDS = PROTON_ROWS.map(([id, model, variant, k, otr, rt, ins, reb, spec]) => {
  const [br, pl] = PROTON_DOCS[k], M = k === 'x50se' ? 'X50 SE' : model;
  return {
    id: 'proton-' + id, brand: 'Proton', model, variant, photo: `photos/proton-${k === 'x50se' ? 'x50' : k}.png`,
    price: otr, insured: ins, roadTax: rt, reg: 150, plate: 50, insp: 0, rebate: reb,
    brochures: [{ name: `Proton ${M} Brochure`, type: 'application/pdf', url: PRB + br }, pl && { name: `Proton ${M} Price List (Semenanjung)`, type: 'application/pdf', url: PRB + pl }].filter(Boolean),
    notes: `${spec}\n\n西马 Individual Private：\nOTR (没保险) RM${otr.toLocaleString('en-MY')}` + (reb ? `\n介绍价优惠 RM${reb.toLocaleString('en-MY')} → RM${(otr - reb).toLocaleString('en-MY')}` : '') +
      `\n路税 RM${rt} · 注册 RM150 · 车牌 RM50 · Ownership RM50\n保额 RM${ins.toLocaleString('en-MY')}\n公司名下注册费 RM500`,
  };
});
console.assert(PROTON_SEEDS.length === 16 && PROTON_SEEDS.every(s => PROTON_DOCS[s.photo.slice(14, -4)] && s.price - s.rebate > 38000), 'Proton seeds');
SEED_CARS.push(...PROTON_SEEDS);

// ================= Mazda (Peninsular, private, OTR without insurance — Bermaz price lists on mazda.com.my, Dec 2026) =================
const MZB = 'https://kentico.mazda.com.my/', mzu = p => MZB + p.replace(/\(/g, '%28').replace(/\)/g, '%29');
// key: [model name, brochure, West Malaysia price list]
const MAZDA_DOCS = {
  m3: ['Mazda3', 'Brochure/Mazda3_Brochure.pdf', 'PriceList/WestMalaysia/2026/Mazda3_Price(W).pdf'],
  mx5: ['MX-5 RF', 'Brochure/Mazda_MX-5RF_Brochure.pdf', 'PriceList/WestMalaysia/2025/MazdaMX5_Price(W).pdf'],
  cx30: ['CX-30', 'Brochure/Mazda_CX-30_Brochure.pdf', 'PriceList/WestMalaysia/2026/MazdaCX30_Price(W).pdf'],
  cx5: ['CX-5', 'Brochure/Mazda_CX-5_Brochure.pdf', 'PriceList/WestMalaysia/2026/MazdaCX5_Price(W).pdf'],
  ncx5: ['All-New CX-5', 'Brochure/AllNew_Mazda_CX-5_Brochure.pdf', 'PriceList/WestMalaysia/2026/AllNew_MazdaCX5_Price(W).pdf'],
  cx8: ['CX-8', 'Brochure/Mazda_CX-8_Brochure.pdf', 'PriceList/WestMalaysia/2025/MazdaCX8_Price(W).pdf'],
  cx60: ['CX-60', 'Brochure/Mazda_CX-60_Brochure.pdf', 'PriceList/WestMalaysia/2026/MazdaCX60_Price(W).pdf'],
  cx80: ['CX-80', 'Brochure/Mazda_CX-80_Brochure.pdf', 'PriceList/WestMalaysia/2026/MazdaCX80_Price(W).pdf'],
  bt50: ['BT-50', 'Brochure/Mazda_BT-50_Brochure.pdf', 'PriceList/WestMalaysia/2026/Mazda_BT50_Price(W).pdf'],
};
// [id, key, variant, selling price, accessories installed, plate, handling & inspection, road tax, reg, sum insured, spec]; metallic colour, ownership RM50
const MAZDA_ROWS = [
  ['m3-15', 'm3', '1.5G High Plus', 119900, 0, 80, 350, 90, 150, 120000, '1,496 cc · Sedan / Liftback · 日本原装'],
  ['m3-20', 'm3', '2.0 High Plus', 164900, 0, 80, 350, 379, 300, 165000, '1,998 cc · Sedan / Liftback · 日本原装'],
  ['m3-20sv', 'm3', '2.0 Liftback High Plus Black SV', 173900, 0, 80, 350, 379, 300, 174000, '1,998 cc · 日本原装'],
  ['mx5-at', 'mx5', '2.0 RF (Auto)', 295000, 0, 75, 350, 379, 300, 295000, '1,998 cc · 日本原装 · 保额估计'],
  ['mx5-mt', 'mx5', '2.0 RF (Manual)', 293000, 0, 75, 350, 379, 300, 293000, '1,998 cc · 日本原装 · 手排 · 保额估计'],
  ['cx30-h', 'cx30', '2.0G High', 129300, 3410, 80, 300, 379, 300, 130000, '1,998 cc · 含配件 RM3,410 · Premium 颜色 +RM2,000'],
  ['cx30-hp', 'cx30', '2.0G 2WD High+', 137300, 3410, 80, 300, 379, 300, 138000, '1,998 cc · 含配件 RM3,410 · Premium 颜色 +RM2,000'],
  ['cx30-hpp', 'cx30', '2.0G 2WD High+P', 145300, 3410, 80, 300, 379, 300, 146000, '1,998 cc · Sunroof · 含配件 RM3,410 · Premium 颜色 +RM2,000'],
  ['cx5-20m', 'cx5', '2.0G 2WD Mid', 134300, 3060, 80, 300, 439.2, 300, 135000, '1,998 cc · 含配件 RM3,060'],
  ['cx5-20h', 'cx5', '2.0G 2WD High', 146300, 6160, 80, 300, 439.2, 300, 147000, '1,998 cc · 含配件 RM6,160 · Premium 颜色 +RM3,300'],
  ['cx5-25h', 'cx5', '2.5G 2WD High', 163400, 6160, 80, 300, 830.4, 300, 164000, '2,488 cc · 含配件 RM6,160 · Premium 颜色 +RM3,300'],
  ['cx5-25awd', 'cx5', '2.5G AWD High T/C', 165200, 3160, 80, 300, 830.4, 300, 166000, '2,488 cc Turbo · 2025 年份 · 含配件 RM3,160 · Premium 颜色 +RM3,300'],
  ['ncx5-h', 'ncx5', '2.5G High', 169900, 0, 80, 350, 830.4, 300, 170000, '2,488 cc · Panoramic Sunroof · 日本原装'],
  ['ncx5-hnr', 'ncx5', '2.5G High (No Sunroof)', 166900, 0, 80, 350, 830.4, 300, 167000, '2,488 cc · 日本原装'],
  ['cx8-m', 'cx8', '2.5G 2WD Mid', 163800, 2600, 80, 300, 830.4, 300, 164000, '2,488 cc · 含配件 RM2,600 · Premium 颜色 +RM3,000'],
  ['cx8-h', 'cx8', '2.5G 2WD High', 169800, 2600, 80, 300, 830.4, 300, 170000, '2,488 cc · 含配件 RM2,600 · Premium 颜色 +RM3,000'],
  ['cx8-hp', 'cx8', '2.5G 2WD High Plus', 184800, 2600, 80, 300, 830.4, 300, 185000, '2,488 cc · 含配件 RM2,600 · Premium 颜色 +RM3,000'],
  ['cx8-awd', 'cx8', '2.5G AWD High Plus T/C', 199800, 2600, 80, 300, 830.4, 300, 200000, '2,488 cc Turbo · 含配件 RM2,600 · Premium 颜色 +RM3,000'],
  ['cx8-22d', 'cx8', '2.2D 2WD High Plus', 191800, 2600, 80, 300, 592.8, 300, 192000, '2,191 cc Diesel · 含配件 RM2,600 · Premium 颜色 +RM3,000'],
  ['cx60-25', 'cx60', '2.5G 2WD High', 198900, 0, 80, 350, 830.4, 300, 199000, '2,488 cc · 日本原装'],
  ['cx60-33', 'cx60', '3.3G M Hybrid AWD', 250000, 0, 80, 350, 2092.8, 300, 250000, '3,283 cc Mild Hybrid · 日本原装'],
  ['cx80-phev', 'cx80', '2.5G PHEV AWD', 285000, 0, 80, 350, 830.4, 300, 285000, '2,488 cc PHEV · 日本原装'],
  ['bt50', 'bt50', '3.0D High Plus DCab (AT)', 138000, 0, 80, 350, 1638.4, 300, 138000, '2,999 cc Diesel · Pickup'],
];
const MAZDA_SEEDS = MAZDA_ROWS.map(([id, k, variant, sell, acc, plate, insp, rt, reg, ins, spec]) => {
  const [model, br, pl] = MAZDA_DOCS[k], otr = round2(sell + acc + plate + insp + rt + reg + 50);
  return {
    id: 'mazda-' + id, brand: 'Mazda', model, variant, photo: `photos/mazda-${k}.webp`,
    price: otr, insured: ins, roadTax: rt, reg, plate, insp,
    brochures: [{ name: `Mazda ${model} Brochure`, type: 'application/pdf', url: mzu(br) }, { name: `Mazda ${model} Price List (Semenanjung)`, type: 'application/pdf', url: mzu(pl) }],
    notes: `${spec}\n\n西马 Individual Private：\nSelling Price RM${sell.toLocaleString('en-MY')}` + (acc ? ` + 配件 RM${acc.toLocaleString('en-MY')}` : '') +
      `\n车牌 RM${plate} · Handling & Inspection RM${insp} · 路税 RM${rt.toFixed(2)} · 注册 RM${reg} · Ownership RM50\nOTR (没保险) RM${otr.toLocaleString('en-MY', { minimumFractionDigits: 2 })} · 保额 RM${ins.toLocaleString('en-MY')}\n公司名下注册费 RM500，路税加倍`,
  };
});
// OTR totals as printed on the price lists
console.assert(MAZDA_SEEDS.length === 23 && [['mazda-m3-15', 120620], ['mazda-cx30-h', 133819], ['mazda-cx5-20m', 138529.2], ['mazda-cx8-22d', 195722.8], ['mazda-cx60-33', 252872.8], ['mazda-bt50', 140418.4], ['mazda-mx5-at', 296154]]
  .every(([id, v]) => MAZDA_SEEDS.find(s => s.id === id).price === v), 'Mazda seeds');
SEED_CARS.push(...MAZDA_SEEDS);

// ================= BYD (Peninsular, personal, OTR without insurance — Sime Darby Beyond Auto price lists on byd.simemotors.my, Dec 2026) =================
const BYB = 'https://byd.simemotors.my/pub/media/wysiwyg/2026-spec-price/';
// key: [model name, e-brochure, Peninsular price list]
const BYD_DOCS = {
  dolphin: ['Dolphin', 'BYD_26_DOLPHIN_Brochure.pdf', 'BYD_26_DOLPHIN_Brochure_WM.pdf'],
  atto2: ['Atto 2', 'BYD_26_ATTO_2_Brochure.pdf', 'BYD_25_ATTO-2-Specsheet_Brochure_WM.pdf'],
  atto3: ['Atto 3', 'BYD_26_Brochure_ATTO_3_Performance_6309.pdf', 'BYD_26_Brochure_ATTO_3_Performance_WM.pdf'],
  seal6: ['Seal 6', 'BYD_26_SEAL_6_Brochure.pdf', 'BYD_26_Brochure-Seal-6-Update-1_WM.pdf'],
  m6: ['M6', 'BYD_26_M6_Brochure.pdf', 'BYD_26_M-6-Pricing_WM.pdf'],
  seal: ['Seal', 'BYD_26_NEW_SEAL_Brochure.pdf', 'BYD_26_NEW_SEAL_Brochure_WM.pdf'],
  sealion7: ['Sealion 7', 'BYD_26_2026_SEALION_7_Brochure_Final_Digital.pdf', 'BYD_26_2026_SEALION_7_Brochure_Final_WM.pdf'],
  sealion8: ['Sealion 8', 'BYD_26_SEALION_8_eBrochure.pdf', 'BYD_26_SEALION_8_Price_List_WM.pdf'],
};
// [id, key, variant, RRP, road tax]; every list adds reg RM300 + ownership RM50 + EV plate RM150 + inspection (B2) RM200
const BYD_ROWS = [
  ['dolphin-std', 'dolphin', 'Standard', 100000, 40], ['dolphin-ext', 'dolphin', 'Extended', 124900, 160],
  ['atto2', 'atto2', '', 100000, 0],
  ['atto3-ultra', 'atto3', 'Ultra', 125800, 160], ['atto3-pre', 'atto3', 'Premium', 138800, 335], ['atto3-perf', 'atto3', 'Performance', 149800, 665],
  ['seal6-dyn', 'seal6', 'Dynamic', 100000, 70], ['seal6-pre', 'seal6', 'Premium', 115800, 180],
  ['m6-std', 'm6', 'Standard', 109800, 100], ['m6-ext', 'm6', 'Extended', 123800, 160],
  ['seal-pre', 'seal', 'Premium', 171800, 335], ['seal-perf', 'seal', 'Performance', 191800, 965],
  ['sealion7-dyn', 'sealion7', 'Dynamic', 163800, 200], ['sealion7-pre', 'sealion7', 'Premium', 188800, 335], ['sealion7-perf', 'sealion7', 'Performance', 203800, 965],
  ['sealion8-pre', 'sealion8', 'Premium', 238800, 715], ['sealion8-perf', 'sealion8', 'Performance', 258800, 2915],
];
const BYD_SEEDS = BYD_ROWS.map(([id, k, variant, rrp, rt]) => {
  const [model, br, pl] = BYD_DOCS[k], otr = rrp + rt + 700;
  return {
    id: 'byd-' + id, brand: 'BYD', model, variant, photo: `photos/byd-${k}.webp`,
    price: otr, insured: Math.floor(rrp / 1000) * 1000, roadTax: rt, reg: 300, plate: 150, insp: 200,
    brochures: [{ name: `BYD ${model} Brochure`, type: 'application/pdf', url: BYB + br }, { name: `BYD ${model} Price List (Semenanjung)`, type: 'application/pdf', url: BYB + pl }],
    notes: `电动车 EV\n\n西马 Personal：\nRRP RM${rrp.toLocaleString('en-MY')}\n路税 ${rt ? 'RM' + rt : '豁免'} · 注册 RM300 · EV 车牌 RM150 · Inspection (B2) RM200 · Ownership RM50\nOTR (没保险) RM${otr.toLocaleString('en-MY')}\n保额按车价估计，请以保险公司为准\n公司名下注册费 RM500`,
  };
});
// OTR totals as printed on the price lists
console.assert(BYD_SEEDS.length === 17 && [['byd-atto2', 100700], ['byd-atto3-ultra', 126660], ['byd-dolphin-ext', 125760], ['byd-seal6-pre', 116680], ['byd-sealion7-perf', 205465], ['byd-sealion8-perf', 262415]]
  .every(([id, v]) => BYD_SEEDS.find(s => s.id === id).price === v), 'BYD seeds');
SEED_CARS.push(...BYD_SEEDS);

// ================= Chery (Peninsular, private individual, OTR without insurance — Chery Auto Malaysia price lists on chery.my, Dec 2026) =================
const CHB = 'https://www.chery.my/wp-content/uploads/';
// key: [model, brochure/spec sheet, Peninsular price list]
const CHERY_DOCS = {
  e5: ['Omoda E5', '2026/01/Chery_OMODA_E5_Brochure_Jan_2026.pdf', '2026/01/Omoda-E5_PM_-Pricelist_-01012026.pdf'],
  cross: ['Tiggo Cross', '2025/08/CHERY-MY_Tiggo-Cross-Brochure.pdf', '2026/10/PM_Tiggo_Cross_Pricelist_070102026_FA.pdf'],
  o5: ['O5', '2025/09/CO5_Specsheet_10092025_.pdf', '2025/09/CHERY.MY_Chery-O5-Pricelist_PM.pdf'],
  t7pro: ['Tiggo 7 Pro', '2026/12/Tiggo7pro-26112026_digital.pdf', '2025/01/T7P_PM_Pricelist_22122024.pdf'],
  t7phev: ['Tiggo 7 PHEV CSH', '2026/04/Tiggo-7-Phev-brochure.pdf', '2025/10/PM_Tiggo-7-Phev-Pricelist.pdf'],
  t8: ['Tiggo 8', '2026/04/Tiggo-8-Brochure-1.pdf', '2026/01/CHERY-TIGGO-8_PM-Pricelist.pdf'],
  t8phev: ['Tiggo 8 PHEV CSH', '2026/05/CHERY_TIGGO-8_PHEV-Brochure.pdf', '2025/10/PM_Tiggo-8-Phev-Pricelist.pdf'],
  t9: ['Tiggo 9', '2026/12/Tiggo-9_Specsheet_24112026Digital.pdf', '2026/06/CHERY.MY_Tiggo-9-PM-Pricelist_2026.pdf'],
};
// [id, key, variant, net selling price, reg, road tax, plate, sum insured, spec]; OTR = NSP + reg + road tax + plate + ownership RM50, no inspection fee
const CHERY_ROWS = [
  ['e5', 'e5', '', 146370, 300, 160, 98, 146400, '电动车 EV · 150 kW'],
  ['cross', 'cross', '1.5 Turbo', 88400, 150, 120, 80, 88500, '1.5 Turbo'],
  ['cross-se', 'cross', '1.5 Turbo Sport Edition', 91400, 150, 120, 80, 91500, '1.5 Turbo · 含 Sport Edition Aerokit RM3,000'],
  ['cross-hev', 'cross', '1.5 Hybrid CSH', 99400, 150, 120, 80, 99500, '1.5 Hybrid CSH'],
  ['o5', 'o5', '1.5 Turbo', 116400, 150, 120, 80, 116400, '1.5 Turbo'],
  ['t7pro', 't7pro', '1.6 TGDi', 123250, 300, 120, 80, 123000, '1.6 TGDi'],
  ['t7phev', 't7phev', '1.5 TGDi + DHT', 129400, 150, 120, 80, 129400, 'PHEV 插电混动 · 1.5 TGDi + DHT'],
  ['t8', 't8', '1.6 TGDi', 129250, 300, 120, 80, 129500, '1.6 TGDi'],
  ['t8phev', 't8phev', '1.5 TGDi + DHT', 159400, 150, 120, 80, 159400, 'PHEV 插电混动 · 1.5 TGDi + DHT'],
  ['t9', 't9', '2.0 TGDi AWD', 178930.8, 300, 439.2, 80, 179600, '2.0 TGDi + 7DCT · AWD'],
];
const CHERY_SEEDS = CHERY_ROWS.map(([id, k, variant, nsp, reg, rt, plate, ins, spec]) => {
  const [model, br, pl] = CHERY_DOCS[k], otr = round2(nsp + reg + rt + plate + 50);
  return {
    id: 'chery-' + id, brand: 'Chery', model, variant, photo: `photos/chery-${k}.webp`,
    price: otr, insured: ins, roadTax: rt, reg, plate, insp: 0,
    brochures: [{ name: `Chery ${model} Brochure`, type: 'application/pdf', url: CHB + br }, { name: `Chery ${model} Price List (Semenanjung)`, type: 'application/pdf', url: CHB + pl }],
    notes: `${spec}\n\n西马 Private Individual：\nOTR (没保险) RM${otr.toLocaleString('en-MY')}\n路税 RM${rt} · 注册 RM${reg} · 车牌 RM${plate} · Ownership RM50\n保额 RM${ins.toLocaleString('en-MY')}\n公司名下注册费 RM500`,
  };
});
// OTR totals as printed on the price lists
console.assert(CHERY_SEEDS.length === 10 && [['chery-e5', 146978], ['chery-cross-se', 91800], ['chery-o5', 116800], ['chery-t7pro', 123800], ['chery-t8phev', 159800], ['chery-t9', 179800]]
  .every(([id, v]) => CHERY_SEEDS.find(s => s.id === id).price === v), 'Chery seeds');
SEED_CARS.push(...CHERY_SEEDS);

// ---- Jaecoo (Peninsular price lists from omodajaecoo.com.my) ----
const JCB = 'https://www.omodajaecoo.com.my/themes/demo/assets/';
// key: [model, brochure, Peninsular price list]
const JAECOO_DOCS = {
  j5: ['J5', 'pdf/J5_Brochure.pdf', 'price-list/J5_pricelist_2WD_PM.pdf'],
  j5ev: ['J5 EV', 'pdf/J5EV_Brochure.pdf', 'price-list/J5EV-Pricelist-PM.pdf'],
  j7: ['J7', 'brochure/J7_brochure_website.pdf', 'price-list/J7_pricelist_2WD_PM.pdf'],
  j7awd: ['J7', 'brochure/J7_brochure_website.pdf', 'price-list/J7%20pricelist-AWD-PM.pdf'],
  j7phev: ['J7 PHEV', 'pdf/J7_PHEV_Brochure.pdf', 'price-list/J7_PHEV_Pricelist_PM_August.pdf'],
  j8: ['J8', 'pdf/J8_Brochure.pdf', 'price-list/J8_2WD_Price_List.pdf'],
  j8awd: ['J8', 'pdf/J8_Brochure.pdf', 'price-list/J8_AWD_Price_List.pdf'],
};
// [id, docs key, photo, variant, selling price, reg, road tax, plate, sum insured, spec]; OTR = selling + reg + road tax + plate + ownership RM50
const JAECOO_ROWS = [
  ['j5', 'j5', 'j5', '1.5 TCI 2WD', 107600, 150, 120, 80, 107700, '1.5 TCI Petrol · 108 kW · 210 Nm'],
  ['j5ev', 'j5ev', 'j5ev', 'FWD', 118092, 300, 180, 178, 118000, 'EV · 155 kW · 288 Nm · 461 km (NEDC)'],
  ['j7', 'j7', 'j7', '1.6 TGDi 2WD', 138250, 300, 120, 80, 138100, '1.6 TGDi · 194 hp · 290 Nm · 7DCT'],
  ['j7awd', 'j7awd', 'j7', '1.6 TGDi AWD', 148250, 300, 120, 80, 148000, '1.6 TGDi · 194 hp · 290 Nm · 7DCT · AWD'],
  ['j7phev', 'j7phev', 'j7phev', 'SHS-P', 158400, 150, 120, 80, 158000, 'PHEV · 1.5 TGDi + electric motor · 255 kW · 525 Nm'],
  ['j8', 'j8', 'j8', '2.0 TGDi 2WD', 177930.8, 300, 439.2, 80, 177000, '2.0 TGDi · 245 hp · 385 Nm'],
  ['j8awd', 'j8awd', 'j8', '2.0 TGDi AWD', 197930.8, 300, 439.2, 80, 197000, '2.0 TGDi · 245 hp · 385 Nm · AWD'],
];
const JAECOO_SEEDS = JAECOO_ROWS.map(([id, k, ph, variant, nsp, reg, rt, plate, ins, spec]) => {
  const [model, br, pl] = JAECOO_DOCS[k], otr = round2(nsp + reg + rt + plate + 50), m = n => n.toLocaleString('en-MY');
  return {
    id: 'jaecoo-' + id, brand: 'Jaecoo', model, variant, photo: `photos/jaecoo-${ph}.webp`,
    price: otr, insured: ins, roadTax: rt, reg, plate, insp: 0,
    brochures: [{ name: `Jaecoo ${model} Brochure`, type: 'application/pdf', url: JCB + br }, { name: `Jaecoo ${model} ${variant} Price List (Semenanjung)`, type: 'application/pdf', url: JCB + pl }],
    notes: `${spec}\n\nPrivate Individual (Peninsular):\nOTR (excl. insurance) RM${m(otr)}\nRoad tax RM${rt} · Registration RM${reg} · Number plate RM${plate} · Ownership RM50\nSum insured RM${m(ins)}\nCompany registration fee RM500`,
  };
});
// OTR totals as printed on the price lists
console.assert(JAECOO_SEEDS.length === 7 && [['jaecoo-j5', 108000], ['jaecoo-j5ev', 118800], ['jaecoo-j7', 138800], ['jaecoo-j7awd', 148800], ['jaecoo-j7phev', 158800], ['jaecoo-j8', 178800], ['jaecoo-j8awd', 198800]]
  .every(([id, v]) => JAECOO_SEEDS.find(s => s.id === id).price === v), 'Jaecoo seeds');
SEED_CARS.push(...JAECOO_SEEDS);

// ---- Jetour (Peninsular price lists from jetour.com.my; T1 = launch price from press, Jul 2026) ----
const JTB = 'https://jetour.com.my/models/';
// key: [model, brochure, Peninsular price list]
const JETOUR_DOCS = {
  dashing: ['Dashing', 'wp-content/uploads/2025/08/Jetour-Dashing-eBrochure.pdf', 'wp-content/uploads/2026/01/JETOUR0005-Jetour-Dashing-Spec-Flyer-A4-Vertical-Peninsular.pdf'],
  vt9: ['VT9', 'wp-content/uploads/2026/01/JETOUR0008-JETOUR-VT9-POSM_Brochure_Jan-2026.pdf', 'wp-content/uploads/2026/01/JETOUR0008-JETOUR-VT9-POSM_Spec-Sheet-Flyer_A4_Peninsular_Malaysia_Jan2026.pdf'],
  t1: ['T1', 't1/assets/files/t1/T1%20Brochure_Booklet_NEW_FA_E.pdf', 't1/assets/files/t1/T1%20Est%20Price%20List%20PM%2022072026.pdf'],
  t2: ['T2', 'wp-content/uploads/2026/03/JETOUR0041-Jetour-T2-eBrochure-16032026.pdf', 'wp-content/uploads/2026/03/JETOUR0041-Jetour-T2-Flyer_A4_Vertical.pdf'],
  t2idm: ['T2 i-DM', 't2-phev/assets/temp/T2%20i-DM%20Brouchure.pdf', 't2-phev/assets/temp/JETOUR%20T2%20i-DM%20Price%20List%20(Peninsular%20Malaysia).pdf'],
};
// [id, docs key, photo, variant, selling price, reg, road tax, plate, sum insured, spec]; OTR = selling + reg + road tax + plate + ownership RM50
const JETOUR_ROWS = [
  ['dashing', 'dashing', 'dashing', 'Comfort', 109800, 150, 120, 80, 110000, '1.5 TCI · 156 PS · 230 Nm · 6DCT'],
  ['dashing-prime', 'dashing', 'dashing', 'Prime', 116800, 150, 120, 80, 117000, '1.5 TCI · 156 PS · 230 Nm · 6DCT'],
  ['vt9', 'vt9', 'vt9', 'Comfort', 118800, 150, 120, 80, 119000, '1.5 TCI · 156 PS · 230 Nm · 6DCT · 7-seater'],
  ['vt9-prime', 'vt9', 'vt9', 'Prime', 123800, 150, 120, 80, 124000, '1.5 TCI · 156 PS · 230 Nm · 6DCT · 7-seater'],
  ['t1', 't1', '', '1.5 TGDi 2WD', 129800, 150, 120, 80, 129000, '1.5 TGDi 2WD · estimated price, confirm with Jetour'],
  ['t1-xwd', 't1', '', '2.0 TGDi XWD', 146800, 300, 439.2, 80, 146000, '2.0 TGDi XWD · estimated price, confirm with Jetour'],
  ['t2', 't2', 't2', '2.0 TGDi XWD', 156800, 300, 439.2, 80, 156000, '2.0 TGDi · 180 kW · 375 Nm · 7DCT · XWD'],
  ['t2idm', 't2idm', 't2idm', '1.5 TGDi i-DM', 162800, 150, 120, 80, 160000, 'PHEV · 1.5 TGDi + dual motor · 265 kW · 610 Nm · 18.4 kWh · up to 100+ km EV'],
];
const JETOUR_SEEDS = JETOUR_ROWS.map(([id, k, ph, variant, nsp, reg, rt, plate, ins, spec]) => {
  const [model, br, pl] = JETOUR_DOCS[k], otr = round2(nsp + reg + rt + plate + 50), m = n => n.toLocaleString('en-MY');
  return {
    id: 'jetour-' + id, brand: 'Jetour', model, variant, photo: ph ? `photos/jetour-${ph}.webp` : '',
    price: otr, insured: ins, roadTax: rt, reg, plate, insp: 0,
    brochures: [{ name: `Jetour ${model} Brochure`, type: 'application/pdf', url: JTB + br }, { name: `Jetour ${model} ${variant} Price List (Semenanjung)`, type: 'application/pdf', url: JTB + pl }],
    notes: `${spec}\n\nPrivate Individual (Peninsular):\nOTR (excl. insurance) RM${m(otr)}\nRoad tax RM${rt} · Registration RM${reg} · Number plate RM${plate} · Ownership RM50\nSum insured RM${m(ins)}\nCompany registration fee RM500`,
  };
});
// OTR totals as printed on the price lists (T1 computed from the launch price)
console.assert(JETOUR_SEEDS.length === 8 && [['jetour-dashing', 110200], ['jetour-dashing-prime', 117200], ['jetour-vt9', 119200], ['jetour-vt9-prime', 124200], ['jetour-t2', 157669.2], ['jetour-t2idm', 163200]]
  .every(([id, v]) => JETOUR_SEEDS.find(s => s.id === id).price === v), 'Jetour seeds');
SEED_CARS.push(...JETOUR_SEEDS);

// ---- Zeekr (Peninsular price lists from zeekrlife.com/en-my; 7X / X lists are the last page of the PM brochure) ----
const ZKB = 'https://www.zeekrlife.com/published/assets/';
// key: [model, brochure, Peninsular price list]
const ZEEKR_DOCS = {
  x: ['X', '7e26e450408364b43ef044b0e209151d2473f7c2a32de0a9226f3fd637fae0c2/Zeekr_X_Brochure_PM.pdf', '7e26e450408364b43ef044b0e209151d2473f7c2a32de0a9226f3fd637fae0c2/Zeekr_X_Brochure_PM.pdf'],
  '7x': ['7X', '1fe9888c6a699bb19e0a176abb7c46d08613bec288cc17989fc619f6403facee/Zeekr_7X_Brochure_PM.pdf', '1fe9888c6a699bb19e0a176abb7c46d08613bec288cc17989fc619f6403facee/Zeekr_7X_Brochure_PM.pdf'],
  '009': ['009', 'ca6039c1219893e0aeda25e98a567c88d1ae6cb5fe6a650d2070dfd26f8da526/Zeekr_009_Brochure.pdf', '37146dd1a0aa15a61a4e33a8bbbef07863717fa8c18f46f98443989376f4762f/Zeekr_009_Pricelist.pdf'],
  '009new': ['New 009', 'd85dfdef20d31f8017ca226b24427d616521b8de3b0c8cac78b5ee7e9bb5bec8/New_Zeekr_009_Brochure.pdf', '22059eecc9ecd9f2fb3ecbd5ff6e05e836743371d20e5d86922510dea54a3bf3/New_Zeekr_009_Pricelist-1.pdf'],
};
// [id, docs key, photo, variant, net selling price, road tax, spec]; every list adds reg RM300 + ownership RM50 + EV plate RM200 + inspection & handling RM250
const ZEEKR_ROWS = [
  ['x', 'x', 'x', 'Premium RWD', 158800, 395, 'EV · RWD · 66 kWh · 445 km (WLTP) · 0-100 5.3 s'],
  ['x-awd', 'x', 'xawd', 'Flagship AWD', 175800, 865, 'EV · AWD · 415 km (WLTP) · 0-100 3.7 s'],
  ['7x', '7x', '7x', 'RWD Standard', 182800, 575, 'EV · RWD · 480 km (WLTP) · 0-100 6.0 s · 800 V'],
  ['7x-lr', '7x', '7x', 'RWD Long Range', 193800, 575, 'EV · RWD · 100 kWh · 615 km (WLTP) · 800 V'],
  ['7x-awd', '7x', '7xawd', 'AWD Performance', 230800, 1740, 'EV · AWD · 100 kWh · 543 km (WLTP) · 646 PS · 0-100 3.8 s · 800 V'],
  ['009', '009', '009', 'Executive 7-Seater FWD', 304800, 395, 'EV MPV · 7-seater · 604 km (WLTP) · 0-100 7.9 s'],
  ['009-lux', '009new', '009new', 'Luxury 7-Seater AWD', 359800, 3515, 'EV MPV · 7-seater · AWD · 108 kWh · 540 km (WLTP) · 0-100 4.2 s'],
  ['009-ultra', '009new', '009new', 'Ultra-Luxury 6-Seater AWD', 369800, 3515, 'EV MPV · 6-seater · AWD · 108 kWh · 540 km (WLTP) · 0-100 4.2 s'],
];
const ZEEKR_SEEDS = ZEEKR_ROWS.map(([id, k, ph, variant, nsp, rt, spec]) => {
  const [model, br, pl] = ZEEKR_DOCS[k], otr = round2(nsp + 300 + rt + 50 + 200 + 250), ins = Math.floor(nsp / 1000) * 1000, m = n => n.toLocaleString('en-MY');
  return {
    id: 'zeekr-' + id, brand: 'Zeekr', model, variant, photo: `photos/zeekr-${ph}.webp`,
    price: otr, insured: ins, roadTax: rt, reg: 300, plate: 200, insp: 250,
    brochures: br === pl ? [{ name: `Zeekr ${model} Brochure + Price List (Semenanjung)`, type: 'application/pdf', url: ZKB + br }]
      : [{ name: `Zeekr ${model} Brochure`, type: 'application/pdf', url: ZKB + br }, { name: `Zeekr ${model} Price List (Semenanjung)`, type: 'application/pdf', url: ZKB + pl }],
    notes: `${spec}\n\nPrivate Individual (Peninsular):\nOTR (excl. insurance) RM${m(otr)}\nRoad tax RM${rt} · Registration RM300 · EV number plate RM200 · Inspection & handling RM250 · Ownership RM50\nSum insured about RM${m(ins)} (estimate, confirm with insurer)\nCompany registration fee RM500`,
  };
});
// OTR totals as printed on the price lists
console.assert(ZEEKR_SEEDS.length === 8 && [['zeekr-x', 159995], ['zeekr-x-awd', 177465], ['zeekr-7x', 184175], ['zeekr-7x-lr', 195175], ['zeekr-7x-awd', 233340], ['zeekr-009', 305995], ['zeekr-009-lux', 364115], ['zeekr-009-ultra', 374115]]
  .every(([id, v]) => ZEEKR_SEEDS.find(s => s.id === id).price === v), 'Zeekr seeds');
SEED_CARS.push(...ZEEKR_SEEDS);
// XPeng (Bermaz XPeng): OTR from the Malaysian launch / CKD price announcements; road tax / fee split is estimated
const XPB = 'https://s-cdn.xpeng.com/commoncms/prod/2026-11-11/';
// key: [model, brochure, spec sheet]
const XPENG_DOCS = {
  g6: ['G6', 'fa3ed41102d94eb09b552c88e483f4ff.pdf', 'a6130a4e376b4711806b741f07b2f4ca.pdf'],
  x9: ['X9', '553fbc6101d4447881c703e7d4933704.pdf', '9a7e88ebb89d4f16979d8343322f3e0e.pdf'],
};
// [id, docs key, variant, net selling price, road tax, spec]; every car adds reg RM300 + EV plate RM200 + ownership RM50
const XPENG_ROWS = [
  ['g6', 'g6', 'RWD Standard Range', 158888, 510, 'EV · RWD · 185 kW · 68.5 kWh LFP · 480 km (WLTP) · 0-100 6.9 s · CKD'],
  ['g6-lr', 'g6', 'RWD Long Range', 178888, 575, 'EV · RWD · 218 kW · 80.8 kWh LFP · 535 km (WLTP) · 0-100 6.7 s · CKD'],
  ['g6-awd', 'g6', 'AWD Performance', 189888, 1085, 'EV · AWD · 358 kW · 80.8 kWh LFP · 510 km (WLTP) · 0-100 4.1 s · CKD'],
  ['x9', 'x9', '2WD Standard Range', 279888, 635, 'EV MPV · 7-seater · 250 kW · 94.8 kWh LFP · 535 km (WLTP) · 0-100 8.2 s · CBU'],
  ['x9-lr', 'x9', '2WD Long Range', 297888, 635, 'EV MPV · 7-seater · 250 kW · 110 kWh NMC · 615 km (WLTP) · 0-100 7.75 s · CBU'],
  ['x9-awd', 'x9', 'AWD Performance', 333888, 1135, 'EV MPV · 7-seater · AWD · 110 kWh NMC · 580 km (WLTP) · 0-100 5.9 s · CBU'],
];
const XPENG_SEEDS = XPENG_ROWS.map(([id, k, variant, nsp, rt, spec]) => {
  const [model, br, sp] = XPENG_DOCS[k], otr = round2(nsp + 300 + rt + 200 + 50), ins = Math.floor(nsp / 1000) * 1000, m = n => n.toLocaleString('en-MY');
  return {
    id: 'xpeng-' + id, brand: 'XPeng', model, variant, photo: `photos/xpeng-${k}.webp`,
    price: otr, insured: ins, roadTax: rt, reg: 300, plate: 200, insp: 0,
    brochures: [{ name: `XPeng ${model} Brochure`, type: 'application/pdf', url: XPB + br }, { name: `XPeng ${model} Specifications`, type: 'application/pdf', url: XPB + sp }],
    notes: `${spec}\n\nPrivate Individual (Peninsular):\nOTR (excl. insurance) RM${m(otr)}\nSelling price RM${m(nsp)} + road tax, registration, EV plate and ownership (fee split estimated, confirm with XPeng)\nSum insured about RM${m(ins)} (estimate, confirm with insurer)`,
  };
});
// OTR totals as announced
console.assert(XPENG_SEEDS.length === 6 && [['xpeng-g6', 159948], ['xpeng-g6-lr', 180013], ['xpeng-g6-awd', 191523], ['xpeng-x9', 281073], ['xpeng-x9-lr', 299073], ['xpeng-x9-awd', 335573]]
  .every(([id, v]) => XPENG_SEEDS.find(s => s.id === id).price === v), 'XPeng seeds');
SEED_CARS.push(...XPENG_SEEDS);
// ---- Mitsubishi (official Peninsular price lists, Individual Private; Xpander 15/4/2026, Xforce 8/4/2026, Triton 2025-2026) ----
const MMB = 'https://www.mitsubishi-motors.com.my/wp-content/uploads/';
// key: [model, brochure, price list]
const MITSU_DOCS = {
  xpander: ['Xpander', 'xpander-brochure.pdf', 'xpander-pricelist-pm.pdf'],
  xforce: ['Xforce', 'xforce-brochure.pdf', 'xforce-pricelist-pm.pdf'],
  triton: ['Triton', 'triton-brochure.pdf', 'triton-pricelist-pm.pdf'],
  tritonsc: ['Triton Single Cab', 'triton-single-cab-at-brochure.pdf', 'triton-single-cab-at-pricelist-pm.pdf'],
  tritonscmt: ['Triton Single Cab', 'triton-single-cab-mt-brochure.pdf', 'triton-single-cab-mt-pricelist-pm.pdf'],
  tritonce: ['Triton', 'triton-championship-edition-brochure.pdf', 'triton-championship-edition-pricelist-pm.pdf'],
};
const XPD = [90, 150, 50, 0], XFC = [120, 150, 50, 0], TRI = [793.6, 300, 30, 200];  // road tax, registration, plate, inspection & handling
// [id (= photo), docs key, variant, OTR without insurance, fees, insured value, spec]
const MITSU_ROWS = [
  ['xpander', 'xpander', '1.5 4AT', 99980, XPD, 99000, '1.5L MIVEC petrol · 105 PS · 141 Nm · 4AT · 7-seater MPV'],
  ['xpander-plus', 'xpander', 'Plus 1.5 4AT', 109980, XPD, 109000, '1.5L MIVEC petrol · 105 PS · 141 Nm · 4AT · 7-seater MPV'],
  ['xforce-urban', 'xforce', 'Urban 1.5 CVT', 109980, XFC, 109000, '1.5L MIVEC petrol · 105 PS · 141 Nm · CVT · SUV'],
  ['xforce-ultimate', 'xforce', 'Ultimate 1.5 CVT', 119980, XFC, 119000, '1.5L MIVEC petrol · 105 PS · 141 Nm · CVT · SUV'],
  ['triton-sc-mt', 'tritonscmt', '2.4 4x4 MT', 104980, TRI, 103000, '2.4L turbo diesel · 184 PS · 430 Nm · 6MT · 4x4 single cab'],
  ['triton-sc-at', 'tritonsc', '2.4 4x4 AT', 107980, TRI, 106000, '2.4L turbo diesel · 184 PS · 430 Nm · 6AT · 4x4 single cab'],
  ['triton-gl-mt', 'triton', 'GL 2.4 4x4 MT', 114980, TRI, 113000, '2.4L turbo diesel · 184 PS · 430 Nm · 6MT · 4x4 double cab'],
  ['triton-gl-at', 'triton', 'GL 2.4 4x4 AT', 116980, TRI, 115000, '2.4L turbo diesel · 184 PS · 430 Nm · 6AT · 4x4 double cab'],
  ['triton-premium', 'triton', 'Premium 2.4 4x4 AT', 145980, TRI, 144000, '2.4L turbo diesel · 184 PS · 430 Nm · 6AT · 4x4 double cab'],
  ['triton-athlete', 'triton', 'Athlete 2.4 4x4 AT', 159980, TRI, 158000, '2.4L bi-turbo diesel · 204 PS · 470 Nm · 6AT · 4x4 double cab'],
  ['triton-ce', 'tritonce', 'Athlete Championship Edition 4x4 AT', 169980, TRI, 168000, '2.4L bi-turbo diesel · 204 PS · 470 Nm · 6AT · 4x4 · Jet Black Mica only'],
];
const MITSU_SEEDS = MITSU_ROWS.map(([id, k, variant, otr, [rt, reg, plate, insp], ins, spec]) => {
  const [model, br, pl] = MITSU_DOCS[k], m = n => n.toLocaleString('en-MY', { maximumFractionDigits: 2 });
  const sp = round2(otr - rt - reg - plate - insp - 50);
  return {
    id: 'mitsubishi-' + id, brand: 'Mitsubishi', model, variant, photo: `photos/mitsubishi-${id}.webp`,
    price: otr, insured: ins, roadTax: rt, reg, plate, insp,
    brochures: [{ name: `Mitsubishi ${model} Brochure`, type: 'application/pdf', url: MMB + 'brochures/' + br }, { name: `Mitsubishi ${model} Price List`, type: 'application/pdf', url: MMB + 'pricelist/' + pl }],
    notes: `${spec}\n\nPrivate Individual (Peninsular):\nSelling price RM${m(sp)}${insp ? ' · Inspection & handling RM' + insp : ''} · Number plate RM${plate}\nRoad tax RM${m(rt)} · Registration RM${reg} · H.P. ownership claim RM50\nOTR (excl. insurance) RM${m(otr)}\nInsured value RM${m(ins)}${k === 'xpander' || k === 'xforce' ? '\nQuartz White Pearl +RM400' : ''}`,
  };
});
// selling prices as printed on the official price lists
console.assert(MITSU_SEEDS.length === 11 && [['mitsubishi-xpander', 99640], ['mitsubishi-xforce-urban', 109610], ['mitsubishi-triton-sc-mt', 103606.4], ['mitsubishi-triton-athlete', 158606.4], ['mitsubishi-triton-ce', 168606.4]]
  .every(([id, v]) => { const s = MITSU_SEEDS.find(x => x.id === id); return round2(s.price - s.roadTax - s.reg - s.plate - s.insp - 50) === v; }), 'Mitsubishi seeds');
SEED_CARS.push(...MITSU_SEEDS);
// car notes/promo are shown in English in both languages (prices.json carries the same English text)
for (const s of SEED_CARS) { s.notes = trEN(s.notes || ''); if (s.promo) s.promo = trEN(s.promo); }

const OLD_NOTE_START = {
  'emas5-prime': '纯电 EV · CATL LFP 电池 30.12 kWh\n续航 WLTP 225 km / NEDC 285 km\n马力 58 kW',
  'emas5-premium': '纯电 EV · CATL LFP 电池 40.16 kWh\n续航 WLTP 325 km / NEDC 385 km\n马力 85 kW',
  'emas7-prime': '纯电 SUV · AEGIS 刀片电池 49.52 kWh\n续航 WLTP 345 km / NEDC 410 km\n160 kW · 320 Nm · 0-100km/h 6.9 秒 · 极速 175 km/h\n快充 DC 80 kW (30-80% 约 20 分钟) · AC 11 kW\n18 寸轮胎',
  'emas7-premium': '纯电 SUV · AEGIS 刀片电池 60.22 kWh\n续航 WLTP 410 km / NEDC 470 km\n160 kW · 320 Nm · 0-100km/h 7.1 秒 · 极速 175 km/h\n快充 DC 100 kW (30-80% 约 20 分钟) · AC 11 kW\n19 寸轮胎',
  'emas7-premiumplus': '纯电 SUV · 最高配（2026 年 6 月 KLIMS 推出）',
  'emas7phev-prime': 'PHEV 插电混动 · 1.5L 引擎 + 电动马达 (前驱 FWD)\n电池 18.4 kWh LFP · 纯电续航 105 km (NEDC)\n总续航 1,000 km · 油耗 4.3 L/100km (NEDC)\n综合 193 kW · 262 Nm · 0-100km/h 8.0 秒\n快充 DC 30 kW · AC 6.6 kW · 18 寸轮胎 · 油箱 51 L',
  'emas7phev-premium': 'PHEV 插电混动 · 1.5L 引擎 + 电动马达 (前驱 FWD)\n电池 29.8 kWh LFP · 纯电续航 170 km (NEDC)\n总续航 1,065 km · 油耗 4.4 L/100km (NEDC)\n综合 193 kW · 262 Nm · 0-100km/h 8.2 秒\n快充 DC 60 kW · AC 6.6 kW · 19 寸轮胎 · 油箱 51 L',
  'emas7phev-premiumplus': 'PHEV 插电混动 · 最高配\n电池 29.8 kWh LFP',
};

// Each preloaded model is added once only (so a model the user deleted stays deleted).
const V1_IDS = ['emas5-prime', 'emas5-premium', 'emas7-prime', 'emas7-premium', 'emas7phev-prime', 'emas7phev-premium', 'emas7phev-premiumplus'];
async function seedCars() {
  let done;
  try { done = JSON.parse(localStorage.getItem('seeded_ids') || '[]'); } catch (e) { done = []; }
  if (localStorage.getItem('seeded_emas_v1')) done = [...new Set([...done, ...V1_IDS])];
  for (const c of SEED_CARS) {
    if (done.includes(c.id)) continue;
    if (!await get('cars', c.id)) await put('cars', Object.assign({ year: '', promo: '', updatedAt: Date.now() }, c));
    done.push(c.id);
  }
  localStorage.setItem('seeded_ids', JSON.stringify(done));
  // cars first added by the online price update have no photo: give them the bundled one
  const seedPhoto = Object.fromEntries(SEED_CARS.map(x => [x.id, x.photo]));
  for (const c of await all('cars')) if (!c.photo && seedPhoto[c.id]) { c.photo = seedPhoto[c.id]; await put('cars', c); }
  // 2.13.2: bundled photos are now .webp (smaller APK); fix paths saved by older versions
  for (const c of await all('cars')) if (/^photos\/.+\.png$/.test(c.photo || '')) { c.photo = c.photo.replace(/\.png$/, '.webp'); await put('cars', c); }
  if (!localStorage.getItem('seed_update_v2')) { await updateSeededCarsV2(); localStorage.setItem('seed_update_v2', '1'); }
  if (!localStorage.getItem('seed_update_v3')) {
    // v3: recommended sum insured from the price lists (only where the user hasn't set one)
    const seedMap = Object.fromEntries(SEED_CARS.map(s => [s.id, s]));
    for (const c of await all('cars')) { const s = seedMap[c.id]; if (s && !num(c.insured)) { c.insured = s.insured; await put('cars', c); } }
    localStorage.setItem('seed_update_v3', '1');
  }
  if (!localStorage.getItem('seed_update_v4')) {
    // v4: yearly road tax from the price lists
    const seedMap = Object.fromEntries(SEED_CARS.map(s => [s.id, s]));
    for (const c of await all('cars')) { const s = seedMap[c.id]; if (s && !num(c.roadTax)) { c.roadTax = s.roadTax; await put('cars', c); } }
    localStorage.setItem('seed_update_v4', '1');
  }
}
// Update cars from older app versions: add prices, photos, price lists and the 2026 e.MAS 7 brochure,
// without overwriting anything the user typed in.
async function updateSeededCarsV2() {
  const seedMap = Object.fromEntries(SEED_CARS.map(s => [s.id, s]));
  for (const c of await all('cars')) {
    let changed = false;
    // the old 2024 e.MAS 7 brochure is no longer in the app
    if ((c.brochures || []).some(b => b.asset === 'brochures/emas7.pdf')) {
      c.brochures = c.brochures.map(b => b.asset === 'brochures/emas7.pdf' ? BR7 : b); changed = true;
    }
    const s = seedMap[c.id];
    if (s) {
      if (!num(c.price)) { Object.assign(c, { price: s.price, rebate: s.rebate || 0, loanRate: s.loanRate || 0, loanYears: s.loanYears || 0 }); changed = true; }
      if (!c.photo) { c.photo = s.photo; changed = true; }
      if (!c.promo) { c.promo = s.promo; changed = true; }
      const old = OLD_NOTE_START[c.id];
      if (!c.notes || (old && c.notes.startsWith(old))) { c.notes = s.notes; changed = true; }
      const own = (c.brochures || []).filter(b => !s.brochures.some(x => x.asset === b.asset));
      const merged = [...s.brochures, ...own];
      if (JSON.stringify(merged) !== JSON.stringify(c.brochures)) { c.brochures = merged; changed = true; }
    }
    if (changed) await put('cars', c);
  }
}

// ================= PC sync (same Wi-Fi) =================
// The PC server keeps one merged copy (CarSales-PC/data/sync.json); phone and PC each merge with it.
const IS_PC = !window.Android && !IS_WEB;
const httpCbs = {};
window._httpCb = (id, ok, t) => { const p = httpCbs[id]; delete httpCbs[id]; if (p) ok ? p[0](t) : p[1](new Error(t)); };
function syncReq(method, body = '') {
  if (IS_PC) return fetch('/sync', { method, body: method === 'GET' ? undefined : body }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
  const s = getSettings(), host = String(s.pcAddr || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!host) return Promise.reject(new Error('先填电脑地址'));
  if (!window.Android.http) return Promise.reject(new Error('请更新 APK'));
  const id = String(Math.random());
  return new Promise((ok, no) => { httpCbs[id] = [ok, no]; window.Android.http(id, method, `http://${host}${/:\d+$/.test(host) ? '' : ':8130'}/sync`, String(s.pcKey || '').trim(), body); });
}
const stamp = o => o.updatedAt || o.createdAt || 0;
// newest edit wins; a deletion wins over edits made before it
function mergeSync(a, b) {
  const deleted = { ...(a.deleted || {}) };
  for (const [id, t] of Object.entries(b.deleted || {})) deleted[id] = Math.max(deleted[id] || 0, t);
  const out = { deleted };
  for (const k of ['cars', 'customers']) {
    const m = {};
    for (const o of [...(a[k] || []), ...(b[k] || [])]) if (!m[o.id] || stamp(o) > stamp(m[o.id])) m[o.id] = o;
    out[k] = Object.values(m).filter(o => !(deleted[o.id] >= stamp(o)));
  }
  return out;
}
{ const r = mergeSync({ customers: [{ id: 'a', updatedAt: 2, n: 'phone' }, { id: 'x', updatedAt: 1 }] }, { customers: [{ id: 'a', updatedAt: 1 }, { id: 'b', updatedAt: 1 }], deleted: { x: 5 } });
  console.assert(r.customers.length === 2 && r.customers.find(o => o.id === 'a').n === 'phone' && !r.customers.some(o => o.id === 'x'), 'mergeSync'); }
let syncing = false;
async function syncNow(quiet) {
  if (syncing) return false; syncing = true;
  try {
    const remote = JSON.parse((await syncReq('GET')) || '{}');
    const local = { cars: await all('cars'), customers: await all('customers'), deleted: tomb() };
    const m = mergeSync(local, remote);
    for (const k of ['cars', 'customers']) {
      const keep = new Set(m[k].map(o => o.id));
      for (const o of m[k]) await put(k, o);
      for (const o of local[k]) if (!keep.has(o.id)) await rawDel(k, o.id);
    }
    localStorage.setItem('carsales_deleted', JSON.stringify(m.deleted));
    await syncReq('PUT', JSON.stringify(m));
    localStorage.setItem('carsales_lastSync', new Date().toLocaleString('en-GB'));
    localStorage.setItem('carsales_lastBackup', today()); // the PC now holds a full copy
    if (!quiet) toast(`同步好了：${m.customers.length} 个顾客`);
    return true;
  } catch (e) { if (!quiet) toast('同步失败: ' + e.message); return false; }
  finally { syncing = false; }
}
const autoSync = async () => { if ((IS_PC || getSettings().pcAddr) && await syncNow(true) && !stack.length) render(); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoSync(); });

// ================= boot =================
const VIEWS = { cars: viewCars, loan: viewLoan, customers: viewCustomers, settings: viewSettings };
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { closeModal(); goTab(b.dataset.tab); });
$('#backBtn').onclick = () => window.handleBack();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if (IS_WEB) {  // iPhone / browser version
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  // Safari tab (not the home-screen app): data may be wiped by iOS and the licence is tied to the home-screen app, so ask to install
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone && !sessionStorage.getItem('iosHintOff')) {
    const h = document.createElement('div'); h.id = 'iosHint';
    h.innerHTML = '📲 请先装到主屏幕：按 Safari 下面的 <b>分享 ⬆️</b> → <b>添加到主屏幕</b>，以后从主屏幕的 Car Sales 打开。<br><small>在主屏幕打开后才激活 license，资料才不会被 iPhone 清掉。</small><button aria-label="Close">×</button>';
    h.querySelector('button').onclick = () => { h.remove(); sessionStorage.setItem('iosHintOff', '1'); };
    document.body.appendChild(h);
  }
}
// ================= online price updates =================
// One public prices.json (official prices only, no personal data) is read on every start.
// Fields the user changed themselves are kept: we only overwrite a field still equal to the last official value.
const PRICE_URL = localStorage.getItem('price_url') || 'https://raw.githubusercontent.com/kennycheng1113-ship-it/carsales-prices/main/prices.json';
const PRICE_FIELDS = ['price', 'insured', 'roadTax', 'rebate', 'loanRate', 'loanYears', 'promo', 'reg', 'plate', 'insp', 'notes', 'brochures'];
const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
function applyOfficial(local, remote, seed) {
  const base = local.official || seed || {};  // last official values this car was given
  let changed = false;
  for (const k of PRICE_FIELDS) {
    if (!(k in remote) || same(local[k], remote[k])) continue;
    if (local[k] == null || local[k] === '' || same(local[k], base[k])) { local[k] = remote[k]; changed = true; }
  }
  local.official = Object.fromEntries(PRICE_FIELDS.filter(k => k in remote).map(k => [k, remote[k]]));
  return changed;
}
{ // self-check: user-edited price survives, untouched insured follows the new official value
  const l = { price: 100, insured: 90 }; applyOfficial(l, { price: 120, insured: 95 }, { price: 110, insured: 90 });
  console.assert(l.price === 100 && l.insured === 95, 'applyOfficial');
}
async function updatePricesOnline() {
  if (!PRICE_URL || !navigator.onLine) return;
  try {
    const data = await (await fetch(PRICE_URL + '?t=' + Date.now(), { cache: 'no-store' })).json();
    if (!data || !Array.isArray(data.cars) || data.version === localStorage.getItem('prices_version')) return;
    const seedMap = Object.fromEntries(SEED_CARS.map(s => [s.id, s]));
    let n = 0;
    for (const r of data.cars) {
      if (!r.id) continue;
      const c = await get('cars', r.id);
      if (!c) { const nc = Object.assign({ year: '', promo: '', updatedAt: Date.now(), photo: seedMap[r.id]?.photo || '' }, r); applyOfficial(nc, r); await put('cars', nc); n++; continue; }
      if (applyOfficial(c, r, seedMap[r.id])) { c.updatedAt = Date.now(); await put('cars', c); n++; }
      else await put('cars', c);  // keep the new official snapshot
    }
    localStorage.setItem('prices_version', data.version);
    if (n) { toast(`💰 价钱已更新（${data.version}）· ${n} 款`); render(); }
  } catch (e) { console.warn('price update', e); }  // offline / bad file: keep current prices
}

// ================= 同行 SA 名录 =================
// directory.json lists only SAs who agreed to join (added by the seller from the license tool).
const DIR_URL = PRICE_URL.replace(/prices\.json$/, 'directory.json');
let saQuery = '', saBrand = '';
async function viewSaDir() {
  header('同行 SA 名录', { back: true });
  if (!isLicensed()) { M().innerHTML = '<div class="card"><p class="muted">名录只给已激活的用户看。</p><button class="btn block primary" id="act">去激活</button></div>'; $('#act').onclick = () => push(viewActivate); return; }
  M().innerHTML = '<div class="card muted">读取中…</div>';
  let sa = [];
  try { const d = await (await fetch(DIR_URL + '?t=' + Date.now(), { cache: 'no-store' })).json(); sa = Array.isArray(d.sa) ? d.sa : []; localStorage.setItem('sa_dir', JSON.stringify(sa)); }
  catch (e) { try { sa = JSON.parse(localStorage.getItem('sa_dir') || '[]'); } catch (_) {} }  // offline: last copy
  const me = license(), my = getSettings();
  sa = sa.filter(x => x && x.p && waNumber(x.p) !== waNumber(me.p));
  const brands = [...new Set(sa.map(x => x.b).filter(Boolean))].sort();
  if (!brands.includes(saBrand)) saBrand = '';
  M().innerHTML = `<div class="search"><input id="q" type="search" placeholder="🔍 搜名字 / 地区 / 展销厅…" value="${esc(saQuery)}"></div>
    <div class="chips" id="brands"></div><div id="list"></div>
    <p class="hint">要加入或退出名录，请联络卖 app 给你的人。</p>`;
  const draw = () => {
    const q = saQuery.toLowerCase();
    $('#brands').innerHTML = [['', '全部'], ...brands.map(b => [b, b])].map(([k, l]) => `<button class="chip ${saBrand === k ? 'on' : ''}" data-b="${esc(k)}"><span>${esc(l)}</span> (${sa.filter(x => !k || x.b === k).length})</button>`).join('');
    const list = sa.filter(x => (!saBrand || x.b === saBrand) && [x.n, x.d, x.a].join(' ').toLowerCase().includes(q));
    $('#list').innerHTML = list.length ? list.map((x, i) => `<div class="card">
        <b>${esc(x.n)}</b> · ${esc(x.b || '')}<div class="muted">${esc([x.d, x.a].filter(Boolean).join(' · '))}</div>
        <div class="row"><button class="btn primary" data-wa="${i}">💬 WhatsApp</button><button class="btn" data-tel="${i}">📞 打电话</button></div></div>`).join('')
      : `<div class="card muted">${sa.length ? '找不到。' : '名录还是空的。'}</div>`;
    $('#brands').querySelectorAll('.chip').forEach(b => b.onclick = () => { saBrand = b.dataset.b; draw(); });
    $('#list').querySelectorAll('[data-wa]').forEach(b => b.onclick = () => { const x = list[b.dataset.wa];
      openUrl('https://wa.me/' + waNumber(x.p) + '?text=' + encodeURIComponent(`Hi ${x.n}，我是 ${me.n}${me.d || my.dealer ? `（${me.d || my.dealer}）` : ''}，从 Car Sales 名录看到你。我有顾客想问 ${x.b || ''} 的货和价钱：`)); });
    $('#list').querySelectorAll('[data-tel]').forEach(b => b.onclick = () => openUrl('tel:' + String(list[b.dataset.tel].p).replace(/[^\d+]/g, '')));
  };
  draw();
  $('#q').oninput = e => { saQuery = e.target.value; draw(); };
}

// v2.2.2: e.MAS split from Proton (real Proton models come later) — move old cars and the saved e.MAS dealer
async function migrateEmasBrand() {
  if (localStorage.getItem('emas_brand_done') === '2') return;
  for (const c of await all('cars')) if (/^emas/.test(c.id) && c.brand === 'Proton') { c.brand = 'e.MAS'; await put('cars', c); }
  for (const c of await all('cars')) if (/^photos\/toyota-.*\.jpg$/.test(c.photo || '')) { c.photo = c.photo.replace(/\.jpg$/, '.png'); await put('cars', c); }
  const d = getDealers(); if (d.proton && !d['e.mas']) { d['e.mas'] = d.proton; delete d.proton; localStorage.setItem(DEALER_KEY, JSON.stringify(d)); }
  localStorage.setItem('emas_brand_done', '2');
}
migrateEmasBrand().then(seedCars).catch(e => console.error(e)).finally(async () => {
  render();
  await updatePricesOnline();
  await autoSync();
  const last = localStorage.getItem('carsales_lastBackup') || '', days = last ? (Date.parse(today()) - Date.parse(last)) / 864e5 : 99;
  if (days >= 7 && (await all('customers')).length && await ask(last ? `已经 ${days} 天没备份了。手机坏了/丢了资料会全部不见，现在备份？` : '还没备份过资料。手机坏了/丢了资料会全部不见，现在备份？', '去备份', false)) goTab('settings');
});
console.assert(carName({brand:'e.MAS',model:'e.MAS 5',variant:'Prime'})==='e.MAS 5 Prime' && carName({brand:'Toyota',model:'Vios'})==='Toyota Vios','carName');
