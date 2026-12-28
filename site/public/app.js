import { SHAPES, PICK } from './icons.js';
import { CATS, LISTS, COLORS } from './data.js';

const DEMO = document.documentElement.hasAttribute('data-demo');
const FRAMED = document.documentElement.hasAttribute('data-framed'); // inside the preview's phone
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${SHAPES[n] || SHAPES.package}</svg>`;
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(36).padStart(2, '0')).join('');
const color = (c) => (COLORS.includes(c) ? c : 'white');
const HOUR = 3600e3;
const app = $('#app'), nav = $('#nav'), sheet = $('#sheet'), toastEl = $('#toast');
const MARK = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M17 12V8a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v4" fill="none" stroke="#000" stroke-width="4"/><path d="M4 18a8 8 0 0 1 8-8h24a8 8 0 0 1 8 8v8H4z" fill="#ff6d1f"/><path d="M4 26a6 6 0 0 1 6-6h28a6 6 0 0 1 6 6v8H4z" fill="#dcaeee"/><path d="M4 36a6 6 0 0 1 6-6h28a6 6 0 0 1 6 6v0a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8z" fill="#000"/></svg>';

/* ---------- saved data: small records that sync one by one ---------- */
const KEY = DEMO ? 'tp-demo' : 'tp';
let S = { rec: {}, dirty: {}, rev: 0, in: false, me: null };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const get = (k) => S.rec[k]?.v || null;
const all = (kind) => Object.entries(S.rec).filter(([k, r]) => k.startsWith(kind + ':') && r.v).map(([id, r]) => ({ id, ...r.v }));
function put(k, v) {
  const t = Math.max(Date.now(), (S.rec[k]?.t || 0) + 1);
  S.rec[k] = { v, t };
  S.dirty[k] = t;
  save(); queueSync();
}
const patch = (k, p) => get(k) && put(k, { ...get(k), ...p });
const itemsOf = (p) => all('item').filter((i) => i.p === p).sort((a, b) => a.o - b.o);
const catsOf = (p) => (get(p)?.cats || []).filter(get);
// Runs fn, and gives back a function that puts every record it touched back as it was.
function undoable(keys, fn) {
  const old = keys.map((k) => [k, get(k)]);
  fn();
  return () => { old.forEach(([k, v]) => put(k, v)); render(); };
}

/* ---------- sync ---------- */
let syncT, syncing = false, online = navigator.onLine !== false;
async function api(path, body) {
  const r = await fetch('/api/' + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong. Try again.'), { status: r.status });
  return d;
}
function queueSync(ms = 700) { if (!DEMO && S.in) { clearTimeout(syncT); syncT = setTimeout(sync, ms); } }
async function sync() {
  if (DEMO || !S.in) return;
  if (syncing) return queueSync();
  syncing = true;
  const sent = Object.entries(S.dirty).slice(0, 400);
  try {
    const d = await api('sync', { since: S.rev, changes: sent.map(([k, t]) => ({ k, t, v: S.rec[k].v })) });
    for (const [k, t] of sent) if (S.dirty[k] === t) delete S.dirty[k];
    let changed = false;
    for (const r of d.records) {
      if (S.dirty[r.k]) continue;
      if (JSON.stringify(S.rec[r.k]?.v ?? null) !== JSON.stringify(r.v)) changed = true;
      S.rec[r.k] = { v: r.v, t: r.t };
    }
    S.rev = d.rev; save(); setOnline(true);
    if (changed) renderSoon();
    if (Object.keys(S.dirty).length) queueSync(200);
  } catch (e) {
    if (e.status === 401) { S.in = false; save(); boot(); } else setOnline(false);
  }
  syncing = false;
}
function setOnline(v) { if (v !== online) { online = v; const el = $('#state'); if (el) el.innerHTML = stateHtml(); } }
const stateHtml = () => (DEMO ? (FRAMED ? '' : `<button class="pill mob" data-act="mobile">${icon('smartphone')}Mobile view</button>`) : online ? '' : icon('cloud-off') + 'Offline, saved here');
let pending = false;
function renderSoon() { // never redraw under someone's typing
  if (sheet.open || document.activeElement?.matches('.add input')) pending = true; else render();
}
setInterval(() => { if (!document.hidden) { sync(); tick(); } }, 15000);
addEventListener('online', sync);
addEventListener('offline', () => setOnline(false));
document.addEventListener('visibilitychange', () => { if (!document.hidden) { sync(); renderSoon(); } });

/* ---------- words ---------- */
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const when = (t) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
function leaves(t) {
  const m = Math.round((t - Date.now()) / 60000);
  if (m < 1) return m > -5 ? 'Time to leave' : 'You have left home';
  if (m < 60) return `Leaving in ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `Leaving in ${h} h ${m % 60} min`;
  return `Leaving in ${plural(Math.floor(h / 24), 'day')}${h < 96 && h % 24 ? ` ${h % 24} h` : ''}`;
}
const isPast = (t) => t.leave && t.leave < Date.now() - 24 * HOUR;
const span = (m) => { const [n, w] = m % 1440 === 0 ? [m / 1440, 'day'] : m % 60 === 0 ? [m / 60, 'hour'] : [m, 'minute']; return plural(n, w); };
const reminders = () => [...(get('set:remind')?.mins || [720, 60])].sort((a, b) => b - a);
const setReminders = (mins) => put('set:remind', { mins: [...new Set(mins)] });
const joined = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0] || '');
function parseItem(s) { // "Socks x5" becomes Socks, quantity 5
  const m = /^(.+?)\s+[x×]\s?(\d{1,2})$/i.exec(s.trim());
  return m && +m[2] ? { n: m[1].trim().slice(0, 80), q: +m[2] } : { n: s.trim().slice(0, 80), q: 1 };
}

/* ---------- pieces ---------- */
function barHtml(id) {
  const items = itemsOf(id), done = items.filter((i) => i.d).length;
  const segs = catsOf(id).map((c) => {
    const its = items.filter((i) => i.c === c); if (!its.length) return '';
    const col = color(get(c).color);
    return `<i style="flex:${its.length};--s:var(--${col === 'ink' ? 'white' : col});--p:${(its.filter((i) => i.d).length / its.length) * 100}%"></i>`;
  }).join('');
  return `<div class="n"><span>${items.length && done === items.length ? 'Everything is packed' : `${done} of ${items.length} packed`}</span><span>${items.length ? Math.round((done / items.length) * 100) : 0}%</span></div><div class="segs" aria-hidden="true">${segs}</div>`;
}
const topHtml = (inner) => `<div class="top">${inner}<span class="state" id="state">${stateHtml()}</span></div>`;
const brandTop = () => topHtml(`<div class="brand">${MARK}Travel Packers</div>`);

