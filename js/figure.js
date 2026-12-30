/** Draws one simulated athlete as a skinned human and animates it from the engine's state. */
(function (Hoops) {
  'use strict';
  const { clamp } = Hoops.util, TAU = Math.PI * 2;
  const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), DOWN = v3(0, -1, 0);

  function decode(text, Type) {
    const raw = atob(text), bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Type(bytes.buffer);
  }
  const toLinear = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

  // Scratch objects, so that animating ten players every frame allocates nothing.
  const X = v3(1, 0, 0), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), euler = new THREE.Euler(), aim = v3(), spare = v3(), lifted = v3();
  const { MOVES, read } = Hoops.moves, scratch = [], one = [], IDEAL = Hoops.TUNING.shotIdeal;
  const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
  const smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

  /**
   * hips: sideways, height (1 is straight legs), forward. turn, torso, head: rotation. right, left: foot x, z and direction.
   * armR, armL: shoulder rotation and elbow for a hanging arm. hands: a place on the hips for the hand, [right, left].
   * poles: how far that elbow swings outward. bowed: does not look at the visitor.
   */
  const STANCES = {
    // Weight on one leg, ball on the hip, other hand on the waist
    hip: { hips: [-0.062, 0.972, 0], turn: [0, -0.16, 0.1], right: [-0.14, -0.05, 0.3], left: [0.2, 0.15, -0.55], torso: [-0.02, 0.12, -0.15], head: [-0.05, 0, 0.05], armR: [0.03, 0, -0.13, -0.3], armL: [0.05, 0, 0.16, -0.4], hands: [[-0.425, 0.07, 0.085], [0.2, 0.1, 0.045]], poles: [0, 1.05], wrists: [0, 0.35] },
    // Feet apart, both hands on the waist
    stand: { hips: [0, 0.955, 0], turn: [0, -0.05, 0], right: [-0.24, -0.02, 0.38], left: [0.24, 0.05, -0.42], torso: [-0.05, 0.04, 0], head: [-0.04, 0, 0], armR: [0.05, 0, -0.16, -0.4], armL: [0.05, 0, 0.16, -0.4], hands: [[-0.205, 0.1, 0.045], [0.205, 0.1, 0.045]], poles: [1.05, 1.05], wrists: [0.35, 0.35] },
    win: { hips: [0, 0.95, 0], turn: [0, 0.08, 0], right: [-0.23, -0.04, 0.32], left: [0.22, 0.08, -0.4], torso: [-0.12, 0, 0], head: [-0.06, 0, 0], armR: [0.05, 0, -0.2, -0.5], armL: [0.05, 0, 0.2, -0.5], hands: [null, null], poles: [0, 0] },
    lose: { hips: [0.02, 0.965, -0.02], turn: [0.03, 0.1, -0.03], right: [-0.19, 0.02, 0.3], left: [0.2, -0.02, -0.38], torso: [0.16, 0, 0.03], head: [0.20, 0.1, 0], armR: [0.05, 0, -0.16, -0.4], armL: [0.05, 0, 0.16, -0.4], hands: [[-0.205, 0.1, 0.045], [0.205, 0.1, 0.045]], poles: [1.05, 1.05], wrists: [0.35, 0.35], bowed: true },
    // Arms folded over the chest; the arms themselves are in js/fold.js
    folded: { hips: [0, 0.965, 0], turn: [-0.03, -0.12, 0.02], right: [-0.23, -0.02, 0.34], left: [0.23, 0.06, -0.40], torso: [-0.10, 0.06, -0.02], head: [0.10, 0, 0.02], armR: [0.05, 0, -0.2, -0.6], armL: [0.05, 0, 0.2, -0.6], hands: [null, null], poles: [0, 0], hard: true },
    // Before the take-off: standing, then with bent knees
    ready: { hips: [0, 0.965, 0], turn: [0, -0.08, 0], right: [-0.21, -0.02, 0.30], left: [0.21, 0.05, -0.34], torso: [-0.05, 0.04, 0], head: [0.10, 0, 0], armR: [0.08, 0, -0.24, -0.35], armL: [0.08, 0, 0.24, -0.35], hands: [null, null], poles: [0, 0], hard: true },
    crouch: { hips: [0, 0.74, -0.09], turn: [0.20, -0.08, 0], right: [-0.21, -0.02, 0.30], left: [0.21, 0.05, -0.34], torso: [0.34, 0.04, 0], head: [0.02, 0, 0], armR: [0.62, 0, -0.34, -0.55], armL: [0.62, 0, 0.34, -0.55], hands: [null, null], poles: [0, 0], hard: true },
    // In the air: legs hanging, fists down
    fly: { hips: [0, 0.985, 0], turn: [0.05, -0.10, 0], right: [-0.12, -0.10, 0.12], left: [0.12, -0.16, -0.14], torso: [-0.10, 0.04, 0], head: [0.06, 0, 0], armR: [0.14, 0, -0.30, -0.42], armL: [0.14, 0, 0.30, -0.42], hands: [null, null], poles: [0, 0], hard: true, air: [0.05, 0.17] },
    // On the throne: ball under the right hand, chin near the left fist
    throne: { hips: [0.10, 0.50, -0.10], turn: [-0.10, 0, 0], right: [-0.26, 0.42, 0.34], left: [0.36, 0.62, -0.42], torso: [0.20, 0.04, -0.20], head: [0.15, 0, -0.10], armR: [0.05, 0, -0.2, -0.6], armL: [0.05, 0, 0.2, -0.8], hands: [[-0.375, 0.315, 0.35], [0.20, 0.545, 0.30]], poles: [0.15, 0.72], wrists: [0, 0], ball: [-0.29, 0.215, 0.30], seated: true },
  };
  /** Played once over a stance. Parts are added to it; ball is the place of the ball and how far below it the hand is. */
  const GESTURES = {
    spin: { time: 3.6, spins: true, ball: (u) => [-0.27, 1.64 + 0.012 * Math.sin(u * 7), 0.36, 0.215], torso: [-0.03, 0.06, 0.05], head: (u) => [u < 2.3 ? 0.02 : 0, u < 2.1 ? -0.5 : 0, 0] },
    toss: { time: 1.9, ball: (u) => { const t = clamp((u - 0.62) / 0.56, 0, 1); return [-0.22, 1.2 + 1.7 * t * (1 - t), 0.4, t > 0 && t < 1 ? 0.12 + 1.7 * t * (1 - t) : 0.12]; }, head: [0.1, -0.12, 0] },
    lift: { time: 1.1, head: (u) => [0.62 * (1 - smooth((u - 0.35) / 0.55)), 0, 0], torso: (u) => [0.08 * (1 - smooth((u - 0.35) / 0.55)), 0, 0] },
    glare: { time: 3.4, head: (u) => [0.05 * smooth(u / 1.4), 0, 0.05], torso: (u) => [0.09 * smooth(u / 1.2), 0, 0.02] }, // leans towards the visitor
    nod: { time: 1.6, head: (u) => [0.16 * Math.sin(clamp((u - 0.35) / 0.8, 0, 1) * Math.PI), 0, 0], torso: [0.03, 0, 0] },
    pump: { time: 2.2, hand: (u) => { const t = smooth((u - 0.2) / 0.4); return [-0.34, 1.45 + 0.72 * t + 0.05 * Math.sin(u * 11) * t, 0.22]; }, torso: [-0.06, 0.1, -0.06], freeL: [-0.5, 0, 0.3, -1.3], hips: (u) => [0, -0.03 * Math.abs(Math.sin(u * 5.5)), 0] },
  };

  /** One side of a basketball shoe. Heel on the left, toe on the right; the lower 40% is the sole. */
  function paintShoe(g, w, h, upper, accent, detail) {
    const X = (z) => z * w, Y = (v) => (1 - v) * h, shape = (fill, points) => { g.fillStyle = fill; g.beginPath(); points.forEach(([x, y, a, b], i) => (i ? (a === undefined ? g.lineTo(X(x), Y(y)) : g.quadraticCurveTo(X(x), Y(y), X(a), Y(b))) : g.moveTo(X(x), Y(y)))); g.closePath(); g.fill(); };
    const line = (colour, width, points, dash = []) => { g.strokeStyle = colour; g.lineWidth = width; g.setLineDash(dash); g.beginPath(); points.forEach(([x, y, a, b], i) => (i ? (a === undefined ? g.lineTo(X(x), Y(y)) : g.quadraticCurveTo(X(x), Y(y), X(a), Y(b))) : g.moveTo(X(x), Y(y)))); g.stroke(); g.setLineDash([]); };
    g.fillStyle = upper; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(128,128,128,.10)'; for (let y = 0; y < h * 0.6; y += 6) for (let x = (y / 6) % 2 ? 4 : 0; x < w; x += 8) g.fillRect(x, y, 3, 2);
    // Heel counter, toe guard and two wings that sweep up to the laces.
    shape(accent, [[0, 0.4], [0.2, 0.4], [0.2, 0.56, 0.1, 0.72], [0.04, 0.8, 0, 0.8]]);
    shape(detail, [[0.24, 0.42], [0.36, 0.42], [0.4, 0.58, 0.56, 0.7], [0.47, 0.74], [0.3, 0.64, 0.24, 0.42]]);
    shape(accent, [[0.4, 0.42], [0.52, 0.42], [0.54, 0.54, 0.66, 0.62], [0.58, 0.67], [0.44, 0.58, 0.4, 0.42]]);
    shape(accent, [[0.8, 0.4], [1, 0.4], [1, 0.54], [0.9, 0.55, 0.8, 0.4]]);
    line('rgba(0,0,0,.35)', 1.6, [[0.21, 0.4], [0.21, 0.57, 0.1, 0.735]], [5, 3]); line('rgba(0,0,0,.3)', 1.6, [[0.79, 0.4], [0.89, 0.565, 1, 0.555]], [5, 3]);
    line('rgba(0,0,0,.28)', 2, [[0.42, 0.93], [0.46, 0.76, 0.72, 0.56]]);
    g.fillStyle = accent; g.fillRect(0, 0, w, h * 0.045); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, h * 0.045, w, 2);
    // Midsole with a cushioning unit, and a rubber outsole.
    g.fillStyle = '#eef0f2'; g.fillRect(0, h * 0.62, w, h * 0.38);
    shape(accent, [[0.02, 0.17], [0.34, 0.17], [0.3, 0.3, 0.02, 0.3]]); g.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 5; i++) g.fillRect(X(0.05 + i * 0.05), Y(0.27), 5, h * 0.08);
    g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, Y(0.345), w, 3); g.fillStyle = detail; g.fillRect(0, Y(0.1), w, h * 0.1);
    g.fillStyle = '#f6f6f4'; g.fillRect(X(0.68), Y(0.4) - 2, 20, 5); // laces
  }

  let shared = null; // topology, weights and small textures used by every figure
  function getShared() {
    if (shared) return shared;
    const data = window.PEOPLE;
    const eye = (inner, outer) => Hoops.canvasTexture(256, 128, (g, w, h) => {
      const x = w * 0.25, y = h / 2, iris = g.createRadialGradient(x, y, 3, x, y, 16);
      g.fillStyle = '#fbf6ee'; g.fillRect(0, 0, w, h);
      iris.addColorStop(0, inner); iris.addColorStop(0.75, inner); iris.addColorStop(1, outer);
      g.fillStyle = iris; g.beginPath(); g.arc(x, y, 16, 0, 7); g.fill();
      g.fillStyle = '#050303'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 5, y - 6, 2.6, 0, 7); g.fill();
    });
    const shoe = (colours) => Hoops.canvasTexture(512, 256, (g, w, h) => paintShoe(g, w, h, ...colours()));
    const soft = Hoops.canvasTexture(64, 64, (g, w, h) => {
      const f = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
      f.addColorStop(0, 'rgba(0,0,0,.55)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, w, h);
    });
    shared = {
      patch: new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false }),
      data,
      source: decode(data.src, Uint16Array), uv: decode(data.uv, Float32Array), index: decode(data.idx, Uint16Array),
      bones: decode(data.si, Uint8Array), weights: decode(data.sw, Uint8Array), shade: decode(data.ao, Uint8Array), kind: decode(data.cls, Uint8Array),
      rest: Float32Array.from(decode(data.rest, Uint16Array), (v, i) => (v ? (v / 65000) * (i % 3 === 1 ? 2.1 : 1) - (i % 3 === 1 ? 0 : 0.5) : 0)),
      eyes: [eye('#3b2012', '#1c0e07'), eye('#5b3a1e', '#2c190b'), eye('#4c6a78', '#22323b')],
      shoes: [[shoe(() => ['#f4f5f7', Hoops.TEAMS[0].shirt, Hoops.TEAMS[0].panel]), shoe(() => ['#17191d', Hoops.TEAMS[0].shirt, '#f4f5f7'])], [shoe(() => ['#f4f5f7', '#22262d', Hoops.TEAMS[1].shirt]), shoe(() => ['#17191d', '#f4f5f7', Hoops.TEAMS[1].shirt])]],
    };
    return shared;
  }

  /**
   * The jersey mesh is cut generously; this trims it along smooth curves (armholes and neckline) for every
   * pixel, from the position each point had on the pattern body, and colours the hem next to the cut.
   */
  function tailor(material, trim, shoulder, hem, low) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { trimColor: { value: trim }, shoulder: { value: shoulder }, hem: { value: hem }, low: { value: low } });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        uniform vec3 trimColor, shoulder; uniform float hem, low; varying vec3 vRest;
        // The pattern: a short soft V in front, a high back, and armholes close to the shoulder.
        float ring(float ax, float y, float h, float p) { return (pow(pow(ax / .084, p) + pow(max(.078 - y, 0.) / h, p), 1. / p) - 1.) * .08; }
        float seam(vec3 p) {
          float ax = abs(p.x), y = p.y - shoulder.y, z = p.z - shoulder.z;
          float hole = (length(vec3((ax - shoulder.x - .02) / .08, (y + .022) / .112, z / .4)) - 1.) * .08;
          float under = 1. / (1. + exp((y + .155) / .012)), front = 1. / (1. + exp(-(z - .01) / .022));
          float past = mix(shoulder.x - .034 - ax, .34 - ax, under);
          return min(min(hole, past), mix(ring(ax, y, .045, 2.6), ring(ax, y, .098, 1.75), front));
        }`).replace('#include <map_fragment>', `#include <map_fragment>
        if (vRest.y > .1) {
          float edge = vRest.z < -.42 ? vRest.y - hem : min(seam(vRest), vRest.y - low); if (edge < 0.) discard;
          float wide = vRest.z < -.42 ? .022 : .0145, blur = max(fwidth(edge), .0004); // the shorts also have a thin second line
          float hemmed = 1. - smoothstep(wide - blur, wide + blur, edge) + smoothstep(wide + .005 - blur, wide + .005 + blur, edge) * (1. - smoothstep(wide + .009 - blur, wide + .009 + blur, edge)) * step(.02, wide);
          diffuseColor.rgb = mix(diffuseColor.rgb, trimColor, hemmed);
          if (abs(edge - wide) < .0012) diffuseColor.rgb *= .8;
        }`);
    };
    return material;
  }

  class Figure {
    constructor(scene, athlete, onLoad) {
      this.athlete = athlete;
      this.wearOwn();
      this.stride = Math.random() * TAU;
      this.reach = [0, 0];
      this.goal = [v3(), v3()];
      this.gaze = 0; this.nod = 0; this.settle = 1; // head turn and tilt, and how far the player has come to rest
      this.now = null; this.gesture = null; this.mix = 0; // see showcase()
      this.clip = { action: null, name: null, t: 0, weight: 0, mirror: 1 }; // the move being played over the running animation
      this.gestures = GESTURES; this.hipBall = [-0.305, 0.085, 0.03]; // where the ball rests against him
      this.landed = 9; this.drop = 0; this.top = 0; // seconds since touching down, and how hard
      this.build(scene, onLoad);
    }
    /** After Hoops.setTheme(). */
    repaint() { this.kit.redraw(); this.trim.set(Hoops.TEAMS[this.athlete.team].trim); }
    static repaintShoes() { if (shared) shared.shoes.flat().forEach((t) => t.redraw()); }

    wearOwn() { const own = Hoops.TEAMS[this.athlete.team].players[this.athlete.role] || {}; this.name = String(own.name || '').toUpperCase(); this.number = own.number ?? ''; }
    setJersey(name) { this.name = name; this.kit.redraw(); }

    /** Front on the left half, back on the right. Heights on the cloth: 0 knee, 0.59 waist, 0.93 shoulder. */
    drawKit(g, w, h) {
      const team = Hoops.TEAMS[this.athlete.team], y = (v) => (1 - v) * h, side = 246;
      g.fillStyle = team.shirt; g.fillRect(0, 0, w, h);
      for (const cx of [256, 768]) for (const d of [-1, 1]) {
        const at = (x, v) => [cx + d * x, y(v)];
        // Side panel: narrow under the arm, wide at the hip, then a stripe down the shorts with a slit at the hem.
        g.fillStyle = team.panel; g.beginPath(); g.moveTo(...at(side + 10, 0.9)); g.lineTo(...at(206, 0.86)); g.quadraticCurveTo(...at(196, 0.74), ...at(214, 0.6)); g.lineTo(...at(side + 10, 0.6)); g.fill();
        g.beginPath(); g.moveTo(...at(206, 0.57)); g.quadraticCurveTo(...at(214, 0.36), ...at(172, 0.13)); g.lineTo(...at(side + 10, 0.13)); g.lineTo(...at(side + 10, 0.57)); g.fill();
        g.strokeStyle = team.trim; g.lineWidth = 6; g.beginPath(); g.moveTo(...at(206, 0.86)); g.quadraticCurveTo(...at(196, 0.74), ...at(214, 0.6)); g.stroke();
        g.beginPath(); g.moveTo(...at(206, 0.57)); g.quadraticCurveTo(...at(214, 0.36), ...at(172, 0.13)); g.stroke();
      }
      g.fillStyle = team.panel; g.fillRect(0, y(0.632), w, y(0.56) - y(0.632)); g.fillStyle = team.trim; g.fillRect(0, y(0.566), w, 7); // waistband
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      const letter = (text, x, at, size, edge) => { g.font = Hoops.displayFont(size); g.strokeStyle = team.panel === team.number ? '#ffffff' : team.panel; g.lineWidth = edge; g.strokeText(text, x, at); g.fillStyle = team.number; g.fillText(text, x, at); };
      letter(this.number, 256, y(0.765), 196, 15);
      let size = 60; g.font = Hoops.displayFont(size); while (this.name && g.measureText(this.name).width > 192) g.font = Hoops.displayFont(--size);
      letter(this.name, 768, y(0.862), size, 8); letter(this.number, 768, y(0.748), 214, 16);
    }

    build(scene, onLoad) {
      const S = getShared(), { team, role } = this.athlete, person = S.data.people[team * 5 + role], J = {};
      for (const k in person.j) J[k] = v3(...person.j[k]);
      const count = S.source.length, unique = S.data.nsrc, packed = decode(person.pos, Uint16Array);
      const place = new Float32Array(unique * 3), normal = new Float32Array(unique * 3);
      for (let i = 0; i < unique * 3; i++) place[i] = person.lo[i % 3] + (packed[i] / 65535) * (person.hi[i % 3] - person.lo[i % 3]);
      for (let i = 0; i < S.index.length; i += 3) { // smooth normals, shared across texture seams
        const a = S.source[S.index[i]] * 3, b = S.source[S.index[i + 1]] * 3, c = S.source[S.index[i + 2]] * 3;
        const ux = place[b] - place[a], uy = place[b + 1] - place[a + 1], uz = place[b + 2] - place[a + 2], wx = place[c] - place[a], wy = place[c + 1] - place[a + 1], wz = place[c + 2] - place[a + 2];
        const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        for (const q of [a, b, c]) { normal[q] += nx; normal[q + 1] += ny; normal[q + 2] += nz; }
      }
      const cloth = new Uint8Array(unique); { const k = S.data.groups.find(([n]) => n === 'kit'); for (let i = k[1]; i < k[1] + k[2]; i++) cloth[S.source[S.index[i]]] = 1; }
      for (let pass = 0; pass < 12; pass++) { // cloth is drawn broadly, skin keeps more of its shape
        const sum = new Float32Array(unique * 3);
        for (let i = 0; i < unique; i++) { const q = i * 3, n = Math.hypot(normal[q], normal[q + 1], normal[q + 2]) || 1; normal[q] /= n; normal[q + 1] /= n; normal[q + 2] /= n; }
        for (let k = 0, end = S.index.length; k < end; k += 3) for (let c = 0; c < 3; c++) { const a = S.source[S.index[k + c]] * 3, b = S.source[S.index[k + ((c + 1) % 3)]] * 3; for (let v = 0; v < 3; v++) sum[a + v] += normal[b + v] + normal[a + v] * 0.5; }
        for (let i = 0; i < unique * 3; i++) if (pass < 2 || cloth[(i / 3) | 0]) normal[i] = sum[i];
      }
      // Hollows are a little darker and ridges a little lighter: it brings out folds in the cloth and muscle under the skin.
      const middle = new Float32Array(unique * 3), links = new Uint16Array(unique), relief = new Float32Array(unique);
      for (let i = 0; i < S.index.length; i += 3) for (let k = 0; k < 3; k++) {
        const a = S.source[S.index[i + k]], b = S.source[S.index[i + ((k + 1) % 3)]] * 3; links[a]++;
        middle[a * 3] += place[b]; middle[a * 3 + 1] += place[b + 1]; middle[a * 3 + 2] += place[b + 2];
      }
      for (let i = 0; i < unique; i++) {
        if (!links[i]) continue;
        const q = i * 3, n = Math.hypot(normal[q], normal[q + 1], normal[q + 2]) || 1; let d = 0;
        for (let k = 0; k < 3; k++) d += (middle[q + k] / links[i] - place[q + k]) * (normal[q + k] / n);
        relief[i] = clamp(-d / 0.0009, -1, 1);
      }
      const g = new THREE.BufferGeometry(), position = new Float32Array(count * 3), normals = new Float32Array(count * 3), colour = new Float32Array(count * 3), boneIndex = new Uint16Array(count * 4), boneWeight = new Float32Array(count * 4), group = new Uint8Array(count);
      S.data.groups.forEach(([, start, length], k) => { g.addGroup(start, length, k); for (let i = start; i < start + length; i++) group[S.index[i]] = k; });
      const skin = toLinear(person.tone), hair = toLinear(person.hair), sleeve = role === 0 || role === 3;
      const pale = [0.86, 0.88, 0.9];
      for (let i = 0; i < count; i++) {
        const s = S.source[i], length = Math.hypot(normal[s * 3], normal[s * 3 + 1], normal[s * 3 + 2]) || 1;
        for (let k = 0; k < 3; k++) { position[i * 3 + k] = place[s * 3 + k]; normals[i * 3 + k] = normal[s * 3 + k] / length; }
        const whole = S.weights[s * 4] + S.weights[s * 4 + 1] + S.weights[s * 4 + 2] + S.weights[s * 4 + 3]; // rounded bytes do not quite add up to 255
        for (let k = 0; k < 4; k++) { boneIndex[i * 4 + k] = S.bones[s * 4 + k]; boneWeight[i * 4 + k] = S.weights[s * 4 + k] / whole; }
        let c = [1, 1, 1], shade = 1;
        if (group[i] === 1) {
          c = S.kind[s] === 2 ? pale : S.kind[s] === 1 ? [skin.r * 0.6 + 0.3, skin.g * 0.6 + 0.17, skin.b * 0.6 + 0.12] : skin.toArray();
        } else if (group[i] === 2) {         } else if (group[i] === 4) { const d = S.kind[s] / 255; c = [skin.r * 0.75 * (1 - d) + hair.r * d, skin.g * 0.75 * (1 - d) + hair.g * d, skin.b * 0.75 * (1 - d) + hair.b * d]; }
        colour[i * 3] = c[0] * shade; colour[i * 3 + 1] = c[1] * shade * (0.97 + 0.03 * shade); colour[i * 3 + 2] = c[2] * shade * (0.95 + 0.05 * shade);
      }
      const attribute = (name, array, size) => g.setAttribute(name, new THREE.BufferAttribute(array, size));
      const rest = new Float32Array(count * 3); for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) rest[i * 3 + k] = S.rest[S.source[i] * 3 + k];
      // The shirt is cut where it really hangs on this player, measured from his shoulders, so collar and armholes are true curves.
      const [sx, sy, sz] = S.data.shoulder;
      for (let i = 0; i < count; i++) if (group[i] === 2 && rest[i * 3 + 2] > -0.42) { rest[i * 3] = (position[i * 3] * sx) / J.sL.x; rest[i * 3 + 1] = position[i * 3 + 1] - J.sL.y + sy; rest[i * 3 + 2] = position[i * 3 + 2] - J.sL.z + sz; }
      const line = new Float32Array(count); for (let i = 0; i < count; i++) line[i] = group[i] < 2 && S.kind[S.source[i]] === 3 ? 0 : 1;
      // Muscle: hollows between them fall into shadow sooner, which draws their shape.
      for (let pass = 0; pass < 2; pass++) { const sum = new Float32Array(unique), n = new Uint16Array(unique); for (let i = 0; i < S.index.length; i++) { const a = S.source[S.index[i]], b = S.source[S.index[i % 3 === 2 ? i - 2 : i + 1]]; sum[a] += relief[b]; n[a]++; } for (let i = 0; i < unique; i++) if (n[i]) relief[i] = relief[i] * 0.4 + (sum[i] / n[i]) * 0.6; }
      const muscle = new Float32Array(count); for (let i = 0; i < count; i++) muscle[i] = group[i] === 1 && S.kind[S.source[i]] !== 2 && (S.bones[S.source[i] * 4] > 2 || position[i * 3 + 2] > 0) ? relief[S.source[i]] : 0;
      attribute('muscle', muscle, 1); attribute('line', line, 1); attribute('rest', rest, 3); attribute('position', position, 3); attribute('normal', normals, 3); attribute('color', colour, 3); attribute('uv', S.uv, 2); attribute('skinIndex', boneIndex, 4); attribute('skinWeight', boneWeight, 4);
      g.setIndex(new THREE.BufferAttribute(S.index, 1));

      const skeleton = this.buildSkeleton(J, S.data.bones), bone = this.bone;
      this.kit = Hoops.canvasTexture(1024, 1024, (c, w, h) => this.drawKit(c, w, h));
      const face = new THREE.TextureLoader().load(`assets/face${team * 5 + role}.jpg`, onLoad, undefined, () => { // without the face image, fall back to plain skin
        materials[0].map = null; materials[0].color.copy(skin); materials[0].needsUpdate = true; if (onLoad) onLoad();
      });
      face.colorSpace = THREE.SRGBColorSpace; face.wrapS = THREE.RepeatWrapping; face.anisotropy = 8;
      const material = ({ deep = 0.62, ...o }) => Object.assign(new THREE.MeshLambertMaterial({ vertexColors: true, ...o }), { userData: { deep } });
      const materials = [material({ map: face, deep: 0.72 }), material({ deep: 0.72 }), tailor(material({ map: this.kit, side: THREE.DoubleSide }), (this.trim = new THREE.Color(Hoops.TEAMS[team].trim)), new THREE.Vector3(...S.data.shoulder), S.data.hem, S.data.shoulder[1] - (J.sL.y - J.hL.y) * S.data.waist / S.data.span), material({ map: S.shoes[team][role % 2] }), material({ side: THREE.DoubleSide }), material({ vertexColors: false, color: 0x1b1d24 })];
      materials.forEach((m, k) => Hoops.toon.paint(m, { deep: m.userData.deep, rim: 1, muscle: k === 1 }));
      materials[5].visible = sleeve;
      const own = person.style === 'bald' || person.wavy; // no hair, or hair modelled separately
      if (own) materials[4].visible = false;
      const mesh = new THREE.SkinnedMesh(g, materials);
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.root.add(mesh); this.root.updateMatrixWorld(true); mesh.bind(skeleton, new THREE.Matrix4());
      const cut = tailor({}, this.trim, new THREE.Vector3(...S.data.shoulder), S.data.hem, S.data.shoulder[1] - (J.sL.y - J.hL.y) * S.data.waist / S.data.span).onBeforeCompile;
      const lines = materials.map((m, k) => (k === 2 ? Hoops.toon.ink(1, (sh) => cut(sh)) : Hoops.toon.ink(k === 0 ? 0.8 : 1)));
      lines[5].visible = sleeve; if (own) lines[4].visible = false;
      const outline = new THREE.SkinnedMesh(g, lines); outline.frustumCulled = false; this.root.add(outline); outline.bind(skeleton, new THREE.Matrix4());

      const eyeMaterial = Hoops.toon.paint(new THREE.MeshLambertMaterial({ map: S.eyes[person.tone[0] > 0.8 ? (role % 2 ? 1 : 2) : 0] }), { rim: 0, edge: 0.05 });
      for (const e of person.eye) { const o = new THREE.Mesh(new THREE.SphereGeometry(person.er, 18, 12), eyeMaterial); o.position.set(...e).sub(J.head); bone.head.add(o); }
      if (person.wavy) {
        const h = person.wavy, q = decode(h.pos, Uint16Array), at = new Float32Array(q.length);
        for (let i = 0; i < q.length; i++) at[i] = h.lo[i % 3] + (q[i] / 65535) * (h.hi[i % 3] - h.lo[i % 3]) - J.head.getComponent(i % 3);
        const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(at, 3)); hg.setIndex(new THREE.BufferAttribute(decode(h.idx, Uint16Array), 1)); hg.computeVertexNormals();
        const fold = new Int8Array(decode(h.relief, Uint8Array).buffer); hg.setAttribute('muscle', new THREE.BufferAttribute(Float32Array.from(fold, (v) => v / 127), 1));
        const locks = new THREE.Mesh(hg, Hoops.toon.paint(new THREE.MeshLambertMaterial({ color: 0x2a2024 }), { deep: 0.35, edge: 0.42, muscle: true, shine: true })); locks.castShadow = true; locks.add(new THREE.Mesh(hg, Hoops.toon.ink(0.8))); bone.head.add(locks);
      }
      if (role % 3 === 2) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.034, 32, 1, true), Hoops.toon.paint(new THREE.MeshLambertMaterial({ color: team ? 0x20262e : 0xffffff, side: THREE.DoubleSide }), {}));
        const k = person.head; band.scale.set(0.083 * k, k, 0.105 * k); band.rotation.x = -0.16;
        band.position.set((person.eye[0][0] + person.eye[1][0]) / 2, person.eye[0][1] + 0.052 * k, person.eye[0][2] - 0.079 * k).sub(J.head); bone.head.add(band);
      }
      const patch = (this.patch = new THREE.Mesh(new THREE.CircleGeometry(0.46, 24), S.patch));
      patch.rotation.x = -Math.PI / 2; patch.visible = false; scene.add(patch, this.root);
    }

    /** Arms and legs hang straight down when every joint rotation is zero, which keeps the animation maths simple. */
    buildSkeleton(J, names) {
      const bone = (this.bone = {}), span = (a, b) => J[a].distanceTo(J[b]), sub = (a, b) => J[a].clone().sub(J[b]);
      for (const n of names.slice(0, 15)) bone[n] = new THREE.Bone();
      this.upperArm = (span('sR', 'eR') + span('sL', 'eL')) / 2; this.foreArm = (span('eR', 'wR') + span('eL', 'wL')) / 2;
      this.thigh = span('hR', 'kR'); this.shin = span('kR', 'fR'); this.ankle = J.fR.y;
      this.root = new THREE.Group(); this.root.rotation.order = 'YXZ'; this.root.add(bone.hips);
      const attach = (child, parent, at) => { bone[parent].add(bone[child]); bone[child].position.copy(at); };
      attach('torso', 'hips', sub('torso', 'hips')); attach('head', 'torso', sub('head', 'torso'));
      for (const s of 'RL') {
        attach(`s${s}`, 'torso', sub(`s${s}`, 'torso')); attach(`e${s}`, `s${s}`, v3(0, -this.upperArm, 0)); attach(`w${s}`, `e${s}`, v3(0, -this.foreArm, 0));
        attach(`h${s}`, 'hips', sub(`h${s}`, 'hips')); attach(`k${s}`, `h${s}`, v3(0, -this.thigh, 0)); attach(`f${s}`, `k${s}`, v3(0, -this.shin, 0));
      }
      const rest = {}, frame = (o, y, x) => { const z = x.clone().cross(y).normalize(); return new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(o); };
      for (const b of ['hips', 'torso', 'head', 'fR', 'fL']) rest[b] = new THREE.Matrix4().setPosition(J[b]);
      for (const s of 'RL') {
        const u = sub(`e${s}`, `s${s}`).normalize(), f = sub(`w${s}`, `e${s}`).normalize(), z = f.clone().addScaledVector(u, -f.dot(u)).normalize(), x = u.clone().negate().cross(z).normalize();
        rest[`s${s}`] = frame(J[`s${s}`], u.clone().negate(), x); rest[`e${s}`] = frame(J[`e${s}`], f.clone().negate(), x); rest[`w${s}`] = frame(J[`w${s}`], f.clone().negate(), x);
        for (const [a, b] of [['h', 'k'], ['k', 'f']]) { const y = sub(a + s, b + s).normalize(); rest[a + s] = frame(J[a + s], y, v3(1, 0, 0).addScaledVector(y, -y.x).normalize()); }
      }
      this.arms = ['R', 'L'].map((s, i) => ({ shoulder: bone[`s${s}`], elbow: bone[`e${s}`], wrist: bone[`w${s}`], side: i ? 1 : -1, y: bone[`s${s}`].position.y }));
      this.legs = ['R', 'L'].map((s) => ({ hip: bone[`h${s}`], knee: bone[`k${s}`], foot: bone[`f${s}`] }));
      Hoops.joints.build(this, J, rest); this.restFrames = rest;
      return new THREE.Skeleton(names.map((n) => bone[n]), names.map((n) => rest[n].clone().invert()));
    }

    /** Decide where the hands should be: [right, left], null for a natural swing. */
    handTargets(engine) {
      const p = this.athlete, a = p.action, b = engine.ball, owner = b.owner === p, at = (x, y, z) => p.local(x, y, z);
      const move = a && MOVES[a.clip || a.type];
      if (move && move.ball) {
        const t = a.type === 'shot' ? this.clip.t : a.t / a.duration, right = t >= move.hands.right[0] && t <= move.hands.right[1], left = t >= move.hands.left[0] && t <= move.hands.left[1];
        const mirror = a.type === 'shot' ? 1 : -a.hand, grip = move.grip ? read(move.grip, t, scratch) : null, set = [null, null];
        const place = (side, x, y, z) => { const at_ = p.local(x, y, z); set[mirror > 0 ? side : 1 - side] = at_; };
        if (owner) {
          // Hands work relative to the ball, in the player's own frame.
          const s = Math.sin(p.yaw + p.turn), c = Math.cos(p.yaw + p.turn), dx = b.x - p.x, dz = b.z - p.z, bx = (dx * c - dz * s) * mirror, bz = dx * s + dz * c;
          if (a.type === 'move') {
            const low = Math.max(b.y + 0.09, 0.62);
            if (right) place(0, bx * mirror, low, bz - 0.02); if (left) place(1, bx * mirror, low, bz - 0.02);
          } else {
            const wide = move.twoHands ? 0.125 : 0.03;
            if (right) place(0, (bx - wide) * mirror, b.y + grip[0], bz + grip[1]);
            if (left) place(1, (bx + (move.twoHands ? 0.125 : 0.12)) * mirror, b.y + (move.twoHands ? grip[0] : -0.01), bz + (move.twoHands ? grip[1] : 0.0));
          }
          return set;
        }
        if (a.type === 'shot') return t < (a.hold ? a.hold - 0.25 : 1.12) ? [at(-0.13, 2.27 + p.height, 0.5), t < 0.8 ? at(0.12, 2.0 + p.height, 0.42) : null] : [null, null]; // hold the follow-through
        if (a.type === 'dunk') { // hang on the rim
          const h = engine.hoop(p.team), s = engine.direction(p.team), rim = (z) => ({ x: h.x - s * 0.21, y: h.y + 0.03, z }), z = clamp(p.z, -0.12, 0.12);
          if (a.t - a.land > 0.46) return [null, null];
          return move.twoHands ? [rim(z + s * 0.14), rim(z - s * 0.14)] : mirror > 0 ? [rim(z), null] : [null, rim(z)];
        }
        if (a.type === 'layup') { set[mirror > 0 ? 0 : 1] = at(-0.13 * mirror, 2.25 + p.height, 0.5); return a.t - a.land < 0.25 ? set : [null, null]; }
      }
      if (a) {
        if (a.type === 'contest') return [at(-0.16, 2.4 + p.height, 0.34), at(0.24, 1.75 + p.height, 0.35)];
        if (a.type === 'rebound') return [at(-0.15, 2.4 + p.height, 0.24), at(0.15, 2.4 + p.height, 0.24)];
        if (a.type === 'steal') return [at(-0.05, 0.95, 0.72), null];
        if (a.type === 'pass') return [at(-0.1, 1.32, 0.62), at(0.1, 1.32, 0.62)];
      }
      if (owner) {
        if (engine.phase === 'dead' || (engine.staged && engine.hold)) return [at(-0.13, 1.16, 0.32), at(0.13, 1.16, 0.32)];
        const top = { x: b.x, y: Math.max(b.y + 0.1, 0.78 - p.crouch * 0.18), z: b.z };
        return p.hand < 0 ? [top, null] : [null, top];
      }
      if (p.reachFor) return [p.reachFor, { x: p.reachFor.x, y: p.reachFor.y - 0.06, z: p.reachFor.z }];
      if (b.state === 'pass' && b.receiver === p && b.t > b.duration * 0.35) return [at(-0.13, 1.25, 0.42), at(0.13, 1.25, 0.42)];
      return [null, null];
    }

    /** The pose is eased from frame to frame, so one invalid number would otherwise stay in it for good. */
    heal() {
      const parts = [this.stride, this.gaze, this.settle, this.clip.t, this.clip.weight, this.landed, this.top, ...this.reach, ...this.goal.flatMap((g) => [g.x, g.y, g.z])];
      if (parts.every(Number.isFinite)) return;
      this.stride = 0; this.gaze = 0; this.settle = 1; this.reach = [0, 0]; this.goal.forEach((g) => g.set(0, 1, 0)); this.clip.name = this.clip.action = null; this.clip.t = this.clip.weight = 0; this.landed = 9; this.top = 0;
      for (const arm of this.arms) { arm.shoulder.quaternion.identity(); arm.elbow.rotation.set(0, 0, 0); arm.wrist.rotation.set(0, 0, 0); }
    }

    update(engine, dt, time) {
      const p = this.athlete;
      if (![p.x, p.z, p.yaw, p.height, p.vx, p.vz].every(Number.isFinite)) return; // keep the last good pose
      this.heal();
      this.root.visible = p.active;
      this.patch.visible = p.active && !!Figure.softPatch;
      if (!p.active) return;
      this.patch.position.set(p.x, 0.012, p.z);
      this.root.position.set(p.x, p.height + (p.perch || 0), p.z); this.root.rotation.y = p.yaw + p.turn;
      if (p.pose) this.showcase(engine, dt, time); else { this.stood = false; this.gesture = null; this.animate(engine, dt, time); }
      this.blendFrom(dt);
      if (!this.palms) Hoops.joints.soften(this, dt); // the model with fingers does this after its wrists
    }

    /** Everything that happens in play, worked out from the simulated athlete. */
    animate(engine, dt, time) {
      const p = this.athlete;
      const bone = this.bone, a = p.action, speed = p.speed, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw), crouch = p.crouch * 0.5, air = clamp(p.height * 3, 0, 1);
      const forward = speed > 0.1 ? (p.vx * sin + p.vz * cos) / speed : 1, sideways = speed > 0.1 ? (p.vx * cos - p.vz * sin) / speed : 0;
      // Match step length to ground speed so the feet do not skate.
      const length = 0.9 + 0.36 * speed, swing = clamp(speed / 0.6, 0, 1) * Math.min(0.82, length / 3.7), run = clamp(speed / 5.5, 0, 1);
      this.stride += ((dt * TAU * speed) / length) * (forward < -0.25 ? -1 : 1);
      this.settle += ((speed < 0.5 && !air ? 1 : 0) - this.settle) * ease(dt, 9);
      const rest = this.settle, handling = engine.ball.owner === p && !a, together = a && (a.type === 'contest' || a.type === 'rebound');
      const w = this.advanceClip(engine, dt), body = w > 0.001 ? MOVES[this.clip.name].body : null, flip = this.clip.mirror < 0;
      const ch = (name, base, sign = 1) => (body && body[name] ? base + (read(body[name], this.clip.t, one)[0] * sign - base) * w : base);
      const squat = this.land(p, dt);
      let hipHeight = 0;
      const ready = (this.ready = (this.ready || 0) + ((handling && rest > 0.5 && !(engine.staged && engine.hold) && engine.phase !== 'dead' ? 1 : 0) - (this.ready || 0)) * ease(dt, 7)); // low and wide while dribbling on the spot
      this.legs.forEach((leg, i) => {
        const out = i ? 1 : -1, phase = this.stride + i * Math.PI, s = Math.sin(phase), lift = Math.max(0, Math.cos(phase)), fore = Math.abs(forward);
        // At rest one foot is a little ahead and the knees are soft.
        let hip = -s * swing * fore - crouch - 0.04 - rest * (i ? 0.2 : -0.02), knee = lift * swing * (0.55 + 1.1 * run) + swing * 0.22 + crouch * 1.9 + 0.08 + rest * (i ? 0.22 : 0.08);
        const airHip = together ? (i ? -0.16 : -0.02) : i ? -0.7 : 0.1, airKnee = together ? (i ? 0.5 : 0.34) : i ? 1.1 : 0.45;
        hip += (airHip - hip) * air * 0.85; knee += (airKnee - knee) * air * 0.85;
        hip -= ready * (i ? 0.44 : 0.3); knee += ready * 0.68;
        const side = flip ? !i : i; // which leg of the move this one plays
        hip = ch(side ? 'hipL' : 'hipR', hip) - squat * 0.66; knee = ch(side ? 'kneeL' : 'kneeR', knee) + squat * 1.25;
        const wide = ch('spread', p.guard * 0.2 + crouch * 0.12 + rest * 0.055 + ready * 0.13) + squat * 0.08;
        leg.hip.rotation.set(hip, rest * out * 0.22 * (1 - w), out * wide + s * swing * 0.42 * sideways * out * (1 - w));
        leg.knee.rotation.x = knee;
        // On the floor the sole stays flat; in the air the toes hang.
        leg.foot.rotation.set(-(hip + knee) * (1 - air) * (0.75 + 0.2 * w) + air * 0.62, 0, -leg.hip.rotation.z * (1 - air) * 0.8);
        hipHeight = Math.max(hipHeight, (this.thigh * Math.cos(hip) + this.shin * Math.cos(hip + knee)) * Math.cos(leg.hip.rotation.z));
      });
      // Off the floor the hips follow the jump and the legs move beneath them; on it, the lower foot carries the weight.
      const flight = clamp(p.height * 6, 0, 1), tall = (this.thigh + this.shin) * 0.975;
      bone.hips.position.set(0, hipHeight + (tall - hipHeight) * flight + this.ankle, 0); bone.hips.rotation.set(0, 0, 0);
      const lean = run * 0.24 * Math.max(0, forward) + crouch * 0.7 + p.guard * 0.08 + (handling ? 0.1 * (1 - run) : 0) + ready * 0.2 - (together ? 0.07 * air : 0);
      const pitch = ch('pitch', lean) + squat * 0.34, yaw = ch('yaw', Math.sin(this.stride) * swing * 0.18, flip ? -1 : 1), roll = ch('roll', 0, flip ? -1 : 1);
      // The spine shares the bend with the hips, so the back curves instead of tipping like a board.
      bone.hips.rotation.set(pitch * 0.22 * (1 - flight * 0.5), yaw * 0.25, roll * 0.3);
      this.legs.forEach((leg) => { leg.hip.rotation.x -= bone.hips.rotation.x; });
      bone.torso.rotation.set(pitch * 0.82, yaw * 0.8, roll * 0.75);
      // Eyes on the ball, within the range a neck allows.
      const b = engine.ball, toBall = b.owner === p ? 0 : Math.atan2(b.x - p.x, b.z - p.z) - p.yaw, turn = Math.atan2(Math.sin(toBall), Math.cos(toBall));
      this.gaze += ((Math.abs(turn) > 2.3 ? 0 : clamp(turn, -0.9, 0.9)) - this.gaze) * ease(dt, 6);
      bone.head.rotation.set(ch('head', -lean * 0.75), this.gaze * (1 - w) - yaw * 0.6 * w, -roll * 0.5 * w);
      const targets = this.handTargets(engine);
      Hoops.joints.remember(this);
      this.poseArms(targets, p, swing * (1 - p.guard * 0.75), run, time, dt);
      if (ready > 0.02) { const arm = this.arms[p.hand < 0 ? 1 : 0], m = ready * (1 - this.reach[p.hand < 0 ? 1 : 0]); arm.shoulder.quaternion.slerp(q1.setFromEuler(euler.set(-0.62, 0, arm.side * 0.42)), m); arm.elbow.rotation.x += (-1.2 - arm.elbow.rotation.x) * m; } // the free arm guards the ball
      Hoops.joints.follow(this, dt);
      if (b.owner === p && a && MOVES[a.clip || a.type] && a.type !== 'move') this.gripBall(b, targets);
      if (this.clip.name === 'stumble' && w > 0.05) this.arms.forEach((arm) => { arm.shoulder.quaternion.slerp(q1.setFromEuler(euler.set(-0.5, 0, arm.side * 1.25)), w); arm.elbow.rotation.x += (-0.5 - arm.elbow.rotation.x) * w; });
    }

    /** Follow the engine's action through its move, and return how strongly the move shapes the body (0..1). */
    advanceClip(engine, dt) {
      const p = this.athlete, a = p.action, c = this.clip, tripped = p.stun > 0 && p.stumble !== undefined && engine.time - p.stumble < 0.9;
      const name = tripped ? 'stumble' : a && MOVES[a.clip || a.type] ? a.clip || a.type : null;
      if (name && (c.action !== a || (tripped && c.name !== 'stumble'))) { c.action = a; c.name = name; c.t = 0; c.mirror = a && a.type !== 'shot' && a.hand ? -a.hand : 1; if (tripped) c.mirror = 1; }
      let goal = 0;
      if (tripped) { c.t = engine.time - p.stumble; goal = 1; } else if (name && a.type === 'shot') {
        // The wrist waits for the release, however early or late it comes.
        c.t = a.released ? Math.max(IDEAL, c.t) + dt : Math.min(a.t, IDEAL - 0.01); goal = 1;
      } else if (name && a.type === 'move') { c.t = a.t / a.duration; goal = c.t < 0.86 ? 1 : 0.4; } else if (name) {
        if (a.released && a.type === 'dunk') { c.name = 'hang'; c.t = a.t - a.land; goal = c.t < 0.5 ? 1 : 0.3; } else { c.t = Math.min(1, a.t / a.duration); goal = clamp((c.t - 0.1) / 0.2, 0, 1); } // the first steps are ordinary running
      } else if (c.name === 'shot' && c.t < 1.05 && p.speed < 1.6) { c.t += dt; goal = 1; c.action = null; } // admire it for a moment
      else c.action = null;
      c.weight += (goal - c.weight) * ease(dt, goal > c.weight ? 22 : 10);
      if (!c.name) c.weight = 0;
      return c.weight;
    }

    /** At full stretch the arm may fall a little short of the planned path, so the drawn ball is brought to the palm. */
    gripBall(b, targets) {
      const both = targets[0] && targets[1] && MOVES[this.athlete.action.clip]?.twoHands, arm = this.arms[targets[0] ? 0 : 1];
      if (!targets[0] && !targets[1]) return;
      const palm = (which, out) => { which.wrist.updateWorldMatrix(true, false); return out.set(0, -0.09, 0).applyMatrix4(which.wrist.matrixWorld); };
      palm(arm, aim);
      if (both) aim.add(palm(this.arms[1], spare)).multiplyScalar(0.5);
      spare.set(b.x, b.y, b.z).sub(aim);
      const gap = spare.length(), hold = both ? 0.09 : 0.145;
      if (gap > hold) spare.multiplyScalar(hold / gap);
      const n = b.nudge || (b.nudge = { x: 0, y: 0, z: 0 });
      n.x = aim.x + spare.x - b.x; n.y = aim.y + spare.y - b.y; n.z = aim.z + spare.z - b.z; b.nudged = true;
    }

    /** Knees give when a jump comes down: quick to bend, slower to straighten. */
    land(p, dt) {
      if (p.height > 0.05) { this.top = Math.max(this.top, p.height); this.landed = 9; return 0; }
      if (this.top > 0.18) { this.landed = 0; this.drop = clamp(this.top / 0.9, 0.35, 1); }
      this.top = 0; this.landed += dt;
      return this.landed > 1 ? 0 : this.drop * (this.landed < 0.08 ? this.landed / 0.08 : Math.exp(-(this.landed - 0.08) * 7.5));
    }

    /**
     * Stances for the menus. The feet are fixed to the floor and solved backwards from there, so weight can shift without
     * sliding. Changing p.pose blends from one stance to the next; act() plays a gesture on top.
     */
    showcase(engine, dt, time) {
      const p = this.athlete, b = engine.ball, bone = this.bone, stances = this.stances || STANCES, goal = stances[p.pose] || stances.hip, breath = Math.sin(time * 1.7), slow = Math.sin(time * 0.55), drift = Math.sin(time * 0.23 + 1.3);
      const fresh = !this.now || this.stood === false;
      if (fresh) { this.now = structuredClone(goal); this.hand = [goal.hands[0] ? 1 : 0, goal.hands[1] ? 1 : 0]; this.stood = true; }
      const n = this.now, k = ease(dt, 6.5);
      for (const key of ['hips', 'turn', 'right', 'left', 'torso', 'head', 'armR', 'armL']) goal[key].forEach((v, q) => { n[key][q] += (v - n[key][q]) * k; });

      const g = this.gesture; let act = null, u = 0, w = 0;
      if (g && (g.t += dt) < this.gestures[g.name].time) { act = this.gestures[g.name]; u = g.t; w = smooth(u / 0.45) * smooth((act.time - u) / 0.45); } else this.gesture = null;
      const add = (part, q) => (act && act[part] ? (typeof act[part] === 'function' ? act[part](u)[q] : act[part][q]) * w : 0);

      const full = this.thigh + this.shin;
      bone.hips.position.set(n.hips[0] + slow * 0.012 + add('hips', 0), this.ankle + full * n.hips[1] + breath * 0.002 + add('hips', 1), n.hips[2] + add('hips', 2));
      bone.hips.rotation.set(n.turn[0] + add('turn', 0), n.turn[1] + 0.04 * drift + add('turn', 1), n.turn[2] - slow * 0.012 + add('turn', 2));
      if (goal.air) this.air = goal.air; const off = goal.air ? 1 : 0; this.airborne = fresh ? off : this.airborne + (off - this.airborne) * ease(dt, 4.5);
      this.plant(0, ...n.right, this.airborne); this.plant(1, ...n.left, this.airborne);
      bone.torso.rotation.set(n.torso[0] + breath * 0.012 + add('torso', 0), n.torso[1] - 0.03 * drift + add('torso', 1), n.torso[2] + slow * 0.014 + add('torso', 2));

      // He looks at the visitor, and glances away for a moment now and then.
      const body = p.yaw + p.turn + bone.hips.rotation.y + bone.torso.rotation.y, eye = p.eye; let yaw = 0, pitch = 0;
      if (eye && !goal.bowed) {
        const beat = (time * 0.13) % 1, away = act ? 0 : smooth((beat - 0.8) / 0.04) * smooth((0.96 - beat) / 0.04) * (Math.floor(time * 0.13) % 2 ? 0.55 : -0.5);
        const to = Math.atan2(eye.x - p.x, eye.z - p.z) - body; yaw = clamp(Math.atan2(Math.sin(to), Math.cos(to)), -1.2, 1.2) + away;
        pitch = clamp(-Math.atan2(eye.y - 1.75 - (p.perch || 0), Math.hypot(eye.x - p.x, eye.z - p.z)), -0.3, 0.3) * 0.5;
      }
      this.gaze += (yaw - this.gaze) * ease(dt, 5); this.nod += (pitch - this.nod) * ease(dt, 5);
      bone.head.rotation.set(n.head[0] + this.nod - bone.torso.rotation.x - breath * 0.006 + add('head', 0), this.gaze + add('head', 1), n.head[2] - bone.torso.rotation.z * 0.6 + add('head', 2));

      // Ball: on the hip bone, or wherever a gesture takes it.
      bone.hips.updateWorldMatrix(true, false);
      const inHips = (v, out) => out.set(...v).applyMatrix4(bone.hips.matrixWorld), held = b.owner === p, hands = goal.hands.map((h) => h && (h.length ? inHips(h, v3()) : null));
      if (held) {
        inHips(goal.ball || this.hipBall, aim); b.twist = (b.twist || 0) * Math.exp(-dt * 4);
        if (act && act.ball) {
          const [bx, by, bz, under] = act.ball(u), to = p.local(bx, by + (p.perch || 0) - (goal.seated ? 0.42 : 0), bz), m = smooth(u / 0.55) * smooth((act.time - u) / 0.55);
          aim.lerp(spare.set(to.x, to.y, to.z), m); if (act.spins) b.twist = -Math.max(0, u - 0.5) * 13;
          hands[0].lerp(spare.set(aim.x, aim.y - under, aim.z), m);
        }
        b.x = aim.x; b.y = aim.y; b.z = aim.z; b.spin = 0.5;
      }
      if (act && act.hand) { const side = act.side || 0, at = p.local(...act.hand(u)); hands[side] = v3(at.x, at.y, at.z); }

      bone.torso.updateWorldMatrix(true, false);
      this.arms.forEach((arm, i) => {
        const free = i ? n.armL : n.armR, extra = i ? 'freeL' : 'freeR';
        arm.shoulder.quaternion.setFromEuler(euler.set(free[0] + breath * 0.012 + add(extra, 0), free[1], free[2] + add(extra, 2)));
        this.girdle(arm, i, spare.copy(DOWN).applyQuaternion(arm.shoulder.quaternion), 1);
        arm.elbow.rotation.x = free[3] + add(extra, 3); arm.wrist.rotation.x = -0.12;
        this.hand[i] += ((hands[i] ? 1 : 0) - this.hand[i]) * ease(dt, 9);
        if (hands[i]) { if (this.hand[i] < 0.12) this.goal[i].copy(hands[i]); else this.goal[i].lerp(hands[i], ease(dt, 26)); }
        if (this.hand[i] < 0.01) return;
        this.girdle(arm, i, this.bone.torso.worldToLocal(spare.copy(this.goal[i])).sub(this.joints[i].home).normalize(), this.hand[i]);
        const lift = act && act.hand && (act.side || 0) === i ? w : 0, bend = this.aimArm(arm, this.goal[i], (goal.poles[i] || 0) * arm.side * (1 - lift));
        arm.shoulder.quaternion.slerp(q1, this.hand[i]); arm.elbow.rotation.x += (-bend - arm.elbow.rotation.x) * this.hand[i];
        arm.wrist.rotation.x += this.hand[i] * (held && i === 0 && !lift ? -0.25 * (1 - (act && act.ball ? w : 0)) : goal.wrists ? goal.wrists[i] * (1 - lift) : 0);
      });
      this.reach = [this.hand[0], this.hand[1]]; // so that play can take over from here
    }
    /** Plays a gesture of GESTURES once, unless one is still going on. */
    act(name) { if (!this.gesture) this.gesture = { name, t: 0 }; }

    /** Collarbone and shoulder blade follow an arm that points along `to`. */
    girdle(arm, i, to, k) { Hoops.joints.carry(this.joints[i], to, lifted); if (k >= 1) arm.shoulder.position.copy(lifted); else arm.shoulder.position.lerp(lifted, k); }
    /** Two-bone arm: leaves the shoulder turn in q1 and returns the bend of the elbow. `pole` swings the elbow out around the line to the hand. */
    aimArm(arm, at, pole = 0) {
      const upper = this.upperArm, lower = this.foreArm + 0.085, to = this.bone.torso.worldToLocal(aim.copy(at)).sub(arm.shoulder.position), reach = clamp(to.length(), 0.12, upper + lower - 0.01);
      to.normalize();
      const lead = Math.acos(clamp((upper * upper + reach * reach - lower * lower) / (2 * upper * reach), -1, 1)), bend = Math.PI - Math.acos(clamp((upper * upper + lower * lower - reach * reach) / (2 * upper * lower), -1, 1));
      Hoops.joints.point(to, q1); if (pole) q1.premultiply(q2.setFromAxisAngle(to, pole));
      q1.multiply(q2.setFromAxisAngle(X, lead));
      return bend;
    }

    /** Eases over the change between a stance and normal movement, which are worked out in different ways. */
    blendFrom(dt) {
      const bones = this.blendBones || (this.blendBones = Object.values(this.bone)), p = this.athlete;
      if (!this.last) this.last = bones.map((x) => ({ q: x.quaternion.clone(), p: x.position.clone() }));
      const kind = p.pose ? 1 : 0, jumped = Math.hypot(p.x - this.lastX, p.z - this.lastZ) > 0.6;
      if (kind !== this.kind) { this.mix = this.kind === undefined || jumped ? 0 : 1; this.from = this.last.map((x) => ({ q: x.q.clone(), p: x.p.clone() })); this.kind = kind; }
      if (jumped) this.mix = 0;
      if (this.mix > 0) { this.mix = Math.max(0, this.mix - dt / 0.32); const m = smooth(this.mix); bones.forEach((x, i) => { x.quaternion.slerp(this.from[i].q, m); x.position.lerp(this.from[i].p, m); }); }
      bones.forEach((x, i) => { this.last[i].q.copy(x.quaternion); this.last[i].p.copy(x.position); }); this.lastX = p.x; this.lastZ = p.z;
    }

    /** Put a foot at (x, z) in the player's frame, turned by `yaw`, and bend the leg to reach it. */
    plant(i, x, z, yaw, air = 0) {
      const leg = this.legs[i], hips = this.bone.hips;
      q1.copy(hips.quaternion).invert();
      aim.set(x, this.ankle + (air ? this.air[i] * air : 0), z).sub(hips.position).applyQuaternion(q1).sub(leg.hip.position);
      const reach = Math.min(aim.length(), this.thigh + this.shin - 0.002), a = this.thigh, c = this.shin;
      aim.normalize();
      const lead = Math.acos(clamp((a * a + reach * reach - c * c) / (2 * a * reach), -1, 1)), bend = Math.PI - Math.acos(clamp((a * a + c * c - reach * reach) / (2 * a * c), -1, 1));
      // Turn the whole leg out with the foot, so the knee points over the toes.
      leg.hip.quaternion.setFromUnitVectors(DOWN, aim).multiply(q2.setFromEuler(euler.set(0, -yaw * 0.8, 0))).multiply(q2.setFromAxisAngle(X, -lead));
      leg.knee.rotation.x = bend;
      // Sole flat on the floor whatever the leg does.
      q2.setFromEuler(euler.set(bend, 0, 0));
      leg.foot.quaternion.copy(hips.quaternion).multiply(leg.hip.quaternion).multiply(q2).invert().multiply(q2.setFromEuler(euler.set(0, -yaw, 0)));
      if (air) leg.foot.quaternion.multiply(q2.setFromEuler(euler.set(0.95 * air, 0, 0))); // toes hang
    }

    poseArms(targets, p, swing, run, time, dt) {
      let placed = false;
      this.arms.forEach((arm, i) => {
        const target = targets[i], blend = (this.reach[i] += ((target ? 1 : 0) - this.reach[i]) * ease(dt, 18));
        if (target) { spare.set(target.x, target.y, target.z); if (blend < 0.15) this.goal[i].copy(spare); else this.goal[i].lerp(spare, ease(dt, 60)); }
        const phase = this.stride + (i ? 0 : Math.PI), breath = Math.sin(time * 2 + p.role) * 0.03, guard = p.guard;
        // Natural swing; in a defensive stance the elbows drop and the hands come up and out.
        arm.shoulder.quaternion.setFromEuler(euler.set(-Math.sin(phase) * swing * 0.95 - guard * (i ? 0.62 : 0.4) + breath + 0.06, 0, arm.side * (0.15 + guard * 0.62)));
        arm.elbow.rotation.x = -0.25 - run * 1.15 * (1 - guard) - guard * (i ? 1.0 : 0.75);
        arm.wrist.rotation.x = -0.1; this.girdle(arm, i, spare.copy(DOWN).applyQuaternion(arm.shoulder.quaternion), 1);
        if (blend < 0.02) return;
        if (!placed) { this.bone.torso.updateWorldMatrix(true, false); placed = true; }
        this.girdle(arm, i, this.bone.torso.worldToLocal(spare.copy(this.goal[i])).sub(this.joints[i].home).normalize(), blend);
        const bend = this.aimArm(arm, this.goal[i]);
        arm.shoulder.quaternion.slerp(q1, blend); arm.elbow.rotation.x += (-bend - arm.elbow.rotation.x) * blend;
        const c = this.clip, body = c.weight > 0.3 && c.name ? MOVES[c.name].body : null, track = body && body[(c.mirror < 0 ? !i : i) ? 'wristL' : 'wristR'];
        arm.wrist.rotation.x += blend * (track ? read(track, c.t, one)[0] : p.action ? 0.35 : -0.2);
      });
    }
  }
  /** Set by Arena.setQuality('low'): draw a soft patch under each player instead of real shadows. */
  Figure.softPatch = false;
  Object.assign(Figure, { STANCES, GESTURES, getShared, decode, tailor, toLinear }); // for js/hero.js
  Hoops.Figure = Figure;
})(window.Hoops);
