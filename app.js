/* ABD Analiz Merkezi — PWA (GitHub Pages + Telegram Mini App) · Faz 4
 * Veri yalnız Apps Script API'sinden gelir (Faz 3); hiçbir hesap burada yeniden yapılmaz → Sheets ile aynı rakam.
 * Depolama: API adresi + cihaz anahtarı + oturum (localStorage, 6 saat), son görülen veriler (çevrimdışı görünüm). */
'use strict';
const APPV = '18.3.0';
const $ = (s, r) => (r || document).querySelector(s);
const esc = x => String(x === null || x === undefined ? '' : x).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const isN = x => typeof x === 'number' && isFinite(x);
const fg = (x, d = 0) => { if (!isN(x)) return '–'; const p = Math.abs(x).toFixed(d).split('.'); return (x < 0 && +p.join('.') !== 0 ? '-' : '') + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (p[1] ? ',' + p[1] : ''); };
const usd = (x, d = 0) => isN(x) ? (x < 0 ? '-' : '') + '$' + fg(Math.abs(x), d) : '–';
const usdS = (x, d = 0) => isN(x) ? (x >= 0 ? '+' : '-') + '$' + fg(Math.abs(x), d) : '–';
const tl = (x, d = 0) => isN(x) ? fg(x, d) + ' TL' : '–';
const tlS = (x) => isN(x) ? (x >= 0 ? '+' : '-') + fg(Math.abs(x), 0) + ' TL' : '–';
const pct = (x, d = 1) => isN(x) ? (x > 0 ? '+' : '') + fg(x, d) + '%' : '–';
const cls = x => isN(x) ? (x > 0 ? 'pos' : x < 0 ? 'neg' : '') : '';
const dmy = s => /^\d{4}-\d{2}-\d{2}/.test(String(s)) ? String(s).slice(8, 10) + '.' + String(s).slice(5, 7) + '.' + String(s).slice(0, 4) : String(s || '');
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
/* V16.5: iPhone yerel tarihi — toISOString() UTC verdiği için gece yarısı civarı bir gün kayardı. */
const today10 = (d) => { d = d || new Date(); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
const ago = ms => { if (!isN(ms)) return ''; const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 90 ? s + ' sn önce' : s < 5400 ? Math.round(s / 60) + ' dk önce' : s < 172800 ? Math.round(s / 3600) + ' sa önce' : Math.round(s / 86400) + ' gün önce'; };
/* V16.5: Telegram betiği yalnız Telegram içinde yüklenir (her açılışta harici istek yapılmaz). */
let TG = null;
const inTG = () => /tgWebApp/.test(location.search + location.hash) || !!window.TelegramWebviewProxy || /Telegram/i.test(navigator.userAgent);
function loadTG() {
  if (!inTG()) return Promise.resolve(null);
  return new Promise(res => { const s = document.createElement('script'); s.src = 'https://telegram.org/js/telegram-web-app.js';
    s.onload = () => res(window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData ? window.Telegram.WebApp : null); s.onerror = () => res(null);
    document.head.appendChild(s); setTimeout(() => res(window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData ? window.Telegram.WebApp : null), 6000); });
}
/* V16.5: oturum belirteci localStorage'da — iPhone'da ana ekran uygulaması kapanınca sessionStorage siliniyor,
   her açılışta PIN isteniyordu. Süre sunucudaki ile aynı (6 saat) ve dolunca burada da silinir. */
const LS = { get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} } };
const ST = {
  get api() { return LS.get('api'); }, set api(v) { LS.set('api', v); },
  get cf() { return LS.get('cf') || ''; }, set cf(v) { LS.set('cf', v || null); },   /* V18: Cloudflare okuma adresi (Adım 4) */
  get dk() { return LS.get('dk'); }, set dk(v) { LS.set('dk', v || null); },
  get tok() { const u = +LS.get('until') || 0; if (u <= Date.now()) { if (u) ST.clearTok(); return ''; } return LS.get('tok'); },
  get until() { return +LS.get('until') || 0; },
  setTok(t, u) { LS.set('tok', t); LS.set('until', String(u)); },
  clearTok() { LS.set('tok', null); LS.set('until', null); try { sessionStorage.removeItem('tok'); sessionStorage.removeItem('until'); } catch (e) {} },
  get lastOk() { return +LS.get('lastOk') || 0; }, set lastOk(v) { LS.set('lastOk', String(v)); },
  reset() { ['api', 'cf', 'dk', 'tok', 'until', 'lastOk'].forEach(k => LS.set(k, null)); try { Object.keys(localStorage).filter(k => k.indexOf('c_') === 0).forEach(k => localStorage.removeItem(k)); } catch (e) {} }
};
const theme = t => { document.documentElement.dataset.theme = t; LS.set('theme', t); const m = $('meta[name=theme-color]'); if (m) m.content = t === 'light' ? '#F2F3F7' : '#0F1218'; };
function toast(m, ms) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms || 3200); }
/* ---------- API ----------
 * V16.5: her hata ayrı bir kod taşır (teşhis ekranı bu kodu açıklar); 20 sn zaman aşımı; okumalarda tek yeniden deneme. */
const API_TMO = 20000;
const FIX = {
  'AG-1': 'Telefonun internet bağlantısı kapalı görünüyor. Wi-Fi veya mobil veriyi açıp tekrar deneyin.',
  'AG-2': 'Uygulama dosyalarına ulaşılamadı. Ağ bağlantınızı kontrol edin.',
  'AG-3': 'Sunucu 20 saniyede yanıt vermedi. Apps Script uyanırken ilk istek yavaş olabilir; tekrar deneyin.',
  'AD-1': 'Uygulama adresi kayıtlı değil. Sheets menüsünden 📱 Uygulama eşle ile yeni bağlantı alın.',
  'AD-2': 'Kayıtlı adres bir Apps Script dağıtım adresi değil. Yeniden eşleyin.',
  'ER-1': 'Bu adresteki dağıtım yanıt vermiyor; bağlantı eski (arşivlenmiş) bir dağıtıma ait olabilir. Sheets menüsünden 📱 Uygulama eşle ile yeni bağlantı alın. Dağıtımda "Erişimi olan" Herkes olmalı.',
  'ER-2': 'Adres bulunamadı (404). Yeni bir dağıtım oluşturulmuş olabilir; Sheets menüsünden yeniden eşleyin.',
  'ER-3': 'Erişim reddedildi. Dağıtımda "Erişimi olan: Herkes" ve "Yürüten: Ben" seçili olmalı.',
  'ER-4': 'Sunucu Google giriş sayfası döndürdü. Dağıtımda "Erişimi olan" ayarı Herkes değil.',
  'YN-1': 'Sunucu yanıtı tanınmadı. Dağıt › Dağıtımları yönet › kalem simgesi › Sürüm: Yeni sürüm yapıp kaydedin.',
  'CH-1': 'Bu cihaz eşli değil. Sheets menüsünden 📱 Uygulama eşle ile yeni bağlantı alın.',
  'OT-1': 'Oturum süresi dolmuş. PIN girerek yeniden açın.'
};
function apiErr(code, msg) { const e = new Error(msg); e.code = code; return e; }
async function tfetch(url, opt, tmo) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), tmo || API_TMO);
  try { return await fetch(url, Object.assign({signal: c.signal, redirect: 'follow'}, opt || {})); } finally { clearTimeout(t); }
}
async function callOnce(payload, url, tmo) {
  let r;
  try { r = await tfetch(url || ST.api, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify(payload)}, tmo); }
  catch (e) {
    if (e.name === 'AbortError') throw apiErr('AG-3', 'Sunucu yanıt vermedi (20 sn)');
    if (navigator.onLine === false) throw apiErr('AG-1', 'İnternet bağlantısı yok');
    throw apiErr('ER-1', 'Apps Script\'e ulaşılamadı');
  }
  if (r.status === 404) throw apiErr('ER-2', 'Adres bulunamadı (404)');
  if (r.status === 401 || r.status === 403) throw apiErr('ER-3', 'Erişim reddedildi (' + r.status + ')');
  if (!r.ok) throw apiErr('ER-' + r.status, 'Sunucu hatası (HTTP ' + r.status + ')');
  const txt = await r.text();
  try { return JSON.parse(txt); }
  catch (e) {
    if (/accounts\.google|<html|<!doctype/i.test(txt)) throw apiErr('ER-4', 'Google giriş sayfası döndü');
    throw apiErr('YN-1', 'Yanıt JSON değil');
  }
}
async function call(op, body, opt) {
  opt = opt || {};
  if (!ST.api) throw apiErr('AD-1', 'Uygulama adresi kayıtlı değil');
  const payload = Object.assign({app: 'ABD', op, tok: ST.tok}, body || {});
  let j;
  /* V18 (Adım 4): okumalar önce Cloudflare'den (milisaniyeler); ulaşılamazsa veya Sheets'e erişemezse doğrudan Apps Script */
  if (ST.cf && CF_READ[op] && !opt.noCf && Date.now() > (+LS.get('cfHold') || 0)) {
    try { const c = await callOnce(payload, String(ST.cf).replace(/\/+$/, '') + '/api', 9000); if (c && (c.ok || (c.code && c.code !== 'AG'))) { ST.lastOk = Date.now(); if (!c.ok && c.code === 'OTURUM' && !opt.noLock) { ST.clearTok(); showPin(); } return c; } }
    catch (e) { if (e.code === 'ER-3' || e.code === 'ER-2') ST.cf = ''; }
  }
  try { j = await callOnce(payload); }
  catch (e) {
    /* Yeniden deneme yalnız okumalarda: yazma isteği iki kez gitmesin. */
    if (!opt.retry || /^(AD-1|ER-2|ER-3|ER-4)$/.test(e.code || '')) throw e;
    await new Promise(s => setTimeout(s, 900));
    j = await callOnce(payload);
  }
  ST.lastOk = Date.now();
  if (j.ok && !CF_READ[op] && !NO_HOLD[op]) LS.set('cfHold', String(Date.now() + 10 * 60000));   /* V18.1: değişiklikten sonra 10 dk okumalar doğrudan Sheets'ten (Cloudflare kopyası henüz eski) */
  if (!j.ok && j.code === 'OTURUM' && !opt.noLock) { ST.clearTok(); showPin(); }
  return j;
}
const CF_READ = {dash: 1, port: 1, opps: 1, intel: 1, fin: 1, kur: 1, all: 1};   /* V18.1: Hisse Detay her zaman Sheets'ten (AI yorumu anında görünsün) */
const NO_HOLD = {me: 1, pair: 1, login: 1, logout: 1, gate: 1, ext: 1, sys: 1, stock: 1, tvday: 1, tvgroups: 1};
function cfLearn() { if (ST.cf && Date.now() - (+LS.get('cfChk') || 0) < 6 * 3600000) return; call('me', null, {noCf: true}).then(j => { if (j && j.ok && j.data) { ST.cf = j.data.cf || ''; LS.set('cfChk', String(Date.now())); } }).catch(() => {}); }
async function read(op, body) {
  const key = 'c_' + op + (body && body.t ? '_' + body.t : '');
  try {
    const j = await call(op, body, {retry: true});
    if (j.ok) { j._at = Date.now(); try { localStorage.setItem(key, JSON.stringify(j)); } catch (e) {} }
    return j;
  } catch (e) {
    const c = cachedKey(key);
    if (c) { c._offline = true; c._err = e.code || ''; return c; }
    throw e;
  }
}
/* V18.2: kapanan işlem karnesi — elde tutma süresi ve strateji (süzgece uyar) */
function karneStats(L) { const w = L.filter(c => c.pl > 0), sw = w.reduce((a, c) => a + c.pl, 0), sl = L.filter(c => !(c.pl > 0)).reduce((a, c) => a + (isN(c.pl) ? c.pl : 0), 0);
  return {n: L.length, win: L.length ? w.length / L.length * 100 : null, net: sw + sl, pf: sl < 0 ? sw / -sl : null}; }