function homeHtml() {
  const trips = all('trip').sort((a, b) => a.leave - b.leave);
  const next = trips.filter((t) => !isPast(t)), past = trips.filter(isPast).reverse(), lists = all('list').sort((a, b) => a.o - b.o);
  const t = next[0];
  const hero = t ? `<article class="tag fill c-${color(t.color)}">
      <span class="hole"></span>
      <h1>${esc(t.name)}</h1><p class="when">${when(t.leave)}</p><p class="left" data-leaves="${t.leave}">${leaves(t.leave)}</p>
      <div class="bar">${barHtml(t.id)}</div>
      <div class="foot"><button class="btn" data-go="${t.id}">${itemsOf(t.id).some((i) => i.d) ? 'Keep packing' : 'Start packing'}</button><button class="round" data-act="trip-edit" data-id="${t.id}" aria-label="Edit trip">${icon('pencil')}</button></div>
    </article>` : `<div class="empty"><h1>Where to next?</h1><p>Pick one of your lists and it comes back fully unticked, ready to pack.</p><button class="btn" data-act="trip-new">${icon('plus')}Start a trip</button></div>`;
  const row = (x, again) => `<div class="row"><button class="open" data-go="${x.id}" aria-label="Open ${esc(x.name)}"></button><span class="dot fill c-${color(x.color)}">${icon(x.icon)}</span><span class="t"><b>${esc(x.name)}</b><small>${again ? when(x.leave).replace(/,? \d\d:\d\d$/, '') : leaves(x.leave)}</small></span>${again ? `<button class="btn quiet" data-act="again" data-id="${x.id}">Pack again</button>` : ''}</div>`;
  return `${brandTop()}<div class="home"><div>${hero}
    ${next.length > 1 ? `<div style="margin-top:30px"><h2>After that</h2>${next.slice(1).map((x) => row(x)).join('')}</div>` : ''}
    ${past.length ? `<div style="margin-top:30px"><h2>Past trips</h2>${past.slice(0, 12).map((x) => row(x, 1)).join('')}</div>` : ''}</div>
    <section><div class="sec-head"><h2>Your lists</h2></div><div class="lists">${lists.map((l) => `<div class="list fill c-${color(l.color)}"><button class="open" data-go="${l.id}" aria-label="Edit ${esc(l.name)} list"></button><span class="ic">${icon(l.icon)}</span><h3>${esc(l.name)}</h3><p>${plural(itemsOf(l.id).length, 'item')}</p><button class="btn go" data-act="trip-new" data-from="${l.id}" aria-label="Pack with ${esc(l.name)}">Pack</button></div>`).join('')}
      <button class="list new" data-act="list-new"><span class="ic">${icon('plus')}</span><h3>New list</h3></button></div></section></div>`;
}

let openCat = {}, onlyLeft = false;
function packHtml(p, c, isTrip, multi) {
  const cat = get(c), its = itemsOf(p).filter((i) => i.c === c), done = its.filter((i) => i.d).length, on = multi || openCat[p] === c;
  const shown = isTrip && onlyLeft ? its.filter((i) => !i.d) : its;
  return `<section class="pack fill c-${color(cat.color)} ${on ? 'on' : ''}" data-cat="${c}">
    <div class="head"><${multi ? 'div' : `button aria-expanded="${on}" data-act="fold"`} class="tog"><span class="ic">${icon(cat.icon)}</span><h2>${esc(cat.name)}</h2><span class="count">${isTrip ? `${done}/${its.length}` : its.length}</span></${multi ? 'div' : 'button'}>
    <button class="more" data-act="cat-menu" aria-label="${esc(cat.name)} options">${icon('ellipsis')}</button></div>
    <div class="body"><div class="in"><div class="items">${shown.map((i) => isTrip
      ? `<div class="item ${i.d ? 'd' : ''}" data-item="${i.id}"><button class="chk" role="checkbox" aria-checked="${!!i.d}" data-act="tick"><span class="box">${icon('check')}</span><span class="nm">${esc(i.n)}</span>${i.q > 1 ? `<span class="q">× ${+i.q}</span>` : ''}</button><button class="ed" data-act="item-edit" aria-label="Edit ${esc(i.n)}">${icon('ellipsis')}</button></div>`
      : `<div class="item plain" data-item="${i.id}"><button class="chk" data-act="item-edit"><span class="nm">${esc(i.n)}</span>${i.q > 1 ? `<span class="q">× ${+i.q}</span>` : ''}</button><button class="ed" data-act="item-edit" aria-label="Edit ${esc(i.n)}">${icon('pencil')}</button></div>`).join('')}
      <form class="add" data-act="add"><input name="n" maxlength="90" autocomplete="off" enterkeyhint="done" placeholder="${its.length ? 'Add an item' : 'Add an item, like Socks x5'}" aria-label="Add an item to ${esc(cat.name)}"><button aria-label="Add">${icon('plus')}</button></form></div></div></div></section>`;
}
const colCount = () => (innerWidth >= 1080 ? 3 : innerWidth >= 760 ? 2 : 1);
function pageHtml(id) {
  const x = get(id), isTrip = id.startsWith('trip:'), n = colCount(), cats = catsOf(id);
  if (n === 1 && openCat[id] === undefined) openCat[id] = cats.find((c) => itemsOf(id).some((i) => i.c === c && !i.d)) || cats[0];
  const cols = Array.from({ length: n }, () => ({ h: 0, html: '' }));
  for (const c of cats) { // fill the shortest column so the cards pack tightly
    const col = cols.reduce((a, b) => (b.h < a.h ? b : a));
    col.h += 3 + itemsOf(id).filter((i) => i.c === c).length;
    col.html += packHtml(id, c, isTrip, n > 1);
  }
  return `${topHtml(`<button class="round" data-go="" aria-label="Back">${icon('chevron-left')}</button><span style="flex:1"></span>`)}
    <div class="page-head"><div><h1>${esc(x.name)}</h1><div class="meta">${isTrip
      ? `<button class="pill" data-act="trip-edit" data-id="${id}">${icon('calendar-clock')}<span>${when(x.leave)}</span></button><button class="pill" data-act="only" aria-pressed="${onlyLeft}">Left to pack</button><button class="pill" data-act="uncheck">${icon('rotate-ccw')}Untick all</button>`
      : `<button class="pill" data-act="list-edit" data-id="${id}">${icon('pencil')}Edit list</button><button class="pill" aria-pressed="true" data-act="trip-new" data-from="${id}">Pack this list</button>`}</div></div>
      ${isTrip ? `<div class="bar" id="bar">${barHtml(id)}</div>` : ''}</div>
    <div class="cols">${cols.filter((c) => c.html).map((c) => `<div class="col">${c.html}</div>`).join('')}</div>
    ${cats.length ? '' : '<div class="empty"><h2>No categories yet</h2><p>Add one to start filling this list.</p></div>'}
    <div class="after"><button class="btn light" data-act="cat-add">${icon('plus')}Add category</button></div>`;
}

