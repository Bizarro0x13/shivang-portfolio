/** Runs the site on this computer and reloads the page when a file changes. Use: npm start, or PORT=5000 npm start */
const http = require('http'), fs = require('fs'), path = require('path'), { check, report } = require('./check.js');
const ROOT = path.join(__dirname, '..'), TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', avif: 'image/avif', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav', woff2: 'font/woff2' };
const pages = new Set(), RELOAD = '<script>new EventSource("/__reload").onmessage = () => location.reload()</script>';

const server = http.createServer((request, response) => {
  if (request.url === '/__reload') {
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }); response.write('\n');
    pages.add(response); request.on('close', () => pages.delete(response)); return;
  }
  let name; try { name = decodeURIComponent(request.url.split(/[?#]/)[0]); } catch { name = '/'; }
  const file = path.join(ROOT, name.endsWith('/') ? `${name}index.html` : name), inside = path.relative(ROOT, file);
  const missing = () => { response.writeHead(404, { 'Content-Type': 'text/plain' }); response.end(`Not found: ${name}`); };
  if (inside.startsWith('..') || inside.split(path.sep).some((part) => part.startsWith('.'))) { missing(); return; }
  fs.stat(file, (error, stat) => {
    if (error || !stat.isFile()) { missing(); return; }
    const headers = { 'Content-Type': TYPES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes' };
    if (inside === 'index.html') { response.writeHead(200, headers); response.end(fs.readFileSync(file, 'utf8').replace('</body>', `${RELOAD}\n</body>`)); return; }
    const part = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || ''); // browsers ask for songs in parts
    if (part && Number(part[1]) < stat.size) {
      const from = Number(part[1]), to = Math.min(part[2] ? Number(part[2]) : stat.size - 1, stat.size - 1);
      response.writeHead(206, { ...headers, 'Content-Range': `bytes ${from}-${to}/${stat.size}`, 'Content-Length': to - from + 1 });
      fs.createReadStream(file, { start: from, end: to }).pipe(response); return;
    }
    response.writeHead(200, { ...headers, 'Content-Length': stat.size }); fs.createReadStream(file).pipe(response);
  });
});

let port = Number(process.env.PORT) || 3000, last = port + 20;
server.on('error', (error) => { if (error.code === 'EADDRINUSE' && port < last) server.listen(++port); else throw error; });
server.on('listening', () => { console.log(`\nThe site is running at http://localhost:${port}\nEdit the files in data/ and save: the page reloads by itself. Press Ctrl+C to stop.\n`); report(check()); });
server.listen(port);

let timer; // editors often write a file twice, so wait a moment
for (const folder of ['data', 'js', 'css', 'assets', 'assets/loading']) {
  if (fs.existsSync(path.join(ROOT, folder))) fs.watch(path.join(ROOT, folder), () => { clearTimeout(timer); timer = setTimeout(() => { report(check()); for (const page of pages) page.write('data: reload\n\n'); }, 150); });
}
