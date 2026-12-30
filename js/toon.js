/** The comic look: flat colour, one hard-edged coloured shadow, a glowing edge light and ink outlines. */
(function (Hoops) {
  'use strict';
  const u = { key: { value: 2.5 }, bright: { value: 1 }, shade: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, ink: { value: new THREE.Color() }, screen: { value: 700 } };
  const toon = (Hoops.toon = { u,
    repaint() { const { shadow, glow, outline } = Hoops.THEMES[Hoops.theme].comic; u.shade.value.set(shadow); u.glow.value.set(glow); u.ink.value.set(outline); },
    light(level, spot) { u.key.value = Math.max(2.5 * level, spot * 5, 0.01); u.bright.value = Math.min(1.12, 0.1 + 1.5 * Math.max(level, spot)); },
    /** Give a Lambert material the drawn shading. `rim` is the strength of the edge light, `deep` how far shadows go to the shadow colour. */
    paint(material, { rim = 1, deep = 0.62, edge = 0.34, muscle = false, shine = false } = {}) {
      const before = material.onBeforeCompile;
      material.onBeforeCompile = (shader, r) => {
        if (before) before.call(material, shader, r);
        Object.assign(shader.uniforms, { tKey: u.key, tBright: u.bright, tShade: u.shade, tGlow: u.glow });
        if (muscle) {
          shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float muscle; varying float vMuscle;\nvoid main() {\nvMuscle = muscle;');
          shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float vMuscle;\nvoid main() {');
        }
        shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float tKey, tBright; uniform vec3 tShade, tGlow;\nvoid main() {')
          .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', `
          vec3 base = diffuseColor.rgb; float grey = dot(base, vec3(.3, .55, .15)); base = max(mix(vec3(grey), base, 1.14), 0.); float top = max(base.r, max(base.g, base.b)) + .0001;
          float got = max(reflectedLight.directDiffuse.r, max(reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b)) * 3.14159 / top / tKey;
          ${muscle ? 'got *= 1. + clamp((vMuscle + .10) * 3.4, -.9, .0);' : ''}
          float w = max(fwidth(got), .012), lit = smoothstep(${edge.toFixed(2)} - w, ${edge.toFixed(2)} + w, got);
          ${shine ? 'base = mix(base, base * 1.9 + vec3(.008, .008, .024), smoothstep(.42, .48, vMuscle) * smoothstep(.62, .66, got)); base = mix(vec3(.004, .003, .006), base, smoothstep(-.72, -.6, vMuscle));' : ''}
          vec3 dark = mix(base * .34, tShade * (.55 + .5 * top), ${deep.toFixed(2)});
          vec3 eye = normalize(vViewPosition), n = normalize(normal); float f = 1. - abs(dot(eye, n)), fw = max(fwidth(f), .02);
          float back = smoothstep(.1, .3, dot(normalize(n.xy + vec2(.0001)), vec2(.86, .5)));
          float rim = smoothstep(.70 - fw, .70 + fw, f) * back * smoothstep(-.42, -.2, n.y) * ${rim.toFixed(2)};
          vec3 outgoingLight = mix(mix(dark, base, lit) * tBright, tGlow, rim * (.35 + .65 * tBright));`);
      };
      material.customProgramCacheKey = () => `toon${shine}${muscle}${rim}${deep}${edge}${before ? before.toString().length : ''}`;
      return material;
    },
    /** Ink around a shape: the same mesh, slightly larger and seen from inside. Width is in screen terms, with a little hand-drawn variation. */
    ink(width = 1, extra) {
      const m = new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 40 });
      m.onBeforeCompile = (shader) => {
        if (extra) extra(shader);
        Object.assign(shader.uniforms, { tInk: u.ink });
        shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
          #ifdef USE_SKINNING
            vec3 on = normalize(objectNormal);
          #else
            vec3 on = normalize(normal);
          #endif
          float away = length((modelViewMatrix * vec4(transformed, 1.)).xyz) * projectionMatrix[1][1];
          float hand = .75 + .45 * sin(position.y * 13. + position.x * 7.);
          #ifdef USE_SKINNING
            hand *= line;
          #endif
          transformed += on * ${width.toFixed(2)} * hand * clamp(1. / projectionMatrix[1][1] / projectionMatrix[1][1] * away * .0050, .0026, .015);
          #include <project_vertex>`);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n#ifdef USE_SKINNING\nattribute float line;\n#endif');
        if (!shader.vertexShader.includes('#include <beginnormal_vertex>')) shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <beginnormal_vertex>\n#include <begin_vertex>');
        shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 tInk;\nvoid main() {').replace('#include <opaque_fragment>', 'outgoingLight = tInk;\n#include <opaque_fragment>');
      };
      m.customProgramCacheKey = () => `ink${width}${extra ? 1 : 0}`; m.fog = false;
      return m;
    },
  });
  toon.repaint();
})(window.Hoops);
