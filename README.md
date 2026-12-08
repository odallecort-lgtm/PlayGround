# SimCity 2000 3D

A complete, playable isometric city builder that runs entirely in the browser. Zone a lived-in island town, keep the power and water flowing, fund police, fire and health services, balance the budget, and grow Willmott's Bay into a new-millennium metropolis.

Built with Three.js and vanilla JavaScript. There is no build step and no network dependency at runtime — Three.js and the fonts are vendored locally.

## Run it

Serve the folder with any static web server, then open `index.html`:

```bash
python3 -m http.server 3002
# http://localhost:3002
```

## What's in the city

- 36 × 36 tile island with procedural water, terrain, trees, clouds, boats, and a lighthouse
- Residential, commercial, and industrial zoning with demand-driven growth and upgrades
- Roads, parks, schools, police stations, fire stations, hospitals, power plants, water towers, and bulldozing
- Department funding for roads, parks, education, safety, health, and utilities
- Population, jobs, approval, land value, pollution, taxes, daily income and expenses
- Fires and emergency response, plus city history, annual almanac newspapers, and milestones
- Day/night cycle, traffic, smoke, minimap, ambient audio, and a year-2000 newspaper aesthetic
- Local autosave plus manual save/load, budget and help dialogs, pause and 1×/2×/3× speed
- Responsive desktop and mobile layouts with touch pan, pinch zoom, and two-finger orbit

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Pan | Drag / WASD / arrow keys | One finger drag (Inspect tool) |
| Zoom | Scroll / `+` / `−` | Pinch |
| Orbit | Right-drag / `Q` / `E` | Two-finger twist |
| Select tool | `1`–`9`, `P`, `F`, `Y`, `0` | Tap the toolbar |
| Pause / resume | `Space` | Tap speed controls |
| Budget | `B` | Tap the funds stat |
| City almanac | `N` | Menu → City almanac |
| Help | `H` | Menu → How to play |
| Menu / save | `M` | Top-right menu button |
| Cancel / inspect | `Esc` | Inspect tool |

Each January the game pauses for the new edition of the *Willmott's Bay Tribune*, summarising population growth, approval, city finances, and the year ahead. Saves use browser local storage under `simcity2000.save.v1` and autosave as you play.

## Credits

- Three.js is included under `js/three-LICENSE.txt`.
- Architecture and gameplay code are original to this project.

<!-- omgithub:readme:start -->
## 🚀 Build, play, and remix with OMGithub

**Created using [OMGithub.com](https://go.ondev.store/).**

[![OMGithub](https://img.shields.io/badge/OMGithub-Open%20project-orange?style=for-the-badge)](https://go.ondev.store/odallecort-lgtm/PlayGround)
[![GitHub](https://img.shields.io/badge/GitHub-Source-181717?logo=github&style=for-the-badge)](https://github.com/odallecort-lgtm/PlayGround)

- 🎮 [Open the project](https://go.ondev.store/odallecort-lgtm/PlayGround).
- ✨ [Remix this project](https://go.ondev.store/odallecort-lgtm/PlayGround?remix=1).
- 💻 [Explore the source](https://github.com/odallecort-lgtm/PlayGround).
- 🛠️ [Check build runs](https://github.com/odallecort-lgtm/PlayGround/actions).
- 🐛 [Report an issue](https://github.com/odallecort-lgtm/PlayGround/issues).
- 👤 [Explore the creator's projects](https://go.ondev.store/odallecort-lgtm).
- 🌍 [Create with OMGithub](https://go.ondev.store/).
<!-- omgithub:readme:end -->
## Process lifecycle

- Run long-lived servers and watchers in a persistent session such as tmux.
- Do not background them in bounded commands without explicit detachment and cleanup.
- After a timeout, inspect the process and endpoint before retrying or claiming failure.

## Linux browser and WebGPU capture

- Use the preinstalled `playwright-cli` executable from Actions or SSH.
- Use its headed Chromium, persistent Xvfb display, and SwiftShader configuration.
- Run `playwright-cli open http://localhost:3002` for the Pascal development server.
- Load a saved scene. Wait for actual geometry and the active WebGPU renderer.
- Run `playwright-cli screenshot --filename=screenshots/linux.png` after creating the output directory.
- Inspect the image. Reject loading screens, empty grids, and blank canvases.
- Report SwiftShader as CPU software rendering. Do not claim GPU hardware acceleration.
- Inspect `$HOME/.local/share/omgithub-playwright/linux.json` for launch settings.
- Use `playwright-cli --help` for commands and named sessions. Pass configuration only to `open`.

## Mobile browser games

- Support Android and iOS phones and tablets with responsive layouts and usable touch controls.
- Keep gameplay and controls visible within safe areas and avoid browser gesture conflicts.
- Add tilt controls only when appropriate; offer touch alternatives and request iOS motion permission from a user gesture when needed.
- Follow explicit device and control requirements in the user request.
