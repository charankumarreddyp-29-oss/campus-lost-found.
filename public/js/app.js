import { api, session } from './api.js';
import { initFX, enhance, showModal, confirmModal } from './fx.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const main = $('#main');
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const todayISO = () => new Date().toISOString().slice(0, 10);
let categories = [];

function toast(msg, kind = 'ok') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 3800);
}
const debounce = (fn, ms = 300) => { let id; return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); }; };

// ---------- shared pieces ----------
function renderNav() {
  const u = session.user;
  $('#nav').innerHTML = `
    <a href="#/browse">Browse</a>
    <a href="#/report">Report an item</a>
    ${u ? `<a href="#/dashboard">Dashboard</a>${u.role === 'admin' ? '<a href="#/admin">Admin</a>' : ''}
           <button class="link" id="logout">Log out</button>`
        : `<a href="#/login">Log in</a><a class="btn small" href="#/register">Sign up</a>`}`;
  $('#logout')?.addEventListener('click', () => { session.clear(); toast('You are logged out.'); location.hash = '#/'; renderNav(); });
}

const card = (i) => `
  <a class="tag reveal ${i.type}" data-cursor="Open" href="#/item/${i._id}">
    <span class="tag-hole" aria-hidden="true"></span>
    ${i.image ? `<img src="${esc(i.image)}" alt="" loading="lazy">` : ''}
    <span class="tag-top"><span class="pill ${i.type}">${i.type === 'lost' ? 'Lost' : 'Found'}</span>
      ${i.status !== 'open' ? `<span class="pill muted">${esc(i.status)}</span>` : ''}</span>
    <h3>${esc(i.title)}</h3>
    <p class="meta">${esc(i.category)} – ${esc(i.location)}</p>
    <p class="meta">${fmtDate(i.date)}</p>
  </a>`;

const empty = (title, hint, href, cta) => `<div class="empty"><h3>${title}</h3><p>${hint}</p>${href ? `<a class="btn" href="${href}">${cta}</a>` : ''}</div>`;
const needLogin = () => { toast('Log in to continue.', 'err'); location.hash = '#/login'; };

