/**
 * Hands the files in data/ to the rest of the site: Hoops.CONTENT, Hoops.TEAMS, Hoops.THEMES and Hoops.PALETTE.
 * Optional parts may be left out of the files; they are filled in here.
 */
(function (Hoops) {
  'use strict';
  const { content, game, colours } = Hoops.DATA, list = (x) => (Array.isArray(x) ? x : []);

  Hoops.CONTENT = { summary: '', email: '', ...content };
  for (const key of ['links', 'menu', 'career', 'projects', 'audits', 'skills', 'writing']) Hoops.CONTENT[key] = list(content[key]);
  Hoops.CONTENT.projects = Hoops.CONTENT.projects.filter((g) => list(g.items).length); Hoops.CONTENT.skills = Hoops.CONTENT.skills.filter((g) => list(g.items).length);

  /** Each scheme: page colours for the stylesheets (added by start.js), and these for the arena, uniforms and drawing style. */
  Hoops.THEMES = Object.freeze(Object.fromEntries(colours.map((c) => [c.id, { name: c.name, sample: c.sample, palette: c.arena, comic: c.comic, crowd: c.crowd, teams: [{ ...c.home, logo: c.logo }, c.visitors] }])));

  // Always hold the current scheme; setTheme() fills them in place.
  Hoops.PALETTE = {};
  Hoops.TEAMS = [game.home, game.visitors].map((t) => ({ name: t.name, short: t.short, players: t.players }));

  /** Makes a scheme current. The page follows at once; the 3D objects repaint themselves afterwards. */
  Hoops.setTheme = (id) => {
    const theme = Hoops.THEMES[id];
    Hoops.theme = id; Object.assign(Hoops.PALETTE, theme.palette); theme.teams.forEach((t, i) => Object.assign(Hoops.TEAMS[i], t));
    document.documentElement.dataset.theme = id;
  };
  Hoops.setTheme(Hoops.THEMES[game.start.colours] ? game.start.colours : colours[0].id);
})(window.Hoops);
