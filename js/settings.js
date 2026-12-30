/** Match options and colours, saved in this browser. Listen with settings.on(key, fn). */
(function (Hoops) {
  'use strict';
  const STORE = 'hoops-settings';
  const start = Hoops.DATA.game.start; // what a first visit begins with, from data/game.json
  const DEFAULTS = {
    mode: start.players === 1 ? 1 : 5, // players per side
    difficulty: ['rookie', 'pro', 'allstar'].includes(start.difficulty) ? start.difficulty : 'pro',
    minutes: [2, 3, 5].includes(start.minutes) ? start.minutes : 3,
    theme: Hoops.theme, // a scheme in data/colours.json
    quality: 'auto', // lowers itself on slow devices; not saved
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
  const SAVED = ['mode', 'difficulty', 'minutes', 'theme'];
  const ALLOWED = { mode: [5, 1], difficulty: ['rookie', 'pro', 'allstar'], minutes: [2, 3, 5], theme: Object.keys(Hoops.THEMES), quality: ['auto', 'high', 'low'], motion: [true, false] };

  class Settings {
    constructor() {
      this.values = { ...DEFAULTS }; this.listeners = {};
      try {
        const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
        for (const k of SAVED) if (ALLOWED[k].includes(saved[k])) this.values[k] = saved[k];
      } catch { /* storage unavailable */ }
      Hoops.setTheme(this.values.theme); this.on('theme', Hoops.setTheme);
    }
    get(key) { return this.values[key]; }
    set(key, value) {
      if (!ALLOWED[key] || !ALLOWED[key].includes(value) || this.values[key] === value) return;
      this.values[key] = value;
      try { localStorage.setItem(STORE, JSON.stringify(this.values)); } catch { /* storage unavailable */ }
      (this.listeners[key] || []).forEach((fn) => fn(value));
    }
    on(key, fn) { (this.listeners[key] ||= []).push(fn); }
  }
  Hoops.Settings = Settings;
})(window.Hoops);