const HOLD_B = [['5 gün ve altı', c => c.hold <= 5], ['6–30 gün', c => c.hold > 5 && c.hold <= 30], ['31–90 gün', c => c.hold > 30 && c.hold <= 90], ['90 gün üstü', c => c.hold > 90]];
function karneHtml(C) {
  const line = (lbl, L) => { if (!L.length) return ''; const k = karneStats(L);
    return `<div class="kv mini"><span>${esc(lbl)} · ${k.n} işlem · %${fg(k.win, 0)} kârlı</span><span class="num ${cls(k.net)}">${usdS(k.net)}${isN(k.pf) ? ' · KF ' + fg(k.pf, 2) : ''}</span></div>`; };
  const H = C.filter(c => isN(c.hold)); if (!H.length) return '';
  return `<div class="card"><h2>Karne · elde tutma süresi</h2>${HOLD_B.map(([l, f]) => line(l, H.filter(f))).join('')}
    <h2 style="margin-top:12px">Karne · strateji</h2>${['SWING', 'UZUN VADE'].map(st => line(st === 'SWING' ? 'Swing' : 'Uzun vade', C.filter(c => (c.strat || 'UZUN VADE') === st))).join('')}
    <div class="hint">KF: kâr faktörü (kazançlar toplamı ÷ kayıplar toplamı; 1'in altı kaybettiriyor). Strateji seçimi 18.2 sürümüyle zorunlu oldu; önceki işlemler "Uzun vade" kayıtlı.</div></div>`;
}
/* V18.2: performans kartı — riske göre getiri ve aylık tablo (Pano verisinden) */
const AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
function perfHtml() {
  const P = ((cached('dash') || {}).data || {}).perf; if (!P || !isN(P.twr)) return '';
  const fee = {}; (P.mfee || []).forEach(r => fee[r[0]] = r);
  const rows = (P.monthly || []).slice(-12).reverse().map(r => { const f = fee[r[0]] || [], df = isN(r[1]) && isN(r[2]) ? r[1] - r[2] : null;
    return `<div class="kv mini"><span>${AY[+r[0].slice(5) - 1]} ${r[0].slice(0, 4)} · SPY ${pct(r[2], 1)}${isN(f[1]) && f[1] > 0 ? ' · kom. ' + usd(f[1], 0) : ''}</span><span class="num"><b class="${cls(r[1])}">${pct(r[1], 1)}</b>${isN(df) ? ` <span class="${cls(df)}">(${df >= 0 ? '+' : ''}${fg(df, 1)})</span>` : ''}</span></div>`; }).join('');
  return `<div class="card"><h2>Performans</h2><div class="grid3 mini num"><div><span class="mut">Başlangıçtan</span><br><b class="${cls(P.twr)}">${pct(P.twr, 1)}</b></div><div><span class="mut">Bu yıl</span><br><b class="${cls(P.ytd)}">${pct(P.ytd, 1)}</b></div><div><span class="mut">SPY (aynı dönem)</span><br><b class="${cls(P.spy)}">${pct(P.spy, 1)}</b></div></div>
    <div class="kv mini"><span>Sharpe · Sortino</span><span class="num">${isN(P.sharpe) ? fg(P.sharpe, 2) : '–'} · ${isN(P.sortino) ? fg(P.sortino, 2) : '–'}</span></div><div class="kv mini"><span>Yıllık oynaklık · en büyük düşüş</span><span class="num">%${fg(P.vol, 1)} · ${pct(P.dd, 1)}</span></div>
    ${rows ? `<h2 style="margin-top:12px">Aylık getiri</h2>${rows}` : ''}<div class="hint">Zaman ağırlıklı getiri (TWR, para giriş-çıkışından bağımsız). Parantezde SPY'ye göre fark (puan). Sharpe/Sortino: Fed fon faizi risksiz getiri kabul edilerek.</div></div>`;
}
function cachedKey(key) { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : null; } catch (e) { try { localStorage.removeItem(key); } catch (x) {} return null; } }
function cached(op, t) { return cachedKey('c_' + op + (t ? '_' + t : '')); }
/* ---------- Kimlik ---------- */
function parseLink(s) {
  try { const u = new URL(String(s).trim()); const api = u.searchParams.get('api') || ''; const m = /pair=([A-Za-z0-9]+)/.exec(u.hash || ''); return {api, code: m ? m[1].toUpperCase() : ''}; } catch (e) { return {}; }
}
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const devName = () => /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : TG ? 'Telegram' : 'Bilgisayar';
function boot() {
  const q = new URL(location.href); const qa = q.searchParams.get('api'); if (qa) ST.api = qa;
  const L = parseLink(location.href);
  if (TG) { try { TG.ready(); TG.expand(); } catch (e) {} }
  if (/^#\/tani/.test(location.hash)) return showDiag();
  if (!ST.api) return showSetup();
  if (L.code && !ST.dk && !TG) {
    if (isIOS() && !standalone()) return showIosInstall(location.href, L.code);
    return showPin({mode: 'pair', code: L.code});
  }
  if (L.code && ST.dk && !TG) return showPin({mode: 'pair', code: L.code, again: true});   /* V16.5: eski cihaz anahtarı yeni eşlemeyi engellemesin */
  if (!ST.dk && !TG) return showSetup();
  if (!ST.tok) return showPin({mode: 'login'});
  start();
}
/* ---------- Bağlantı teşhisi (V16.5) ---------- */
function diagRow(k, st, msg) { return {k, st, msg}; }
async function runDiag() {
  const out = [];
  /* 1 — internet */
  let net = navigator.onLine !== false;
  if (net) { try { await tfetch('manifest.webmanifest?cb=' + Date.now(), {cache: 'no-store'}, 8000); } catch (e) { net = false; } }
  out.push(diagRow('İnternet bağlantısı', net ? 'ok' : 'err', net ? 'Bağlı' : 'AG-1'));
  /* 2 — adres */
  const api = ST.api;
  const okFmt = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/.test(api);
  out.push(diagRow('Uygulama adresi', api ? (okFmt ? 'ok' : 'warn') : 'err', !api ? 'AD-1' : okFmt ? '…' + api.slice(-14) : 'AD-2'));
  if (!api || !net) { out.push(diagRow('Apps Script erişimi', 'skip', 'Önceki adım çözülmeli')); return out; }
  /* 3 — Apps Script erişimi (doGet "OK" döndürür; giriş duvarı burada yakalanır) */
  let acc = 'err', accMsg = 'ER-1';
  try {
    const r = await tfetch(api, {method: 'GET'}, 15000);
    const t = (await r.text()).trim();
    if (!r.ok) { accMsg = r.status === 404 ? 'ER-2' : 'ER-' + r.status; }
    else if (/^OK/i.test(t)) { acc = 'ok'; accMsg = 'Dağıtım yanıt veriyor'; }
    else if (/accounts\.google|<html|<!doctype/i.test(t)) { accMsg = 'ER-4'; }
    else { acc = 'warn'; accMsg = 'Beklenmeyen yanıt: ' + t.slice(0, 40); }
  } catch (e) { accMsg = e.name === 'AbortError' ? 'AG-3' : 'ER-1'; }
  out.push(diagRow('Apps Script erişimi', acc, accMsg));
  /* 4 — API yanıtı */
  try {
    const t0 = Date.now(); const j = await callOnce({app: 'ABD', op: 'ping'}); const ms = Date.now() - t0;
    if (j && j.ok) out.push(diagRow('API yanıtı', ms > 6000 ? 'warn' : 'ok', 'Çalışıyor · ' + (ms / 1000).toFixed(1) + ' sn' + (j.ver ? ' · ' + j.ver : '') + ((j.data && j.data.pinSet) ? ' · PIN tanımlı' : ' · PIN henüz belirlenmedi')));
    else out.push(diagRow('API yanıtı', 'err', (j && (j.code || j.err)) || 'Bilinmeyen'));
  } catch (e) { out.push(diagRow('API yanıtı', 'err', e.code || e.message)); }
  /* 5–7 — cihaz, oturum, veri */
  out.push(diagRow('Cihaz eşlemesi', TG ? 'ok' : ST.dk ? 'ok' : 'err', TG ? 'Telegram kimliği' : ST.dk ? 'Eşli (' + devName() + ')' : 'CH-1'));
  out.push(diagRow('Oturum', ST.tok ? 'ok' : 'warn', ST.tok ? 'Geçerli · ' + new Date(ST.until).toLocaleTimeString('tr-TR').slice(0, 5) + '\'e kadar' : 'OT-1'));
  const c = cached('pano');
  out.push(diagRow('Veri güncelliği', c && c._at ? 'ok' : 'warn', c && c._at ? 'Son veri ' + ago(c._at) : 'Henüz veri alınmadı'));
  out.push(diagRow('Son başarılı bağlantı', ST.lastOk ? 'ok' : 'warn', ST.lastOk ? ago(ST.lastOk) : 'Hiç'));
  out.push(diagRow('Cloudflare okuma', ST.cf ? 'ok' : 'warn', ST.cf ? '…' + ST.cf.slice(-20) : 'Henüz öğrenilmedi (Apps Script üzerinden okunuyor)'));
  return out;
}
function showDiag(back) {
  shell(`<div class="pin" style="justify-content:flex-start;padding-top:28px"><h1>Bağlantı teşhisi</h1>
    <div class="card" style="width:100%;max-width:420px;text-align:left" id="dg"><span class="spin"></span></div>
    <div class="btns" style="width:100%;max-width:420px"><button class="btn sec" id="again">Yeniden tara</button><button class="btn" id="back" style="flex:1">Geri</button></div>
    <div class="btns" style="width:100%;max-width:420px"><button class="btn red full" id="rst">Uygulamayı sıfırla ve yeniden eşle</button></div>
    <p class="hint">Sıfırlama yalnız bu telefondaki kaydı siler; Sheets'teki verilere dokunmaz.</p></div>`);
  const paint = rows => { $('#dg').innerHTML = rows.map(r => {
      const code = /^[A-Z]{2}-\d/.test(r.msg) ? r.msg : '';
      const dot = r.st === 'ok' ? '<span class="badge b-ok">✓</span>' : r.st === 'warn' ? '<span class="badge b-old">!</span>' : r.st === 'skip' ? '<span class="badge b-mut">–</span>' : '<span class="badge b-err">✕</span>';
      return `<div class="kv"><span>${esc(r.k)}</span><span>${dot}</span></div><div class="sub" style="margin:-4px 0 8px">${esc(code ? code + ' — ' + (FIX[code] || '') : r.msg)}</div>`;
    }).join(''); };
  const run = async () => { $('#dg').innerHTML = '<span class="spin"></span>'; paint(await runDiag()); };
  $('#again').onclick = run;
  $('#back').onclick = () => { if (/^#\/tani/.test(location.hash)) location.hash = ''; (back || boot)(); };
  $('#rst').onclick = () => { if (!confirm('Bu telefondaki eşleme ve önbellek silinsin mi? Sheets verisi etkilenmez.')) return; ST.reset(); location.hash = ''; showSetup(); };
  run();
}
function shell(html) { $('#app').innerHTML = html; $('#tabs').style.display = 'none'; }
function showSetup() {
  shell(`<div class="pin"><h1>ABD Analiz Merkezi</h1><p>Eşleme gerekli. Sheets'te <b>menü › 📱 Uygulama eşle</b> ile aldığınız bağlantıyı aşağıya yapıştırın.</p>
  <textarea id="lnk" rows="4" placeholder="https://…?api=…#pair=…"></textarea><div class="btns" style="width:100%"><button class="btn sec" id="paste">Panodan yapıştır</button><button class="btn" id="go" style="flex:1">Devam</button></div>
  <p class="hint">Telegram'dan açıyorsanız sohbetteki "📱 Uygulama" düğmesini kullanın.</p>
  <button class="btn sec" id="dg2" style="margin-top:6px">Bağlantı teşhisi</button></div>`);
  $('#dg2').onclick = () => showDiag(showSetup);
  $('#paste').onclick = async () => { try { $('#lnk').value = await navigator.clipboard.readText(); } catch (e) { toast('Pano okunamadı — uzun basıp yapıştırın'); } };
  $('#go').onclick = () => { const L = parseLink($('#lnk').value); if (!L.api || !L.code) return toast('Bağlantı tanınmadı'); ST.api = L.api; showPin({mode: 'pair', code: L.code}); };
}
function showIosInstall(link, code) {
  shell(`<div class="pin"><h1>Önce ana ekrana ekleyin</h1><p>iPhone'da ana ekran uygulaması Safari'den ayrı bir depolama kullanır. Eşlemeyi uygulamanın içinde yapın:</p>
  <div class="card" style="text-align:left;width:100%;max-width:360px"><div class="kv"><span>1</span><span>Aşağıdaki düğmeyle bağlantıyı kopyalayın</span></div><div class="kv"><span>2</span><span>Paylaş › <b>Ana Ekrana Ekle</b></span></div>
  <div class="kv"><span>3</span><span>Ana ekrandaki simgeden açıp <b>Panodan yapıştır</b></span></div></div>
  <div class="btns" style="width:100%;max-width:360px"><button class="btn full" id="cp">Bağlantıyı kopyala</button><button class="btn sec full" id="here">Safari'de devam et</button></div></div>`);
  $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Kopyalandı (kod ' + code + ', 15 dk geçerli)'); } catch (e) { toast('Kopyalanamadı'); } };
  $('#here').onclick = () => showPin({mode: 'pair', code});
}
function showPin(o) {
  o = o || {mode: 'login'};
  const pair = o.mode === 'pair';
  shell(`<div class="pin"><h1>${pair ? (o.again ? 'Yeniden eşle' : 'Cihazı eşle') : 'PIN'}</h1><p>${pair ? (o.again ? 'Bu telefon zaten eşliydi; yeni bağlantıyla yeniden eşleniyor. Mevcut PIN\'inizi girin.' : 'İlk eşlemede 6 haneli bir PIN belirleyin; önceden belirlediyseniz aynı PIN\'i girin.') : TG ? 'Telegram kimliğiniz doğrulandı. PIN\'inizi girin (ilk kez ise yeni PIN belirleyin).' : 'Oturum için 6 haneli PIN\'inizi girin.'}</p>
  <div class="dots">${'<i></i>'.repeat(6)}</div><div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-n="${n}">${n}</button>`).join('')}<button class="x" data-n="c">Temizle</button><button data-n="0">0</button><button class="x" data-n="b">⌫</button></div>
  <p class="hint" id="msg"></p><button class="btn sec" id="dg3" style="margin-top:4px">Bağlantı teşhisi</button></div>`);
  $('#dg3').onclick = () => showDiag(() => showPin(o));
  let pin = '';
  const dots = () => document.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('f', i < pin.length));
  document.querySelectorAll('.pad button').forEach(b => b.onclick = async () => {
    const n = b.dataset.n; if (n === 'c') pin = ''; else if (n === 'b') pin = pin.slice(0, -1); else if (pin.length < 6) pin += n; dots();
    if (pin.length !== 6) return;
    $('#msg').innerHTML = '<span class="spin"></span>';
    try {
      let j;
      if (pair) { j = await call('pair', {code: o.code, pin, name: devName()}, {noLock: true}); if (j.ok) { ST.dk = j.data.dk; history.replaceState(null, '', location.pathname + '?api=' + encodeURIComponent(ST.api)); } }
      if (!pair || (j && j.ok)) j = await call('login', TG ? {tg: TG.initData, pin} : {dk: ST.dk, pin}, {noLock: true});
      if (!j.ok) { pin = ''; dots(); $('#msg').textContent = j.err || 'Hata'; if (j.code === 'CIHAZ') { ST.dk = ''; setTimeout(showSetup, 1500); } return; }
      ST.setTok(j.data.tok, j.data.until); start();
    } catch (e) { pin = ''; dots(); $('#msg').textContent = e.message; }
  });
}
/* ---------- Gezinme (K10: 5 alt sekme) ---------- */
const ICON = {
  pano: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  port: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-9-9v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/></svg>',
  firsat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/></svg>',
  hisse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>'
};
const TABS = [['pano', 'Pano'], ['port', 'Portföy'], ['firsat', 'Fırsatlar'], ['hisse', 'Hisse'], ['more', 'Daha Fazla']];
function start() {
  $('#tabs').innerHTML = TABS.map(t => `<a href="#/${t[0]}" data-t="${t[0]}">${ICON[t[0]]}${t[1]}</a>`).join(''); $('#tabs').style.display = 'flex';
  if (TG) { try { TG.BackButton.onClick(() => history.back()); } catch (e) {} }
  window.onhashchange = route; route();
  setTimeout(() => read('sys').catch(() => {}), 2500);   /* kurum listesi ve ayarlar önceden gelsin (işlem formu için) */
  cfLearn();
  /* V16.6: geri dönüldüğünde veri 1 dk'dan eskiyse tüm sekmeler tek istekte tazelenir */
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - ST.lastOk > FRESH_MS && ST.tok) { load.force = true; route(); } });
  window.addEventListener('online', () => { if (ST.tok) { load.force = true; route(); } });
}
function route() {
  const h = (location.hash || '#/pano').slice(2).split('/'), tab = h[0] || 'pano';
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.t === tab));
  if (TG) { try { h.length > 1 ? TG.BackButton.show() : TG.BackButton.hide(); } catch (e) {} }
  window.scrollTo(0, 0);
  const F = {pano: vPano, port: vPort, firsat: vFirsat, hisse: vHisse, more: vMore}[tab] || vPano;
  F(h.slice(1));
}
function page(title, meta, body) { $('#app').innerHTML = `<header class="top"><h1>${esc(title)}</h1><div class="meta">${meta || ''}</div></header><main>${body}</main>`; }
const hm = ms => { const x = new Date(ms); return String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0'); };
const SES_TXT = {'AÇIK': '🟢 ABD piyasası açık', 'ÖNCESİ': '🟡 Seans öncesi', 'SONRASI': '🟡 Seans sonrası', 'KAPALI': '⚪ Piyasa kapalı'};
const fvUrl = t => /^[A-Z][A-Z0-9.\-]{0,9}$/.test(String(t || '')) ? 'https://elite.finviz.com/quote.ashx?t=' + encodeURIComponent(t) + '&p=d' : '';
const fvA = (t, cl) => { const u = fvUrl(t); return u ? `<a class="${cl || 'btn sec'}" href="${u}" target="_blank" rel="noopener noreferrer">📊 Finviz</a>` : ''; };
const recTxt = r => !isN(r) ? '' : (r <= 1.5 ? 'Güçlü Al' : r <= 2.5 ? 'Al' : r <= 3.5 ? 'Tut' : r <= 4.5 ? 'Sat' : 'Güçlü Sat');
const recTag = (r, up) => isN(r) ? `<span class="tag ${r <= 2.5 ? 't-add' : r <= 3.5 ? 't-hold' : 't-sell'}" title="Finviz analist ortalaması (1 güçlü al … 5 sat)">👥 ${fg(r, 1)} ${recTxt(r)}${isN(up) ? ' · hedef ' + pct(up, 0) : ''}</span>` : '';
function stBadge(j) {
  if (!j) return '';
  if (j._offline) return `<span class="badge b-err" data-act="diag">ÇEVRİMDIŞI${j._at ? ' · ' + ago(j._at) : ''}</span>`;
  const d = j.data || {};
  const age = j._at ? ' <span class="mut mini">' + ago(j._at) + '</span>' : '';
  const L = d.live; if (L && L.used && L.at) return '<span class="badge ' + (L.ses === 'AÇIK' ? 'b-ok' : 'b-mut') + '" data-act="refresh">' + (L.ses === 'AÇIK' ? 'CANLI' : 'SON') + ' · ' + hm(L.at) + '</span>' + age;
  if (d.liveAt) return '<span class="badge b-mut" data-act="refresh" title="Sheets\'teki son fiyat saati">FİYAT · ' + esc(String(d.liveAt).slice(11, 16)) + '</span>' + age;   /* V18.1.1: Sheets fiyatı "CANLI" diye gösterilmez */
  return (d.fresh === false ? '<span class="badge b-old">ESKİ VERİ</span>' : '<span class="badge b-ok" data-act="refresh">GÜNCEL</span>') + age;
}
/* V16.6: tüm özetler tek istekte (sunucu V16.5+). Eski sunucuda 'all' yoksa her sekme kendi isteğine döner. */
const ALL_OPS = ['dash', 'port', 'opps', 'intel', 'fin', 'kur'], FRESH_MS = 60000;
let ALLP = null, ALL_OK = true;
function prefetchAll() {
  if (!ALL_OK) return Promise.resolve(null);
  if (ALLP) return ALLP;
  ALLP = call('all', null, {retry: true}).then(j => {
    if (!j || !j.ok || !j.data) { if (j && /Bilinmeyen/.test(j.err || '')) ALL_OK = false; return null; }
    const at = Date.now();
    ALL_OPS.forEach(k => { const x = j.data[k]; if (!x || x.data === undefined) return;
      try { localStorage.setItem('c_' + k, JSON.stringify({ok: true, data: x.data, status: x.status || {}, ver: j.ver, asOf: j.asOf, _at: at})); } catch (e) {} });
    return j;
  }).finally(() => { ALLP = null; });
  return ALLP;
}
async function load(op, body, render) {
  const here = location.hash;
  const c = cached(op, body && body.t); if (c && c.ok) render(c, true);
  /* V16.6: 1 dakikadan yeni veri yeniden istenmez — sekme geçişi anında */
  if (c && c.ok && c._at && Date.now() - c._at < FRESH_MS && !load.force) return;
  load.force = false;
  try {
    let j = null;
    if (!body && ALL_OPS.indexOf(op) >= 0) { try { if (await prefetchAll()) j = cached(op); } catch (e) { if (c) return; } }
    if (!j) j = await read(op, body);
    if (location.hash !== here) return;          /* kullanıcı başka sekmeye geçtiyse eski sayfayı çizme */
    if (!j.ok) { if (!c) page('Hata', '', `<div class="card">${esc(j.err || 'Hata')}<div class="btns"><button class="btn sec" data-act="diag">Bağlantı teşhisi</button><button class="btn" data-act="retry">Tekrar dene</button></div></div>`); return; } render(j, false); }
  catch (e) {
    if (c || location.hash !== here) return;
    const code = e.code || '';
    page('Bağlantı kurulamadı', '', `<div class="card"><b>${esc(code || 'Hata')}</b><div class="sub" style="margin:6px 0 10px">${esc(FIX[code] || e.message)}</div>
      <div class="btns"><button class="btn sec" data-act="diag">Bağlantı teşhisi</button><button class="btn" data-act="retry">Tekrar dene</button></div></div>`);
  }
}
/* ---------- Grafik bileşenleri ---------- */
function tmColor(v, scale) { if (!isN(v)) return '#414554'; const x = v / (scale || 1); return x < -2.5 ? '#F63538' : x < -1.5 ? '#BF4045' : x < -0.25 ? '#8B444E' : x <= 0.25 ? '#414554' : x <= 1.5 ? '#35764E' : x <= 2.5 ? '#2F9E4F' : '#30CC5A'; }
function squarify(items, x, y, w, h) {
  const out = [], tot = items.reduce((a, b) => a + b.v, 0); if (!tot) return out;
  const scaled = items.map(i => Object.assign({}, i, {a: i.v / tot * w * h})).sort((a, b) => b.a - a.a);
  const worst = (row, len) => { const s = row.reduce((a, b) => a + b.a, 0), mx = Math.max(...row.map(r => r.a)), mn = Math.min(...row.map(r => r.a)); return Math.max(len * len * mx / (s * s), s * s / (len * len * mn)); };
  let rect = {x, y, w, h}, row = [];
  const lay = (row, rect) => { const s = row.reduce((a, b) => a + b.a, 0), horiz = rect.w >= rect.h; let off = 0;
    if (horiz) { const cw = s / rect.h; row.forEach(r => { const rh = r.a / cw; out.push(Object.assign(r, {x: rect.x, y: rect.y + off, w: cw, h: rh})); off += rh; }); return {x: rect.x + cw, y: rect.y, w: rect.w - cw, h: rect.h}; }
    const rh = s / rect.w; row.forEach(r => { const cw = r.a / rh; out.push(Object.assign(r, {x: rect.x + off, y: rect.y, w: cw, h: rh})); off += cw; }); return {x: rect.x, y: rect.y + rh, w: rect.w, h: rect.h - rh}; };
  scaled.forEach(it => { const len = Math.min(rect.w, rect.h); if (!row.length || worst(row.concat([it]), len) <= worst(row, len)) row.push(it); else { rect = lay(row, rect); row = [it]; } });
  if (row.length) lay(row, rect);
  return out;
}
function tileTxt(t, m) { switch (m) { case 'TOPLAM K/Z $': return usdS(t.pl); case 'GÜNLÜK %': return pct(t.day, 2); case 'GÜNLÜK K/Z $': return usdS(t.dayUsd); case 'DEĞER $': return usd(t.v); default: return pct(t.plPct, 1); } }
function treemap(el, items, metric) {
  const W = el.clientWidth || 340, H = Math.round(Math.min(420, W * 0.72)); el.style.height = H + 'px';
  const tot = /^TOPLAM/.test(metric), sc = tot ? 10 : 1;
  const T = squarify(items.filter(i => i.v > 0), 0, 0, W, H);
  el.innerHTML = T.map(t => { const big = t.w > 50 && t.h > 36, mid = t.w > 34 && t.h > 20; const f = Math.max(10, Math.min(20, Math.sqrt(t.w * t.h) / 6));
    return `<div style="left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px;background:${tmColor(tot ? t.plPct : t.day, sc)}" data-go="#/hisse/${esc(t.t)}">${mid ? `<b style="font-size:${f}px">${esc(t.t)}</b>` : ''}${big ? `<span style="font-size:${Math.max(10, f * 0.75)}px">${esc(tileTxt(t, metric))}</span>` : ''}</div>`; }).join('');
}
function lineChart(series, colors, opt) {
  opt = opt || {}; const W = 340, H = opt.h || 170, P = 4; const all = series.flatMap(s => s.filter(isN)); if (!all.length) return '<div class="empty">Veri yok</div>';
  let mn = Math.min(...all), mx = Math.max(...all); if (mn === mx) { mn -= 1; mx += 1; } const n = Math.max(...series.map(s => s.length));
  const X = i => P + i / Math.max(1, n - 1) * (W - 2 * P), Y = v => H - P - (v - mn) / (mx - mn) * (H - 2 * P);
  const zero = mn < 0 && mx > 0 && opt.zero !== false ? `<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)" stroke-dasharray="3 3"/>` : '';
  const paths = series.map((s, k) => { let d = ''; s.forEach((v, i) => { if (isN(v)) d += (d ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); }); return `<path d="${d}" fill="none" stroke="${colors[k]}" stroke-width="${k ? 1.6 : 2.2}" stroke-linejoin="round"/>`; }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px">${zero}${paths}</svg>`;
}
function radar(items, color) {
  const n = items.length, R = 78, cx = 110, cy = 100, pt = (i, r) => [cx + r * Math.sin(2 * Math.PI * i / n), cy - r * Math.cos(2 * Math.PI * i / n)];
  const grid = [0.25, 0.5, 0.75, 1].map(f => `<polygon points="${items.map((x, i) => pt(i, R * f).join(',')).join(' ')}" fill="none" stroke="var(--line)"/>`).join('');
  const poly = items.map((x, i) => pt(i, R * (isN(x.v) ? x.v / 100 : 0)).join(',')).join(' ');
  const lab = items.map((x, i) => { const [x1, y1] = pt(i, R + 16); return `<text x="${x1}" y="${y1}" fill="var(--mut)" font-size="10" text-anchor="middle" dominant-baseline="middle">${esc(x.k)} ${isN(x.v) ? x.v : '–'}</text>`; }).join('');
  return `<svg viewBox="-42 -4 304 210" style="width:100%;max-width:340px;display:block;margin:0 auto;overflow:visible">${grid}<polygon points="${poly}" fill="${color}33" stroke="${color}" stroke-width="2"/>${lab}</svg>`;
}
function actTag(a) { a = String(a || ''); const c = /SAT/.test(a) ? 't-sell' : /AZALT|KÂR AL|ZAMAN/.test(a) ? 't-trim' : /EKLE|AL/.test(a) ? 't-add' : 't-hold'; return `<span class="tag ${c}">${esc(a || 'TUT')}</span>`; }
function decTag(d) { d = String(d || ''); const c = /GÜÇLÜ AL|^AL|KADEMELİ/.test(d) ? 't-add' : /İZLE/.test(d) ? 't-hold' : /UZAK|BEKLE/.test(d) ? 't-sell' : 't-hold'; return `<span class="tag ${c}">${esc(d)}</span>`; }
/* ---------- PANO ---------- */
function vPano() {
  load('dash', null, (j, fromCache) => {
    const d = j.data || {}; const cards = d.cards || [], order = d.order || [], byK = {}; cards.forEach(c => byK[c.k] = c);
    const metric = localStorage.getItem('mapMetric') || d.mapMetric || 'TOPLAM K/Z %';
    const L = d.live || null;
    const meta = `${stBadge(j)}<br>${L && L.ses ? esc(SES_TXT[L.ses] || L.ses) + ' · ' : ''}${L && L.used && L.at ? 'fiyat ' + hm(L.at) : esc(d.dataTime || '')} <button class="rfb" data-act="pnrf" aria-label="Yenile">↻</button>`;
    const kp = order.map(k => byK[k]).filter(Boolean).map(c => `<div class="kpi"><div class="l">${esc(c.label)}</div><div class="v num ${c.tone > 0 ? 'pos' : c.tone < 0 ? 'neg' : ''}">${esc(c.val)}</div><div class="s">${esc(c.sub)}</div></div>`).join('');
    const al = (d.alerts || []).slice(0, 8).map(a => `<div class="alert al${a.lvl}">${esc(a.txt)}</div>`).join('') || '<div class="empty">✓ Kritik uyarı yok</div>';
    const tw = d.twr || [], p = d.perf || {};
    const subs = ((d.regime || {}).subs || []).map(s => `<div style="margin:6px 0"><div class="kv" style="border:0;padding:0"><span>${esc(s.k)}</span><span class="num">${isN(s.s) ? s.s : '–'}</span></div><div class="bar"><i style="width:${isN(s.s) ? s.s : 0}%;background:${s.s >= 55 ? 'var(--grn)' : s.s < 45 ? 'var(--red)' : 'var(--amb)'}"></i></div></div>`).join('');
    const idx = (d.idx || []).filter(x => isN(x.px)).map(x => `<div class="kpi"><div class="l">${esc(x.t)}</div><div class="v num" style="font-size:16px">${usd(x.px, 2)}</div><div class="s ${cls(x.chg)}">${pct(x.chg, 2)} · ay ${pct(x.m, 1)}</div></div>`).join('');
    page('Pano', meta, `<div class="kpis">${kp}</div>
      <div class="card"><h2>Portföy haritası <span class="mut" style="text-transform:none;font-weight:400">kutu = değer</span></h2>
      <div class="seg" id="mseg">${(d.metrics || []).map(m => `<button data-m="${esc(m)}" class="${m === metric ? 'on' : ''}">${esc({'TOPLAM K/Z %': 'Top %', 'TOPLAM K/Z $': 'Top $', 'GÜNLÜK %': 'Gün %', 'GÜNLÜK K/Z $': 'Gün $', 'DEĞER $': 'Değer'}[m] || m)}</button>`).join('')}</div>
      <div class="tm" id="tm" style="margin-top:10px"></div></div>
      <div class="card"><h2>Kritik uyarılar</h2>${al}</div>
      <div class="card"><h2>Kümülatif performans (TWR) <span class="num" style="text-transform:none">${pct(p.twr)}</span></h2>${lineChart([tw.map(r => r[1]), tw.map(r => r[2]), tw.map(r => r[3])], ['#5AA2FF', '#3CC47C', '#8D96A7'])}
      <div class="legend"><span><i style="background:#5AA2FF"></i>USD ${pct(p.twr)}</span><span><i style="background:#3CC47C"></i>TL ${pct(p.twrTL)}</span><span><i style="background:#8D96A7"></i>S&P 500 ${pct(p.spy)}</span></div>${tw.length ? '' : '<div class="hint">Gece Faz B\'den sonra dolar</div>'}</div>
      <div class="card"><h2>Piyasa rejimi <span>${decTag((d.regime || {}).label)} <span class="num">${esc((d.regime || {}).score || '')}</span></span></h2>${subs || '<div class="empty">Veri yok</div>'}</div>
      <div class="kpis">${idx}</div>`);
    const draw = m => treemap($('#tm'), d.map || [], m);
    requestAnimationFrame(() => draw(metric));
    $('#mseg').onclick = e => { const b = e.target.closest('button'); if (!b) return; localStorage.setItem('mapMetric', b.dataset.m); $('#mseg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); draw(b.dataset.m); };
    if (!(d.map || []).length) $('#tm').outerHTML = '<div class="empty">Açık pozisyon yok</div>';
    /* V18: seans açıkken Pano ekrandaysa dakikada bir sessizce tazelenir (fiyat Cloudflare'de dakikada bir güncellenir) */
    clearTimeout(vPano.tm);
    if (L && L.ses === 'AÇIK') vPano.tm = setTimeout(() => { if (/^#\/(pano)?$/.test(location.hash || '#/') && document.visibilityState === 'visible') { load.force = true; vPano(); } }, 60000);
  });
}
async function pnRefresh() {
  const b = $('.rfb'); if (b) b.classList.add('spinning');
  try { const j = await read('dash', {fresh: 1}); if (j && j.ok) { j._at = Date.now(); try { localStorage.setItem('c_dash', JSON.stringify(j)); } catch (e) {} } } catch (e) { toast('Yenilenemedi'); }
  vPano();
}
/* ---------- PORTFÖY ---------- */
function vPort(arg) {
  load('port', null, (j) => {
    const d = j.data || {}, t = d.tot || {}, seg = arg[0] || 'acik';
    const head = `<div class="kpis"><div class="kpi"><div class="l">DEĞER</div><div class="v num">${usd(t.v)}</div><div class="s">${t.vTL ? tl(t.vTL) : t.rate ? tl(t.v * t.rate) : 'kur yok'}</div></div>
      <div class="kpi"><div class="l">BUGÜN</div><div class="v num ${cls(t.day)}">${usdS(t.day)}</div><div class="s">${t.rate ? tlS(t.day * t.rate) : ''}</div></div>
      <div class="kpi"><div class="l">AÇIK K/Z</div><div class="v num ${cls(t.pl)}">${usdS(t.pl)}</div><div class="s">${pct(t.plPct)} $ · ${pct(t.plTLPct)} TL</div></div>
      <div class="kpi"><div class="l">GERÇEKLEŞEN</div><div class="v num ${cls(t.real)}">${usdS(t.real)}</div><div class="s">${tlS(t.realTL)} · temettü ${usd(t.div)}</div></div></div>
      <div class="seg" id="pseg"><button data-s="acik" class="${seg === 'acik' ? 'on' : ''}">Açık (${(d.pos || []).length})</button><button data-s="kapanan" class="${seg === 'kapanan' ? 'on' : ''}">Kapanan</button><button data-s="sektor" class="${seg === 'sektor' ? 'on' : ''}">Sektör · Risk</button><button data-s="kurum" class="${seg === 'kurum' ? 'on' : ''}">Kurumlar</button></div>`;
    if (seg === 'kurum') { vKurum(head, j); return; }
    let body = '';
    const nSw = (d.pos || []).filter(p => /SWING/.test(p.strat || '')).length, nLt = (d.pos || []).filter(p => /UZUN/.test(p.strat || '')).length;
    const aiCard = (d.pos || []).length ? `<div class="card"><h2>💬 Yapay zekâ görüşü <span class="mut" style="text-transform:none">ChatGPT · Claude · Gemini</span></h2>
      <div class="btns" style="margin-top:4px">${aiBtn('port', '', '', 'Tüm portföy', ' ')}${nSw ? aiBtn('port', 'sw', '', 'Swing pozisyonlar (' + nSw + ')') : ''}${nLt ? aiBtn('port', 'lt', '', 'Uzun vade (' + nLt + ')') : ''}</div>
      <div class="hint">Adet, ortalama maliyet, stop/hedef, risk, sektör ve makro verisiyle hazır soru. Tek pozisyon için satırdaki 💬.</div></div>` : '';
    const segP = 1; if (seg === 'acik') body = aiCard + `<div class="card list">${(d.pos || []).map(p => `<div class="row" data-go="#/hisse/${esc(p.t)}"><div class="grow"><div><span class="tk">${esc(p.t)}</span> ${actTag(p.act)}</div>
        <div class="sub">${fg(p.sh, 2).replace(/,00$/, '')} lot · ort. ${usd(p.avg, 2)} · %${fg(p.w, 1)} · stop ${usd(p.stop, 2)}${p.stopSrc ? ' (' + esc(p.stopSrc) + ')' : ''}</div>${p.why && p.why[0] ? `<div class="sub">${esc(p.why[0])}</div>` : ''}${(d.thesis || {})[p.t] ? `<div class="sub amb">🧭 ${esc(d.thesis[p.t][0])}</div>` : ''}</div>
        <div class="r"><div class="num">${usd(p.v)}</div><div class="num mini ${cls(p.pl)}">${usdS(p.pl)} · ${pct(p.plPct)}</div><div class="num mini ${cls(p.day)}">bugün ${pct(p.day, 2)}</div></div>${aiIco('pos', '', p.t)}</div>`).join('') || '<div class="empty">Açık pozisyon yok</div>'}</div>
        <div class="btns"><button class="btn grn" data-act="trade">+ İşlem gir</button><button class="btn sec" data-act="div">+ Temettü</button></div>`;
    else if (seg === 'kapanan') { const F = fltGet('cl'), C = (d.closed || []).filter(c => fltPass(F, c.d)), sp = C.reduce((a, c) => a + (isN(c.pl) ? c.pl : 0), 0), stl = C.reduce((a, c) => a + (isN(c.plTL) ? c.plTL : 0), 0), win = C.filter(c => c.pl > 0).length;
      body = `<div class="card">${fltBar('cl', (d.closed || []).map(c => c.d))}<div class="kpis" style="margin-bottom:0"><div class="kpi"><div class="l">İŞLEM</div><div class="v num">${C.length}</div><div class="s">${C.length ? '%' + fg(win / C.length * 100, 0) + ' kârlı' : '–'}</div></div>
        <div class="kpi"><div class="l">GERÇEKLEŞEN K/Z</div><div class="v num ${cls(sp)}">${usdS(sp)}</div><div class="s ${cls(stl)}">${tlS(stl)}</div></div></div></div>` + karneHtml(C) + `<div class="card list">${C.map(c => `<div class="row"><div class="grow"><div><span class="tk">${esc(c.t)}</span> <span class="mut mini">${esc(dmy(c.d))} · ${esc(c.br || '')}</span></div>
        <div class="sub">${fg(c.q, 2).replace(/,00$/, '')} lot · ${usd(c.avg, 2)} → ${usd(c.px, 2)}${isN(c.hold) ? ' · ' + c.hold + ' gün' : ''}${isN(c.R) ? ' · ' + fg(c.R, 1) + 'R' : ''}</div></div>
        <div class="r"><div class="num ${cls(c.pl)}">${usdS(c.pl)}</div><div class="num mini ${cls(c.plTL)}">${tlS(c.plTL)}</div></div></div>`).join('') || '<div class="empty">Bu süzgeçte kapanan işlem yok</div>'}</div>`; }
    else { const mc = d.mc; body = perfHtml() + `<div class="card"><h2>Sektör ağırlıkları</h2>${(d.sectors || []).map(s => `<div style="margin:8px 0"><div class="kv" style="border:0;padding:0"><span>${esc(s.k)}</span><span class="num">%${fg(s.w, 1)}</span></div><div class="bar"><i style="width:${Math.min(100, s.w)}%;background:var(--acc)"></i></div></div>`).join('') || '<div class="empty">Veri yok</div>'}</div>
      <div class="card"><h2>Risk simülasyonu (1 yıl)</h2>${mc ? `<div class="grid3 mini num"><div><span class="mut">Kötü (%5)</span><br><b class="${cls(mc.p5)}">${pct(mc.p5)}</b></div><div><span class="mut">Medyan</span><br><b class="${cls(mc.p50)}">${pct(mc.p50)}</b></div><div><span class="mut">İyi (%95)</span><br><b class="${cls(mc.p95)}">${pct(mc.p95)}</b></div></div>
        <div class="kv mini"><span>Zarar olasılığı</span><span class="num">%${esc(mc.pLoss)}</span></div><div class="kv mini"><span>−%20 düşüş olasılığı</span><span class="num">%${esc(mc.pDD20)}</span></div><div class="hint">Son 1 yılın günlük getirileri 10 günlük bloklarla 1.000 kez yeniden örneklendi; garanti değildir.</div>` : '<div class="empty">Gece Faz B\'den sonra hesaplanır</div>'}
        ${(d.clusters || []).map(c => `<div class="alert ${c.w > 35 ? 'al2' : 'al1'}">Korelasyon kümesi: ${esc(c.t.join(', '))} — birlikte %${fg(c.w, 1)}</div>`).join('')}</div>`; }
    page('Portföy', stBadge(j), head + body);
    $('#pseg').onclick = e => { const b = e.target.closest('button'); if (b) location.hash = '#/port/' + b.dataset.s; };
  });
}
/* ---------- V17: KURUMLAR (kurum × hesap) — Sheets 16 — KURUMLAR ile aynı veri ---------- */
function vKurum(head, pj) {
  const draw = (k, fromCache) => {
    const K = (k && k.data) || null, sB = LS.get('kurB') || 'Tümü', sA = LS.get('kurA') || 'Tümü';
    if (!K) { page('Portföy', stBadge(pj), head + '<div class="card empty">Kurum özeti henüz yok — Sheets\'te V17 güncellemesi çalıştırıldıktan sonraki ilk yenilemede gelir.</div>'); bindPseg(); return; }
    const brs = [...new Set(K.brokers.map(x => x.b))].sort(), acs = K.accts || [];
    const chips = (id, list, sel) => `<div class="chips" id="${id}">${['Tümü'].concat(list).map(x => `<button class="${x === sel ? 'on' : ''}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
    const B = K.brokers.filter(x => (sB === 'Tümü' || x.b === sB) && (sA === 'Tümü' || x.an === sA)), ks = new Set(B.map(x => x.k));
    const sum = f => B.reduce((a, x) => a + (isN(x[f]) ? x[f] : 0), 0);
    const v = sum('val'), cost = sum('cost'), pl = v - cost, hasK = isN(K.kur) && K.kur > 0, tlv = x => hasK ? tl(x) : 'kur yok', tlsv = x => hasK ? tlS(x) : '–';
    const FT = fltGet('tr'), trAll = (K.tr || []).filter(t => ks.has(t.k)), pos = (K.pos || []).filter(p => ks.has(p.k)), tr = trAll.filter(t => fltPass(FT, t.d)).slice(0, 300);
    const trPl = tr.reduce((a, t) => a + (isN(t.pl) ? t.pl : 0), 0), trTL = tr.reduce((a, t) => a + (isN(t.plTL) ? t.plTL : 0), 0), trFee = tr.reduce((a, t) => a + (isN(t.fee) ? t.fee : 0), 0);
    const multi = acs.length > 1 && K.brokers.some(x => x.a > 1);
    const lbl = k => { const x = K.brokers.find(y => y.k === k); return x ? (multi ? esc(x.an) + ' · ' : '') + esc(x.b) : esc(k); };
    const fy = {}; B.forEach(x => (x.fy || []).forEach(y => { const o = fy[y.y] = fy[y.y] || {fb: 0, fs: 0, ftl: 0, vol: 0}; o.fb += y.fb || 0; o.fs += y.fs || 0; o.ftl += y.ftl || 0; o.vol += y.vol || 0; }));
    const body = chips('kb', brs, sB) + (acs.length > 1 ? chips('ka', acs, sA) : '') +
      `<div class="kpis"><div class="kpi"><div class="l">DEĞER</div><div class="v num">${usd(v)}</div><div class="s">${tlv(sum('valTL'))}</div></div>
       <div class="kpi"><div class="l">AÇIK K/Z</div><div class="v num ${cls(pl)}">${usdS(pl)}</div><div class="s">${cost ? pct((v / cost - 1) * 100) : '–'} · ${tlsv(sum('valTL') - sum('costTL'))}</div></div>
       <div class="kpi"><div class="l">GERÇEKLEŞEN</div><div class="v num ${cls(sum('real'))}">${usdS(sum('real'))}</div><div class="s">${tlS(sum('realTL'))}</div></div>
       <div class="kpi"><div class="l">ÖDENEN KOMİSYON</div><div class="v num">${usd(sum('fee'), 2)}</div><div class="s">${tl(sum('feeTL'))} · ${sum('nB')} alış · ${sum('nS')} satış</div></div></div>` +
      ((K.px || []).length ? `<div class="card"><h2>Kontrol bekleyen fiyatlar</h2>${K.px.map(x => `<div class="alert al2"><b>${esc(x.t)}</b> ${esc(dmy(x.d))} ${esc(x.side)} ${usd(x.px, 2)} — gün aralığı ${usd(x.lo, 2)}–${usd(x.hi, 2)}<div class="btns"><button class="btn sec" data-act="pxack" data-k="${esc(x.key)}">✓ Fiyat doğru</button></div></div>`).join('')}<div class="hint">Fiyat gerçekten doğruysa onaylayın; uyarı kalkar. Yanlışsa Sheets'te düzeltin.</div></div>` : '') +
      `<div class="card list"><h2>Hisseler (${pos.length})</h2>${pos.map(p => `<div class="row" data-go="#/hisse/${esc(p.t)}"><div class="grow"><div><span class="tk">${esc(p.t)}</span> <span class="mut mini">${lbl(p.k)}</span></div>
        <div class="sub">${fg(p.sh, 4).replace(/,?0+$/, '')} lot · ort. ${usd(p.avg, 2)} · ${usd(p.px, 2)}</div></div><div class="r"><div class="num">${usd(p.val)}</div><div class="num mini ${cls(p.pl)}">${usdS(p.pl)} · ${pct(p.plPct)}</div><div class="num mini ${cls(p.plTL)}">${tlS(p.plTL)}</div></div></div>`).join('') || '<div class="empty">Bu seçimde açık pozisyon yok</div>'}</div>` +
      `<div class="card"><h2>Komisyon — yıllara göre</h2>${Object.keys(fy).sort().reverse().map(y => `<div class="kv"><span>${esc(y)}</span><span class="num">${usd(fy[y].fb + fy[y].fs, 2)} · ${tl(fy[y].ftl)} · hacmin %${fg(fy[y].vol ? (fy[y].fb + fy[y].fs) / fy[y].vol * 100 : 0, 2)}</span></div>`).join('') || '<div class="empty">Komisyon kaydı yok</div>'}</div>` +
      `<div class="card"><h2>İşlem geçmişi</h2>${fltBar('tr', trAll.map(t => t.d))}
        <div class="kpis" style="margin-bottom:0"><div class="kpi"><div class="l">İŞLEM</div><div class="v num">${tr.length}</div><div class="s">${tr.filter(t => t.s === 'AL').length} alış · ${tr.filter(t => t.s === 'SAT').length} satış · ${tr.filter(t => /TEMETT/.test(t.s)).length} temettü</div></div>
        <div class="kpi"><div class="l">GERÇEKLEŞEN K/Z</div><div class="v num ${cls(trPl)}">${usdS(trPl)}</div><div class="s">${tlS(trTL)} · kom. ${usd(trFee, 2)}</div></div></div></div>
      <div class="card list">${tr.map(t => `<div class="row" style="cursor:default"><div class="grow"><div><span class="tk">${esc(t.t)}</span> <span class="tag ${t.s === 'SAT' ? 't-sell' : t.s === 'AL' ? 't-add' : 't-hold'}">${esc(t.s)}</span> <span class="mut mini">${esc(dmy(t.d))} · No ${esc(t.no)}</span></div>
        <div class="sub">${lbl(t.k)} · ${isN(t.q) ? fg(t.q, 4).replace(/,?0+$/, '') + ' lot · ' : ''}${usd(t.px, 2)} · kom. ${usd(t.fee, 2)}</div></div><div class="r">${isN(t.pl) ? `<div class="num ${cls(t.pl)}">${usdS(t.pl)}</div><div class="num mini ${cls(t.plTL)}">${tlS(t.plTL)}</div>` : isN(t.amt) ? `<div class="num">${usd(t.amt, 2)}</div>` : ''}</div></div>`).join('') || '<div class="empty">İşlem yok</div>'}</div>` +
      `<div class="card list"><h2>Son değişiklikler (defter)</h2>${(K.chg || []).slice(0, 25).map(c => `<div class="row" style="cursor:default"><div class="grow"><div class="mini"><b>${esc(c.t)}</b> No ${esc(c.no)} · ${esc(c.f)} <span class="mut">${esc(c.src)}</span></div>
        <div class="sub">${esc(c.old || '—')} → ${esc(c.nw || '—')} · ${esc(c.at)}</div></div><div class="r">${/GERİ/.test(c.st) ? '<span class="tag t-hold">geri alındı</span>' : `<button class="btn sec" data-act="undo" data-id="${esc(c.id)}">↩ Geri al</button>`}</div></div>`).join('') || '<div class="empty">Kayıtlı değişiklik yok</div>'}</div>
      <div class="hint">Güncelleme: ${esc(K.at || '')} · kur ${esc(K.kur ?? '–')}. Komisyon TL = işlem günü kuru; değer TL = güncel kur.</div>`;
    page('Portföy', stBadge(k || pj), head + body); bindPseg();
    const pick = (id, key) => { const el = $('#' + id); if (el) el.onclick = e => { const b = e.target.closest('button'); if (b) { LS.set(key, b.dataset.v); draw(k); } }; };
    pick('kb', 'kurB'); pick('ka', 'kurA');
  };
  load('kur', null, draw);
}
function bindPseg() { const el = $('#pseg'); if (el) el.onclick = e => { const b = e.target.closest('button'); if (b) location.hash = '#/port/' + b.dataset.s; }; }
async function pxAck(key) { const r = await wcall('pxack', {key, rid: rid()}); if (r && r.ok) { load.force = true; setTimeout(route, 400); } }
async function undoChg(id) { if (!confirm('Bu değişiklik geri alınsın mı? Defterdeki eski değer geri yazılır.')) return; const r = await wcall('undo', {id, rid: rid()}, 5000); if (r && r.ok) { load.force = true; setTimeout(route, 400); } }
/* ---------- FIRSATLAR ---------- */
function oppCard(c, kind, seg) {
  return `<div class="trow"><div class="row" style="border:0;padding:0" data-go="#/hisse/${esc(c.t)}"><div class="grow"><div><span class="tk">${esc(c.t)}</span> ${decTag(c.dec)} <span class="tag t-src">${esc(c.src || 'FINVIZ')}</span></div>
    <div class="sub">${esc(c.co)} · ${esc(c.setup || '')}</div></div><div class="r"><div class="num" style="font-size:20px;font-weight:700">${esc(c.score ?? '–')}</div><div class="num mini ${cls(c.chg)}">${pct(c.chg, 2)}</div></div></div>
    <div class="grid3 mini num" style="margin-top:6px"><div><span class="mut">Giriş</span><br>${usd(c.entry, 2)}</div><div><span class="mut">Stop</span><br>${usd(c.stop, 2)}</div><div><span class="mut">Hedef</span><br>${usd(c.t1, 2)}${isN(c.rr) ? ' · ' + fg(c.rr, 1) + 'R' : ''}</div></div>
    ${c.ai && c.ai.ozet ? `<div class="sum ai">${esc(c.ai.ozet)}</div>` : c.sum ? `<div class="sum">${esc(c.sum)}</div>` : ''}
    ${isN(c.rec) || isN(c.tgt) ? `<div class="mini" style="margin-top:6px">${recTag(c.rec, c.up)}${isN(c.tgt) ? ` <span class="mut">analist hedefi ${usd(c.tgt, 2)}</span>` : ''}</div>` : ''}
    <div class="btns">${aiBtn('cand', seg || kind, c.t, "AI'ya sor")}<button class="btn sec" data-act="watch" data-t="${esc(c.t)}">+ İzle</button>${fvA(c.t)}${isN(c.dE) && c.dE >= 0 && c.dE <= 10 ? `<span class="tag t-trim" style="align-self:center">bilanço ${c.dE} gün</span>` : ''}</div></div>`;
}
function vFirsat(arg) {
  load('opps', null, (j) => {
    const d = j.data || {}, seg = arg[0] || 'swing';
    if (seg === 'tvs') { location.hash = '#/firsat/tv'; return; }   /* V18: TV Tarama kaldırıldı */
    const S = [['swing', 'Swing'], ['uzun', 'Uzun vade'], ['top', 'İlk 100'], ['izleme', 'İzleme'], ['tarama', 'Taramalar'], ['tv', 'TV Alarm']];
    let body = '';
    const aiTop = (s, lbl, n) => n ? `<div class="card"><div class="btns" style="margin-top:0">${aiBtn('list', s, '', lbl, ' ')}</div><div class="hint">Listeyi portföyünüze göre değerlendiren hazır soru (ChatGPT · Claude · Gemini). Tek hisse için kartlardaki 💬.</div></div>` : '';
    if (seg === 'swing') body = aiTop('sw', 'Swing listesini AI\'ya sor', (d.sw || []).length) + ((d.sw || []).map(c => oppCard(c, 'sw', 'sw')).join('') || '<div class="card empty">Bugün swing adayı yok</div>');
    else if (seg === 'uzun') body = aiTop('lt', 'Uzun vade listesini AI\'ya sor', (d.lt || []).length) + ((d.lt || []).map(c => oppCard(c, 'lt', 'lt')).join('') || '<div class="card empty">Bugün uzun vade adayı yok</div>');
    else if (seg === 'izleme') body = aiTop('watch', 'İzleme listemi AI\'ya sor', (d.watch || []).length) + ((d.watch || []).map(c => oppCard(c, 'sw', 'watch')).join('') || '<div class="card empty">İzleme listesi boş</div>');
    else if (seg === 'top') body = topView(d.top || []);
    else if (seg === 'tarama') body = `<div class="card list">${(d.scans || []).map(s => `<div class="row" style="cursor:default"><div class="grow"><div><span class="tk">${esc(s.code)}</span> ${esc(s.name)}</div><div class="sub">${(s.top || []).map(t => `<a href="#/hisse/${esc(t)}">${esc(t)}</a>`).join(' · ') || '—'}</div></div><div class="r num">${s.n}</div>${(s.top || []).length ? aiIco('list', 'scan:' + s.code, '') : ''}</div>`).join('')}</div><div class="hint" style="margin:0 4px">💬 bir taramanın en üst sonuçlarını, taramanın amacına ve portföyünüze göre değerlendiren soruyu hazırlar.</div>`;
    else if (seg === 'tv') { const md = 'al'; vTv(arg.slice(1), '#/firsat/' + seg, (badge, html) => { page('Fırsatlar', badge, `<div class="seg" id="fseg">${S.map(s => `<button data-s="${s[0]}" class="${s[0] === seg ? 'on' : ''}">${s[1]}</button>`).join('')}</div>` + (md === 'al' ? aiTop('tv', 'Sinyalleri AI\'ya sor (temel + portföy)', (d.tv || []).length) : `<div class="hint" style="margin:0 4px 8px">🌙 TradingView gece tarayıcısı sonuçları (00:15–01:00). Alarmlar "TV Alarm" sekmesinde.</div>`) + html);
      $('#fseg').onclick = e => { const b = e.target.closest('button'); if (b) location.hash = '#/firsat/' + b.dataset.s; }; }, md); return; }
    page('Fırsatlar', stBadge(j), `<div class="seg" id="fseg">${S.map(s => `<button data-s="${s[0]}" class="${s[0] === seg ? 'on' : ''}">${s[1]}</button>`).join('')}</div>${body}`);
    $('#fseg').onclick = e => { const b = e.target.closest('button'); if (b) location.hash = '#/firsat/' + b.dataset.s; };
    segIntoView('#fseg');
    if (seg === 'top') { const q = $('#topq'); if (q) { q.value = TOPQ; q.oninput = () => { TOPQ = q.value; TOPN = 25; const el = $('#toplist'); if (el) el.innerHTML = topRows(d.top || []); }; } }
  });
}
/* ---------- V18: tarih süzgeci — İşlem geçmişi ve Kapanan işlemlerde aynı bileşen (yıl · ay · tarih aralığı · kısayollar) ---------- */
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
function fltGet(id) { try { const f = JSON.parse(LS.get('flt_' + id) || '{}'); return {y: f.y || '', m: f.m || '', from: f.from || '', to: f.to || ''}; } catch (e) { return {y: '', m: '', from: '', to: ''}; } }
function fltSet(id, f) { LS.set('flt_' + id, JSON.stringify(f)); }
function fltPass(f, d) {
  d = String(d || '').slice(0, 10); if (!d) return !(f.y || f.m || f.from || f.to);
  if (f.y && d.slice(0, 4) !== f.y) return false; if (f.m && d.slice(5, 7) !== f.m) return false;
  if (f.from && d < f.from) return false; if (f.to && d > f.to) return false; return true;
}
function fltAct(d) {
  const now = new Date(), y = String(now.getFullYear()), m = String(now.getMonth() + 1).padStart(2, '0'), pm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const f = {all: {}, ay: {y, m}, yil: {y}, gecen: {y: String(pm.getFullYear()), m: String(pm.getMonth() + 1).padStart(2, '0')}}[d.q] || {};
  fltSet(d.id, Object.assign({y: '', m: '', from: '', to: ''}, f)); route();
}
function fltBar(id, dates) {
  const f = fltGet(id), years = [...new Set(dates.map(d => String(d || '').slice(0, 4)).filter(x => /^\d{4}$/.test(x)))].sort().reverse();
  const on = q => { const now = new Date(), y = String(now.getFullYear()), m = String(now.getMonth() + 1).padStart(2, '0'); return q === 'all' ? !(f.y || f.m || f.from || f.to) : q === 'yil' ? f.y === y && !f.m && !f.from && !f.to : q === 'ay' ? f.y === y && f.m === m : false; };
  return `<div class="flt"><div class="chips" style="margin-top:0">${[['all', 'Tümü'], ['ay', 'Bu ay'], ['gecen', 'Geçen ay'], ['yil', 'Bu yıl']].map(x => `<button class="${on(x[0]) ? 'on' : ''}" data-act="flt" data-id="${id}" data-q="${x[0]}">${x[1]}</button>`).join('')}</div>
    <div class="grid2"><select data-flt="${id}" data-k="y"><option value="">Yıl: tümü</option>${years.map(y => `<option${y === f.y ? ' selected' : ''}>${y}</option>`).join('')}</select>
    <select data-flt="${id}" data-k="m"><option value="">Ay: tümü</option>${AYLAR.map((a, i) => { const v = String(i + 1).padStart(2, '0'); return `<option value="${v}"${v === f.m ? ' selected' : ''}>${a}</option>`; }).join('')}</select>
    <div><label class="f" style="margin-top:6px">Başlangıç</label><input type="date" data-flt="${id}" data-k="from" value="${esc(f.from)}"></div><div><label class="f" style="margin-top:6px">Bitiş</label><input type="date" data-flt="${id}" data-k="to" value="${esc(f.to)}"></div></div></div>`;
}
document.addEventListener('change', e => { const el = e.target.closest('[data-flt]'); if (!el) return; const f = fltGet(el.dataset.flt); f[el.dataset.k] = el.value || ''; fltSet(el.dataset.flt, f); route(); });
/* ---------- V18: İLK 100 — hızlı arama, sıralama, 25'erli sayfalama (telefonda kasmaz) ---------- */
let TOPN = 25, TOPQ = '';
function segIntoView(sel) { try { const on = $(sel + ' button.on'); if (on) on.scrollIntoView({block: 'nearest', inline: 'center'}); } catch (e) {} }
function topSorted(L) {
  const k = LS.get('topSort') || 'puan', nz = x => String(x || '').toLowerCase().replace(/i\u0307|ı/g, 'i'), q = nz(TOPQ.trim());   /* 18.3.0: "nvidia" yazınca NVIDIA bulunmuyordu (i/İ, ı/I) */
  const f = q ? L.filter(x => nz(x.t + ' ' + (x.co || '') + ' ' + (x.sec || '')).indexOf(q) >= 0) : L.slice();
  const by = {puan: x => Math.max(x.sw || 0, x.lt || 0), swing: x => x.sw || 0, uzun: x => x.lt || 0, analist: x => isN(x.rec) ? -x.rec : -9, hedef: x => isN(x.up) ? x.up : -999}[k] || (x => 0);
  return k === 'puan' && !q ? f : f.sort((a, b) => by(b) - by(a));
}
function topRows(L) {
  const R = topSorted(L), shown = R.slice(0, TOPN);
  return shown.map((x, i) => `<div class="row" data-go="#/hisse/${esc(x.t)}"><span class="mut mini" style="width:22px">${i + 1}</span><div class="grow"><div><span class="tk">${esc(x.t)}</span> ${x.held ? '<span class="tag t-src">portföy</span> ' : ''}${decTag(x.swDec)}</div>
    <div class="sub">${esc(x.co)}${x.sec ? ' · ' + esc(x.sec) : ''}</div><div class="mini" style="margin-top:3px">${recTag(x.rec, x.up)}</div></div>
    <div class="r"><div class="num"><b>${esc(x.sw ?? '–')}</b> <span class="mut">/ ${esc(x.lt ?? '–')}</span></div><div class="num mini ${cls(x.chg)}">${usd(x.px, 2)} ${pct(x.chg, 1)}</div></div>${aiIco('cand', (x.sw ?? 0) >= (x.lt ?? 0) ? 'sw' : 'lt', x.t)}<button class="aixi" data-act="watch" data-t="${esc(x.t)}" aria-label="İzlemeye ekle" title="İzlemeye ekle">＋</button>${fvUrl(x.t) ? `<a class="aixi" href="${fvUrl(x.t)}" target="_blank" rel="noopener noreferrer" aria-label="Finviz">📊</a>` : ''}</div>`).join('')
    + (R.length > TOPN ? `<div class="btns"><button class="btn sec full" data-act="topmore">Daha fazla göster (${R.length - TOPN})</button></div>` : '') + (R.length ? '' : '<div class="empty">Eşleşen hisse yok</div>');
}
function topView(L) {
  if (!L.length) return '<div class="card empty">İlk 100 listesi bir sonraki analizden sonra gelir.</div>';
  const k = LS.get('topSort') || 'puan';
  return `<div class="card"><div class="search"><input id="topq" placeholder="Ara: ticker, şirket, sektör" style="text-transform:none"></div>
    <div class="chips">${[['puan', 'Sıra'], ['swing', 'Swing'], ['uzun', 'Uzun vade'], ['analist', 'Analist'], ['hedef', 'Hedef %']].map(x => `<button class="${x[0] === k ? 'on' : ''}" data-act="topsort" data-v="${x[0]}">${x[1]}</button>`).join('')}</div>
    <div class="hint" style="margin-top:0">Sayı: swing / uzun vade puanı · 👥 Finviz analist ortalaması (1 güçlü al … 5 sat) · 📊 Finviz sayfası</div></div>
    <div class="card list" id="toplist">${topRows(L)}</div>`;
}
/* ---------- HİSSE ---------- */
function vHisse(arg) {
  const t = (arg[0] || '').toUpperCase();
  const form = `<div class="search"><input id="q" placeholder="Ticker (ör. NVDA)" value="${esc(t)}" autocapitalize="characters"><button class="btn" id="qs">Ara</button></div>`;
  if (!t) { page('Hisse', '', `<div class="card">${form}<div class="hint">Portföy, fırsat ve harita kartlarına dokunarak da açabilirsiniz.</div></div>`); bindSearch(); return; }
  page(t, '', `<div class="card">${form}</div><div class="card"><span class="spin"></span></div>`); bindSearch();
  load('stock', {t}, (j) => {
    const d = j.data; if (!d) { page(t, '', `<div class="card">${form}</div><div class="card empty">${esc(t)} bulunamadı</div>`); bindSearch(); return; }
    const sw = d.sw || {}, lt = d.lt || {}, h = d.held, a = d.ai, te = d.tech || {}, fu = d.fund || {};
    const closes = (d.hist || []).map(x => x[1]);
    page(d.t, `<span class="num ${cls(d.chg)}">${usd(d.px, 2)} ${pct(d.chg, 2)}</span>`, `<div class="card">${form}</div>
      <div class="card"><h2><span style="text-transform:none">${esc(d.co)}</span> <span class="mut" style="text-transform:none">${esc(d.sec)}</span></h2>${lineChart([closes], ['#5AA2FF'], {h: 140, zero: false})}<div class="hint">Son 6 ay · ${esc(d.ind)}</div>
      <div class="btns"><a class="btn" href="${esc(d.tv)}" target="_blank" rel="noopener noreferrer">TradingView</a>${fvA(d.t)}<button class="btn sec" data-act="ai" data-t="${esc(d.t)}">🤖 AI iste</button><button class="btn sec" data-act="watch" data-t="${esc(d.t)}">+ İzle</button></div>
      ${isN(fu.recom) || isN(fu.target) ? `<div class="kv" style="margin-top:8px"><span>Analist (Finviz)</span><span class="num">${recTag(fu.recom, isN(fu.target) && d.px ? (fu.target / d.px - 1) * 100 : null)}${isN(fu.target) ? ' ' + usd(fu.target, 2) : ''}</span></div>` : ''}</div>
      ${h ? `<div class="card"><h2>Pozisyonum ${actTag(h.act)}</h2><div class="kv"><span>Lot · ortalama</span><span class="num">${fg(h.sh, 2)} · ${usd(h.avg, 2)}</span></div><div class="kv"><span>K/Z</span><span class="num ${cls(h.pl)}">${pct(h.pl)}</span></div>
        <div class="kv"><span>Stop</span><span class="num">${usd(h.stop, 2)} ${esc(h.src || '')}</span></div><div class="kv"><span>Hedef</span><span class="num">${usd(h.tgt, 2)}</span></div>${h.why ? `<div class="sum">${esc(h.why)}</div>` : ''}</div>` : ''}
      <div class="card"><h2>Swing ${decTag(sw.dec)} <span class="num">${esc(sw.score ?? '–')}</span></h2>${radar(sw.radar || [], '#5AA2FF')}
        <div class="grid3 mini num"><div><span class="mut">Giriş</span><br>${usd(sw.entry, 2)}</div><div><span class="mut">Stop</span><br>${usd(sw.stop, 2)}</div><div><span class="mut">Hedef 1/2</span><br>${usd(sw.t1, 2)} / ${usd(sw.t2, 2)}</div></div>
        ${sw.setup ? `<div class="hint">Kurulum: ${esc(sw.setup)}${sw.gate && sw.gate.lvl ? ' · risk kapısı ' + esc(sw.gate.lvl) : ''}${(sw.caps || []).length ? ' · sınır: ' + esc(sw.caps.join(', ')) : ''}</div>` : ''}</div>
      ${d.thesis ? `<div class="alert al2">🧭 Tez kontrolü: ${esc(d.thesis.join(' · '))}</div>` : ''}
      ${d.plan ? `<div class="card"><h2>Kademeli plan <span class="mut" style="text-transform:none">1R = ${usd(d.plan.R, 2)}</span></h2>${d.plan.entry.map(e => `<div class="kv mini"><span>Giriş %${e.pct} · ${esc(e.txt)}</span><span class="num">${usd(e.px, 2)}</span></div>`).join('')}
        <div class="kv mini"><span>Stop</span><span class="num neg">${usd(d.plan.stop, 2)}</span></div>${d.plan.exit.map(e => `<div class="kv mini"><span>Çıkış %${e.pct} · ${esc(e.txt)}</span><span class="num">${e.px ? usd(e.px, 2) : '—'}</span></div>`).join('')}</div>` : ''}
      <div class="card"><h2>Uzun vade ${decTag(lt.dec)} <span class="num">${esc(lt.score ?? '–')}</span></h2>${radar(lt.radar || [], '#3CC47C')}<div class="hint">${esc(lt.prof || '')}${(lt.notes || []).length ? ' · ' + esc(lt.notes.slice(0, 3).join(' · ')) : ''}</div></div>
      <div class="card"><h2>Yapay zekâ ${a && a.aks ? actTag(a.aks) : ''}</h2>${a ? `<div class="sum ai">${esc(a.ozet)}</div>${a.tek ? `<div class="sum"><b>Teknik:</b> ${esc(a.tek)}</div>` : ''}${a.tem ? `<div class="sum"><b>Temel:</b> ${esc(a.tem)}</div>` : ''}${a.kat ? `<div class="sum"><b>Katalizör:</b> ${esc(a.kat)}</div>` : ''}${a.boga ? `<div class="sum pos"><b>Boğa:</b> ${esc(a.boga)}</div>` : ''}${a.ayi ? `<div class="sum neg"><b>Ayı:</b> ${esc(a.ayi)}</div>` : ''}<div class="hint">${esc(a.prov)} · ${esc(a.date)} · güven ${esc(a.guven || '–')} · puanı değiştirmez, yatırım tavsiyesi değildir</div>` : '<div class="empty">Güncel AI yorumu yok — "AI iste" ile isteyin</div>'}</div>
      <div class="card"><h2>💬 Dış görüş <span class="mut" style="text-transform:none">ChatGPT · Claude · Gemini</span></h2>
        <div class="btns" style="margin-top:4px">${h ? aiBtn('pos', '', d.t, 'Pozisyonumu AI\'ya sor', ' ') : aiBtn('cand', '', d.t, 'Portföyüme uygun mu? AI\'ya sor', ' ')}</div>
        ${d.extNote ? `<div class="sum">📝 ${esc(d.extNote.txt)}<div class="hint">${esc(d.extNote.d)}</div></div>` : ''}<div class="hint">${h ? 'Soruya adet, ortalama maliyet, stop/hedef, hisse verisi, portföyünüz ve makro bağlam girer.' : 'Soruya hisse verisi, portföyünüzün özeti ve makro bağlam girer.'} Yanıt sistem kararını değiştirmez.</div></div>
      <div class="card"><h2>Teknik · Temel</h2><div class="grid2 mini">
        <div><div class="kv"><span>RSI</span><span class="num">${fg(te.rsi, 0)}</span></div><div class="kv"><span>SMA50 / 200</span><span class="num">${pct(te.s50)} / ${pct(te.s200)}</span></div><div class="kv"><span>RS (1–99)</span><span class="num">${esc(te.rs ?? '–')}</span></div><div class="kv"><span>ATR %</span><span class="num">${fg(te.atr, 1)}</span></div><div class="kv"><span>1 yıl</span><span class="num ${cls(te.pY)}">${pct(te.pY)}</span></div></div>
        <div><div class="kv"><span>F/K · ileri</span><span class="num">${fg(fu.pe, 1)} · ${fg(fu.fpe, 1)}</span></div><div class="kv"><span>PEG</span><span class="num">${fg(fu.peg, 2)}</span></div><div class="kv"><span>ROE</span><span class="num">${pct(fu.roe)}</span></div><div class="kv"><span>Satış çeyrek</span><span class="num">${pct(fu.salesQ)}</span></div><div class="kv"><span>Short float</span><span class="num">${fg(fu.shortF, 1)}%</span></div></div></div>
        ${d.earn ? `<div class="hint">Bilanço: ${esc(dmy(d.earn.d))} (${isN(d.earn.days) && d.earn.days < 0 ? 'geçti' : esc(d.earn.days) + ' gün'}) ${esc(d.earn.ses)}</div>` : ''}</div>
      <div class="card list"><h2>Haberler</h2>${(d.news || []).map(n => `<div class="row" style="cursor:default"><div class="grow"><div class="mini">${esc(n.title)}</div><div class="sub">${esc(n.d)} · ${esc(n.etki || '')}</div></div></div>`).join('') || '<div class="empty">Haber yok</div>'}</div>`);
    bindSearch();
  });
}
function bindSearch() { const go = () => { const v = ($('#q').value || '').trim().toUpperCase(); if (v) location.hash = '#/hisse/' + v; }; const b = $('#qs'); if (b) b.onclick = go; const q = $('#q'); if (q) q.onkeydown = e => { if (e.key === 'Enter') go(); }; }
/* ---------- DAHA FAZLA: İstihbarat · Finans · Sistem ---------- */
function vMore(arg) {
  const seg = arg[0] || 'intel';
  const top = `<div class="seg" id="mseg2"><button data-s="intel" class="${seg === 'intel' ? 'on' : ''}">İstihbarat</button><button data-s="finans" class="${seg === 'finans' ? 'on' : ''}">Finans</button><button data-s="sistem" class="${seg === 'sistem' ? 'on' : ''}">Sistem</button></div>`;
  const bind = () => { $('#mseg2').onclick = e => { const b = e.target.closest('button'); if (b) location.hash = '#/more/' + b.dataset.s; }; };
  if (seg === 'tv') { location.hash = '#/firsat/tv' + (arg[1] ? '/' + arg[1] : ''); return; }   /* V17.10.1: TV yalnız Fırsatlar › TradingView'de */
  if (seg === 'intel') load('intel', null, j => { const d = j.data || {};
    page('Daha Fazla', stBadge(j), top + `<div class="card list"><h2>Yaklaşan bilançolar</h2>${(d.earn || []).map(e => `<div class="row" data-go="#/hisse/${esc(e.t)}"><span class="tk">${esc(e.t)}</span><div class="grow sub">${esc(dmy(e.d))} ${esc(e.ses)} ${e.held ? '· PORTFÖY' : ''}</div><div class="r num">${e.days} gün</div></div>`).join('') || '<div class="empty">21 gün içinde yok</div>'}</div>
      <div class="card list"><h2>Katalizör takvimi</h2>${(d.catalysts || []).slice(0, 20).map(c => `<div class="row" ${c.t ? `data-go="#/hisse/${esc(c.t)}"` : ''}><div class="grow"><div class="mini"><b>${esc(c.t || c.kind)}</b> ${esc(c.kind)} · ${esc(c.g)}</div><div class="sub">${esc(dmy(String(c.d).slice(0, 10)))} · ${esc(c.txt)}</div></div><div class="r"><span class="tag ${c.imp === 3 ? 't-sell' : 't-hold'}">${c.imp === 3 ? 'YÜKSEK' : 'ORTA'}</span></div></div>`).join('') || '<div class="empty">21 gün içinde katalizör yok</div>'}</div>
      <div class="card"><h2>TradingView tarama karnesi</h2>${(d.tvscan || []).slice(0, 14).map(x => `<div class="kv mini"><span>${esc(x.k)} · ${x.n} sinyal</span><span class="num"><span class="${cls(x.r10)}">10g ${pct(x.r10)}</span> · <span class="${cls(x.x20)}">SPY± ${pct(x.x20)}</span></span></div>`).join('') || '<div class="empty">Henüz sonuçlanan tarama sinyali yok (alarm geçmişi gece işlenir)</div>'}</div>
      <div class="card list"><h2>Makro takvim (TR saati)</h2>${(d.macro || []).slice(0, 12).map(e => `<div class="row" style="cursor:default"><div class="grow"><div class="mini">${esc(e.ev)}</div><div class="sub">${esc(e.d)} ${esc(e.tr)} · beklenti ${esc(e.exp || '–')} · önceki ${esc(e.prev || '–')}</div></div><div class="r"><span class="tag ${e.hi ? 't-sell' : 't-hold'}">${esc(e.imp || '')}</span></div></div>`).join('') || '<div class="empty">Veri yok</div>'}</div>
      <div class="card list"><h2>Haberler</h2>${(d.news || []).slice(0, 30).map(n => `<div class="row" data-go="#/hisse/${esc(n.t)}"><span class="tk">${esc(n.t)}</span><div class="grow"><div class="mini">${esc(n.title)}</div><div class="sub">${esc(n.d)} · ${esc(n.tone)}</div></div></div>`).join('') || '<div class="empty">Haber yok</div>'}</div>
      <div class="card"><h2>Sektörler (ay · çeyrek)</h2>${(d.sect || []).map(s => `<div class="kv"><span>${esc(s.k)} <span class="mut mini">${esc(s.etf || '')}</span></span><span class="num"><span class="${cls(s.m)}">${pct(s.m)}</span> · <span class="${cls(s.q)}">${pct(s.q)}</span></span></div>`).join('') || '<div class="empty">Veri yok</div>'}</div>
      <div class="card"><h2>Sinyal karnesi</h2>${(d.sig || []).filter(x => x.h === 20 || x.h === 60).map(x => `<div class="kv"><span>${esc(x.kind)} ${esc(x.dec)} · ${x.h}g · ${x.n} sinyal</span><span class="num ${cls(x.ex)}">${pct(x.ex)} SPY'ye göre</span></div>`).join('') || '<div class="empty">Henüz yeterli sinyal yok</div>'}</div>`); bind(); });
  else if (seg === 'finans') { load('fin', null, j => { const d = j.data || {};
    page('Daha Fazla', stBadge(j), top + (d.years || []).map(y => `<div class="card"><h2>Vergi ön hesap ${esc(y.y)}</h2><div class="kv"><span>Matrah (net)</span><span class="num">${tl(y.net)}</span></div><div class="kv"><span>Temettü brüt</span><span class="num">${tl(y.divGrossTL)}</span></div><div class="kv"><span>Stopaj</span><span class="num">${tl(y.whTL)}</span></div>${isN(y.tax) ? `<div class="kv"><span>Tahmini vergi</span><span class="num">${tl(y.tax)}</span></div>` : ''}</div>`).join('') +
      `<div class="card list"><h2>Temettüler</h2>${(d.divs || []).map(x => `<div class="row" style="cursor:default"><span class="tk">${esc(x.t)}</span><div class="grow sub">${esc(dmy(x.d))} · ${esc(x.st)}</div><div class="r num">${usd(x.usd, 2)}<div class="mini mut">stopaj ${usd(x.wh, 2)}</div></div></div>`).join('') || '<div class="empty">Temettü yok</div>'}</div>
      ${d.real ? `<div class="card"><h2>Reel getiri (TL)</h2>${d.real.rows.map((x, i) => `<div class="kv mini"><span>${esc(x.k)}</span><span class="num">${tl(x.v)}${i ? ` · <span class="${cls(x.diff)}">${tlS(x.diff)}</span>` : ''}</span></div>`).join('')}<div class="hint">${esc(d.real.note)}</div></div>` : ''}
      ${d.behavior ? `<div class="card"><h2>Davranış karnesi (${esc(d.behavior.n)} işlem)</h2><div class="kv mini"><span>Kazanma oranı</span><span class="num">%${esc(d.behavior.win ?? '–')}</span></div><div class="kv mini"><span>Ort. kazanç / kayıp</span><span class="num">${pct(d.behavior.avgW)} / ${pct(d.behavior.avgL)}</span></div>
        <div class="kv mini"><span>Beklenen R</span><span class="num">${isN(d.behavior.expR) ? fg(d.behavior.expR, 2) + 'R' : '–'}</span></div><div class="kv mini"><span>Tutma (gün) kazanç / kayıp</span><span class="num">${esc(d.behavior.holdW ?? '–')} / ${esc(d.behavior.holdL ?? '–')}</span></div>
        ${(d.behavior.notes || []).map(n => `<div class="alert al2">${esc(n)}</div>`).join('')}</div>` : ''}
      ${(d.autopsy || []).length ? `<div class="card list"><h2>İşlem otopsisi</h2>${d.autopsy.slice(0, 15).map(a => `<div class="row" data-go="#/hisse/${esc(a.t)}"><div class="grow"><div><span class="tk">${esc(a.t)}</span> <span class="mut mini">${esc(dmy(a.d))} · ${esc(a.hold ?? '–')} gün</span></div><div class="sub">MAE ${pct(a.mae)} · MFE ${pct(a.mfe)}${isN(a.R) ? ' · ' + fg(a.R, 1) + 'R' : ''} · sistem: ${esc(a.sys || 'kayıt yok')}</div></div><div class="r num ${cls(a.plPct)}">${pct(a.plPct)}</div></div>`).join('')}</div>` : ''}
      <div class="hint">Ön hesaptır; beyan öncesi mali müşavirinizle doğrulayın.</div>`); bind(); }); }
  else load('sys', null, j => { const d = j.data || {};
    page('Daha Fazla', `<span class="mut">${esc(d.me || '')}</span>`, top + `<div class="card"><h2>Güncelle</h2><div class="btns">${(d.upd || []).map(u => `<button class="btn sec" data-act="upd" data-k="${esc(u.k)}">${esc({portfoy: 'Portföy', analiz: 'Tam analiz', istihbarat: 'İstihbarat', haber: 'Haberler', ai: 'AI'}[u.k] || u.k)}</button>`).join('')}</div>${d.busy ? `<div class="hint">Şu an Faz ${esc(d.busy)} çalışıyor</div>` : ''}</div>
      <div class="card"><h2>Ayarlar</h2>${(d.settings || []).map(s => `<label class="f">${esc(s.label)}</label>${s.opts ? `<select data-k="${esc(s.k)}">${s.opts.map(o => `<option ${o === s.v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : `<input data-k="${esc(s.k)}" value="${esc(s.v)}" ${isN(s.min) ? 'inputmode="decimal"' : ''}>`}`).join('')}
        <div class="btns"><button class="btn" id="saveSet">Ayarları kaydet</button></div><div class="hint">Diğer ayarlar Sheets › 11 — Ayarlar & Sağlık'ta.</div></div>
      <div class="card"><h2>Modüller</h2>${(d.mods || []).map(m => `<div class="kv"><span>${esc(m.k)}</span><span><span class="badge ${m.st === 'OK' ? 'b-ok' : m.st === 'FAILED' || m.st === 'HATA' ? 'b-err' : 'b-mut'}">${esc(m.st)}</span></span></div>`).join('')}
        <div class="kv"><span>Günlük süre kotası</span><span class="num">${esc(d.budget ? d.budget.used + ' / ' + d.budget.lim + ' dk' : '–')}</span></div>${(d.phases || []).map(p => `<div class="kv"><span>Faz ${esc(p.k)}</span><span class="mini mut">${esc(p.at || '–')} ${p.sec ? '· ' + p.sec + ' sn' : ''}</span></div>`).join('')}</div>
      <div class="card"><h2>Cihazlar</h2>${(d.devices || []).map(x => `<div class="kv"><span>${esc(x.name)} <span class="mini mut">${esc(x.last || x.at || '')}</span></span><button class="tag t-sell" data-act="devdel" data-id="${esc(x.id)}">Kaldır</button></div>`).join('') || '<div class="empty">Cihaz yok</div>'}</div>
      <div class="card"><h2>Görünüm</h2><div class="seg"><button data-act="theme" data-v="dark" class="${document.documentElement.dataset.theme !== 'light' ? 'on' : ''}">Koyu</button><button data-act="theme" data-v="light" class="${document.documentElement.dataset.theme === 'light' ? 'on' : ''}">Açık</button></div>
        <div class="btns"><button class="btn sec" data-act="diag">Bağlantı teşhisi</button><button class="btn red" id="out">Çıkış</button></div><div class="hint">Sürüm ${esc(d.ver || '')} · uygulama ${APPV} · son bağlantı ${esc(ago(ST.lastOk) || '–')}</div></div>`); bind();
    $('#saveSet').onclick = async () => { const b = $('#saveSet'); if (b.disabled) return; b.disabled = true;
      try { const els = document.querySelectorAll('[data-k]'); let n = 0, bad = []; for (const e of els) { const s = (d.settings || []).find(x => x.k === e.dataset.k); if (!s || String(s.v) === e.value) continue;
        const r = await call('setting', {k: s.k, v: e.value, rid: rid()}); r.ok ? n++ : bad.push(s.label + ': ' + r.err); } toast(bad.length ? bad.join(' · ') : n ? '✓ ' + n + ' ayar kaydedildi' : 'Değişiklik yok'); }
      catch (e) { toast((e.code ? e.code + ' — ' : '') + (FIX[e.code] || e.message), 6000); } finally { b.disabled = false; } };
    $('#out').onclick = async () => { try { await call('logout', {rid: rid()}); } catch (e) {} ST.clearTok(); showPin(); };
  });
}
/* V17.9 / V17.10: TradingView sinyalleri — güne veya kritere (reçete) göre gruplar, gruba AI, TradingView'e gönder, listeden kaldır, karne.
 * Fırsatlar › TradingView (#/firsat/tv…) ve Daha Fazla › 📡 TV (#/more/tv…) aynı görünümü kullanır. a = [görünüm|anahtar] */
function tvKeyLbl(k) { k = String(k).replace(/^S\|/, ''); return String(k).indexOf('K:') === 0 ? String(k).slice(2) : String(k).indexOf('F:') === 0 ? 'Süzgeç' : k; }
/* V17.10.2: süzgeç — tarih, saat aralığı, kriter (çoklu), metin; sonuçta toplu AI/TradingView/kaldır + her hissede AI */
function tvFget(md) { try { const f = JSON.parse(LS.get('tvf' + (md === 'sc' ? 's' : '')) || '{}'); return {d: f.d || 'today', h: +f.h || 0, r: Array.isArray(f.r) ? f.r : [], q: f.q || ''}; } catch (e) { return {d: 'today', h: 0, r: [], q: ''}; } }
function tvFapply(md) {
  const f = {d: ($('#tvfd') || {}).value || 'today', h: +(($('#tvfh') || {}).value || 0), r: [...document.querySelectorAll('.tvchip.on')].map(b => b.dataset.r), q: (($('#tvfq') || {}).value || '').trim()};
  LS.set('tvf' + (md === 'sc' ? 's' : ''), JSON.stringify(f)); load.force = true; route();
}
function tvGroupHtml(key, d, back, backLbl) {
  return `<div class="card"><h2>${esc(d.lbl || tvKeyLbl(key))} · ${(d.rows || []).length} sinyal</h2>${d.kind === 'k' ? '<div class="hint" style="margin-top:0">Son 3 haftada bu kritere uyan sinyaller</div>' : ''}
      <div class="btns"><button class="btn" data-act="tvai" data-d="${esc(key)}">🤖 Gruba AI yorumu</button><button class="btn sec" data-act="tvsend" data-d="${esc(key)}">📤 TradingView'e gönder</button></div>
      <div class="btns">${back ? `<button class="btn sec" data-go="${back}">⬅ ${esc(backLbl)}</button>` : ''}<button class="btn red" data-act="tvhide" data-d="${esc(key)}" data-base="${back || location.hash}">🗑 Listeden kaldır</button></div></div>
      ${d.ai ? `<div class="card"><h2>🤖 AI grup yorumu <span class="mut mini">${esc(d.ai.at)}</span></h2><div class="mini" style="white-space:pre-wrap">${esc(d.ai.txt)}</div><div class="hint">Karar desteğidir, yatırım tavsiyesi değildir.</div></div>` : ''}
      <div class="card list">${(d.rows || []).map(x => `<div class="row" data-go="#/hisse/${esc(x.t)}"><span class="tk">${esc(x.t)}</span><div class="grow"><div class="mini">${esc(String(x.rec).replace(/^HisseXray · /, ''))}${x.strong ? ' ⭐' : ''}${x.src === 'TV TARAMA' ? ' <span class="mut">· tarama</span>' : ''}</div><div class="sub">${esc(x.at)}${isN(x.px) ? ' · ' + usd(x.px, 2) : ''}${isN(x.g5) ? ` · <span class="${cls(x.g5)}">5g ${pct(x.g5)}</span>` : ''}${isN(x.g10) ? ` · <span class="${cls(x.g10)}">10g ${pct(x.g10)}</span>` : ''}</div></div><button class="btn sec" style="padding:6px 10px;margin:0 4px" data-act="ai" data-t="${esc(x.t)}" title="Bu hisse için AI yorumu (sonuç Telegram'a ve hisse kartına)">🤖</button>${aiIco('cand', 'tv', x.t)}</div>`).join('') || '<div class="sub">Bu süzgeçte sinyal yok.</div>'}</div>
      <div class="hint" style="margin:0 4px">🤖 = sistem AI yorumu (Telegram'a ve hisse kartına gelir) · 💬 = hazır soruyu ChatGPT/Claude/Gemini'ye götürür</div>`;
}
function vTv(a, base, render, md) {
  md = md === 'sc' ? 'sc' : 'al'; const pre = md === 'sc' ? 'S|' : '', gq = {t: 'g' + md, m: md}, wTxt = md === 'sc' ? 'tarama sonucu' : 'sinyal';
  const v = a[0] ? decodeURIComponent(a[0]) : '';
  const sw = m => `<div class="seg"><button data-go="${base}" class="${m === 'd' ? 'on' : ''}">📅 Güne göre</button><button data-go="${base}/k" class="${m === 'k' ? 'on' : ''}">🧩 Kritere göre</button><button data-go="${base}/f" class="${m === 'f' ? 'on' : ''}">🔎 Süzgeç</button></div>`;
  if (v === 'f') return load('tvgroups', gq, j => { const d = j.data || {}, F = tvFget(md), key = pre + 'F:' + JSON.stringify(F), sel = (id, o) => `<select id="${id}">${o.map(x => `<option value="${x[0]}"${String(F[id === 'tvfd' ? 'd' : 'h']) === String(x[0]) ? ' selected' : ''}>${x[1]}</option>`).join('')}</select>`;
    render(stBadge(j), sw('f') + `<div class="card"><h2>Süzgeç</h2>
      <div class="kv"><span>Tarih</span>${sel('tvfd', [['today', 'Bugün'], ['yday', 'Dün'], ['7d', 'Son 7 gün'], ['21d', 'Son 3 hafta']])}</div>
      <div class="kv"><span>Zaman aralığı</span>${sel('tvfh', [[0, 'Tümü'], [1, 'Son 1 saat'], [2, 'Son 2 saat'], [4, 'Son 4 saat'], [8, 'Son 8 saat'], [24, 'Son 24 saat']])}</div>
      <div class="mini mut" style="margin:8px 0 4px">Kriter / formasyon (birden çok seçilebilir; hiçbiri = tümü)</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${(d.recs || []).map(x => `<button class="tag tvchip${F.r.indexOf(x.lbl) >= 0 ? ' on' : ''}" data-act="tvchip" data-r="${esc(x.lbl)}" style="cursor:pointer;border:1px solid var(--line,#333);${F.r.indexOf(x.lbl) >= 0 ? 'background:var(--acc,#4a8cff);color:#fff' : ''}">${esc(String(x.lbl).replace(/^HisseXray · /, ''))} · ${x.n}</button>`).join('') || '<span class="sub">Kriter yok</span>'}</div>
      <div class="search" style="margin-top:8px"><input id="tvfq" placeholder="Metin ara (ör. lider, wave, VCP)" value="${esc(F.q)}"><button class="btn" data-act="tvfapply" data-m="${md}">Uygula</button></div></div>
      <div id="tvres"><div class="card empty">Yükleniyor…</div></div>`);
    read('tvday', {t: key, d: key}).then(r => { const el = $('#tvres'); if (el) el.innerHTML = r && r.ok ? tvGroupHtml(key, r.data || {}, '', '') : '<div class="card empty">Süzgeç sonucu alınamadı</div>'; }).catch(() => {}); });
  if (!v || v === 'k') return load('tvgroups', gq, j => { const d = j.data || {}, byK = v === 'k';
    const G = byK ? (d.recs || []) : (d.days || []);
    const rows = G.map(x => `<div class="row" data-go="${base}/${encodeURIComponent(x.d)}"><div class="grow"><div><b>${esc(String(x.lbl).replace(/^HisseXray · /, ''))}</b> · ${x.n} ${wTxt} ${byK ? (x.strong ? `<span class="mut mini">(${x.strong} ⭐)</span>` : '') : md === 'sc' ? '' : `<span class="mut mini">(${x.al} alarm)</span>`}${(d.ai || []).indexOf(x.d) >= 0 ? ' 🤖' : ''}</div><div class="sub">${esc((x.t || []).slice(0, 12).join(', '))}</div></div><div class="r mut">›</div></div>`).join('');
    render(stBadge(j), sw(byK ? 'k' : 'd') + `<div class="card list"><h2>${md === 'sc' ? 'TradingView taramaları' : 'TradingView alarmları'} · ${byK ? (md === 'sc' ? 'taramalar' : 'kriterler') + ' (son 3 hafta)' : 'günler'}</h2>${rows || '<div class="sub">Listede sinyal yok.</div>'}
      <div class="btns"><button class="btn sec" data-act="tvold" data-base="${base}" data-m="${md}">🗑 7 günden eskileri kaldır</button></div><div class="hint">Bir gruba dokunun: liste, 🤖 AI, 📤 TradingView, 🗑 kaldır. Kaldırılan sinyaller karnede kalır.</div></div>
      <div class="card"><h2>Sinyal karnesi</h2>${(d.perf || []).map(x => `<div class="kv mini"><span>${esc(String(x.k).replace(/^— /, ''))} · ${x.n}</span><span class="num"><span class="${cls(x.r10)}">10g ${pct(x.r10)}</span>${isN(x.hit) ? ' · %' + x.hit : ''}${isN(x.x20) ? ` · <span class="${cls(x.x20)}">SPY ${pct(x.x20)}</span>` : ''}</span></div>`).join('') || '<div class="sub">İlk sonuçlar sinyalden 5 işlem günü sonra oluşur.</div>'}<div class="hint">10g = 10 işlem günü sonraki ortalama getiri · % = isabet · SPY = 20 günde SPY'a göre fark</div></div>`); });
  const key = v, isK = key.replace(/^S\|/, '').indexOf('K:') === 0;
  load('tvday', {t: key, d: key}, j => render(stBadge(j), tvGroupHtml(key, j.data || {}, isK ? base + '/k' : base, isK ? 'Kriterler' : 'Günler')));
}
async function tvAct(op, d, base, m) {
  if (op === 'tvhide' && !confirm('"' + tvKeyLbl(d) + '" grubu listeden kaldırılsın mı? Karne korunur.')) return;
  if (op === 'tvold' && !confirm('7 günden eski tüm sinyaller listeden kaldırılsın mı? Karne korunur.')) return;
  const r = await wcall(op, op === 'tvold' ? {days: 7, m: m || 'al', rid: rid()} : {d, rid: rid()}, 5000);
  if (r && r.ok && (op === 'tvhide' || op === 'tvold')) { load.force = true; location.hash = base || '#/firsat/tv'; setTimeout(route, 50); }
}
/* ---------- Yazma işlemleri ---------- */
/* V16.5: yazma işlemleri tek sarmalayıcıdan geçer — hata kodu kullanıcıya açıklamasıyla gösterilir. */
async function wcall(op, body, ms) { try { const r = await call(op, body); toast(r.ok ? r.msg : r.err, ms); return r; } catch (e) { toast((e.code ? e.code + ' — ' : '') + (FIX[e.code] || e.message), 6000); return {ok: false}; } }
async function gemini(t) {
  const c = cached('stock', t), q = c && c.data && c.data.ext; if (!q) return toast('Soru hazır değil');
  try { await navigator.clipboard.writeText(q); toast('Soru kopyalandı — Gemini\'de yapıştırın', 4000); } catch (e) { toast('Kopyalanamadı — soruyu Sheets Hisse Detay\'dan alın'); }
  const u = 'https://gemini.google.com/app'; if (TG) { try { TG.openLink(u); return; } catch (e) {} } window.open(u, '_blank', 'noopener');
}
async function askAI(ts) { await wcall('ai', {t: ts, rid: rid()}); }
async function watchAdd(t) { await wcall('watchAdd', {t, rid: rid()}); }
async function upd(k) { const r = await wcall('update', {cat: k, rid: rid()}, 4500); if (r.ok) setTimeout(route, 4000); }
async function devDel(id) { if (!confirm('Bu cihaz kaldırılsın mı?')) return; await wcall('devDel', {id, rid: rid()}); route(); }
/* ---------- V17.4: Dış yapay zekâ görüşü — tek tuş (ChatGPT · Claude · Gemini) ----------
 * Soru Sheets kodunda, uygulamadaki sayılarla (tek kaynak) kurulur; burada yalnız açılır veya kopyalanır.
 * Kısa soru ChatGPT/Claude adresine gömülür; uzun soru (adres sınırı) panoya kopyalanır ve sohbet boş açılır. */
const AIX = {}, AIX_Q_MAX = 6000;
function aiBtn(k, s, t, label, cl) { return `<button class="btn ${cl === undefined ? 'sec' : cl}" data-act="aix" data-k="${esc(k)}" data-s="${esc(s || '')}" data-t="${esc(t || '')}">💬 ${esc(label || "AI'ya sor")}</button>`; }
function aiIco(k, s, t) { return `<button class="aixi" data-act="aix" data-k="${esc(k)}" data-s="${esc(s || '')}" data-t="${esc(t || '')}" aria-label="Yapay zekâya sor" title="Yapay zekâya sor">💬</button>`; }
function aixCopyOld(txt) { try { const a = document.createElement('textarea'); a.value = txt; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;top:-1000px;opacity:0'; document.body.appendChild(a); a.select(); a.setSelectionRange(0, txt.length); const ok = document.execCommand('copy'); a.remove(); return ok; } catch (e) { return false; } }
function aixCopyText(txt) {
  try { if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(txt).then(() => true, () => aixCopyOld(txt)); } catch (e) {}
  return Promise.resolve(aixCopyOld(txt));
}
async function aiSheet(k, s, t) {
  const key = [k, s || '', t || ''].join('|');
  const sh = sheet('<h3>💬 Yapay zekâ görüşü</h3><div class="aixb"><span class="spin"></span> Soru hazırlanıyor…</div>'), box = sh.querySelector('.aixb');
  let r = AIX[key];
  if (!r || Date.now() - r.at > 600000) {
    try {
      const j = await call('ext', {k, s, t});
      if (!j.ok) { box.innerHTML = `<div class="alert al2">${esc(/Bilinmeyen/.test(j.err || '') ? "Bu özellik için Sheets kodunu V17.4'e güncelleyin (Apps Script'e yapıştırın › Dağıt › Yeni sürüm)." : (j.err || 'Soru hazırlanamadı'))}</div>`; return; }
      if (!j.data) { box.innerHTML = '<div class="empty">Soru hazırlanamadı</div>'; return; }
      if (j.data.empty) { box.innerHTML = `<div class="empty">${esc(j.data.empty)}</div>`; return; }
      r = AIX[key] = {title: j.data.title, prompt: j.data.prompt, note: j.data.note || '', at: Date.now()};
    } catch (e) { box.innerHTML = `<div class="alert al2">${esc((e.code ? e.code + ' — ' : '') + (FIX[e.code] || e.message))}</div>`; return; }
  }
  if (!document.body.contains(sh)) return;
  const q = encodeURIComponent(r.prompt), fit = q.length <= AIX_Q_MAX;
  const U = {gpt: 'https://chatgpt.com/' + (fit ? '?q=' + q : ''), cla: 'https://claude.ai/new' + (fit ? '?q=' + q : ''), gem: 'https://gemini.google.com/app'};
  const b = (id, lbl, inUrl) => `<button class="btn" data-act="aixgo" data-key="${esc(key)}" data-u="${esc(U[id])}" data-in="${inUrl ? 1 : 0}">${lbl}</button>`;
  box.innerHTML = `<div class="sub" style="margin:-4px 0 10px"><b>${esc(r.title)}</b> · ${r.prompt.length.toLocaleString('tr-TR')} karakter</div>
    <div class="btns">${b('gpt', 'ChatGPT ↗', fit)}${b('cla', 'Claude ↗', fit)}${b('gem', 'Gemini ↗', false)}<button class="btn sec" data-act="aixcopy" data-key="${esc(key)}">Kopyala</button></div>
    <div class="hint">${fit ? 'ChatGPT ve Claude soruyu hazır açar. Gemini için soru panoya kopyalanır — açılan sohbete yapıştırın.' : 'Soru uzun olduğu için panoya kopyalanır — açılan sohbete yapıştırın (uzun basın › Yapıştır).'} ${esc(r.note)} Yanıt sistem kararını değiştirmez.</div>
    <details class="aixpre"><summary>Soruyu göster</summary><pre>${esc(r.prompt)}</pre></details>`;
}
function aixGo(key, u, inUrl) {
  const r = AIX[key]; if (!r) return;
  const p = aixCopyText(r.prompt);   /* dokunuşun içinde başlatılır — iOS pano izni */
  if (!inUrl) p.then(ok => toast(ok ? 'Soru kopyalandı — açılan sohbete yapıştırın' : 'Kopyalanamadı — "Soruyu göster"den seçip kopyalayın', 5000));
  if (TG) { try { TG.openLink(u); return; } catch (e) {} }
  window.open(u, '_blank', 'noopener');
}
function aixCopy(key) { const r = AIX[key]; if (r) aixCopyText(r.prompt).then(ok => toast(ok ? 'Soru kopyalandı' : 'Kopyalanamadı — "Soruyu göster"den seçip kopyalayın')); }
function sheet(html) { const s = document.createElement('div'); s.className = 'sheet'; s.innerHTML = `<div>${html}</div>`; s.onclick = e => { if (e.target === s) s.remove(); }; document.body.appendChild(s); return s; }
function acctsOpts() { const c = cached('sys'), p = cached('port'); const d = (c && c.data) || {}, pd = (p && p.data) || {}; const a = d.accts || pd.accts || ['Hesap 1', 'Hesap 2'], last = d.lastAcct || pd.lastAcct || a[0]; return a.map(x => `<option ${x === last ? 'selected' : ''}>${esc(x)}</option>`).join(''); }
function brokersOpts() { const c = cached('sys'); const b = (c && c.data && c.data.brokers) || []; const last = (c && c.data && c.data.lastBroker) || ''; return b.map(x => `<option ${x === last ? 'selected' : ''}>${esc(x)}</option>`).join('') || '<option>BELİRTİLMEDİ</option>'; }
function tradeSheet() {
  const today = today10();
  const rowHtml = i => `<div class="trow"><b class="mini mut">${i}. işlem</b><div class="grid3"><div><label class="f">Tarih</label><input type="date" data-f="date" value="${today}"></div><div><label class="f">Ticker</label><input data-f="t" autocapitalize="characters"></div>
    <div><label class="f">İşlem</label><select data-f="side"><option>AL</option><option>SAT</option><option>TEMETTÜ</option><option>BÖLÜNME</option></select></div></div>
    <div class="grid3"><div><label class="f">Adet (SAT: TÜMÜ)</label><input data-f="q" inputmode="decimal"></div><div><label class="f">Fiyat $</label><input data-f="px" inputmode="decimal"></div><div><label class="f">Komisyon $</label><input data-f="fee" inputmode="decimal"></div></div>
    <div class="grid3"><div><label class="f">Kurum</label><select data-f="broker">${brokersOpts()}</select></div><div><label class="f">Strateji (alışta zorunlu)</label><select data-f="strat"><option value="">— seçin —</option><option value="SWING">Swing</option><option value="UZUN VADE">Uzun vade</option></select></div><div><label class="f">Giriş stopu $</label><input data-f="stop" inputmode="decimal"></div></div>
    <div class="grid2"><div><label class="f">Hesap</label><select data-f="acct">${acctsOpts()}</select></div><div><label class="f">Tez / not</label><input data-f="note"></div></div></div>`;
  let n = 1; const id = rid();
  const s = sheet(`<h3>İşlem gir</h3><div id="trs">${rowHtml(1)}</div><div class="btns"><button class="btn sec" id="addr">+ satır</button><button class="btn sec" id="gk">Kontrol et</button><button class="btn grn" id="sv" style="flex:1">KAYDET</button></div><div id="shi"></div><div id="gko"></div><div class="hint">Tüm satırlar birlikte doğrulanır; biri hatalıysa hiçbiri yazılmaz.</div>`);
  /* V18.2: kısa süre tutulan pozisyonun satışında karne bilgisi (engellemez) */
  const shortHint = () => { const P = (cached('port') || {}).data || {}, out = [];
    s.querySelectorAll('.trow').forEach(r => { const side = ($('[data-f="side"]', r) || {}).value, t = String(($('[data-f="t"]', r) || {}).value || '').trim().toUpperCase(); if (side !== 'SAT' || !t) return;
      const p = (P.pos || []).find(x => x.t === t); if (!p || !isN(p.held) || p.held > 30) return;
      const k = karneStats((P.closed || []).filter(c => isN(c.hold) && c.hold <= 30));
      out.push(`<div class="alert al1">ℹ ${esc(t)} ${p.held} gündür elde.${k.n ? ` 30 gün ve altı tuttuğunuz ${k.n} işlemin sonucu: %${fg(k.win, 0)} kârlı, ${usdS(k.net)}.` : ''} Bilgi amaçlı; karar sizin.</div>`); });
    const el = $('#shi', s); if (el) el.innerHTML = out.join(''); };
  s.addEventListener('change', shortHint); s.addEventListener('input', shortHint);
  $('#gk', s).onclick = async () => { const rows = [...s.querySelectorAll('.trow')].map(r => { const o = {}; r.querySelectorAll('[data-f]').forEach(e => o[e.dataset.f] = e.value.trim()); return o; }).filter(o => o.t);
    $('#gko', s).innerHTML = '<span class="spin"></span>'; let h = '';
    for (const o of rows) { const j = await call('gate', o); const g = j.data || {}; h += `<div class="alert al${g.verdict === 'RED' ? 3 : g.verdict === 'DİKKAT' ? 2 : 1}"><b>${esc(o.t.toUpperCase())} · ${esc(g.verdict || j.err || '')}</b>${(g.chk || []).map(c => `<div class="mini">${c.lvl === 2 ? '⛔' : c.lvl === 1 ? '⚠️' : '✓'} ${esc(c.k)}: ${esc(c.msg)}</div>`).join('')}${g.lot && isN(g.lot.lot) ? `<div class="mini">Önerilen lot: ${g.lot.lot}</div>` : ''}</div>`; }
    $('#gko', s).innerHTML = h || '<div class="hint">Ticker girin</div>'; };
  if (!cached('sys')) read('sys').then(() => {}).catch(() => {});
  $('#addr', s).onclick = () => { if (n >= 5) return; n++; $('#trs', s).insertAdjacentHTML('beforeend', rowHtml(n)); };
  /* V16.5: tek gönderim kilidi + try/finally — hata olursa düğme kilitli kalmaz, girilen veriler durur. */
  let busy = false;
  $('#sv', s).onclick = async () => {
    if (busy) return; const rows = [...s.querySelectorAll('.trow')].map(r => { const o = {}; r.querySelectorAll('[data-f]').forEach(e => o[e.dataset.f] = e.value.trim()); return o; }).filter(o => o.t || o.q || o.px);
    if (!rows.length) return toast('Form boş');
    const nS = rows.findIndex(o => (o.side || 'AL') === 'AL' && !o.strat); if (nS >= 0) return toast((nS + 1) + '. satır: alış için strateji seçin (Swing / Uzun vade)', 5000);
    busy = true; const b = $('#sv', s); b.disabled = true; const lbl = b.textContent; b.textContent = 'Kaydediliyor…';
    try { const r = await call('trade', {rows, rid: id}); toast(r.ok ? r.msg : r.err, 5000); if (r.ok) s.remove(); }
    catch (e) { toast((e.code ? e.code + ' — ' : '') + (FIX[e.code] || e.message), 6000); }
    finally { busy = false; b.disabled = false; b.textContent = lbl; }
  };
}
function divSheet() {
  const s = sheet(`<h3>Temettü gir</h3><div class="grid2"><div><label class="f">Tarih</label><input type="date" id="dd" value="${today10()}"></div><div><label class="f">Ticker</label><input id="dt" autocapitalize="characters"></div></div>
    <div class="grid2"><div><label class="f">Brüt temettü $ (toplam)</label><input id="dg" inputmode="decimal"></div><div><label class="f">Stopaj $ (boşsa ayardaki %)</label><input id="dw" inputmode="decimal"></div></div>
    <div class="grid2"><div><label class="f">Kurum</label><select id="db">${brokersOpts()}</select></div><div><label class="f">Hesap</label><select id="da">${acctsOpts()}</select></div></div><div class="btns"><button class="btn grn full" id="sv">KAYDET</button></div>`);
  const id = rid(); let busy = false;
  $('#sv', s).onclick = async () => {
    if (busy) return;
    if (!$('#dt', s).value.trim()) return toast('Ticker girin');
    busy = true; const b = $('#sv', s); b.disabled = true; const lbl = b.textContent; b.textContent = 'Kaydediliyor…';
    try { const r = await call('div', {div: {date: $('#dd', s).value, t: $('#dt', s).value, gross: $('#dg', s).value, wh: $('#dw', s).value, broker: $('#db', s).value, acct: $('#da', s).value}, rid: id}); toast(r.ok ? r.msg : r.err, 5000); if (r.ok) s.remove(); }
    catch (e) { toast((e.code ? e.code + ' — ' : '') + (FIX[e.code] || e.message), 6000); }
    finally { busy = false; b.disabled = false; b.textContent = lbl; }
  };
}
/* CSP: satır içi olay işleyicisi yok — tek tıklama dağıtıcısı */
document.addEventListener('click', e => {
  if (e.target.closest('a[href^="http"]')) return;   /* V18: satır içindeki dış bağlantı (Finviz) satırı açmaz */
  const a = e.target.closest('[data-act]'), g = e.target.closest('[data-go]');
  if (g && !(a && g.contains(a))) { location.hash = g.dataset.go; return; }   /* V17.4: satırdaki 💬 düğmesi satırı açmaz */
  if (!a) return; const d = a.dataset;
  ({pnrf: () => pnRefresh(), flt: () => fltAct(d), topmore: () => { TOPN += 25; route(); }, topsort: () => { LS.set('topSort', d.v); TOPN = 25; route(); },
    tvai: () => tvAct('tvai', d.d), tvsend: () => tvAct('tvsend', d.d), tvhide: () => tvAct('tvhide', d.d, d.base), tvold: () => tvAct('tvold', '', d.base, d.m), tvchip: () => { a.classList.toggle('on'); a.style.background = a.classList.contains('on') ? 'var(--acc,#4a8cff)' : ''; a.style.color = a.classList.contains('on') ? '#fff' : ''; }, tvfapply: () => tvFapply(d.m), aix: () => aiSheet(d.k, d.s, d.t), aixgo: () => aixGo(d.key, d.u, d.in === '1'), aixcopy: () => aixCopy(d.key), pxack: () => pxAck(d.k), undo: () => undoChg(d.id), gem: () => gemini(d.t), ai: () => askAI([d.t]), watch: () => watchAdd(d.t), upd: () => upd(d.k), devdel: () => devDel(d.id), trade: tradeSheet, div: divSheet, theme: () => { theme(d.v); route(); }, retry: () => { load.force = true; route(); }, diag: () => showDiag(route), refresh: () => { load.force = true; route(); }}[d.act] || (() => {}))();
});
/* V16.5: Telegram betiği önce yüklenir (yalnız Telegram içinde), sonra uygulama açılır. */
loadTG().then(t => {
  TG = t;
  theme(LS.get('theme') || (TG && TG.colorScheme === 'light' ? 'light' : 'dark'));
  if ('serviceWorker' in navigator && !TG) navigator.serviceWorker.register('sw.js').catch(() => {});
  boot();
});
