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
  image preview, magnetic buttons, top bar hide/show + progress line, NPT clock, moon phase, the live GitHub
  "Recently pushed" feed (cached 30 min in sessionStorage), copy-email, backtick/Escape terminal keys, and the
  dot-matrix earth texture (Natural Earth land from the world-atlas CDN; falls back to the built-in texture).
- **`js/app.js`**: the `AvinTerm` class, `customCommands`, `Earth3D` (Three.js, real-time rotation + lunar
  cycle), easter-egg effects, and `showNotification()` toasts. The terminal is a top drawer: dragging is
  disabled and expand toggles the `.is-expanded` class.
- **`js/term-ui.js`** (loaded after app.js): how the terminal presents things. Overrides `help`, `about`,
  `skills`, `projects [filter]`, `project <name>` (fuzzy), `certs`, `cert <n>`, `achievements`, `courses`,
  `contact`, `resume`, `commands`; adds `show <name>` (opens the project on the page via `window.openProject`),
  `copy email`. Output is laid out as readable documents (`.t-*` classes); command names are quiet links,
  "did you mean" (`window.TermUI.notFound`), ghost completion (→ accepts), Ctrl+L, Ctrl+C.
- **`js/doom.js`**: the `destroy` easter egg (`window.runDestroySequence`): full-screen globe, asteroid with
  trail + reticle, impact, then the planet disintegrates into its own land dots (needs `window.__earthLand`
  from site.js) with tumbling rocks and a collapsing core; CRT off, reboot log, full restore. Esc aborts.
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
- `aboutParagraphs`, `stats` (rendered as the facts list), `contact` (email, location, socials)
- `skills`: one row per key in the Toolkit spec sheet (commas inside parentheses are kept together)
- `projects`: keyed object used by both the page and the terminal. Page fields: `name`, `summary`,
  `tech`, `features`, `kind` (any of `web`, `ai`, `hardware`, `security` for the filters), `image`
  (optional, used for the hover preview), `demo` (`"N/A"` hides it), `github` (empty string = private)
- `githubFeed`: `{ enabled, count, exclude: [repo names] }`

**`docs/achievements.json`**: certifications etc. for the `certs` / `achievements` commands.

## External Dependencies

Loaded via CDN in `index.html` (no npm/package.json):
- Font Awesome 6.4.0 (icons)
- Three.js r128 (3D earth globe in hero section)
- Google Fonts: Instrument Serif, IBM Plex Sans, IBM Plex Mono
- simple-icons@16 via jsDelivr (toolkit logos, used as CSS masks; map in `LOGOS` in site.js)
- world-atlas@2 land-110m.json via jsDelivr (earth texture)
- GitHub REST API, unauthenticated (Recently pushed feed)
