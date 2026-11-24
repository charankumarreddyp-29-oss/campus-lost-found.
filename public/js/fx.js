// Visual effects: orbit cursor, particle field, card tilt, reveal/count-up, modals.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const make = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

export function initFX() {
  initParticles();
  if (fine) initCursor();
  initPointerEffects();
}

/* ---- Orbit cursor: glowing 3D sphere + lagging ring that tilts with motion and carries a satellite ---- */
function initCursor() {
  const core = make('div', 'cursor-core'), ring = make('div', 'cursor-ring'), label = make('div', 'cursor-label');
  ring.innerHTML = '<span class="orbit"></span>';
  document.body.append(ring, core, label);
  const root = document.documentElement;
  root.classList.add('has-cursor');
  let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y;
  addEventListener('pointermove', (e) => {
    x = e.clientX; y = e.clientY;
    if (!root.classList.contains('cursor-on')) { rx = x; ry = y; root.classList.add('cursor-on'); }
    const t = e.target.closest?.('[data-cursor]');
    const link = e.target.closest?.('a,button,select,[role=tab],label,input[type=file]');
    label.textContent = t ? t.dataset.cursor : '';
    ring.classList.toggle('label', !!t);
    ring.classList.toggle('hover', !!link && !t);
    label.classList.toggle('show', !!t);
  });
  document.documentElement.addEventListener('mouseleave', () => root.classList.remove('cursor-on'));
  addEventListener('pointerdown', (e) => { core.classList.add('down'); ripple(e.clientX, e.clientY); });
  addEventListener('pointerup', () => core.classList.remove('down'));
  (function loop() {
    rx += (x - rx) * (reduce ? 1 : 0.16);
    ry += (y - ry) * (reduce ? 1 : 0.16);
    const tiltY = reduce ? 0 : clamp((x - rx) * 1.4, -60, 60), tiltX = reduce ? 0 : clamp((ry - y) * 1.4, -60, 60);
    core.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
    ring.style.transform = `translate3d(${rx}px,${ry}px,0) translate(-50%,-50%) perspective(150px) rotateX(${tiltX}deg) rotateY(${tiltY}deg)`;
    label.style.transform = `translate3d(${rx}px,${ry}px,0) translate(-50%,-50%)`;
    requestAnimationFrame(loop);
  })();
}

function ripple(x, y) {
  if (reduce) return;
  const r = make('div', 'pop-ripple');
  r.style.left = x + 'px'; r.style.top = y + 'px';
  document.body.append(r);
  r.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: .8 }, { transform: 'translate(-50%,-50%) scale(1.6)', opacity: 0 }], { duration: 520, easing: 'ease-out' }).onfinish = () => r.remove();
}