/* ---------- reminders ---------- */
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let pushOn = false;
const currentSub = async () => (canPush() ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null);
const keyBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function turnOn() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return toast('Notifications are blocked. Allow them in this device’s settings.');
  const reg = await navigator.serviceWorker.ready, { key } = await api('push/key', {});
  await (await reg.pushManager.getSubscription())?.unsubscribe(); // always start clean for this account
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await api('push/subscribe', { sub: sub.toJSON() });
  pushOn = true; render();
  await api('push/test', {});
}
async function turnOff() {
  const sub = await currentSub();
  if (sub) { await api('push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
  pushOn = false;
}
function remindCard() {
  const intro = 'Get a notification before you leave home, with what is still unpacked.';
  if (DEMO) return `<div class="card fill c-lime"><h2>Departure reminders</h2><p>${intro} This works in your own installed copy, not in this preview.</p></div>`;
  if (isIOS && !standalone()) return `<div class="card fill c-lime"><h2>Get reminders on this iPhone</h2><p>iPhones only allow notifications from apps on the Home Screen.</p><ol><li>Tap the Share button in your browser</li><li>Choose Add to Home Screen</li><li>Open Travel Packers from its new icon and sign in</li><li>Come back to this page and turn reminders on</li></ol></div>`;
  if (!canPush()) return `<div class="card fill c-lime"><h2>Departure reminders</h2><p>This browser cannot show notifications. Open the app on your phone to turn them on there.</p></div>`;
  return `<div class="card fill c-lime"><h2>${pushOn ? 'Reminders are on here' : 'Departure reminders'}</h2><p>${intro}</p>${pushOn ? '<div class="opts"><button class="btn" data-act="push-test">Send a test</button><button class="btn light" data-act="push-off">Turn off</button></div>' : `<button class="btn" data-act="push-on">${icon('bell')}Turn on reminders</button>`}</div>`;
}
/* ---------- sharing the app (owner only) ---------- */
let people = DEMO ? { invite: 'sample', people: [{ id: 'a', name: 'You', owner: 1 }, { id: 'b', name: 'Mum' }, { id: 'c', name: 'Dimas' }] } : null;
const inviteUrl = () => (DEMO ? 'https://your-app-link/#join-sample' : `${location.origin}/#join-${people.invite}`);
async function loadPeople(path = 'people') { people = await api(path, {}); if (route() === 'options') renderSoon(); }
const peopleCard = () => `<div class="card"><h2>Share with friends and family</h2><p>Send them this link. Each person makes their own account, with their own private lists and reminders.${DEMO ? ' The names here are samples.' : ''}</p>
  ${people ? `<div class="opts"><button class="btn" data-act="invite">${icon('share')}Send invite link</button><button class="btn quiet" data-act="invite-new">${icon('rotate-ccw')}Replace link</button></div>
  <div class="ppl">${people.people.map((p) => `<div><b>${esc(p.name)}</b>${p.owner ? '<span class="soft">Owner</span>' : `<button class="round" data-act="person" data-id="${esc(p.id)}" aria-label="Options for ${esc(p.name)}">${icon('ellipsis')}</button>`}</div>`).join('')}</div>` : '<p class="soft">Connect to the internet to see your invite link.</p>'}</div>`;
async function sendLink(url, text) {
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { return await navigator.share({ title: 'Travel Packers', text, url }); } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('Link copied. Paste it in a message.'); }
  catch { openSheet('Copy this link', `<div class="f"><input readonly aria-label="Link" value="${esc(url)}"></div>`, () => {}); }
}
const demoOnly = () => toast('This works in your own copy, once it is online.');
function personSheet(id) {
  const p = people.people.find((x) => x.id === id); if (!p) return;
  openSheet(p.name, `<p>If ${esc(p.name)} forgot their password, send them a reset link. It works once, for 24 hours.</p><div class="acts"><button type="button" class="btn wide" data-act="person-reset" data-id="${esc(id)}">Get reset link</button><button type="button" class="btn warn wide" data-act="person-ask" data-id="${esc(id)}">Remove ${esc(p.name)}</button></div>`, () => {});
}

const settingsHtml = () => `${brandTop()}<h1 style="margin-bottom:22px">Settings</h1><div class="cards">${remindCard()}
  <div class="card"><h2>When to remind you</h2><p>${reminders().length ? 'Before you leave home, for every trip. Tap a time to change it.' : 'No reminders set. Add a time to get notified before you leave.'}</p><div class="opts">${reminders().map((m) => `<span class="chip"><button data-act="remind-edit" data-m="${m}">${icon('bell')}${span(m)}</button><button data-act="remind-del" data-m="${m}" aria-label="Remove ${span(m)}">${icon('x')}</button></span>`).join('')}${reminders().length < 8 ? `<button class="opt" data-act="remind-edit"><span style="background:#000;color:#fff">${icon('plus')}Add a time</span></button>` : ''}</div></div>
  <div class="card"><h2>Categories</h2><p>Change a name, icon or color here and it updates in every list.</p><div class="opts">${all('cat').sort((a, b) => a.o - b.o).map((c) => `<button class="opt" data-act="cat-edit" data-id="${c.id}"><span class="fill c-${color(c.color)}" ${c.color === 'white' ? 'style="background:var(--bg)"' : ''}>${icon(c.icon)}${esc(c.name)}</span></button>`).join('')}<button class="opt" data-act="cat-new"><span style="background:#000;color:#fff">${icon('plus')}New category</span></button></div></div>
  ${DEMO || S.me?.owner ? peopleCard() : ''}
  ${DEMO ? `<div class="card"><h2>Signing in</h2><p>The preview opens without a login. In the real app, everyone signs in with their own name and password.</p><div class="opts"><button class="btn quiet" data-act="see-login" data-kind="login">See the sign-in screen</button><button class="btn quiet" data-act="see-login" data-kind="join">See what friends get</button></div></div>` : `<div class="card"><h2>Signed in as ${esc(S.me?.name)}</h2><p>Only you can see your lists here. Changing your password signs out your other devices.</p><div class="opts"><button class="btn quiet" data-act="pass">Change password</button><button class="btn quiet" data-act="logout">${icon('log-out')}Sign out</button></div></div>`}</div>`;

/* ---------- drawing the screen ---------- */
const route = () => { const m = /^#(trip|list)-([\w-]+)$/.exec(location.hash); return m ? `${m[1]}:${m[2]}` : location.hash === '#options' ? 'options' : ''; };
let lastRoute = null;
function render() {
  if (!DEMO && !S.in) return;
  pending = false;
  const r = route(), id = r.includes(':') ? (get(r) ? r : '') : r, y = scrollY;
  const ae = document.activeElement, focusCat = ae?.matches?.('.add input') ? ae.closest('.pack').dataset.cat : null;
  app.innerHTML = id === 'options' ? settingsHtml() : id ? pageHtml(id) : homeHtml();
  nav.hidden = false;
  nav.innerHTML = `<button data-go="" ${id === '' ? 'aria-current="page"' : ''} aria-label="Trips and lists">${icon('luggage')}</button><button class="plus" data-act="trip-new">${icon('plus')}New trip</button><button data-go="options" ${id === 'options' ? 'aria-current="page"' : ''} aria-label="Settings">${icon('settings')}</button>`;
  if (lastRoute !== id) { scrollTo(0, 0); lastRoute = id; } else scrollTo(0, y);
  if (focusCat) $(`.pack[data-cat="${focusCat}"] .add input`)?.focus({ preventScroll: true });
}
const go = (id) => { const h = id ? '#' + id.replace(':', '-') : '#'; if (location.hash === h || (!id && !location.hash)) render(); else location.hash = h; };
addEventListener('hashchange', () => { if (sheet.open) sheet.close(); if (!DEMO && /^#(join|reset)-/.test(location.hash)) boot(); else render(); });
let cols0 = colCount();
addEventListener('resize', () => { if (colCount() !== cols0) { cols0 = colCount(); renderSoon(); } });
const tick = () => document.querySelectorAll('[data-leaves]').forEach((e) => (e.textContent = leaves(+e.dataset.leaves)));

let toastT;
function toast(msg, label, fn) {
  clearTimeout(toastT);
  toastEl.innerHTML = `<div><span>${esc(msg)}</span>${label ? `<button>${esc(label)}</button>` : ''}</div>`;
  if (label) $('button', toastEl).onclick = () => { toastEl.innerHTML = ''; fn(); };
  toastT = setTimeout(() => (toastEl.innerHTML = ''), label ? 6500 : 4000);
}

/* ---------- sheets ---------- */
function openSheet(title, body, onSubmit, wire) {
  sheet.innerHTML = `<form class="sheet" novalidate><header><h2 id="sheet-title">${esc(title)}</h2><button type="button" class="round" data-close aria-label="Close">${icon('x')}</button></header>${body}</form>`;
  const form = $('form', sheet);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.err', form); if (err) err.textContent = '';
    try { if ((await onSubmit(Object.fromEntries(new FormData(form)))) !== false) sheet.close(); } catch (x) { if (err) err.textContent = x.message; else toast(x.message); }
  };
  wire?.(form);
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });
sheet.addEventListener('close', () => { sheet.innerHTML = ''; if (pending) render(); });
const need = (v, msg) => { v = (v || '').trim(); if (!v) throw new Error(msg); return v; };
const ERR = '<p class="err" role="alert"></p>';
const nameField = (v, ph) => `<div class="f"><label for="f-name">Name</label><input id="f-name" name="name" maxlength="50" autocomplete="off" value="${esc(v)}" placeholder="${esc(ph)}"></div>`;
const lookFields = (ic, col) => `<fieldset class="f" style="border:0;padding:0;margin:0"><legend class="lb" style="padding:0;font-weight:650;margin-bottom:8px">Color</legend><div class="opts sw">${COLORS.map((c) => `<label class="opt"><input type="radio" name="color" value="${c}" aria-label="${c === 'ink' ? 'black' : c}" ${c === col ? 'checked' : ''}><span class="fill c-${c}"></span></label>`).join('')}</div></fieldset>
  <fieldset class="f" style="border:0;padding:0;margin:0"><legend class="lb" style="padding:0;font-weight:650;margin-bottom:8px">Icon</legend><div class="icons">${PICK.map((n) => `<label class="opt"><input type="radio" name="icon" value="${n}" aria-label="${n.replace(/-/g, ' ')}" ${n === ic ? 'checked' : ''}><span>${icon(n)}</span></label>`).join('')}</div></fieldset>`;

function tripSheet({ from, edit } = {}) {
  const t = edit && get(edit), lists = all('list').sort((a, b) => a.o - b.o), src = from && get(from);
  if (!edit && !from) from = lists[0]?.id || '';
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0);
  const again = src && from.startsWith('trip:'); let pick;
  openSheet(edit ? 'Edit trip' : again ? `Pack ${src.name} again` : 'New trip', `
    ${nameField(t?.name ?? (again ? src.name : ''), 'Bandung with friends')}
    ${edit || again ? '' : `<fieldset class="f" style="border:0;padding:0;margin:0"><legend class="lb" style="padding:0;font-weight:650;margin-bottom:8px">Start from</legend><div class="opts">${lists.map((l) => `<label class="opt"><input type="radio" name="from" value="${l.id}" ${l.id === from ? 'checked' : ''}><span class="fill c-${color(l.color)}">${icon(l.icon)}${esc(l.name)}</span></label>`).join('')}<label class="opt"><input type="radio" name="from" value="" ${from ? '' : 'checked'}><span>${icon('plus')}Empty</span></label></div></fieldset>`}
    <div class="f"><span class="lb">When do you leave home?</span><div id="f-leave"></div><p class="hint" id="f-hint" aria-live="polite"></p></div>${ERR}
    <div class="acts"><button class="btn wide">${edit ? 'Save changes' : 'Start packing'}</button>${edit ? `<button type="button" class="btn warn wide" data-act="trip-del" data-id="${edit}">Delete trip</button>` : ''}</div>`,
  (f) => {
    const leave = pick.value();
    if (!leave) throw new Error('Check the date and time. Try 31 Dec 2026 and 07:00.');
    if (edit) { patch(edit, { name: need(f.name, 'Give the trip a name.'), leave }); render(); return; }
    const srcId = again ? from : f.from, s = srcId ? get(srcId) : null, id = 'trip:' + uid();
    const name = f.name.trim() || s?.name; need(name, 'Give the trip a name.');
    put(id, { name, leave, list: again ? s.list : srcId || null, icon: s?.icon || 'luggage', color: s?.color || 'lilac', cats: s ? catsOf(srcId) : ['cat:docs', 'cat:apparel'].filter(get), at: Date.now() });
    if (s) itemsOf(srcId).forEach((i, n) => put('item:' + uid(), { p: id, c: i.c, n: i.n, q: i.q, d: 0, o: n + 1 }));
    onlyLeft = false; go(id);
  }, (form) => {
    const upd = () => {
      const t = pick.value(), up = reminders().map((m) => t - m * 60000).filter((x) => x > Date.now());
      $('#f-hint', form).textContent = !t ? 'Type it like 31 Dec 2026 and 07:00.' : t < Date.now() ? 'This time has already passed.' : up.length ? `Reminders: ${joined(up.map(when))}${DEMO || pushOn ? '' : '. Turn them on for this device in Settings.'}` : reminders().length ? 'Too close for a reminder.' : 'No reminders set. You can add them in Settings.';
    };
    pick = whenPicker($('#f-leave', form), t?.leave || +d, upd); upd();
  });
}
function remindSheet(old) {
  const [n, u] = !old ? [3, 60] : old % 1440 === 0 ? [old / 1440, 1440] : old % 60 === 0 ? [old / 60, 60] : [old, 1];
  const ready = [15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080].filter((m) => m === old || !reminders().includes(m));
  openSheet(old ? 'Change reminder' : 'Add a reminder', `<div class="f"><span class="lb">Before you leave home</span><div class="opts">${ready.map((m) => `<button type="button" class="opt" data-min="${m}"><span ${m === old ? 'class="fill c-lime"' : ''}>${m === 10080 ? '1 week' : span(m)}</span></button>`).join('')}</div></div>
    <div class="f"><label for="f-n">Or set your own</label><div class="own"><input id="f-n" name="n" type="text" inputmode="numeric" maxlength="3" value="${n}"><div class="seg">${[['minutes', 1], ['hours', 60], ['days', 1440]].map(([w, x]) => `<label class="opt"><input type="radio" name="u" value="${x}" ${x === u ? 'checked' : ''}><span>${w}</span></label>`).join('')}</div></div></div>${ERR}<button class="btn wide">${old ? 'Save changes' : 'Add reminder'}</button>`,
  (f) => {
    const m = Number(f.n) * Number(f.u);
    if (!Number.isInteger(m) || m < 1 || m > 43200) throw new Error('Use a whole number, up to 30 days.');
    done(m);
  }, (form) => form.querySelectorAll('[data-min]').forEach((b) => (b.onclick = () => { done(+b.dataset.min); sheet.close(); })));
  function done(m) { setReminders([...reminders().filter((x) => x !== old), m]); render(); }
}

/* ---------- date and time picker: tap to choose, or type ---------- */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const p2 = (n) => String(n).padStart(2, '0');
function parseDate(s) { // 31 Dec 2026, 31/12/2026, 2026-12-31, or 31 Des
  s = s.trim().toLowerCase(); let m, d, mo, y;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [, y, mo, d] = m.map(Number);
  else if ((m = /^(\d{1,2})[\s/.-]+(\d{1,2}|[a-z]+)(?:[\s/.,-]+(\d{4}|\d{2}))?$/.exec(s))) {
    d = +m[1]; y = m[3] ? +m[3] + (m[3].length === 2 ? 2000 : 0) : 0;
    const w = m[2].slice(0, 3); mo = +m[2] || MON.findIndex((x) => x.toLowerCase() === ({ mei: 'may', agu: 'aug', ags: 'aug', okt: 'oct', des: 'dec' }[w] || w)) + 1;
    if (!y) { const n = new Date(); y = n.getFullYear(); if (new Date(y, mo - 1, d + 1) <= n) y++; }
  } else return null;
  const r = new Date(y, mo - 1, d);
  return r.getMonth() === mo - 1 && r.getDate() === d ? r : null;
}
function parseTime(s) { // 07:00, 7.30, 0730, 7 pm
  const m = /^(\d{1,2})(?:[:. ]?(\d{2}))?\s*(am|pm)?$/i.exec(s.trim()); if (!m) return null;
  let h = +m[1]; const mi = +(m[2] || 0), ap = m[3]?.toLowerCase();
  if (ap) { if (h < 1 || h > 12) return null; h = (h % 12) + (ap === 'pm' ? 12 : 0); }
  return h < 24 && mi < 60 ? [h, mi] : null;
}
const ROW = 40;
function whenPicker(host, t0, changed) {
  const d = new Date(t0); d.setSeconds(0, 0);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let panel = null, mode = 'days', view = new Date(d), typing = false, ok = true;
  const dateText = () => `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`, timeText = () => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const cell = (key, text, on, off, now) => `<button type="button" data-p="${key}" class="${on ? 'sel' : ''} ${now ? 'now' : ''}" ${on ? 'aria-pressed="true"' : ''} ${off ? 'disabled' : ''}>${text}</button>`;
  function calendar() {
    const y = view.getFullYear(), m = view.getMonth(), y0 = y - (y % 12); let title, grid;
    if (mode === 'days') {
      title = `${MONTHS[m]} ${y}`;
      const lead = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
      grid = `<div class="g7">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => `<span>${x}</span>`).join('')}${'<i></i>'.repeat(lead)}${Array.from({ length: n }, (_, i) => { const x = new Date(y, m, i + 1); return cell('d' + (i + 1), i + 1, x.toDateString() === d.toDateString(), x < today, +x === +today); }).join('')}</div>`;
    } else if (mode === 'months') { title = y; grid = `<div class="g3">${MON.map((x, i) => cell('m' + i, x, y === d.getFullYear() && i === d.getMonth(), new Date(y, i + 1, 1) <= today)).join('')}</div>`; }
    else { title = `${y0} to ${y0 + 11}`; grid = `<div class="g3">${Array.from({ length: 12 }, (_, i) => cell('y' + (y0 + i), y0 + i, y0 + i === d.getFullYear(), y0 + i < today.getFullYear())).join('')}</div>`; }
    const noBack = mode === 'days' ? new Date(y, m, 1) <= today : mode === 'months' ? y <= today.getFullYear() : y0 <= today.getFullYear();
    return `<div class="cal"><div class="cal-h"><button type="button" data-p="prev" aria-label="Earlier" ${noBack ? 'disabled' : ''}>${icon('chevron-left')}</button><button type="button" class="ttl" data-p="zoom" ${mode === 'years' ? 'disabled' : 'aria-label="' + title + ', choose another"'}>${title}${mode === 'years' ? '' : icon('chevron-down')}</button><button type="button" data-p="next" aria-label="Later">${icon('chevron-right')}</button></div>${grid}</div>`;
  }
  const wheel = (name, n, v) => `<div class="wh" data-w="${name}" tabindex="0" role="spinbutton" aria-label="${name}" aria-valuemin="0" aria-valuemax="${n - 1}" aria-valuenow="${v}"><div>${Array.from({ length: n * 3 }, (_, i) => `<b>${p2(i % n)}</b>`).join('')}</div></div>`;
  function draw() {
    const key = document.activeElement?.dataset?.p;
    host.innerHTML = (typing
      ? `<div class="two"><input id="f-date" aria-label="Date" autocomplete="off" value="${dateText()}" placeholder="31 Dec 2026"><input id="f-time" aria-label="Time" autocomplete="off" value="${timeText()}" placeholder="07:00"></div>`
      : `<div class="two"><button type="button" class="fld" data-p="date" aria-expanded="${panel === 'date'}"><span>${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${dateText()}</span>${icon('calendar')}</button><button type="button" class="fld" data-p="time" aria-expanded="${panel === 'time'}"><span id="f-tt">${timeText()}</span>${icon('clock')}</button></div>
      ${panel === 'date' ? calendar() : panel === 'time' ? `<div class="cal wheels">${wheel('hour', 24, d.getHours())}<em>:</em>${wheel('minute', 60, d.getMinutes())}</div>` : ''}`)
      + `<button type="button" class="lnk" data-p="type">${icon(typing ? 'calendar' : 'keyboard')}${typing ? 'Choose from a calendar' : 'Type it instead'}</button>`;
    if (typing) {
      const a = $('#f-date', host), b = $('#f-time', host);
      a.oninput = b.oninput = () => {
        const x = parseDate(a.value), y = parseTime(b.value); ok = !!(x && y);
        a.classList.toggle('bad', !x); b.classList.toggle('bad', !y);
        if (ok) { d.setFullYear(x.getFullYear(), x.getMonth(), x.getDate()); d.setHours(y[0], y[1]); }
        changed();
      };
    }
    host.querySelectorAll('.wh').forEach(spin);
    if (key) $(`[data-p="${key}"]`, host)?.focus({ preventScroll: true });
    if (panel) $('.cal', host).scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }
  function spin(el) {
    const n = el.dataset.w === 'hour' ? 24 : 60, rows = [...el.querySelectorAll('b')]; let t;
    const cur = () => (el.dataset.w === 'hour' ? d.getHours() : d.getMinutes());
    const paint = () => { const c = el.scrollTop / ROW; rows.forEach((b, i) => { const o = i - c, a = Math.abs(o); if (a > 4) return; b.style.transform = `perspective(400px) rotateX(${-o * 20}deg)`; b.style.opacity = a < 0.5 ? 1 : Math.max(0.08, 0.62 - a * 0.16); }); };
    const jump = (v, smooth) => el.scrollTo({ top: (n + v) * ROW, behavior: smooth ? 'smooth' : 'instant' });
    jump(cur()); paint();
    el.onscroll = () => {
      paint(); const v = Math.round(el.scrollTop / ROW) % n;
      if (v !== cur()) { if (n === 24) d.setHours(v); else d.setMinutes(v); el.setAttribute('aria-valuenow', v); $('#f-tt', host).textContent = timeText(); changed(); }
      clearTimeout(t); t = setTimeout(() => { if (el.isConnected && Math.abs(el.scrollTop - (n + v) * ROW) > n * ROW / 2) jump(v); }, 180); // quietly return to the middle copy so it never ends
    };
    el.onkeydown = (e) => { const k = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (k) { e.preventDefault(); el.scrollTo({ top: (Math.round(el.scrollTop / ROW) + k) * ROW }); } };
    el.onclick = (e) => { const i = rows.indexOf(e.target); if (i >= 0) el.scrollTo({ top: i * ROW, behavior: 'smooth' }); };
  }
  host.onclick = (e) => {
    const k = e.target.closest('[data-p]')?.dataset.p; if (!k) return;
    const step = mode === 'days' ? [0, 1] : mode === 'months' ? [1, 0] : [12, 0], by = (s) => (view = new Date(view.getFullYear() + s * step[0], view.getMonth() + s * step[1], 1));
    if (k === 'type') { typing = !typing; panel = null; ok = true; draw(); if (typing) $('#f-date', host).select(); return changed(); }
    if (k === 'date' || k === 'time') { panel = panel === k ? null : k; mode = 'days'; view = new Date(d); }
    else if (k === 'prev') by(-1); else if (k === 'next') by(1);
    else if (k === 'zoom') mode = mode === 'days' ? 'months' : 'years';
    else if (k[0] === 'y') { view = new Date(+k.slice(1), view.getMonth(), 1); mode = 'months'; }
    else if (k[0] === 'm') { view = new Date(view.getFullYear(), +k.slice(1), 1); mode = 'days'; }
    else if (k[0] === 'd') { d.setFullYear(view.getFullYear(), view.getMonth(), +k.slice(1)); panel = null; draw(); $('[data-p=date]', host).focus({ preventScroll: true }); return changed(); }
    draw();
  };
  host.addEventListener('keydown', (e) => {
    const m = /^d(\d+)$/.exec(e.target.dataset?.p || ''), by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (m && by) { e.preventDefault(); $(`[data-p="d${+m[1] + by}"]:not([disabled])`, host)?.focus(); }
    if (e.key === 'Escape' && panel) { e.preventDefault(); const k = panel; panel = null; draw(); $(`[data-p=${k}]`, host).focus(); }
  });
  draw();
  return { value: () => (ok ? +d : NaN) };
}
function listSheet(id) {
  const l = id ? get(id) : { name: '', icon: 'luggage', color: 'lilac' };
  openSheet(id ? 'Edit list' : 'New list', `${nameField(l.name, 'Hiking, Family visit')}${lookFields(l.icon, color(l.color))}${ERR}<div class="acts"><button class="btn wide">${id ? 'Save changes' : 'Create list'}</button>${id ? `<button type="button" class="btn warn wide" data-act="list-del" data-id="${id}">Delete list</button>` : ''}</div>`, (f) => {
    const p = { name: need(f.name, 'Give the list a name.'), icon: f.icon, color: f.color };
    if (id) { patch(id, p); render(); } else { const n = 'list:' + uid(); put(n, { ...p, cats: ['cat:docs', 'cat:apparel'].filter(get), o: Date.now() }); go(n); }
  });
}
function catSheet(id, page) {
  const c = id ? get(id) : { name: '', icon: 'package', color: 'sky' }, inPage = id && page;
  openSheet(id ? 'Edit category' : 'New category', `${nameField(c.name, 'Camera gear')}${lookFields(c.icon, color(c.color))}${ERR}<div class="acts"><button class="btn wide">${id ? 'Save changes' : 'Create category'}</button>
    ${inPage ? `<div class="pair"><button type="button" class="btn light" data-act="cat-move" data-id="${id}" data-by="-1">${icon('arrow-up')}Move up</button><button type="button" class="btn light" data-act="cat-move" data-id="${id}" data-by="1">${icon('arrow-down')}Move down</button></div><button type="button" class="btn warn wide" data-act="cat-drop" data-id="${id}">Remove from ${page.startsWith('trip:') ? 'this trip' : 'this list'}</button>`
      : id ? `<button type="button" class="btn warn wide" data-act="cat-del" data-id="${id}">Delete from all lists</button>` : ''}</div>`, (f) => {
    const p = { name: need(f.name, 'Give the category a name.'), icon: f.icon, color: f.color };
    if (id) patch(id, p); else { const n = 'cat:' + uid(); put(n, { ...p, o: Date.now() }); if (page) { patch(page, { cats: [...catsOf(page), n] }); openCat[page] = n; } }
    render();
  });
}
function catPicker(page) {
  const free = all('cat').filter((c) => !catsOf(page).includes(c.id)).sort((a, b) => a.o - b.o);
  openSheet('Add category', `<div class="opts">${free.map((c) => `<button type="button" class="opt" data-act="cat-use" data-id="${c.id}"><span class="fill c-${color(c.color)}">${icon(c.icon)}${esc(c.name)}</span></button>`).join('')}</div>${free.length ? '' : '<p>All your categories are already here.</p>'}<button type="button" class="btn wide" data-act="cat-new" data-id="${page}">${icon('plus')}Make a new category</button>`, () => {});
}
function itemSheet(id) {
  const i = get(id), page = i.p, trip = page.startsWith('trip:'), list = trip && get(get(page).list);
  const inList = list && itemsOf(get(page).list).some((x) => x.n.toLowerCase() === i.n.toLowerCase());
  openSheet('Edit item', `${nameField(i.n, '')}<div class="f"><span class="lb">Quantity</span><div class="step"><button type="button" class="round" data-by="-1" aria-label="One less">${icon('minus')}</button><output id="qty">${+i.q || 1}</output><button type="button" class="round" data-by="1" aria-label="One more">${icon('plus')}</button></div></div>
    <fieldset class="f" style="border:0;padding:0;margin:0"><legend class="lb" style="padding:0;font-weight:650;margin-bottom:8px">Category</legend><div class="opts">${catsOf(page).map((c) => `<label class="opt"><input type="radio" name="c" value="${c}" ${c === i.c ? 'checked' : ''}><span class="fill c-${color(get(c).color)}">${icon(get(c).icon)}${esc(get(c).name)}</span></label>`).join('')}</div></fieldset>${ERR}
    <div class="acts"><button class="btn wide">Save changes</button>${list && !inList ? `<button type="button" class="btn light wide" data-act="keep" data-id="${id}">Also save to ${esc(list.name)} list</button>` : ''}<button type="button" class="btn warn wide" data-act="item-del" data-id="${id}">Delete item</button></div>`,
  (f) => { patch(id, { n: need(f.name, 'Give the item a name.'), q: +$('#qty').textContent, c: f.c || i.c }); render(); },
  (form) => form.querySelectorAll('.step [data-by]').forEach((b) => (b.onclick = () => { const o = $('#qty'); o.textContent = Math.min(99, Math.max(1, +o.textContent + +b.dataset.by)); })));
}
function keepInList(id) {
  const i = get(id), l = get(i.p)?.list; if (!get(l)) return;
  if (!catsOf(l).includes(i.c)) patch(l, { cats: [...catsOf(l), i.c] });
  put('item:' + uid(), { p: l, c: i.c, n: i.n, q: i.q, d: 0, o: Date.now() });
  toast(`Saved to your ${get(l).name} list`);
}
const passSheet = () => openSheet('Change password', `<div class="f"><label for="f-pass">New password</label><input id="f-pass" type="password" name="code" autocomplete="new-password"><p class="hint">At least 8 characters.</p></div>${ERR}<button class="btn wide">Change password</button>`, async (f) => { await api('password', { code: f.code }); toast('Password changed'); });

/* ---------- actions ---------- */
const A = {
  'trip-new': (b) => tripSheet({ from: b.dataset.from }),
  'trip-edit': (b) => tripSheet({ edit: b.dataset.id }),
  again: (b) => tripSheet({ from: b.dataset.id }),
  'trip-del': (b) => remove(b.dataset.id, 'Trip deleted'),
  'list-new': () => listSheet(), 'list-edit': (b) => listSheet(b.dataset.id), 'list-del': (b) => remove(b.dataset.id, 'List deleted'),
  'cat-add': () => catPicker(route()),
  'cat-new': (b) => catSheet(null, b.dataset.id),
  'cat-edit': (b) => catSheet(b.dataset.id),
  'cat-menu': (b) => catSheet(b.closest('.pack').dataset.cat, route()),
  'cat-use': (b) => { const p = route(); patch(p, { cats: [...catsOf(p), b.dataset.id] }); openCat[p] = b.dataset.id; sheet.close(); render(); },
  'cat-move': (b) => { const p = route(), cs = catsOf(p), i = cs.indexOf(b.dataset.id), j = i + +b.dataset.by; if (j < 0 || j >= cs.length) return; [cs[i], cs[j]] = [cs[j], cs[i]]; patch(p, { cats: cs }); render(); toast(`Moved to position ${j + 1} of ${cs.length}`); },
  'cat-drop': (b) => { const p = route(), c = b.dataset.id, ks = itemsOf(p).filter((i) => i.c === c).map((i) => i.id); const undo = undoable([p, ...ks], () => { patch(p, { cats: catsOf(p).filter((x) => x !== c) }); ks.forEach((k) => put(k, null)); }); delete openCat[p]; sheet.close(); render(); toast(`${get(c).name} removed`, 'Undo', undo); },
  'cat-del': (b) => { const c = b.dataset.id, name = get(c).name, ks = all('item').filter((i) => i.c === c).map((i) => i.id); const undo = undoable([c, ...ks], () => [c, ...ks].forEach((k) => put(k, null))); sheet.close(); render(); toast(`${name} deleted`, 'Undo', undo); },
  'item-edit': (b) => itemSheet(b.closest('.item').dataset.item),
  'item-del': (b) => { const k = b.dataset.id, undo = undoable([k], () => put(k, null)); sheet.close(); render(); toast('Item deleted', 'Undo', undo); },
  keep: (b) => { keepInList(b.dataset.id); sheet.close(); },
  only: () => { onlyLeft = !onlyLeft; render(); },
  uncheck: () => { const ks = itemsOf(route()).filter((i) => i.d).map((i) => i.id); if (!ks.length) return toast('Nothing is ticked yet'); const undo = undoable(ks, () => ks.forEach((k) => patch(k, { d: 0 }))); render(); toast(`${plural(ks.length, 'item')} unticked`, 'Undo', undo); },
  fold: (b) => { const el = b.closest('.pack'), p = route(), c = el.dataset.cat; openCat[p] = openCat[p] === c ? null : c; document.querySelectorAll('.pack').forEach((x) => { const on = x.dataset.cat === openCat[p]; x.classList.toggle('on', on); $('.tog', x).setAttribute('aria-expanded', on); }); },
  tick: (b) => {
    const el = b.closest('.item'), k = el.dataset.item, p = route(); if (!get(k)) return;
    const d = get(k).d ? 0 : 1; patch(k, { d });
    el.classList.toggle('d', !!d); b.setAttribute('aria-checked', !!d);
    const pack = el.closest('.pack'), its = itemsOf(p).filter((i) => i.c === pack.dataset.cat);
    $('.count', pack).textContent = `${its.filter((i) => i.d).length}/${its.length}`;
    // Update the existing bar pieces so they glide instead of jumping.
    const bar = $('#bar'), tmp = document.createElement('div'); tmp.innerHTML = barHtml(p);
    $('.n', bar).innerHTML = $('.n', tmp).innerHTML;
    [...$('.segs', tmp).children].forEach((s, n) => $('.segs', bar).children[n]?.style.setProperty('--p', s.style.getPropertyValue('--p')));
    if (onlyLeft) { clearTimeout(A.t); A.t = setTimeout(renderSoon, 700); }
    if (d && itemsOf(p).every((i) => i.d)) toast('Everything is packed. Have a good trip!');
  },
  'push-on': (b) => { b.disabled = true; return turnOn().finally(() => (b.disabled = false)); },
  'push-off': () => turnOff().then(render),
  'push-test': () => api('push/test', {}).then(() => toast('Test sent')),
  'remind-edit': (b) => remindSheet(+b.dataset.m || 0),
  'remind-del': (b) => { const m = +b.dataset.m, old = reminders(); setReminders(old.filter((x) => x !== m)); render(); toast(`${span(m)} reminder removed`, 'Undo', () => { setReminders(old); render(); }); },
  'see-login': (b) => enterHtml(b.dataset.kind),
  invite: () => (DEMO ? demoOnly() : sendLink(inviteUrl(), 'Make your own packing lists with me on Travel Packers:')),
  'invite-new': () => (DEMO ? demoOnly() : loadPeople('people/invite').then(() => toast('New link ready. The old one no longer works.'))),
  person: (b) => personSheet(b.dataset.id),
  'person-reset': async (b) => { if (DEMO) { sheet.close(); return demoOnly(); } const { link } = await api('people/reset', { id: b.dataset.id }); sheet.close(); await sendLink(`${location.origin}/#reset-${link}`, 'Set a new Travel Packers password:'); },
  'person-ask': (b) => { const p = people.people.find((x) => x.id === b.dataset.id); openSheet(`Remove ${p.name}?`, `<p>This deletes their account with all their lists and trips. It cannot be undone.</p><div class="acts"><button type="button" class="btn warn wide" data-act="person-del" data-id="${esc(p.id)}">Remove and delete everything</button><button type="button" class="btn light wide" data-close>Keep ${esc(p.name)}</button></div>`, () => {}); },
  'person-del': async (b) => { if (DEMO) { sheet.close(); return demoOnly(); } await api('people/remove', { id: b.dataset.id }); sheet.close(); await loadPeople(); toast('Account removed'); },
  mobile: () => dispatchEvent(new CustomEvent('mobile-view')), // only the preview page listens
  'to-login': () => { history.replaceState(null, '', '/'); enterHtml('login'); },
  pass: passSheet,
  logout: async () => {
    if (Object.keys(S.dirty).length) await sync();
    if (Object.keys(S.dirty).length) return toast('Some changes have not synced yet. Go online, then sign out.');
    await turnOff(); await api('logout', {});
    localStorage.removeItem(KEY); location.hash = ''; location.reload();
  },
};
function remove(id, msg) {
  const ks = [id, ...itemsOf(id).map((i) => i.id)], undo = undoable(ks, () => ks.forEach((k) => put(k, null)));
  sheet.close(); go(''); toast(msg, 'Undo', undo);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.go !== undefined) return go(b.dataset.go);
  const act = A[b.dataset.act];
  if (act) Promise.resolve().then(() => act(b)).catch((x) => toast(x.message || 'Something went wrong. Try again.'));
});
document.addEventListener('submit', (e) => {
  if (e.target.dataset.act !== 'add') return;
  e.preventDefault();
  const p = route(), c = e.target.closest('.pack').dataset.cat, it = parseItem(e.target.n.value); if (!it.n) return;
  const id = 'item:' + uid();
  put(id, { p, c, ...it, d: 0, o: Date.now() });
  e.target.n.focus(); render();
  const l = p.startsWith('trip:') && get(get(p).list);
  if (l) toast(`Added to this trip`, `Save to ${l.name}`, () => keepInList(id));
});
document.addEventListener('focusout', () => setTimeout(() => { if (pending) renderSoon(); }, 200));

