/**
 * The cape he wears on Contact ('hang') and My Career ('fly'): a real piece of cloth, simulated while it is shown.
 *
 * The cloth is a sheet cut from a ring, gathered into pleats along a line over his shoulders and behind the neck.
 * Every step: gravity and wind, then lengths, then the body (capsules around his bones), then speeds from what moved.
 * Small steps with one pass each (Macklin et al. 2019) keep it stiff, and a longest allowed distance to the shoulder
 * (Kim, Chentanez, Mueller 2012) keeps it from stretching. Wind pushes on the face of the cloth, not along it.
 * On top of the cloth: a finer mesh for drawing, a border of fur that follows its edge, and a collar with a chain.
 */
(function (Hoops) {
  'use strict';
  const { clamp } = Hoops.util, v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
  const smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); }, mix = (a, b, t) => a + (b - a) * t;
  /** The same "random" numbers on every visit. */
  const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const NX = 41, NY = 33, N = NX * NY, PLEATS = 7; // particles across, down, and folds sewn into the shoulders
  const FX = NX * 2 - 1, FY = NY * 2 - 1, F = FX * FY; // the drawn mesh has a point between every two
  const STEP = 1 / 240, MOST = 12, SKIN = 0.014; // seconds in a step, steps in a frame, distance kept from the body
  const CALM = 24; // the moment of the wind that a still picture shows
  const GOLD = '#d9a441', FUR = 0xefe9e4;

  /** Where the sewn folds are: a wave across the cloth, not quite regular. */
  const fold = (u) => TAU * (PLEATS * u + 0.16 * Math.sin(u * 9 + 1));
  /**
   * edge: how far forward the cloth reaches on the shoulder; length, top and hem of the cloth, in metres; bend: how easily it folds, across and down (larger is softer);
   * pleat: how sharply the folds are pressed into the cloth, at the shoulders and at the hem (radians), and press: with what force; apart: the least width of a piece with two folds, as a part of its full width, so that the cloth does not roll up; air: how much the wind catches the face of the cloth and drags along it; calm: loss of speed per second.
   */
  const SHAPES = {
    hang: { edge: 0.014, length: 1.60, top: 1.15, hem: 3.10, bend: [6e-6, 6e-6], pleat: [0.95, 0.85], press: 5, apart: 0.35, air: [2.6, 0.25], calm: 0.9 },
    fly: { edge: -0.014, length: 1.9, top: 1.15, hem: 2.75, bend: [1.2e-5, 1.0e-5], pleat: [0.95, 0.15], press: 3, apart: 0.62, air: [5.0, 0.55], calm: 0.5 },
  };
  // Seam over his left shoulder to the middle of the back, seen from the chest joint. The right side is its mirror image.
  const SEAM = [[0.238, 0.510, 0], [0.243, 0.520, -0.042], [0.205, 0.520, -0.090], [0.125, 0.510, -0.140], [0, 0.500, -0.160]];
  // The body: from bone (point) to bone (point), radius at both ends
  const BODY = [
    ['torso', [-0.17, 0.43, 0], 'torso', [0.17, 0.43, 0], 0.098, 0.098], ['torso', [-0.12, 0.31, 0.03], 'torso', [0.12, 0.31, 0.03], 0.152, 0.152], ['torso', [-0.07, 0.06, 0.03], 'torso', [0.07, 0.06, 0.03], 0.138, 0.138],
    ['hips', [-0.10, -0.06, 0.03], 'hips', [0.10, -0.06, 0.03], 0.142, 0.142], ['torso', [0, 0.45, -0.01], 'torso', [0, 0.60, 0.02], 0.075, 0.075], ['head', [0, 0.13, 0.03], 'head', [0, 0.17, 0.03], 0.125, 0.125],
    ...['R', 'L'].flatMap((s) => [[`s${s}`, null, `e${s}`, null, 0.092, 0.080], [`e${s}`, null, `w${s}`, [0, -0.09, 0], 0.072, 0.064], [`h${s}`, null, `k${s}`, null, 0.140, 0.122], [`k${s}`, null, `f${s}`, null, 0.120, 0.066], [`f${s}`, [0, -0.02, 0], `f${s}`, [0, -0.045, 0.15], 0.066, 0.052]]),
  ].map(([a, from, b, to, r0, r1]) => ({ a, b, from: v3(...(from || [0, 0, 0])), to: v3(...(to || [0, 0, 0])), r0, r1 }));

  /** Collects fur: soft bodies and pointed locks, all in one mesh. */
  class Fur {
    constructor() { this.at = []; this.out = []; this.index = []; }
    /** A lock: starts at `from`, points along `way`, curls towards `curl`. `soft` is the direction the fur as a whole faces. */
    lock(from, way, curl, soft, long, wide, round = 0.62, sides = 5) {
      const side = v3().crossVectors(way, soft).normalize(), up = v3().crossVectors(side, way).normalize(), first = this.at.length / 3, p = v3(), n = v3(), rings = [[-0.12, 0.62], [0.28, 1], [0.66, 0.66]];
      const line = (t) => p.copy(from).addScaledVector(way, long * t).addScaledVector(curl, long * t * t * 0.5);
      for (const [t, w] of rings) for (let k = 0; k < sides; k++) {
        const a = (k / sides) * TAU, c = Math.cos(a), s = Math.sin(a); line(t); n.set(0, 0, 0).addScaledVector(side, c).addScaledVector(up, s);
        this.at.push(p.x + (side.x * c + up.x * s * 0.55) * wide * w, p.y + (side.y * c + up.y * s * 0.55) * wide * w, p.z + (side.z * c + up.z * s * 0.55) * wide * w);
        n.multiplyScalar(round).addScaledVector(soft, 0.62).normalize(); this.out.push(n.x, n.y, n.z);
      }
      line(1); this.at.push(p.x, p.y, p.z); n.copy(way).multiplyScalar(round).addScaledVector(soft, 0.6).normalize(); this.out.push(n.x, n.y, n.z);
      for (let r = 0; r < 2; r++) for (let k = 0; k < sides; k++) { const a = first + r * sides + k, b = first + r * sides + ((k + 1) % sides); this.index.push(a, a + sides, b, b, a + sides, b + sides); }
      for (let k = 0; k < sides; k++) this.index.push(first + 2 * sides + k, first + 3 * sides, first + 2 * sides + ((k + 1) % sides));
    }
    geometry() {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.out, 3)); g.setIndex(this.index); return g;
    }
  }

  class Cape {
    constructor(scene, weave) {
      const root = (this.root = new THREE.Group()); root.visible = false; scene.add(root);
      this.scene = scene; this.shape = null; this.last = 0; this.wait = 0; this.known = {}; this.cost = 0;
      this.p = new Float32Array(N * 3); this.q = new Float32Array(N * 3); this.v = new Float32Array(N * 3); this.push = new Float32Array(N * 3); this.n = new Float32Array(N * 3); // place, place before, speed, forces, normal
      this.reach = new Float32Array(N); this.free = new Float32Array(N); for (let i = NX; i < N; i++) this.free[i] = 1; // the first row is sewn on
      this.seam = new Float32Array(NX * 3); this.seamWas = new Float32Array(NX * 3); this.seamNow = new Float32Array(NX * 3);
      this.body = BODY.map(() => ({ was: new Float32Array(6), now: new Float32Array(6), near: new Int16Array(N), count: 0 }));
      this.chest = v3(); this.sum = new Float32Array(3); this.ridge = Float32Array.from({ length: NX }, (_, i) => -Math.cos(fold(i / (NX - 1)))); this.link();
      this.dress(weave); this.border(); this.collar();
    }

    /* ---------------------------------------------------------------- cutting and sewing */

    /** The gathered line on the shoulders, in the frame of the chest. */
    sew({ edge }) {
      const half = SEAM.map((q, k) => v3(q[0], q[1], q[2] + (k ? 0 : edge))), line = new THREE.CatmullRomCurve3([...half.map((q) => v3(-q.x, q.y, q.z)), ...half.slice(0, -1).reverse()], false, 'centripetal'), at = v3(), out = v3();
      for (let i = 0; i < NX; i++) {
        const u = i / (NX - 1); line.getPointAt(u, at); line.getTangentAt(u, out); out.set(out.z, 0, -out.x).normalize(); // away from the neck
        const out1 = 0.5 - 0.5 * Math.cos(fold(u)), deep = 0.044 * smooth(Math.min(u, 1 - u) * 9);
        this.seam.set([at.x + out.x * out1 * deep, at.y - 0.006 * out1, at.z + out.z * out1 * deep], i * 3);
      }
    }
    /** Which particles hold each other, sorted from the shoulders down. */
    link() {
      const a = [], b = [], kind = [];
      const add = (i, j, x, y, k) => { if (x >= 0 && x < NX && y < NY && (j || y)) { a.push(j * NX + i); b.push(y * NX + x); kind.push(k); } };
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { add(i, j, i, j + 1, 0); add(i, j, i + 1, j, 0); add(i, j, i + 1, j + 1, 1); add(i, j, i - 1, j + 1, 1); add(i, j, i + 2, j, 2); add(i, j, i, j + 2, 3); add(i, j, i + 5, j, 4); add(i, j, i + 11, j, 5); }
      this.a = Int16Array.from(a); this.b = Int16Array.from(b); this.kind = Uint8Array.from(kind); this.rest = new Float32Array(a.length); this.soft = new Float32Array(6);
    }
    /** Lengths for a shape, measured on the flat pattern: part of a ring, with rounded corners at the hem. */
    cut({ length, top, hem, pleat, apart }) {
      const turn = (hem - top) / length, inner = top / turn, flat = (i) => { const x = i % NX, y = (i / NX) | 0, u = (x / (NX - 1)) * 2 - 1, r = inner + (y / (NY - 1)) * length * (1 - 0.07 * Math.pow(Math.abs(u), 5)), t = (u * turn) / 2; return [Math.sin(t) * r, Math.cos(t) * r, r - inner]; };
      const P = Array.from({ length: N }, (_, i) => flat(i));
      for (let k = 0; k < this.rest.length; k++) { const s = P[this.a[k]], e = P[this.b[k]]; this.rest[k] = Math.hypot(s[0] - e[0], s[1] - e[1]); }
      // The links across two gaps are shorter where a fold bends, so the folds come back whatever the wind does.
      const bent = (u, d) => Math.sin(fold(u)) * mix(pleat[0], pleat[1], d);
      for (let k = 0; k < this.rest.length; k++) if (this.kind[k] === 2) { const a = this.a[k], j = (a / NX) | 0, u = (a % NX) / (NX - 1), d = j / (NY - 1), one = bent(u + 0.5 / (NX - 1), d) - bent(u + 1.5 / (NX - 1), d); this.rest[k] *= Math.abs(Math.cos(one / 2)); }
      for (let k = 0; k < this.rest.length; k++) { if (this.kind[k] === 4) this.rest[k] *= 0.42; if (this.kind[k] === 5) this.rest[k] *= apart; } // and neighbouring folds keep apart, so that none falls over another
      for (let i = 0; i < N; i++) this.reach[i] = P[i][2] * 1.015;
    }

    /* ---------------------------------------------------------------- how it looks */

    dress(weave) {
      const cloth = Hoops.toon.paint(new THREE.MeshLambertMaterial({ map: weave, side: THREE.DoubleSide }), { rim: 0, deep: 0.5, edge: 0.32 });
      const before = cloth.onBeforeCompile, key = cloth.customProgramCacheKey(); const red = new THREE.Color(); this.lining = { get value() { return red.set(Hoops.TEAMS[0].shirt).multiplyScalar(0.8); } }; // follows the colour scheme
      cloth.onBeforeCompile = (shader, r) => { before.call(cloth, shader, r); shader.uniforms.lining = this.lining; shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 lining;\nvoid main() {').replace('#include <map_fragment>', '#include <map_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = lining;')
        .replace('mix(mix(dark, base, lit)', 'mix(mix(gl_FrontFacing ? dark * tone : mix(dark, base, .60) * (tone * .95 - .12), base, lit)').replace('vec3 outgoingLight', 'float side = dot(n, vec3(-.62, .10, .78)), sw = max(fwidth(side), .015), tone = mix(.62, 1.30, smoothstep(.60 - sw, .60 + sw, side));\nvec3 outgoingLight'); }; // folds are drawn in the shade as well
      cloth.customProgramCacheKey = () => `lined${key}`;
      const g = (this.sheet = new THREE.BufferGeometry()), uv = new Float32Array(F * 2), index = [];
      for (let j = 0; j < FY; j++) for (let i = 0; i < FX; i++) {
        const q = j * FX + i, r = q + FX; uv[q * 2] = 1 - i / (FX - 1); uv[q * 2 + 1] = 1 - j / (FY - 1);
        if (i < FX - 1 && j < FY - 1) index.push(q, q + 1, r, q + 1, r + 1, r);
      }
      this.fine = new Float32Array(F * 3); this.fineN = new Float32Array(F * 3);
      g.setAttribute('position', new THREE.BufferAttribute(this.fine, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.fineN, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(index);
      this.show3d(g, cloth);
      const outside = Hoops.toon.ink(0.9), inside = Hoops.toon.ink(-0.9); inside.side = THREE.FrontSide; // a sheet has two outlines, one for each face
      for (const m of [outside, inside]) { const o = new THREE.Mesh(g, m); o.frustumCulled = false; this.root.add(o); }
      this.fur = Hoops.toon.paint(new THREE.MeshLambertMaterial({ color: FUR }), { rim: 0, deep: 0.42, edge: 0.34 }); this.line = Hoops.toon.ink(0.8); this.line.polygonOffsetUnits = 2600; // only the outer shape of the fur is outlined, not every lock
    }
    show3d(g, m, parent = this.root) { const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; parent.add(mesh); return mesh; }

    /** Fur down both sides and along the hem. It is made once, in pieces that each belong to one place on the edge. */
    border() {
      const path = []; for (let j = 1; j < FY; j++) path.push([0, j]); for (let i = 1; i < FX; i++) path.push([i, FY - 1]); for (let j = FY - 2; j > 0; j--) path.push([FX - 1, j]);
      const roll = dice(77), fur = new Fur(), start = [0], S = path.length, RING = 8; // local axes: x along the edge, y outwards, z away from the face
      const way = v3(), curl = v3(), soft = v3(), from = v3();
      this.edge = new Int32Array(S); this.inner = new Int32Array(S);
      path.forEach(([i, j], k) => {
        this.edge[k] = j * FX + i; this.inner[k] = Math.max(0, j === FY - 1 ? j - 3 : j) * FX + clamp(i, 3, FX - 4);
        const tuft = 0.5 + 0.5 * Math.sin(k * 0.55 + 2 * Math.sin(k * 0.21)), down = i === 0 ? 1 : i === FX - 1 ? -1 : roll() < 0.5 ? 0.5 : -0.5, wide = 0.9 + 0.22 * Math.sin(k * 0.9) * Math.sin(k * 0.37 + 1), cap = Math.min(1, 0.35 + Math.min(k, S - 1 - k) * 0.2);
        for (let q = 0; q < RING; q++) { const a = (q / RING) * TAU, c = Math.cos(a), s = Math.sin(a); fur.at.push(0, 0.012 + c * 0.043 * wide * cap, s * 0.032 * wide * cap); soft.set(0, c, s * 1.2).normalize(); fur.out.push(soft.x, soft.y, soft.z); }
        for (const turn of k % 2 ? [-0.95, 0.15] : [-0.15, 0.95]) {
          const a = turn + (roll() - 0.5) * 0.5; soft.set(0, Math.cos(a) * 0.6, Math.sin(a) + (turn > 0 ? 0.35 : -0.35)).normalize(); from.set((roll() - 0.5) * 0.02, 0.012 + Math.cos(a) * 0.016, Math.sin(a) * 0.016);
          way.set(down * (roll() * 0.9 - 0.15), Math.cos(a), Math.sin(a) * 0.8).normalize(); curl.set(down * 0.5, 0, -Math.sin(a) * 0.5); fur.lock(from, way, curl, soft, (0.040 + 0.022 * tuft + 0.018 * roll()) * cap, (0.020 + 0.010 * roll()) * cap, 0.25);
        }
        start.push(fur.at.length / 3);
      });
      for (let k = 0; k < S - 1; k++) for (let q = 0; q < RING; q++) { const a = start[k] + q, b = start[k] + ((q + 1) % RING), c = start[k + 1] + q, d = start[k + 1] + ((q + 1) % RING); fur.index.push(a, b, c, b, d, c); }
      this.start = Int32Array.from(start); this.furAt = Float32Array.from(fur.at); this.furOut = Float32Array.from(fur.out);
      const g = (this.hem = fur.geometry()); g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
      const mesh = this.show3d(g, this.fur), o = new THREE.Mesh(g, this.line); mesh.castShadow = false; o.frustumCulled = false; mesh.add(o); // the cloth casts the shadow; locks that shade each other look dirty
    }

    /** A broad fur collar that lies on the shoulders and closes on the chest with a gold chain. It moves with the chest. */
    collar() {
      const worn = (this.worn = new THREE.Group()), fur = new Fur(), roll = dice(5), S = 72;
      // Middle of the band, how wide it is to each side, and which way is up from the body
      const half = [[[0.082, 0.372, 0.176], 0.030], [[0.112, 0.430, 0.146], 0.046], [[0.158, 0.496, 0.088], 0.066], [[0.186, 0.540, 0.010], 0.078], [[0.160, 0.550, -0.070], 0.078], [[0.088, 0.545, -0.128], 0.072], [[0, 0.542, -0.150], 0.070]];
      const list = [...half.map(([[x, y, z], w]) => [[-x, y, z], w]), ...half.slice(0, -1).reverse()], curve = new THREE.CatmullRomCurve3(list.map(([q]) => v3(...q)), false, 'centripetal');
      const T = v3(), O = v3(), U = v3(), P = v3(), soft = v3(), way = v3(), curl = v3(), from = v3(), RING = 12, first = [];
      for (let k = 0; k <= S; k++) {
        const u = k / S; curve.getPointAt(u, P); curve.getTangentAt(u, T);
        const t = curve.getUtoTmapping(u) * (list.length - 1), i = Math.min(list.length - 2, t | 0), end = Math.min(1, Math.sqrt(Math.min(k, S - k) / 4 + 0.02)), wide = mix(list[i][1], list[i + 1][1], smooth(t - i)) * end, thick = 0.030 * end + wide * 0.12;
        O.set(P.x, 0, P.z + 0.02).normalize(); O.y = -0.42 - 0.5 * smooth((P.z - 0.05) / 0.1); O.addScaledVector(T, -O.dot(T)).normalize(); U.crossVectors(T, O); if (U.y < 0 && P.z < 0.1 || U.z < 0 && P.z >= 0.1) U.negate(); // outwards, and up from the body
        first.push(fur.at.length / 3);
        for (let q = 0; q < RING; q++) { const a = (q / RING) * TAU, c = Math.cos(a), s = Math.sin(a); fur.at.push(P.x + O.x * c * wide + U.x * s * thick, P.y + O.y * c * wide + U.y * s * thick, P.z + O.z * c * wide + U.z * s * thick); soft.copy(O).multiplyScalar(c * 0.8).addScaledVector(U, s).normalize(); fur.out.push(soft.x, soft.y, soft.z); }
        const along = Math.min(1, Math.abs(u - 0.5) * 5) * (u < 0.5 ? -1 : 1); // the fur is combed outwards and forwards
        for (const [row, size] of [[-0.75, 0.75], [-0.2, 0.95], [0.35, 1.05], [0.85, 1.15]]) {
          if ((k + (row > 0 ? 1 : 0)) % 2) continue; const c = row + (roll() - 0.5) * 0.25, s = Math.sqrt(Math.max(0.05, 1 - Math.min(1, c * c))) * 0.86;
          from.copy(P).addScaledVector(O, c * wide * 0.92).addScaledVector(U, s * thick).addScaledVector(T, (roll() - 0.5) * 0.02); soft.copy(U).multiplyScalar(s + 0.25).addScaledVector(O, c * 0.7).normalize();
          way.copy(O).multiplyScalar(0.9).addScaledVector(U, 0.30 * s - 0.10).addScaledVector(T, along * (0.35 + 0.35 * roll())).normalize(); curl.set(0, -0.45, 0).addScaledVector(U, -0.15);
          fur.lock(from, way, curl, soft, (0.055 + 0.030 * roll()) * size * (0.45 + 0.55 * end), (0.025 + 0.009 * roll()) * size * (0.5 + 0.5 * end));
        }
      }
      for (let k = 0; k < S; k++) for (let q = 0; q < RING; q++) { const a = first[k] + q, b = first[k] + ((q + 1) % RING), c = first[k + 1] + q, d = first[k + 1] + ((q + 1) % RING); fur.index.push(a, c, b, b, c, d); }
      const g = fur.geometry(); this.faceOut(g); this.show3d(g, this.fur, worn).add(new THREE.Mesh(g, this.line));
      // Chain with a medal, as on the throne
      const gold = Hoops.toon.paint(new THREE.MeshLambertMaterial({ color: GOLD }), { rim: 0, deep: 0.45, edge: 0.3 }), thin = Hoops.toon.ink(0.4), chain = new THREE.CatmullRomCurve3([[-0.078, 0.372, 0.192], [-0.045, 0.325, 0.198], [0, 0.304, 0.200], [0.045, 0.325, 0.198], [0.078, 0.372, 0.192]].map((q) => v3(...q)));
      const ring = new THREE.TorusGeometry(0.0125, 0.005, 6, 12), put = (geometry, at) => { const m = this.show3d(geometry, gold, worn); m.position.copy(at); m.add(new THREE.Mesh(geometry, thin)); return m; };
      for (let k = 0; k <= 14; k++) { const u = k / 14; if (k !== 7) put(ring, chain.getPointAt(u)).rotation.set(0, k % 2 ? 1.1 : 0, Math.atan2(chain.getTangentAt(u).y, chain.getTangentAt(u).x)); }
      put(new THREE.CylinderGeometry(0.034, 0.034, 0.013, 24), v3(0, 0.285, 0.203)).rotation.x = Math.PI / 2 - 0.08;
      for (const s of [-1, 1]) put(new THREE.CylinderGeometry(0.021, 0.021, 0.014, 18), v3(s * 0.080, 0.378, 0.198)).rotation.x = Math.PI / 2 - 0.3;
      worn.visible = false;
    }
    /** Turn triangles round whose front does not agree with the given normals. */
    faceOut(g) {
      const p = g.attributes.position, n = g.attributes.normal, x = g.index.array, a = v3(), b = v3(), c = v3(), m = v3();
      for (let i = 0; i < x.length; i += 3) { a.fromBufferAttribute(p, x[i]); b.fromBufferAttribute(p, x[i + 1]).sub(a); c.fromBufferAttribute(p, x[i + 2]).sub(a); m.set(0, 0, 0); for (let k = 0; k < 3; k++) m.add(a.fromBufferAttribute(n, x[i + k])); if (b.cross(c).dot(m) < 0) { const t = x[i]; x[i] = x[i + 1]; x[i + 1] = t; } }
    }

    /* ---------------------------------------------------------------- use */

    /** name: 'hang', 'fly' or null for none. */
    show(name) {
      this.gale = 1; // strength of the wind while he flies
      const shape = SHAPES[name] || null; this.root.visible = this.worn.visible = !!shape; this.name = name;
      if (!shape) { this.shape = null; return; }
      if (shape !== this.shape) { this.sew(shape); this.cut(shape); }
      this.shape = shape; this.wait = 1; // he takes his new place in the next frame
    }
    /** Call every frame with a clock in seconds. `still`: a finished picture is being made; the wind stands still and the cloth comes to rest. */
    follow(figure, time, still = false) {
      if (!this.shape) return;
      const chest = figure.bone.torso; if (this.worn.parent !== chest) chest.add(this.worn);
      let dt = clamp(time - this.last, 0, 0.05); this.last = time;
      if (this.wait > 0) { this.wait--; this.fresh = true; return; }
      const began = performance.now(); this.time = still ? CALM : time;
      chest.updateWorldMatrix(true, true); figure.bone.hips.updateWorldMatrix(false, true);
      const e = chest.matrixWorld.elements, jumped = Math.hypot(e[12] - this.chest.x, e[13] - this.chest.y, e[14] - this.chest.z) > 0.35; this.chest.set(e[12], e[13], e[14]);
      this.measure(figure);
      if (this.fresh || jumped || !this.sound()) { this.fresh = false; this.lay(chest); this.settle(); } else { if (still) dt = 1 / 60; if (dt > 0) this.run(dt); }
      this.draw(); this.cost = performance.now() - began;
    }
    sound() { let sum = 0; for (let i = 0; i < N * 3; i += 7) sum += this.p[i]; return Number.isFinite(sum); }

    /** Where the seam and the body are now. */
    measure(figure) {
      const m = figure.bone.torso.matrixWorld.elements, s = this.seam, now = this.seamNow, was = this.seamWas; was.set(now);
      for (let i = 0; i < NX * 3; i += 3) { const x = s[i], y = s[i + 1], z = s[i + 2]; now[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; now[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; now[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]; }
      for (let k = 0; k < BODY.length; k++) {
        const c = BODY[k], t = this.body[k]; t.was.set(t.now);
        aim.copy(c.from).applyMatrix4(figure.bone[c.a].matrixWorld); t.now[0] = aim.x; t.now[1] = aim.y; t.now[2] = aim.z; aim.copy(c.to).applyMatrix4(figure.bone[c.b].matrixWorld); t.now[3] = aim.x; t.now[4] = aim.y; t.now[5] = aim.z;
      }
    }
    /** Lay the cloth out roughly where it is going to be. */
    lay(chest) {
      const m = chest.matrixWorld.elements, fly = this.name === 'fly', { p, q, v, seamNow: s, reach } = this; this.seamWas.set(s); for (const t of this.body) t.was.set(t.now);
      this.turnX = m[8]; this.turnZ = m[10]; const l = Math.hypot(m[8], m[10]) || 1; this.turnX /= l; this.turnZ /= l; // where his chest faces
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const k = (j * NX + i) * 3, u = i / (NX - 1), a = i * 3, d = reach[j * NX + i] * 0.96, turn = 1.45 * u - 0.15, b = smooth(j / 6);
        const across = fly ? -Math.cos(turn) * 0.92 : (u * 2 - 1) * 0.24, down = fly ? -Math.sin(turn) * 0.92 : -0.95, back = fly ? 0.38 : 0.16;
        const x = across * d, z = -(back * d + 0.10 * b); p[k] = s[a] + x * this.turnZ + z * this.turnX; p[k + 1] = s[a + 1] + down * d; p[k + 2] = s[a + 2] + z * this.turnZ - x * this.turnX;
      }
      q.set(p); v.fill(0);
    }
    /** Let it find its shape before anybody sees it. */
    settle() {
      const { p, v, q, seamNow: s, turnX: x, turnZ: z } = this, t = this.time, known = this.known[this.name], steps = known ? 12 : 70;
      if (known) for (let i = 0; i < N * 3; i += 3) { p[i] = this.chest.x + known[i] * z + known[i + 2] * x; p[i + 1] = this.chest.y + known[i + 1]; p[i + 2] = this.chest.z + known[i + 2] * z - known[i] * x; } // as it lay the last time
      for (let i = 0; i < NX * 3; i++) p[i] = s[i]; q.set(p); v.fill(0);
      for (let k = steps; k > 0; k--) { this.time = t - k / 60; this.run(1 / 60, 2); } this.time = t;
      const keep = known || (this.known[this.name] = new Float32Array(N * 3));
      for (let i = 0; i < N * 3; i += 3) { const a = p[i] - this.chest.x, b = p[i + 2] - this.chest.z; keep[i] = a * z - b * x; keep[i + 1] = p[i + 1] - this.chest.y; keep[i + 2] = a * x + b * z; }
      if (!this.sound()) this.known[this.name] = null;
    }

    /* ---------------------------------------------------------------- one frame of cloth */

    run(dt, parts = clamp(Math.ceil(dt / STEP - 0.01), 1, MOST)) {
      const { p, q, v, push, seamNow: now, seamWas: was, shape } = this, h = dt / parts, ih = 1 / h, keep = Math.exp(-shape.calm * h), n3 = N * 3;
      this.normals(); this.wind(); this.press(); this.touch(); const soft = this.soft; soft[0] = 0; soft[1] = 4e-6 * ih * ih; soft[2] = shape.bend[0] * ih * ih; soft[3] = shape.bend[1] * ih * ih;
      for (let part = 1; part <= parts; part++) {
        const f = part / parts; q.set(p);
        for (let i = 0; i < NX * 3; i++) p[i] = was[i] + (now[i] - was[i]) * f;
        for (let i = NX * 3; i < n3; i++) p[i] += (v[i] += push[i] * h) * h;
        this.hold(); this.tether(); this.avoid(f);
        for (let i = 0; i < n3; i++) { const s = (p[i] - q[i]) * ih * keep; v[i] = s > 14 ? 14 : s < -14 ? -14 : s; }
      }
    }
    /** Every link keeps its length, some more firmly than others. */
    hold() {
      const { p, a, b, kind, rest, free, soft } = this;
      for (let k = 0, end = a.length; k < end; k++) {
        const ka = a[k], kb = b[k], wa = free[ka], wb = free[kb], i = ka * 3, j = kb * 3, x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], l = Math.sqrt(x * x + y * y + z * z) + 1e-9, s = (l - rest[k]) / (l * (wa + wb + soft[kind[k]]));
        if (kind[k] > 2 && s > 0) continue; // downwards, and between folds, it resists only being pressed together
        const m = s * wa, n = s * wb; p[i] += x * m; p[i + 1] += y * m; p[i + 2] += z * m; p[j] -= x * n; p[j + 1] -= y * n; p[j + 2] -= z * n;
      }
    }
    /** Nothing gets further from its place on the shoulders than the cloth is long. */
    tether() {
      const { p, reach } = this;
      for (let k = NX; k < N; k++) { const a = (k % NX) * 3, i = k * 3, x = p[i] - p[a], y = p[i + 1] - p[a + 1], z = p[i + 2] - p[a + 2], d = x * x + y * y + z * z, r = reach[k]; if (d > r * r) { const s = r / Math.sqrt(d); p[i] = p[a] + x * s; p[i + 1] = p[a + 1] + y * s; p[i + 2] = p[a + 2] + z * s; } }
    }
    /** Once per frame: which particles are close enough to each part of the body to matter. */
    touch() {
      const { p, body } = this;
      for (let c = 0; c < BODY.length; c++) {
        const { now, near } = body[c], r = Math.max(BODY[c].r0, BODY[c].r1) + 0.10, x0 = Math.min(now[0], now[3]) - r, x1 = Math.max(now[0], now[3]) + r, y0 = Math.min(now[1], now[4]) - r, y1 = Math.max(now[1], now[4]) + r, z0 = Math.min(now[2], now[5]) - r, z1 = Math.max(now[2], now[5]) + r; let n = 0;
        for (let k = NX, i = NX * 3; k < N; k++, i += 3) if (p[i] > x0 && p[i] < x1 && p[i + 1] > y0 && p[i + 1] < y1 && p[i + 2] > z0 && p[i + 2] < z1) near[n++] = k;
        body[c].count = n;
      }
    }
    /** Push the cloth out of the body, and hold it back a little where it rubs. f: how far through the frame. */
    avoid(f) {
      const { p, q, body } = this;
      for (let c = 0; c < BODY.length; c++) {
        const { was, now, near, count } = body[c], { r0, r1 } = BODY[c], ax = was[0] + (now[0] - was[0]) * f, ay = was[1] + (now[1] - was[1]) * f, az = was[2] + (now[2] - was[2]) * f, bx = was[3] + (now[3] - was[3]) * f - ax, by = was[4] + (now[4] - was[4]) * f - ay, bz = was[5] + (now[5] - was[5]) * f - az, il = 1 / (bx * bx + by * by + bz * bz + 1e-9);
        for (let n = 0; n < count; n++) {
          const i = near[n] * 3, x = p[i] - ax, y = p[i + 1] - ay, z = p[i + 2] - az; let t = (x * bx + y * by + z * bz) * il; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = x - bx * t, dy = y - by * t, dz = z - bz * t, r = r0 + (r1 - r0) * t + SKIN, d = dx * dx + dy * dy + dz * dz; if (d >= r * r) continue;
          const l = Math.sqrt(d) + 1e-9, s = (r - l) / l; p[i] += dx * s; p[i + 1] += dy * s; p[i + 2] += dz * s;
          p[i] += (q[i] - p[i]) * 0.12; p[i + 1] += (q[i + 1] - p[i + 1]) * 0.12; p[i + 2] += (q[i + 2] - p[i + 2]) * 0.12;
        }
      }
      for (let i = NX * 3 + 1; i < N * 3; i += 3) if (p[i] < 0.03) { p[i] = 0.03; p[i - 1] += (q[i - 1] - p[i - 1]) * 0.5; p[i + 1] += (q[i + 1] - p[i + 1]) * 0.5; }
    }
    normals() {
      const { p, n } = this;
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const k = (j * NX + i) * 3, l = i ? k - 3 : k, r = i < NX - 1 ? k + 3 : k, u = j ? k - NX * 3 : k, d = j < NY - 1 ? k + NX * 3 : k;
        const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, s = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-9);
        n[k] = x * s; n[k + 1] = y * s; n[k + 2] = z * s;
      }
    }
    /** Gravity and air. The wind is a steady stream with slow gusts and waves that travel down the cloth. */
    wind() {
      const { v, n, push, shape, time: t, turnX: fx, turnZ: fz } = this, [face, drag] = shape.air, fly = this.name === 'fly', gale = this.gale;
      const gust = 0.6 * Math.sin(t * 0.83) + 0.4 * Math.sin(t * 1.47 + 2.1);
      for (let j = 1; j < NY; j++) {
        const d = j / (NY - 1);
        for (let i = 0; i < NX; i++) {
          const k = (j * NX + i) * 3, u = i / (NX - 1), e = u * 2 - 1, e5 = e * e * e * e * e; let x, y, z; // to his left, up, forward
          if (fly) {
            const wave = Math.sin(d * 5.2 - t * 3.3 + u * 1.5), small = Math.sin(d * 9.0 - t * 5.6 + u * 4.2 + 1);
            x = -(5.9 - 2.4 * u) * (1 + 0.12 * gust); y = 3.0 - 4.8 * u + 0.8 * wave; z = -1.2 - 2.4 * u * u + 2.2 * wave * (0.35 + 0.65 * d) + 0.8 * small * d; // the far edge is led down and behind him, so that the cape opens like a fan
          } else {
            const wave = Math.sin(t * 1.15 - d * 2.6 + u * 3.0), small = Math.sin(t * 1.9 - d * 4 + u * 8);
            x = (0.6 * gust + 0.55 * small + 1.0 * e + 1.0 * e5) * d; y = 0; z = -(0.7 + 0.6 * gust - 0.7 * e5 * e) * d + 1.2 * wave * d; // both edges are led outwards, so that he stands in an open cape
          }
          if (fly) { x *= gale; y *= gale; z *= gale; }
          const wx = x * fz + z * fx - v[k], wy = y - v[k + 1], wz = z * fz - x * fx - v[k + 2], c = face * (wx * n[k] + wy * n[k + 1] + wz * n[k + 2]);
          push[k] = c * n[k] + drag * wx; push[k + 1] = c * n[k + 1] + drag * wy - 9.8; push[k + 2] = c * n[k + 2] + drag * wz;
        }
      }
    }

    /** A light push that keeps every fold on its own side, outwards or inwards. */
    press() {
      const { n, p, push, ridge } = this, wide = 3, sum = this.sum, x = this.chest.x + this.turnX * 0.05, z = this.chest.z + this.turnZ * 0.05;
      if (this.name === 'hang') { // away from him, or towards him
        for (let k = NX; k < N; k++) { const i = k * 3, ox = p[i] - x, oz = p[i + 2] - z, s = (ridge[k % NX] * this.shape.press) / (Math.sqrt(ox * ox + oz * oz) + 1e-6); push[i] += ox * s; push[i + 2] += oz * s; }
        return;
      }
      for (let j = 1; j < NY; j++) {
        const row = j * NX; sum[0] = sum[1] = sum[2] = 0; for (let i = 0; i < wide; i++) for (let c = 0; c < 3; c++) sum[c] += n[(row + i) * 3 + c];
        for (let i = 0; i < NX; i++) {
          if (i + wide < NX) for (let c = 0; c < 3; c++) sum[c] += n[(row + i + wide) * 3 + c]; if (i > wide) for (let c = 0; c < 3; c++) sum[c] -= n[(row + i - wide - 1) * 3 + c];
          const s = ridge[i] * this.shape.press / (Math.sqrt(sum[0] * sum[0] + sum[1] * sum[1] + sum[2] * sum[2]) + 1e-6), k = (row + i) * 3; push[k] += sum[0] * s; push[k + 1] += sum[1] * s; push[k + 2] += sum[2] * s;
        }
      }
    }

    /* ---------------------------------------------------------------- drawing */

    draw() {
      const { p, fine: f, fineN: m } = this, row = FX * 3;
      // A point between every two, on a smooth curve through four
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) for (let c = 0; c < 3; c++) {
        const s = (j * NX + i) * 3 + c, o = (j * 2 * FX + i * 2) * 3 + c; f[o] = p[s];
        if (i < NX - 1) { const a = i ? p[s - 3] : 2 * p[s] - p[s + 3], d = i < NX - 2 ? p[s + 6] : 2 * p[s + 3] - p[s]; f[o + 3] = (9 * (p[s] + p[s + 3]) - a - d) * 0.0625; }
      }
      for (let j = 0; j < NY - 1; j++) { const o = j * 2 * row; for (let i = 0; i < row; i++) { const b = f[o + i], c = f[o + 2 * row + i], a = j ? f[o - 2 * row + i] : 2 * b - c, d = j < NY - 2 ? f[o + 4 * row + i] : 2 * c - b; f[o + row + i] = (9 * (b + c) - a - d) * 0.0625; } }
      for (let j = 0; j < FY; j++) for (let i = 0; i < FX; i++) {
        const k = (j * FX + i) * 3, l = i > 1 ? k - 6 : i ? k - 3 : k, r = i < FX - 2 ? k + 6 : i < FX - 1 ? k + 3 : k, u = j > 1 ? k - 2 * row : j ? k - row : k, d = j < FY - 2 ? k + 2 * row : j < FY - 1 ? k + row : k;
        const ax = f[r] - f[l], ay = f[r + 1] - f[l + 1], az = f[r + 2] - f[l + 2], bx = f[d] - f[u], by = f[d + 1] - f[u + 1], bz = f[d + 2] - f[u + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, s = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-9);
        m[k] = x * s; m[k + 1] = y * s; m[k + 2] = z * s;
      }
      this.sheet.attributes.position.needsUpdate = this.sheet.attributes.normal.needsUpdate = true;
      this.trim();
    }
    /** Carry every piece of fur to its place on the edge. */
    trim() {
      const { fine: f, edge, inner, start, furAt: a, furOut: b } = this, S = edge.length, at = this.hem.attributes.position.array, out = this.hem.attributes.normal.array;
      for (let k = 0; k < S; k++) {
        const c = edge[k] * 3, l = edge[k > 1 ? k - 2 : 0] * 3, r = edge[k < S - 2 ? k + 2 : S - 1] * 3, w = inner[k] * 3;
        let tx = f[r] - f[l], ty = f[r + 1] - f[l + 1], tz = f[r + 2] - f[l + 2], s = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) + 1e-9); tx *= s; ty *= s; tz *= s;
        let ox = f[c] - f[w], oy = f[c + 1] - f[w + 1], oz = f[c + 2] - f[w + 2]; const d = ox * tx + oy * ty + oz * tz; ox -= d * tx; oy -= d * ty; oz -= d * tz; s = 1 / (Math.sqrt(ox * ox + oy * oy + oz * oz) + 1e-9); ox *= s; oy *= s; oz *= s;
        const nx = ty * oz - tz * oy, ny = tz * ox - tx * oz, nz = tx * oy - ty * ox, px = f[c], py = f[c + 1], pz = f[c + 2];
        for (let i = start[k] * 3, end = start[k + 1] * 3; i < end; i += 3) {
          const x = a[i], y = a[i + 1], z = a[i + 2], u = b[i], v = b[i + 1], q = b[i + 2];
          at[i] = px + x * tx + y * ox + z * nx; at[i + 1] = py + x * ty + y * oy + z * ny; at[i + 2] = pz + x * tz + y * oz + z * nz;
          out[i] = u * tx + v * ox + q * nx; out[i + 1] = u * ty + v * oy + q * ny; out[i + 2] = u * tz + v * oz + q * nz;
        }
      }
      this.hem.attributes.position.needsUpdate = this.hem.attributes.normal.needsUpdate = true;
    }

    /** For tests: the deepest point of the cloth inside the body, in metres (0 or less: none). */
    depth() {
      let most = -1; const f = this.fine;
      for (let c = 0; c < BODY.length; c++) { const t = this.body[c].now, bx = t[3] - t[0], by = t[4] - t[1], bz = t[5] - t[2], il = 1 / (bx * bx + by * by + bz * bz + 1e-9); for (let i = FX * 4 * 3; i < F * 3; i += 3) { const x = f[i] - t[0], y = f[i + 1] - t[1], z = f[i + 2] - t[2], k = clamp((x * bx + y * by + z * bz) * il, 0, 1), d = mix(BODY[c].r0, BODY[c].r1, k) - Math.hypot(x - bx * k, y - by * k, z - bz * k); if (d > most) most = d; } }
      return most;
    }
  }
  const aim = v3();
  Hoops.Cape = Cape;
})(window.Hoops);
