/** Connects the menu, the 3D stage, the game engine, sound and the controls. */
(function (Hoops) {
  'use strict';
  const $ = (id) => document.getElementById(id), { clamp } = Hoops.util, T = Hoops.TUNING;

  document.querySelector('.scoreboard .away').textContent = Hoops.TEAMS[1].short; document.querySelector('.scoreboard .logo').setAttribute('aria-label', Hoops.TEAMS[0].short);

  const settings = new Hoops.Settings(), sound = new Hoops.Sound();
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => sound.unlock(), { once: true, capture: true });
  new Hoops.MusicPlayer(sound);

  const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'shoot', KeyE: 'pass', KeyQ: 'switch', KeyC: 'move' };
  /** Movement keys that are physically down. Tracked before the menu sees them, so one held through the intro or a pause still counts at tip-off. */
  const held = new Set();
  let onMove = () => {};
  const track = (e, down) => { const k = KEYS[e.code]; if (!k || ['shoot', 'pass', 'switch', 'move'].includes(k)) return; if (down) held.add(k); else held.delete(k); onMove(); };
  addEventListener('keydown', (e) => track(e, !(e.metaKey || e.ctrlKey || e.altKey)), true);
  addEventListener('keyup', (e) => track(e, false), true);

  /** 'menu', 'intro' (camera sweep before tip-off), 'live', 'paused' or 'over'. */
  const game = { state: 'menu', unlocked: 0, call: 0 };
  let world = null; // everything 3D, or null when WebGL is unavailable

  const menu = new Hoops.Menu({
    settings, sound,
    hooks: {
      view: (id) => world && world.view(id),
      highlight: (kind, index) => world && world.highlight(kind, index),
      play: () => world && world.play(),
      resume: () => world && world.resume(),
      restart: () => world && world.play(),
      quit: () => world && world.quit(),
    },
  });

  world = createWorld();
  Hoops.loading.then(() => { // the menu comes in as the cover leaves
    menu.start();
    if (menu.view === 'title' && Hoops.entrance) Hoops.entrance.open(sound, menu.panels.title);
    sound.apply();
  });
  requestAnimationFrame(() => requestAnimationFrame(() => { Hoops.loaded(); sound.prepare(); })); // the arena has been drawn once

  function unavailable(text) { $('notice').textContent = text; $('notice').hidden = false; document.documentElement.classList.add('no-3d'); return null; }

  function createWorld() {
    if (!window.THREE || !window.PEOPLE) return unavailable('The 3D arena could not load. Check your connection or ad blocker and reload. The rest of the site still works.');
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: $('court'), antialias: true, powerPreference: 'high-performance' }); } catch {
      return unavailable('The 3D arena and the game need WebGL, which is turned off in this browser. In Chrome or Edge, open Settings, then System, turn on graphics acceleration and relaunch.');
    }

    /* ------------------------------------------------------------- scene */

    const small = Math.min(innerWidth, innerHeight) < 600;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, 0.1, 90);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    let frame = 0;
    const draw = () => renderer.render(scene, camera), redraw = () => { if (!frame) draw(); };
    const arena = new Hoops.Arena(scene, { lowPower: small, onLoad: redraw });
    const ballMesh = Hoops.createBall(); scene.add(ballMesh);
    const ring = (inner, outer, colour, opacity) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 40), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return m;
    };
    const youRing = ring(0.46, 0.58, Hoops.PALETTE.you, 1), passRing = ring(0.48, 0.54, 0xffffff, 0.9);

    const engine = new Hoops.Engine();
    const figures = engine.players.map((p) => new (window.HERO && Hoops.Hero && !p.team && !p.role ? Hoops.Hero : Hoops.Figure)(scene, p, redraw));
    const scenes = new Hoops.Scenes(engine, scene, figures, ballMesh);
    const stage = new Hoops.Stage({ scene, camera, arena, engine, figures, scenes });
    stage.onActive = (kind, index) => menu.setActive(kind, index);
    const projects = Hoops.CONTENT.projects.flatMap((g) => g.items);

    /* ------------------------------------------------------- game camera */

    const position = new THREE.Vector3(), target = new THREE.Vector3(), goal = new THREE.Vector3();
    let focusX = 0, punch = 0; const closeUp = new THREE.Vector3();
    function followPlay(dt, snap) {
      const tall = innerWidth < innerHeight, ease = (rate) => (snap ? 1 : 1 - Math.exp(-dt * rate));
      const phone = innerWidth / innerHeight < 0.65; // too narrow for the side seat: sit higher and wider, so that team mates and the basket are in view
      const ahead = phone ? engine.direction(engine.offense) * 3.5 : 0; // towards the basket being attacked
      focusX += (clamp(engine.ball.x + ahead, -11.5, 11.5) - focusX) * ease(phone ? 2 : 2.6);
      position.lerp(goal.set(focusX * (tall ? 0.96 : 0.84), phone ? 16 : 7.5, phone ? 13.5 : 15.4), ease(5));
      target.lerp(goal.set(focusX * (tall ? 0.98 : 0.92), 1.15, phone ? 0.4 : -0.4), ease(5));
      // Lean in on a dunk by the visitor's team, and ease back out.
      const star = engine.players.find((p) => p.team === 0 && p.action && p.action.type === 'dunk'), near = star && settings.get('motion') ? 1 : 0;
      punch += (near - punch) * (snap ? 1 : 1 - Math.exp(-dt * (near ? 5 : 2.2)));
      camera.position.copy(position); goal.copy(target);
      if (star) { closeUp.set(star.x, 1.9 + star.height * 0.6, star.z); }
      goal.lerp(closeUp, punch * 0.6); camera.lookAt(goal); camera.fov = (phone ? 57 : tall ? 47 : 33) * (1 - punch * 0.42);
      camera.setViewOffset(innerWidth, innerHeight, 0, (tall ? 0.04 : -0.02) * innerHeight, innerWidth, innerHeight);
      camera.updateMatrixWorld();
    }

    /* -------------------------------------------------------- game states */

    const say = (text, seconds = 1.4) => { $('call').textContent = text; game.call = seconds; };
    const showPlayer = (inGame) => $('player-root').classList.toggle('in-game', inGame);

    function play() {
      $('game').hidden = true; hype = 0; game.unlocked = 0; restart = 0;
      const size = settings.get('mode');
      menu.closeOverlay(); menu.hide(); stage.leave();
      engine.reset({ size, user: true, seconds: settings.get('minutes') * 60, difficulty: settings.get('difficulty') });
      engine.drain();
      $('unlock').hidden = true; $('call').textContent = '';
      showPlayer(true); game.state = 'intro'; stage.intro(); start(true);
    }
    function tipOff() {
      game.state = 'live'; $('game').hidden = false; input.apply(); focusX = clamp(engine.ball.x, -11.5, 11.5); followPlay(0, true);
      say('Your ball'); sound.play('whistle', 0.35);
    }
    function pause() { if (game.state !== 'live') return; game.state = 'paused'; showPlayer(false); menu.pause({ score: engine.score.slice() }); }
    function resume() {
      if (game.state !== 'paused') return;
      menu.closeOverlay(); showPlayer(true); game.state = 'live';
      engine.cancelShot(); input.apply(); // a shot being timed when the match stopped cannot be finished fairly, so the player keeps the ball
    }
    function finish() { game.state = 'over'; const [us, them] = engine.score; showPlayer(false); $('game').hidden = true; menu.result({ score: engine.score.slice(), found: game.unlocked, total: projects.length }); stage.set(us > them ? 'win' : us < them ? 'lose' : 'career', { immediate: !settings.get('motion') }); }
    function quit() {
      game.state = 'menu'; $('game').hidden = true; youRing.visible = passRing.visible = false;
      engine.reset({ size: 5 }); engine.drain(); showPlayer(false); menu.closeOverlay(); menu.main('play');
      if (!settings.get('motion')) { stop(); still(); }
    }
    $('pause-button').onclick = pause;
    $('unlock').querySelector('a').addEventListener('click', pause); // the project opens in a new tab

    const VERDICT = { perfect: 'Perfect release', good: 'Good release', early: 'Too early', late: 'Too late' };
    let hype = 0;
    function handle(e) {
      const live = game.state === 'live', pan = (engine.ball.x - focusX) / 14, level = live ? 1 : 0.35;
      switch (e.type) {
        case 'bounce': sound.play('bounce', e.strength * 0.9 * level, 1, pan); break;
        case 'pass': sound.play('bounce', 0.12 * level, 1.7, pan); break;
        case 'swish': arena.swish(engine.direction(e.team)); sound.play('swish', 0.8 * level, 1, pan); if (engine.staged) hype = Math.max(hype, 0.5); break;
        case 'rim': arena.swish(engine.direction(e.team), 0.3); sound.play('rim', 0.7 * level, 1, pan); break;
        case 'dunk': sound.play('dunk', 0.9 * level, 1, pan); arena.rattle(engine.direction(e.player.team)); hype = Math.max(hype, 0.8); break;
        case 'move': sound.play('squeak', 0.16 * level, 1, pan); break;
        case 'ankles': if (live) { say(e.player.team ? 'Ankle breaker' : 'Beaten off the dribble'); if (e.player.team) sound.play('cheer', 0.4); } hype = Math.max(hype, 0.6); break;
        case 'score':
          hype = e.team ? 0.45 : 1;
          if (!live) break;
          sound.play(e.team ? 'groan' : 'cheer', e.team ? 0.4 : 0.75);
          say(e.team ? `${Hoops.TEAMS[1].name} scores ${e.points}` : e.points === 3 ? 'Three points' : 'Two points');
          if (!e.team && game.unlocked < projects.length) {
            const p = projects[game.unlocked++], [count, name, link] = $('unlock').children;
            count.textContent = `Project ${game.unlocked} of ${projects.length}`; name.textContent = p.name; link.hidden = !p.url; if (p.url) link.href = p.url; $('unlock').hidden = false;
          }
          break;
        case 'verdict': if (live) say(VERDICT[e.verdict] + (e.contested ? ', contested' : ''), 1); break;
        case 'steal': if (live) { say(e.player.team ? `Stolen by ${Hoops.TEAMS[1].name}` : 'Steal'); sound.play(e.player.team ? 'groan' : 'cheer', 0.35); } break;
        case 'block': if (live) say(e.player.team ? 'Blocked' : 'Great block'); hype = Math.max(hype, 0.5); break;
        case 'whistle': if (live) { say(e.name, 2); sound.play('whistle', 0.35); } break;
        case 'final': if (live) { sound.play('whistle', 0.4); sound.play('cheer', 0.8); finish(); } break;
      }
    }

    /* --------------------------------------------------------------- HUD */

    const point = new THREE.Vector3();
    const project = (x, y, z) => { point.set(x, y, z).project(camera); return [((point.x + 1) / 2) * innerWidth, ((1 - point.y) / 2) * innerHeight]; };
    const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    const touch = matchMedia('(pointer: coarse)').matches;
    function updateHud(dt) {
      const on = game.state === 'live' || game.state === 'paused', me = engine.controlled, aim = on ? engine.passTarget() : null;
      youRing.visible = on && !!me; passRing.visible = !!aim;
      if (aim) passRing.position.set(aim.x, 0.024, aim.z);
      if (!on || !me) return;
      youRing.position.set(me.x, 0.022, me.z);
      const [x, y] = project(me.x, 2.3 + me.height, me.z);
      $('you').style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
      const s = Math.ceil(engine.clock), shot = clamp(Math.ceil(engine.shotClock), 0, 24);
      setText($('score-home'), String(engine.score[0])); setText($('score-away'), String(engine.score[1]));
      setText($('game-clock'), `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
      setText($('shot-clock'), String(shot)); $('shot-clock').classList.toggle('low', shot <= 5);
      const m = engine.meter; $('meter').hidden = !m;
      if (m) {
        const [mx, my] = project(m.player.x, 1.4 + m.player.height, m.player.z);
        $('meter').style.transform = `translate(${mx + 34}px,${my - 52}px)`; $('meter').className = m.verdict || '';
        $('meter').firstElementChild.style.transform = `scaleY(${m.value})`;
      }
      if (game.call > 0 && (game.call -= dt) <= 0) $('call').textContent = '';
      const attack = engine.offense === 0, solo = engine.size === 1;
      if (touch) {
        setText($('pad-shoot'), attack ? 'Shoot' : 'Block'); setText($('pad-pass'), attack ? 'Pass' : 'Steal'); $('pad-pass').hidden = attack && solo;
        setText($('pad-switch'), attack ? 'Move' : 'Switch'); $('pad-switch').hidden = !attack && solo;
      } else {
        setText($('hint'), !attack ? `Space to block, E to steal${solo ? '' : ', Q to switch player'}` : engine.hoopDistance(me) < T.finishRange ? 'Tap Space to finish at the rim' : `Hold Space and release in the green band, C to dribble${solo ? '' : ', E to pass'}`);
      }
    }
    function placeMeterBand() {
      const width = engine.perfectWindow || T.shotPerfectWindow, from = (T.shotIdeal - width) / T.shotLatest, to = (T.shotIdeal + width) / T.shotLatest, band = $('meter').lastElementChild;
      band.style.bottom = `${from * 100}%`; band.style.height = `${(to - from) * 100}%`;
    }

    /* ---------------------------------------------------------- controls */

    const input = {
      held, stick: { x: 0, z: 0 },
      reset() { this.held.clear(); this.stick = { x: 0, z: 0 }; $('stick').firstElementChild.style.transform = ''; this.apply(); },
      apply() {
        const on = (k) => (this.held.has(k) ? 1 : 0), x = on('right') - on('left') + this.stick.x, z = on('down') - on('up') + this.stick.z, m = Math.max(1, Math.hypot(x, z));
        engine.input = { x: x / m, z: z / m, sprint: this.held.has('sprint') || Math.hypot(this.stick.x, this.stick.z) > 0.92 };
      },
    };
    onMove = () => { if (game.state === 'live') input.apply(); };
    addEventListener('keydown', (e) => {
      if (game.state === 'intro') { if (['Space', 'Enter', 'Escape'].includes(e.code) && !e.repeat) { e.preventDefault(); stage.skipIntro(); } return; }
      if (game.state !== 'live' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); e.stopImmediatePropagation(); pause(); return; }
      const k = KEYS[e.code]; if (!k) return;
      e.preventDefault(); if (e.repeat) return;
      if (['shoot', 'pass', 'switch', 'move'].includes(k)) engine.press(k);
    });
    addEventListener('keyup', (e) => { if (e.code === 'Space' && game.state === 'live') engine.release('shoot'); });
    addEventListener('blur', () => { pause(); input.reset(); }); // key releases are lost once the window has no focus
    for (const [id, button] of [['pad-shoot', 'shoot'], ['pad-pass', 'pass'], ['pad-switch', 'special']]) {
      const n = $(id);
      n.addEventListener('pointerdown', (e) => { e.preventDefault(); n.setPointerCapture(e.pointerId); if (game.state === 'live') engine.press(button === 'special' ? (engine.offense === 0 ? 'move' : 'switch') : button); });
      for (const t of ['pointerup', 'pointercancel']) n.addEventListener(t, () => engine.release(button));
      n.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    bindStick();
    function bindStick() {
      const s = $('stick'), knob = s.firstElementChild;
      const move = (e) => {
        const r = s.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / 48, z = (e.clientY - r.top - r.height / 2) / 48;
        const m = Math.hypot(x, z); if (m > 1) { x /= m; z /= m; }
        input.stick = m < 0.15 ? { x: 0, z: 0 } : { x, z }; knob.style.transform = `translate(${x * 40}px,${z * 40}px)`; input.apply();
      };
      const end = () => { input.stick = { x: 0, z: 0 }; knob.style.transform = ''; input.apply(); };
      s.addEventListener('pointerdown', (e) => { s.setPointerCapture(e.pointerId); move(e); });
      s.addEventListener('pointermove', (e) => { if (e.buttons) move(e); });
      s.addEventListener('pointerup', end); s.addEventListener('pointercancel', end);
    }

    /* -------------------------------------------------------------- loop */

    let last = 0, squeak = 1, restart = 0, average = 16, lag = 0, ratio = 1;
    const running = () => game.state === 'live' || game.state === 'over' || game.state === 'menu';

    /** Should never run. If the simulation ever produces an invalid position, restart play rather than show an empty court. */
    function recover() {
      const live = game.state !== 'menu', score = engine.score.slice(), seconds = Number.isFinite(engine.clock) ? engine.clock : 60;
      engine.reset(live ? { size: engine.size, user: true, score, seconds, difficulty: settings.get('difficulty') } : { size: 5 });
      if (!Number.isFinite(focusX)) focusX = 0;
      if (![position.x, target.x].every(Number.isFinite)) { position.set(0, 8.6, 16.6); target.set(0, 1.1, -0.5); followPlay(0, true); }
      if (!live && menu.view !== 'main') { scenes.exit(); stage.set(menu.view); }
    }
    /** The big moment of a dunk by the visitor plays at a little over half speed. */
    let slow = 1;
    function pace(dt) {
      const p = engine.controlled, a = p && p.action, big = game.state === 'live' && settings.get('motion') && a && a.type === 'dunk' && p.height > 0.25 && (!a.released || a.t - a.land < 0.12);
      slow += ((big ? 0.55 : 1) - slow) * (1 - Math.exp(-dt * 14)); return slow;
    }
    /** Draw the ball where the hand really is; once it has left, let that small correction fade out in flight. */
    function placeBall(b, dt) {
      const n = b.nudge || { x: 0, y: 0, z: 0 };
      if (!b.nudged) { const k = Math.exp(-dt * 12); n.x *= k; n.y *= k; n.z *= k; }
      b.nudged = false;
      ballMesh.position.set(b.x + n.x, Math.max(0.12, b.y + n.y), b.z + n.z); ballMesh.rotation.x = b.spin;
    }
    function step(dt, time) {
      dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
      if (running()) {
        dt *= pace(dt);
        const parts = Math.max(1, Math.ceil(dt * 60 - 0.01));
        for (let i = 0; i < parts; i++) { if (game.state === 'menu') scenes.update(dt / parts); engine.update(dt / parts); }
        if (game.state === 'menu' && engine.phase === 'over' && (restart += dt) > 4) { restart = 0; engine.reset({ size: 3 }); }
      }
      for (const e of engine.drain()) handle(e);
      if ((squeak -= dt) < 0) { squeak = 0.3 + Math.random() * 1.1; if (game.state === 'live' && engine.active().some((p) => p.speed > 3)) sound.play('squeak', 0.05 + Math.random() * 0.1, 0.85 + Math.random() * 0.4); }
      hype *= Math.exp(-dt * 0.8); sound.setCrowd(hype, !['menu', 'paused'].includes(game.state)); arena.update(dt, time, hype);
      if (game.state === 'menu' || game.state === 'intro' || game.state === 'over') { stage.update(dt, time); if (game.state === 'intro' && stage.introDone) tipOff(); } else followPlay(game.state === 'paused' ? 0 : dt);
      for (const f of figures) f.update(engine, dt, time);
      if (!engine.players.every((q) => Number.isFinite(q.x + q.z + q.yaw)) || !Number.isFinite(engine.ball.x + engine.ball.y + engine.ball.z)) recover();
      const b = engine.ball; ballMesh.visible = game.state === 'menu' ? scenes.showsBall : true; placeBall(b, dt);
      updateHud(dt);
    }
    function loop(now) {
      frame = requestAnimationFrame(loop);
      // The browser may stamp the first frame slightly before the moment the loop was started. Time must never run backwards.
      const raw = Math.max(0, now - last); last = now;
      if (raw > 0 && raw < 200 && settings.get('quality') === 'auto') { // lower the resolution, then shadows, if the device cannot keep up
        average += (raw - average) * 0.05; lag = average > 24 ? lag + 1 : 0;
        if (lag > 70) { lag = 0; average = 16; if (ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.78); resize(); } else arena.setQuality('low'); }
      }
      step(Math.min(0.05, raw / 1000), now / 1000); draw();
    }
    function start(force) { if (frame || document.hidden || !(force || settings.get('motion') || game.state !== 'menu')) return; last = performance.now(); frame = requestAnimationFrame(loop); }
    function stop() { cancelAnimationFrame(frame); frame = 0; }
    /** One settled picture, for visitors who prefer no motion. */
    function still() { for (let i = 0; i < 75; i++) step(1 / 30, i / 30); draw(); }
    function resize() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; if (game.state === 'menu' && !settings.get('motion')) settle(); else redraw(); }
    function applyQuality() {
      const q = settings.get('quality'), screen = devicePixelRatio || 1;
      ratio = q === 'low' ? Math.min(1, screen) * 0.8 : Math.min(screen, q === 'high' ? 2 : small ? 1.5 : 1.75);
      arena.setQuality(q === 'low' ? 'low' : 'high'); resize();
    }

    /** With motion off nothing is drawn by itself, so a new still is rendered shortly after a change. */
    function settle() { stop(); clearTimeout(settle.timer); settle.timer = setTimeout(() => { if (game.state === 'menu' && !settings.get('motion')) still(); }, 60); }
    function highlight(kind, index) { stage.highlight(kind, index); if (game.state === 'menu' && !settings.get('motion')) settle(); }
    function view(id) {
      if (game.state !== 'menu') return;
      const moving = settings.get('motion'); stage.set(id, { immediate: !moving });
      if (!moving) settle();
    }

    settings.on('theme', () => {
      arena.repaint(); stage.throne.repaint(); scenes.repaint(); Hoops.Figure.repaintShoes(); figures.forEach((f) => f.repaint());
      youRing.material.color.set(Hoops.PALETTE.you); redraw();
    });
    addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); pause(); } else start(); });
    settings.on('quality', applyQuality);
    settings.on('motion', (on) => { if (game.state !== 'menu') return; if (on) { stage.set(menu.view === 'main' ? 'play' : menu.view); start(); } else { stop(); still(); } });
    applyQuality(); step(0, 0); draw(); Hoops.loading.then(() => start()); // one picture now, so everything is prepared before the cover leaves
    if (document.fonts) document.fonts.load('700 60px "Barlow Condensed"').then(() => { arena.redrawText(); figures.forEach((f) => f.kit.redraw()); redraw(); }).catch(() => {});

    const api = { view, highlight, play: () => { play(); placeMeterBand(); }, resume, quit, stage };
    if (new URLSearchParams(location.search).has('test')) Hoops.debug = { ...api, engine, game, scenes, menu, sound, settings, step, draw, stop, start, still, input, camera, pause };
    return api;
  }
})(window.Hoops);
