/**
 * Looks for mistakes in data/ and explains them. Use: npm run check
 * It also copies your name, role and links into index.html, for search engines and visitors without JavaScript.
 */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), at = (...p) => path.join(ROOT, ...p);

function check() {
  const errors = [], notes = [], data = {};
  for (const name of ['content', 'game', 'media', 'colours']) {
    const file = `data/${name}.json`; let text;
    try { text = fs.readFileSync(at(file), 'utf8').replace(/^\uFEFF/, ''); } catch { errors.push(`${file} is missing.`); continue; }
    try { data[name] = JSON.parse(text); } catch (error) {
      const place = /position (\d+)/.exec(error.message), line = place ? text.slice(0, Number(place[1])).split('\n').length : 0;
      errors.push(`${file}${line ? `, on or just before line ${line}` : ''}: a comma or quote mark is missing, or there is a comma after the last item.`);
    }
  }
  if (errors.length) return { errors, notes };

  const { content, game, media, colours } = data;
  const wrong = (file, where, what) => errors.push(`data/${file}.json, ${where}: ${what}`);
  const text = (file, where, value, needed = true) => { if (typeof value !== 'string' ? needed || value !== undefined : needed && !value.trim()) wrong(file, where, 'needs some text in quotes.'); };
  const link = (file, where, value) => { if (!/^(https?:\/\/|mailto:)\S+$/.test(value || '')) wrong(file, where, 'needs a full link that starts with https://'); };
  const list = (file, where, value) => { if (value === undefined) return []; if (Array.isArray(value)) return value; wrong(file, where, 'needs to be a list in square brackets [ ].'); return []; };
  const oneOf = (file, where, value, allowed) => { if (!allowed.includes(value)) wrong(file, where, `is ${JSON.stringify(value)}, but can only be ${allowed.map((a) => JSON.stringify(a)).join(', ')}.`); };
  const exact = (file) => { let folder = ROOT; return file.split('/').every((part) => { if (!fs.existsSync(folder) || !fs.readdirSync(folder).includes(part)) return false; folder = path.join(folder, part); return true; }); };
  const asset = (file, where, value) => { if (typeof value !== 'string' || !value) wrong(file, where, 'needs the path of a file, for example "assets/song-1.mp3".'); else if (!/^https?:/.test(value) && !exact(value)) wrong(file, where, `"${value}" does not exist. Capital and small letters must match.`); };
  const colour = (file, where, value) => { if (!/^#[0-9a-f]{6}$/i.test(value || '')) wrong(file, where, 'needs a colour such as "#861A2E".'); };

  // content.json
  text('content', 'name', content.name); text('content', 'role', content.role); text('content', 'summary', content.summary, false);
  if (content.email && !/^\S+@\S+\.\S+$/.test(content.email)) wrong('content', 'email', 'does not look like an email address.');
  list('content', 'links', content.links).forEach((l, i) => { text('content', `links ${i + 1}, name`, l.name); link('content', `links ${i + 1}, url`, l.url); });
  list('content', 'menu', content.menu).forEach((m, i) => { oneOf('content', `menu ${i + 1}, id`, m.id, ['play', 'career', 'projects', 'audits', 'stack', 'contact']); text('content', `menu ${i + 1}, label`, m.label); });
  list('content', 'career', content.career).forEach((job, i) => {
    const where = `career ${i + 1}${job.company ? ` (${job.company})` : ''}`;
    for (const key of ['role', 'company', 'dates']) text('content', `${where}, ${key}`, job[key]);
    if (job.dates && !/^\S+ \d{4}( to (now|\S+ \d{4}))?$/.test(job.dates)) wrong('content', `${where}, dates`, 'needs to look like "Oct 2024 to Dec 2024", "Jan 2025 to now" or "May 2024".');
    if (!list('content', `${where}, points`, job.points).length) wrong('content', `${where}, points`, 'needs at least one line.');
    if ((job.company || '').length > 14) notes.push(`"${job.company}" is a long company name and may not fit on its tab.`);
  });
  list('content', 'projects', content.projects).forEach((g, i) => {
    text('content', `projects, group ${i + 1}, group`, g.group);
    list('content', `projects, group ${i + 1}, items`, g.items).forEach((p, k) => { const where = `projects, "${g.group}", item ${k + 1}`; text('content', `${where}, name`, p.name); text('content', `${where}, text`, p.text); if (p.url) link('content', `${where}, url`, p.url); });
  });
  list('content', 'audits', content.audits).forEach((a, i) => {
    const where = `audits ${i + 1}${a.name ? ` (${a.name})` : ''}`; text('content', `${where}, name`, a.name); text('content', `${where}, platform`, a.platform); link('content', `${where}, url`, a.url);
    for (const key of ['high', 'medium']) if (!Number.isInteger(a[key]) || a[key] < 0) wrong('content', `${where}, ${key}`, 'needs a whole number without quotes, for example 3 or 0.');
    if (a.low !== undefined && (!Number.isInteger(a.low) || a.low < 0)) wrong('content', `${where}, low`, 'needs a whole number without quotes, for example 1 or 0.');
  });
  if (content.allAudits) link('content', 'allAudits', content.allAudits);
  list('content', 'skills', content.skills).forEach((g, i) => { text('content', `skills ${i + 1}, group`, g.group); list('content', `skills ${i + 1}, items`, g.items).forEach((s, k) => text('content', `skills, "${g.group}", item ${k + 1}`, s)); });
  list('content', 'writing', content.writing).forEach((w, i) => { text('content', `writing ${i + 1}, title`, w.title); link('content', `writing ${i + 1}, url`, w.url); });

  // colours.json
  const ids = list('colours', 'the file', colours).map((c) => c.id);
  if (!ids.length) wrong('colours', 'the file', 'needs at least one colour scheme.');
  if (new Set(ids).size < ids.length) wrong('colours', 'id', 'every scheme needs its own id.');
  const model = { page: ['ink', 'surface', 'raised', 'line', 'text', 'muted', 'accent', 'on-accent', 'accent-text', 'team', 'on-team', 'away', 'on-away', 'plate', 'alert', 'mark'], home: ['shirt', 'trim', 'number', 'panel'], visitors: ['shirt', 'trim', 'number', 'panel'], logo: ['ball', 'line', 'hole'], arena: ['arena', 'ground', 'stand', 'steel', 'line', 'apron', 'paint', 'mark', 'pad', 'board', 'boardText', 'boardEdge', 'you', 'high', 'medium'], comic: ['shadow', 'glow', 'outline'] };
  (Array.isArray(colours) ? colours : []).forEach((c) => {
    if (!/^[a-z][a-z0-9-]*$/.test(c.id || '')) wrong('colours', `id ${JSON.stringify(c.id)}`, 'use small letters, numbers and dashes only.');
    text('colours', `${c.id}, name`, c.name); asset('colours', `${c.id}, crowd`, c.crowd); oneOf('colours', `${c.id}, mode`, c.mode, ['dark', 'light']);
    [0, 1].forEach((i) => colour('colours', `${c.id}, sample ${i + 1}`, (c.sample || [])[i]));
    for (const part in model) for (const key of model[part]) colour('colours', `${c.id}, ${part}, ${key}`, (c[part] || {})[key]);
    if (!Array.isArray((c.arena || {}).wood) || c.arena.wood.length !== 3 || !c.arena.wood.every(Number.isFinite)) wrong('colours', `${c.id}, arena, wood`, 'needs three numbers: hue, saturation and lightness.');
  });

  // game.json
  const start = game.start || {};
  oneOf('game', 'start, colours', start.colours, ids); oneOf('game', 'start, players', start.players, [5, 1]); oneOf('game', 'start, difficulty', start.difficulty, ['rookie', 'pro', 'allstar']); oneOf('game', 'start, minutes', start.minutes, [2, 3, 5]);
  for (const side of ['home', 'visitors']) {
    const team = game[side] || {}; text('game', `${side}, name`, team.name); text('game', `${side}, short`, team.short);
    const players = list('game', `${side}, players`, team.players); if (players.length !== 5) wrong('game', `${side}, players`, `needs 5 players, but has ${players.length}.`);
    players.forEach((p, i) => { if (!Number.isInteger(p.number) || p.number < 0 || p.number > 99) wrong('game', `${side}, player ${i + 1}, number`, 'needs a whole number from 0 to 99, without quotes.'); if ((p.name || '').length > 9) notes.push(`"${p.name}" is long for the back of a jersey and will be printed small.`); });
  }
  list('game', 'boards', game.boards);

  // media.json
  if (!(media.volume >= 0 && media.volume <= 100)) wrong('media', 'volume', 'needs a number from 0 to 100.');
  list('media', 'songs', media.songs).forEach((s, i) => asset('media', `songs ${i + 1}`, s));
  const loading = media.loading || {}; if (loading.song) asset('media', 'loading, song', loading.song);
  for (const key of ['seconds', 'secondsPerPicture']) if (!(loading[key] >= 1)) wrong('media', `loading, ${key}`, 'needs a number of 1 or more.');
  const pictures = list('media', 'loading, pictures', loading.pictures); if (!pictures.length) notes.push('The loading screen has no pictures.');
  pictures.forEach((p, i) => {
    const where = `loading, picture ${i + 1}`; asset('media', `${where}, file`, p.file); oneOf('media', `${where}, layout`, p.layout, ['fill', 'whole', 'corner']);
    if (p.layout !== 'fill') colour('media', `${where}, background`, p.background); if (p.logo) colour('media', `${where}, logo`, p.logo);
    if (p.focus && !/^\d+% \d+%$/.test(p.focus)) wrong('media', `${where}, focus`, 'needs to look like "50% 30%".');
  });
  for (const file of [...(media.songs || []), ...pictures.map((p) => p.file)]) if (typeof file === 'string' && exact(file) && fs.statSync(at(file)).size > 12e6) notes.push(`${file} is larger than 12 MB and will load slowly.`);

  if (!errors.length) updatePage(content);
  return { errors, notes };
}

/** Rewrites index.html only when something in it is out of date. */
function updatePage(c) {
  const file = at('index.html'), before = fs.readFileSync(file, 'utf8');
  const safe = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const links = (c.links || []).map((l) => `<a href="${safe(l.url)}">${safe(l.name)}</a>`).join(' ');
  const after = before
    .replace(/<title>[^]*?<\/title>/, () => `<title>${safe(c.name)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, (_, head) => `${head}${safe(`${c.name}, ${c.role.charAt(0).toLowerCase()}${c.role.slice(1)}.`)}`)
    .replace(/<div class="plain">[^]*?<\/div>/, () => `<div class="plain">
    <h1>${safe(c.name)}</h1>
    <p>${safe(c.role)}</p>${c.email ? `
    <p><a href="mailto:${safe(c.email)}">${safe(c.email)}</a></p>` : ''}
    <p>${links}</p>
    <p>The menus and the game need JavaScript.</p>
  </div>`);
  if (after !== before) fs.writeFileSync(file, after);
}

function report({ errors, notes }) {
  for (const e of errors) console.log(`  Fix:  ${e}`);
  for (const n of notes) console.log(`  Note: ${n}`);
  console.log(errors.length ? `\n${errors.length === 1 ? '1 thing' : `${errors.length} things`} to fix in data/.` : 'All data files are fine.');
}

module.exports = { check, report };
if (require.main === module) { const result = check(); report(result); process.exitCode = result.errors.length ? 1 : 0; }