if (DEMO) addEventListener('storage', (e) => { // desktop and phone previews share the same sample data
  if (e.key === KEY && e.newValue) { S = { ...S, ...JSON.parse(e.newValue) }; renderSoon(); }
});

/* ---------- start ---------- */
function seed() {
  CATS.forEach(([id, name, ic, col], o) => put('cat:' + id, { name, icon: ic, color: col, o }));
  LISTS.forEach((l, o) => {
    const p = 'list:' + l.id;
    put(p, { name: l.name, icon: l.icon, color: l.color, o, cats: CATS.map((c) => c[0]).filter((c) => l.items[c]).map((c) => 'cat:' + c) });
    let n = 0;
    for (const [c, its] of Object.entries(l.items)) its.forEach((s) => put('item:' + uid(), { p, c: 'cat:' + c, ...parseItem(s), d: 0, o: n++ }));
  });
}
function demoSeed() {
  seed();
  const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(7, 0, 0, 0);
  const mk = (name, list, leave, share) => { const l = get(list), id = 'trip:' + uid(); put(id, { name, leave, list, icon: l.icon, color: l.color, cats: l.cats, at: Date.now() }); itemsOf(list).forEach((i, n) => put('item:' + uid(), { p: id, c: i.c, n: i.n, q: i.q, d: n % 10 < share * 10 ? 1 : 0, o: n })); };
  mk('Bandung weekend', 'list:weekend', +d, 0.4);
  mk('Singapore for work', 'list:worktrip', +d + 11 * 24 * HOUR, 0);
  mk('Bali with the band', 'list:beach', +d - 40 * 24 * HOUR, 1);
}
const ENTER = {
  setup: ['Travel Packers', 'Create your account. You will be the owner, and can invite other people afterwards.', 'Create my account'],
  join: ['You are invited', 'Make your own account to keep reusable packing lists. Only you will see your lists in the app.', 'Create my account'],
  login: ['Travel Packers', 'Sign in to open your lists.', 'Sign in'],
  reset: ['New password', 'Choose a new password for your account.', 'Save and sign in'],
};
function enterHtml(kind, link) {
  nav.hidden = true; if (sheet.open) sheet.close();
  const [title, text, label] = ENTER[kind], fresh = kind !== 'login';
  app.innerHTML = `<div class="enter"><svg class="art" viewBox="0 0 400 210" aria-hidden="true"><path d="M150 40V26a18 18 0 0 1 18-18h64a18 18 0 0 1 18 18v14" fill="none" stroke="#000" stroke-width="11"/>${[['#ff6d1f', 38, 50], ['#dcaeee', 78, 50], ['#c6f55f', 118, 30]].map(([c, y, h]) => `<path d="M0 ${y + 34}a34 34 0 0 1 34-34h332a34 34 0 0 1 34 34v${h}H0z" fill="${c}"/>`).join('')}<rect y="156" width="400" height="54" rx="27" fill="#000"/></svg>
    <div><h1>${title}</h1><p style="margin-top:12px;font-size:19px">${text}</p></div>
    <form>${kind === 'reset' ? '' : `<div class="f"><label for="who">Your name</label><input id="who" name="username" autocomplete="username" autocapitalize="words" maxlength="24" spellcheck="false"></div>`}
    <div class="f"><label for="code">Password</label><input id="code" name="password" type="password" autocomplete="${fresh ? 'new-password' : 'current-password'}">${fresh ? '<p class="hint">At least 8 characters.</p>' : ''}</div>${ERR}<button class="btn wide">${label}</button></form>
    ${kind === 'join' ? '<button class="lnk" data-act="to-login">I already have an account</button>' : ''}${kind === 'login' ? '<p class="soft" style="font-size:16px">New here, or forgot your password? Ask the person who runs this app for a link.</p>' : ''}</div>`;
  scrollTo(0, 0);
  const form = $('form', app);
  form.onsubmit = async (e) => {
    e.preventDefault(); if (DEMO) return render();
    const b = $('button', form); b.disabled = true; $('.err', form).textContent = '';
    try {
      const { me } = await api(kind, { name: form.username?.value, code: form.password.value, link });
      await start(me, kind === 'setup' || kind === 'join');
    } catch (x) { $('.err', form).textContent = x.status ? x.message : 'No connection. Check your internet and try again.'; b.disabled = false; }
  };
}
async function start(me, fresh) {
  if (S.me?.id !== me.id) { // a different person: never mix their data
    S = { rec: {}, dirty: {}, rev: 0, in: false, me: null }; people = null; pushOn = false; openCat = {}; onlyLeft = false;
    if (!/^#(join|reset)-/.test(location.hash)) history.replaceState(null, '', '/');
    await currentSub().then((x) => x?.unsubscribe()).catch(() => {});
  }
  S.in = true; S.me = me; if (fresh) seed(); save();
  if (/^#(join|reset)-/.test(location.hash)) history.replaceState(null, '', '/');
  await sync(); lastRoute = null; render(); checkPush(); if (me.owner) loadPeople().catch(() => {});
}
async function checkPush() {
  try {
    const sub = await currentSub(); pushOn = !!sub && Notification.permission === 'granted';
    if (pushOn) { await api('push/subscribe', { sub: sub.toJSON() }); if (route() === 'options') renderSoon(); }
  } catch {}
}
async function boot() {
  if (DEMO) { if (!Object.keys(S.rec).length) demoSeed(); return render(); }
  const m = /^#(join|reset)-([\w-]+)$/.exec(location.hash);
  if (S.in && m?.[1] !== 'reset') {
    if (m) { history.replaceState(null, '', '/'); toast(`You are already signed in as ${S.me?.name}`); }
    render(); sync(); checkPush(); if (S.me?.owner) loadPeople().catch(() => {});
    return;
  }
  if (m) return enterHtml(m[1], m[2]);
  try { const s = await api('status'); if (s.me) await start(s.me); else enterHtml(s.setup ? 'login' : 'setup'); }
  catch { enterHtml('login'); $('.err').textContent = 'No connection. Connect once to sign in; after that it works offline.'; }
}
if (!DEMO && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (/^#(trip|list)-/.test(e.data?.go || '')) location.hash = e.data.go; });
}
boot();
