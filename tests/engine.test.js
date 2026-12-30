/** Plays full games without a browser and checks the rules after every frame. Run: node tests/engine.test.js */
require('../js/config.js');
require('../js/moves.js');
require('../js/engine.js');
const { Engine, TUNING, util } = globalThis.Hoops;
const DT = 1 / 60;

function seeded(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }

/** A stand-in for a person: moves, passes when crowded, holds and releases shots with human timing error. */
class Bot {
  constructor(engine, skill) { this.e = engine; this.skill = skill; this.hold = null; this.wait = 0; this.r = seeded(99); }
  step(dt) {
    const e = this.e, p = e.controlled, b = e.ball;
    this.wait -= dt;
    if (!p) return;
    const a = p.action;
    if (this.hold !== null) {
      if (!a || a.type !== 'shot') { e.release('shoot'); this.hold = null; } else if (a.t >= this.hold) { e.release('shoot'); this.hold = null; }
      e.input = { x: 0, z: 0, sprint: false }; return;
    }
    if (e.offense === 0 && b.owner === p && e.phase === 'live') {
      const h = e.hoop(0), d = util.dist(p, h), open = e.nearestOpponent(p).distance;
      const n = Math.hypot(h.x - p.x, h.z - p.z) || 1, dodge = open < 1.7 ? Math.sin(e.time * 1.7) * 0.9 : 0;
      e.input = { x: (h.x - p.x) / n, z: (h.z - p.z) / n + dodge, sprint: open > 1.2 };
      if (this.wait > 0 || a) return;
      if (open < 1.6 && d > 3.6 && d < 10 && e.time - p.movedLast > 0.9 && this.r() < 0.05) { e.press('move'); this.wait = 0.4; return; }
      if (d < 4 || (d < 8.3 && open > 1.5) || e.shotClock < 3) { e.press('shoot'); this.wait = 0.5; if (p.action && p.action.type === 'shot') this.hold = TUNING.shotIdeal + (this.r() + this.r() - 1) * this.skill; } else if (open < 1.1 && d < 11 && e.size > 1) { e.press('pass'); this.wait = 0.9; }
    } else {
      const t = b.owner || b, h = e.hoop(1), n = Math.hypot(h.x - t.x, h.z - t.z) || 1, g = b.owner ? 1.1 : 0;
      const x = t.x + ((h.x - t.x) / n) * g - p.x, z = t.z + ((h.z - t.z) / n) * g - p.z, m = Math.hypot(x, z);
      e.input = m > 0.3 ? { x: x / m, z: z / m, sprint: m > 2 } : { x: 0, z: 0, sprint: false };
      if (this.wait <= 0 && e.offense === 1) {
        if (util.dist(p, t) > 6) { e.press('switch'); this.wait = 0.5; } else if (b.owner && b.owner.action && util.dist(p, t) < 2) { e.press('shoot'); this.wait = 1; } else if (util.dist(p, t) < 1.4 && this.r() < 0.03) { e.press('pass'); this.wait = 1; }
      }
    }
  }
}