// ---------- pages ----------
const pages = {
  async home() {
    main.innerHTML = `
      <section class="hero">
        <div class="hero-copy">
          <p class="badge"><span class="live"></span><span id="liveCount">Checking the lost-and-found desk…</span></p>
          <h1 aria-label="Lost it? Find it."><span class="stamp s1">Lost it?</span><span class="stamp s2">Find it.</span></h1>
          <p class="lede">Search what has been found around campus, or report what you lost. Every claim is reviewed before an item changes hands.</p>
          <form class="searchbar" id="heroSearch" role="search">
            <label class="sr" for="hq">Search items</label>
            <input id="hq" name="q" type="search" placeholder="Try “calculator”, “keys”, “ID card”" autocomplete="off">
            <button class="btn" type="submit">Search</button>
          </form>
          <div class="hero-actions"><a class="btn ghost" href="#/report?type=lost">I lost something</a><a class="btn ghost" href="#/report?type=found">I found something</a></div>
        </div>
        <div class="ring-scene" id="ringScene"><div class="ring-tilt"><div class="ring" id="ring"></div></div><p class="ring-hint">Hover to pause. Click a tag to open it.</p></div>
      </section>
      <div class="sheet"><div class="section">
        <div class="stats-strip" id="strip"></div>
        <div class="section-head reveal"><h2>Recently reported</h2><a href="#/browse">See all items</a></div>
        <div class="grid" id="recent"><p class="loading">Loading items…</p></div>
      </div></div>`;
    $('#heroSearch').addEventListener('submit', (e) => { e.preventDefault(); location.hash = '#/browse?q=' + encodeURIComponent($('#hq').value.trim()); });
    const { items } = await api('/items?limit=100');
    const n = (f) => items.filter(f).length;
    $('#liveCount').innerHTML = `<b data-count="${n((i) => i.status === 'open')}">0</b> items are waiting to be claimed`;
    $('#strip').innerHTML = [['Reports', items.length], ['Lost', n((i) => i.type === 'lost')], ['Found', n((i) => i.type === 'found')], ['Claimed or returned', n((i) => i.status !== 'open')]]
      .map(([label, v]) => `<div class="reveal"><b data-count="${v}">0</b><span>${label}</span></div>`).join('');
    const recent = items.slice(0, 6);
    $('#recent').innerHTML = recent.length ? recent.map(card).join('') : empty('Nothing reported yet', 'Be the first to report an item.', '#/report', 'Report an item');
    $('#ring').innerHTML = recent.map((i) => `<a class="face ${i.type}" data-cursor="Open" href="#/item/${i._id}"><span class="cord"></span><span class="mini"><b>${esc(i.type)}</b>${esc(i.title)}<small>${esc(i.location)}</small></span></a>`).join('');
  },

  async browse(params) {
    main.innerHTML = `
      <section class="section"><h1 class="h1">Browse items</h1>
        <form class="filters" id="filters">
          <label>Keyword<input name="q" type="search" value="${esc(params.get('q') || '')}" placeholder="e.g. headphones"></label>
          <label>Category<select name="category"><option value="">All categories</option>${categories.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
          <label>Location<input name="location" placeholder="e.g. Library"></label>
          <label>Listing type<select name="type"><option value="">Lost and found</option><option value="lost">Lost</option><option value="found">Found</option></select></label>
          <label>Sort by date<select name="sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
        </form>
        <p class="count" id="count" aria-live="polite"></p>
        <div class="grid" id="results"></div></section>`;
    const form = $('#filters');
    const load = async () => {
      const qs = new URLSearchParams([...new FormData(form)].filter(([, v]) => v));
      try {
        const { items } = await api('/items?' + qs);
        $('#count').textContent = `${items.length} item${items.length === 1 ? '' : 's'} found`;
        $('#results').innerHTML = items.length ? items.map(card).join('') : empty('No matching items', 'Try a broader keyword or clear a filter, or report the item yourself.', '#/report', 'Report an item');
        enhance($('#results'));
      } catch (e) { toast(e.message, 'err'); }
    };
    form.addEventListener('input', debounce(load));
    form.addEventListener('submit', (e) => e.preventDefault());
    load();
  },

  async item(_, id) {
    const { item } = await api('/items/' + id);
    const u = session.user;
    const isOwner = u && item.owner && u.id === item.owner._id;
    main.innerHTML = `
      <section class="section detail">
        <a class="back" href="#/browse">Back to browse</a>
        <div class="detail-grid">
          <div class="detail-media ${item.type}">${item.image ? `<img src="${esc(item.image)}" alt="${esc(item.title)}">` : `<div class="noimg">No photo added</div>`}</div>
          <div>
            <div class="tag-top"><span class="pill ${item.type}">${item.type === 'lost' ? 'Lost' : 'Found'}</span><span class="pill muted">${esc(item.status)}</span></div>
            <h1 class="h1">${esc(item.title)}</h1>
            <dl class="facts"><dt>Category</dt><dd>${esc(item.category)}</dd><dt>Location</dt><dd>${esc(item.location)}</dd>
              <dt>Date</dt><dd>${fmtDate(item.date)}</dd><dt>Reported by</dt><dd>${esc(item.owner?.name || 'Unknown')}</dd></dl>
            <p class="desc">${esc(item.description)}</p>
            <div id="claimBox"></div>
          </div>
        </div>
      </section>`;
    const box = $('#claimBox');
    if (isOwner) box.innerHTML = `<p class="note">This is your listing. Review claims from your <a href="#/dashboard">dashboard</a>.</p>`;
    else if (item.status !== 'open') box.innerHTML = `<p class="note">This item is ${esc(item.status)} and no longer accepts claims.</p>`;
    else if (!u) box.innerHTML = `<p class="note"><a href="#/login">Log in</a> to claim this item.</p>`;
    else {
      box.innerHTML = `<form class="stack" id="claimForm"><h2>${item.type === 'found' ? 'Is this yours?' : 'Did you find this?'}</h2>
        <label>How can you prove it?<textarea name="message" rows="4" required minlength="10" maxlength="500" placeholder="Describe a detail only the owner would know."></textarea></label>
        <button class="btn" type="submit">Submit claim</button></form>`;
      $('#claimForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = $('button', e.target); btn.disabled = true;
        try { await api('/claims', { method: 'POST', body: { itemId: item._id, message: new FormData(e.target).get('message') } });
          box.innerHTML = `<p class="note ok">Claim submitted. You can track it in your dashboard.</p>`;
          showModal({ icon: 'check', title: 'Claim submitted', body: 'The listing owner will review it. You can follow its status from your dashboard.', actions: [{ label: 'Open dashboard', href: '#/dashboard', primary: true }, { label: 'Keep browsing', value: 'close' }] });
        } catch (err) { toast(err.message, 'err'); btn.disabled = false; }
      });
    }
  },

  async report(params) {
    if (!session.token) return needLogin();
    const type = params.get('type') === 'found' ? 'found' : 'lost';
    main.innerHTML = `
      <section class="section narrow"><h1 class="h1">Report an item</h1>
        <form class="stack" id="reportForm" novalidate>
          <fieldset class="seg"><legend class="sr">Listing type</legend>
            <label><input type="radio" name="type" value="lost" ${type === 'lost' ? 'checked' : ''}><span>I lost it</span></label>
            <label><input type="radio" name="type" value="found" ${type === 'found' ? 'checked' : ''}><span>I found it</span></label></fieldset>
          <label>Item name<input name="title" required maxlength="80" placeholder="e.g. Black JBL earbuds"></label>
          <div id="dupes" aria-live="polite"></div>
          <div class="row2">
            <label>Category<select name="category" required>${categories.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
            <label>Date<input type="date" name="date" required max="${todayISO()}" value="${todayISO()}"></label></div>
          <label>Location<input name="location" required maxlength="80" placeholder="e.g. Central Library, 2nd floor"></label>
          <label>Description<textarea name="description" rows="4" required maxlength="600" placeholder="Colour, brand, marks, what was inside…"></textarea></label>
          <label>Photo (optional, up to 2 MB)<input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif"></label>
          <p class="error" id="formError" role="alert"></p>
          <button class="btn" type="submit">Post report</button>
        </form></section>`;
    const form = $('#reportForm');
    // Custom feature: duplicate-item alert while typing the item name
    const checkDupes = debounce(async () => {
      const fd = new FormData(form);
      const qs = new URLSearchParams({ title: fd.get('title') || '', category: fd.get('category'), type: fd.get('type') });
      const { matches } = await api('/items/duplicates?' + qs).catch(() => ({ matches: [] }));
      $('#dupes').innerHTML = matches.length ? `<div class="alert"><b>Possible match${matches.length > 1 ? 'es' : ''} already reported</b>
        ${matches.map((m) => `<a href="#/item/${m._id}">${esc(m.title)} (${m.type}) – ${esc(m.location)}, ${fmtDate(m.date)}</a>`).join('')}</div>` : '';
    }, 400);
    form.addEventListener('input', (e) => { if (['title', 'category', 'type'].includes(e.target.name)) checkDupes(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('#formError'); err.textContent = '';
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const btn = $('button[type=submit]', form); btn.disabled = true;
      const fd = new FormData(form);
      if (!fd.get('image')?.size) fd.delete('image');
      try { const { item } = await api('/items', { method: 'POST', form: fd }); toast('Report posted.'); location.hash = '#/item/' + item._id; }
      catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    });
  },

  async dashboard() {
    if (!session.token) return needLogin();
    const [{ items }, { claims: mine }, { claims: received }] = await Promise.all([api('/items/mine'), api('/claims/mine'), api('/claims/received')]);
    main.innerHTML = `
      <section class="section"><h1 class="h1">Hello, ${esc(session.user.name.split(' ')[0])}</h1>
        <div class="tabs" role="tablist">
          <button role="tab" aria-selected="true" data-tab="listings">My listings (${items.length})</button>
          <button role="tab" aria-selected="false" data-tab="claims">My claims (${mine.length})</button>
          <button role="tab" aria-selected="false" data-tab="received">Claims to review (${received.filter((c) => c.status === 'pending').length})</button></div>
        <div id="tab-listings" class="panel">${items.length ? `<div class="rows">${items.map((i) => `
          <div class="row-item"><a href="#/item/${i._id}"><b>${esc(i.title)}</b><span class="meta">${esc(i.type)} – ${esc(i.location)} – ${fmtDate(i.date)}</span></a>
            <select data-status="${i._id}" aria-label="Status for ${esc(i.title)}">${['open', 'claimed', 'returned'].map((s) => `<option ${i.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
            <button class="btn small danger" data-del="${i._id}">Delete</button></div>`).join('')}</div>`
          : empty('No listings yet', 'Report a lost or found item to see it here.', '#/report', 'Report an item')}</div>
        <div id="tab-claims" class="panel" hidden>${mine.length ? `<div class="rows">${mine.map((c) => `
          <div class="row-item"><a href="#/item/${c.item?._id}"><b>${esc(c.item?.title || 'Removed item')}</b><span class="meta">${esc(c.message)}</span></a>
            <span class="pill ${c.status}">${c.status}</span></div>`).join('')}</div>` : empty('No claims yet', 'When you claim an item, you can track its status here.', '#/browse', 'Browse items')}</div>
        <div id="tab-received" class="panel" hidden>${received.length ? `<div class="rows">${received.map((c) => `
          <div class="row-item"><div><b>${esc(c.claimant?.name)} on “${esc(c.item?.title)}”</b><span class="meta">${esc(c.message)}</span><span class="meta">${esc(c.claimant?.email)}</span></div>
            ${c.status === 'pending' ? `<span class="btns"><button class="btn small" data-claim="${c._id}" data-to="approved">Approve</button><button class="btn small ghost" data-claim="${c._id}" data-to="rejected">Reject</button></span>`
              : `<span class="pill ${c.status}">${c.status}</span>`}</div>`).join('')}</div>` : empty('No claims to review', 'Claims on your listings will appear here.')}</div>
      </section>`;
    wireTabs(); wireManagement(pages.dashboard);
  },

  async admin() {
    if (session.user?.role !== 'admin') { toast('Admin access only.', 'err'); location.hash = '#/'; return; }
    const [stats, { claims }, { items }] = await Promise.all([api('/admin/stats'), api('/admin/claims'), api('/items?limit=100')]);
    const bar = (label, n, total) => `<div class="stat-bar"><span>${label}</span><div class="bar"><i data-w="${total ? Math.round((n / total) * 100) : 0}"></i></div><b>${n}</b></div>`;
    main.innerHTML = `
      <section class="section"><h1 class="h1">Admin dashboard</h1>
        <div class="stats"><div><b>${stats.users}</b>Users</div><div><b>${stats.items}</b>Listings</div><div><b>${stats.lost}</b>Lost</div><div><b>${stats.found}</b>Found</div><div><b>${stats.claims.pending}</b>Pending claims</div></div>
        <div class="two"><div class="panel"><h2>Item status</h2>${['open', 'claimed', 'returned'].map((s) => bar(s, stats.status[s], stats.items)).join('')}</div>
          <div class="panel"><h2>Claim status</h2>${['pending', 'approved', 'rejected'].map((s) => bar(s, stats.claims[s], stats.claims.pending + stats.claims.approved + stats.claims.rejected)).join('')}</div></div>
        <h2>Claims</h2><div class="rows">${claims.length ? claims.map((c) => `
          <div class="row-item"><div><b>${esc(c.claimant?.name)} on “${esc(c.item?.title || 'Removed item')}”</b><span class="meta">${esc(c.message)}</span></div>
            ${c.status === 'pending' ? `<span class="btns"><button class="btn small" data-claim="${c._id}" data-to="approved">Approve</button><button class="btn small ghost" data-claim="${c._id}" data-to="rejected">Reject</button></span>` : `<span class="pill ${c.status}">${c.status}</span>`}</div>`).join('') : empty('No claims yet', 'Submitted claims will appear here.')}</div>
        <h2>All listings</h2><div class="rows">${items.map((i) => `
          <div class="row-item"><a href="#/item/${i._id}"><b>${esc(i.title)}</b><span class="meta">${esc(i.type)} – ${esc(i.location)}</span></a>
            <select data-status="${i._id}" aria-label="Status for ${esc(i.title)}">${['open', 'claimed', 'returned'].map((s) => `<option ${i.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
            <button class="btn small danger" data-del="${i._id}">Delete</button></div>`).join('')}</div>
      </section>`;
    requestAnimationFrame(() => $$('.bar i').forEach((el) => { el.style.width = el.dataset.w + '%'; }));
    wireManagement(pages.admin);
  },

  login() { authPage('login'); },
  register() { authPage('register'); }
};

function wireTabs() {
  $$('[role=tab]').forEach((tab) => tab.addEventListener('click', () => {
    $$('[role=tab]').forEach((t) => t.setAttribute('aria-selected', t === tab));
    $$('.panel').forEach((p) => { p.hidden = p.id !== 'tab-' + tab.dataset.tab; });
  }));
}

function wireManagement(reload) {
  main.onchange = async (e) => {
    if (!e.target.dataset.status) return;
    try { await api('/items/' + e.target.dataset.status, { method: 'PUT', body: { status: e.target.value } }); toast('Status updated.'); }
    catch (err) { toast(err.message, 'err'); }
  };
  main.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.del) { if (!(await confirmModal('Delete this listing?', 'Any claims on it are removed too. This cannot be undone.', 'Delete'))) return; await api('/items/' + b.dataset.del, { method: 'DELETE' }); toast('Listing deleted.'); reload(); }
      if (b.dataset.claim) { await api('/claims/' + b.dataset.claim, { method: 'PATCH', body: { status: b.dataset.to } }); toast('Claim ' + b.dataset.to + '.'); reload(); }
    } catch (err) { toast(err.message, 'err'); }
  };
}

function authPage(mode) {
  const reg = mode === 'register';
  main.innerHTML = `
    <section class="section narrow"><h1 class="h1">${reg ? 'Create your account' : 'Log in'}</h1>
      <form class="stack" id="authForm" novalidate>
        ${reg ? '<label>Full name<input name="name" required autocomplete="name"></label>' : ''}
        <label>Email<input name="email" type="email" required autocomplete="email"></label>
        <label>Password${reg ? ' (8+ characters)' : ''}<input name="password" type="password" required minlength="${reg ? 8 : 1}" autocomplete="${reg ? 'new-password' : 'current-password'}"></label>
        <p class="error" id="authError" role="alert"></p>
        <button class="btn" type="submit">${reg ? 'Create account' : 'Log in'}</button>
        <p class="note">${reg ? 'Already registered? <a href="#/login">Log in</a>' : 'New here? <a href="#/register">Create an account</a>'}</p>
      </form></section>`;
  $('#authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.reportValidity(); return; }
    try {
      const data = await api('/auth/' + mode, { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
      session.set(data); renderNav();
      if (reg) { location.hash = '#/browse'; showModal({ icon: 'check', title: `Welcome, ${data.user.name.split(' ')[0]}`, body: 'Your account is ready. Report something you lost or found, or browse what others have posted.', actions: [{ label: 'Report an item', href: '#/report', primary: true }, { label: 'Browse items', value: 'close' }] }); }
      else { toast('Welcome back.'); location.hash = '#/dashboard'; }
    } catch (err) { $('#authError').textContent = err.message; }
  });
}

// ---------- router ----------
async function route() {
  const [path, query = ''] = location.hash.slice(1).split('?');
  const parts = path.split('/').filter(Boolean);
  const name = parts[0] || 'home';
  const page = pages[name];
  renderNav();
  $('#nav').classList.remove('open'); $('#navToggle').setAttribute('aria-expanded', 'false');
  if (!page) { main.innerHTML = empty('Page not found', 'That page does not exist.', '#/', 'Go home'); return; }
  main.className = name === 'home' ? '' : 'sheet';
  void main.offsetWidth; main.classList.add('enter');
  try { await page(new URLSearchParams(query), parts[1]); }
  catch (err) { if (err.status === 401) return needLogin(); main.innerHTML = empty('Something went wrong', esc(err.message), '#/', 'Go home'); }
  enhance(main);
  window.scrollTo(0, 0);
}

$('#navToggle').addEventListener('click', () => {
  const open = $('#nav').classList.toggle('open'); $('#navToggle').setAttribute('aria-expanded', open);
});
window.addEventListener('hashchange', route);
initFX();
api('/meta').then((m) => { categories = m.categories; }).finally(route);
