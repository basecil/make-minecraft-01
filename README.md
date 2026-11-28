# DWINDLE

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/basecil/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard)
[![reward](https://make.fun/badge/make-minecraft-01/basecil/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01)

A voxel sandbox where **every block you mine shrinks your world**.

You wake on a small floating island. Its heart-gem sits deep in the core. Dig it out —
but each block you break costs the island a block of its own mass. The rim collapses as
the island thins, and if the mass runs out or the ground leaves your feet, the void takes
the run. Mine surgically, not greedily.

> **Status:** built and verified. All 27 items in [`feature_list.json`](./feature_list.json)
> pass, each checked in a real browser. The game is plain static files: no build step,
> no network requests, no third-party engine.

## Twist

Mining is normally the safe verb in a voxel sandbox. Here it is the risk:

- Every mined block permanently subtracts 1 from the island's mass.
- Placing a block back does **not** restore mass — the loss is permanent.
- Crossing a mass threshold calls `collapseEdge()`: whole rim columns drop into the void.
- The goal is the heart-gem at the core, so the shortest path is straight down — which is
  also the fastest way to lose the island around you.

## Controls (desktop Chrome)

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Mouse | Look (pointer lock) |
| Left click | Mine the highlighted block (`mineBlock()`) |
| Right click / `F` | Place the held block |
| `Space` | Jump |
| `Esc` | Pause / release mouse |

## How to run

See [`RUNNING.md`](./RUNNING.md) for the exact commands: serving `game/`, running the
hand-in program, the kit's local check, and how the screenshots are captured.

## What is in the build

- A seeded 28×28 floating island with turf, soil, stone, an ember/basalt core band
  and a funnel that opens on the heart-gem, buried seven layers under the throat.
- A custom WebGL2 renderer: hidden-face voxel meshing, dusk sky gradient and sun,
  warm fog, aim outline, break chips and tumbling rim cubes. No rendering library.
- First-person movement with gravity, jump and AABB voxel collision, plus mine,
  place, inventory slots, mass HUD, depth-to-gem readout and score.
- The twist in full: one permanent mass unit per mined block, ten rim-collapse
  thresholds, win by taking the gem, lose by falling or by consuming the island.
- Title, pause, win and both fail screens, every one with a way forward.
- Procedural WebAudio cues for mine, place, collapse, gem, win and fail.
- `?shot=title|play|collapse|nearfall&seed=N` stages a frozen, repeatable frame
  for the screenshots in [`screenshots/`](./screenshots).

## Layout

```
game/            static game, no build step, 100% offline
  index.html     page shell, loads the ES modules
  src/           world, renderer, player, interaction, HUD, audio, screenshots
screenshots/     4 real browser captures (first by name = cover)
shots.json       which staged scene produced each screenshot
main.ts          hand-in program: copies game/ + screenshots/, writes dossier.json
serve.ts         static server for local play
vendor/          makefun-game.ts (kit copy, unchanged)
feature_list.json  the build checklist and its passes
RUNNING.md       build / run / verify instructions
```

## Checklist

`feature_list.json` is the source of truth: 27 checkable features from world generation
and mine/place through `shrinkIsland()` / `collapseEdge()`, the heart-gem goal, fail and
restart, title screen, HUD, controls, sound and screenshots. A feature flips to
`passes: true` only after the verification in its `steps`.

## Repository notes

- Homepage for the GitHub repo: <https://make.fun/bounty/make-minecraft-01> (the bounty page).
- Topic: `makefun`.
- The build is MIT licensed and original: its own name, palette, world, code,
  sounds and screenshots. It copies no assets or names from other games.
- Build-step free and network-free: everything the page loads lives under `game/`
  or is a `data:` URI.
