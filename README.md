# amber-archipelago-seaplane

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/takhao666/amber-archipelago-seaplane/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/takhao666/amber-archipelago-seaplane/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

# Amber Archipelago — Seaplane Sorties

A complete flight game in the browser: pilot **AA·7**, a cream-and-coral
floatplane, over five volcanic islands at golden hour. Thread glowing rings,
drop cargo on beach markers, haul a fishing crew out of a storm swell, or fly
one judged landing — then bring her home to the grass strip on Ember Isle
before the fuel gauge argues.

Everything is original and self-contained: a hand-rolled perspective renderer
draws faceted low-poly islands, glittering sea, pine forests, hangars, a
lighthouse and fishing boats on a plain canvas. The engine putter, wind rush,
stall warble and ring chimes are synthesised live with WebAudio. No libraries,
no network, no build step — open `game/index.html` through any static server
(`node serve.ts`, then http://localhost:8080).

## How to fly

| Control | Action |
| --- | --- |
| ↑ / W, ↓ / S | Climb / descend |
| ← → / A D | Bank and turn |
| Shift / R, Ctrl / F | Throttle up / down |
| Space | Drop cargo (mission action) |
| B | Brake |
| Hold mouse | Steer with the pointer |
| C | Chase camera distance |
| P | Pause |
| M | Mute |

The flight model rewards throttle and turn discipline: banked lift turns you
tighter when slow, the wing stalls below 42 knots and drops the nose, fuel
burns faster at full throttle, and hard arrivals bend the hull. The HUD is a
full lit instrument set — compass tape, airspeed and altitude tapes, vertical
speed, artificial horizon, throttle/fuel/hull gauges, a chart minimap and a
target arrow. PAPI lights beside the runway show your glide slope for real.

## Sorties

1. **Amber Ring Run** — thread 8 rings around Ember Isle; dead-centre passes
   pay double, and a time bonus waits at the last ring. Land to bank it.
2. **Cargo for the Cays** — drop parachute crates onto three beach markers;
   the closer the crate, the bigger the pay. You carry one spare.
3. **Raft Rescue** — in storm weather, hold low and slow beside an orange
   raft until the crew is aboard, then land them safely on the strip.
4. **Golden Landing** — one approach judged like a check ride: centreline,
   touchdown spot, sink rate and speed, out of 1000.
5. **Free Flight** — no orders. Splash down in any bay (she is a seaplane),
   and park on the strip to refuel and repair.

Best scores per sortie are kept in the browser.

## Source layout

- `game/src/flight-model.js` — throttle, lift, drag, stall, turns, touchdowns
- `game/src/terrain-archipelago.js` — island heightfield, runway, forests
- `game/src/render-world.js` — perspective projector and 3D scene renderer
- `game/src/render-aircraft.js` — the layered vector seaplane
- `game/src/hud-instruments.js` — tapes, horizon, gauges, minimap
- `game/src/missions.js` — sortie definitions, ring course, objectives
- `game/src/screens.js` — title / mission select, pause, debrief
- `game/src/input-controls.js` — keyboard and mouse yoke
- `game/src/particles.js` — prop wash, spray, smoke, ring sparkle
- `game/src/audio-engine.js` — synthesised engine, wind and chimes
- `game/src/main.js` — game state, mission checking, screenshot scenes

Screenshots are deterministic scenes of the real game (`?shot=cover|title|
landing|storm`), rendered headlessly by `tools/shots.py`.

## License

MIT — see `LICENSE`.
