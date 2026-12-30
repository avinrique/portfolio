# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Single-page portfolio in vanilla HTML, CSS and JavaScript. No frameworks, no build step, no tests.
The page is an editorial layout (warm black, bone text, amber accent) with a drop-down terminal
(AvinTerm, 60+ commands) opened with the backtick key, the `terminal` button, or the floating button.

## Development Commands

```bash
# Serve locally (required: portfolio.json is loaded with XHR)
python3 -m http.server 8000
```

## Architecture

- **`index.html`**: markup only, plus a synchronous XHR that loads `portfolio.json` into `window.portfolioData`.
- **`js/site.js`**: renders every page section from `portfolio.json` and owns the motion: hero word reveal,
  section title letter reveal, scroll reveals (`[data-reveal]`), project filter + accordion, cursor-trailing
  image preview, magnetic buttons, top bar hide/show + progress line, NPT clock, live Sun/Moon readout, the live
  GitHub feed (cached 30 min in sessionStorage), copy-email, backtick/Escape terminal keys, and the
  dot-matrix earth texture (Natural Earth land from the world-atlas CDN) and NASA Moon maps for the hero globe
  (both fall back to the built-in textures).
- **`js/sky.js`** (loaded first): real Sun, Earth and Moon positions for any moment, plus orientations as
  quaternions. No DOM, no Three.js; also `require`-able from Node. Checked against JPL Horizons (about 0.01 degrees),
  so re-check against it if you touch the maths. Everything astronomical on the page goes through `Sky`.
- **`js/toolkit.js`**: the orbit next to the toolkit list. Ring = how many projects use the skill, worked out from
  each project's `tech` (synonyms in `ALSO`) and optional `uses`.
- **`js/lunar.js`**: the `lunar` / `moon` / `luna` command (`window.runLunar`, also a button under the globe). One
  continuous shot: the Moon now, a month at one day per second, back to live. Timing constants are at the top.
  Imagery loads on demand; stand-ins come from the hero globe. Reduced motion shows the live Moon only.
- **`js/app.js`**: the `AvinTerm` class, `customCommands`, `Earth3D` (Three.js; true positions from `Sky`, only the
  Earth-Moon gap is shortened; `bestView()` picks the side we watch from; drag to look), easter-egg effects, and `showNotification()` toasts. The terminal is a top drawer: dragging is
  disabled and expand toggles the `.is-expanded` class.
- **`js/term-ui.js`** (loaded after app.js): how the terminal presents things. Overrides `help`, `about`,
  `skills`, `projects [filter]`, `project <name>` (fuzzy), `certs`, `cert <n>`, `achievements`, `courses`,
  `contact`, `resume`, `commands`; adds `show <name>` (opens the project on the page via `window.openProject`),
  `copy email`. Output is laid out as readable documents (`.t-*` classes); command names are quiet links,
  "did you mean" (`window.TermUI.notFound`), ghost completion (→ accepts), Ctrl+L, Ctrl+C.
- **`js/doom.js`**: runs the `destroy` easter egg (`window.runDestroySequence`, also the button under the hero
  globe): HUD and cues, synthesised sound (M, off by default), CRT off, reboot log, full restore. Esc aborts.
  Times a heavy frame first and picks a render resolution to suit the GPU. Falls back to a text version without
  WebGL2, with reduced motion, or if the imagery fails to load.
- **`js/doom-film.js`** (injected by doom.js on demand, never on page load): the film renderer. Own canvas and
  WebGL2 context. `DoomFilm.create(canvas)` resolves to `{ render(t), size, track, cost, dispose, ... }`; a frame is
  a pure function of `t`, so any moment can be inspected from the console. Passes: HDR scene (pre-fractured
  crust, mantle, asteroid, debris) -> ray-marched volume -> atmosphere -> bloom, shafts -> ACES grade, FXAA, grain.
  Timing constants (`IMPACT`, `CUT`, `BREAK`, `FLASH`) are at the top.
- **`css/site.css`**: page styles. Design tokens live in `:root`.
- **`css/terminal.css`**: terminal drawer, toasts, and keyframes used by terminal commands
  (`rainbow-bg`, `textGlitch`, `tvStatic`, `tvFlicker`, `explosionGrow`, `moonOrbit`, ...).

### AvinTerm commands (`js/app.js`)

1. Built-ins: the `processCommand()` switch (`clear`, `echo`, `cat`, `ls`, `help`, `about`, `skills`,
   `projects`, `project`, `github`, `demo`, `code`, ...).
2. Custom: the `customCommands` object passed to `new AvinTerm()`.

Resolution order: aliases → custom commands → built-in switch → "command not found".
To add one: add a handler to `customCommands` and its name to `this.availableCommands` in `initializeCommands()`.

### Key globals

`window.portfolioData`, `window.terminal` (AvinTerm), `window.earth3D` (has a `paused` flag that site.js
sets when the globe is off-screen), `window.showNotification`.

## Data-Driven Content

**`portfolio.json`** holds all content:
- `name`, `alias`, `heroLine` (HTML allowed, `<em>` is highlighted), `tagline`, `avatarUrl`, `resumeFile`
- `aboutParagraphs`, `stats` (rendered as the facts list), `contact` (email, location, socials, `coords` for the pulse on the globe)
- `experience`: `{ when, title, org, url, points[] }` rows for the Experience section and the `experience` command
- `skills`: one row per key in the Toolkit spec sheet (commas inside parentheses are kept together)
- `projects`: keyed object used by both the page and the terminal. Page fields: `name`, `summary`,
  `tech`, `features`, `kind` (any of `web`, `ai`, `hardware`, `security` for the filters), `image`
  (optional, hover preview and open detail), `role`, `how` (a paragraph), `flow` (list of steps, drawn as a chain), `uses` (extra skills for the orbit), `demo` (`"N/A"` hides it), `github` (empty string = private)
- `githubFeed`: `{ enabled, count, exclude: [repo names] }`

**`docs/achievements.json`**: certifications (Experience section and `certs`), `achievements`.

`assets/images/og.png` is the 1200x630 social preview; regenerate it if the hero line changes.

## External Dependencies

Loaded via CDN in `index.html` (no npm/package.json):
- Font Awesome 6.5.2 (icons)
- Three.js r128 (3D earth globe in hero section)
- Google Fonts: Instrument Serif, IBM Plex Sans, IBM Plex Mono
- simple-icons@16 via jsDelivr (toolkit logos, used as CSS masks; map in `LOGOS` in site.js)
- world-atlas@2 land-110m.json via jsDelivr (earth texture)
- GitHub REST API, unauthenticated (From GitHub feed)
- three-globe@2.31.0 example images via jsDelivr (Earth day/night/topography/water/clouds; about 8 MB when
  `destroy` runs, 2.2 MB when `lunar` runs)
- NASA SVS CGI Moon Kit (LRO colour + elevation, public domain) from assets.science.nasa.gov: hero Moon and `lunar`
