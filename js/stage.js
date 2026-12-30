/**
 * The 3D show behind the menus: picks the scene, camera and lighting for each screen.
 *
 * The page keeps stepping scenes, engine, arena and figures as it does for the game;
 * stage.update() then places the camera and the lights. Camera moves start at once and
 * can be redirected at any moment. The players are only rearranged once the visitor has
 * settled on a screen, and always behind a short dip of the lights.
 */
(function (Hoops) {
  'use strict';
  const { clamp } = Hoops.util, HX = Hoops.COURT.hoopX, RAD = Math.PI / 180;
  const DEBOUNCE = 0.12, DIP_OUT = 0.13, DIP_IN = 0.38, INTRO = 2.2, BEND = 0.85, PUSH = 1.25, RISE = 2.0, AIRBORNE = PUSH + RISE,  aside = new THREE.Vector3();
  const smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

  /**
   * scene    which arrangement of players it needs
   * light    house lights, 0..1          spot   theatre spot on the star, 0..1
   * shot     fills in g.p (camera), g.l (subject) and g.w x g.h, the metres that must be
   *          visible in the part of the screen the interface leaves free
   */
  const VIEWS = {
    title: { // on the throne, from the foot of the stairs
      scene: 'throne', light: 0.24, spot: 1,
      shot(g, s, t) { const a = 0.17 + 0.11 * Math.sin(t * 0.16), d = 7.8 - 0.9 * smooth(s.since / 5); g.p.set(Math.sin(a) * d, 0.30, Math.cos(a) * d); g.l.set(0.02, 2.02, 0.2); g.w = 2.7; g.h = 3.3; },
    },
    play: { // opens close to the star, then widens to the whole match
      scene: 'game', light: 0.96, spot: 0,
      shot(g, s, t) {
        const x = s.focus, k = s.still ? 1 : smooth((s.since - 3.6) / 1.5), p = s.star, lead = p.x + p.vx * 0.42;
        g.p.set(x * 0.8 + 0.3 * Math.sin(t * 0.2), 6.4, 15); g.l.set(x * 0.94, 1.2, -0.4); g.w = 10; g.h = 5.6;
        if (k < 1) { g.p.lerp(aside.set(lead * 0.9, 3.1, p.z + 7), 1 - k); g.l.lerp(aside.set(lead, 1.25, p.z), 1 - k); g.w += (4.6 - g.w) * (1 - k); g.h += (2.9 - g.h) * (1 - k); }
      },
    },
    career: { // he takes off from the floor and stays in the air beside the basket
      scene: 'fly', light: 0.46, spot: 0.9,
      shot(g, s, t) { const a = 0.16 + s.lean * 0.6 + 0.12 * Math.sin(t * 0.17), d = 6.6 - 0.5 * smooth(s.since / 4); const { x, z } = s.star; g.p.set(x + Math.sin(a) * d, 0.65 + 0.17 * s.star.perch, z + Math.cos(a) * d); g.l.set(x + 0.05, 0.98 + 0.95 * s.star.perch, z); g.w = 3.0; g.h = 2.9; },
    },
    win: {
      scene: 'win', light: 0.5, spot: 0.7,
      shot(g, s, t) { const a = 0.1 + 0.12 * Math.sin(t * 0.2); g.p.set(Math.sin(a) * 4.6, 0.95, Math.cos(a) * 4.6); g.l.set(0, 1.32, 0); g.w = 1.9; g.h = 2.2; },
    },
    lose: {
      scene: 'lose', light: 0.4, spot: 0.5,
      shot(g, s, t) { const a = 0.3 + 0.1 * Math.sin(t * 0.2); g.p.set(Math.sin(a) * 4.8, 1.5, Math.cos(a) * 4.8); g.l.set(0, 1.05, 0); g.w = 1.8; g.h = 2.1; },
    },
    projects: { // behind his shoulder: the rack, him and the basket in one picture
      scene: 'racks', light: 0.88, spot: 0,
      shot(g, s, t) {
        const { x, z } = s.star, d = Math.hypot(HX - x, z) || 1, ax = (HX - x) / d, az = -z / d, side = az < -0.05 ? -1 : 1, sway = 2.7 + 0.2 * Math.sin(t * 0.2);
        g.p.set(x - ax * 4.2 - az * side * sway, 2.35, z - az * 4.2 + ax * sway * side); g.l.set(x + ax * 2, 1.7, z + az * 2); g.w = 4.7; g.h = 3.7;
      },
    },
    audits: {
      scene: 'chart', light: 0.5, spot: 0,
      shot(g, s, t) { g.p.set(HX - 9 + 0.4 * Math.sin(t * 0.2), 14.5, 12.5); g.l.set(HX - 4.2, 1.2, 0); g.w = 15.5; g.h = 11; },
    },
    stack: { // close on the name on his back, then follow him to the rim
      scene: 'dunk', light: 0.84, spot: 0,
      shot(g, s, t) {
        const { x, z } = s.star, k = smooth((x - s.scenes.start.x - 0.15) / 1.6);
        g.p.set(x - 3.6, 1.75, z + 0.95); g.l.set(x, 1.38, z); g.w = 1.75; g.h = 1.6;
        if (k > 0) { g.p.lerp(aside.set(HX - 6.6, 1.5, 4), k); g.l.lerp(aside.set(HX - 1.5, 2.05, 0), k); g.w += (4.4 - g.w) * k; g.h += (3.7 - g.h) * k; }
      },
    },
    contact: { // arms folded, seen from below
      scene: 'folded', light: 0.42, spot: 0.55,
      shot(g, s, t) { const a = 0.14 + 0.07 * Math.sin(t * 0.17); g.p.set(Math.sin(a) * 4.0, 0.56, Math.cos(a) * 4.0); g.l.set(-0.02, 1.36, 0); g.w = 1.45; g.h = 1.58; },
    },
  };

  /** Direction of the main light, where the match light would leave him in the shade. */
  const KEY = { racks: [-14, 14, 1] }, MATCH_KEY = [-9, 14, 12];

  /** A value that moves smoothly to a goal and keeps its speed when the goal changes. */
  class Glide {
    constructor(value) { this.value = value; this.speed = 0; }
    to(goal, rate, dt) { // critically damped spring, stable for any step
      const e = Math.exp(-rate * dt), d = this.value - goal, k = (this.speed + rate * d) * dt;
      this.value = goal + (d + k) * e; this.speed = (this.speed - rate * k) * e;
    }
    snap(goal) { this.value = goal; this.speed = 0; }
  }

  class Stage {
    constructor({ scene, camera, arena, engine, figures, scenes }) {
      Object.assign(this, { scene, camera, arena, engine, figures, scenes });
      this.star = engine.players[0];
      this.view = null; this.shown = null; // requested view, and the scene that is really set up
      this.waiting = -1; this.dip = 1; this.dipping = 0; // -1 going dark, 1 coming back
      this.running = true; this.still = false; this.introDone = true;
      this.wanted = { project: -1, skill: -1, audit: -1, career: -1 };
      this.throne = new Hoops.Throne(this.scene); this.cape = new Hoops.Cape(this.scene, this.throne.weave);
      this.ring = new THREE.Mesh(new THREE.RingGeometry(0.90, 1, 56), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false })); this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; this.scene.add(this.ring);
      this.focus = 0; this.lean = 0; this.clock = 0; this.since = 0; // seconds since the scene was set up
      this.goal = { p: new THREE.Vector3(), l: new THREE.Vector3(), w: 1, h: 1, f: 40, x: 0, y: 0 };
      this.pose = Object.fromEntries(['px', 'py', 'pz', 'lx', 'ly', 'lz', 'f', 'x', 'y'].map((k) => [k, new Glide(0)]));
      this.light = { level: new Glide(0.04), spot: new Glide(0), crowd: new Glide(0.04) };
      this.lift = new Glide(0);
      this.look = new THREE.Vector3();
      this.fresh = true; // the first view has nowhere to travel from
      scenes.onHighlight = (kind, index) => this.onActive(kind, index);
    }

    /** Called with ('project' | 'skill', index) when the scene starts showing an item. Replace it. */
    onActive() {}

    /* -------------------------------------------------------------- views */

    /** Go to a view. `immediate` arranges a finished still picture instead of moving there. */
    set(id, { immediate = false } = {}) {
      const name = VIEWS[id] ? id : 'play', was = this.view;
      if (name === was && this.running && this.still === immediate && (this.waiting >= 0 || this.shown === VIEWS[name].scene)) return;
      const thaw = this.still && !immediate;
      this.running = true; this.introDone = true; this.view = name; this.still = immediate;
      this.engine.frozen = false;
      if (immediate) {
        this.waiting = -1; this.dipping = 0; this.dip = 1;
        this.arrange(VIEWS[name].scene); this.holdStill(); this.place(0, 0, true);
        this.fresh = false;
        return;
      }
      if (was === 'title' && name !== 'title') this.power = 0; // house lights come up in stages
      if (thaw) this.shown = null;
      if (this.shown === VIEWS[name].scene) { this.waiting = -1; if (this.dipping < 0) this.dipping = 1; } else this.waiting = this.fresh ? 0 : DEBOUNCE;
    }

    /** Mark an item as pointed at (-1 for none). */
    highlight(kind, index) {
      if (!(kind in this.wanted)) return;
      if (kind === 'career' && index >= 0 && index !== this.wanted.career && this.shown === 'fly' && !this.still && this.since > AIRBORNE) this.react(0.15);
      this.wanted[kind] = index;
      this.passOn();
      if (this.still && this.running && index >= 0 && this.scenes.name && kind !== 'career') { this.engine.frozen = false; this.holdStill(); }
    }

    /** Tell the current scene what the visitor is pointing at. */
    passOn() {
      const s = this.scenes, w = this.wanted;
      s.highlightedAudit = w.audit;
      const index = s.name === 'racks' ? w.project : s.name === 'dunk' ? w.skill : -1;
      s.pinned = index;
      if (index >= 0 && s.item !== index) s.request(index);
    }

    /** Put the players where a scene needs them. Happens in the dark, or for a still picture. */
    arrange(name) {
      const { engine: e, scenes, star } = this, again = this.shown === name;
      this.shown = name;
      if (again && scenes.name) return;
      const clear = () => !e.active().some((p) => p.z > star.z + 0.6 && Math.abs(p.x - star.x) < 2.2); // nobody between him and the camera
      this.throne.root.visible = name === 'throne'; star.perch = name === 'throne' ? Hoops.Throne.HEIGHT : 0; this.cape.show({ folded: 'hang', fly: 'fly' }[name]); this.ring.visible = false;
      this.since = 0; this.arena.sun.position.set(...(KEY[name] || MATCH_KEY));
      if (!scenes.has(name)) {
        scenes.exit(); e.hold = false; e.reset({ size: name === 'game' ? 3 : 5 }); // three a side behind the menu, so that he can be seen
        if (name !== 'game') {
          e.staged = true;
          for (const p of e.players) p.active = p === star;
          e.refreshRoster();
          star.x = star.z = 0; star.yaw = name === 'stand' ? 0.02 : 0.05; star.pose = name;
          if (name === 'fly') { star.x = 12.425 - 1.30; star.z = 0.9; } // beside the basket, to show how high he is
          e.hold = name !== 'throne';
          if (e.hold) { // the ball lies at his feet
            const at = name === 'fly' ? [star.x + 0.9, 0.4] : name === 'folded' ? [-0.52, 0.34] : [0.62, 0.3];
            e.looseBall(0, 0, 0); Object.assign(e.ball, { x: at[0], y: 0.12, z: at[1], vx: 0, vy: 0, vz: 0, spin: 0.6 });
          } else e.giveBall(star);
          this.figures[0].stood = false; this.figures[0].gesture = null; this.next = name === 'win' ? 0.35 : 3.2;
          if (name === 'fly') { this.next = AIRBORNE + 1.5; this.ring.position.set(star.x, 0.015, star.z); this.takeOff(); }
          for (let i = 0; i < 24; i++) this.tick();
        } else for (let i = 0; i < 900 && !(i > 200 && e.phase === 'live' && e.ball.owner === star && !star.action && (i > 700 || clear())); i++) this.tick(); // join a match at a moment when he has the ball
      } else {
        if (scenes.name === name) scenes.exit();
        scenes.enter(name); this.passOn();
        // Let everybody walk to their places before the lights return.
        for (let i = 0; i < 360 && !scenes.ready; i++) this.tick();
        if (name !== 'chart') this.tick();
      }
      e.drain();
    }

    tick() { this.scenes.update(1 / 60); if (this.scenes.step === 'cut' && this.scenes.name) this.scenes.restage(); this.engine.update(1 / 60); }
    /** A small gesture after `delay` seconds. */
    react(delay) { this.next = Math.min(this.next, delay); }
    gestures(dt) {
      if (this.still || !(['folded', 'win', 'throne', 'fly'].includes(this.shown)) || (this.next -= dt) > 0) return;
      const f = this.figures[0], win = this.shown === 'win'; if (f.gesture) { this.next = 0.2; return; }
      f.act(win ? 'pump' : (this.turnTaken = !this.turnTaken) ? 'glare' : 'nod'); this.next = win ? 5 : 8.5;
    }
    /** He stands on the floor, bends his knees, pushes off and rises to the height of the basket. */
    takeOff() {
      const t = this.still ? 99 : this.since, { star, ring, cape } = this, up = clamp((t - PUSH) / RISE, 0, 1), wave = clamp((t - PUSH) / 0.75, 0, 1);
      star.perch = 1.5 * smooth(Math.pow(up, 0.72)) + 0.06 * Math.sin((t - PUSH - RISE) * 1.25) * smooth((t - PUSH - RISE) / 1.5);
      star.pose = t < BEND ? 'ready' : t < PUSH ? 'crouch' : 'fly';
      cape.gale = this.still ? 1 : 0.22 + 0.78 * smooth((t - PUSH + 0.1) / 1.5) + 0.35 * smooth((t - PUSH) / 0.3) * (1 - smooth((t - PUSH - 0.5) / 1.4));
      ring.visible = wave > 0 && wave < 1; ring.scale.setScalar(0.35 + 2.6 * Math.sqrt(wave)); ring.material.opacity = 0.75 * (1 - wave) * (1 - wave);
    }
    advance(seconds) { for (let i = 0; i < seconds * 60; i++) this.tick(); this.engine.drain(); }

    /** Run the scene to a moment that reads well as a photograph, then stop it there. */
    holdStill() {
      const { engine: e, scenes, star } = this, until = (test, seconds) => { for (let i = 0; i < seconds * 60 && !test(); i++) this.tick(); };
      if (scenes.name === 'chart') this.advance(4);
      else if (scenes.name) {
        const kind = scenes.name === 'racks' ? this.wanted.project : this.wanted.skill;
        until(() => scenes.ready && (kind < 0 || scenes.item === kind), 14);
        if (scenes.name === 'dunk') until(() => star.action && star.action.type === 'dunk' && star.action.released, 6);
      } else if (this.shown === 'game') until(() => e.phase === 'live' && e.ball.state === 'held' && Math.abs(e.ball.x) > 4 && Math.abs(e.ball.x) < 10, 12);
      e.drain(); e.frozen = true;
    }

    /* -------------------------------------------------------------- match */

    /** Hand over to the game: scenes are put away and the lights are up. */
    leave() {
      this.scenes.exit(); this.engine.hold = false; this.throne.root.visible = false; this.cape.show(null); this.ring.visible = false; this.star.perch = 0;
      this.engine.frozen = false;
      for (const p of this.engine.players) p.pose = null;
      this.running = false; this.view = this.shown = null; this.waiting = -1; this.dipping = 0; this.dip = 1; this.power = undefined;
      this.arena.sun.position.set(...MATCH_KEY);
      this.light.level.snap(1); this.light.crowd.snap(1); this.light.spot.snap(0);
      this.arena.setLight(1, 0);
    }

    /** Opening camera move for a match, about 2.2 s, ending on the broadcast camera. Resolves when over. */
    intro() {
      this.introTime = this.still ? INTRO : 0; this.introDone = false;
      if (this.finishIntro) this.finishIntro();
      return new Promise((resolve) => (this.finishIntro = resolve));
    }

    skipIntro() { if (!this.introDone) { this.introTime = INTRO; this.playIntro(0); } }

    playIntro(dt) {
      this.introTime += dt;
      const t = clamp(this.introTime / INTRO, 0, 1), k = t * t * t * (t * (t * 6 - 15) + 10), c = this.camera, tall = innerWidth < innerHeight, phone = innerWidth / innerHeight < 0.65; // ends where followPlay in main.js begins
      const x = clamp(this.engine.ball.x + (phone ? this.engine.direction(this.engine.offense) * 3.5 : 0), -11.5, 11.5), mix = (a, b, q) => a + (b - a) * q;
      // Low and wide across the tip-off, then a crane up to the broadcast seat. Height leads, so it clears the players.
      const up = smooth(t * 1.35);
      c.position.set(mix(x + 2.4 - t * 0.8, x * (tall ? 0.96 : 0.8), k), mix(1.5, phone ? 16 : 8.6, up * 0.35 + k * 0.65), mix(tall ? 6.8 : 5.4, phone ? 13.5 : 16.6, k));
      c.lookAt(this.look.set(x * mix(1, tall ? 0.98 : 0.87, k), mix(1.35, 1.1, k), mix(0, phone ? 0.4 : -0.5, k)));
      this.lens(mix(tall ? 58 : 44, phone ? 57 : tall ? 52 : 37, k), 0, mix(0, tall ? 0.04 : -0.02, k));
      const lit = smooth(this.introTime / 0.6);
      this.arena.setLight(0.04 + 0.96 * lit, 0, 0.04 + 0.96 * smooth((this.introTime - 0.3) / 0.7));
      if (t < 1) return;
      this.introDone = true; this.fresh = false;
      if (this.finishIntro) { this.finishIntro(); this.finishIntro = null; }
    }

    /* -------------------------------------------------------------- frame */

    /** Call once per frame, after the engine, while no match is being played. */
    update(dt, time) {
      if (!this.running) { if (!this.introDone) this.playIntro(dt); return; }
      if (!this.view) return;
      if (!this.still) {
        this.changeScene(dt);
        this.clock += dt; this.since += dt; this.throne.time.value = this.clock; if (this.shown === 'fly') this.takeOff(); this.gestures(dt);
      }
      this.place(dt, this.clock, this.still || this.fresh);
      this.fresh = false;
    }

    changeScene(dt) {
      const next = VIEWS[this.view].scene;
      if (this.shown === 'dunk' && this.waiting < 0 && !this.dipping && this.scenes.step === 'cut') this.dipping = -1;
      if (this.waiting >= 0 && (this.waiting -= dt) < 0) this.dipping = this.fresh || this.shown === null ? -2 : -1;
      if (this.dipping < 0) {
        this.dip = this.dipping === -2 ? 0 : Math.max(0, this.dip - dt / DIP_OUT);
        if (this.dip > 0) return;
        if (this.shown !== next) this.arrange(next); else if (this.scenes.step === 'cut') this.scenes.restage();
        this.fresh = true; // cut to the new picture while it is dark
        this.dipping = 1;
      } else if (this.dipping > 0 && (this.dip = Math.min(1, this.dip + dt / DIP_IN)) === 1) this.dipping = 0;
    }

    /** Camera and lights for this frame. */
    place(dt, t, snap) {
      const v = VIEWS[this.view], g = this.goal, q = this.pose, ball = clamp(this.engine.ball.x * 0.45 + (this.star.x + this.star.vx * 0.4) * 0.55, -11.5, 11.5);
      this.focus += (ball - this.focus) * (snap ? 1 : 1 - Math.exp(-dt * 2.2));
      const lean = this.wanted.career > 0 ? -0.3 : 0;
      this.lean += (lean - this.lean) * (snap ? 1 : 1 - Math.exp(-dt * 2));
      v.shot(g, this, t); this.fit(g);

      if (snap) { q.px.snap(g.p.x); q.py.snap(g.p.y); q.pz.snap(g.p.z); q.lx.snap(g.l.x); q.ly.snap(g.l.y); q.lz.snap(g.l.z); q.f.snap(g.f); q.x.snap(g.x); q.y.snap(g.y); } else {
        const far = Math.hypot(g.p.x - q.px.value, g.p.z - q.pz.value), rate = 4.6 - Math.min(1, far * 0.05);
        const cruise = Math.min(3.4, 0.4 * Math.max(0, far - 3)); // long moves rise over the players and sink at the end
        q.px.to(g.p.x, rate, dt); q.py.to(g.p.y + cruise, rate * 1.25, dt); q.pz.to(g.p.z, rate, dt);
        q.lx.to(g.l.x, rate, dt); q.ly.to(g.l.y, rate, dt); q.lz.to(g.l.z, rate, dt);
        q.f.to(g.f, rate, dt); q.x.to(g.x, rate, dt); q.y.to(g.y, rate, dt);
      }
      this.star.eye = this.camera.position; this.cape.follow(this.figures[0], t, this.still);
      const c = this.camera, reach = Math.hypot(g.p.x - g.l.x, g.p.z - g.l.z) * 0.0022, hand = snap ? 0 : reach; // slight hand-held sway
      c.position.set(q.px.value, q.py.value, q.pz.value);
      this.clearObstacles(c.position, dt, snap);
      this.look.set(q.lx.value + hand * (Math.sin(t * 0.9) + 0.6 * Math.sin(t * 1.7 + 1)), q.ly.value + hand * (Math.sin(t * 1.1 + 2) + 0.5 * Math.sin(t * 2.1)), q.lz.value);
      c.lookAt(this.look);
      this.lens(q.f.value, q.x.value, q.y.value);
      this.setLights(v, dt, snap);
    }

    /** Choose the free part of the screen, and the zoom (or distance) that fits the subject into it. */
    fit(g) {
      const w = innerWidth, h = innerHeight, sideways = w <= 900 && h <= 500, narrow = w <= 900 && !sideways, partW = narrow ? 1 : sideways ? 0.42 : 0.5, layer = narrow && document.querySelector('.layer:not([hidden])'), partH = narrow ? (layer ? layer.offsetTop / h : 0.42) : 0.92; // above the panel, wherever menu.css puts it
      g.x = narrow ? 0 : sideways ? -0.29 : -0.24; // a phone on its side has the menu on the left 58%
      g.y = narrow ? 0.5 - (partH / 2 + Math.min(0.03, 20 / h)) : 0.01;
      const across = g.w / partW / (w / h), need = Math.max(g.h / partH, across) / 2, d = g.p.distanceTo(g.l);
      const widest = Math.tan((narrow ? 31 : 28) * RAD);
      if (need / d > widest) g.p.sub(g.l).multiplyScalar(need / d / widest).add(g.l); // too wide a lens: step back instead
      g.f = (2 * Math.atan(need / g.p.distanceTo(g.l))) / RAD;
    }

    lens(fov, x, y) {
      const c = this.camera;
      c.fov = fov; c.aspect = innerWidth / innerHeight;
      c.setViewOffset(innerWidth, innerHeight, x * innerWidth, y * innerHeight, innerWidth, innerHeight);
      c.updateMatrixWorld();
    }

    /** Rise over anybody or any hoop in the way, and stay out of the stands. */
    clearObstacles(c, dt, snap) {
      let floor = 0.5;
      for (const p of this.engine.active()) floor = Math.max(floor, 3.1 * smooth((2 - Math.hypot(p.x - c.x, p.z - c.z)) / 1.1));
      const hoop = Math.hypot(Math.max(0, 11.8 - Math.abs(c.x)), Math.max(0, Math.abs(c.z) - 1.1));
      floor = Math.max(floor, 4.7 * smooth((1.8 - hoop) / 1.3));
      const lift = Math.max(0, floor - c.y); // eased, because players can appear underneath
      if (snap) this.lift.snap(lift); else this.lift.to(lift, 12, dt);
      c.y += Math.max(0, lift - 0.8, this.lift.value);
      c.z = Math.max(c.z, -8.8);
      if (c.z < 9) c.x = clamp(c.x, -16.3, 16.3);
    }

    setLights(v, dt, snap) {
      const { level, spot, crowd } = this.light;
      if (snap) { level.snap(v.light); crowd.snap(v.light); spot.snap(v.spot); this.power = undefined; } else {
        let floor = v.light, stands = v.light;
        if (this.power !== undefined) { // from the title: first bank, second bank, then the stands
          const t = (this.power += dt);
          floor = v.light * (t < 0.12 ? 0.1 : t < 0.42 ? 0.45 : 1); stands = v.light * (t < 0.62 ? 0.12 : 1);
          if (t > 1.3) this.power = undefined;
        }
        const rate = this.power !== undefined ? 14 : 5;
        level.to(floor, rate, dt); crowd.to(stands, rate, dt); spot.to(v.spot, 6, dt);
      }
      if (this.shown === 'throne' && !this.still) { const on = 0.06 + 0.94 * smooth((this.since - 0.5) / 0.9); spot.snap(v.spot * on); level.snap(v.light * (0.25 + 0.75 * on)); } // the throne comes out of the dark
      this.arena.aimSpot(this.star.x, this.star.z);
      this.arena.setLight(clamp(level.value, 0, 1) * this.dip, clamp(spot.value, 0, 1) * this.dip, clamp(crowd.value, 0, 1) * (0.35 + 0.65 * this.dip));
    }
  }
  Hoops.Stage = Stage;
})(window.Hoops);
