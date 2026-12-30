# Shivang Rawat: portfolio

A portfolio that plays like a console basketball game: a loading screen with music, a title screen, a menu with your career, projects, audits, tech stack and contact details, and a real 5v5 or 1v1 match in 3D.

**You change the site by editing the files in the `data` folder.** You never need to touch the code for that.

- [Run it on your computer](#run-it-on-your-computer)
- [Change what the site says](#change-what-the-site-says)
- [Change the game](#change-the-game)
- [Change songs and loading pictures](#change-songs-and-loading-pictures)
- [Change colours](#change-colours)
- [Put it online](#put-it-online)
- [When something goes wrong](#when-something-goes-wrong)
- [How the code is organised](#how-the-code-is-organised)

## Run it on your computer

You need one thing: **Node.js 18 or newer**. The site has no other packages, so there is no `npm install` step.

1. Install Node.js from [nodejs.org](https://nodejs.org) (choose the LTS version). To check that it worked, open a terminal and run `node -v`. It should print a number such as `v22.11.0`.
2. Unzip the project and open a terminal in its folder:
   ```
   cd shivang-portfolio
   ```
3. Start the site:
   ```
   npm start
   ```
4. Open the address it prints, normally <http://localhost:3000>.

Leave the terminal open while you work. **Every time you save a file, the page reloads by itself.** Press `Ctrl + C` to stop.

Opening `index.html` with a double-click does not work, because browsers do not let files on your computer load each other. Always use `npm start`.

| Command | What it does |
| --- | --- |
| `npm start` | Runs the site and reloads it when you save. To use another port: `PORT=5000 npm start` (Windows PowerShell: `$env:PORT=5000; npm start`) |
| `npm run check` | Looks for mistakes in the `data` folder and tells you where they are |
| `npm test` | Does the check, then plays hundreds of simulated games to test the rules |

## Change what the site says

Any text editor works. [VS Code](https://code.visualstudio.com) is free and underlines mistakes while you type.

| File | What is in it |
| --- | --- |
| `data/content.json` | Your name, role, links, jobs, projects, audits, skills and articles |
| `data/game.json` | Player names and numbers, team names, text on the court, default match settings |
| `data/media.json` | Songs, volume and the loading screen |
| `data/colours.json` | The colour schemes |

### Four rules for these files

1. Text goes in "double quotes". Numbers do not: `"high": 3`.
2. Put a comma between items, but **not after the last one**.
3. To use a double quote inside text, write `\"`.
4. To add something, copy an existing item, paste it below, add the comma and change it.

If you slip, `npm start` tells you the file and the line.

### Add a job

In `data/content.json`, find `"career"`. The newest job goes first.

```json
"career": [
  {
    "role": "Senior Auditor",
    "company": "New Company",
    "dates": "Feb 2027 to now",
    "points": [
      "What you did.",
      "What came of it."
    ]
  },
  {
    "role": "Smart Contract Auditor",
```

Write dates as `Oct 2024 to Dec 2024`, `Jan 2025 to now` or `May 2024`. Short company names look best on the tabs, up to about 14 letters.

### Add a project

Find `"projects"`. Projects are in groups; add to one of them, or copy a whole group to make a new one.

```json
{
  "group": "Smart contracts",
  "items": [
    { "name": "My Project", "text": "One sentence about it.", "url": "https://github.com/..." }
  ]
}
```

New projects also appear as basketballs on the 3D racks, in the project count, and in the game, where every basket brings up the next project.

### Add an audit

```json
{ "name": "Protocol Name", "platform": "Cantina", "high": 2, "medium": 1, "url": "https://..." }
```

The totals and the 3D shot chart work themselves out. `"allAudits"` is the link of the button under the list.

### Everything else in `content.json`

| Part | Good to know |
| --- | --- |
| `name`, `role`, `summary` | The name and role are on the title screen and menu, the summary is on My Career |
| `email` | Used on the contact screen and by the message form |
| `links` | The buttons on the contact screen. The one named exactly `Resume` is also the button on My Career |
| `menu` | Order, names and descriptions of the menu items. Remove a line to hide that screen. Keep each `id` as it is. With an empty `text`, the site writes its own description |
| `skills` | Groups of technologies. They also run along the boards around the court |
| `writing` | Articles on the contact screen |

A list that is empty hides its screen or section. For example, `"audits": []` removes Audits from the menu.

## Change the game

In `data/game.json`:

| Part | What it does |
| --- | --- |
| `start` | What a first visit begins with. `colours`: the `id` of a scheme. `players`: `5` or `1` a side. `difficulty`: `"rookie"`, `"pro"` or `"allstar"`. `minutes`: `2`, `3` or `5`. Later visits remember the visitor's own choices |
| `courtText` | The words painted along the front of the court |
| `boards` | Words on the boards around the court, such as `["Open to work", "Say hello"]`. When empty, your skills are shown |
| `home`, `visitors` | `name` is shown when a match starts (`YOU` and `AWAY`), `short` is for the scoreboard |
| `players` | Five on each side. The name goes on the back of the jersey, the number on both sides. **The first home player is you.** Names of up to 9 letters look best |

## Change songs and loading pictures

### Songs

1. Copy the song (`.mp3` or `.m4a`) into the `assets` folder. Use a simple name without spaces, such as `song-8.mp3`.
2. Add it to `"songs"` in `data/media.json`:
   ```json
   "songs": [
     "assets/song-7.mp3",
     "assets/song-8.mp3"
   ]
   ```

Songs play in a random order. To remove one, delete its line. `volume` is the starting volume, from 0 to 100.

### Loading screen

| Part | What it does |
| --- | --- |
| `seconds` | How long the logo takes to fill before "Press any key or scroll" appears |
| `secondsPerPicture` | How long each picture stays |
| `song` | The song that plays there. Use `""` for none |
| `pictures` | One or more pictures, shown in this order. Each visit starts with a different one |

Copy new pictures into `assets/loading` and add a line. `.webp` and `.jpg` files about 1600 pixels wide are a good size.

```json
{ "file": "assets/loading/new.webp", "layout": "fill", "focus": "50% 30%" }
```

- `layout`: `"fill"` covers the screen and suits photos and tall pictures. `"whole"` shows the complete picture in the middle. `"corner"` shows the complete picture from the bottom left.
- `focus` (with `fill`): the part that must stay visible, from left to right and from top to bottom.
- `background` (with `whole` and `corner`): the colour around the picture. Use the picture's own background colour.
- `logo`: colour of the large logo behind the picture. It only shows if the picture has a transparent background. Leave it out for none.

## Change colours

`data/colours.json` holds the three schemes from the menu. Colours are written like `"#861A2E"`; search the web for "colour picker" to choose one. To add a scheme, copy a complete one, give it a new `id` and `name`, and change its colours.

| Part | Where you see it |
| --- | --- |
| `page` | The menus. `ink` is the background, `text` the text, `accent` the slanted line and the logo, `team` the title screen, `plate` the bar behind the selected item, `mark` what sits on that bar. A name that starts with `on-` is the text on top of that colour |
| `home`, `visitors` | The uniforms |
| `logo` | The logo on the court |
| `arena` | The court, stands and boards. `wood` is hue (0 to 360), saturation and lightness (0 to 100) |
| `comic` | The colour of shadows, light edges and outlines |
| `sample` | The small two-colour square in the menu |
| `mode` | `"dark"` or `"light"` |
| `crowd` | The picture of the crowd. A new scheme can use one of the three existing pictures |

Keep a strong difference between text and background so that everything stays easy to read.

## Put it online

> **Before you make the site public:** the songs and the loading pictures belong to other people. Ask for permission and give credit, or replace them with ones you may use. Everything in `assets` can be downloaded by anyone who visits, and by anyone who can see the repository.

The site is a plain folder, so any web host works.

**Netlify, by drag and drop.** Run `npm run check`, then drag the whole folder onto [app.netlify.com/drop](https://app.netlify.com/drop).

**Netlify or Vercel, from GitHub.** Push the folder to a repository and import it. Netlify reads its settings from `netlify.toml`. On Vercel, choose the preset "Other", the build command `npm run check` and the output directory `.`. After that, every push updates the site. A mistake in `data` stops the update, and the version that is online stays as it is.

**GitHub Pages.** Push the folder, then open Settings, Pages, and publish the main branch from the root folder. Run `npm run check` before you push, because GitHub Pages does not.

## When something goes wrong

| What you see | What to do |
| --- | --- |
| "The site could not start" | The page names the file and the line. Usually a comma is missing, or there is one after the last item |
| `npm` or `node` is not recognised | Node.js is not installed, or the terminal was open while you installed it. Close it and open a new one |
| A song or picture is missing | Run `npm run check`. Capital and small letters in file names must match exactly |
| No sound at first | Browsers allow sound only after a click, tap or key press. Scrolling does not count |
| No 3D court | Turn on graphics or hardware acceleration in the browser settings. The menus work without it |
| A change does not show online | Wait a minute and reload with `Ctrl + Shift + R` (`Cmd + Shift + R` on a Mac) |
| The colours or match length differ from `game.json` | The browser remembers your last choice. Try a private window |

## How the code is organised

Plain JavaScript and CSS, with no build step. three.js is included in `vendor`.

| File | Job |
| --- | --- |
| `js/start.js` | Reads `data/`, then runs the other scripts in order |
| `js/data.js` | Hands the data to the rest of the code |
| `js/loading.js`, `css/loading.css` | Loading screen |
| `js/menu.js`, `css/menu.css` | Title, menu, all screens, pause and result |
| `js/audio.js`, `js/player.js`, `css/player.css` | Sound and the music player |
| `js/main.js`, `css/game.css` | Connects everything: match camera, score, controls |
| `js/engine.js`, `js/config.js` | Rules, physics and computer players; court size, difficulty and shot timing |
| `js/moves.js`, `js/figure.js` | Shooting, dunking and dribbling animations; the players and their poses on the menus |
| `js/joints.js` | Collarbones, shoulders, elbows, knees and wrists: extra bones that keep the joints full, and top speeds that keep them from snapping |
| `js/hero.js`, `assets/hero.js` | You: body, fingers and hair. The faces are `assets/hero.webp` (calm), `hero-stern.webp` (throne, after a loss) and `hero-smile.webp` (after a win) |
| `js/fold.js` | The folded arms of Contact: every joint and finger, and where shirt and muscle give way |
| `js/throne.js` | The throne, stairs and cape on the title screen |
| `js/cape.js` | The cape he wears on My Career and Contact: a simulated cloth with a fur border, a collar and a gold chain. Its cut and the wind are set at the top, in `SHAPES` |
| `js/arena.js`, `js/stage.js`, `js/scenes.js` | Court, crowd and lights; cameras; the scene behind each screen |
| `js/toon.js`, `js/logo.js`, `js/settings.js` | Comic drawing style; the logo on the court; saved match choices |
| `tools/serve.js`, `tools/check.js` | `npm start` and `npm run check` |
| `tests/engine.test.js` | Plays full games without a browser and checks the rules |

**The logo** is drawn in four places, so change them together: `assets/logo.svg`, `assets/favicon.svg` (browser tab), the end of `css/base.css` (menus) and `js/logo.js` (court).

`npm run check` and `npm start` also copy your name, role and links into `index.html`, for search engines and visitors without JavaScript. Do not edit those lines by hand.

Credits: 3D by [three.js](https://threejs.org) (MIT licence). The player bodies are based on the public domain [MakeHuman](http://www.makehumancommunity.org) model. Fonts: Barlow Condensed and Geist.
