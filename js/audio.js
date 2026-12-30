/** Shuffled music, menu sounds and arena sound. Browsers only allow audio after the visitor has clicked or typed. */
(function (Hoops) {
  'use strict';
  const EFFECTS = ['crowd', 'cheer', 'groan', 'bounce', 'swish', 'rim', 'squeak', 'whistle', 'dunk'];
  const UI = ['ui-move', 'ui-select', 'ui-back', 'ui-start'];
  const STORE = 'hoops-audio', { songs: SONGS = [], volume = 45 } = Hoops.DATA.media;
  const ignore = () => {};
  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  class Sound {
    constructor() {
      this.settings = { music: true, musicVolume: volume, effects: true, effectsVolume: 60, last: null };
      this.restore();
      this.listeners = {}; this.buffers = {}; this.unlocked = false; this.unlockedAt = Infinity;
      const songs = (SONGS.length ? SONGS : ['']).map((src) => ({ id: src, src, failed: !src }));
      this.tracks = shuffle(songs); this.index = 0;
      if (this.tracks[0].id === this.settings.last) this.tracks.push(this.tracks.shift()); // never open with the song the last visit ended on

      // One audio element for the whole playlist: two songs can never overlap.
      const el = (this.music = new Audio());
      el.preload = 'none'; this.level = 0; this.turn = 0; this.loaded = null; this.blocked = false;
      el.addEventListener('playing', () => this.emit('state'));
      el.addEventListener('ended', () => this.step(1));
      el.addEventListener('error', () => { if (this.loaded && el.getAttribute('src')) this.fail(this.loaded); });
      document.addEventListener('visibilitychange', () => this.refresh());
      // When the browser refuses to play, the next press starts the song. Listening from the start puts this ahead of the
      // menu, which keeps its keys to itself. On touch screens the release counts as the press.
      for (const type of ['pointerup', 'click', 'keydown']) addEventListener(type, () => { if (!this.blocked) return; this.blocked = false; this.unlockedAt = performance.now(); this.apply(); }, true);

      this.loadInterface();
    }

    // Settings ---------------------------------------------------------------
    restore() {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { /* storage unavailable */ }
      if (!saved || typeof saved !== 'object') return;
      if (Number.isFinite(saved.musicVolume)) this.settings.musicVolume = Math.max(0, Math.min(100, saved.musicVolume));
      if (typeof saved.last === 'string') this.settings.last = saved.last;
    }
    save() { try { localStorage.setItem(STORE, JSON.stringify(this.settings)); } catch { /* storage unavailable */ } }

    /** The only event is 'state': playing, paused, another song or another volume. Returns a function that unsubscribes. */
    on(event, fn) { (this.listeners[event] = this.listeners[event] || new Set()).add(fn); return () => this.listeners[event].delete(fn); }
    emit(event) { for (const fn of this.listeners[event] || []) fn(this); }

    // Playlist ---------------------------------------------------------------
    get current() { return this.tracks[this.index]; }
    /** 'ready' before the first gesture, then 'playing' | 'paused' | 'loading' | 'error'. */
    get status() {
      if (!this.unlocked || this.blocked || this.held) return 'ready';
      if (!this.settings.music || document.hidden) return 'paused';
      if (this.current.failed) return 'error';
      return this.loaded === this.current && !this.music.paused && this.music.readyState > 2 ? 'playing' : 'loading';
    }
    get playing() { return this.status === 'playing'; }
    /** Pass the time the press began, so that the very press which unlocks the audio does not stop it again. */
    toggle(pressedAt = Infinity) {
      const justStarted = this.settings.music && (!this.unlocked || this.blocked || this.unlockedAt >= pressedAt);
      this.settings.music = justStarted || !this.settings.music;
      if (this.settings.music && this.current.failed) for (const t of this.tracks) t.failed = false; // perhaps the network is back
      this.unlock(); this.apply();
    }
    next() { this.settings.music = true; this.step(1); this.unlock(); }
    /** Back to the start of the song, or to the one before when it has only just begun. */
    previous() {
      this.settings.music = true;
      if (this.loaded === this.current && this.music.currentTime > 3) this.restart(); else this.step(-1);
      this.unlock();
    }
    restart() { this.music.currentTime = 0; this.sync(); }

    /** While `held`, the title song has the floor. */
    /** Call during a press: some phones only let a song start later if it was first started by one. */
    prime() {
      const el = this.music; if (!this.held || !this.loaded) return;
      el.muted = true; el.play().then(() => { if (this.held) el.pause(); el.muted = false; }, () => { el.muted = false; });
    }

    /** Moves to the nearest song that works. With a single one it starts over. */
    step(direction) {
      const n = this.tracks.length;
      for (let k = 1; k <= n; k++) {
        const i = (((this.index + direction * k) % n) + n) % n;
        if (this.tracks[i].failed) continue;
        if (i === this.index) this.restart(); else if (direction > 0 && i < this.index) this.reshuffle(); else this.change(i);
        return;
      }
      this.sync(); // nothing left to play: stops the element and reports the state
    }
    /** Every song has had its turn: a new order, which does not begin with the song that just ended. */
    reshuffle() {
      const last = this.current; this.tracks = shuffle(this.tracks);
      if (this.tracks[0] === last) this.tracks.push(this.tracks.shift());
      this.change(Math.max(0, this.tracks.findIndex((t) => !t.failed)));
    }
    change(i) { this.index = i; this.sync(); }
    fail(track) {
      if (track.failed || !this.tracks.includes(track)) return;
      track.failed = true;
      if (track === this.current) this.step(1);
    }

    /** Brings the audio element in line with the chosen song and settings. A newer call replaces an unfinished one. */
    async sync() {
      const turn = ++this.turn, el = this.music, track = this.current;
      const wanted = this.unlocked && !this.held && this.settings.music && !document.hidden && !track.failed;
      if (!wanted || this.loaded !== track) {
        if (!el.paused) { await this.fade(0, document.hidden ? 0 : 130); if (turn !== this.turn) return; el.pause(); }
        if (!wanted) { this.emit('state'); return; }
        this.load(track);
      }
      try { await el.play(); } catch (error) {
        if (turn !== this.turn) return;
        if (error.name === 'NotAllowedError') this.blocked = true; else if (error.name === 'NotSupportedError') this.fail(track);
        this.emit('state'); return;
      }
      if (turn !== this.turn) return;
      this.blocked = false; this.emit('state'); this.fade(1, 180);
    }
    load(track) { this.loaded = track; this.settings.last = track.id; this.save(); this.level = 0; this.setVolume(); this.music.src = track.src; }
    setVolume() { this.music.volume = Math.pow(this.settings.musicVolume / 100, 1.5) * this.level; }
    fade(target, ms) {
      if (this.endFade) this.endFade();
      return new Promise((resolve) => {
        const from = this.level, start = performance.now();
        const finish = () => { clearInterval(timer); this.endFade = null; resolve(); };
        const tick = () => {
          const k = ms ? Math.min(1, (performance.now() - start) / ms) : 1;
          this.level = from + (target - from) * k; this.setVolume(); if (k === 1) finish();
        };
        const timer = setInterval(tick, 16); this.endFade = finish; tick();
      });
    }

    /** Begins fetching the first song, so that it starts at once later. */
    prepare() { if (!this.loaded && this.current.src) { this.music.preload = 'auto'; this.load(this.current); } }

    // Unlocking and effects ----------------------------------------------------
    /** Call from a click or key press. */
    unlock() {
      if (this.unlocked) return;
      this.unlocked = true; this.unlockedAt = performance.now();
      try {
        const c = (this.context = new AudioContext());
        this.master = c.createGain(); this.master.gain.value = this.effectsLevel();
        const limiter = c.createDynamicsCompressor(); this.master.connect(limiter).connect(c.destination);
        this.court = c.createGain(); this.court.gain.value = 0; this.court.connect(this.master); // crowd and ball, silent outside a match
        this.crowd = c.createGain(); this.crowd.gain.value = 0.3; this.crowd.connect(this.court);
        for (const name of EFFECTS) this.fetchBuffer(name, c).then((b) => { if (b && name === 'crowd') this.startCrowd(b); });
      } catch { this.context = null; }
      this.apply();
    }
    fetchBuffer(name, context) {
      return fetch(`assets/${name}.mp3`).then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })
        .then((b) => context.decodeAudioData(b)).then((b) => (this.buffers[name] = b)).catch(() => null);
    }
    /** Menu sounds are decoded ahead of time, so even the first press has its sound. */
    loadInterface() {
      try { const c = new OfflineAudioContext(1, 1, 44100); for (const name of UI) this.fetchBuffer(name, c); } catch { /* no Web Audio */ }
    }
    startCrowd(buffer) { const s = this.context.createBufferSource(); s.buffer = buffer; s.loop = true; s.loopStart = 0.05; s.loopEnd = buffer.duration - 0.05; s.connect(this.crowd); s.start(); }
    /** The volume control sets the arena as well as the music. */
    effectsLevel() { return this.settings.effects && !document.hidden ? Math.pow(this.settings.effectsVolume / 100, 1.3) * 1.2 * Math.min(1.5, this.settings.musicVolume / 45) : 0; }

    /** Call after changing `settings`. */
    apply() { this.save(); this.refresh(); }
    refresh() {
      if (!this.unlocked) { this.emit('state'); return; }
      this.setVolume(); this.sync();
      if (!this.context) return;
      const level = this.effectsLevel();
      if (level && this.context.state !== 'running') this.context.resume().catch(ignore);
      this.master.gain.setTargetAtTime(level, this.context.currentTime, 0.08);
    }

    play(name, volume = 1, rate = 1, pan = 0) {
      const menu = name.startsWith('ui-');
      if (!this.context || !this.settings.effects || !this.buffers[name] || document.hidden || !(menu || this.inMatch)) return;
      const c = this.context, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
      const vary = menu ? 1 : 0.95 + Math.random() * 0.1; // court sounds never repeat exactly, menu sounds do
      s.buffer = this.buffers[name]; s.playbackRate.value = rate * vary; g.gain.value = volume; p.pan.value = Math.max(-0.6, Math.min(0.6, pan));
      s.connect(g).connect(p).connect(menu ? this.master : this.court); s.start();
    }

    /** Called on every step. Outside a match only the music is heard. */
    setCrowd(hype, inMatch) {
      this.inMatch = inMatch; if (!this.context) return;
      const now = this.context.currentTime;
      this.court.gain.setTargetAtTime(inMatch ? 1 : 0, now, 0.15); this.crowd.gain.setTargetAtTime(0.34 + hype * 0.35, now, 0.3);
    }
  }
  Hoops.Sound = Sound;
})(window.Hoops);