function play(seed, { size, user, skill = 0.2, seconds = 180, difficulty }) {
  const e = new Engine({ random: seeded(seed) }), problems = {}, note = (k) => (problems[k] = (problems[k] || 0) + 1);
  e.reset({ size, user, seconds, difficulty });
  const bot = user ? new Bot(e, skill) : null, count = {}, last = new Map();
  let prev = { ...e.ball }, dead = 0, restarts = 0, deadTotal = 0, frames = 0, flips = 0, spread = 0, spreadN = 0, loose = 0, sync = [0, 0], unresponsive = 0, over = null;
  while (e.phase !== 'over' && frames < 60 * 1200) {
    if (bot) bot.step(DT);
    const before = e.phase; e.update(DT); frames++;
    for (const v of e.drain()) {
      count[v.type] = (count[v.type] || 0) + 1;
      if (v.type === 'whistle') count[v.name] = (count[v.name] || 0) + 1;
      if (v.type === 'verdict') count[v.verdict] = (count[v.verdict] || 0) + 1;
      if (v.type === 'score') sync[v.team] += v.points;
    }
    const b = e.ball;
    if (![b.x, b.y, b.z, e.clock, e.shotClock].every(Number.isFinite)) note('ball or clock not a number');
    const jump = Math.hypot(b.x - prev.x, b.y - prev.y, b.z - prev.z);
    if (jump > 0.75) { note('ball jumped'); if (!problems.example) problems.example = `${prev.state}->${b.state} ${jump.toFixed(2)}m at ${before}`; }
    if (b.state === 'held' && b.blend === 0 && !b.owner.action && util.dist(b.owner, b) > 0.9) note('ball away from its owner');
    if (b.state === 'held' && !b.owner.active) note('ball held by a benched player');
    if ((b.state === 'held') !== !!b.owner || (b.state === 'pass') !== !!b.receiver) note('ball state disagrees with its owner');
    if (b.y < 0.1 || b.y > 9) note('ball height');
    for (const p of e.active()) {
      if (Math.abs(p.x) > 15.3 || Math.abs(p.z) > 9.1 || !Number.isFinite(p.x + p.yaw)) note('player off court');
      const o = last.get(p); if (o && Math.hypot(p.x - o.x, p.z - o.z) > 0.32) note('player jumped');
      if (o && p.speed > 1 && o.s > 1 && p !== e.controlled) { const c = (p.vx * o.vx + p.vz * o.vz) / (p.speed * o.s); if (c < -0.5) flips++; }
      last.set(p, { x: p.x, z: p.z, vx: p.vx, vz: p.vz, s: p.speed });
    }
    if (user) {
      const c = e.controlled;
      if (e.phase === 'live' && b.owner && b.owner.team === 0 && b.owner !== c) note('user lost the ball carrier');
      if (!c || c.team !== 0) note('user controls nobody');
      // Holding a direction has to move the player unless he is committed to a move or stunned.
      const pushing = Math.hypot(e.input.x, e.input.z) > 0.5, blocked = c && (c.action || c.stun || c === e.inbounder || e.nearestOpponent(c).distance < 1 || e.active(0).some((q) => q !== c && util.dist(q, c) < 1) || Math.abs(c.x) > 13.5 || Math.abs(c.z) > 7);
      unresponsive = pushing && !blocked && e.phase === 'live' && c.speed < 0.4 ? unresponsive + DT : 0;
      if (unresponsive > 0.25) { note('user player not responding'); unresponsive = 0; }
    }
    if (e.phase === 'live' && e.offense === 0 && b.owner && b.owner.x > 3 && e.size === 5) { const t = e.active(0); let m = 9; t.forEach((p, i) => t.slice(i + 1).forEach((q) => (m = Math.min(m, util.dist(p, q))))); spread += m; spreadN++; }
    if (e.phase === 'dead') { dead += DT; deadTotal += DT; if (before !== 'dead') restarts++; } else dead = 0;
    if (dead > 7) { note('restart stuck'); dead = 0; }
    loose = b.state === 'loose' && e.phase === 'live' ? loose + DT : 0;
    if (loose > 5) { note('loose ball nobody collects'); loose = 0; }
    prev = { x: b.x, y: b.y, z: b.z, state: b.state };
  }
  if (e.phase !== 'over') note('game never ended');
  if (e.score[0] === e.score[1]) note('game ended level');
  if (sync[0] !== e.score[0] || sync[1] !== e.score[1]) note('score does not match the baskets');
  // Nothing may change once the final whistle has gone.
  over = e.score.join(); for (let i = 0; i < 180; i++) { e.press('shoot'); e.press('pass'); e.release('shoot'); e.update(DT); }
  if (e.score.join() !== over || e.phase !== 'over') note('play continued after the end');
  return { score: e.score, stats: e.stats, problems, count, minutes: frames / 3600, flips, spacing: spreadN ? spread / spreadN : 0, restart: restarts ? deadTotal / restarts : 0 };
}

let failed = 0;
const fail = (text) => { failed++; console.log('  FAILED', text); };

