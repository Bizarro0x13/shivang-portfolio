/**
 * Basketball simulation. No rendering and no DOM access, so whole games can be
 * played and tested headlessly (see tests/engine.test.js).
 *
 * Exactly one of these is true at any time, and every change goes through
 * giveBall(), throwPass(), launchShot() or looseBall():
 *   held   - ball.owner is a player
 *   pass   - in the air to ball.receiver
 *   shot   - in the air to the rim, outcome already decided at release
 *   loose  - free, anyone in reach can take it
 */
(function (root) {
  'use strict';
  const Hoops = (root.Hoops = root.Hoops || {});
  const { COURT, TUNING: T, DIFFICULTY, EVEN } = Hoops;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const angleDelta = (to, from) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

  /** Distance from p to segment ab, plus how far along the segment it falls (0..1). */
  function segmentDistance(p, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const along = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return { distance: Math.hypot(p.x - a.x - dx * along, p.z - a.z - dz * along), along };
  }

  /** Half-court positions, as [distance from the hoop towards half court, z]. */
  const SPOTS = [
    [8.1, 0], [6.3, 5.0], [6.3, -5.0], [0.9, 6.9], [0.9, -6.9], [1.8, 2.9], [1.8, -2.9], [5.0, 2.6], [5.0, -2.6],
  ];
  const HOME_SPOT = [0, 1, 2, 3, 6]; // default spot for each role, guard to centre

  const { MOVES, DUNKS, read } = Hoops.moves;
  const FINISH = new Set(['dunk', 'layup']);

  class Athlete {
    constructor(team, role) {
      this.team = team;
      this.role = role;
      this.active = true;
      this.x = 0; this.z = 0; this.vx = 0; this.vz = 0;
      this.yaw = team ? -Math.PI / 2 : Math.PI / 2;
      this.height = 0; // feet above the floor
      this.turn = 0; // extra rotation during a spinning dunk
      this.hand = -1; // hand on the ball: -1 right, 1 left
      this.burst = 0; // seconds of extra pace after a dribble move
      this.moves = 0; this.movedLast = -9; // dribble moves in quick succession fool nobody
      this.vy = 0;
      this.crouch = 0;
      this.guard = 0; // 0 relaxed .. 1 defensive stance
      this.action = null;
      this.wantX = 0; this.wantZ = 0; // desired velocity
      this.lookAt = null;
      this.pose = null; // stance set by the menu scenes, a key of STANCES in figure.js
      this.jumpIn = undefined; // seconds until a planned contest
      this.spot = HOME_SPOT[role];
      this.stun = 0;
      this.cooldown = 0;
      this.seen = { x: 0, z: 0 }; // where a defender believes his man is
    }
    get speed() { return Math.hypot(this.vx, this.vz); }
    get airborne() { return this.height > 0.02; }
    /** World position of a point in the player's own frame (right-handed, +z forward). */
    local(x, y, z) {
      const yaw = this.yaw + this.turn, s = Math.sin(yaw), c = Math.cos(yaw);
      return { x: this.x + c * x + s * z, y, z: this.z - s * x + c * z };
    }
    /** Head for a point, slowing on arrival so players settle instead of jittering. */
    steer(target, maxSpeed) {
      const dx = target.x - this.x, dz = target.z - this.z, d = Math.hypot(dx, dz);
      if (d < 0.18) { this.wantX = this.wantZ = 0; return true; }
      const speed = Math.min(maxSpeed, d * 3.2);
      this.wantX = (dx / d) * speed; this.wantZ = (dz / d) * speed;
      return false;
    }
  }

  class Engine {
    constructor({ random = Math.random } = {}) {
      this.random = random;
      this.players = [0, 1].flatMap((t) => [0, 1, 2, 3, 4].map((r) => new Athlete(t, r)));
      this.ball = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, state: 'loose', owner: null, receiver: null, t: 0, spin: 0, dribble: 0, blend: 0, from: { x: 0, y: 1, z: 0 } };
      this.events = [];
      this.input = { x: 0, z: 0, sprint: false };
      this.user = false; // is a person controlling team 0?
      this.controlled = null;
      this.idle = 0;
      this.staged = false; // a scene, not the rules, is directing the players
      this.reset({ size: 5 });
    }

    /* ------------------------------------------------------------ set-up */

    reset({ size = 5, user = false, score = [0, 0], seconds = T.gameSeconds, difficulty = 'pro' } = {}) {
      this.size = size;
      this.user = user;
      this.frozen = false; // hold everything still, for a still picture
      this.difficulty = DIFFICULTY[difficulty] ? difficulty : 'pro';
      const { solo, ...rival } = DIFFICULTY[this.difficulty];
      this.rival = size === 1 ? { ...rival, ...solo } : rival;
      const ease = user ? this.rival.window : 1;
      // The release window in force. The shot meter should draw its band from this.
      this.perfectWindow = T.shotPerfectWindow * ease; this.goodWindow = T.shotGoodWindow * ease;
      this.staged = false;
      this.score = score.slice();
      this.clock = seconds;
      this.shotClock = T.shotClock;
      this.overtime = false;
      this.time = 0;
      this.stats = { shots: [0, 0], made: [0, 0], threes: [0, 0] };
      this.meter = null;
      this.queued = null;
      this.inbounder = null;
      this.switchedForLoose = false;
      this.input = { x: 0, z: 0, sprint: false };
      this.controlled = null;
      for (const p of this.players) {
        p.active = p.role < size;
        this.clearAction(p);
        p.vx = p.vz = p.wantX = p.wantZ = p.stun = p.cooldown = 0;
        p.guard = 0; p.pose = null; p.jumpIn = undefined; p.lookAt = null; p.reachFor = null; p.movedAt = undefined;
        p.spot = HOME_SPOT[p.role];
        const s = this.spotPosition(0, p.spot), back = p.team ? 1.5 : 0;
        p.x = lerp(s.x, 0, 0.45) + back; p.z = s.z * (p.team ? 0.8 : 1);
        if (p.role === 0) { p.x = p.team ? 2.4 : -1; p.z = 0; }
        p.yaw = p.team ? -Math.PI / 2 : Math.PI / 2;
        p.seen = { x: p.x, z: p.z };
      }
      this.phase = 'live';
      this.refreshRoster();
      const star = this.players[0], b = this.ball;
      Object.assign(b, star.local(0, 1.18, 0.36), { vx: 0, vy: 0, vz: 0, noCatch: 0, done: false });
      this.giveBall(star, true);
    }

    /** Rebuild the player lists. Call after changing any athlete's `active` flag by hand. */
    refreshRoster() {
      this.everyone = this.players.filter((p) => p.active);
      this.rosters = [0, 1].map((t) => this.everyone.filter((p) => p.team === t));
    }

    /** Players on court. The list is shared, so copy it before sorting. */
    active(team) { return team === undefined ? this.everyone : this.rosters[team]; }
    /** Computer behaviour for a team. Difficulty only touches the away side, and only against a person. */
    level(team) { return this.user && team === 1 ? this.rival : EVEN; }
    emit(type, detail = {}) { this.events.push({ type, ...detail }); }
    drain() { const e = this.events; this.events = []; return e; }
    direction(team) { return team ? -1 : 1; }
    hoop(team) { return { x: this.direction(team) * COURT.hoopX, y: COURT.rimHeight, z: 0 }; }
    hoopDistance(p, team = p.team) { return dist(p, this.hoop(team)); }
    spotPosition(team, i) { return { x: this.direction(team) * (COURT.hoopX - SPOTS[i][0]), z: SPOTS[i][1] }; }
    isThree(p) {
      const h = this.hoop(p.team);
      return dist(p, h) > COURT.threePoint || Math.abs(p.z) > COURT.cornerThree;
    }
    nearestOpponent(p) {
      let best = null, d = Infinity;
      for (const o of this.active(1 - p.team)) { const e = dist(o, p); if (e < d) { d = e; best = o; } }
      return { player: best, distance: d };
    }
    /** The man each defender is responsible for has the same role on the other team. */
    matchup(p) { return this.players[(1 - p.team) * 5 + p.role]; }
    clearAction(p) { p.action = null; p.height = 0; p.vy = 0; p.crouch = 0; p.turn = 0; }

    /* -------------------------------------------------------- ball state */

    setBall(state) {
      const b = this.ball;
      this.glide();
      b.state = state;
      b.t = 0;
      b.owner = b.receiver = null;
    }

    /** Ease the ball from where it is now into its next position. */
    glide() {
      const b = this.ball;
      b.from = { x: b.x, y: b.y, z: b.z };
      b.blend = 1;
    }

    giveBall(p, fresh = false) {
      const change = fresh || this.offense !== p.team;
      this.setBall('held');
      this.ball.owner = p;
      this.ball.dribble = 0;
      p.hand = -1;
      this.offense = p.team;
      this.lastTouch = p.team;
      this.holdTime = 0;
      this.thinkIn = 0.3 * this.level(p.team).decision;
      this.plan = null;
      if (change) {
        this.shotClock = T.shotClock;
        for (const q of this.active(p.team)) q.spot = HOME_SPOT[q.role];
        this.emit('possession', { team: p.team });
      }
      if (this.user && p.team === 0) this.control(p);
      else if (this.user && change) this.control(this.closestToBall(0));
    }

    throwPass(from, to, safe = false) {
      this.clearAction(from);
      from.action = { type: 'pass', t: 0 };
      from.yaw = Math.atan2(to.x - from.x, to.z - from.z);
      const b = this.ball;
      this.setBall('pass');
      b.receiver = to;
      b.passer = from;
      b.start = { x: b.x, y: b.y, z: b.z };
      b.duration = clamp(dist(from, to) / T.passSpeed, 0.18, 1.3);
      b.safe = safe; // nobody can pick off an inbounds pass
      b.tried = new Set();
      this.emit('pass');
      if (this.user && from.team === 0) this.control(to);
    }

    looseBall(vx, vy, vz) {
      this.setBall('loose');
      this.ball.blend = 0;
      Object.assign(this.ball, { vx, vy, vz });
      this.switchedForLoose = false;
      this.plan = null;
    }

    closestToBall(team, exclude) {
      return this.active(team).filter((p) => p !== exclude).sort((a, b) => dist(a, this.ball) - dist(b, this.ball))[0];
    }

    /* ------------------------------------------------------------- user */

    control(p) {
      if (!p || p === this.controlled) return;
      this.controlled = p;
      this.idle = 0;
      this.emit('control', { player: p });
    }

    press(button) {
      if (!this.user || this.phase === 'over') return;
      const p = this.controlled, b = this.ball;
      const attacking = this.offense === 0 && (b.state === 'held' || b.state === 'pass');
      if (button === 'switch') {
        if (attacking || this.size === 1) return;
        const order = this.active(0).slice().sort((a, c) => dist(a, b) - dist(c, b));
        // First press goes to the man nearest the ball, further presses walk outwards.
        const next = order[0] === p ? order[1] : this.time - (this.lastSwitch ?? -9) < 1.2 ? order[(order.indexOf(p) + 1) % order.length] : order[0];
        this.lastSwitch = this.time;
        this.control(next);
      } else if (attacking) {
        // Remember a press made a moment early, for instance while the pass is still on its way.
        if (!this.attack(button)) this.queued = { button, left: 0.45, held: true };
      } else if (button === 'shoot') {
        if (p && !this.busy(p) && !p.airborne && !p.stun) this.beginContest(p);
      } else if (button === 'pass' && b.owner && b.owner.team === 1) this.trySteal(p);
    }

    /** Is the player committed to something that cannot be cut short? The end of a dribble move flows into a shot or pass. */
    busy(p) {
      const a = p.action;
      if (!a || a.type === 'pass' || a.type === 'steal') return false;
      return !(a.type === 'move' && a.t / a.duration > 0.62);
    }

    /** Shoot or pass now if the user's player is able to. */
    attack(button) {
      const p = this.controlled;
      if (this.phase !== 'live' || this.ball.owner !== p || this.busy(p)) return false;
      if (button === 'move') return this.beginMove(p, this.chooseMove(p, this.input.x, this.input.z));
      if (button === 'shoot') this.beginShot(p, true);
      else { const to = this.passTarget(); if (to) this.throwPass(p, to); }
      return true;
    }

    runQueue(dt) {
      const q = this.queued;
      if (!q) return;
      const p = this.controlled;
      if ((q.left -= dt) <= 0 || this.offense !== 0) { this.queued = null; return; }
      if (this.ball.owner !== p) return;
      // A tap is enough for a finish. A jump shot needs the button still held, or it would leave early.
      if (q.button === 'shoot' && !q.held && this.hoopDistance(p) > T.finishRange) { this.queued = null; return; }
      if (this.attack(q.button)) this.queued = null;
    }

    release(button) {
      if (button !== 'shoot') return;
      if (this.queued && this.queued.button === 'shoot') this.queued.held = false;
      const a = this.controlled && this.controlled.action;
      if (a && a.type === 'shot' && a.manual && a.releaseAt === null) a.releaseAt = Math.max(a.t, T.shotEarliest);
    }

    /** Team-mate the next pass would go to: whoever the stick points at, or the most open man. */
    passTarget() {
      const p = this.controlled;
      if (!this.user || !p || this.ball.owner !== p) return null;
      const aim = Math.hypot(this.input.x, this.input.z) > 0.3;
      let best = null, top = -Infinity;
      for (const m of this.active(0)) {
        if (m === p) continue;
        const d = dist(m, p) || 1;
        const facing = aim ? ((m.x - p.x) * this.input.x + (m.z - p.z) * this.input.z) / d : 0;
        const score = aim ? facing * 6 - d * 0.12 : this.passValue(p, m);
        if (score > top) { top = score; best = m; }
      }
      return best;
    }

    /* ---------------------------------------------------------- shooting */

    beginShot(p, manual = false, sure = false) {
      if (this.busy(p)) return;
      this.glide();
      const h = this.hoop(p.team), d = dist(p, h);
      const closing = p.speed > 1.6 && ((h.x - p.x) * p.vx + (h.z - p.z) * p.vz) / (d * p.speed) > 0.55;
      if (d < T.finishRange || (closing && d < T.drivingFinishRange)) return this.beginFinish(p);
      p.action = { type: 'shot', t: 0, manual, sure, releaseAt: manual ? null : T.shotIdeal, released: false };
      p.lookAt = h;
      p.vx *= 0.3; p.vz *= 0.3;
      if (manual) this.meter = { player: p, value: 0, verdict: null, t: 0 };
      this.alertDefence(p, 0.12);
    }

    beginFinish(p) {
      const h = this.hoop(p.team), s = this.direction(p.team), d = dist(p, h);
      const behind = (p.x - h.x) * s > 0.15; // on the baseline side: come round the board, not through it
      const guard = this.nearestOpponent(p).distance;
      // Dunk with a run-up or from right under the rim, unless somebody is standing in the lane.
      const lane = this.active(1 - p.team).some((o) => { const q = segmentDistance(o, p, h); return q.distance < 0.75 && q.along > 0.1; });
      const canDunk = !behind && !lane && guard > 0.85 && d < (p.speed > 4 ? T.drivingFinishRange - 0.1 : T.dunkRange + 0.6) && (p.speed > 2.2 || d < 1.6);
      const side = clamp(p.z, -1, 1);
      const to = canDunk ? { x: h.x - s * 0.5, z: side * 0.2 } : { x: h.x - s * 0.62, z: side * 0.55 + (side >= 0 ? 0.12 : -0.12) };
      if (behind) { to.x = h.x + s * 0.05; to.z = (p.z >= 0 ? 1 : -1) * 0.95; }
      const clip = canDunk ? this.chooseDunk() : 'layup';
      const duration = canDunk ? clamp(d / 5.2, 0.62, 0.86) * (clip === 'spin' || clip === 'windmill' ? 1.12 : 1) : clamp(d / 5.6, 0.48, 0.74);
      // A layup goes up with the hand further from the defence; dunks other than two-handed ones do the same.
      p.action = { type: canDunk ? 'dunk' : 'layup', clip, hand: p.hand, t: 0, duration, from: { x: p.x, z: p.z }, to, released: false };
      p.lookAt = h;
      this.alertDefence(p, Math.max(0.05, duration - 0.42));
    }

    /** Any dunk, any time: each of the four is equally likely. */
    chooseDunk() { return this.nextDunk || DUNKS[Math.floor(this.random() * DUNKS.length)]; }

    /* ---------------------------------------------------- dribble moves */

    /** Pick a move from the stick: away from the ball crosses over, back steps back, ahead goes between the legs. */
    chooseMove(p, x, z) {
      const m = Math.hypot(x, z), h = this.hoop(p.team), yaw = Math.atan2(h.x - p.x, h.z - p.z), s = Math.sin(yaw), c = Math.cos(yaw);
      if (m < 0.3) return { clip: this.time - p.movedLast < 1.1 && p.lastMove === 'legs' ? 'cross' : 'legs', yaw };
      const ahead = (x * s + z * c) / m, left = (x * c - z * s) / m;
      if (ahead < -0.6) return { clip: 'stepback', yaw };
      if (Math.abs(left) > 0.35) return { clip: Math.sign(left) !== p.hand ? 'cross' : 'behind', yaw };
      return { clip: 'legs', yaw };
    }

    beginMove(p, { clip, yaw }) {
      if (p.action && p.action.type !== 'pass') { if (p.action.type !== 'move' || this.busy(p)) return false; }
      if (p.stun || p.airborne) return false;
      const m = MOVES[clip], s = Math.sin(yaw), c = Math.cos(yaw), hand = p.hand, to = m.keeps ? 0 : -hand;
      const stick = p === this.controlled && this.user ? this.input : { x: 0, z: 0 };
      this.glide();
      p.moves = this.time - p.movedLast < 1.3 ? p.moves + 1 : 0; p.movedLast = this.time; p.lastMove = clip;
      p.action = {
        type: 'move', clip, hand, t: 0, duration: m.seconds, swapped: false, yaw,
        vx: s * m.ahead + c * m.drive * to + stick.x * 1.3, vz: c * m.ahead - s * m.drive * to + stick.z * 1.3,
      };
      this.shake(p, clip, hand);
      this.emit('move', { player: p, clip });
      return true;
    }

    /** The defender in front bites on the ball side; now and then he loses his feet altogether. */
    shake(p, clip, hand) {
      if (this.staged) return;
      const { player: o, distance } = this.nearestOpponent(p);
      if (!o || distance > 2.4 || o.action || o.airborne) return;
      const fresh = 1 / (1 + p.moves * 1.2), level = this.level(o.team), yaw = Math.atan2(o.x - p.x, o.z - p.z);
      const c = Math.cos(yaw), s = Math.sin(yaw), wrong = clip === 'stepback' ? 0 : hand;
      const leaning = (o.vx * c - o.vz * s) * hand > 1 || (clip === 'stepback' && o.vx * -s + o.vz * -c > 1.5);
      if (o === this.controlled && this.user && this.idle < 0.45) return; // a person defends for himself
      o.seen.x += (c * wrong * 1.1 - (clip === 'stepback' ? s * 0.9 : 0)) * fresh; o.seen.z += (-s * wrong * 1.1 - (clip === 'stepback' ? c * 0.9 : 0)) * fresh;
      o.fooled = 0.32 * fresh * Math.min(1.4, level.reaction);
      if (this.random() < (leaning ? 0.2 : 0.06) * fresh * level.reaction) { o.stun = 0.85; o.stumble = this.time; this.emit('ankles', { player: o, by: p }); }
    }

    /** Nearby computer defenders decide whether to go up with the shooter. */
    alertDefence(shooter, delay) {
      if (this.staged) return;
      for (const o of this.active(1 - shooter.team)) {
        if (o === this.controlled && this.user && this.idle < 0.5) continue;
        const d = dist(o, shooter);
        if (d < 2.3 && !o.action && !o.stun && this.random() < 0.8 * this.level(o.team).contest) o.jumpIn = delay + this.random() * 0.22;
      }
    }

    /** Defensive pressure on a shot, 0 open .. 1 smothered. */
    pressure(p) {
      let worst = 0;
      for (const o of this.active(1 - p.team)) {
        const d = dist(o, p), hand = o.airborne ? 1 : 0.72;
        worst = Math.max(worst, clamp((2.1 - d) / 1.4, 0, 1) * hand);
      }
      return clamp(worst * this.level(1 - p.team).contest, 0, 1);
    }

    blocker(p, chance) {
      for (const o of this.active(1 - p.team)) {
        if (o.height > 0.16 && dist(o, p) < T.blockRange && this.random() < chance) return o;
      }
      return null;
    }

    baseChance(d) { return d < 3 ? 0.62 : d < 5 ? 0.5 : d < 7.2 ? 0.45 : d < 8.8 ? 0.38 : d < 10.5 ? 0.2 : 0.04; }

    /** Take back a jump shot that has not been released, leaving the player with the ball. */
    cancelShot() {
      const p = this.controlled, a = p && p.action;
      this.queued = null;
      if (!a || a.type !== 'shot' || a.released || this.ball.owner !== p) return;
      this.clearAction(p); this.meter = null; this.glide();
    }

    launchJumpShot(p) {
      const a = p.action, d = this.hoopDistance(p), pressure = this.pressure(p);
      a.released = true;
      let made, verdict = null;
      const error = a.t - T.shotIdeal;
      if (a.manual) {
        const off = Math.abs(error);
        verdict = off <= this.perfectWindow ? 'perfect' : off <= this.goodWindow ? 'good' : error < 0 ? 'early' : 'late';
        const range = d < 9 ? 1 : d < 11 ? 0.75 : 0.3;
        const chance = { perfect: 1 - pressure * 0.22, good: 0.6 - pressure * 0.32, early: 0.14, late: 0.14 }[verdict] * range;
        made = this.random() < chance;
        this.meter.verdict = verdict; this.meter.t = 0;
        this.emit('verdict', { verdict, contested: pressure > 0.55 });
      } else made = this.random() < this.baseChance(d) * (1.2 - pressure * 0.6) * this.level(p.team).shooting;
      if (a.sure) return this.launchShot(p, true, 0.74 + d * 0.058);
      const block = verdict !== 'perfect' || pressure > 0.7 ? this.blocker(p, 0.3) : null;
      if (block) return this.block(p, block);
      this.launchShot(p, made, 0.74 + d * 0.058, a.manual ? Math.sign(error) : 0);
    }

    launchShot(p, made, duration, bias = 0) {
      const b = this.ball, h = this.hoop(p.team), s = this.direction(p.team);
      const points = this.isThree(p) ? 3 : 2;
      const target = { x: h.x, y: h.y + 0.1, z: h.z };
      if (!made) { // short, long or off to the side of the rim
        const along = bias || (this.random() < 0.5 ? -1 : 1), side = (this.random() - 0.5) * 0.3;
        const len = Math.hypot(h.x - p.x, h.z - p.z) || 1;
        target.x += ((h.x - p.x) / len) * 0.23 * along; target.z += ((h.z - p.z) / len) * 0.23 * along + side;
      }
      this.setBall('shot');
      Object.assign(b, { blend: 0, made, points, shooter: p, team: p.team, duration, start: { x: b.x, y: b.y, z: b.z }, target, hoopSide: s });
      b.vx = (target.x - b.x) / duration; b.vz = (target.z - b.z) / duration;
      b.vy = (target.y - b.y) / duration + 0.5 * T.gravity * duration;
      if (!this.staged) { this.stats.shots[p.team]++; if (points === 3) this.stats.threes[p.team]++; }
      this.emit('shot', { player: p });
    }

    block(shooter, by) {
      if (!this.staged) this.stats.shots[shooter.team]++; // a blocked shot is still an attempt
      const away = Math.atan2(shooter.x - by.x, shooter.z - by.z) + (this.random() - 0.5);
      this.looseBall(Math.sin(away) * 2.6, 2.2, Math.cos(away) * 2.6);
      this.lastTouch = by.team;
      this.ball.noCatch = 0.3;
      this.emit('block', { player: by });
    }

    score_(p, points) {
      this.emit('swish', { team: p.team });
      if (this.staged) { this.ball.done = true; return; }
      this.score[p.team] += points;
      this.stats.made[p.team]++;
      this.emit('score', { team: p.team, points, player: p });
      if (this.overtime) return this.finish();
      this.deadBall(1 - p.team, true);
    }

    /* ------------------------------------------------------------- rules */

    /** Stop play and set up the next possession for a team. */
    deadBall(team, afterScore = false) {
      this.phase = 'dead';
      this.phaseTime = 0;
      this.afterScore = afterScore;
      this.offense = team;
      this.shotClock = T.shotClock;
      this.plan = null;
      this.meter = this.meter && this.meter.verdict ? this.meter : null;
      const mates = this.active(team);
      for (const q of mates) q.spot = HOME_SPOT[q.role];
      // The player closest to the ball restarts; the guard comes to receive.
      const others = mates.filter((q) => q.role !== 0);
      this.inbounder = (afterScore && others.length ? others : mates).slice().sort((a, b) => dist(a, this.ball) - dist(b, this.ball))[0];
      for (const p of this.active()) p.jumpIn = undefined;
      if (this.clock <= 0 && !this.overtime) { this.endOfTime(); if (this.phase === 'over' || this.overtime) return; }
      this.emit('possession', { team });
      if (this.user) this.control(team === 0 ? this.players[0] : this.closestToBall(0));
    }

    violation(name, team) {
      this.emit('whistle', { name });
      if (this.ball.owner) { this.clearAction(this.ball.owner); this.looseBall(0, 0, 0); }
      this.deadBall(team);
    }

    finish() {
      this.phase = 'over';
      this.meter = null;
      this.emit('final', { score: this.score.slice() });
    }

    updateRestart(dt) {
      const b = this.ball, taker = this.inbounder, side = this.direction(1 - this.offense);
      this.phaseTime += dt;
      if (b.state === 'loose') { // walk over and pick the ball up
        if (this.phaseTime < 0.35) { taker.wantX = taker.wantZ = 0; return; }
        taker.steer(b, 6.3); taker.lookAt = b;
        if (dist(taker, b) < 0.75 && b.y < 1.5 && !taker.action) {
          this.setBall('held');
          b.owner = taker;
          this.lastTouch = taker.team;
          this.restartHeld = 0;
          if (!this.afterScore || this.size === 1) { this.phase = 'live'; this.giveBall(taker, true); }
        }
        return;
      }
      if (b.state !== 'held') return;
      this.restartHeld += dt;
      const line = { x: side * 14.45, z: clamp(taker.z, -3, 3) || 1.5 };
      const ready = taker.steer(line, 5.5), guard = this.players[this.offense * 5];
      taker.lookAt = guard;
      if ((ready && this.restartHeld > 0.3 && dist(guard, taker) < 11.2) || this.restartHeld > 2) {
        this.phase = 'live';
        this.shotClock = T.shotClock;
        this.throwPass(taker, guard, true);
      }
    }

    updateRules(dt) {
      if (this.phase === 'dead') return this.updateRestart(dt);
      if (this.phase !== 'live') return;
      const b = this.ball;
      if (!(b.state === 'pass' && b.safe)) this.clock = Math.max(0, this.clock - dt); // starts on the catch after an inbounds pass
      if (b.state === 'held' || (b.state === 'pass' && !b.safe)) {
        this.shotClock -= dt;
        const shooting = b.owner && b.owner.action && ['shot', 'layup', 'dunk'].includes(b.owner.action.type);
        if (this.shotClock <= 0 && !shooting) return this.violation('Shot clock', 1 - this.offense);
      }
      // Out once it lands beyond the line; in the air it can still be saved.
      const low = b.y < 0.16, ax = Math.abs(b.x), az = Math.abs(b.z);
      if (b.state === 'loose' && (ax > 14.9 || az > 8.4 || (low && (ax > COURT.halfLength + 0.12 || az > COURT.halfWidth + 0.12)))) {
        b.vx *= 0.2; b.vz *= 0.2;
        return this.violation('Out of bounds', 1 - this.lastTouch);
      }
      // A shot that was already under way at the buzzer is allowed to finish.
      if (this.clock <= 0 && b.state !== 'shot' && !(b.owner && this.busy(b.owner))) this.endOfTime();
    }

    /** Time is up: the leader wins, a tie goes to sudden death with a fair draw for the ball. */
    endOfTime() {
      if (this.score[0] !== this.score[1]) return this.finish();
      const again = this.overtime;
      this.overtime = true;
      this.clock = 60;
      if (again) return; // still level, so simply keep playing
      this.emit('whistle', { name: 'Overtime. Next basket wins' });
      if (this.ball.owner) { this.clearAction(this.ball.owner); this.looseBall(0, 0, 0); } else if (this.ball.state === 'pass') this.looseBall(0, 0, 0);
      this.deadBall(this.random() < 0.5 ? 0 : 1);
    }

    /* ---------------------------------------------------------- defence */

    beginContest(p) {
      p.action = { type: 'contest', t: 0 };
      p.vy = 3.3; p.height = 0.021;
      p.lookAt = this.ball.owner || this.ball;
    }

    trySteal(p) {
      const target = this.ball.owner;
      if (!p || !target || p.action || p.cooldown > 0 || p.stun || this.phase !== 'live') return;
      p.action = { type: 'steal', t: 0, target, done: false };
      p.cooldown = 0.9;
      p.lookAt = target;
    }

    /** The hand has arrived: is the ball still there to be taken? */
    finishSteal(p) {
      const a = p.action, target = a.target;
      a.done = true;
      const there = this.phase === 'live' && this.ball.owner === target && dist(p, target) < T.stealRange;
      const level = this.level(p.team).steal, care = this.level(target.team).care;
      if (there && !this.busy(target) && !target.airborne && this.random() < T.stealChance * level * care) {
        this.emit('steal', { player: p });
        target.stun = 0.45;
        this.giveBall(p, true);
      } else { p.stun = 0.35; this.emit('reach'); }
    }

    /* -------------------------------------------------- computer players */

    passValue(from, to) {
      const open = this.nearestOpponent(to).distance, d = dist(from, to), hoop = this.hoopDistance(to);
      let lane = 0;
      for (const o of this.active(1 - from.team)) {
        const s = segmentDistance(o, from, to);
        if (s.along > 0.08 && s.along < 0.95 && s.distance < 0.9) lane += 0.9 - s.distance;
      }
      const points = this.isThree(to) ? 3 : 2;
      return this.baseChance(hoop) * points * clamp(0.45 + open * 0.28, 0.45, 1.25) - lane * 1.4 - (d > 10 ? 0.35 : 0) - (d < 2 ? 0.3 : 0);
    }

    thinkOffence(h, dt) {
      if (h.action && h.action.type === 'move') { h.lookAt = this.hoop(h.team); return; }
      const hoop = this.hoop(h.team), s = this.direction(h.team), d = dist(h, hoop);
      h.lookAt = hoop;
      this.holdTime += dt;
      this.thinkIn -= dt;
      if (h.action) { h.wantX = h.wantZ = 0; return; } // let a shot or pass finish
      if (h.x * s < 1.5 && d > 11) { // bring the ball up quickly, around anyone in the way
        const o = this.nearestOpponent(h), ahead = (o.player.x - h.x) * s;
        const swerve = o.distance < 1.9 && ahead > 0 ? (h.z >= o.player.z ? 1 : -1) * 2.6 : 0;
        h.steer({ x: s * (COURT.hoopX - 7.8), z: clamp(h.z * 0.7 + swerve * 2, -6, 6) }, T.bringUpSpeed);
        return;
      }
      if (this.thinkIn <= 0) {
        this.thinkIn = (0.24 + this.random() * 0.18) * this.level(h.team).decision;
        const guard = this.nearestOpponent(h), late = this.shotClock < 6;
        const own = this.baseChance(d) * (this.isThree(h) ? 3 : 2) * clamp(0.45 + guard.distance * 0.28, 0.45, 1.25);
        const bar = late ? 0.55 : 1.16 - this.holdTime * 0.07;
        const mate = this.active(h.team).filter((m) => m !== h).map((m) => ({ m, v: this.passValue(h, m) })).sort((a, b) => b.v - a.v)[0];
        if (d < T.finishRange || (own > bar && this.holdTime > 0.3) || this.shotClock < 1.6) return this.beginShot(h);
        if (mate && this.holdTime > 0.7 && mate.v > own + 0.15 && this.random() < 0.4) return this.throwPass(h, mate.m);
        if (!this.plan || this.plan.until < this.time) {
          const blocked = this.active(1 - h.team).some((o) => { const q = segmentDistance(o, h, hoop); return q.distance < 0.8 && q.along < 0.7; });
          if (!blocked || this.random() < 0.3) this.plan = { type: 'drive', until: this.time + 1.7, side: this.random() < 0.5 ? -1 : 1 };
          else this.plan = { type: 'probe', until: this.time + 0.9, x: s * (COURT.hoopX - 7 - this.random() * 1.6), z: clamp(h.z + (this.random() - 0.5) * 5, -5.5, 5.5) };
        }
      }
      // A crowded handler makes a move, then usually attacks the side he went to.
      const near = this.nearestOpponent(h);
      if (this.plan && near.distance < 1.9 && d > 4.2 && this.time - h.movedLast > 1.1 && this.random() < dt * 1.5) {
        const r = this.random(), clip = r < 0.45 ? 'cross' : r < 0.66 ? 'legs' : r < 0.86 ? 'behind' : 'stepback';
        if (this.beginMove(h, { clip, yaw: Math.atan2(hoop.x - h.x, hoop.z - h.z) })) { if (clip !== 'stepback') this.plan = { type: 'drive', until: this.time + 1.6, side: h.action.vz > 0 ? 1 : -1 }; return; }
      }
      if (this.plan && this.plan.type === 'drive') {
        const o = this.nearestOpponent(h), bend = o.distance < 1.6 && d > 2.5 ? this.plan.side * 1.7 : 0;
        h.steer({ x: hoop.x - s * 0.5, z: bend }, 6);
        if (d < T.drivingFinishRange - 0.7) this.beginShot(h);
      } else if (this.plan) h.steer(this.plan, 3);
      else { h.wantX = h.wantZ = 0; }
    }

    /** Off the ball: hold a spot, and only move if the handler drives into it. */
    thinkSpacing(p) {
      const b = this.ball, h = b.owner || b.receiver || b;
      const mates = this.active(p.team).filter((m) => m !== p && m !== h);
      const here = this.spotPosition(p.team, p.spot);
      const crowded = dist(here, h) < 2.6 && h.x * this.direction(p.team) > 2;
      if (crowded && !(p.movedAt > this.time - 1.6)) {
        const taken = new Set(mates.map((m) => m.spot));
        let best = p.spot, cost = Infinity;
        SPOTS.forEach((_, i) => {
          if (taken.has(i) || i === p.spot) return;
          const q = this.spotPosition(p.team, i);
          if (dist(q, h) < 3.4) return;
          const c = dist(q, p);
          if (c < cost) { cost = c; best = i; }
        });
        p.spot = best; p.movedAt = this.time;
      }
      const target = this.spotPosition(p.team, p.spot);
      p.steer(target, Math.abs(p.x - target.x) > 6 ? 6.3 : 4.4);
      p.lookAt = h;
    }

    thinkDefence(p, dt) {
      const level = this.level(p.team), man = this.matchup(p), hoop = this.hoop(1 - p.team), h = this.ball.owner || this.ball.receiver;
      const onBall = man === h, settled = man.x * this.direction(1 - p.team) > 0;
      // Defenders react a beat late, which is what lets a dribbler beat his man.
      const k = 1 - Math.exp(-dt / ((onBall ? 0.13 : 0.25) * level.reaction * (p.fooled > 0 ? 3.4 : 1)));
      p.seen.x += (man.x - p.seen.x) * k; p.seen.z += (man.z - p.seen.z) * k;
      const toHoop = Math.hypot(hoop.x - p.seen.x, hoop.z - p.seen.z) || 1;
      const ux = (hoop.x - p.seen.x) / toHoop, uz = (hoop.z - p.seen.z) / toHoop;
      // Alone he has nobody behind him, so he gives a runner more room.
      const cushion = this.size === 1 && toHoop > 6 ? 1.25 + man.speed * 0.13 : 1.25;
      const gap = onBall ? Math.min(cushion, toHoop * 0.5) : clamp(dist(man, h || man) * 0.16, 0.9, 2.2);
      let target = { x: p.seen.x + ux * gap, z: p.seen.z + uz * gap };
      if (!settled && toHoop > 13) target = { x: hoop.x * 0.5, z: man.z * 0.6 };
      // The closest spare defender steps into the lane when the ball gets past its man.
      if (h && !onBall && this.ball.owner && this.size > 1) {
        const first = this.players[p.team * 5 + h.role], hd = dist(h, hoop);
        if (hd < 6.4 && dist(first, hoop) > hd - 0.25) {
          const helper = this.active(p.team).filter((q) => q !== first).sort((a, b) => dist(a, hoop) - dist(b, hoop))[0];
          if (helper === p) target = { x: lerp(h.x, hoop.x, 0.45), z: lerp(h.z, hoop.z, 0.45) };
        }
      }
      const beaten = onBall && dist(p, hoop) > dist(man, hoop) - 0.2; // turn and sprint to recover
      p.steer(target, (beaten ? T.recoverySpeed : onBall ? T.defenderSpeed : 5.2) * level.speed);
      p.lookAt = onBall ? man : h || man;
      const stance = settled ? (onBall ? 1 : 0.55) : 0;
      p.guard += (stance - p.guard) * Math.min(1, dt * 5);
      if (onBall && this.ball.owner && dist(p, man) < 1.35 && p.cooldown <= 0 && this.random() < dt * 0.22 * level.steal) this.trySteal(p);
    }

    landing() {
      const b = this.ball, g = T.gravity, y = 1.9;
      const root = b.vy * b.vy + 2 * g * (b.y - y);
      const t = root > 0 ? (b.vy + Math.sqrt(root)) / g : 0;
      return { x: clamp(b.x + b.vx * t, -13.8, 13.8), z: clamp(b.z + b.vz * t, -7.3, 7.3), t };
    }

    thinkLoose(p, place, rank) {
      p.guard *= 0.9;
      if (rank < 2) {
        p.steer(rank ? { x: lerp(place.x, this.hoop(1 - p.team).x, 0.12), z: place.z + 0.5 } : place, 6);
        const b = this.ball, near = dist(p, b) < 0.95;
        if (near && b.y > 2.35 && b.y < 3.1 && b.vy < 0 && !p.action && !p.airborne && this.random() < 0.35) { p.vy = 3; p.height = 0.021; p.action = { type: 'rebound', t: 0 }; }
      } else if (p.team === this.offense) this.thinkSpacing(p); // keep the floor balanced
      else { // box out: stay between his man and the hoop
        const man = this.matchup(p), hoop = this.hoop(1 - p.team), d = dist(man, hoop) || 1;
        p.steer({ x: man.x + ((hoop.x - man.x) / d) * 1, z: man.z + ((hoop.z - man.z) / d) * 1 }, 4.6);
      }
      p.lookAt = this.ball;
    }

    think(dt) {
      const b = this.ball;
      if (this.phase === 'over') { for (const p of this.players) { p.wantX = p.wantZ = 0; p.guard *= 0.9; } return; }
      const place = b.state === 'loose' ? this.landing() : b.state === 'shot' ? { x: b.target.x - b.hoopSide * 1.4, z: 0 } : null;
      const rank = new Map();
      if (place) for (const t of [0, 1]) this.active(t).slice().sort((a, c) => dist(a, place) - dist(c, place)).forEach((p, i) => rank.set(p, i));

      for (const p of this.active()) {
        if (p.jumpIn !== undefined) { p.jumpIn -= dt; if (p.jumpIn <= 0) { p.jumpIn = undefined; if (!p.action) this.beginContest(p); } }
        if (this.phase === 'dead') {
          if (p === this.inbounder) continue;
          const side = this.direction(1 - this.offense);
          if (p.team === this.offense) {
            if (p.role === 0 && this.afterScore) { p.steer({ x: side * 4.2, z: this.inbounder.z > 0 ? -1.6 : 1.6 }, 5.5); p.lookAt = b; } else this.thinkSpacing(p);
          } else { p.guard *= 0.92; p.steer({ x: this.spotPosition(this.offense, HOME_SPOT[p.role]).x * 0.75, z: SPOTS[HOME_SPOT[p.role]][1] * 0.6 }, 5); p.lookAt = b; }
          continue;
        }
        if (place) { this.thinkLoose(p, place, b.state === 'shot' ? rank.get(p) + (rank.get(p) ? 0 : 1) : rank.get(p)); continue; }
        if (p.team === this.offense) {
          p.guard *= 0.85;
          if (b.owner === p) { if (!(this.user && p === this.controlled)) this.thinkOffence(p, dt); } else if (b.receiver === p) { p.wantX *= 0.9; p.wantZ *= 0.9; p.lookAt = b; } else this.thinkSpacing(p);
        } else this.thinkDefence(p, dt);
      }
    }

    applyInput(dt) {
      if (!this.user || this.phase === 'over') return;
      const b = this.ball;
      this.runQueue(dt);
      if (b.state === 'loose' && this.phase === 'live' && !this.switchedForLoose) {
        this.switchedForLoose = true;
        const place = this.landing(), best = this.active(0).slice().sort((a, c) => dist(a, place) - dist(c, place))[0];
        if (dist(this.controlled, place) > dist(best, place) + 1.2) this.control(best);
      }
      const p = this.controlled, i = this.input, mag = Math.min(1, Math.hypot(i.x, i.z));
      if (!p) return;
      const handler = b.owner === p;
      this.idle = mag > 0.1 ? 0 : this.idle + dt;
      if (p === this.inbounder && this.phase === 'dead') return; // he is fetching the ball
      if (mag > 0.1) {
        const catching = b.receiver === p ? 0.55 : 1; // drift while the pass arrives, so the catch flows into the run
        const top = (i.sprint ? T.sprintSpeed : T.jogSpeed) * mag * catching, len = Math.hypot(i.x, i.z);
        p.wantX = (i.x / len) * top; p.wantZ = (i.z / len) * top;
        p.lookAt = handler ? null : b.owner && b.owner.team !== 0 ? b.owner : b;
      // With no input for a moment, a defender keeps playing his man on his own.
      } else if (handler || this.idle < 0.45) { p.wantX = p.wantZ = 0; p.lookAt = handler ? this.hoop(0) : b.owner || b; }
    }

    /* ------------------------------------------------------------ motion */

    updateAction(p, dt) {
      const a = p.action, b = this.ball;
      if (p.height > 0 || p.vy > 0) {
        if (!a || !FINISH.has(a.type)) {
          p.height += p.vy * dt; p.vy -= T.gravity * dt;
          if (p.height <= 0) { p.height = 0; p.vy = 0; if (a && (a.type === 'contest' || a.type === 'rebound')) p.action = null; }
        }
      }
      if (!a) {
        // With the ball and a man close by he plays low; otherwise the stance follows his defending.
        const low = b.owner === p && this.phase === 'live' && !this.staged ? 0.34 + 0.24 * clamp((2.6 - this.nearestOpponent(p).distance) / 1.4, 0, 1) : 0;
        p.crouch += (Math.max(low * clamp(1.2 - p.speed / 6, 0.3, 1), p.guard * 0.75 + 0.12) - p.crouch) * Math.min(1, dt * 8); return;
      }
      a.t += dt;
      if (a.type === 'shot') {
        p.crouch = a.t < T.shotGather ? Math.sin((a.t / T.shotGather) * Math.PI) * 0.85 : Math.max(0, p.crouch - dt * 6);
        if (!a.jumped && a.t >= T.shotGather) { a.jumped = true; p.vy = T.shotJumpSpeed; p.height = 0.021; }
        if (this.meter && this.meter.player === p && !a.released) this.meter.value = clamp(a.t / T.shotLatest, 0, 1);
        if (!a.released && b.owner === p && (a.t >= T.shotLatest || (a.releaseAt !== null && a.t >= a.releaseAt))) this.launchJumpShot(p);
        if (a.jumped && p.height <= 0 && a.t > (a.hold || T.shotGather + 0.2)) { if (!a.released && b.owner === p) this.launchJumpShot(p); this.clearAction(p); }
      } else if (a.type === 'move') {
        const m = MOVES[a.clip];
        p.crouch += (0.6 - p.crouch) * Math.min(1, dt * 14);
        if (!a.swapped && a.t > a.duration * 0.5) { a.swapped = true; if (!m.keeps) p.hand = -a.hand; }
        if (a.t >= a.duration) { p.action = null; p.burst = m.keeps ? 0 : 0.45; b.dribble = Math.ceil(b.dribble); this.glide(); }
      } else if (FINISH.has(a.type)) {
        const m = MOVES[a.clip], u = clamp(a.t / a.duration, 0, 1), peak = m.peak, v = clamp((u - m.leave) / (1 - m.leave), 0, 1);
        if (u < 1) {
          // Two gather steps on the floor, then a jump that is still rising slightly at the rim.
          const x = lerp(a.from.x, a.to.x, u), z = lerp(a.from.z, a.to.z, u);
          p.vx = (x - p.x) / dt; p.vz = (z - p.z) / dt; p.x = x; p.z = z;
          p.height = peak * (1 - (1 - v) ** 1.9);
          p.turn = m.turn ? read(m.turn, u)[0] : 0;
        } else if (!a.released) {
          a.released = true; a.land = a.t;
          const pressure = this.pressure(p), stop = !this.staged && this.blocker(p, a.type === 'dunk' ? 0.12 : 0.24);
          if (stop) this.block(p, stop);
          else if (a.type === 'dunk' && !this.staged && this.random() < (pressure - 0.4) * 0.7) this.launchShot(p, false, 0.12); // met at the rim, off the iron
          else if (a.type === 'dunk') {
            this.setBall('shot');
            Object.assign(b, { made: true, points: 2, shooter: p, team: p.team, duration: 0.05, start: { x: b.x, y: b.y, z: b.z }, target: this.hoop(p.team), hoopSide: this.direction(p.team), blend: 0 });
            b.vx = (b.target.x - b.x) / 0.05; b.vz = (b.target.z - b.z) / 0.05; b.vy = (b.target.y - b.y) / 0.05 + 0.5 * T.gravity * 0.05;
            if (!this.staged) this.stats.shots[p.team]++;
            this.emit('dunk', { player: p });
          } else this.launchShot(p, this.staged || this.random() < (0.86 - pressure * 0.47) * (p === this.controlled ? 1 : this.level(p.team).shooting), 0.42);
        } else {
          const since = a.t - a.land, hang = a.type === 'dunk' ? 0.42 : 0, held = a.type === 'dunk' ? lerp(peak, 0.8, clamp(since / 0.14, 0, 1)) : peak;
          p.height = since < hang ? held : Math.max(0, held - 0.5 * T.gravity * (since - hang) ** 2);
          p.vx = p.vz = 0;
          if (p.height <= 0) this.clearAction(p);
        }
      } else if (a.type === 'pass' || a.type === 'steal') {
        if (a.type === 'steal' && !a.done && a.t >= 0.12) this.finishSteal(p);
        if (a.t > 0.32 && p.action === a) p.action = null;
      } else if (a.t > 1.2) this.clearAction(p);
    }

    /** How far a player gives way in a collision: a set defender holds his ground, a finisher is not moved. */
    give(p) {
      if (p.action && FINISH.has(p.action.type)) return 0;
      return p.guard > 0.8 && p !== this.controlled ? 0.35 : 1;
    }

    updateBodies(dt) {
      for (const p of this.active()) {
        p.cooldown = Math.max(0, p.cooldown - dt); p.stun = Math.max(0, p.stun - dt);
        const locked = p.action && p.action.type !== 'pass' && p.action.type !== 'steal';
        const slow = p.stun ? (p.stun > 0.5 ? 0.12 : 0.35) : p.burst > 0 ? 1.12 : 1, tx = locked ? 0 : p.wantX * slow, tz = locked ? 0 : p.wantZ * slow;
        const move = p.action && p.action.type === 'move' ? p.action : null;
        p.burst = Math.max(0, p.burst - dt); p.fooled = Math.max(0, (p.fooled || 0) - dt);
        if (move) { // a hard push off the outside foot
          const k = 1 - Math.exp(-dt * 13); p.vx += (move.vx - p.vx) * k; p.vz += (move.vz - p.vz) * k; p.x += p.vx * dt; p.z += p.vz * dt;
        } else if (!(p.action && FINISH.has(p.action.type))) {
          const dx = tx - p.vx, dz = tz - p.vz, d = Math.hypot(dx, dz);
          const limit = (locked ? 7 : Math.hypot(tx, tz) < p.speed ? T.braking : T.acceleration) * dt;
          const k = d > limit ? limit / d : 1;
          p.vx += dx * k; p.vz += dz * k; p.x += p.vx * dt; p.z += p.vz * dt;
        }
        // Face the run at speed, otherwise face the play.
        let want = p.yaw;
        const facing = p.lookAt && (p.speed < 2.4 || p.guard > 0.4 || locked);
        if (move) want = move.yaw; else if (facing) want = Math.atan2(p.lookAt.x - p.x, p.lookAt.z - p.z); else if (p.speed > 0.4) want = Math.atan2(p.vx, p.vz);
        p.yaw += angleDelta(want, p.yaw) * (1 - Math.exp(-dt * (locked ? 16 : 11)));
        // Someone stepping back in after a restart is walked over the line, not snapped to it.
        const open = this.phase === 'dead' || this.staged;
        const edgeX = open ? 15.2 : Math.max(13.8, Math.min(15.2, Math.abs(p.x) - 3 * dt));
        const edgeZ = open ? 9 : Math.max(7.3, Math.min(9, Math.abs(p.z) - 3 * dt));
        p.x = clamp(p.x, -edgeX, edgeX); p.z = clamp(p.z, -edgeZ, edgeZ);
      }
      const list = this.active(), min = T.bodyRadius * 2;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], c = list[j], dx = c.x - a.x, dz = c.z - a.z, d = Math.hypot(dx, dz) || 0.001;
        if (d >= min) continue;
        const wa = this.give(a), wc = this.give(c), sum = wa + wc || 1, push = (min - d) / d;
        a.x -= dx * push * (wa / sum); a.z -= dz * push * (wa / sum); c.x += dx * push * (wc / sum); c.z += dz * push * (wc / sum);
      }
    }

    /** Where the ball sits for a player who has it. */
    heldPosition(p, dt) {
      const b = this.ball, a = p.action;
      if (a && MOVES[a.clip || a.type] && a.type !== 'hang') {
        const m = MOVES[a.clip || a.type], at = read(m.ball, a.type === 'shot' ? Math.min(a.t, T.shotIdeal) : a.t / a.duration), mirror = a.type === 'shot' ? 1 : -a.hand;
        if (a.type === 'move') {
          if (!a.bounced && a.t / a.duration > (m.keeps ? 0.34 : 0.48)) { a.bounced = true; this.emit('bounce', { strength: 0.75 }); }
          return p.local(at[0] * mirror, at[1], at[2]);
        }
        return p.local(at[0] * mirror, at[1] + p.height, at[2]);
      }
      if (p.pose) return p.local(-0.3, 1.02, 0.05); // the figure then moves it with the stance
      const still = this.phase === 'dead' || (this.staged && this.hold);
      if (still) return p.local(0, 1.18, 0.36);
      const before = Math.floor(b.dribble + 0.5);
      b.dribble += dt * (p.speed > 3 ? 1.9 : 1.6);
      if (Math.floor(b.dribble + 0.5) !== before) this.emit('bounce', { strength: 0.5 });
      const lift = Math.pow(Math.abs(Math.cos(b.dribble * Math.PI)), 0.8);
      return p.local(0.36 * p.hand, 0.125 + lift * (0.8 - p.crouch * 0.42), 0.32 + p.speed * 0.045);
    }

    updateBall(dt) {
      const b = this.ball;
      b.t += dt; b.noCatch = Math.max(0, (b.noCatch || 0) - dt);
      if (b.state === 'held') {
        const at = this.heldPosition(b.owner, dt);
        b.blend = Math.max(0, b.blend - dt / 0.14); // glide into the hands, never jump
        const k = b.blend * b.blend;
        b.vx = (at.x - b.x) / Math.max(dt, 1e-3); b.vz = (at.z - b.z) / Math.max(dt, 1e-3);
        b.x = lerp(at.x, b.from.x, k); b.y = lerp(at.y, b.from.y, k); b.z = lerp(at.z, b.from.z, k);
        b.spin += dt * 6;
      } else if (b.state === 'pass') {
        const to = b.receiver, at = to.local(0, 1.25, 0.34), u = clamp(b.t / b.duration, 0, 1);
        b.x = lerp(b.start.x, at.x, u); b.z = lerp(b.start.z, at.z, u);
        b.y = lerp(b.start.y, at.y, u) + Math.sin(u * Math.PI) * b.duration * 0.55;
        b.spin += dt * 14;
        if (!this.staged && !b.safe && u > 0.12 && u < 0.92) for (const o of this.active(1 - to.team)) {
          if (b.tried.has(o) || dist(o, b) > 0.62 || b.y > 2.35) continue;
          b.tried.add(o);
          if (this.random() < 0.13) { this.emit('steal', { player: o }); this.giveBall(o, true); return; }
        }
        if (u >= 1) this.giveBall(to);
      } else if (b.state === 'shot') {
        const t = Math.min(b.t, b.duration);
        b.x = b.start.x + b.vx * t; b.z = b.start.z + b.vz * t;
        b.y = b.start.y + b.vy * t - 0.5 * T.gravity * t * t;
        b.spin -= dt * 12;
        if (b.t >= b.duration) this.resolveShot();
      } else this.updateLoose(dt);
    }

    resolveShot() {
      const b = this.ball, h = this.hoop(b.team), p = b.shooter, points = b.points;
      if (b.made) {
        b.x = h.x; b.z = 0; b.y = h.y;
        this.looseBall(-b.hoopSide * 0.35, -2.4, (this.random() - 0.5) * 0.3);
        b.throughNet = true;
        this.score_(p, points);
      } else {
        const out = Math.atan2(b.z - h.z, b.x - h.x), speed = 1.3 + this.random() * 1.9;
        let vx = Math.cos(out) * speed; const vz = Math.sin(out) * speed + (this.random() - 0.5) * 2.2;
        if (vx * b.hoopSide > -0.4) vx = -b.hoopSide * (0.6 + this.random() * 1.7); // the backboard sends it back into play
        this.looseBall(vx, 2 + this.random() * 1.6, vz);
        b.noCatch = 0.28;
        this.lastTouch = p.team;
        this.shotClock = T.offensiveReboundClock;
        this.emit('rim', { team: p.team });
        if (this.staged) b.done = true;
      }
    }

    updateLoose(dt) {
      const b = this.ball;
      b.vy -= T.gravity * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.spin += dt * 5;
      if (b.y < 0.125) {
        b.y = 0.125;
        if (b.vy < -0.9) this.emit('bounce', { strength: clamp(-b.vy / 8, 0.1, 0.8) });
        b.vy = Math.abs(b.vy) < 0.9 ? 0 : -b.vy * 0.68;
        b.vx *= 0.86; b.vz *= 0.86;
      }
      if (this.phase === 'dead' || this.staged) { b.vx *= 1 - dt; b.vz *= 1 - dt; b.x = clamp(b.x, -14.6, 14.6); b.z = clamp(b.z, -8, 8); return; }
      if (this.phase !== 'live' || b.noCatch > 0) return;
      let best = null, score = Infinity;
      for (const p of this.active()) {
        const d = dist(p, b);
        if (p.stun || d > 0.68 || b.y > 2.3 + p.height || (p.action && !['rebound', 'contest'].includes(p.action.type))) continue;
        const s = d + this.random() * 0.25;
        if (s < score) { score = s; best = p; }
      }
      if (best) {
        const own = best.team === this.offense;
        if (best.action) best.action = null;
        const clockLeft = this.shotClock;
        this.giveBall(best, !own);
        if (own) this.shotClock = Math.max(clockLeft, 5);
        this.emit('rebound', { player: best });
      }
    }

    /* -------------------------------------------------------------- step */

    update(dt) {
      if (!(dt > 0)) return; // also covers NaN
      if (this.frozen) return;
      this.time += dt;
      if (!this.staged) { this.think(dt); this.applyInput(dt); }
      this.updateBodies(dt);
      for (const p of this.active()) this.updateAction(p, dt);
      this.updateBall(dt);
      if (!this.staged) this.updateRules(dt);
      if (this.meter && this.meter.verdict && (this.meter.t += dt) > 0.9) this.meter = null;
      if (this.meter && !this.meter.verdict && (!this.meter.player.action || this.ball.owner !== this.meter.player)) this.meter = null;
    }
  }

  Hoops.Engine = Engine;
  Hoops.util = { clamp, lerp, dist, angleDelta, segmentDistance };
})(typeof window === 'undefined' ? globalThis : window);
