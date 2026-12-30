/**
 * The way in. A plain cover hides the page until the arena is ready. The title screen then does the rest, on the first visit only.
 * If the browser lets the song play, the logo fills straight away and a press then opens the menu. If not, the first press
 * starts the song and the fill, and the menu follows by itself. The fill cannot be skipped.
 * The song and the time are in data/media.json, the looks in css/loading.css.
 *
 * Browsers only allow sound after a press, so the song may have to wait for one. A scroll does not count as a press.
 */
(function () {
  'use strict';
  const Hoops = window.Hoops;
  let finished; Hoops.loading = new Promise((resolve) => { finished = resolve; });
  Hoops.loaded = () => {};
  /** True for the first event of a scroll. One turn of the wheel sends many events, and a trackpad glides on after the hand has left. Uses the time of the event itself, which stays right when the page is busy. */
  let wheeled = -1e4; Hoops.freshScroll = (e) => { const fresh = e.timeStamp - wheeled > 300; wheeled = Math.max(wheeled, e.timeStamp); return fresh; };
  if (new URLSearchParams(location.search).has('test')) { finished(); return; }

  const make = (tag, className, parent) => { const n = document.createElement(tag); n.className = className; if (parent) parent.append(n); return n; };
  const cover = make('div', 'loading'); cover.setAttribute('role', 'status'); cover.setAttribute('aria-label', 'Loading');
  make('i', 'logo', cover); document.body.append(cover);

  let song = null, seconds = 3, sound = null, state = 'waiting', timer = 0, title = null, label = '';
  const media = Hoops.fetched.media.then(({ loading = {} }) => {
    seconds = Math.max(1, loading.seconds ?? 3);
    if (loading.song) { song = new Audio(loading.song); song.loop = true; song.preload = 'auto'; }
  }).catch(() => {}); // start.js explains what is wrong with the file

  /** The page calls this once the arena and menu are ready. If it never does, the cover still leaves. */
  Hoops.loaded = () => media.then(() => { cover.classList.add('out'); setTimeout(() => cover.remove(), 520); finished(); });
  /** Something went wrong: uncover at once. */
  Hoops.cancelLoading = () => cover.remove();

  const play = () => (song && !document.hidden ? song.play() : Promise.reject());
  const retry = () => play().catch(() => {});
  const volume = () => { if (song && state !== 'done') song.volume = Math.min(1, sound.settings.musicVolume / 45); }; // full at the starting volume
  function end() {
    if (!sound || state === 'done') return;
    state = 'done'; clearTimeout(timer);
    title.classList.remove('entering'); title.querySelector('.prompt').textContent = label;
    sound.held = false; sound.apply();
    const old = song, from = performance.now(), top = old && old.volume;
    const fade = old && setInterval(() => { const left = 1 - (performance.now() - from) / 900; if (left > 0) old.volume = top * left; else { clearInterval(fade); old.pause(); } }, 30);
  }
  /** The logo fills, then `then` runs. The invitation is out of sight meanwhile. */
  function fill(then) {
    state = 'filling'; title.style.setProperty('--fill', `${seconds}s`); title.classList.add('entering');
    timer = setTimeout(() => { title.classList.remove('entering'); then(); }, seconds * 1000);
  }

  Hoops.entrance = {
    /** The title is the first screen: its song plays, and the music player's songs wait. */
    open(player, panel) {
      sound = player; title = panel; label = title.querySelector('.prompt').textContent; sound.held = true; volume();
      play().then(() => { if (state === 'waiting') fill(() => { state = 'ready'; }); }, () => {}); // refused: it waits for a press
      sound.on('state', volume);
      document.addEventListener('visibilitychange', () => { if (state === 'done' || !song) return; if (document.hidden) song.pause(); else retry(); });
    },
    /** A press on the title. False once the entrance is over, and the press then opens the menu as usual. */
    press(done) {
      if (!sound || state === 'done') return false;
      sound.prime();
      if (state === 'ready') { end(); done(); return true; }
      if (song && song.paused) retry();
      if (state === 'waiting') fill(() => { end(); done(); });
      return true; // presses during the fill change nothing
    },
    end,
  };
})();
