/**
 * You: the first home player (window.HERO in assets/hero.js). Moves with the same stances, gestures and moves as
 * everybody else. New here: fingers, wrists that turn with the forearm, soft shoulders, elbows and knees, hair in
 * locks, and three drawn faces: calm, stern (on the throne of the title screen and after a loss) and smiling (after a win).
 */
(function (Hoops) {
  'use strict';
  const { Figure } = Hoops, { STANCES, GESTURES, decode, getShared, tailor, toLinear } = Figure, { clamp } = Hoops.util, { MOVES } = Hoops.moves;
  const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), quat = () => new THREE.Quaternion(), RAD = Math.PI / 180;
  const ease = (dt, rate) => 1 - Math.exp(-dt * rate), UP = v3(0, 1, 0), AXIS_X = v3(1, 0, 0);
  const t1 = v3(), t2 = v3(), t3 = v3(), q1 = quat(), q2 = quat(), q3 = quat(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), e1 = new THREE.Euler();

  /**
   * Bend of every finger joint in degrees, from the knuckle to the tip: thumb, index, middle, ring, little finger.
   * spread fans the fingers out; across brings the thumb over the palm.
   */
  const HANDS = {
    relaxed: { bend: [[8, 12, 14], [16, 24, 14], [22, 30, 16], [27, 34, 18], [31, 36, 18]], spread: 0, across: 8 },
    loose: { bend: [[14, 18, 22], [34, 52, 26], [42, 58, 30], [47, 60, 32], [50, 60, 32]], spread: -2, across: 16 },
    fist: { bend: [[22, 38, 48], [80, 98, 56], [84, 100, 58], [86, 100, 58], [86, 98, 56]], spread: -5, across: 40 },
    open: { bend: [[-14, -4, 0], [-4, 3, 2], [-5, 2, 2], [-4, 3, 2], [-6, 4, 2]], spread: 9, across: -12 },
    ball: { bend: [[0, 10, 8], [12, 18, 12], [13, 20, 13], [14, 21, 13], [16, 20, 12]], spread: 9, across: -4 },
    dribble: { bend: [[-4, 6, 6], [4, 14, 10], [5, 16, 10], [6, 17, 10], [6, 18, 10]], spread: 11, across: -8 },
    finger: { bend: [[16, 34, 34], [-6, 2, 2], [72, 88, 48], [80, 94, 52], [82, 92, 50]], spread: 0, across: 34 },
    waist: { bend: [[-18, -4, 0], [10, 14, 8], [12, 17, 9], [15, 19, 10], [18, 20, 10]], spread: 8, across: -20 },
    follow: { bend: [[2, 8, 6], [16, 12, 8], [18, 14, 8], [20, 16, 10], [22, 16, 10]], spread: 7, across: 0 },
    rim: { bend: [[10, 18, 16], [62, 74, 34], [64, 76, 36], [64, 76, 36], [62, 74, 34]], spread: 3, across: 6 },
    catch: { bend: [[-6, 6, 6], [8, 14, 10], [9, 15, 10], [10, 16, 10], [12, 16, 10]], spread: 12, across: -10 },
  };
  const FINGERS = [1, 2, 3, 4, 5], FAN = [0, 1, 0.15, -0.75, -1.6];

  /** The shared comic shading, with the edge light and cast shadows kept off the drawn face. */
  function paint(material, options) {
    Hoops.toon.paint(material, options);
    const before = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, r) => {
      before.call(material, shader, r);
      if (options.sit) { shader.uniforms.sit = options.sit; shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float sit;\nvoid main() {').replace('float w = max(fwidth(got), .012)', 'if (vRest.z < -.42) got *= 1. - sit * smoothstep(.03, .10, vRest.x); float w = max(fwidth(got), .012)'); } // the cloth between the legs lies in shade when he sits
      if (!options.mask) return;
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute vec3 mask; varying vec3 vMask;\nvoid main() {\nvMask = mask;');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vMask;\nvoid main() {')
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/receiveShadow/g, '(receiveShadow && vMask.y > .5)'))
        .replace('* back *', '* back * smoothstep(.4, .6, vMask.x) *').replace('float w = max(fwidth(got), .012)', 'got *= 1. - vMask.z; float w = max(fwidth(got), .012)')
        .replace(/vec3 dark = mix\(base \* \.34, tShade \* \(\.55 \+ \.5 \* top\), ([\d.]+)\);/, options.shine // drawn lines and hair stay dark in the shade, and locks keep a faint light there
          ? 'vec3 dark = mix(base * .34, tShade * (.55 + .5 * top), $1) + tShade * .30 * smoothstep(.36, .44, vMuscle);' : 'vec3 dark = mix(base * .34, tShade * (.55 + .5 * top), $1 * (.25 + .75 * smoothstep(.02, .20, top)));');
    };
    material.customProgramCacheKey = () => `hero${options.mask ? 1 : 0}${options.sit ? 's' : ''}${key}`;
    return material;
  }

  /** Follows x up to 60 % of the limit, then ever more slowly. */
  const give = (x, most) => { const a = Math.abs(x), free = most * 0.6; return a < free ? x : Math.sign(x) * (free + (most - free) * (1 - Math.exp(-(a - free) / (most - free)))); };

  class Hero extends Figure {
    build(scene, onLoad) {
      const S = getShared(), H = window.HERO, J = {}, team = this.athlete.team, count = H.n;
      this.look = H;
      for (const k in H.j) J[k] = v3(...H.j[k]);
      const packed = decode(H.pos, Uint16Array), position = new Float32Array(count * 3);
      for (let i = 0; i < count * 3; i++) position[i] = H.lo[i % 3] + (packed[i] / 65535) * (H.hi[i % 3] - H.lo[i % 3]);
      const g = new THREE.BufferGeometry(), put = (name, array, size, scaled = false) => g.setAttribute(name, new THREE.BufferAttribute(array, size, scaled));
      const rough = decode(H.nrm, Int8Array), fine = decode(H.fine, Int16Array), normal = new Int16Array(count * 3), index = decode(H.idx, Uint16Array), kind = decode(H.cls, Uint8Array), flat = decode(H.uv, Uint16Array), weight = decode(H.sw, Uint8Array);
      normal.set(fine); rough.forEach((v, i) => { normal[fine.length + i] = v * 258; }); // the face needs exact normals, or the edge of its shadow is ragged
      const uv = Float32Array.from(flat, (v) => v / 32767), skinWeight = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) { const sum = weight[i * 4] + weight[i * 4 + 1] + weight[i * 4 + 2] + weight[i * 4 + 3]; for (let k = 0; k < 4; k++) skinWeight[i * 4 + k] = weight[i * 4 + k] / sum; }
      const group = new Uint8Array(count); H.groups.forEach(([, start, length], k) => { g.addGroup(start, length, k); for (let i = start; i < start + length; i++) group[index[i]] = k; });
      const skin = toLinear(H.tone), pale = [0.86, 0.88, 0.9], palm = [skin.r * 0.72 + 0.2, skin.g * 0.72 + 0.115, skin.b * 0.72 + 0.075], plain = skin.toArray(), white = [1, 1, 1], colour = new Float32Array(count * 3), line = new Float32Array(count);
      for (let i = 0; i < count; i++) { (group[i] === 1 ? (kind[i] === 2 ? pale : kind[i] === 1 ? palm : plain) : white).forEach((v, k) => { colour[i * 3 + k] = v; }); line[i] = group[i] < 2 && kind[i] === 3 ? 0 : 1; }
      const rest = new Float32Array(count * 3), cut = decode(H.rest, Uint16Array);
      for (let i = H.kit[0]; i < H.kit[1]; i++) for (let k = 0; k < 3; k++) rest[i * 3 + k] = (cut[(i - H.kit[0]) * 3 + k] / 65535) * (k === 1 ? 2.1 : 1) - (k === 1 ? 0 : 0.5);
      const mask = new Uint8Array(count * 3); for (let i = 0; i < count; i++) mask[i * 3] = mask[i * 3 + 1] = 255; // edge light, cast shadows, shade that is always there
      mask.set(decode(H.mask, Uint8Array));
      put('position', position, 3); put('normal', normal, 3, true); put('uv', uv, 2); put('color', colour, 3); put('rest', rest, 3); put('line', line, 1); put('muscle', decode(H.mus, Int8Array), 1, true); put('mask', mask, 3, true);
      put('skinIndex', decode(H.si, Uint8Array), 4); put('skinWeight', skinWeight, 4); g.setIndex(new THREE.BufferAttribute(index, 1));

      const skeleton = this.buildSkeleton(J, H.bones), bone = this.bone; this.arms.forEach((arm) => { arm.home = arm.shoulder.position.clone(); });
      this.kit = Hoops.canvasTexture(1024, 1024, (c, w, h) => this.drawKit(c, w, h));
      const face = new THREE.TextureLoader().load('assets/hero.webp', onLoad, undefined, onLoad);
      this.faces = { calm: face };
      for (const mood of ['stern', 'smile']) { const f = (this.faces[mood] = new THREE.TextureLoader().load(`assets/hero-${mood}.webp`, onLoad, undefined, () => { this.faces[mood] = face; })); f.colorSpace = THREE.SRGBColorSpace; f.wrapS = THREE.RepeatWrapping; f.anisotropy = 8; }
      face.colorSpace = THREE.SRGBColorSpace; face.wrapS = THREE.RepeatWrapping; face.anisotropy = 8;
      const lambert = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o }), sew = [(this.trim = new THREE.Color(Hoops.TEAMS[team].trim)), v3(...H.shoulder), H.hem, H.low];
      const materials = [
        paint(lambert({ map: face }), { deep: 0.62, rim: 1, mask: true, edge: 0.3 }), paint(lambert(), { deep: 0.62, rim: 1, muscle: true, mask: true, edge: 0.3 }),
        paint(tailor(lambert({ map: this.kit, side: THREE.DoubleSide }), ...sew), { rim: 1, sit: (this.sit = { value: 0 }) }), paint(lambert({ map: S.shoes[team][0] }), { rim: 1 }), paint(lambert({ vertexColors: false, color: 0x1b1d24 }), { rim: 1 }),
      ];
      this.faceSkin = materials[0];
      this.body = g; const mesh = new THREE.SkinnedMesh(g, materials);
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.root.add(mesh); this.root.updateMatrixWorld(true); mesh.bind(skeleton, new THREE.Matrix4());
      // Outlines follow the true surface; the face is shaded with smoother normals than it has.
      const shape = new THREE.BufferGeometry(); for (const n in g.attributes) shape.setAttribute(n, g.attributes[n]); shape.setIndex(g.index); g.groups.forEach((q) => shape.addGroup(q.start, q.count, q.materialIndex));
      const outside = Int8Array.from(normal, (v) => v / 258); outside.set(decode(H.ink, Int8Array)); shape.setAttribute('normal', new THREE.BufferAttribute(outside, 3, true));
      const seam = tailor({}, ...sew).onBeforeCompile, lines = materials.map((m, k) => (k === 2 ? Hoops.toon.ink(1, (sh) => seam(sh)) : Hoops.toon.ink(k === 0 ? 0.75 : 1)));
      const outline = new THREE.SkinnedMesh(shape, lines); outline.frustumCulled = false; this.root.add(outline); outline.bind(skeleton, new THREE.Matrix4());

      const h = H.hair, at = decode(h.pos, Uint16Array), hair = new THREE.BufferGeometry(), where = new Float32Array(at.length);
      for (let i = 0; i < at.length; i++) where[i] = h.lo[i % 3] + (at[i] / 65535) * (h.hi[i % 3] - h.lo[i % 3]) - J.head.getComponent(i % 3);
      hair.setAttribute('position', new THREE.BufferAttribute(where, 3)); hair.setIndex(new THREE.BufferAttribute(decode(h.idx, Uint16Array), 1)); hair.computeVertexNormals();
      const bodyOfHair = hair.clone(); hair.setAttribute('normal', new THREE.BufferAttribute(decode(h.nrm, Int8Array), 3, true)); const edge = decode(h.rim, Uint8Array), veil = new Uint8Array(edge.length * 3); edge.forEach((v, i) => { veil[i * 3] = v; veil[i * 3 + 1] = 0; }); hair.setAttribute('mask', new THREE.BufferAttribute(veil, 3, true));
      hair.setAttribute('muscle', new THREE.BufferAttribute(decode(h.mus, Int8Array), 1, true));
      const locks = new THREE.Mesh(hair, paint(new THREE.MeshLambertMaterial({ color: 0x251c22 }), { deep: 0.3, edge: 0.36, muscle: true, shine: true, rim: 0.7, mask: true })); 
      // The shadow of the hair is cast by a plain round shape: a hundred tips would leave a ragged edge on the neck.
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })), box = hair.boundingBox || (hair.computeBoundingBox(), hair.boundingBox);
      box.getCenter(cap.position); box.getSize(cap.scale).multiplyScalar(0.45); cap.scale.y *= 0.8; cap.position.y += cap.scale.y * 0.3; cap.castShadow = true; bone.head.add(cap);
      locks.add(new THREE.Mesh(bodyOfHair, Hoops.toon.ink(0.7))); bone.head.add(locks); this.locks = locks;

      const s = H.specs, frame = new THREE.BufferGeometry(); frame.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(s.pos, (v, i) => v - J.head.getComponent(i % 3)), 3)); frame.setIndex(s.idx); frame.computeVertexNormals();
      this.glasses = new THREE.Mesh(frame, paint(new THREE.MeshLambertMaterial({ color: 0xb9c1ca }), { rim: 0, deep: 0.3 })); this.glasses.add(new THREE.Mesh(frame, Hoops.toon.ink(0.35))); bone.head.add(this.glasses);
      this.glasses.visible = new URLSearchParams(location.search).has('glasses');

      const patch = (this.patch = new THREE.Mesh(new THREE.CircleGeometry(0.46, 24), S.patch)); patch.rotation.x = -Math.PI / 2; patch.visible = false; scene.add(patch, this.root);
      this.setStances(J);
    }

    /** The usual fifteen bones, then helpers that take half of a joint's turn, the twist of the forearm, and fingers. */
    buildSkeleton(J, names) {
      const basic = names.slice(0, 15), first = super.buildSkeleton(J, basic), bone = this.bone, rest = {};
      Object.assign(rest, this.restFrames); // with the joints of js/joints.js
      const add = (name, parent, frame) => { const b = (bone[name] = new THREE.Bone()); bone[parent].add(b); rest[name] = frame; return b; };
      const local = (a, b) => rest[a].clone().invert().multiply(rest[b]), turn = (m) => quat().setFromRotationMatrix(m);
      this.palms = [];
      for (const s of 'RL') {
        add(`t${s}`, `e${s}`, rest[`e${s}`].clone()); add(`u${s}`, `e${s}`, rest[`e${s}`].clone());
        const wrist = rest[`w${s}`], back = wrist.clone().invert(), palm = v3(...window.HERO.palm[s]), hand = { fingers: [], curl: FINGERS.map(() => [0, 0, 0]), spread: 0, across: 0 };
        // The hand's own directions, seen from the wrist: towards the fingers, and out of the palm.
        const middle = J[`finger3-1${s}`].clone().sub(J[`w${s}`]), F = middle.clone().transformDirection(back), P = palm.clone().transformDirection(back); P.addScaledVector(F, -P.dot(F)).normalize();
        Object.assign(hand, { F, P, length: middle.length(), basis: quat().setFromRotationMatrix(new THREE.Matrix4().makeBasis(t1.copy(F).cross(P).clone(), F, P)).invert() });
        const centre = J[`w${s}`].clone().lerp(J[`finger3-1${s}`], 0.75).addScaledVector(palm, 0.045);
        for (const f of FINGERS) {
          const chain = [];
          for (const k of [1, 2, 3]) {
            const name = `finger${f}-${k}${s}`, next = J[k < 3 ? `finger${f}-${k + 1}${s}` : `tip${f}${s}`], y = J[name].clone().sub(next).normalize();
            const z = f === 1 ? centre.clone().sub(J[`finger1-3${s}`]) : palm.clone(); z.addScaledVector(y, -z.dot(y)).normalize();
            const x = y.clone().cross(z), parent = k === 1 ? `w${s}` : `finger${f}-${k - 1}${s}`, b = add(name, parent, new THREE.Matrix4().makeBasis(x, y, z).setPosition(J[name]));
            const m = local(parent, name); b.position.setFromMatrixPosition(m); chain.push({ bone: b, from: turn(m) });
          }
          hand.fingers.push(chain);
        }
        // How the hand hangs: palm to the thigh, thumb in front.
        const side = s === 'L' ? 1 : -1; hand.hang = Math.atan2(P.x, P.z) * -1 + Math.atan2(-side * 0.93, -0.28); hand.side = side;
        hand.F2 = v3(0, -1, 0); hand.P2 = v3(-side, 0, 0); hand.bend = quat(); hand.F3 = v3(); hand.P3 = v3(); hand.k = 0; hand.twist = 0; hand.want = null; this.palms.push(hand);
      }
      return new THREE.Skeleton(names.map((n) => bone[n]), names.map((n) => rest[n].clone().invert()));
    }

    /** Folded arms are not solved from a target: every joint is given, see js/fold.js. `lead` lets the inner arm go first and the outer arm close over it. */
    showcase(engine, dt, time) {
      const goal = Hoops.FOLD && this.athlete.pose === 'folded' ? 1 : 0, fresh = !this.now || !this.stood, f = this.fold || (this.fold = { t: 0, k: [0, 0] });
      f.t = fresh ? goal : clamp(f.t + (goal ? dt / 0.7 : -dt / 0.5), 0, 1);
      f.k = [0, 1].map((i) => { const u = clamp(f.t * 1.35 - (i ? 0.35 : 0), 0, 1); return u * u * (3 - 2 * u); });
      super.showcase(engine, dt, time);
      this.press(f.k[1]);
      if (!f.t) return;
      this.arms.forEach((arm, i) => {
        const p = Hoops.FOLD[i ? 'L' : 'R'], k = f.k[i], open = Math.sin(k * Math.PI) * 0.5; // on the way the elbows swing out, so that the arms pass in front of each other
        arm.shoulder.position.lerp(t1.copy(arm.home).add(t2.fromArray(p.shift)), k);
        arm.shoulder.quaternion.slerp(q1.fromArray(p.shoulder), k).premultiply(q2.setFromEuler(e1.set(-open * 0.6, 0, arm.side * open)));
        arm.elbow.rotation.x += (-p.elbow - arm.elbow.rotation.x) * k;
      });
    }

    /** Where the folded arms lie, cloth and muscle give way: small moves of the surface, worked out for that one pose. */
    press(k) {
      const p = Hoops.FOLD && Hoops.FOLD.press; if (!p || k === (this.pressed || 0)) return; this.pressed = k;
      const place = this.body.attributes.position, a = place.array, f = this.dents || (this.dents = { at: decode(p.at, Uint16Array), by: decode(p.by, Int8Array) }), was = f.was || (f.was = Float32Array.from({ length: f.by.length }, (_, i) => a[f.at[(i / 3) | 0] * 3 + (i % 3)]));
      f.at.forEach((v, i) => { for (let q = 0; q < 3; q++) a[v * 3 + q] = was[i * 3 + q] + f.by[i * 3 + q] * p.unit * k; });
      place.needsUpdate = true;
    }

    /** Hands on the waist rest on the cloth of this model, and the ball sits against its hip. */
    setStances(J) {
      const G = window.HERO.grip, own = (this.stances = structuredClone(STANCES)), R = G.R, L = G.L, out = window.HERO.pose, r = 0.122;
      const waist = (g, side) => [g[0] + side * (out.waistX ?? 0.022), g[1] + (out.waistY ?? 0.02), g[2] + (out.waistZ ?? 0.035)];
      this.hipBall = [R[0] - r - 0.012, 0.075, 0.035]; const d = v3(-0.70, -0.42, 0.58).normalize();
      own.hip.hands = [[this.hipBall[0] + d.x * (r + 0.012), this.hipBall[1] + d.y * (r + 0.012), this.hipBall[2] + d.z * (r + 0.012)], waist(L, 1)]; own.hip.poles = [0.35, 1.0];
      for (const n of ['stand', 'lose']) { own[n].hands = [waist(R, -1), waist(L, 1)]; own[n].poles = [1.0, 1.0]; }
      const long = this.palms[0].length, tip = J.tip2R.distanceTo(J['finger2-1R']), W = J.tip2R.clone().sub(J.wR), side = J['finger3-1R'].clone().sub(J.wR).normalize(), out3 = v3(...window.HERO.palm.R); out3.addScaledVector(side, -out3.dot(side)).normalize();
      this.point = v3(W.dot(side.clone().cross(out3)), W.dot(side), W.dot(out3)); this.reachUp = tip + long * 0.12; // the tip of the index finger: across, along and out of the hand
      const up = J.sR.y - 1.53; // his shoulders, against those the gestures were made for
      this.gestures = { ...GESTURES, spin: { ...GESTURES.spin, ball: (u) => { const at = GESTURES.spin.ball(u); return [at[0] - 0.07, at[1] + up + 0.13, at[2] + 0.05, r + tip + long * 0.12]; } }, toss: { ...GESTURES.toss, ball: (u) => { const at = GESTURES.toss.ball(u); return [at[0], at[1] + up, at[2], at[3] + 0.014]; } } };
      this.gestures.pump = { ...GESTURES.pump, freeL: [-0.30, 0, 0.42, -0.95] };
      own.hip.head = [0.05, 0, 0.05]; own.stand.head = [0.05, 0, 0]; own.win.head = [0.01, 0, 0]; // chin a little lower: the cameras stand low
      Object.assign(own, out.stances || {});
    }

    /** Drawn folds on top of the uniform: tapering strokes where the cloth is gathered at the waist, under the arms and at the hips. */
    drawKit(g, w, h) {
      super.drawKit(g, w, h); const power = window.HERO.crease; if (!power) return;
      const X = (x) => x, Y = (v) => (1 - v) * h;
      const fold = (x0, v0, x1, v1, cx, cv, wide) => { // a blade: pointed at the far end, bent through (cx, cv)
        const dx = x1 - x0, dy = Y(v1) - Y(v0), n = Math.hypot(dx, dy) || 1, ox = (-dy / n) * wide, oy = (dx / n) * wide;
        g.beginPath(); g.moveTo(X(x0), Y(v0)); g.quadraticCurveTo(X(cx) + ox, Y(cv) + oy, X(x1), Y(v1)); g.quadraticCurveTo(X(cx) - ox * 0.35, Y(cv) - oy * 0.35, X(x0), Y(v0)); g.fill();
      };
      g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(52, 26, 84, ${(0.62 * power).toFixed(2)})`;
      for (const c of [256, 768]) for (const m of [-1, 1]) {
        const at = (x) => c + m * x, back = c > 512;
        fold(at(205), 0.655, at(62), 0.690, at(140), 0.650, 9); fold(at(200), 0.690, at(98), 0.738, at(165), 0.692, 7); // shirt gathered over the band
        if (power > 0.4) { fold(at(196), 0.835, at(128), 0.775, at(178), 0.785, 7); fold(at(60), 0.648, at(-30), 0.664, at(18), 0.644, 5); }
        fold(at(30), 0.455, at(150), 0.500, at(96), 0.462, 9); fold(at(26), 0.430, at(128), 0.395, at(78), 0.432, 8); // from the crotch over the thigh
        if (power > 0.4) fold(at(168), 0.545, at(110), 0.455, at(158), 0.490, 7);
        if (back) fold(at(64), 0.42, at(150), 0.36, at(110), 0.36, 8);
      }
      g.restore();
    }

    /* ---------------------------------------------------------------- what the hands do */

    /** Ask hand i for a finger pose and, if F and P are given, for a direction of the fingers and the palm (in the world). */
    ask(i, pose, F, P, rate = 14) { this.palms[i].want = { pose, F: F && F.clone().normalize(), P: P && P.clone(), rate }; }
    /** A direction in the player's frame: x to his left, y up, z forward. */
    /** While a ball turns on his finger, the fingertip is what must be under it, not the palm. */
    fingertip(h) {
      const g = this.gesture; if (h !== this.palms[0] || !g || g.name !== 'spin') return null;
      const all = this.gestures.spin.time, s = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); }, w = s(g.t / 0.55) * s((all - g.t) / 0.55), T = t1.copy(h.F2).cross(h.P2), p = this.point;
      return t2.set(0, this.reachUp, 0).addScaledVector(h.F2, h.length * 0.8 - p.y).addScaledVector(T, -p.x).addScaledVector(h.P2, 0.014 - p.z).multiplyScalar(w);
    }
    dir(x, y, z) { const p = this.athlete, a = p.yaw + p.turn, s = Math.sin(a), c = Math.cos(a); return v3(x * c + z * s, y, z * c - x * s); }

    update(engine, dt, time) {
      this.palms.forEach((h) => { h.want = null; }); if (this.athlete.pose) this.arms.forEach((arm) => arm.shoulder.position.copy(arm.home));
      if (this.athlete.pose) this.planStance(engine); else { if (this.fold) { this.fold.t = 0; this.fold.k = [0, 0]; } this.press(0); }
      const { pose } = this.athlete, look = this.faces[['throne', 'folded', 'ready', 'crouch', 'fly', 'lose'].includes(pose) ? 'stern' : pose === 'win' ? 'smile' : 'calm']; this.sit.value += ((pose === 'throne' ? 1 : 0) - this.sit.value) * (this.sit.value ? 0.2 : 1); if (this.faceSkin.map !== look) this.faceSkin.map = look;
      super.update(engine, dt, time);
      if (this.athlete.active) this.finish(dt);
    }
    planStance(engine) {
      const p = this.athlete, held = engine.ball.owner === p, g = this.gesture, stance = this.stances[p.pose] || this.stances.hip, act = g && g.t < this.gestures[g.name].time - 0.3 ? g.name : null;
      const lean = this.bone.hips.rotation.y, dir = (x, y, z) => this.dir(x, y, z).applyAxisAngle(UP, lean);
      [0, 1].forEach((i) => {
        const m = i ? -1 : 1; // written for the right hand
        if (held && i === 0) {
          if (act === 'spin') this.ask(0, 'finger', this.dir(-this.point.x / this.point.y, 1, 0.02), this.dir(0.25, 0, 1), 10);
          else if (act === 'toss') this.ask(0, 'ball', this.dir(0.3, 0.12, 0.95), this.dir(0, 1, 0), 10);
          else if (stance.seated) this.ask(0, 'ball', dir(0.50, -0.25, 0.83), dir(0.60, -0.70, -0.38), 10);
          else this.ask(0, 'ball', dir(0.42, -0.42, 0.8), dir(0.70, 0.42, -0.58), 10);
        } else if (act === 'pump' && i === 0) this.ask(0, 'fist', this.dir(0.04, 1, 0.02), this.dir(0.86, 0, 0.42), 12);
        else if (act === 'pump') this.ask(1, 'fist', null, null, 10);
        else if (stance.seated) this.ask(i, 'fist', dir(-0.30, 0.90, 0.10), dir(-0.35, 0.05, -0.9), 10);
        else if (stance.hard) this.ask(i, 'fist', null, null, 8);
        else if (stance.hands[i]) this.ask(i, 'waist', dir(0.60 * m, -0.42, 0.68), dir(0.62 * m, -0.78, -0.12), 10);
        else this.ask(i, 'relaxed', null, null, 8);
      });
    }

    handTargets(engine) {
      const set = super.handTargets(engine), p = this.athlete, a = p.action, b = engine.ball, mine = b.owner === p, clip = a && MOVES[a.clip || a.type], ball = (at) => v3(b.x - at.x, b.y - at.y, b.z - at.z);
      const square = (P, ref) => { const n = P.clone().normalize(); return ref.addScaledVector(n, -ref.dot(n)).normalize(); };
      set.forEach((at, i) => {
        const m = i ? -1 : 1, to = (x, y, z) => this.dir(x * m, y, z);
        if (!at) { if (!a && p.guard < 0.3) this.ask(i, p.speed > 1.5 ? 'loose' : 'relaxed', null, null, 6); else this.ask(i, a && a.type === 'shot' ? 'follow' : p.guard > 0.3 ? 'catch' : 'relaxed', null, null, 8); return; }
        if (mine && a && a.type === 'move') this.ask(i, 'dribble', to(0.25, 0.05, 1), to(0.25, -1, 0.05), 22);
        else if (mine && clip) {
          const P = ball(at); if (P.length() < 0.02) P.copy(to(0, 1, 0.4)); P.normalize();
          if (a.type !== 'shot' && i === (a.hand > 0 ? 1 : 0) !== false && a.t / a.duration > 0.9) this.ask(i, 'ball', to(0, 0.5, 0.9), to(0, -0.9, 0.4), 20);
          else if (clip.twoHands || i !== (a.type === 'shot' || a.hand < 0 ? 0 : 1)) { P.add(to(0.9, 0.1, 0)).normalize(); this.ask(i, 'ball', square(P, to(0.1, 0.75, 0.65)), P, 18); }
          else { P.add(to(0.05, 0.25, 0.35)).normalize(); this.ask(i, 'ball', square(P, to(0.05, 1, 0.05)), P, 18); }
        } else if (a && a.type === 'shot') { if (i === 0) this.ask(0, 'follow', to(0.12, -0.52, 0.86), to(0.05, -0.86, -0.52), 26); else this.ask(1, 'catch', to(0.1, 0.9, 0.42), to(0.95, 0, 0.1), 14); }
        else if (a && a.type === 'dunk') this.ask(i, 'rim', to(0, 0.72, 0.7), to(0, -0.7, 0.72), 26);
        else if (a && a.type === 'layup') this.ask(i, 'follow', to(0, 0.5, 0.86), to(0, 0.6, -0.5), 18);
        else if (a && a.type === 'contest') this.ask(i, 'open', to(0.05, 1, 0.12), to(0.05, -0.1, 1), 18);
        else if (a && a.type === 'rebound') this.ask(i, 'catch', to(0.15, 1, 0.1), to(0.8, 0.1, 0.6), 18);
        else if (a && a.type === 'steal') this.ask(i, 'catch', to(0.2, 0, 1), to(0.6, 0.75, 0), 18);
        else if (a && a.type === 'pass') this.ask(i, mine ? 'ball' : 'open', to(0.1, 0.25, 0.95), to(0.6, -0.5, 0.3), 20);
        else if (mine && (engine.phase === 'dead' || (engine.staged && engine.hold))) this.ask(i, 'ball', to(0.12, 0.35, 0.92), to(1, 0, -0.1), 14);
        else if (mine) this.ask(i, 'dribble', to(0.2, 0.02 + 0.35 * clamp(0.75 - b.y, -0.3, 0.3), 1), to(0.12, -1, 0.05), 24);
        else this.ask(i, 'catch', to(0.1, 0.75, 0.66), to(0.45, -0.3, 0.85), 14);
      });
      return set;
    }

    /** `at` is where the palm goes. Once a hand has a direction the arm leads the wrist, not the palm, to its place. */
    aimArm(arm, at, pole = 0) {
      const h = this.palms[this.arms.indexOf(arm)], whole = this.foreArm, reach = 0.085, k = h.want && h.want.F ? h.k : 0;
      this.settleDirection(h);
      const goal = t3.copy(at).addScaledVector(h.F2, -(h.length * 0.80) * k).addScaledVector(h.P2, -0.014 * k), shift = this.fingertip(h); if (shift) goal.add(shift);
      this.foreArm = whole - reach * k; const bend = super.aimArm(arm, goal, pole); this.foreArm = whole;
      return bend;
    }
    settleDirection(h) {
      const w = h.want; if (h.settled || !w || !w.F) return; h.settled = true;
      if (h.k < 0.05) { h.F2.copy(w.F); h.P2.copy(w.P); } else { const m = ease(this.dt || 1 / 60, w.rate); h.F2.lerp(w.F, m).normalize(); h.P2.lerp(w.P, m); }
      h.P2.addScaledVector(h.F2, -h.P2.dot(h.F2)); if (h.P2.lengthSq() < 1e-4) h.P2.copy(w.P).addScaledVector(h.F2, -w.P.dot(h.F2)); h.P2.normalize();
    }
    /** Put the ball on the palms as they really are. */
    gripBall(b, targets) {
      const a = this.athlete.action, both = targets[0] && targets[1] && MOVES[a.clip || a.type]?.twoHands, main = a.type === 'shot' || a.hand < 0 ? 0 : 1, list = both ? [0, 1] : targets[main] ? [main] : targets[1 - main] ? [1 - main] : [];
      if (!list.length) return;
      t1.set(0, 0, 0); for (const i of list) { const h = this.palms[i]; t1.add(this.arms[i].wrist.getWorldPosition(t2)).addScaledVector(h.known ? h.F3 : h.F2, h.length * 0.85).addScaledVector(h.known ? h.P3 : h.P2, 0.135); }
      t1.multiplyScalar(1 / list.length); t2.set(b.x, b.y, b.z).sub(t1); const gap = t2.length(), hold = both ? 0.05 : 0.02; if (gap > hold) t2.multiplyScalar(hold / gap);
      const n = b.nudge || (b.nudge = { x: 0, y: 0, z: 0 }); n.x = t1.x + t2.x - b.x; n.y = t1.y + t2.y - b.y; n.z = t1.z + t2.z - b.z; b.nudged = true;
    }

    /** After the arms: turn the wrists, share the twist with the forearm, bend the fingers, soften the joints. */
    finish(dt) {
      this.dt = dt; this.root.updateMatrixWorld(true);
      this.palms.forEach((h, i) => {
        const s = i ? 'L' : 'R', bone = this.bone, wrist = this.arms[i].wrist, w = h.want || { pose: 'relaxed', rate: 8 }, reached = this.reach[i];
        this.settleDirection(h); h.settled = false;
        h.k += ((w.F ? 1 : 0) - h.k) * ease(dt, w.F ? 16 : 9);
        const flex = clamp(wrist.rotation.x, -0.5, 0.5) * 0.6;
        q1.setFromAxisAngle(UP, h.hang).multiply(q2.setFromAxisAngle(t1.copy(h.P).cross(h.F).normalize(), flex)); // hanging loosely
        const k = h.k * (w.F ? Math.max(reached, 0.0) : 1);
        if (h.k > 0.01) {
          wrist.parent.getWorldQuaternion(q3).invert();
          q2.setFromRotationMatrix(m1.makeBasis(t1.copy(h.F2).cross(h.P2), h.F2, h.P2)).multiply(h.basis).premultiply(q3);
          q1.slerp(q2, clamp(k, 0, 1));
        }
        // Split into a turn of the forearm and a bend of the wrist, both within what an arm can do.
        const d = Math.hypot(q1.y, q1.w) || 1; q2.set(0, q1.y / d, 0, q1.w / d); let twist = 2 * Math.atan2(q2.y, q2.w); if (twist > Math.PI) twist -= 2 * Math.PI; if (twist < -Math.PI) twist += 2 * Math.PI;
        q3.copy(q2).invert().multiply(q1); if (q3.w < 0) q3.set(-q3.x, -q3.y, -q3.z, -q3.w); // q1 = twist, then bend
        const bend = 2 * Math.acos(clamp(q3.w, -1, 1));
        if (bend > 1e-4) { // far to the palm and back, a little to the sides, and softer towards the end
          t1.set(q3.x, q3.y, q3.z).normalize().multiplyScalar(bend); t2.copy(h.P).cross(h.F); t2.y = 0; t2.normalize(); t3.set(-t2.z, 0, t2.x);
          const to = give(t1.dot(t2), 1.2), aside = give(t1.dot(t3), 0.5), whole = Math.hypot(to, aside);
          if (whole > 1e-4) q3.setFromAxisAngle(t1.copy(t2).multiplyScalar(to / whole).addScaledVector(t3, aside / whole), whole); else q3.identity();
        }
        let off = twist - h.hang; off = Math.atan2(Math.sin(off), Math.cos(off)); const far = off * h.side; // + turns the palm back, - forward and out
        off = clamp(far, -1.75, 1.75) * h.side; h.twist += clamp((off - h.twist) * ease(dt, 26), -22 * dt, 22 * dt); if (!this.steady) h.twist = off;
        const turn = h.bend.angleTo(q3); if (this.steady && turn > 26 * dt) q3.copy(q2.copy(h.bend).slerp(q3, (26 * dt) / turn)); h.bend.copy(q3); // a wrist is quick, but not instant
        let total = h.hang + h.twist; wrist.quaternion.setFromAxisAngle(UP, total).multiply(q3);
        const fold = this.fold && this.athlete.pose ? this.fold.k[i] : 0, F = fold && Hoops.FOLD[s];
        if (F) { total += (F.twist - total) * fold; wrist.quaternion.slerp(q3.setFromEuler(e1.set(...F.wrist)).premultiply(q2.setFromAxisAngle(UP, F.twist)), fold); }
        wrist.parent.getWorldQuaternion(q2).multiply(wrist.quaternion); h.F3.copy(h.F).applyQuaternion(q2); h.P3.copy(h.P).applyQuaternion(q2); h.known = true; // where the hand really points
        bone[`t${s}`].quaternion.setFromAxisAngle(UP, total * 0.42); bone[`u${s}`].quaternion.setFromAxisAngle(UP, total * 0.86);
        const pose = HANDS[w.pose] || HANDS.relaxed, m = this.steady ? ease(dt, Math.min(w.rate, 18)) : 1;
        h.spread += (pose.spread - h.spread) * m; h.across += (pose.across - h.across) * m;
        h.fingers.forEach((chain, f) => chain.forEach((part, n) => {
          h.curl[f][n] += (pose.bend[f][n] - h.curl[f][n]) * m; const curl = F ? h.curl[f][n] + (F.bend[f][n] - h.curl[f][n]) * fold : h.curl[f][n];
          const fan = n ? 0 : f ? (F ? h.spread + (F.spread - h.spread) * fold : h.spread) * FAN[f] * h.side : 0;
          part.bone.quaternion.copy(part.from).multiply(q1.setFromEuler(e1.set(-curl * RAD, 0, fan * RAD)));
          if (!f && !n) part.bone.quaternion.premultiply(q1.setFromAxisAngle(t1.copy(h.F).normalize(), (F ? h.across + (F.across - h.across) * fold : h.across) * RAD * h.side));
        }));
      });
      Hoops.joints.soften(this, dt);
      this.steady = true;
    }
  }
  Hoops.Hero = Hero; Hero.HANDS = HANDS;
})(window.Hoops);
