/* 세 페이지가 같이 쓰는 움직임 */
window.site = (() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mouse = matchMedia('(pointer: fine)').matches;

  /* 진행 막대, 현재 메뉴 */
  const prog = document.createElement('div'); prog.id = 'prog'; document.body.prepend(prog);
  const navLinks = $$('nav.top .links a[href^="#"]');
  let ticking = false;
  function onScroll() {
    const h = document.documentElement.scrollHeight - innerHeight;
    prog.style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`;
    let cur = null;
    for (const a of navLinks) {
      const s = document.getElementById(a.getAttribute('href').slice(1));
      if (s && s.getBoundingClientRect().top < innerHeight * .4) cur = a;
    }
    navLinks.forEach(a => a.classList.toggle('cur', a === cur));
    ticking = false;
  }
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, {passive: true});
  onScroll();

  /* 커서 링 */
  if (mouse && !still) {
    const ring = document.createElement('div'); ring.id = 'ring'; ring.setAttribute('aria-hidden', 'true'); document.body.append(ring);
    let rx = 0, ry = 0, tx = 0, ty = 0;
    addEventListener('pointermove', e => {
      tx = e.clientX; ty = e.clientY; ring.classList.add('on');
      ring.classList.toggle('big', !!e.target.closest('a,button,.drag,[data-hot]'));
    });
    document.addEventListener('pointerleave', () => ring.classList.remove('on'));
    (function follow() {
      rx += (tx - rx) * .2; ry += (ty - ry) * .2;
      ring.style.transform = `translate(${rx}px,${ry}px)`;
      requestAnimationFrame(follow);
    })();
  }

  /* 등장, 숫자 올라가기 */
  const reveal = () => {
    if (still || !('IntersectionObserver' in window)) return;
    document.body.classList.add('prep');
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('show'); io.unobserve(e.target); } }), {threshold: .15});
    $$('.rise').forEach(el => io.observe(el));
    const nio = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      nio.unobserve(e.target);
      const el = e.target, end = +el.dataset.n, dec = (el.dataset.n.split('.')[1] || '').length, t0 = performance.now();
      const step = t => {
        const k = Math.min(1, (t - t0) / 1400), v = end * (1 - (1 - k) ** 3);
        el.textContent = v.toLocaleString('ko-KR', {minimumFractionDigits: dec, maximumFractionDigits: dec});
        if (k < 1) requestAnimationFrame(step);
      };
      el.textContent = '0'; requestAnimationFrame(step);
    }), {threshold: 1});
    $$('[data-n]').forEach(el => nio.observe(el));
  };

  /* 페이지 넘김: 누른 자리에서 색이 퍼지고, 다음 페이지에서 걷힘 */
  const KEY = 'veil';
  function go(href, color, x, y) {
    if (still) { location.href = href; return; }
    try { sessionStorage.setItem(KEY, color); } catch (e) {}
    const v = document.createElement('div');
    v.className = 'veil'; v.style.setProperty('--c', color);
    document.body.append(v);
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    v.animate([{clipPath: `circle(0px at ${x}px ${y}px)`}, {clipPath: `circle(${r}px at ${x}px ${y}px)`}], {duration: 650, easing: 'cubic-bezier(.7,0,.3,1)', fill: 'forwards'})
      .onfinish = () => { location.href = href; };
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-go]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault();
    const x = e.clientX || innerWidth / 2, y = e.clientY || innerHeight / 2;
    go(a.getAttribute('href'), a.dataset.go, x, y);
  });
  let c = null;
  try { c = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch (e) {}
  if (c && !still) {
    const v = document.createElement('div');
    v.className = 'veil'; v.style.setProperty('--c', c);
    document.body.append(v);
    v.animate([{clipPath: 'inset(0 0 0 0)'}, {clipPath: 'inset(0 0 100% 0)'}], {duration: 700, delay: 80, easing: 'cubic-bezier(.7,0,.3,1)', fill: 'forwards'})
      .onfinish = () => v.remove();
  }
  addEventListener('pageshow', e => { if (e.persisted) $$('.veil').forEach(v => v.remove()); });

  /* 마우스로 끌어 옮기기 */
  function draggable(el) {
    let sx, sy, ox, oy;
    el.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') return;
      e.preventDefault();
      const st = getComputedStyle(el);
      ox = parseFloat(st.getPropertyValue('--dx')) || 0; oy = parseFloat(st.getPropertyValue('--dy')) || 0;
      sx = e.clientX; sy = e.clientY;
      el.setPointerCapture(e.pointerId); el.classList.add('held'); el.style.setProperty('--r', '0deg');
    });
    el.addEventListener('pointermove', e => {
      if (!el.classList.contains('held')) return;
      el.style.setProperty('--dx', ox + e.clientX - sx + 'px');
      el.style.setProperty('--dy', oy + e.clientY - sy + 'px');
    });
    el.addEventListener('pointerup', () => { el.classList.remove('held'); el.style.setProperty('--r', (Math.random() * 6 - 3).toFixed(1) + 'deg'); });
    el.addEventListener('lostpointercapture', () => el.classList.remove('held'));
  }

  /* 별 하늘 캔버스 */
  function stars(canvas) {
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, run = false, raf = 0, list = [], shoot = {on: false};
    function size() {
      const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
      w = r.width; h = r.height; canvas.width = w * d; canvas.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0);
      list = Array.from({length: Math.round(w * h / 5000)}, () => ({x: Math.random() * w, y: Math.random() * h * .85, r: Math.random() * 1.4 + .3, sp: Math.random() * 1.5 + .3, ph: Math.random() * 6, big: Math.random() < .08}));
      if (!run) draw(0);
    }
    function draw(t) {
      ctx.clearRect(0, 0, w, h);
      for (const s of list) {
        ctx.globalAlpha = .25 + .75 * Math.abs(Math.sin(t / 900 * s.sp + s.ph));
        ctx.fillStyle = s.big ? '#f3dcc4' : '#fff';
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill();
      }
      if (!shoot.on && Math.random() < .006) Object.assign(shoot, {on: true, x: Math.random() * w * .7 + w * .2, y: Math.random() * h * .3, life: 0});
      if (shoot.on && run) {
        shoot.life++; shoot.x -= 9; shoot.y += 4;
        const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x + 120, shoot.y - 54);
        g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = Math.max(0, 1 - shoot.life / 45); ctx.strokeStyle = g; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(shoot.x + 120, shoot.y - 54); ctx.stroke();
        if (shoot.life > 45) shoot.on = false;
      }
      ctx.globalAlpha = 1;
    }
    function loop(t) { draw(t); if (run) raf = requestAnimationFrame(loop); }
    const ro = new ResizeObserver(size); ro.observe(canvas);
    const io = new IntersectionObserver(es => {
      const vis = es[0].isIntersecting;
      if (vis && !run && !still) { run = true; raf = requestAnimationFrame(loop); }
      else if (!vis) { run = false; cancelAnimationFrame(raf); }
    });
    io.observe(canvas);
  }

  return {$, $$, still, mouse, reveal, draggable, stars};
})();
