/* Riprese reel · app per il telefono. Dati dal foglio tramite Apps Script, funziona anche senza rete. */
{
const VERSIONE = 3;
const K = { cfg: 'rr_cfg', data: 'rr_data', queue: 'rr_queue', ui: 'rr_ui', times: 'rr_times' };
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = id => document.getElementById(id);

let cfg = load(K.cfg, null);          // {url, key}
let base = load(K.data, null);        // ultima lista arrivata dal foglio
let queue = load(K.queue, []);        // modifiche ancora da inviare
let times = load(K.times, {});        // id ripresa → quando l'hai segnata
const S = Object.assign({ sel: [], tab: 'todo', open: {} }, load(K.ui, {}));
const saveUI = () => store(K.ui, S);
let net = { state: 'idle', msg: '' };

// ---------- movimenti ----------
const MOV = [
  { k: 'frusta', re: /frusta/, n: 'Frusta', d: 'Scatto rapido di lato, poi fermo sul soggetto.' },
  { k: 'orbita', re: /orbit/, n: 'Orbita', d: 'Giri attorno al soggetto tenendolo al centro.' },
  { k: 'selfie', re: /selfie/, n: 'Selfie', d: "Camera frontale sull'Osmo, braccio disteso." },
  { k: 'pull', re: /pull-out|arretr/, n: 'Pull-out', d: 'Arretri piano allontanandoti dal soggetto.' },
  { k: 'push', re: /push-in|zoom/, n: 'Push-in', d: 'Avanzi piano verso il soggetto, senza zoom digitale.' },
  { k: 'cammina', re: /cammin|follow|salendo|in avanti/, n: 'Camminata', d: 'Passo regolare, gimbal in follow.' },
  { k: 'carrello', re: /carrell(?!o in avanti)/, n: 'Carrello laterale', d: 'Scorri di lato, parallelo al soggetto.' },
  { k: 'tilt', re: /tilt|scende/, n: 'Tilt', d: 'Ruoti la camera in verticale, piedi fermi.' },
  { k: 'fermo', re: /ferm|treppiede|timelapse/, n: 'Fermo', d: 'Camera immobile per tutta la presa.' }];
const movsOf = t => { const s = (t || '').toLowerCase(), f = []; for (const m of MOV) { const i = s.search(m.re); if (i >= 0) f.push([i, m]); } return f.sort((a, b) => a[0] - b[0]).map(x => x[1]); };

const temple = (x, y) => `<g fill="currentColor" opacity=".55"><path d="M${x - 22} ${y - 20}h44l-22-10z"/><rect x="${x - 20}" y="${y - 19}" width="40" height="3"/>${[0, 1, 2, 3, 4].map(i => `<rect x="${x - 18 + i * 8}" y="${y - 15}" width="4" height="17"/>`).join('')}<rect x="${x - 22}" y="${y + 2}" width="44" height="3"/></g>`;
const E = '0.42 0 0.58 1', rep = ' repeatCount="indefinite"';
const blink = `<animate attributeName="opacity" values="1;.1;1" dur="1.2s" calcMode="discrete"${rep}/>`;
const tr = (v, t, d, sp) => `<animateTransform attributeName="transform" type="translate" values="${v}" keyTimes="${t}" dur="${d}s"${rep}${sp ? ` calcMode="spline" keySplines="${sp}"` : ''}/>`;
const sc = (v, t, d) => `<animateTransform attributeName="transform" type="scale" values="${v}" keyTimes="${t}" dur="${d}s"${rep}/>`;
const frame = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="none" stroke="var(--blue)" stroke-width="2.5"/><circle cx="${x + 7}" cy="${y + 7}" r="2.6" fill="var(--rec)">${blink}</circle>`;
const vfScale = (x, y, w, h, v) => { const cx = x + w / 2, cy = y + h / 2; return `<g transform="translate(${cx} ${cy})"><g>${sc(v, '0;.15;.7;1', 3)}<g transform="translate(${-cx} ${-cy})">${frame(x, y, w, h)}</g></g></g>`; };
const vfMove = (x, y, w, h, anim) => `<g>${anim}${frame(x, y, w, h)}</g>`;
const ART = {
  push: () => temple(60, 50) + vfScale(38, 24, 44, 34, '1.3;1.3;.62;.62'),
  pull: () => temple(60, 50) + vfScale(38, 24, 44, 34, '.62;.62;1.3;1.3'),
  carrello: () => temple(40, 50) + temple(84, 50) + `<path d="M18 72h84" stroke="var(--mute)" stroke-dasharray="3 4"/>` + vfMove(40, 22, 40, 36, tr('-26 0;26 0;-26 0', '0;.5;1', 6.4, `${E};${E}`)),
  tilt: () => `<g fill="currentColor" opacity=".55"><rect x="54" y="10" width="12" height="62" rx="2"/><rect x="48" y="6" width="24" height="5"/><rect x="48" y="70" width="24" height="4"/></g>` + vfMove(36, 24, 48, 32, tr('0 -16;0 16;0 -16', '0;.5;1', 6.4, `${E};${E}`)),
  frusta: () => temple(90, 50) + `<g stroke="var(--blue)" stroke-width="2" opacity="0"><animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="0;.44;.48;.54;.58;1" dur="2.4s"${rep}/><path d="M30 30h40M26 40h48M30 50h40"/></g>` + vfMove(46, 22, 40, 36, tr('-30 0;-30 0;30 0;30 0', '0;.45;.55;1', 2.4)),
  orbita: () => `<circle cx="60" cy="40" r="28" fill="none" stroke="var(--mute)" stroke-dasharray="3 4"/><rect x="52" y="32" width="16" height="16" rx="3" fill="currentColor" opacity=".55"/><g><animateTransform attributeName="transform" type="rotate" from="0 60 40" to="360 60 40" dur="5s"${rep}/><rect x="54" y="4" width="12" height="9" rx="2" fill="var(--blue)"/><path d="M60 13l-5 8h10z" fill="var(--blue)" opacity=".5"/></g>`,
  cammina: () => temple(98, 50) + `<path d="M8 56h104" stroke="var(--mute)" stroke-dasharray="3 4"/><g>${tr('-44 0;-22 -3;0 0;22 -3;44 0', '0;.25;.5;.75;1', 3)}<rect x="50" y="26" width="9" height="15" rx="2" fill="var(--blue)"/><path d="M54.5 41v12" stroke="var(--blue)" stroke-width="3"/><circle cx="54.5" cy="31" r="1.6" fill="var(--rec)">${blink}</circle></g>`,
  selfie: () => `<g fill="currentColor" opacity=".55"><circle cx="60" cy="34" r="12"/><path d="M36 74c2-16 12-22 24-22s22 6 24 22z"/></g>` + vfMove(38, 14, 44, 50, tr('0 0;3 -3;0 0', '0;.5;1', 4.8, `${E};${E}`)),
  fermo: () => temple(60, 50) + frame(38, 22, 44, 36)
};
const art = k => `<svg viewBox="0 0 120 80" style="color:var(--ink)" aria-hidden="true">${ART[k]()}</svg>`;

// ---------- date di uscita → ordine ----------
const MESI = { gen: 1, feb: 2, mar: 3, apr: 4, mag: 5, giu: 6, lug: 7, ago: 8, set: 9, ott: 10, nov: 11, dic: 12 };
const p2 = n => String(n).padStart(2, '0');
function ordine(code, u) {
  const iso = (base && base.uscite && base.uscite[code]) || '';
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso;
  const s = (u || '').toLowerCase();
  if (/appena/.test(s)) return '0';
  if (code === 'L') return '9998';
  const m = s.match(/(\d{1,2})(?:-\d{1,2})?\s*(gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic)\w*(?:\s+(\d{4}))?/);
  const oggi = new Date();
  const anno = (mm, dd) => { let y = oggi.getFullYear(); if (new Date(y, mm - 1, dd) < new Date(oggi - 60 * 864e5)) y++; return y; };
  if (m) { const mm = MESI[m[2]], dd = +m[1]; return `${m[3] || anno(mm, dd)}-${p2(mm)}-${p2(dd)}`; }
  const mese = s.match(/(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)/);
  if (mese) { const mm = MESI[mese[1].slice(0, 3)]; return `${anno(mm, 28)}-${p2(mm)}-28`; }
  return '9999';
}

// ---------- dati: lista del foglio + modifiche in coda ----------
const isTrue = v => /^(true|vero)$/i.test(String(v));
const isNo = v => v === '—' || v === '-' || v === '';
const isFatto = s => /^fatt[oa]/i.test(s || '');
const isTodo = s => /^(da fare|da rifare|da girare)/i.test(s || '') && !/preparo io|prepara claude/i.test(s || '');
const CAMPI = [['L', 'Larga'], ['M', 'Media'], ['D', 'Dettaglio']];
const CK = { Larga: 'L', Media: 'M', Dettaglio: 'D' };

function applyOp(rows, op) {
  if (op.op === 'extra') {
    const r = { row: null, local: op.id, reel: op.reel, uscita: op.uscita, tipo: 'Extra', file: '', cosa: op.cosa, img: '', mov: op.mov, sec: '', L: '—', M: '—', D: '—', note: "Dall'app" + (op.note ? ': ' + op.note : ''), stato: 'Fatta' };
    if (op.campo) r[CK[op.campo]] = 'TRUE';
    rows.push(r); return;
  }
  const r = rows.find(x => x.row === op.row && x.file === op.file) || rows.find(x => op.file && x.file === op.file);
  if (!r) return;
  const campi = CAMPI.map(c => c[0]).filter(k => !isNo(r[k]));
  const eraFatto = isFatto(r.stato);
  if (!op.done && eraFatto) campi.forEach(k => { r[k] = 'TRUE'; });
  if (op.campo && campi.includes(CK[op.campo])) r[CK[op.campo]] = op.done ? 'TRUE' : 'FALSE';
  const tutti = op.campo ? campi.every(k => isTrue(r[k])) : op.done;
  if (op.done && tutti) r.stato = 'Fatta';
  if (!op.done && eraFatto) r.stato = 'Da fare';
}
function vista() {
  if (!base) return null;
  const rows = base.rows.map(r => ({ ...r }));
  for (const op of queue) applyOp(rows, op);
  return rows;
}

let ITEMS = [];
function build() {
  ITEMS = [];
  const rows = vista() || [];
  for (const r of rows) {
    if (!['Ripresa', 'Libreria', 'Camera', 'Extra'].includes(r.tipo)) continue;
    if (!isTodo(r.stato) && !isFatto(r.stato)) continue;
    const code = r.reel === 'Libreria comune' ? 'L' : (r.reel || '').split(' · ')[0];
    const nome = (r.file || '').replace(/\.[a-z0-9]+$/i, '') || (code + '_extra');
    const fs = CAMPI.filter(([k]) => !isNo(r[k]));
    const list = fs.length ? fs.map(([k, n]) => [n, r[k]]) : [[null, isFatto(r.stato) ? 'TRUE' : 'FALSE']];
    for (const [campo, v] of list) {
      const id = (r.file || r.local || 'riga' + r.row) + '|' + (campo || '');
      ITEMS.push({ ...r, code, nome, id, campo, fatto: isFatto(r.stato) || isTrue(v), quando: times[id] || null });
    }
  }
}

// ---------- rete ----------
const timeout = ms => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
async function api(method, body) {
  const url = cfg.url + (method === 'GET' ? '?k=' + encodeURIComponent(cfg.key) : '');
  const res = await fetch(url, method === 'GET' ? { signal: timeout(25000) } :
    { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: timeout(45000) });
  const j = await res.json();
  if (j.error === 'chiave') throw new Error('chiave sbagliata');
  if (j.error) throw new Error(j.error);
  return j;
}
let busy = false, tentativi = 0, retryT = null;
const riprova = () => { clearTimeout(retryT); if (!queue.length) return; const d = [2, 5, 10, 20][Math.min(tentativi, 3)] * 1000; tentativi++; retryT = setTimeout(() => sync(false), d); };
async function sync(full) {
  if (!cfg || busy) return;
  if (!navigator.onLine) { net = { state: 'offline' }; render(); riprova(); return; }
  if (!full && !queue.length) return;
  busy = true; net = { state: 'busy' }; renderSync();
  try {
    if (queue.length) {
      const sent = queue.slice();
      const j = await api('POST', { k: cfg.key, ops: sent, withData: true });
      const okIds = new Set(j.results.filter(r => r.ok).map(r => r.id));
      const bad = j.results.filter(r => !r.ok);
      queue = queue.filter(op => !sent.some(s => s.id === op.id));
      store(K.queue, queue);
      if (bad.length) toast('Non salvata nel foglio: ' + bad.map(b => b.error).join(', '));
      if (j.data) { base = j.data; store(K.data, base); }
      if (!okIds.size && !j.data) throw new Error('risposta vuota');
    } else {
      base = await api('GET'); store(K.data, base);
    }
    net = { state: 'ok' }; tentativi = 0;
    prefetch();
  } catch (e) {
    net = e.name === 'AbortError' ? { state: 'error', msg: 'il foglio non risponde' } :
      e instanceof TypeError ? { state: navigator.onLine ? 'error' : 'offline', msg: 'rete non raggiungibile' } :
      { state: 'error', msg: e.message };
    riprova();
  } finally { busy = false; render(); }
}
function enqueue(op) {
  op.id = op.op[0] + ':' + Date.now() + ':' + Math.random().toString(36).slice(2, 7);
  queue.push(op); store(K.queue, queue);
  setTimeout(() => sync(false), 300);
  return op.id;
}
function prefetch() {
  const urls = [...new Set(ITEMS.filter(i => !i.fatto && i.img).map(i => i.img))];
  if (urls.length && navigator.serviceWorker && navigator.serviceWorker.controller)
    navigator.serviceWorker.controller.postMessage({ type: 'prefetch', urls });
}

// ---------- disegno ----------
const ora = t => new Date(t).toLocaleString('it-IT', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const hm = t => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
function renderSync() {
  const el = $('sync'), t = $('synct');
  el.dataset.s = net.state === 'busy' ? 'busy' : queue.length ? (net.state === 'error' ? 'error' : 'pending') : net.state;
  const quando = base ? hm(base.loadedAt) : '';
  t.textContent = net.state === 'busy' ? 'Aggiorno…' :
    queue.length ? `${queue.length} da inviare` + (net.state === 'offline' ? ' · senza rete' : net.state === 'error' ? ' · ' + net.msg + ', riprovo' : '') :
    net.state === 'offline' ? (quando ? `Senza rete · lista delle ${quando}` : 'Senza rete') :
    net.state === 'error' ? 'Errore: ' + net.msg :
    quando ? `Aggiornata ${quando}` : '…';
}

function groups(list) {
  const g = {};
  for (const it of list) (g[it.code] ??= { code: it.code, reel: it.reel, uscita: it.uscita, items: [] }).items.push(it);
  return Object.values(g).sort((a, b) => ordine(a.code, a.uscita).localeCompare(ordine(b.code, b.uscita)) || a.code.localeCompare(b.code));
}
const titolo = g => g.code === 'L' ? 'Libreria comune' : g.reel.split(' · ').slice(1).join(' · ');
const usc = u => !u || u === '—' ? 'serve a più reel' : 'uscita: ' + u;
const sigla = it => it.nome.split('_').slice(0, 2).join('_');

function itemHTML(it) {
  const ms = movsOf(it.mov), op = S.open[it.id];
  const prima = (it.note || '').split(/(?<=\.)\s/)[0];
  return `<div class="it${op ? ' open' : ''}${it.fatto ? ' done' : ''}" data-id="${esc(it.id)}">
  <button class="ih" data-act="item" aria-expanded="${!!op}"><span class="n">${esc(sigla(it))}</span><span class="c">${esc(it.cosa)}</span>${it.campo ? `<span class="f ${it.campo}">${it.campo}</span>` : `<span class="f x">${esc(it.tipo)}</span>`}<svg class="chev" width="14" height="14" viewBox="0 0 14 14"><path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
  <div class="body">${op ? `
   ${it.img ? `<button class="prev" data-act="img" data-src="${esc(it.img)}" aria-label="Ingrandisci anteprima"><img src="${esc(it.img)}" alt="Anteprima: ${esc(it.cosa)}" referrerpolicy="no-referrer"></button>` : ''}
   <div class="facts"><div><small>Tipo</small><b>${esc(it.tipo)}</b></div><div><small>Campo</small><b>${esc(it.campo || '—')}</b></div><div><small>Secondi utili</small><b>${esc(it.sec || '—')}</b></div></div>
   ${it.mov && it.mov !== '—' ? `<div class="mov"><span class="lab">Movimento</span>${ms.length ? `<div class="movs">${ms.map(m => `<div class="mv">${art(m.k)}<b>${m.n}</b><span>${m.d}</span></div>`).join('')}</div>` : ''}${ms.length === 1 && ms[0].n.toLowerCase() === it.mov.toLowerCase() ? '' : `<p class="orig">${esc(it.mov)}</p>`}</div>` : ''}
   <p class="file">${esc(it.file || 'nome dato a casa')}</p>
   ${it.note ? `<details><summary><span class="lab">Note</span><span class="one">${esc(prima.length > 70 ? prima.slice(0, 68) + '…' : prima)}</span></summary><p>${esc(it.note)}</p></details>` : ''}
   ${it.fatto ? `<p class="when">${it.quando ? 'Fatta ' + ora(it.quando) : 'Fatta (dal foglio)'}</p><button class="back" data-act="undo">Rimetti da fare</button>` : `<button class="go" data-act="done"><i></i>Fatta</button>`}
  ` : ''}</div></div>`;
}

function render() {
  renderSync();
  const setup = !cfg;
  $('setup').hidden = !setup;
  document.body.classList.toggle('nosetup', !setup);
  if (setup) { $('main').innerHTML = ''; $('pick').innerHTML = ''; $('sum').textContent = 'Da collegare al foglio'; return; }
  if (!base) { $('main').innerHTML = `<p class="empty">${net.state === 'offline' ? 'Serve la rete per scaricare la lista la prima volta.' : 'Scarico la lista…'}</p>`; return; }
  build();
  const todo = ITEMS.filter(i => !i.fatto), oggi = new Date().toDateString();
  const fatteOggi = Object.values(times).filter(t => new Date(t).toDateString() === oggi).length;
  $('sum').textContent = `${todo.length} riprese da fare · ${fatteOggi} fatte oggi`;
  $('t-todo').setAttribute('aria-selected', S.tab === 'todo'); $('t-done').setAttribute('aria-selected', S.tab === 'done');
  const gt = groups(todo);
  S.sel = S.sel.filter(c => gt.some(g => g.code === c));
  $('pick').innerHTML = `<button class="chip" data-act="all" aria-pressed="${!S.sel.length}"><b>Tutti</b><small>${gt.length} reel</small></button>` +
    gt.map(g => `<button class="chip rc" data-act="sel" data-code="${esc(g.code)}" aria-pressed="${S.sel.includes(g.code)}"><b>${esc(g.code === 'L' ? 'Libreria' : g.code)}</b><span class="ct">${esc(g.code === 'L' ? 'riprese comuni a più reel' : titolo(g))}</span><small>${g.items.length} da fare${g.uscita && g.uscita !== '—' ? ' · ' + esc(g.uscita) : ''}</small></button>`).join('');
  const list = ITEMS.filter(i => S.tab === 'todo' ? !i.fatto : i.fatto);
  let gs = groups(list);
  if (S.sel.length) gs = gs.filter(g => S.sel.includes(g.code));
  if (!gs.length) { $('main').innerHTML = `<p class="empty">${S.tab === 'todo' ? 'Niente da girare qui.' : 'Ancora nessuna ripresa fatta.'}</p>`; return; }
  $('main').innerHTML = (S.sel.length ? '' : `<p class="hint">Tocca un reel qui sopra per vedere solo quello che giri oggi.</p>`) + gs.map(g => {
    const mine = ITEMS.filter(i => i.code === g.code && i.tipo !== 'Extra'), fat = mine.filter(i => i.fatto).length;
    const op = S.open['g:' + g.code] ?? S.sel.includes(g.code);
    return `<section class="grp" data-code="${esc(g.code)}">
    <button class="gh" data-act="grp" aria-expanded="${op}"><span class="code">${esc(g.code)}</span><span class="gt">${esc(titolo(g))}</span><span class="cnt">${g.items.length}</span><span class="gd">${esc(usc(g.uscita))}</span></button>
    <div class="bar"><i style="width:${mine.length ? Math.round(fat / mine.length * 100) : 0}%"></i></div>
    ${op ? `<div class="items">${g.items.map(itemHTML).join('')}${S.tab === 'todo' ? `<button class="extra" data-act="extra">+ Ripresa extra per ${esc(g.code === 'L' ? 'la libreria' : g.code)}</button>` : ''}</div>` : ''}
    </section>`;
  }).join('') + `<p class="note">Versione ${VERSIONE}</p>`;
}

// ---------- azioni ----------
let last = null, tt;
function toast(msg, undo) { last = undo || null; $('tmsg').textContent = msg; $('tundo').hidden = !undo; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 5000); }
$('tundo').onclick = () => { if (last) { last(); last = null; render(); } $('toast').classList.remove('on'); };
$('t-todo').onclick = () => { S.tab = 'todo'; saveUI(); render(); scrollTo(0, 0); };
$('t-done').onclick = () => { S.tab = 'done'; saveUI(); render(); scrollTo(0, 0); };
$('sync').onclick = () => { tentativi = 0; sync(true); };

function segna(it, done) {
  const id = enqueue({ op: 'done', row: it.row, file: it.file, campo: it.campo, done });
  const prev = times[it.id];
  if (done) times[it.id] = Date.now(); else delete times[it.id];
  store(K.times, times);
  return () => {
    const i = queue.findIndex(o => o.id === id);
    if (i >= 0) { queue.splice(i, 1); store(K.queue, queue); }
    else enqueue({ op: 'done', row: it.row, file: it.file, campo: it.campo, done: !done });
    if (prev) times[it.id] = prev; else delete times[it.id];
    store(K.times, times);
    if (done) S.open[it.id] = true;
  };
}

let xgroup = null;
document.body.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, el = b.closest('.it'), id = el?.dataset.id, g = b.closest('.grp')?.dataset.code;
  const it = id && ITEMS.find(i => i.id === id);
  if (a === 'all') S.sel = [];
  else if (a === 'sel') { const c = b.dataset.code; S.sel = S.sel.includes(c) ? S.sel.filter(x => x !== c) : [...S.sel, c]; }
  else if (a === 'grp') { const k = 'g:' + g; S.open[k] = !(S.open[k] ?? S.sel.includes(g)); }
  else if (a === 'item') S.open[id] = !S.open[id];
  else if (a === 'img') { $('lbimg').src = b.dataset.src; $('lb').classList.add('on'); return; }
  else if (a === 'done') {
    delete S.open[id];
    const undo = segna(it, true);
    const resto = ITEMS.filter(i => i.row === it.row && i.file === it.file && i.id !== id && !i.fatto).length;
    toast(`${sigla(it)}${it.campo ? ' · ' + it.campo : ''} fatta${resto ? ` (ne manca${resto > 1 ? 'no' : ''} ${resto})` : ''}`, undo);
  }
  else if (a === 'undo') {
    if (it.local) { queue = queue.filter(o => o.id !== it.local); store(K.queue, queue); toast('Extra tolta'); }
    else toast('Rimessa da fare', segna(it, false));
  }
  else if (a === 'extra') { xgroup = ITEMS.find(i => i.code === g); $('xtitle').textContent = 'Ripresa extra · ' + (g === 'L' ? 'Libreria' : g); $('sheet').classList.add('on'); setTimeout(() => $('xcosa').focus(), 50); return; }
  saveUI(); render();
});
$('lb').onclick = () => $('lb').classList.remove('on');
$('xmov').innerHTML = '<option value="">—</option>' + MOV.map(m => `<option>${m.n}</option>`).join('');
const closeX = () => { $('sheet').classList.remove('on'); $('xform').reset(); };
$('xno').onclick = closeX;
$('sheet').onclick = e => { if (e.target.id === 'sheet') closeX(); };
$('xform').onsubmit = e => {
  e.preventDefault();
  const campo = document.querySelector('input[name=xcampo]:checked')?.value || null;
  const id = enqueue({ op: 'extra', reel: xgroup.reel, uscita: xgroup.uscita, cosa: $('xcosa').value.trim(), campo, mov: $('xmov').value, note: $('xnote').value.trim() });
  times[id + '|' + (campo || '')] = Date.now(); store(K.times, times);
  closeX(); render(); toast('Extra salvata tra le fatte');
};

// configurazione: "https://script.google.com/macros/s/…/exec#CHIAVE"
$('sform').onsubmit = e => {
  e.preventDefault();
  const v = $('scode').value.trim().replace(/\s+/g, '');
  const m = v.match(/^(https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec)#([\w-]{16,})$/);
  if (!m) { $('serr').textContent = 'Il codice non sembra giusto: deve iniziare con https://script.google.com/macros/s/ e contenere # seguito dalla chiave.'; $('serr').hidden = false; return; }
  cfg = { url: m[1], key: m[2] }; store(K.cfg, cfg); $('serr').hidden = true;
  render(); sync(true);
};

// ---------- avvio ----------
if ('serviceWorker' in navigator) {
  // quando si attiva una versione nuova dell'app, ricarica una volta così la vedi subito
  const giaControllata = !!navigator.serviceWorker.controller;
  let ricaricata = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!giaControllata || ricaricata) return;
    ricaricata = true; location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
}
addEventListener('online', () => setTimeout(() => sync(true), 1500));
addEventListener('offline', () => { net = { state: 'offline' }; renderSync(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const vecchia = !base || Date.now() - new Date(base.loadedAt) > 120000;
  sync(vecchia);
});
setInterval(() => sync(false), 30000);
render();
sync(true);
}
