/** The throne on the title screen: "king of the court". Steps, a tall back with the logo, and a hoop behind it like a halo. */
(function (Hoops) {
  'use strict';
  const STEP = 0.16, STEPS = 8, RUN = 0.40, DAIS = STEPS * STEP, wide = (i) => 1.51 + (STEPS - 1 - i) * RUN * 0.8, reach = (i) => 0.91 + (STEPS - 1 - i) * RUN; // half width and front of step i
  class Throne {
    constructor(scene) {
      this.time = { value: 0 };
      const root = (this.root = new THREE.Group()), team = () => Hoops.TEAMS[0], tinted = (this.tinted = []);
      const material = (pick, options = {}, more = {}) => { const m = Hoops.toon.paint(new THREE.MeshLambertMaterial(more), { rim: 0, deep: 0.5, edge: 0.3, ...options }); tinted.push([m.color, pick]); return m; };
      const stone = material(() => '#d8cdc6'), cloth = material(() => team().shirt), dark = material(() => team().panel), gold = material(() => '#c98a2b'), hoop = material(() => '#f0601c', {}, { emissive: 0x4a1600 });
      const put = (geometry, m, x, y, z, line = 0.9) => { const mesh = new THREE.Mesh(geometry, m); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; if (line) mesh.add(new THREE.Mesh(geometry, Hoops.toon.ink(line))); root.add(mesh); return mesh; };
      const box = (w, h, d, m, x, y, z, line) => put(new THREE.BoxGeometry(w, h, d), m, x, y, z, line);
      // An outline seen from the front, with some depth and a bevelled edge
      const slab = (points, depth, m, z, bevel = 0.02) => put(new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 }), m, 0, 0, z);
      const both = (points) => [...points, ...points.slice().reverse().map(([x, y]) => [-x, y])];

      this.gold = gold;
      // Steps with cut corners, each with a gold edge, and a runner down the middle
      for (let i = 0; i < STEPS; i++) {
        const w = wide(i), front = reach(i), back = -1.05, cut = 0.42, y = i * STEP;
        const plan = new THREE.Shape([[-w, back], [w, back], [w, front - cut], [w - cut, front], [-w + cut, front], [-w, front - cut]].map(([x, z]) => new THREE.Vector2(x, -z)));
        for (const [m, h, at, grow] of [[stone, STEP - 0.055, y, 0], [gold, 0.03, y + STEP - 0.055, 0.016], [stone, 0.025, y + STEP - 0.025, 0]]) { const g = new THREE.ExtrudeGeometry(plan, { depth: h, bevelEnabled: !!grow, bevelThickness: 0.001, bevelSize: grow, bevelSegments: 1 }); g.rotateX(-Math.PI / 2); put(g, m, 0, at, 0, 0.7); }
        box(0.92, 0.012, 0.44, cloth, 0, y + STEP + 0.006, front - 0.21, 0); box(0.92, STEP, 0.014, cloth, 0, y + STEP / 2 + 0.008, front + 0.026, 0);
        for (const s of [-0.42, 0.42]) { box(0.035, 0.004, 0.44, gold, s, y + STEP + 0.014, front - 0.21, 0); box(0.035, STEP, 0.004, gold, s, y + STEP / 2 + 0.008, front + 0.036, 0); }
      }
      // Seat, cushion and arms
      box(1.0, 0.36, 0.86, stone, 0, DAIS + 0.18, -0.08); box(1.06, 0.05, 0.92, gold, 0, DAIS + 0.355, -0.08); box(0.74, 0.08, 0.80, cloth, 0, DAIS + 0.41, -0.04);
      for (const s of [-1, 1]) {
        box(0.20, 0.72, 0.18, stone, s * 0.53, DAIS + 0.36, 0.32); box(0.18, 0.30, 0.78, stone, s * 0.53, DAIS + 0.52, -0.06); box(0.25, 0.055, 0.94, gold, s * 0.53, DAIS + 0.715, -0.02); box(0.12, 0.42, 0.012, cloth, s * 0.53, DAIS + 0.40, 0.416, 0);
      }
      // The back: stone frame, gold line, cloth, and the logo above the head
      slab(both([[0.52, DAIS], [0.60, DAIS + 1.55], [0.40, DAIS + 2.28], [0.14, DAIS + 2.46]]), 0.12, stone, -0.66);
      slab(both([[0.45, DAIS + 0.3], [0.52, DAIS + 1.53], [0.34, DAIS + 2.20], [0.12, DAIS + 2.35]]), 0.02, gold, -0.52, 0.006);
      slab(both([[0.41, DAIS + 0.3], [0.48, DAIS + 1.52], [0.31, DAIS + 2.16], [0.11, DAIS + 2.29]]), 0.02, dark, -0.505, 0.004);
      // Two blades on each side
      for (const s of [-1, 1]) for (const [x, top, lean, m] of [[0.72, 1.95, 0.30, stone], [0.98, 1.45, 0.50, cloth]]) { const p = [[s * x, DAIS], [s * (x + 0.20), DAIS], [s * (x + 0.20 + lean), DAIS + top], [s * (x + 0.09 + lean), DAIS + top + 0.24]]; slab(s > 0 ? p : p.reverse(), 0.10, m, -0.80); }
      this.logo = Hoops.canvasTexture(512, 512, (g, w, h) => Hoops.paintLogo(g, w / 2, h / 2, w - 6, h - 6, team().logo));
      const badge = new THREE.Mesh(new THREE.CircleGeometry(0.235, 40), Hoops.toon.paint(new THREE.MeshLambertMaterial({ map: this.logo, transparent: true }), { rim: 0, deep: 0.35 })); badge.position.set(0, DAIS + 1.90, -0.47); root.add(badge);
      // The hoop
      put(new THREE.TorusGeometry(1.42, 0.045, 10, 72), hoop, 0, DAIS + 1.42, -0.90, 0.8);
      this.cape(put, material(() => '#efe9e4', { deep: 0.42, edge: 0.4 }));
      root.visible = false; this.repaint(); scene.add(root);
    }
    repaint() { for (const [colour, pick] of this.tinted) colour.set(pick()); this.logo.redraw(); this.weave.redraw(); }

    /** A heavy cape that lies over the shoulders and one arm, falls over the arms of the throne and trails down the steps. Shaped for the stance `throne` in figure.js. */
    cape(put, fur) {
      const UP = DAIS - 0.48; // the shape was drawn on a platform of 0.48 m
      const V = (list) => new THREE.CatmullRomCurve3(list.map(([x, y, z]) => new THREE.Vector3(x, y + UP, z)), false, 'centripetal');
      const floor = (x, z) => { for (let i = STEPS - 1; i >= 0; i--) if (Math.abs(x) < wide(i) && z < reach(i)) return (i + 1) * STEP; return 0; };
      this.weave = Hoops.canvasTexture(1024, 1024, (g, w, h) => {
        const t = Hoops.TEAMS[0], gold = '#d9a441'; g.fillStyle = t.shirt; g.fillRect(0, 0, w, h);
        g.globalAlpha = 0.5; g.strokeStyle = t.panel; g.lineWidth = 9; for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(w / 2, h * 0.70, 190 + k * 95, 0, 7); g.stroke(); } g.globalAlpha = 1;
        g.strokeStyle = gold; g.lineWidth = 12; g.strokeRect(70, -40, w - 140, h - 60); g.lineWidth = 5; g.strokeRect(100, -40, w - 200, h - 92);
        Hoops.paintLogo(g, w / 2, h * 0.70, 330, 250, { ball: t.panel, line: gold, hole: gold });
      });
      // The hanging part breathes a little. It only moves outwards, never into the throne.
      const sway = (shader) => { shader.uniforms.swayTime = this.time; shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float swayTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
        float hang = smoothstep(${(1.40 + UP).toFixed(2)}, ${(0.75 + UP).toFixed(2)}, position.y), beat = swayTime * 1.15 + position.x * 2.6 + position.y * 1.7;
        transformed.z += hang * .030 * (1. + sin(beat)); transformed.x += hang * .022 * sign(position.x - .1) * (1. + sin(beat * .8 + 1.));`); };
      const moving = (material) => { const before = material.onBeforeCompile, key = material.customProgramCacheKey(); material.onBeforeCompile = (shader, r) => { before.call(material, shader, r); sway(shader); }; material.customProgramCacheKey = () => `sway${key}`; return material; };
      moving(fur); const outline = moving(Hoops.toon.ink(0.8, () => {}));
      const cloth = Hoops.toon.paint(new THREE.MeshLambertMaterial({ map: this.weave, side: THREE.DoubleSide }), { rim: 0, deep: 0.5, edge: 0.32 }); moving(cloth);
      // Ribs from the neck to the floor: front edge, middle, back edge
      const sides = [
        [[[0.08, 1.585, 0.12], [0.00, 1.54, 0.18], [-0.14, 1.45, 0.30], [-0.30, 1.35, 0.42], [-0.41, 1.22, 0.55], [-0.43, 0.94, 0.62], [-0.50, 0.66, 0.76], [-0.62, 0.52, 1.02], [-0.78, 0.22, 1.62]],
          [[0.05, 1.70, -0.02], [-0.08, 1.70, 0.02], [-0.24, 1.58, 0.12], [-0.42, 1.38, 0.24], [-0.66, 1.20, 0.38], [-0.80, 0.92, 0.50], [-0.94, 0.66, 0.66], [-1.10, 0.52, 0.90], [-1.32, 0.22, 1.36]],
          [[0.12, 1.75, -0.16], [-0.05, 1.70, -0.21], [-0.27, 1.58, -0.28], [-0.52, 1.36, -0.34], [-0.84, 1.10, -0.34], [-1.06, 0.84, -0.24], [-1.32, 0.62, -0.06], [-1.58, 0.50, 0.16], [-1.90, 0.24, 0.46]]],
        [[[0.34, 1.575, 0.12], [0.43, 1.53, 0.16], [0.49, 1.42, 0.22], [0.50, 1.31, 0.38], [0.51, 1.21, 0.55], [0.53, 0.94, 0.62], [0.60, 0.68, 0.78], [0.72, 0.52, 1.04], [0.88, 0.22, 1.62]],
          [[0.35, 1.71, -0.04], [0.50, 1.68, -0.03], [0.62, 1.52, 0.06], [0.68, 1.36, 0.20], [0.76, 1.20, 0.36], [0.88, 0.92, 0.48], [1.02, 0.66, 0.64], [1.18, 0.52, 0.88], [1.40, 0.22, 1.34]],
          [[0.26, 1.75, -0.16], [0.46, 1.68, -0.24], [0.66, 1.52, -0.30], [0.82, 1.30, -0.34], [0.98, 1.06, -0.32], [1.18, 0.82, -0.22], [1.42, 0.60, -0.04], [1.66, 0.50, 0.16], [1.96, 0.24, 0.44]]],
      ];
      const U = 44, W = 56, edges = [];
      sides.forEach((ribs, side) => {
        const lines = ribs.map(V), at = [], uv = [], index = [], hem = [], front = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
        for (let j = 0; j <= W; j++) {
          const v = j / W, loose = v * v * (3 - 2 * v); lines[0].getPoint(v, a); lines[1].getPoint(v, b); lines[2].getPoint(v, c);
          n.copy(c).sub(a).cross(lines[1].getTangent(v)).normalize(); if (n.x * (b.x - 0.19) + n.y * 0.35 + n.z * (b.z + 0.45) < 0) n.negate(); // outwards
          for (let i = 0; i <= U; i++) {
            const u = i / U, k0 = (1 - u) * (1 - 2 * u), k1 = 4 * u * (1 - u), k2 = u * (2 * u - 1), wave = Math.sin(u * 24 + Math.sin(v * 5) * 0.8) * 0.6 + Math.sin(u * 13 + 2 + side + v * 2) * 0.4, fold = wave * (0.008 + 0.055 * loose) * Math.min(1, u * 8);
            const x = a.x * k0 + b.x * k1 + c.x * k2 + n.x * fold, z = a.z * k0 + b.z * k1 + c.z * k2 + n.z * fold; let y = a.y * k0 + b.y * k1 + c.y * k2 + n.y * fold;
            y = Math.max(y, floor(x, z) + 0.025 + Math.max(0, wave) * 0.045 * loose); at.push(x, y, z); uv.push(side ? u : 1 - u, 1 - v);
            if (i === 0) front.push(new THREE.Vector3(x, y, z)); if (j === W) hem.push(new THREE.Vector3(x, y, z));
            if (i < U && j < W) { const q = j * (U + 1) + i, r = q + U + 1; if (side) index.push(q, r, q + 1, q + 1, r, r + 1); else index.push(q, q + 1, r, q + 1, r + 1, r); }
          }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
        const mesh = put(g, cloth, 0, 0, 0, 0); mesh.castShadow = true; edges.push([front, hem]);
      });
      // White fur along the front, the hem and around the neck, in one piece on each side
      const thick = (points, radius) => {
        const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal'), length = curve.getLength(), along = Math.round(length / 0.028), g = new THREE.TubeGeometry(curve, along, radius, 9), p = g.attributes.position, m = new THREE.Vector3(), v = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) { const ring = Math.floor(i / 10), q = i % 10 % 9; curve.getPointAt(Math.min(1, ring / along), m); v.fromBufferAttribute(p, i).sub(m).multiplyScalar(0.92 + 0.20 * Math.sin(ring * 2.1 + q * 2.8) * Math.sin(ring * 0.83 + q * 1.9)); p.setXYZ(i, m.x + v.x, m.y + v.y, m.z + v.z); }
        g.computeVertexNormals(); put(g, fur, 0, 0, 0, 0).add(new THREE.Mesh(g, outline));
      };
      const every = (list, k) => list.filter((_, i) => i % k === 0 || i === list.length - 1);
      for (const [front, hem] of edges) thick([...every(front, 4), ...every(hem, 4).slice(1)], 0.052);
      // Gold chain with a medal
      const gold = this.gold, chain = new THREE.CatmullRomCurve3([[0.06, 1.57, 0.15], [0.12, 1.50, 0.175], [0.205, 1.465, 0.185], [0.29, 1.50, 0.175], [0.35, 1.56, 0.15]].map(([x, y, z]) => new THREE.Vector3(x, y + UP, z)));
      for (let k = 0; k <= 18; k++) { const at = chain.getPointAt(k / 18), link = put(new THREE.TorusGeometry(0.013, 0.0052, 6, 12), gold, at.x, at.y, at.z, 0.4); link.rotation.set(0, k % 2 ? 1.1 : 0, chain.getTangentAt(k / 18).y * 1.5); }
      const medal = put(new THREE.CylinderGeometry(0.036, 0.036, 0.014, 24), gold, 0.205, 1.432 + UP, 0.195, 0.6); medal.rotation.x = Math.PI / 2 - 0.1;
      thick([[0.05, 1.585, 0.11], [0.035, 1.68, 0.0], [0.09, 1.745, -0.13], [0.19, 1.765, -0.18], [0.30, 1.74, -0.13], [0.37, 1.67, -0.02], [0.36, 1.575, 0.075]].map(([x, y, z]) => new THREE.Vector3(x, y + UP, z)), 0.058);
    }
  }
  Throne.HEIGHT = DAIS;
  Hoops.Throne = Throne;
})(window.Hoops);
