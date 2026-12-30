/**
 * The loading screen: pictures that drift and fade into one another while the site gets ready behind them, with a song.
 * The pictures, the song and the timing are in data/media.json, the looks in css/loading.css.
 *
 * Browsers only allow sound after a press, so when the song is refused the first picture asks for one. Scrolling works
 * too, but browsers do not count it as a press: the song then waits for the first key, click or tap.
 * When the time is up and the site is ready, the logo goes and the pictures repeat until a press or a scroll brings in the title.
 */
(function () {
  'use strict';
  const FADE = 0.35, Hoops = window.Hoops; // seconds
  let finished; Hoops.loading = new Promise((resolve) => { finished = resolve; });
  Hoops.loaded = () => {};
  /** True for the first event of a scroll. One turn of the wheel sends many events, and a trackpad glides on after the hand has left. Uses the time of the event itself, which stays right when the page is busy. */
  let wheeled = -1e4; Hoops.freshScroll = (e) => { const fresh = e.timeStamp - wheeled > 300; wheeled = Math.max(wheeled, e.timeStamp); return fresh; };
  if (new URLSearchParams(location.search).has('test')) { finished(false); return; }

  const make = (tag, className, parent) => { const n = document.createElement(tag); n.className = className; if (parent) parent.append(n); return n; };
  const root = make('div', 'loading'); root.setAttribute('role', 'status'); root.setAttribute('aria-label', 'Loading');
  document.body.append(root); root.tabIndex = -1;
  let song = null, SHOW = 3000, first = null;

  /** Picture by picture, in turn. Each fades in over the one before; the last one fades out to show the first again. */
  function build({ secondsPerPicture = 1.9, pictures = [] }) {
    const n = pictures.length, start = Math.floor(Math.random() * n), step = Math.max(1, secondsPerPicture), cycle = n > 1 ? n * step : step * 4, at = (s) => `${((s / cycle) * 100).toFixed(3)}%`;
    const style = make('style', '', root), moves = { right: ['translateX(-1.8%)', 'translateX(1.4%) scale(1.05)'], left: ['translateX(3%)', 'translateX(-3%) scale(1.03)'], rise: ['translateY(8%) scale(1.02)', 'translateY(-8%) scale(1.08)'] };
    style.textContent = `.loading { --step: ${step}s; --fade: ${FADE}s; --cycle: ${cycle}s; }
      @keyframes slide { 0% { opacity: 0; } ${at(FADE)}, ${at(step + FADE)} { opacity: 1; } ${at(step + FADE + 0.01)}, 100% { opacity: 0; } }
      @keyframes slide-last { 0% { opacity: 0; } ${at(FADE)}, ${at(step)} { opacity: 1; } ${at(step + FADE)}, 100% { opacity: 0; } }
      ${Object.entries(moves).map(([name, [from, to]]) => `@keyframes ${name} { 0% { transform: ${from}; } ${n > 1 ? `${at(step + FADE)}, ` : ''}100% { transform: ${to}; } }`).join(' ')}`;
    for (let i = 0; i < n; i++) { // a different picture leads each visit; the order stays the same
      const { file, layout = 'fill', background, logo, focus } = pictures[(start + i) % n], slide = make('div', `slide ${layout}${i && i === n - 1 ? ' last' : ''}${n === 1 ? ' only' : ''}`, root);
      slide.style.setProperty('--at', i); if (background) slide.style.background = background;
      if (logo) make('i', 'logo', slide).style.color = logo;
      const image = make('img', '', slide); image.alt = ''; image.decoding = 'async'; if (focus) image.style.objectPosition = focus;
      if (!i) { image.fetchPriority = 'high'; first = image; } image.src = file;
    }
  }
  const mark = make('div', 'mark', root); make('i', 'logo', mark); make('i', 'logo', make('div', '', make('div', 'level', mark)));

  let ready = false, playing = false, waiting = false, over = false, skipped = false, silent = false, prompt = null, started = 0, touch = null;

  function show() {
    if (playing) return;
    playing = true; started = performance.now();
    if (prompt) { prompt.remove(); prompt = null; }
    for (const s of root.querySelectorAll('.slide')) for (const a of s.getAnimations({ subtree: true })) a.currentTime = 0; // from the top, with the song
    root.style.setProperty('--show', `${(SHOW - 200) / 1000}s`); root.classList.add('run'); setTimeout(check, SHOW);
  }
  function ask() {
    prompt = make('button', 'prompt', root); prompt.type = 'button';
    prompt.textContent = matchMedia('(hover: none)').matches ? 'Tap or swipe' : 'Press any key or scroll'; prompt.focus({ preventScroll: true });
  }
  function check() {
    if (over || waiting || !ready || !playing) return;
    if (skipped) finish(); else if (performance.now() - started > SHOW - 60) { waiting = true; root.classList.add('ready'); root.removeAttribute('aria-label'); ask(); }
  }
  function finish() {
    over = true;
    setTimeout(() => { for (const type of BLOCKED) removeEventListener(type, press, LISTEN); }, 350); // a key held down must not go on to choose something
    root.classList.add('out'); setTimeout(() => root.remove(), 520); finished(true);
    const from = performance.now(), fade = song && setInterval(() => { const left = 1 - (performance.now() - from) / 900; if (left > 0) song.volume = left; else { clearInterval(fade); song.pause(); song.removeAttribute('src'); } }, 30);
  }
  /** Nothing behind the screen hears a press. The first one starts the song when it had to wait; the next skips ahead. */
  const BLOCKED = ['keydown', 'pointerdown', 'pointerup', 'click', 'wheel'], LISTEN = { capture: true, passive: false };
  function press(e) {
    if (e.type === 'keydown' && (e.key === 'Tab' || e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.key))) return;
    e.stopImmediatePropagation(); if (e.type === 'keydown') e.preventDefault();
    const fresh = e.type === 'wheel' && Hoops.freshScroll(e);
    if (e.type === 'pointerdown') touch = e.pointerType === 'touch' ? [e.clientX, e.clientY] : null;
    if (over || e.repeat || e.type === 'pointerdown') return;
    if (e.type === 'pointerup' && !(touch && Math.hypot(e.clientX - touch[0], e.clientY - touch[1]) > 24)) return; // a tap arrives as a click, a swipe does not
    if (e.type === 'wheel') { // counts only when asked for
      e.preventDefault(); if (!fresh || !prompt) return;
    } else if (silent && !waiting) { listen(); return; } // the press that finally allows the song does not skip ahead
    if (waiting) finish(); else if (prompt) { listen(); show(); } else if (playing) { skipped = true; check(); }
  }
  function listen() { silent = false; if (song) song.play().catch(() => { silent = true; }); }
  for (const type of BLOCKED) addEventListener(type, press, LISTEN);
  document.addEventListener('visibilitychange', () => { if (over || !playing || !song) return; if (document.hidden) song.pause(); else song.play().catch(() => {}); });

  /** The page calls this once the arena and menu are ready. If it never does, the screen still leaves. */
  Hoops.loaded = () => { ready = true; check(); };
  /** Something went wrong: leave at once, without starting the site. */
  Hoops.cancelLoading = () => { over = true; for (const type of BLOCKED) removeEventListener(type, press, LISTEN); if (song) song.pause(); root.remove(); };

  Hoops.fetched.media.then(async ({ loading = {} }) => {
    SHOW = Math.max(1, loading.seconds ?? 3) * 1000; build(loading);
    if (loading.song) { song = new Audio(loading.song); song.loop = true; song.preload = 'auto'; }
    if (first) await Promise.race([first.decode().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
    root.classList.add('in');
    if (!song) { show(); return; }
    song.play().then(show, (error) => { if (error.name === 'NotAllowedError') ask(); else show(); });
  }).catch(() => {}); // start.js explains what is wrong with the file
})();
