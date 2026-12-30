/** Choreographed scenes behind the portfolio sections, played by the same athletes as the game. */
(function (Hoops) {
  'use strict';
  const { COURT } = Hoops, { clamp } = Hoops.util, HX = COURT.hoopX;
  const GROUPS = Hoops.CONTENT.projects.length, WIDTH = Math.min(52, 26 * (GROUPS - 1)); // racks spread along the three-point line
  const rackAngle = (k) => ((GROUPS > 1 ? -WIDTH + (2 * WIDTH * k) / (GROUPS - 1) : 0) * Math.PI) / 180;
  const rackSpot = (k) => ({ x: HX - Math.cos(rackAngle(k)) * 8.1, z: Math.sin(rackAngle(k)) * 6.97 });

  const START = { x: HX - 6, z: 0.75 }; // where a dunk begins

  class Scenes {
    constructor(engine, scene, figures, ballMesh) {
      Object.assign(this, { engine, figures });
      this.projects = Hoops.CONTENT.projects.flatMap((g, k) => g.items.map((p, slot) => ({ ...p, rack: k, slot })));
      this.skills = Hoops.CONTENT.skills.flatMap((g) => g.items);
      this.star = engine.players[0];
      this.name = null; this.onHighlight = () => {};
      this.highlightedAudit = -1;
      this.pinned = -1; // item the visitor is pointing at: keep repeating it
      this.buildRacks(scene, ballMesh); this.buildChart(scene, ballMesh);
    }

    buildRacks(scene, ballMesh) {
      this.racks = new THREE.Group(); this.rackBalls = [];
      const m = (this.steel = new THREE.MeshLambertMaterial({ color: Hoops.PALETTE.steel }));
      Hoops.CONTENT.projects.forEach((group, k) => {
        const g = new THREE.Group(), at = rackSpot(k), a = rackAngle(k), n = group.items.length, gap = Math.min(0.34, 2.2 / n), wide = Math.max(1.5, n * gap + 0.14);
        const box = (w, h, l, x, y) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); b.position.set(x, y, 0); b.castShadow = true; g.add(b); };
        box(wide, 0.05, 0.3, 0, 0.12); box(wide, 0.05, 0.3, 0, 0.78); box(0.05, 1, 0.34, 0.01 - wide / 2, 0.5); box(0.05, 1, 0.34, wide / 2 - 0.01, 0.5);
        group.items.forEach((_, i) => { const b = new THREE.Mesh(ballMesh.geometry, ballMesh.material); b.position.set((i - (n - 1) / 2) * gap, 0.95, 0); b.castShadow = true; this.rackBalls.push(b); g.add(b); });
        g.position.set(at.x - 0.75 * Math.cos(a), 0, at.z + 0.75 * Math.sin(a)); g.rotation.y = Math.atan2(HX - at.x, -at.z); this.racks.add(g);
      });
      this.racks.visible = false; scene.add(this.racks);
    }

    /** One arc per audit finding: highs from three-point range, mediums from inside it. */
    buildChart(scene, ballMesh) {
      this.chart = new THREE.Group(); this.arcs = [];
      const total = Hoops.CONTENT.audits.reduce((s, a) => s + a.high + a.medium, 0); let n = 0;
      Hoops.CONTENT.audits.forEach((audit, index) => {
        let high = audit.high, medium = audit.medium;
        for (let j = audit.high + audit.medium; j > 0; j--, n++) {
          const isHigh = medium === 0 || (high > 0 && high / audit.high >= medium / audit.medium); if (isHigh) high--; else medium--;
          const angle = ((total > 1 ? -78 + (156 * n) / (total - 1) : 0) * Math.PI) / 180, range = isHigh ? 8.3 + (n % 3) * 0.35 : 3.2 + ((n * 7) % 5) * 0.55;
          const from = new THREE.Vector3(HX - Math.cos(angle) * range, 0.03, clamp(Math.sin(angle) * range, -7.1, 7.1)), points = [];
          for (let q = 0; q <= 26; q++) { const u = q / 26; points.push(new THREE.Vector3(from.x + (HX - from.x) * u, from.y + (COURT.rimHeight - from.y) * u + 4 * (isHigh ? 3.2 : 2.2) * u * (1 - u), from.z * (1 - u))); }
          const curve = new THREE.CatmullRomCurve3(points), material = new THREE.MeshBasicMaterial({ color: isHigh ? Hoops.PALETTE.high : Hoops.PALETTE.medium, transparent: true });
          const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, isHigh ? 0.042 : 0.03, 5), material), mark = new THREE.Mesh(isHigh ? new THREE.CircleGeometry(0.26, 28) : new THREE.RingGeometry(0.16, 0.25, 28), material);
          mark.rotation.x = -Math.PI / 2; mark.position.copy(from);
          const ball = new THREE.Mesh(ballMesh.geometry, ballMesh.material);
          this.chart.add(tube, mark, ball); this.arcs.push({ index, isHigh, tube, material, curve, ball, n, count: tube.geometry.index.count });
        }
      });
      this.chart.visible = false; scene.add(this.chart);
    }

    /** After Hoops.setTheme(). */
    repaint() { this.steel.color.set(Hoops.PALETTE.steel); for (const a of this.arcs) a.material.color.set(Hoops.PALETTE[a.isHigh ? 'high' : 'medium']); }

    /** Where player `i` waits while the star performs: on the far sideline. */
    waitingSpot(i) { return { x: -8 + i * 1.75, z: -8.7 }; }

    /** Set up a scene. Players are placed at once, so call it while the lights are down. */
    enter(name) {
      if (this.name === name) return;
      const e = this.engine; this.leaveJersey(); this.name = name;
      this.chart.visible = name === 'chart'; this.racks.visible = name === 'racks';
      this.item = 0; this.wanted = null; this.step = 'walk'; this.time = 0; this.chartTime = 0;
      e.reset({ size: 5 }); e.staged = true; e.hold = name === 'racks';
      if (name === 'racks') e.looseBall(0, 0, 0);
      e.players.forEach((p, i) => {
        if (p === this.star && name === 'dunk') return;
        if (p === this.star && name !== 'chart') { p.x = HX - 5.6; p.z = 0.5; return; }
        const at = this.waitingSpot(i); p.x = at.x; p.z = at.z; p.yaw = 0.5;
      });
      if (name === 'dunk') this.restage(); else if (name !== 'racks') { const b = e.ball; Object.assign(b, this.star.local(0, 1.18, 0.36)); b.blend = 0; }
    }

    /** Is the star in place, so that the picture is worth looking at? */
    get ready() { return ['chart', 'dunk'].includes(this.name) || this.step === 'ready'; }

    has(name) { return ['racks', 'dunk', 'chart'].includes(name); }
    get start() { return START; }
    exit() { if (!this.name) return; this.leaveJersey(); this.name = null; this.chart.visible = this.racks.visible = false; this.engine.staged = false; this.engine.hold = false; }

    leaveJersey() { if (this.name === 'dunk') { const f = this.figures[0]; f.wearOwn(); f.kit.redraw(); } }
    request(i) { if (i >= 0) this.wanted = i; }
    /** Whether the game ball should be drawn. */
    get showsBall() { return !this.name || (this.name === 'racks' ? this.step !== 'walk' : this.name !== 'chart'); }

    update(dt) {
      if (!this.name || (this.engine.frozen && this.name !== 'chart')) return;
      const e = this.engine, star = this.star; this.time += dt;
      e.players.forEach((p, i) => {
        p.guard = 0; if (p === star && this.name !== 'chart') return;
        p.steer(this.waitingSpot(i), 4.7);
        p.lookAt = { x: HX - 4, z: 0 };
      });
      if (this.name === 'chart') return this.updateChart(dt);
      if (this.wanted !== null && this.name === 'racks' && (this.step === 'walk' || this.step === 'ready')) { if (this.wanted !== this.item) this.switchTo(this.wanted); this.wanted = null; }
      this[{ racks: 'updateRacks', dunk: 'updateDunk' }[this.name]]();
      if (this.step === 'wait' && (e.ball.done || this.time > 5)) { e.ball.done = false; this.go('rest'); }
      if (this.step === 'rest' && this.name === 'dunk') { if (this.time > (this.wanted !== null ? 0.5 : 1.1)) this.go('cut'); }
      else if (this.step === 'rest' && this.time > 1) {
        this.rackBalls.forEach((b) => (b.visible = true));
        this.item = this.pinned >= 0 ? this.pinned : (this.item + 1) % this.projects.length;
        this.go('walk');
      }
    }

    go(step) { this.step = step; this.time = 0; }

    /** Another item was picked before this one was shot: put down what belonged to it, or he runs on still reaching or holding. */
    switchTo(item) {
      const e = this.engine, p = this.star;
      p.reachFor = null; if (e.ball.owner === p) e.looseBall(0, 0, 0);
      this.rackBalls.forEach((b) => (b.visible = true));
      this.item = item; this.go('walk');
    }

    updateRacks() {
      const e = this.engine, p = this.star, project = this.projects[this.item], at = rackSpot(project.rack);
      p.lookAt = this.step === 'walk' ? null : e.hoop(0); // on the move he faces where he is going, without twisting back to the basket
      if (this.step === 'walk' && p.steer(at, 5)) {
        const from = this.rackBalls[this.item]; from.getWorldPosition(this.point || (this.point = new THREE.Vector3()));
        if (!p.reachFor) { this.time = 0; p.reachFor = { x: this.point.x, y: this.point.y + 0.1, z: this.point.z }; }
        p.lookAt = this.point; // turn to the rack and take the ball with both hands
        if (this.time < 0.55) return;
        from.visible = false; p.reachFor = null;
        Object.assign(e.ball, { x: this.point.x, y: this.point.y, z: this.point.z }); e.giveBall(p); this.onHighlight('project', this.item); this.go('ready');
      } else if (this.step === 'ready' && this.time > 0.6) { e.ball.done = false; e.beginShot(p, false, true); if (p.action) p.action.hold = 1.7; this.go('wait'); }
    }

    /** Every dunk starts with his back to the camera, so the skill on the jersey can be read. Called in the dark. */
    restage() {
      const e = this.engine, p = this.star;
      if (this.step === 'cut') this.item = this.wanted ?? (this.pinned >= 0 ? this.pinned : (this.item + 1) % this.skills.length);
      this.wanted = null; e.clearAction(p); Object.assign(p, START, { vx: 0, vz: 0, wantX: 0, wantZ: 0, yaw: Math.PI / 2 + 0.1 }); p.lookAt = e.hoop(0);
      e.ball.done = false; e.giveBall(p); Object.assign(e.ball, p.local(0.3, 1, 0.3)); e.ball.blend = 0;
      this.go('ready'); this.wearSkill();
    }
    wearSkill() { this.figures[0].setJersey(this.skills[this.item].toUpperCase()); this.onHighlight('skill', this.item); }

    updateDunk() {
      const e = this.engine, p = this.star; p.lookAt = e.hoop(0);
      if (this.step !== 'ready') return;
      if (this.wanted !== null && p.speed < 0.5) { this.item = this.wanted; this.wanted = null; this.time = 0.2; this.wearSkill(); }
      if (this.time < 1.7) return;
      const h = e.hoop(0), d = Math.hypot(h.x - p.x, p.z);
      p.wantX = ((h.x - p.x) / d) * 6.4; p.wantZ = (-p.z / d) * 6.4;
      if (d < 3.2) { e.ball.done = false; e.beginFinish(p); this.go('wait'); }
    }

    updateChart(dt) {
      this.chartTime += dt; const only = this.highlightedAudit;
      for (const a of this.arcs) {
        const grown = clamp((this.chartTime - 0.25 - a.n * 0.06) / 0.6, 0, 1), on = only < 0 || only === a.index;
        a.tube.geometry.setDrawRange(0, Math.floor((a.count * grown) / 30) * 30); a.material.opacity += ((on ? 1 : 0.12) - a.material.opacity) * Math.min(1, dt * 8);
        const u = ((this.chartTime - 1.6) * 0.4 + a.n * 0.381) % 1.6; a.ball.visible = grown >= 1 && u > 0 && u < 1 && on;
        if (a.ball.visible) { a.curve.getPoint(u, a.ball.position); a.ball.rotation.x -= dt * 8; }
      }
    }
  }
  Hoops.Scenes = Scenes;
})(window.Hoops);
