/**
 * Starts the site: reads the files in data/, then runs the scripts below in order.
 * Everything that is likely to change lives in data/, so the scripts never need editing for that. See README.md.
 */
(function () {
  'use strict';
  const FILES = ['content', 'game', 'media', 'colours'];
  const SCRIPTS = ['vendor/three.min.js', 'assets/players.js', 'assets/hero.js',
    ...['config', 'data', 'settings', 'moves', 'engine', 'logo', 'toon', 'arena', 'joints', 'figure', 'fold', 'hero', 'throne', 'cape', 'scenes', 'stage', 'audio', 'player', 'menu', 'main'].map((name) => `js/${name}.js`)];
  const Hoops = (window.Hoops = { DATA: {}, fetched: {} });

  /** "position 120" means little in a long file; a line number does not. */
  function lineOf(text, error) {
    const at = /position (\d+)/.exec(error.message), line = /line (\d+)/.exec(error.message);
    return line ? Number(line[1]) : at ? text.slice(0, Number(at[1])).split('\n').length : 0;
  }
  async function read(name) {
    const file = `data/${name}.json`;
    let answer; try { answer = await fetch(file, { cache: 'no-cache' }); } catch { throw new Error(`${file} could not be loaded.`); }
    if (!answer.ok) throw new Error(`${file} could not be found.`);
    const text = await answer.text();
    try { return (Hoops.DATA[name] = JSON.parse(text)); } catch (error) {
      const line = lineOf(text, error);
      throw new Error(`${file} has a mistake${line ? ` on or just before line ${line}` : ''}. Usually a comma or a quote mark is missing, or there is a comma after the last item.`);
    }
  }
  function add(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script'); s.src = src; s.async = false;
      s.onload = resolve; s.onerror = () => (SCRIPTS.indexOf(src) < 3 ? resolve() : reject(new Error(`${src} could not be loaded.`))); // without the first three the menus still work
      document.body.append(s);
    });
  }
  function stop(error) {
    const box = document.createElement('div'); box.className = 'problem'; box.setAttribute('role', 'alert');
    const title = document.createElement('h1'), text = document.createElement('p'), help = document.createElement('p');
    title.textContent = 'The site could not start';
    if (location.protocol === 'file:') text.textContent = 'It was opened as a file, and browsers do not let files load each other. In this folder, run "npm start" and open the address it prints.';
    else { text.textContent = error.message; help.textContent = 'Working on the site? Run "npm run check" in its folder for a full list of mistakes.'; }
    box.append(title, text, help); document.body.append(box); console.error(error);
  }

  // Begin downloading the scripts at once; they run when the data has arrived.
  for (const href of SCRIPTS) document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: 'script', href }));
  for (const name of FILES) { Hoops.fetched[name] = read(name); Hoops.fetched[name].catch(() => {}); }

  /** The page colours of every scheme, as variables for the stylesheets. `first` is the one for a first visit, from data/game.json. */
  function paint(schemes, first) {
    const style = document.createElement('style');
    style.textContent = schemes.map((s) => `${s.id === first ? ':root, ' : ''}:root[data-theme="${s.id}"] { color-scheme: ${s.mode === 'light' ? 'light' : 'dark'}; ${Object.entries({ ...s.page, high: s.arena.high }).map(([k, v]) => `--${k}: ${v};`).join(' ')} }`).join('\n');
    document.head.append(style);
  }

  Promise.all(FILES.map((name) => Hoops.fetched[name])).then(async ([content, game, , colours]) => {
    document.title = content.name; paint(colours, colours.some((s) => s.id === game.start.colours) ? game.start.colours : colours[0].id);
    await Promise.all(SCRIPTS.map(add));
    setTimeout(() => Hoops.loaded(), 1500); // in case the arena never reports that it is ready
  }).catch((error) => { if (Hoops.cancelLoading) Hoops.cancelLoading(); stop(error); });
})();
