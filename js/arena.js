/** Builds the static arena: floor, hoops, stands, crowd, boards and lighting. */
(function (Hoops) {
  'use strict';
  const { COURT, PALETTE } = Hoops;
  const DISPLAY = '"Barlow Condensed","Arial Narrow",sans-serif';

  /** Canvas texture that can be redrawn, for instance once web fonts arrive. */
  Hoops.canvasTexture = function (width, height, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.redraw = () => {
      const g = canvas.getContext('2d');
      g.clearRect(0, 0, width, height);
      draw(g, width, height);
      texture.needsUpdate = true;
    };
    texture.redraw();
    return texture;
  };

  /** The basketball, with its seams drawn on. */
  Hoops.createBall = function () {
    const map = Hoops.canvasTexture(512, 256, (g, w, h) => {
      g.fillStyle = '#ef7d2e'; g.fillRect(0, 0, w, h);
      
      g.strokeStyle = '#21140d'; g.lineWidth = 9;
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2);
      for (const x of [0, w / 2, w]) { g.moveTo(x, 0); g.lineTo(x, h); }
      for (const x of [w / 4, (w * 3) / 4]) for (const s of [-1, 1]) { g.moveTo(x + s * 52, 0); g.bezierCurveTo(x + s * 4, h * 0.3, x + s * 4, h * 0.7, x + s * 52, h); }
      g.stroke();
    });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.123, 24, 16), Hoops.toon.paint(new THREE.MeshLambertMaterial({ map }), { edge: 0.42 }));
    ball.castShadow = true; ball.add(new THREE.Mesh(ball.geometry, Hoops.toon.ink(1)));
    return ball;
  };

  Hoops.displayFont = (px, weight = 700) => `${weight} ${px}px ${DISPLAY}`;

  function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

  function drawFloor(g, w, h) {
    const M = 64, r = seeded(7), X = (x) => w / 2 + x * M, Z = (z) => h / 2 + z * M;
    const [hue, saturation, lightness] = PALETTE.wood;
    g.fillStyle = `hsl(${hue} ${saturation}% ${lightness}%)`; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6) for (let x = -r() * 160; x < w;) {
      const length = 90 + r() * 170;
      g.fillStyle = `hsl(${hue - 2 + r() * 4} ${saturation - 4 + r() * 9}% ${lightness - 1.5 + r() * 4}%)`;
      g.fillRect(x, y, length - 1, 5.4); x += length;
    }
    g.fillStyle = PALETTE.apron;
    g.beginPath(); g.rect(0, 0, w, h); g.rect(X(-14), Z(-7.5), 28 * M, 15 * M); g.fill('evenodd');
    g.fillStyle = PALETTE.paint;
    for (const d of [-1, 1]) { const a = X(d * 14), b = X(d * 8.2); g.fillRect(Math.min(a, b), Z(-2.45), Math.abs(a - b), 4.9 * M); }
    g.strokeStyle = PALETTE.line; g.lineWidth = 4;
    g.strokeRect(X(-14), Z(-7.5), 28 * M, 15 * M);
    g.beginPath(); g.moveTo(X(0), Z(-7.5)); g.lineTo(X(0), Z(7.5)); g.stroke();
    for (const d of [-1, 1]) {
      const base = X(d * 14), key = X(d * 8.2), hoop = X(d * COURT.hoopX);
      g.strokeRect(Math.min(base, key), Z(-2.45), Math.abs(base - key), 4.9 * M);
      g.beginPath(); g.arc(key, Z(0), 1.8 * M, 0, 7); g.stroke();
      g.beginPath(); g.arc(hoop, Z(0), 1.25 * M, d > 0 ? Math.PI / 2 : -Math.PI / 2, d > 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke();
      const angle = Math.asin(COURT.cornerThree / COURT.threePoint), cx = COURT.threePoint * Math.cos(angle);
      g.beginPath(); g.moveTo(base, Z(-COURT.cornerThree)); g.lineTo(X(d * (COURT.hoopX - cx)), Z(-COURT.cornerThree));
      if (d > 0) g.arc(hoop, Z(0), COURT.threePoint * M, Math.PI + angle, Math.PI - angle, true); else g.arc(hoop, Z(0), COURT.threePoint * M, -angle, angle);
      g.lineTo(base, Z(COURT.cornerThree)); g.stroke();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,.88)'; g.font = Hoops.displayFont(74, 600);
    g.fillText(Hoops.DATA.game.courtText || '', X(0), Z(8.5));
  }

  function buildHoop(d, lambert) {
    const g = new THREE.Group(), steel = lambert('steel'), pad = lambert('pad'), orange = Hoops.toon.paint(new THREE.MeshLambertMaterial({ color: 0xf0601c }), { rim: 0 });
    const box = (w, h, l, x, y, z, m, shadow = true) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); b.position.set(x, y, z); b.castShadow = shadow; g.add(b); return b; };
    box(1.5, 0.9, 1.3, 3.2, 0.45, 0, pad); box(0.26, 3.2, 0.26, 2.9, 2, 0, steel);
    box(2.7, 0.18, 0.18, 1.6, 3.45, 0, steel).rotation.z = 0.06;
    const white = new THREE.MeshBasicMaterial({ color: 0xf4f6f8 });
    const frame = (w, h, y) => { for (const [a, b, c, e] of [[w, 0.045, 0, h / 2], [w, 0.045, 0, -h / 2], [0.045, h, w / 2, 0], [0.045, h, -w / 2, 0]]) box(0.06, b, a, 0.4, y + e, c, white, false); };
    frame(1.8, 1.07, 3.43); frame(0.59, 0.45, 3.32);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.07, 1.8), new THREE.MeshLambertMaterial({ color: 0xdfe8f2, transparent: true, opacity: 0.26 }));
    glass.position.set(0.4, 3.43, 0); g.add(glass);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.018, 8, 32), orange);
    rim.rotation.x = Math.PI / 2; rim.position.y = COURT.rimHeight; rim.castShadow = true; g.add(rim);
    box(0.2, 0.05, 0.16, 0.3, COURT.rimHeight, 0, orange);
    const points = [], N = 12, L = 5;
    const at = (i, l) => { const a = ((i + (l % 2) * 0.5) / N) * Math.PI * 2, r = 0.23 - 0.095 * (l / L) ** 0.7; return [Math.cos(a) * r, -l * 0.1, Math.sin(a) * r]; };
    for (let l = 0; l < L; l++) for (let i = 0; i < N; i++) points.push(...at(i, l), ...at(i, l + 1), ...at(i, l), ...at(i + (l % 2 ? 1 : -1), l + 1));
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const net = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xffffff }));
    net.position.y = COURT.rimHeight; g.add(net);
    g.scale.x = d; g.position.x = d * COURT.hoopX;
    return { group: g, net, swing: 0, glow: [white, net.material] };
  }

  const CROWD_VERTEX = `
    attribute vec3 seat, look; uniform float time, hype; varying vec2 vUv; varying float vDepth, vShade, vRow;
    void main() {
      float up = step(1. - hype * 1.15, look.y * .8 + .12);
      float clap = step(.62, fract(look.z * 7. + time * .045 * (1. + look.y))) * step(.5, fract(time * (2.4 + look.z) + look.y));
      float frame = look.x * 3. + (up > .5 ? 2. : clap);
      vRow = uv.y; vUv = vec2((mod(frame, 12.) + uv.x) / 12., 1. - (floor(frame / 12.) + 1. - uv.y) / 6.);
      vec3 right = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0])); float size = .94 + look.z * .1; vec3 p = seat;
      p.y += up * abs(sin(time * (6. + look.z * 2.) + look.y * 6.3)) * .12 * hype + sin(time * (.7 + look.z) + look.y * 6.) * .012 + position.y * size;
      p += right * (position.x + sin(time * (.5 + look.y * .6) + look.z * 6.3) * .03 * position.y) * size;
      vec4 v = viewMatrix * vec4(p, 1.); vDepth = -v.z; vShade = .78 + .22 * look.y; gl_Position = projectionMatrix * v;
    }`;
  const CROWD_FRAGMENT = `
    uniform sampler2D map; uniform vec3 fogColor; uniform float level; varying vec2 vUv; varying float vDepth, vShade, vRow;
    void main() {
      vec4 c = texture2D(map, vUv); if (c.a < .5 || vRow > .955) discard;
      float l = dot(c.rgb, vec3(.35, .5, .15)); l = l > .16 ? .30 : l > .045 ? .13 : .05; c.rgb = mix(vec3(l), c.rgb * l / max(dot(c.rgb, vec3(.35, .5, .15)), .02), .45);
      gl_FragColor = vec4(mix(c.rgb * vShade * .62 * level, fogColor, smoothstep(20., 54., vDepth)), 1.);
      #include <colorspace_fragment>
    }`;

  // The beam is brightest through its middle and vanishes at the rim, so it has no visible edge.
  const BEAM_VERTEX = `
    varying float vThick, vUp;
    void main() {
      vec4 v = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal);
      vThick = max(0., dot(n, normalize(-v.xyz))); vUp = uv.y; gl_Position = projectionMatrix * v;
    }`;
  const BEAM_FRAGMENT = `
    uniform float strength; varying float vThick, vUp;
    void main() { gl_FragColor = vec4(vec3(1., .94, .84) * strength * pow(vThick, 2.5) * smoothstep(.05, .8, vUp), 1.); }`;

  class Arena {
    constructor(scene, { lowPower = false, onLoad } = {}) {
      this.scene = scene;
      this.tinted = []; // [colour, name in the palette], for repaint()
      const tint = (colour, name) => { this.tinted.push([colour, name]); return colour.set(PALETTE[name]); };
      const lambert = (name) => { const m = Hoops.toon.paint(new THREE.MeshLambertMaterial(), { rim: 0, deep: 0.5 }); tint(m.color, name); return m; };
      scene.background = tint(new THREE.Color(), 'arena');
      scene.fog = new THREE.Fog(0, 24, 54); tint(scene.fog.color, 'arena');
      this.sky = new THREE.HemisphereLight(0xf1f5fb, 0xb08c66, 1.9); scene.add(this.sky);
      this.lowPower = lowPower; this.glow = []; // self-lit materials that must dim with the house lights
      const sun = (this.sun = new THREE.DirectionalLight(0xfff6ea, 2.5));
      sun.position.set(-9, 14, 12); sun.castShadow = true;
      sun.shadow.mapSize.setScalar(lowPower ? 1024 : 2048);
      Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 12, bottom: -12, near: 4, far: 40 });
      sun.shadow.radius = 1; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
      scene.add(sun);
      this.buildSpot();

      this.floorTexture = Hoops.canvasTexture(2048, 1216, drawFloor);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(32, 19), Hoops.toon.paint(new THREE.MeshLambertMaterial({ map: this.floorTexture }), { rim: 0, deep: 0.5, edge: 0.2 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
      // The logo has its own sheet, sharp enough for the close view on the title screen. It is longer than wide to look round from the side.
      this.logoTexture = Hoops.canvasTexture(1024, 1536, (g, w, h) => Hoops.paintLogo(g, w / 2, h / 2, w - 8, h - 12, Hoops.TEAMS[0].logo));
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 6.2), Hoops.toon.paint(new THREE.MeshLambertMaterial({ map: this.logoTexture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { rim: 0, deep: 0.5, edge: 0.2 }));
      logo.rotation.x = -Math.PI / 2; logo.position.y = 0.002; logo.receiveShadow = true; logo.renderOrder = -1; scene.add(logo);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 90), lambert('ground'));
      ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; scene.add(ground);

      this.buildStands(lambert('stand'), onLoad);
      this.buildBoards(lambert('stand'));
      this.hoops = { '-1': buildHoop(-1, lambert), 1: buildHoop(1, lambert) };
      scene.add(this.hoops[-1].group, this.hoops[1].group);
      for (const d of [-1, 1]) this.hoops[d].glow.forEach((m) => this.dims(m));
      this.setLight(1);
    }

    /** One theatre spot with a faint visible beam. Always in the scene, so using it never recompiles shaders. */
    buildSpot() {
      const spot = (this.spot = new THREE.SpotLight(0xfff4e2, 0, 0, 0.24, 0.55, 0));
      spot.castShadow = true; spot.shadow.mapSize.setScalar(1024); spot.shadow.bias = -0.0008; spot.shadow.normalBias = 0.02;
      spot.shadow.camera.near = 4; spot.shadow.camera.far = 16; spot.shadow.autoUpdate = false;
      this.scene.add(spot, spot.target);
      const cone = new THREE.CylinderGeometry(0.3, 2.3, 10.5, 48, 1, true).translate(0, 5.25, 0);
      this.beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({ uniforms: { strength: { value: 0 } }, vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.beam.visible = false; this.scene.add(this.beam);
      this.aimSpot(0, 0);
    }

    aimSpot(x, z) {
      this.spot.position.set(x + 1.6, 10, z + 5.2); this.spot.target.position.set(x, 0.9, z); this.beam.position.set(x, 0, z);
    }

    /**
     * House lights, 0 (dark) to 1 (match lighting), and the spot, 0 to 1.
     * `crowd` lets the stands come up later than the floor.
     */
    setLight(level, spot = 0, crowd = level) {
      this.level = level;
      Hoops.toon.light(level, spot);
      this.sky.intensity = 0.05 + 1.85 * level; this.sun.intensity = 2.5 * level;
      this.crowd.level.value = 0.025 + 0.975 * crowd;
      for (const { material, colour } of this.glow) material.color.copy(colour).multiplyScalar(0.1 + 0.9 * level);
      this.spot.intensity = spot * 5; this.spot.shadow.autoUpdate = spot > 0.01;
      this.beam.visible = spot > 0.01; this.beam.material.uniforms.strength.value = spot * 0.16 * (1 - 0.75 * level);
    }

    /** 'high' has real shadows. 'low' swaps them for a soft patch under each player. */
    setQuality(quality) {
      const high = quality !== 'low', size = this.lowPower ? 1024 : 2048;
      this.sun.castShadow = this.spot.castShadow = high;
      Hoops.Figure.softPatch = !high;
      if (this.sun.shadow.mapSize.x !== size && this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
      this.sun.shadow.mapSize.setScalar(size);
    }

    /** Register a self-lit material so that it follows the house lights. */
    dims(material) { this.glow.push({ material, colour: material.color.clone() }); }

    buildStands(material, onLoad) {
      const seats = [];
      const row = (x, y, z, length, side) => {
        const step = new THREE.Mesh(new THREE.BoxGeometry(side ? 1 : length, y + 0.5, side ? length : 1), material);
        step.position.set(x, (y + 0.5) / 2 - 0.3, z); this.scene.add(step);
        for (let i = -length / 2 + 0.4; i < length / 2 - 0.2; i += 0.6) if (Math.random() > 0.05) seats.push([side ? x : x + i, y + 0.2, side ? z + i : z]);
      };
      for (let r = 0; r < 13; r++) row(0, r * 0.55, -11.2 - r * 0.95, 40 + r, false);
      for (const d of [-1, 1]) for (let r = 0; r < 10; r++) row(d * (18.4 + r * 0.95), r * 0.55, -1.5, 19, true);

      const plane = new THREE.PlaneGeometry(1.104, 2.3).translate(0, 1.15, 0), g = new THREE.InstancedBufferGeometry();
      g.index = plane.index; g.attributes.position = plane.attributes.position; g.attributes.uv = plane.attributes.uv;
      let last = -1;
      const looks = seats.flatMap(() => { let who; do who = Math.floor(Math.random() * 24); while (who === last); last = who; return [who, Math.random(), Math.random()]; });
      g.setAttribute('seat', new THREE.InstancedBufferAttribute(new Float32Array(seats.flat()), 3));
      g.setAttribute('look', new THREE.InstancedBufferAttribute(new Float32Array(looks), 3));
      g.instanceCount = seats.length;
      this.crowd = { time: { value: 0 }, hype: { value: 0 }, map: { value: null }, fogColor: { value: this.scene.fog.color }, level: { value: 1 } };
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.crowd, vertexShader: CROWD_VERTEX, fragmentShader: CROWD_FRAGMENT, side: THREE.DoubleSide }));
      mesh.frustumCulled = false; mesh.visible = false; this.scene.add(mesh);
      this.seatCrowd = () => {
        const id = Hoops.theme;
        new THREE.TextureLoader().load(Hoops.THEMES[id].crowd, (t) => {
          if (id !== Hoops.theme) { t.dispose(); return; } // another scheme was chosen while this one loaded
          t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
          if (this.crowd.map.value) this.crowd.map.value.dispose();
          this.crowd.map.value = t; mesh.visible = true; if (onLoad) onLoad();
        });
      };
      this.seatCrowd();
    }

    /** After Hoops.setTheme(). */
    repaint() { Hoops.toon.repaint(); for (const [colour, name] of this.tinted) colour.set(PALETTE[name]); this.redrawText(); this.seatCrowd(); }

    buildBoards(side) {
      const own = Hoops.DATA.game.boards || [], words = (own.length ? own : Hoops.CONTENT.skills.flatMap((s) => s.items)).map((s) => s.toUpperCase());
      for (let i = 0; words.length && words.length < 8; i++) words.push(words[i]); // a short list repeats, so the boards never look empty
      const t = (this.boardTexture = Hoops.canvasTexture(4096, 128, (g, w, h) => {
        g.fillStyle = PALETTE.board; g.fillRect(0, 0, w, h); g.fillStyle = PALETTE.boardEdge; g.fillRect(0, h - 6, w, 6);
        g.font = Hoops.displayFont(78, 600); g.textBaseline = 'middle';
        const total = words.reduce((s, x) => s + g.measureText(x).width, 0), gap = (w - total) / words.length;
        let x = gap / 2;
        g.fillStyle = PALETTE.boardText;
        for (const word of words) { g.fillText(word, x, h / 2 + 2); x += g.measureText(word).width + gap; }
      }));
      t.wrapS = THREE.RepeatWrapping;
      const face = new THREE.MeshBasicMaterial({ map: t }); this.dims(face);
      const add = (width, x, z, turn) => {
        const g = new THREE.BoxGeometry(width, 0.9, 0.12), uv = g.attributes.uv.array;
        for (let i = 0; i < uv.length; i += 2) uv[i] *= width / 29;
        const b = new THREE.Mesh(g, [side, side, side, side, face, side]); b.position.set(x, 0.45, z); b.rotation.y = turn; this.scene.add(b);
      };
      add(34.5, 0, -9.76, 0); add(17, -17.2, -1.2, Math.PI / 2); add(17, 17.2, -1.2, -Math.PI / 2);
    }

    swish(direction, amount = 1) { this.hoops[direction].swing = amount; }
    /** A dunk rattles the whole basket. */
    rattle(direction) { this.hoops[direction].rattle = 1; }

    redrawText() { this.floorTexture.redraw(); this.logoTexture.redraw(); this.boardTexture.redraw(); }

    update(dt, time, hype) {
      this.crowd.time.value = time; this.crowd.hype.value = Math.min(1, hype);
      this.boardTexture.offset.x += dt * 0.014;
      for (const d of [-1, 1]) {
        const h = this.hoops[d]; h.swing *= Math.exp(-dt * 3.2);
        h.rattle = (h.rattle || 0) * Math.exp(-dt * 4.5); h.group.rotation.z = d * h.rattle * 0.018 * Math.sin(time * 34);
        const s = Math.sin(time * 20);
        h.net.scale.set(1 + h.swing * 0.22 * s, 1 + h.swing * 0.28 * Math.sin(h.swing * 9), 1 - h.swing * 0.18 * s);
      }
    }
  }
  Hoops.Arena = Arena;
})(window.Hoops);
