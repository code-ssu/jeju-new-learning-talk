(function () {
  const $ = id => document.getElementById(id), body = document.body, W = window.World;
  const slides = [...document.querySelectorAll('.slide')], N = slides.length;
  const secs = slides.map(s => +s.dataset.sec);
  let n = 0, started = 0;

  slides.forEach((s, i) => {
    const b = document.createElement('button');
    b.setAttribute('aria-label', (i + 1) + '장');
    b.onclick = () => show(i + 1);
    $('dots').append(b);
  });
  const shot = new URLSearchParams(location.search).has('scene');
  if (shot) body.classList.add('shot');
  if (!W) body.classList.add('nogl');

  function show(i, instant) {
    i = Math.max(1, Math.min(N, i));
    if (i === n) return;
    if (n === 1 && !started) started = Date.now(); // 표지를 넘기면 시계 시작
    n = i;
    slides.forEach((s, k) => { s.classList.toggle('on', k === n - 1); s.setAttribute('aria-hidden', k !== n - 1); });
    [...$('dots').children].forEach((b, k) => k === n - 1 ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
    const top = slides[n - 1].classList.contains('top');
    body.classList.toggle('is-top', top);
    body.classList.toggle('is-dark', n === N);
    $('noteText').textContent = slides[n - 1].querySelector('aside').textContent;
    tick();
    history.replaceState(null, '', '#' + n);
    if (W) W.go(n, instant);
    else body.style.backgroundImage = `url(images/scene-${n}.jpg)`;
  }

  // 3D 위치에 붙는 이름표. 3D가 없으면 images/labels.js에 저장된 화면 비율을 사용
  const FIXED = window.LABEL_POS || {};
  function place() {
    slides[n - 1].querySelectorAll('.tag').forEach((t, i) => {
      let x, y;
      if (W) [x, y] = W.project(...t.dataset.a.split(',').map(Number));
      else {
        const p = (FIXED[n] || [])[i]; if (!p) return;
        const s = Math.max(innerWidth / 1600, innerHeight / 900);
        x = innerWidth / 2 + (p[0] - 0.5) * 1600 * s; y = innerHeight / 2 + (p[1] - 0.5) * 900 * s;
      }
      const w = t.offsetWidth / 2 + 6;
      t.style.left = Math.max(w, Math.min(innerWidth - w, x)) + 'px';
      t.style.top = y + 'px';
    });
  }

  const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  function tick() {
    const el = started ? (Date.now() - started) / 1000 + secs[0] : 0;
    $('clock').textContent = `${n} / ${N}   경과 ${mmss(el)}   이 장은 ${mmss(secs.slice(0, n).reduce((a, b) => a + b, 0))}까지`;
  }
  setInterval(tick, 500);

  const notes = () => { $('notes').hidden = !$('notes').hidden; };
  const full = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  $('prev').onclick = () => show(n - 1);
  $('next').onclick = () => show(n + 1);
  $('noteBtn').onclick = notes;
  $('fullBtn').onclick = full;
  $('deck').onclick = () => show(n + 1);
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.key === ' ' || e.key === 'Enter') && e.target.tagName === 'BUTTON') return;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) show(n + 1);
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) show(n - 1);
    else if (e.key === 'Home') show(1);
    else if (e.key === 'End') show(N);
    else if (e.code === 'KeyN') notes();
    else if (e.code === 'KeyF') full();
    else return;
    e.preventDefault();
  });
  let tx = 0;
  addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
  addEventListener('touchend', e => { const d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 60) show(n + (d < 0 ? 1 : -1)); });
  addEventListener('hashchange', () => show(+location.hash.slice(1) || 1));

  body.classList.add('boot'); // 첫 장은 기다림 없이 바로 표시
  show(+location.hash.slice(1) || 1, true);
  setTimeout(() => body.classList.remove('boot'), 1000);
  if (W) W.start(place);
  else { place(); addEventListener('resize', place); $('deck').addEventListener('click', place); setInterval(place, 300); }
})();
