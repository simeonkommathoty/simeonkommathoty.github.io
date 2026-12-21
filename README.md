# simeonkommathoty.github.io

Simeon Kommathoty's portfolio: a scroll-driven "flight log" built with three.js. Each section of the page is a waypoint the drone flies to.

Plain static files, served by GitHub Pages from `main`. There is no build step.

## Files

| File | What it is |
| --- | --- |
| `index.html` | All page content: waypoints, the debrief section and case-study dialogs |
| `ui.js` | Page behaviour that works without 3D: dialogs, card details, reveal on scroll. It also decides whether to load the scene |
| `main.js` | The three.js world and flight. Loaded on demand by `ui.js` |
| `style.css` | Styles for the main page, including plain mode |
| `resume.html` | Source for `resume.pdf` (one US Letter page) |
| `notes/hyderabad.html` | The full essay behind stop V1 (city systems), with a schematic network map |
| `og.png` | The 1200×630 preview image for link shares |

## Waypoints

The sections inside `<main>` map one to one onto the flight's stops: T/O, WP1–WP3 (work), L1 (leadership), P1–P2 (projects), V1 (city systems) and LDG. `main.js` has one entry per stop in `STOPS`, `ATMOS`, `CAM`, `SHIFT`, `SHIFTY`, `WPT` and `NEXT`. To add or remove a stop, change all of these together.

Content after `</main>` (the debrief) is outside the flight: the drone stays parked on the runway.

## Plain mode

`?plain` shows the page without 3D. The page also falls back to plain mode on its own when the browser has no WebGL or the scene fails to load. `prefers-reduced-motion` keeps the 3D but removes easing and motion effects.

## Testing helpers

- `?snap#energy`: jump straight to a stop, with no easing.
- `?at=3.5`: pin the flight to a position between stops.

## Rebuilding the résumé PDF

After editing `resume.html`, regenerate `resume.pdf` with Playwright (needs Node):

```bash
npx playwright pdf --paper-format Letter --wait-for-timeout 1500 "file://$PWD/resume.html" resume.pdf
```

Or open `resume.html` in a browser and choose **Print → Save as PDF**, with margins set to none.

When assets change, bump the `?v=` numbers in `index.html` so browsers don't serve stale copies.
