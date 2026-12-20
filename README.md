# Cinderwing Canyon Run

A complete, original flight game that runs offline in a desktop browser
from plain static files — no build step, no network, no libraries. A
hand-rolled WebGL1 renderer draws a low-poly island at sunset; a 2D canvas
draws the lit instruments over it.

You are the pilot of the *Cinderwing*, a little red-and-cream tourer.
Take off from runway 36, thread twelve glowing rings down the red canyon,
over the falls and around the lighthouse, mind your fuel and your hull,
then bring her home and grease the landing.

## Play

Serve the `game/` folder with any static server and open it, e.g.:

```sh
node serve.ts        # then open http://localhost:8080
```

(or `python3 -m http.server -d game 8080`). Desktop Chrome recommended;
keyboard and mouse both fly her.

## Controls

| Input | Action |
|---|---|
| W / S or ↑ / ↓ | climb / descend |
| A / D or ← / → | bank left / right |
| Mouse | steer toward the pointer |
| SHIFT / CTRL | throttle up / down |
| SPACE or hold mouse | boost (burns fuel fast) |
| B | air brake |
| G | landing gear |
| V | chase / cockpit camera |
| P | pause (shows all controls) |
| R | restart sortie |
| M | sound on / off |

## Missions

- **Canyon Rings** — all 12 rings and a landing inside 4:00 on a full tank.
- **Lighthouse Sprint** — the same course in 2:30 on 62% fuel; throttle
  discipline and clean lines win it.
- **Free Flight at Dusk** — no clock. Explore Emberfall, buzz the sailboats,
  land when the light goes.

Flying rewards care: controls bite harder with airflow, she stalls and
drops her nose below ~47 kt, boost drinks fuel, heavy arrivals bend the
hull, and a gentle touchdown on the strip refuels and patches her up.
The HUD always shows altitude, airspeed and heading, with an artificial
horizon, compass ribbon, fuel/hull gauges and a guide marker to the
next ring. Engine, wind, ring chimes and landing music are synthesised
live with WebAudio — there are no audio files.

`?screen=title|flight|cockpit|results` freezes a representative moment
(used for the screenshots in `screenshots/`).

## Layout

- `game/index.html` + `game/styles.css` — page shell and sunset sky
- `game/src/world.js` — Emberfall island: terrain, ring course, runway, scenery
- `game/src/render.js` — hand-rolled WebGL renderer, island/ring meshes, fog
- `game/src/aircraft.js` — the Cinderwing model, prop, shadow, attitude maths
- `game/src/flight.js` — flight model, stall/fuel/hull, rings, landings, scoring
- `game/src/hud.js` — instruments, cockpit panel, title/pause/debrief screens
- `game/src/input.js` — keyboard + mouse
- `game/src/audio.js` — synthesised engine, wind and chimes
- `game/src/main.js` — game loop, cameras, particles, screen flow
- `main.ts` — hand-in program: copies `game/` + `screenshots/` out and
  writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — four real renders of the game (first is the cover)

## Hand in / verify locally

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22.18+ runs `main.ts` as-is. The game itself needs no Node at all.

## License

MIT — see `LICENSE`. The island, aircraft, names and sounds are original.
