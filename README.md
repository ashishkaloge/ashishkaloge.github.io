# ashishkaloge.github.io

My personal site. My degree is in civil engineering and I build software, so each
part of the site is one piece of civil engineering that you can move, with my own
work inside it.

| Page | What you can do there |
| --- | --- |
| Home | Pull a train through a valley, lift a ship through three locks, open city posters in a small town, give ten bulldozers the same order, open a dam gate that is run by [Agent Cost Guard](https://github.com/ashishkaloge/agent-cost-guard), dig a tunnel from both ends and let the water out of a lake |
| Work | Open twelve projects with their real output, and play one move of a real [Battle of Intelligence](https://github.com/ashishkaloge/battle-of-intelligence) match |
| Maps | Look closely at posters and data maps made with [Map Design](https://github.com/ashishkaloge/map-design), and get the sentence that makes a poster of your own city |
| About | Drill down through my work, where one metre of ground is one month |
| Contact | Finish a railway bridge by filling the form |

The scenes are computer models rendered for this site, and none of them shows a
real place. The city posters and the data maps are drawn from real map data.

## Run it

There is no build step and nothing to install.

```bash
python3 -m http.server 4312
```

Then open <http://localhost:4312>.

## How it is made

- Plain HTML, CSS and browser JavaScript. Every page can be read without JavaScript.
- `_landing/styles/` holds the shared layers `tokens`, `reset`, `primitives`, `components` and `scene`, and one file for each scene.
- `_landing/js/kit.js` starts a figure when it comes near the screen, lets it rest when it leaves, and gives it the theme colours. `_landing/js/scene.js` draws a realistic scene. It puts the moving parts, the water and the light on top of rendered pictures with WebGL 2.
- `_landing/js/figures/` has one script for each scene, and `_landing/js/data/` has the numbers that belong to its pictures.
- `scripts/site-shell.mjs` holds the page list, metadata, header and footer. Run the sync after any change to it, or to a style or script.
- `ashishkaloge/` holds small pages that send visitors on from the old address.

```bash
node scripts/sync-shell.mjs
node scripts/validate-static.mjs
node --test
```

These commands need Node.js 22 or newer. The site itself does not.

Nothing is loaded from another server and there is no tracking.

## Licence and credits

The code is under the [MIT licence](LICENSE). My name, my writing, the rendered
scenes, the product pictures and clips and the logos are not covered by it.

| Material | Credit |
| --- | --- |
| City posters | Map data © OpenStreetMap contributors under the [Open Database Licence](https://www.openstreetmap.org/copyright). Mumbai, Tokyo, San Francisco, Lisbon, Manhattan and Venice also use tiles © OpenMapTiles |
| Voyage map | Coastlines and rivers from Natural Earth, public domain |
| Population map | US Census Bureau estimates, with state outlines from [us-atlas](_landing/assets/atlas/us-atlas-LICENSE.txt) by Michael Bostock under the ISC licence |
| Site fonts | Inter, Plus Jakarta Sans and JetBrains Mono under the [SIL Open Font Licence](_landing/assets/fonts/OFL.txt) |
| Map fonts | EB Garamond and Libre Franklin under the [SIL Open Font Licence](_landing/assets/atlas/OFL.txt) |
