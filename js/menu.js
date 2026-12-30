/**
 * The front end: title screen, main menu, portfolio screens, and the pause and result overlays.
 *
 * State changes at once; motion only decorates it. Every animation ends on the element's normal
 * style, so cancelling one halfway (someone mashing keys) can never leave a screen invisible.
 */
(function (Hoops) {
  'use strict';
  const LABELS = { play: 'Play', career: 'My Career', projects: 'Projects', audits: 'Audits', stack: 'Tech Stack', contact: 'Contact' };
  const { menu, career, projects, audits, skills, email, links } = Hoops.CONTENT;
  const FILLED = { play: true, career: career.length, projects: projects.length, audits: audits.length, stack: skills.length, contact: email || links.length }; // a screen with nothing to show is left out
  const SCREENS = (menu.length ? menu : Object.keys(LABELS).map((id) => ({ id }))).filter((m) => FILLED[m.id]).map((m) => [m.id, m.label || LABELS[m.id], m.text]);
  const IDS = SCREENS.map(([id]) => id);
  const DIFFICULTY = [['rookie', 'Rookie'], ['pro', 'Pro'], ['allstar', 'All-Star']];
  const MINUTES = [[2, '2 min'], [3, '3 min'], [5, '5 min']];
  const MODES = [[5, '5v5'], [1, '1v1']];
  const WIPE = 340; // ms, screen to screen
  const SWIFT = 'cubic-bezier(.2,.8,.2,1)';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 900px) and (min-height: 501px)');
  const touch = matchMedia('(pointer: coarse)').matches;
  const sum = (list, key) => list.reduce((total, item) => total + item[key], 0);
  const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  /** h('a.button', { href }, 'text', child): a small element builder. */
  function h(tag, props, ...children) {
    const [name, ...classes] = tag.split('.'), node = document.createElement(name);
    if (classes.length) node.className = classes.join(' ');
    for (const key in props) {
      const value = props[key];
      if (value === undefined || value === null) continue;
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key in node && !key.startsWith('aria')) node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children.flat().filter((c) => c !== null && c !== undefined));
    return node;
  }
  const button = (tag, props, ...children) => h(`button.${tag}`, { type: 'button', ...props }, ...children);

  /** A white plate that slides behind the chosen item of a list. */
  class Glider {
    constructor(host) { this.host = host; this.plate = h('i.glider', { 'aria-hidden': 'true' }); host.classList.add('glides'); host.prepend(this.plate); }
    to(item, instant) {
      if (this.item && this.item !== item) this.item.classList.remove('is-active');
      const first = !this.item; this.item = item;
      if (!item) { this.plate.style.opacity = 0; return; }
      item.classList.add('is-active');
      if (!item.offsetWidth) return; // not on screen yet; place() runs again when it is shown
      let x = 0, y = 0;
      for (let n = item; n && n !== this.host; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
      if (first || instant || !this.placed) { this.plate.style.transition = 'none'; }
      this.plate.style.transform = `translate(${x}px,${y}px) scale(${item.offsetWidth / 100},${item.offsetHeight / 100})`;
      this.plate.style.opacity = 1; this.placed = true;
      void this.plate.offsetWidth; this.plate.style.transition = '';
    }
    place() { this.to(this.item, true); }
  }

  class Menu {
    constructor({ settings, sound = {}, hooks = {} }) {
      Object.assign(this, { settings, sound, hooks });
      this.content = Hoops.CONTENT; this.projects = this.content.projects.flatMap((g) => g.items);
      this.view = 'hidden'; this.booted = false; this.focusId = IDS[0];
      this.gliders = []; this.syncs = []; this.motions = new Set(); this.pickers = {};

      this.root = document.getElementById('menu-root'); this.root.classList.toggle('touch', touch);
      this.panels = { title: this.buildTitle(), main: this.buildMain() };
      for (const [id, label] of SCREENS) this.panels[id] = this.buildScreen(id, label);
      this.band = h('i.band', { 'aria-hidden': 'true' });
      this.layer = h('div.layer', { hidden: true }, h('i.slab', { 'aria-hidden': 'true' }), Object.values(this.panels), h('div.band-clip', { 'aria-hidden': 'true' }, this.band));
      this.overlay = h('div.overlay', { hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'overlay-title' });
      this.intro = h('div.intro', { hidden: true, role: 'status' });
      this.root.append(this.layer, this.overlay, this.intro);

      window.addEventListener('keydown', (e) => this.onKey(e), true);
      window.addEventListener('keydown', (e) => this.returnFocus(e));
      window.addEventListener('click', (e) => { if (!(e.target.closest && e.target.closest('#player-root'))) this.begin(); }); // the title accepts a press anywhere
      // Some browsers click a button when Space comes up, even though its key press was already handled.
      window.addEventListener('keyup', (e) => { if (e.key === ' ' && this.root.contains(e.target) && e.target.matches('button, a')) e.preventDefault(); }, true);
      window.addEventListener('click', () => this.wake(), true);
      let from = null; // the title also accepts a scroll or a swipe
      window.addEventListener('wheel', (e) => { if (Hoops.freshScroll(e) && e.timeStamp - this.titleAt > 900) this.begin(); }, { passive: true }); // the title is seen for a moment, however long the scroll before it was
      window.addEventListener('pointerdown', (e) => { from = e.pointerType === 'touch' && this.view === 'title' && !e.target.closest('#player-root') ? [e.clientX, e.clientY] : null; }, true);
      window.addEventListener('pointerup', (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 24) { this.wake(); this.begin(); } from = null; }, true);
      const travel = () => this.travel(); // both fire for one step in history; the second finds nothing to do
      window.addEventListener('popstate', travel); window.addEventListener('hashchange', travel);
      new ResizeObserver(() => this.place()).observe(this.layer);
      if (document.fonts) document.fonts.ready.then(() => this.place());
      if (typeof sound.on === 'function') sound.on('state', () => this.sync());
    }

    /* Public ---------------------------------------------------------------- */

    /** Call once, when the page is ready. An address such as #projects opens that screen, otherwise the title. */
    start() { if (!this.booted) this.visit(this.route()); }
    visit(id) { const quietly = { record: false }; if (id === 'title') this.go('title', quietly); else if (id === 'main') this.main(undefined, quietly); else this.open(id, quietly); }
    title() { this.go('title'); }
    main(focusId, options) { if (IDS.includes(focusId)) this.focusId = focusId; this.go('main', options); }
    open(id, options) { if (IDS.includes(id)) { this.focusId = id; this.go(id, options); } }

    /** The interface leaves the screen so that the game can be seen. */
    hide() {
      this.booted = true; this.view = 'hidden'; this.preview = null; this.closeOverlay();
      if (this.layer.hidden || this.layer.inert) return;
      this.settle(); this.layer.inert = true;
      this.animate(this.layer, [{ transform: 'none' }, { transform: narrow.matches ? 'translateY(110%)' : 'translateX(-105%)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' }, () => { this.layer.hidden = true; });
    }

    pause({ score = [0, 0] } = {}) {
      if (this.view === 'pause' || this.starting) return;
      this.showOverlay('pause', 'Paused', [this.scoreLine(score)], [['Resume', () => this.resume()], ['Restart', () => this.restart()], ['Quit to menu', () => this.quit()]]);
    }
    result({ score = [0, 0], found = 0, total = this.projects.length } = {}) {
      const [us, them] = score, pips = h('span.pips', { 'aria-hidden': 'true' }, Array.from({ length: total }, (_, i) => h(i < found ? 'i.on' : 'i')));
      this.showOverlay('result', us > them ? 'You win' : us < them ? 'You lose' : 'Draw',
        [this.scoreLine(score, true), total ? h('div.found', {}, h('p', {}, `${found} of ${count(total, 'project')} found`), pips) : null].filter(Boolean),
        [['Play again', () => this.restart()], ['Quit to menu', () => this.quit()]]);
    }
    closeOverlay() {
      if (this.view === 'pause' || this.view === 'result') this.view = 'hidden';
      if (this.overlay.hidden || this.overlay.inert) return;
      this.overlay.inert = true;
      this.animate(this.overlay, [{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }, () => { this.overlay.hidden = true; });
    }

    /** Mark the item the 3D scene is showing, without asking the scene to change again. */
    setActive(kind, index) { const picker = this.pickers[kind]; if (picker) picker.pick(index, { silent: true }); }

    /* Moving between screens -------------------------------------------------- */

    go(id, { record = true } = {}) {
      this.cancelIntro(); this.closeOverlay(); this.booted = true;
      const from = this.view, next = this.panels[id];
      if (from === id) { if (id === 'main') this.focusMain(); return; }
      this.view = id; if (id === 'title') this.titleAt = performance.now(); else if (Hoops.entrance) Hoops.entrance.end();
      if (record && !this.travelling) this.record(id);
      this.settle(); this.sync();
      const old = this.shown, order = (v) => (v === 'title' ? 0 : v === 'main' ? 1 : 2), arriving = this.layer.hidden || this.layer.inert;
      this.layer.hidden = false; this.layer.inert = false;
      this.layer.classList.toggle('reading', order(id) === 2); // on a phone these screens take more of the height, see menu.css and stage.js
      next.hidden = false; next.inert = false; this.shown = next;
      if (old && old !== next) old.inert = true;
      if (this.lit && this.lit !== id) { this.call('highlight', this.litKind, -1); this.lit = null; }
      if (id !== 'main') this.show(id);
      this.place();
      const body = next.querySelector('.body'); if (body) body.scrollTop = 0;

      if (id === 'main') this.focusMain(true); else this.focus(this.entry(next));
      if (arriving) {
        if (old && old !== next) old.hidden = true;
        this.animate(this.layer, [{ transform: narrow.matches ? 'translateY(110%)' : 'translateX(-105%)' }, { transform: 'none' }], { duration: 320, easing: SWIFT });
        this.enter(next, 1, 90);
      } else if (old && old !== next) { const way = order(id) >= order(from) ? 1 : -1; this.wipe(old, next, way); this.enter(next, way, 110); }
    }

    /** A slanted band crosses the panel, taking the old screen with it and leaving the new one behind. */
    wipe(old, next, way) {
      const slant = 12, edge = (p) => (way > 0 ? [p + slant, p] : [100 - p - slant, 100 - p]);
      const before = ([top, bottom]) => (way > 0 ? `polygon(${top}% -60%,140% -60%,140% 100%,${bottom}% 100%)` : `polygon(-40% -60%,${top}% -60%,${bottom}% 100%,-40% 100%)`);
      const after = ([top, bottom]) => (way > 0 ? `polygon(-40% -60%,${top}% -60%,${bottom}% 100%,-40% 100%)` : `polygon(${top}% -60%,140% -60%,140% 100%,${bottom}% 100%)`);
      const timing = { duration: WIPE, easing: 'cubic-bezier(.45,.1,.25,1)', fill: 'both' }, a = edge(-16), b = edge(104);
      this.animate(old, [{ clipPath: before(a) }, { clipPath: before(b) }], timing, () => { old.hidden = true; });
      this.animate(next, [{ clipPath: after(a) }, { clipPath: after(b) }], timing);
      this.animate(this.band, [{ transform: `translateX(${a[1] - 6}%)`, opacity: 1 }, { transform: `translateX(${b[1] - 6}%)`, opacity: 1 }], timing);
    }

    /** Rows arrive one after another from the side the screen came from. */
    enter(panel, way, delay) {
      [...panel.querySelectorAll('[data-in]')].slice(0, 14).forEach((row, i) => this.animate(row, [{ transform: `translateX(${way * 44}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: delay + i * 26, easing: SWIFT, fill: 'backwards' }));
      for (const g of this.gliders) if (g.item && panel.contains(g.host) && !g.host.closest('[data-in]')) this.animate(g.plate, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: delay + 60, fill: 'backwards' });
      panel.querySelectorAll('[data-count]').forEach((n) => this.countUp(n));
    }

    animate(node, frames, timing, done) {
      if (reduced.matches) { if (done) done(); return; }
      const animation = node.animate(frames, timing);
      const motion = { node, end: () => { if (!this.motions.delete(motion)) return; clearTimeout(timer); if (done) done(); animation.cancel(); } };
      const timer = setTimeout(motion.end, timing.duration + (timing.delay || 0) + 60); // the page may be too busy to report the end
      this.motions.add(motion); animation.onfinish = motion.end;
    }
    /** Jump every running animation to its end. */
    settle() { for (const motion of [...this.motions]) motion.end(); }

    countUp(node) {
      const target = Number(node.dataset.count), token = (node.counting = {}); node.textContent = target;
      if (reduced.matches || target < 2) return;
      const start = performance.now(), step = (now) => {
        if (node.counting !== token) return;
        const t = Math.min(1, Math.max(0, now - start) / 450); node.textContent = Math.round(target * (1 - (1 - t) ** 3));
        if (t < 1 && node.isConnected) requestAnimationFrame(step); else node.textContent = target;
      };
      requestAnimationFrame(step);
    }
    place() { for (const g of this.gliders) if (g.item) g.place(); this.edges(); }
    /** Fade the bottom of a screen that has more below. */
    /** Text fades out where there is more of it. */
    edges() { const body = this.shown && this.shown.querySelector('.body'); if (body) { body.classList.toggle('more', body.scrollHeight - body.clientHeight - body.scrollTop > 12); body.classList.toggle('less', body.scrollTop > 12); } }
    sync() { for (const fn of this.syncs) fn(); }

    /* Address bar -------------------------------------------------------------- */
    route() { const id = location.hash.slice(1); return id === 'menu' ? 'main' : IDS.includes(id) ? id : 'title'; }
    record(id) {
      const hash = id === 'title' ? '' : `#${id === 'main' ? 'menu' : id}`;
      if (location.hash === hash) return;
      try { history.pushState(null, '', hash || location.pathname + location.search); } catch { /* embedded pages may not allow it */ }
    }
    travel() {
      if (!this.booted) return;
      const id = this.route();
      if (id === this.view || (this.view === 'hidden' && !this.starting && id === 'play')) return;
      const playing = !this.starting && ['hidden', 'pause', 'result'].includes(this.view);
      if (playing) { this.travelling = true; try { this.call('quit'); } finally { this.travelling = false; } } // quitting shows the menu, which must not add to history
      this.visit(id);
    }

    /* Hooks and sound ------------------------------------------------------------ */
    call(name, ...args) { if (typeof this.hooks[name] === 'function') this.hooks[name](...args); }
    show(id) { if (this.preview === id) return; this.preview = id; this.call('view', id); }
    light(kind, index) { this.lit = this.view; this.litKind = kind; this.call('highlight', kind, index); }
    ui(name) { if (typeof this.sound.play === 'function') { try { this.sound.play(`ui-${name}`, 0.4); } catch { /* sound is optional */ } } }
    wake() { if (typeof this.sound.unlock === 'function') { try { this.sound.unlock(); } catch { /* sound is optional */ } } }

    begin() {
      if (this.view !== 'title') return;
      if (Hoops.entrance && Hoops.entrance.press(() => this.main())) return; // the first time, the logo fills first
      this.ui('start'); this.main();
    }
    select(id) { this.ui('select'); this.open(id); }
    back() {
      if (this.view === 'title') return;
      this.ui('back');
      if (this.view === 'main') this.go('title'); else this.main(this.view);
    }
    resume() { this.ui('select'); this.closeOverlay(); this.call('resume'); }
    restart() { this.ui('select'); this.closeOverlay(); this.call('restart'); }
    /** The game stops first: the stage ignores the menu while a game is on. */
    quit() { this.ui('back'); this.closeOverlay(); this.call('quit'); this.main('play'); }

    /** Team plates close over the menu, the game starts behind them, and they open again. */
    play() {
      if (this.starting) return;
      if (document.documentElement.classList.contains('no-3d')) { this.unplayable.hidden = false; return; }
      this.ui('start'); this.view = 'hidden'; this.preview = null;
      const teams = Hoops.TEAMS, name = (list, key) => list.find(([v]) => v === this.settings.get(key))[1];
      const plates = [h('div.plate.home', {}, h('strong', {}, teams[0].name.toUpperCase())), h('div.plate.visitors', {}, h('strong', {}, teams[1].name.toUpperCase()))];
      this.intro.replaceChildren(...plates, h('p', {}, `${name(MODES, 'mode')}, ${name(DIFFICULTY, 'difficulty')}, ${count(this.settings.get('minutes'), 'minute')}`));
      this.settle(); this.intro.hidden = false; this.layer.inert = true;
      const [home, away] = plates, line = this.intro.lastChild, out = ['translateX(-110%)', 'translateX(110%)'];
      if (document.activeElement) document.activeElement.blur();
      [home, away].forEach((p, i) => this.animate(p, [{ transform: out[i] }, { transform: 'none' }], { duration: 300, easing: SWIFT, fill: 'backwards' }));
      this.animate(line, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 200, delay: 240, fill: 'backwards' });
      const begin = () => {
        clearTimeout(this.starting.timer); this.starting = null; this.settle(); this.layer.hidden = true;
        line.remove();
        [home, away].forEach((p, i) => this.animate(p, [{ transform: 'none' }, { transform: out[i] }], { duration: 320, delay: 60, easing: 'cubic-bezier(.6,0,.8,.4)', fill: 'forwards' }, () => { this.intro.hidden = true; }));
        this.call('play');
      };
      this.starting = { begin, timer: setTimeout(begin, reduced.matches ? 500 : 950) };
    }
    cancelIntro() { if (this.starting) { clearTimeout(this.starting.timer); this.starting = null; } if (!this.intro.hidden) { this.settle(); this.intro.hidden = true; } }

    /* Focus and keys -------------------------------------------------------------- */
    get stage() { return this.view === 'pause' || this.view === 'result' ? this.overlay : this.panels[this.view]; }
    entry(panel) { return panel.querySelector('[data-entry]') || panel.querySelector('button, a'); }
    focus(node) {
      if (!node) return;
      node.focus({ preventScroll: true });
      const body = node.closest('.body'); if (!body) return;
      const a = node.getBoundingClientRect(), b = body.getBoundingClientRect(), room = 20;
      if (a.top < b.top + room) body.scrollTop -= b.top + room - a.top; else if (a.bottom > b.bottom - room) body.scrollTop += Math.min(a.bottom - b.bottom + room, a.top - b.top - room);
    }
    focusMain(instant) { this.focus(this.items[this.focusId]); this.previewItem(this.focusId, instant); }

    onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
      if (e.key !== 'Escape') this.wake(); // browsers do not count Escape as permission to play sound
      const take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (this.starting) { if (e.key !== 'Tab' && !/^F\d/.test(e.key)) { take(); if (!e.repeat) this.starting.begin(); } return; }
      if (this.view === 'hidden' || e === this.openedBy) return; // the key that opened an overlay must not also close it
      const at = document.activeElement, here = this.stage, outside = at && at !== document.body && !this.root.contains(at);
      if (outside) return; // the music player looks after its own keys; see returnFocus
      if (this.view === 'title') { if (e.key !== 'Tab' && !/^F\d/.test(e.key)) { take(); if (!e.repeat) this.begin(); } return; }

      const typing = at.matches('textarea, input:not([type=range])'), range = at.matches('input[type=range]');
      if (this.view === 'pause' && e.key.toLowerCase() === 'p') { take(); if (!e.repeat) this.resume(); return; }
      if (e.key === 'Tab') { if (here === this.overlay) { take(); this.cycle(e.shiftKey ? -1 : 1); } return; }
      if (e.key === 'Escape') { take(); if (e.repeat) return; if (typing) this.focus(here.querySelector('.back')); else if (this.view === 'pause') this.resume(); else if (this.view === 'result') this.quit(); else this.back(); return; }
      if (typing) {
        // Up and down leave a field, but inside a longer message only from its very start or end.
        const text = at.tagName === 'TEXTAREA', same = at.selectionStart === at.selectionEnd;
        if (e.key === 'ArrowUp' && (!text || (same && at.selectionEnd === 0))) { take(); this.move('up'); }
        if (e.key === 'ArrowDown' && (!text || (same && at.selectionEnd === at.value.length))) { take(); this.move('down'); }
        return;
      }
      if (e.key === 'Backspace') { take(); if (!e.repeat && here !== this.overlay) this.back(); return; }
      if (e.key === 'Enter' || e.key === ' ') {
        take(); if (e.repeat || !here.contains(at)) return;
        if (this.view === 'result' && performance.now() - this.openedAt < 700) return; // a last-second shot must not press a button
        if (!range) at.click(); return;
      }
      const way = { ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right' }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (way) { if (range && (way === 'left' || way === 'right')) { if (e.key.length === 1) { take(); at.value = Number(at.value) + (way === 'left' ? -5 : 5); at.dispatchEvent(new Event('input')); } return; } take(); this.move(way); return; }
      const body = here.querySelector('.body');
      if (body && (e.key === 'PageDown' || e.key === 'PageUp')) { take(); body.scrollTop += (e.key === 'PageDown' ? 0.85 : -0.85) * body.clientHeight; }
    }

    /** Escape on the music player, once it has nothing of its own to close, comes back to the menu. */
    returnFocus(e) {
      const at = document.activeElement;
      if (e.key !== 'Escape' || e.defaultPrevented || this.starting || this.view === 'hidden' || e === this.openedBy || at === document.body || this.root.contains(at)) return;
      e.preventDefault();
      const here = this.stage; if (this.view === 'main') this.focusMain(); else this.focus(here.last && here.last.offsetWidth ? here.last : this.entry(here));
    }

    stops(panel) { return [...panel.querySelectorAll('a[href], button, input, textarea')].filter((n) => n.tabIndex >= 0 && !n.disabled && n.offsetWidth); }
    cycle(step) { const list = this.stops(this.stage), i = list.indexOf(document.activeElement); this.focus(list[(i + step + list.length) % list.length]); }

    /** Move to the nearest control in a direction. Lists wrap; long text scrolls. */
    move(way) {
      const here = this.stage, at = document.activeElement, body = here.querySelector('.body');
      if (!here.contains(at)) { if (this.view === 'main') this.focusMain(); else this.focus(here.last && here.last.offsetWidth ? here.last : this.entry(here)); return; }
      const group = at.closest('[role=radiogroup]'), across = way === 'left' || way === 'right';
      if (group && across) { const all = [...group.querySelectorAll('[role=radio]')], next = all[all.indexOf(at) + (way === 'left' ? -1 : 1)]; if (next) next.click(); return; }
      if (this.view === 'main' || here === this.overlay) { if (way === 'up' || way === 'down') { this.cycle(way === 'up' ? -1 : 1); this.ui('move'); } return; }

      const a = at.getBoundingClientRect(), gap = (lo1, hi1, lo2, hi2) => Math.max(0, lo2 - hi1, lo1 - hi2);
      let best = null, score = Infinity;
      for (const n of this.stops(here)) {
        if (n === at) continue;
        const b = n.getBoundingClientRect(), dx = gap(a.left, a.right, b.left, b.right), dy = gap(a.top, a.bottom, b.top, b.bottom);
        const ahead = way === 'up' ? b.bottom <= a.top + 4 : way === 'down' ? b.top >= a.bottom - 4 : dy === 0 && (way === 'left' ? b.right <= a.left + 4 : b.left >= a.right - 4);
        const s = across ? dx : dy * 3 + dx + Math.abs(b.left - a.left) / 100;
        if (ahead && s < score) { score = s; best = n; }
      }
      // Text between two controls has to be readable by keyboard too, so step through it.
      if (!across && body && body.contains(at)) {
        const box = body.getBoundingClientRect(), b = best && best.getBoundingClientRect(), down = way === 'down';
        const room = down ? body.scrollHeight - body.clientHeight - body.scrollTop : body.scrollTop;
        const far = !best || (down ? b.top > box.bottom + 40 : body.contains(best) ? b.bottom < box.top - 40 : body.scrollTop > 0);
        if (far && room > 1) { body.scrollTop += (down ? 1 : -1) * Math.min(room, body.clientHeight * 0.45); return; }
      }
      if (best) { this.focus(best); this.ui('move'); }
    }

    /* Title and main menu ------------------------------------------------------------ */
    buildTitle() {
      const { name, role } = this.content;
      return h('section.panel.title', { hidden: true, 'aria-label': 'Title' },
        h('i.logo', { 'data-in': '', 'aria-hidden': 'true' }),
        h('h1', {}, name.split(' ').flatMap((word, i) => [i ? ' ' : '', h('span', { 'data-in': '' }, word)])),
        h('p.role', { 'data-in': '' }, role),
        button('prompt', { 'data-in': '', 'data-entry': '' }, touch ? 'Tap to enter' : 'Click or press any key'));
    }

    buildMain() {
      const c = this.content, projects = this.projects.length, skills = c.skills.flatMap((g) => g.items).length;
      const platforms = [...new Set(c.audits.map((a) => a.platform))].filter((p) => p !== 'Bug bounty');
      const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]);
      this.about = {
        play: ['Every basket you score brings up a project.', projects || undefined, 'projects to find'],
        career: ['Where I have worked.', c.career.length, 'roles'],
        projects: [`${listed(c.projects.map((g, i) => (i ? g.group.toLowerCase() : g.group)))} builds.`, projects, 'projects'],
        audits: [`Security reviews on ${listed(platforms)}.`, sum(c.audits, 'high'), 'high-severity findings'],
        stack: ['Languages, frameworks and tools I work with.', skills, 'technologies'],
        contact: ['Email, profiles, writing and a message form.'],
      };
      for (const [id, , text] of SCREENS) if (text) this.about[id][0] = text;
      this.items = {};
      const list = h('ul.list'); this.glider = this.glide(list);
      for (const [id, label] of SCREENS) {
        const item = (this.items[id] = button('item', { onclick: () => this.select(id) }, h('span', { 'data-in': '' }, label)));
        item.setAttribute('aria-describedby', `about-${id}`);
        item.addEventListener('focus', () => { if (this.view === 'main') this.previewItem(id); });
        this.follow(item);
        list.append(h('li', {}, item, h('span.visually-hidden', { id: `about-${id}` }, this.about[id].filter((x) => x !== undefined).join(' '))));
      }
      this.aboutText = h('p'); this.aboutNumber = h('b'); this.aboutLabel = h('span'); this.aboutFigure = h('div.figure', {}, this.aboutNumber, this.aboutLabel);
      return h('nav.panel.main', { hidden: true, 'aria-label': 'Main menu' },
        h('header.brand', { 'data-in': '' }, h('i.logo', { 'aria-hidden': 'true' }), h('div', {}, h('strong', {}, c.name), h('span', {}, c.role))),
        list, h('div.low', {}, h('div.about', { 'aria-hidden': 'true', 'data-in': '' }, this.aboutFigure, this.aboutText), this.schemes(), this.hints(['Enter', 'Select'], ['Esc', 'Title screen'])));
    }

    /** Colour scheme switch, each option with a sample of its colours. */
    schemes() {
      const themes = Object.entries(Hoops.THEMES), row = this.choice('Colours', 'theme', themes.map(([id, t]) => [id, t.name]));
      row.querySelectorAll('.option').forEach((o, i) => { const { sample } = themes[i][1]; o.prepend(h('i.swatch', { 'aria-hidden': 'true', style: `background:linear-gradient(135deg, ${sample[0]} 58%, ${sample[1]} 58%)` })); });
      return h('div.schemes', {}, row);
    }

    previewItem(id, instant) {
      const changed = this.previewed !== id || instant; this.previewed = this.focusId = id; this.glider.to(this.items[id], instant); this.show(id);
      if (!changed) return;
      const [text, number, label] = this.about[id];
      this.aboutText.textContent = text; this.aboutFigure.hidden = number === undefined;
      if (number !== undefined) { this.aboutNumber.dataset.count = number; this.aboutLabel.textContent = label; this.countUp(this.aboutNumber); }
    }

    /** A mouse that really moves takes the focus with it; one lying still under a new screen does not. */
    follow(node, rest = 0) { // `rest`: milliseconds the mouse must pause on it, so that crossing it on the way to something else changes nothing
      let timer; const take = () => { if (node.closest('[inert]') || document.activeElement === node) return; node.focus({ preventScroll: true }); this.ui('move'); };
      node.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || !(e.movementX || e.movementY)) return; clearTimeout(timer); if (rest) timer = setTimeout(take, rest); else take(); });
      if (rest) for (const type of ['pointerleave', 'pointerdown']) node.addEventListener(type, () => clearTimeout(timer));
    }
    glide(host) { const g = new Glider(host); this.gliders.push(g); return g; }
    hints(...keys) { return h('p.hints', { 'aria-hidden': 'true' }, [['Arrows', 'Move'], ...keys].map(([key, what]) => h('span', {}, h('kbd', {}, key), what))); }

    /* Portfolio screens ------------------------------------------------------------------ */
    buildScreen(id, label) {
      const panel = h(`section.panel.screen.${id}`, { hidden: true, 'aria-labelledby': `screen-${id}` },
        h('header', {}, button('back', { onclick: () => this.back() }, 'Back'), h('h2', { id: `screen-${id}`, 'data-in': '' }, label)),
        ...this[id + 'Screen'](), this.hints(['Enter', 'Select'], ['Esc', 'Back']));
      panel.addEventListener('focusin', (e) => { panel.last = e.target; });
      panel.querySelector('.body').addEventListener('scroll', () => this.edges(), { passive: true });
      return panel;
    }
    // Method names follow the screen ids, so buildScreen can find them.
    playScreen() {
      this.unplayable = h('p.lead', { role: 'status', hidden: true }, 'The game needs the 3D arena, which could not start in this browser. Everything else on the menu still works.');
      return [h('div.body', {},
        h('div.rows', {}, this.choice('Mode', 'mode', MODES), this.choice('Difficulty', 'difficulty', DIFFICULTY), this.choice('Game length', 'minutes', MINUTES)),
        button('start', { 'data-in': '', 'data-entry': '', onclick: () => this.play() }, 'Start game'), this.unplayable, this.controls())];
    }

    /** Jobs side by side; the chosen one is described below, so nothing has to scroll. */
    careerScreen() {
      const c = this.content, resume = c.links.find((l) => l.name === 'Resume'), jobs = h('ul.jobs', { 'data-in': '' }), glider = this.glide(jobs), picks = [];
      const role = h('h3'), dates = h('span'), points = h('ul'), detail = h('div.job', { 'data-in': '', 'aria-live': 'polite' }, h('header', {}, role, dates), points);
      c.career.forEach((job, i) => {
        const [from, to] = job.dates.split(' to '), year = to === 'now' ? `Since ${from.split(' ').pop()}` : (to || from).split(' ').pop();
        const item = button('pick', { 'data-entry': i ? undefined : '', onclick: () => { picker.pick(i); this.ui('select'); } }, h('b', {}, year), h('strong', {}, job.company));
        item.addEventListener('focus', () => picker.pick(i)); this.follow(item); picks.push(item); jobs.append(h('li', {}, item));
      });
      const picker = this.picker('career', picks, (item, on, i) => {
        if (!on) return;
        const job = c.career[i], [from, to] = job.dates.split(' to '), year = (to || from).split(' ').pop();
        glider.to(item); role.textContent = job.role; dates.textContent = to === 'now' ? `Since ${from}` : to ? `${from.replace(` ${year}`, '')} to ${to}` : from;
        points.replaceChildren(...job.points.map((p) => h('li', {}, p)));
      });
      picker.pick(0, { silent: true });
      return [h('div.body', {}, c.summary ? h('p.lead', { 'data-in': '' }, c.summary) : null, jobs, detail, resume ? h('a.button.secondary', { href: resume.url, 'data-in': '' }, 'Open full resume') : null)];
    }

    projectsScreen() {
      const grid = h('div.groups', { style: `--columns:${Math.min(3, this.content.projects.length)}` }), glider = this.glide(grid), picks = [];
      const name = h('h3'), text = h('p'), link = h('a.button.primary', {}, 'Open project'), detail = h('div.detail', { 'data-in': '' }, h('div', {}, name, text), link);
      for (const group of this.content.projects) {
        const list = h('ul');
        for (const project of group.items) {
          const i = picks.length, item = button('pick', { 'data-entry': i ? undefined : '', onclick: () => { picker.pick(i); this.ui('select'); this.focus(link); } }, project.name);
          item.setAttribute('aria-description', project.text);
          item.addEventListener('focus', () => picker.pick(i)); this.follow(item, 90); picks.push(item); list.append(h('li', {}, item));
        }
        grid.append(h('div.group', { 'data-in': '' }, h('h3', {}, group.group), list));
      }
      const picker = this.picker('project', picks, (item, on, i) => {
        if (!on) return;
        const p = this.projects[i]; glider.to(item); name.textContent = p.name; text.textContent = p.text; link.hidden = !p.url; if (p.url) link.href = p.url; link.setAttribute('aria-label', `Open ${p.name}`);
        if (this.view === 'projects') this.animate(detail.firstChild, [{ transform: 'translateX(18px)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: SWIFT });
      });
      picker.pick(0, { silent: true });
      return [h('div.body', {}, grid), detail];
    }

    auditsScreen() {
      const { audits } = this.content, list = h('ul.reports'), glider = this.glide(list), picks = [];
      const units = (n, kind) => Array.from({ length: n }, () => h(`i.${kind}`));
      audits.forEach((audit, i) => {
        const row = h('a.report', { href: audit.url, 'data-entry': i ? undefined : '' },
          h('span.report-name', {}, h('strong', {}, audit.name), h('span', {}, audit.platform)),
          h('span.report-count', {}, h('span.units', { 'aria-hidden': 'true' }, units(audit.high, 'high'), units(audit.medium, 'medium'), units(audit.low || 0, 'low')), h('span', {}, ['high', 'medium', 'low'].filter((k) => audit[k]).map((k) => `${audit[k]} ${k}`).join(', '))));
        row.addEventListener('focus', () => picker.pick(i)); this.follow(row); picks.push(row); list.append(h('li', { 'data-in': '' }, row));
      });
      const picker = this.picker('audit', picks, (row, on) => { if (on) glider.to(row); });
      const total = (n, label) => h('div', {}, h('dd', { 'data-count': n }, String(n)), h('dt', {}, label));
      const { allAudits } = this.content;
      return [h('div.body', {},
        h('dl.totals', { 'data-in': '' }, total(sum(audits, 'high'), 'high severity'), total(sum(audits, 'medium'), 'medium severity'), audits.some((a) => a.low) ? total(audits.reduce((n, a) => n + (a.low || 0), 0), 'low severity') : null, total(audits.length, 'protocols')),
        list, allAudits ? h('a.button.secondary', { href: allAudits }, /github\.com/.test(allAudits) ? 'All reports on GitHub' : 'All reports') : null)];
    }

    stackScreen() {
      const wrap = h('div.stacks'), glider = this.glide(wrap), picks = [];
      for (const group of this.content.skills) {
        const list = h('ul');
        for (const skill of group.items) {
          const i = picks.length, chip = button('chip', { 'data-entry': i ? undefined : '', 'aria-pressed': 'false', onclick: () => { picker.pick(i); this.ui('select'); } }, skill);
          chip.addEventListener('focus', () => picker.pick(i)); this.follow(chip); picks.push(chip); list.append(h('li', {}, chip));
        }
        wrap.append(h('div.group', { 'data-in': '' }, h('h3', {}, group.group), list));
      }
      const picker = this.picker('skill', picks, (chip, on) => { chip.setAttribute('aria-pressed', on); if (on) glider.to(chip); });
      return [h('div.body', {}, h('p.lead', { 'data-in': '' }, 'Pick one to put it on the jersey.'), wrap)];
    }

    contactScreen() {
      const c = this.content, field = (name, label, props, tag = 'input') => h('div.field', {}, h('label', { htmlFor: `f-${name}` }, label), h(tag, { id: `f-${name}`, name, required: true, ...props }));
      const mail = h('a.button.primary', {}, 'Open in email app'), copy = button('button.secondary', {}, 'Copy message'), note = h('p', { role: 'status' });
      const ready = h('div.ready', { hidden: true }, note, h('div.actions', {}, mail, copy)); let message = '';
      const form = h('form', { onsubmit: (e) => {
        e.preventDefault(); const f = form.elements;
        message = `${f.message.value.trim()}\n\n${f.name.value.trim()}\n${f.email.value.trim()}`;
        mail.href = `mailto:${c.email}?subject=${encodeURIComponent(`Message from ${f.name.value.trim()}`)}&body=${encodeURIComponent(message)}`;
        ready.hidden = false; note.textContent = 'Nothing has been sent yet. Open the message in your email app and send it from there, or copy it.'; this.ui('select'); this.focus(mail);
      }, oninput: () => { ready.hidden = true; } },
        h('h3', {}, 'Write a message'), h('div.pair', {}, field('name', 'Name', { autocomplete: 'name' }), field('email', 'Email', { type: 'email', autocomplete: 'email' })),
        field('message', 'Message', { rows: 4 }, 'textarea'), h('button.button.primary', { type: 'submit' }, 'Prepare message'), ready);
      copy.addEventListener('click', async () => {
        const text = `To: ${c.email}\n\n${message}`; let ok = false;
        try { await navigator.clipboard.writeText(text); ok = true; } catch {
          const box = h('textarea', { value: text }); document.body.append(box); box.select();
          try { ok = document.execCommand('copy'); } catch { /* reported below */ } box.remove(); copy.focus({ preventScroll: true });
        }
        note.textContent = ok ? `Copied. Nothing has been sent: paste it into an email to ${c.email}.` : `Copying is blocked here. Write to ${c.email} instead.`;
      });
      return [h('div.body', {},
        c.email ? h('a.email', { href: `mailto:${c.email}`, 'data-in': '', 'data-entry': '' }, c.email) : null,
        h('div.actions', { 'data-in': '' }, c.links.map((l, i) => h('a.button.secondary.small', { href: l.url, 'data-entry': c.email || i ? undefined : '' }, l.name))),
        c.email ? h('div', { 'data-in': '' }, form) : null,
        c.writing.length ? h('div.writing', { 'data-in': '' }, h('h3', {}, 'Writing'), c.writing.map((w) => h('a', { href: w.url }, h('strong', {}, w.title), h('span', {}, w.text)))) : null)];
    }

    /* Shared parts ------------------------------------------------------------------------- */

    /** One list whose items the 3D scene can show. draw(item, on, index) changes how an item looks. */
    picker(kind, items, draw) {
      const picker = { index: -1, pick: (i, { silent } = {}) => {
        if (i !== picker.index) { if (items[picker.index]) draw(items[picker.index], false, picker.index); picker.index = items[i] ? i : -1; if (items[i]) draw(items[i], true, i); }
        if (!silent && items[i]) this.light(kind, i);
      } };
      return (this.pickers[kind] = picker);
    }

    choice(label, key, options) {
      const row = this.segment(label, options, () => this.settings.get(key), (v) => this.settings.set(key, v));
      this.settings.on(key, () => this.sync()); return row;
    }
    /** A labelled row of options. Left and right change the value straight away. */
    segment(label, options, get, set) {
      const group = h('div.segment', { role: 'radiogroup', 'aria-label': label }), glider = this.glide(group);
      const radios = options.map(([value, text]) => button('option', { role: 'radio', onclick: () => { if (get() !== value) { set(value); this.ui('move'); } sync(); this.focus(radios[options.findIndex(([v]) => v === value)]); } }, text));
      const sync = () => options.forEach(([value], i) => { const on = get() === value; radios[i].setAttribute('aria-checked', on); radios[i].tabIndex = on ? 0 : -1; if (on && glider.item !== radios[i]) glider.to(radios[i]); });
      group.append(...radios); sync(); this.syncs.push(sync);
      return h('div.row', { 'data-in': '' }, h('span', { 'aria-hidden': 'true' }, label), group);
    }
    controls() {
      const rows = [['Arrows or WASD', 'Stick', 'Move', 'Move'], ['Shift', 'Stick, fully out', 'Sprint', 'Sprint'],
        ['Space', 'Shoot', 'Hold, then release in the green band to shoot. Tap near the rim to finish.', 'Jump to block'],
        ['C', 'Move', 'Dribble move. Stick to the open side crosses over, back steps back, straight on goes between the legs.', ''],
        ['E', 'Pass', 'Pass', 'Steal'], ['Q', 'Switch', '', 'Switch player']];
      const body = h('tbody', {}, rows.map(([key, pad, attack, defend]) => h('tr', {}, h('th', { scope: 'row' }, h('kbd', {}, touch ? pad : key)), h('td', {}, attack), h('td', {}, defend))));
      const sync = () => { const solo = this.settings.get('mode') === 1; body.rows[4].cells[1].textContent = solo ? '' : 'Pass'; body.rows[5].hidden = solo; };
      sync(); this.settings.on('mode', sync);
      return h('table.controls', { 'data-in': '' }, h('caption', {}, 'Controls'), h('thead', {}, h('tr', {}, [touch ? 'Button' : 'Key', 'With the ball', 'Defending'].map((t) => h('th', { scope: 'col' }, t)))), body);
    }

    /* Overlays ---------------------------------------------------------------------------------- */
    scoreLine([us, them], counting) {
      const [home, away] = Hoops.TEAMS, number = (n) => h('b', counting ? { 'data-count': n } : {}, String(n));
      return h('div.final', { role: 'group', 'aria-label': `Score ${us} to ${them}` }, h('span.home', {}, home.short), number(us), number(them), h('span.away', {}, away.short));
    }
    showOverlay(view, title, parts, actions) {
      this.cancelIntro(); this.settle(); this.view = view; this.openedBy = window.event; this.openedAt = performance.now();
      const list = h('ul.list'), old = this.overlayGlider, glider = this.glide(list);
      if (old) this.gliders.splice(this.gliders.indexOf(old), 1);
      this.overlayGlider = glider;
      const items = actions.map(([label, run]) => { const item = button('item', { onclick: run }, h('span', { 'data-in': '' }, label)); item.addEventListener('focus', () => glider.to(item)); this.follow(item); list.append(h('li', {}, item)); return item; });
      const card = h('div.card', {}, h('h2', { id: 'overlay-title', 'data-in': '' }, title), parts.map((p) => { p.dataset.in = ''; return p; }), list);
      this.overlay.className = `overlay ${view}`; this.overlay.replaceChildren(h('i.slab', { 'aria-hidden': 'true' }), card);
      this.overlay.hidden = false; this.overlay.inert = false; this.focus(items[0]); glider.place();
      this.animate(this.overlay.firstChild, [{ transform: 'translateX(-105%)' }, { transform: 'none' }], { duration: 280, easing: SWIFT, fill: 'backwards' });
      this.enter(card, -1, 80);
    }
  }
  Hoops.Menu = Menu;
})(window.Hoops);
