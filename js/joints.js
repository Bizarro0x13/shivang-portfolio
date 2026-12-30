/**
 * Shoulders, elbows, knees and wrists that move like joints instead of hinges. Every player has these extra bones (R and L):
 *   a  collarbone and shoulder blade: lifts and comes forward with the arm, and takes the shoulder joint with it
 *   c, d  one and two thirds of the way from the resting arm to where the arm points
 *   p, q  the upper arm near the shoulder and half-way down. Its roll runs evenly down to the elbow instead of wringing the shoulder
 *   y, z, v  half of the bend of elbow, knee and wrist
 * The weights that tie the surface to them are in assets/hero.js and assets/players.js (made by rig.py).
 */
(function (Hoops) {
  'use strict';
  const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), quat = () => new THREE.Quaternion(), { clamp } = Hoops.util;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const DOWN = v3(0, -1, 0), UP = v3(0, 1, 0), AHEAD = v3(0, 0, 1), HALF_TURN = quat().setFromAxisAngle(v3(1, 0, 0), -Math.PI / 2);
  const a1 = v3(), a2 = v3(), a3 = v3(), k1 = quat(), k2 = quat(), k3 = quat(), k4 = quat(), euler = new THREE.Euler();
  const LIFT = 0.44, FORWARD = 0.24; // most turn of the collarbone, in radians

  const SHARE = [['c', 1 / 3, 0.12], ['d', 2 / 3, 0.3], ['p', 1, 0.5], ['q', 1, 0.76]]; // bone, part of the swing, part of the roll

  /** Adds the bones to a skeleton. rest: the rest frame of every bone, extended here. */
  function build(fig, J, rest) {
    const bone = fig.bone, turn = (a, b) => quat().setFromRotationMatrix(rest[a].clone().invert().multiply(rest[b]));
    const add = (name, parent, frame) => { const b = (bone[name] = new THREE.Bone()); bone[parent].add(b); rest[name] = frame; return b; };
    fig.joints = ['R', 'L'].map((s, i) => {
      const side = i ? 1 : -1, home = J[`s${s}`].clone().sub(J.torso), breast = v3(side * 0.022, home.y - 0.012, home.z + 0.045), o = { side, home, breast, roll: 0, from: turn('torso', `s${s}`) };
      o.hang = DOWN.clone().applyQuaternion(o.from); // where the arm points in the rest pose
      o.a = add(`a${s}`, 'torso', new THREE.Matrix4().setPosition(breast.clone().add(J.torso)));
      for (const n of 'cdpq') o[n] = add(n + s, 'torso', rest[`s${s}`].clone());
      o.shoulder = bone[`s${s}`];
      o.halves = [['y', 'e', 's'], ['z', 'k', 'h'], ['v', 'w', 'e']].map(([half, joint, parent]) => { const b = add(half + s, parent + s, rest[joint + s].clone()); b.position.copy(bone[joint + s].position); return { half: b, joint: bone[joint + s], from: turn(parent + s, joint + s) }; });
      return o;
    });
  }

  /** Where the shoulder joint goes when the arm points along `to` (unit vector, seen from the chest). */
  function carry(o, to, out) {
    const level = Math.sqrt(Math.max(0, 1 - to.y * to.y)), up = LIFT * smooth(0.7, 2.9, Math.acos(clamp(-to.y, -1, 1)));
    const ahead = FORWARD * clamp(to.z * 0.8 - to.x * o.side * 0.45, -0.75, 1) * (0.25 + 0.75 * level) * smooth(-1, -0.2, to.y + level * 0.5);
    k1.setFromEuler(euler.set(0, -o.side * ahead, o.side * up));
    return out.copy(o.home).sub(o.breast).applyQuaternion(k1).add(o.breast);
  }

  /** The turn that points an arm along `to` with the elbow where people carry it. Steady in every direction, straight up as well. */
  function point(to, out) {
    out.setFromUnitVectors(DOWN, to); const high = smooth(-0.25, 0.55, to.y) * smooth(-0.9, -0.15, to.z); if (!high) return out;
    k1.setFromUnitVectors(AHEAD, to).multiply(HALF_TURN);
    return out.slerp(k1, high);
  }

  /** Arms have weight: from one frame to the next no joint turns faster than a quick player can turn it. */
  const SHOULDER = 1500 * Math.PI / 180, ROLL = 960 * Math.PI / 180, ELBOW = 1500 * Math.PI / 180, HELPER = 2000 * Math.PI / 180, BLADE = 1.1; // per second; the blade in metres
  function remember(fig) { fig.arms.forEach((arm) => { const w = arm.was || (arm.was = { q: quat(), p: v3(), bend: 0 }); w.q.copy(arm.shoulder.quaternion); w.p.copy(arm.shoulder.position); w.bend = arm.elbow.rotation.x; w.wrist = arm.wrist.rotation.x; }); }
  function follow(fig, dt) {
    const p = fig.athlete, moved = Math.hypot(p.x - (fig.wasX ?? 1e3), p.z - (fig.wasZ ?? 1e3)); fig.wasX = p.x; fig.wasZ = p.z;
    if (moved > 0.8 || !dt) return; // put somewhere else: start afresh
    fig.arms.forEach((arm) => {
      const w = arm.was, q = arm.shoulder.quaternion, most = SHOULDER * dt, spin = ROLL * dt;
      if (q.angleTo(w.q) > spin) { // where the arm points and its roll are held back apart, so that a roll never slows the hand
        a1.copy(DOWN).applyQuaternion(w.q); a2.copy(DOWN).applyQuaternion(q); const angle = a1.angleTo(a2);
        k1.setFromUnitVectors(a1, a2); k2.copy(k1).multiply(w.q).invert().multiply(q); let roll = 2 * Math.atan2(k2.y, k2.w); if (Math.abs(roll) > Math.PI) roll -= Math.sign(roll) * 2 * Math.PI;
        k3.identity().slerp(k1, angle > most ? most / angle : 1); q.copy(k3).multiply(w.q).multiply(k4.setFromAxisAngle(UP, clamp(roll, -spin, spin)));
      }
      const bend = arm.elbow.rotation.x - w.bend, limit = ELBOW * dt; arm.elbow.rotation.x = w.bend + clamp(bend, -limit, limit);
      if (!fig.palms) arm.wrist.rotation.x = w.wrist + clamp(arm.wrist.rotation.x - w.wrist, -limit, limit);
      a1.copy(arm.shoulder.position).sub(w.p); const far = a1.length(); if (far > BLADE * dt) arm.shoulder.position.copy(w.p).addScaledVector(a1, (BLADE * dt) / far);
    });
  }

  /** After all other bones have their place. */
  function soften(fig, dt) {
    for (const o of fig.joints) {
      const at = o.shoulder.position, q = o.shoulder.quaternion;
      a1.copy(o.home).sub(o.breast); a2.copy(at).sub(o.breast); const turned = a3.copy(a2).normalize(), stray = a2.length() / a1.length();
      o.a.quaternion.setFromUnitVectors(a1.normalize(), turned); o.a.position.copy(o.breast).addScaledVector(turned, (stray - 1) * o.home.distanceTo(o.breast));
      // Swing from where the arm hangs on the shoulder blade to where it points, by the shortest way; what is left over is roll.
      a1.copy(o.hang).applyQuaternion(o.a.quaternion); a2.copy(DOWN).applyQuaternion(q); k1.setFromUnitVectors(a1, a2);
      k2.copy(o.a.quaternion).multiply(o.from); k3.copy(k1).multiply(k2); // rest and full swing
      k4.copy(k3).invert().multiply(q); let roll = 2 * Math.atan2(k4.y, k4.w); roll -= Math.round((roll - o.roll) / (2 * Math.PI)) * 2 * Math.PI; if (Math.abs(roll) > 4.2) roll -= Math.sign(roll) * 2 * Math.PI; o.roll = roll;
      SHARE.forEach(([n, swing, part]) => { // the same place can be reached by two ways round: change over in a few frames, not in one
        k1.copy(k2).slerp(k3, swing).multiply(k4.setFromAxisAngle(UP, roll * part)); const angle = o[n].quaternion.angleTo(k1), most = HELPER * dt;
        if (o.ready && angle > most) o[n].quaternion.slerp(k1, most / angle); else o[n].quaternion.copy(k1);
      });
      o.ready = dt > 0;
      for (const n of 'cdpq') o[n].position.copy(at);
      for (const h of o.halves) { h.half.position.copy(h.joint.position); h.half.quaternion.copy(h.from).slerp(h.joint.quaternion, 0.5); }
    }
  }
  Hoops.joints = { build, carry, point, remember, follow, soften };
})(window.Hoops);