export function burst(x, y, n = 16) {
  if (reduce) return;
  for (let i = 0; i < n; i++) {
    const d = make('div', 'confetti');
    d.style.left = x + 'px'; d.style.top = y + 'px';
    d.style.background = i % 3 ? '#FFD60A' : '#fff';
    document.body.append(d);
    const a = Math.random() * Math.PI * 2, dist = 70 + Math.random() * 90;
    d.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * dist}px,${Math.sin(a) * dist + 30}px) scale(.2)`, opacity: 0 }],
      { duration: 700 + Math.random() * 400, easing: 'cubic-bezier(.2,.8,.2,1)' }).onfinish = () => d.remove();
  }
}

/* ---- Drifting particle field behind the page ---- */
function initParticles() {
  const cv = document.getElementById('bg');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  let w, h, dots = [], mx = -999, my = -999;
  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight; cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dots = Array.from({ length: Math.min(46, Math.round(w / 32)) }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.4,
      vx: (Math.random() - .5) * .3, vy: (Math.random() - .5) * .3, c: Math.random() > .7 ? '255,214,10' : '255,255,255'
    }));
  };
  size(); addEventListener('resize', size);
  addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; });
  const draw = () => {
    ctx.clearRect(0, 0, w, h);
    for (const p of dots) {
      if (!reduce) {
        const dx = p.x - mx, dy = p.y - my, d = Math.hypot(dx, dy);
        if (d < 130) { p.x += dx / d * 1.4; p.y += dy / d * 1.4; }
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
      }
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fillStyle = `rgba(${p.c},.55)`; ctx.fill();
    }
    ctx.lineWidth = 1;
    for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) {
      const d = Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y);
      if (d < 110) { ctx.strokeStyle = `rgba(255,255,255,${.12 * (1 - d / 110)})`; ctx.beginPath(); ctx.moveTo(dots[i].x, dots[i].y); ctx.lineTo(dots[j].x, dots[j].y); ctx.stroke(); }
    }
    if (!reduce) requestAnimationFrame(draw);
  };
  draw();
}

/* ---- 3D card tilt with glare + hero carousel parallax (one delegated listener) ---- */
function initPointerEffects() {
  if (reduce || !fine) return;
  let current = null;
  const clear = (el) => ['--rx', '--ry', '--ty'].forEach((k) => el.style.removeProperty(k));
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest?.('.tag');
    if (current && current !== card) { clear(current); current = null; }
    if (card) {
      const r = card.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      card.style.setProperty('--ry', (px - .5) * 14 + 'deg'); card.style.setProperty('--rx', (.5 - py) * 14 + 'deg');
      card.style.setProperty('--ty', '-6px'); card.style.setProperty('--mx', px * 100 + '%'); card.style.setProperty('--my', py * 100 + '%');
      current = card;
    }
    const tilt = document.querySelector('.ring-tilt');
    if (tilt) tilt.style.transform = `rotateX(${(.5 - e.clientY / innerHeight) * 14}deg) rotateY(${(e.clientX / innerWidth - .5) * 20}deg)`;
  });
}

/* ---- Reveal on scroll and count-up numbers ---- */
let io;
export function enhance(root = document) {
  io ||= new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in'); io.unobserve(e.target);
      if ('count' in e.target.dataset) countUp(e.target);
    }
  }, { threshold: .12 });
  root.querySelectorAll('.reveal:not(.in), [data-count]:not(.counted)').forEach((el) => {
    if (reduce) { el.classList.add('in', 'counted'); if ('count' in el.dataset) el.textContent = el.dataset.count; return; }
    io.observe(el);
  });
}
function countUp(el) {
  el.classList.add('counted');
  const to = +el.dataset.count, t0 = performance.now();
  (function step(t) {
    const k = Math.min(1, (t - t0) / 1100);
    el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  })(t0);
}

/* ---- Pop-up modal: resolves with the chosen action's value (or null if dismissed) ---- */
const icons = {
  check: '<svg class="m-icon ok" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l8 8 14-16"/></svg>',
  warn: '<svg class="m-icon warn" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M26 15v14M26 36v1"/></svg>'
};
export function showModal({ icon = 'check', title, body, actions = [{ label: 'Close', value: 'close', primary: true }] }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const back = make('div', 'modal-backdrop');
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">${icons[icon] || ''}<h2 id="mt"></h2><p></p><div class="modal-actions"></div></div>`;
    const card = back.firstChild;
    card.querySelector('h2').textContent = title; card.querySelector('p').textContent = body;
    const buttons = actions.map((a) => {
      const b = make('button', 'btn' + (a.primary ? '' : ' ghost') + (a.danger ? ' danger-fill' : ''));
      b.type = 'button'; b.textContent = a.label; card.querySelector('.modal-actions').append(b);
      b.addEventListener('click', () => { if (a.href) location.hash = a.href; done(a.value ?? null); });
      return b;
    });
    const done = (v) => {
      document.removeEventListener('keydown', onKey); back.classList.add('out');
      setTimeout(() => { back.remove(); prev?.focus?.(); resolve(v); }, 160);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') done(null);
      if (e.key === 'Tab') { const i = buttons.indexOf(document.activeElement); e.preventDefault(); buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus(); }
    };
    back.addEventListener('pointerdown', (e) => { if (e.target === back) done(null); });
    document.addEventListener('keydown', onKey);
    document.body.append(back); buttons[0].focus();
    if (icon === 'check') { const r = card.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + 50); }
  });
}
export const confirmModal = (title, body, label = 'Confirm') =>
  showModal({ icon: 'warn', title, body, actions: [{ label: 'Cancel', value: false }, { label, value: true, primary: true, danger: true }] });