/** Real browsers deliver uneven frames, including zero and slightly negative ones. None may corrupt a position. */
for (const size of [5, 1]) for (const user of [false, true]) {
  const e = new Engine({ random: seeded(5) }), odd = [-0.004, 0, 1 / 60, NaN, 1 / 144, 0.05, -1, 1 / 240, 0, 1 / 60];
  e.reset({ size, user });
  for (let i = 0; i < 6000; i++) e.update(odd[i % odd.length]);
  if (!e.players.every((p) => Number.isFinite(p.x + p.z + p.yaw + p.vx + p.vz)) || !Number.isFinite(e.ball.x + e.ball.y + e.ball.z)) fail(`uneven frames corrupt a ${size}v${size} game`);
}
console.log('uneven frame times: checked');

/** Play a batch and print it. `win` is the accepted range for the user's share of wins. */
function batch(name, options, games, { win } = {}) {
  const all = Array.from({ length: games }, (_, i) => play(i * 7919 + 13, options)), sum = (f) => all.reduce((s, r) => s + f(r), 0), bad = {};
  all.forEach((r) => Object.entries(r.problems).forEach(([k, v]) => (bad[k] = typeof v === 'number' ? (bad[k] || 0) + v : v)));
  const each = (k) => (sum((r) => r.count[k] || 0) / games).toFixed(1), mean = (f) => (sum(f) / games).toFixed(1);
  const rate = (t) => (100 * sum((r) => r.stats.made[t])) / sum((r) => r.stats.shots[t]), wins = sum((r) => (r.score[0] > r.score[1] ? 1 : 0)) / games;
  console.log(`\n${name}: ${games} games, average ${mean((r) => r.score[0])} - ${mean((r) => r.score[1])}, home won ${(wins * 100).toFixed(0)}%`);
  console.log(`  per game: shots ${mean((r) => r.stats.shots[0])}/${mean((r) => r.stats.shots[1])} at ${rate(0).toFixed(0)}%/${rate(1).toFixed(0)}%, threes ${mean((r) => r.stats.threes[0])}/${mean((r) => r.stats.threes[1])}, passes ${each('pass')}, dunks ${each('dunk')}, rebounds ${each('rebound')}, steals ${each('steal')}, blocks ${each('block')}, shot clock ${each('Shot clock')}, out ${each('Out of bounds')}`);
  console.log(`  perfect ${each('perfect')} good ${each('good')} early ${each('early')} late ${each('late')}, control changes ${each('control')}, reversals ${mean((r) => r.flips)}, spacing ${mean((r) => r.spacing)}m, restart ${mean((r) => r.restart)}s, ${mean((r) => r.minutes)} min of play`);
  if (Object.keys(bad).length) { failed++; console.log('  PROBLEMS', bad); } else console.log('  no rule or physics problems');
  if (win && (wins < win[0] || wins > win[1])) fail(`home should win ${win[0] * 100} to ${win[1] * 100}% of these`);
  // A handful of shots says nothing about percentages.
  if (Number(mean((r) => r.stats.shots[1])) > 3 && (rate(0) < 38 || rate(0) > 66 || rate(1) < 34 || rate(1) > 62)) fail('shooting percentages are unrealistic');
}

module.exports = { play, Bot, seeded };
if (require.main === module) {
  const five = { size: 5, user: true }, one = { size: 1, user: true };
  batch('demo 5v5', { size: 5, user: false }, 40);
  for (const [difficulty, win5, win1] of [['rookie', [0.85, 1], [0.8, 1]], ['pro', [0.58, 0.82], [0.5, 0.85]], ['allstar', [0.27, 0.52], [0.2, 0.55]]]) {
    batch(`5v5 ${difficulty}`, { ...five, difficulty }, 120, { win: win5 });
    batch(`1v1 ${difficulty}`, { ...one, difficulty }, 120, { win: win1 });
  }
  batch('5v5 pro, good timing', { ...five, skill: 0.08 }, 20);
  batch('5v5 pro, 2 minutes', { ...five, seconds: 120 }, 15);
  batch('5v5 pro, 5 minutes', { ...five, seconds: 300 }, 10);
  batch('1v1 pro, 5 minutes', { ...one, seconds: 300 }, 10);
  batch('5v5 pro, buzzer and overtime', { ...five, seconds: 6 }, 60);
  console.log(failed ? `\n${failed} checks failed` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
}
