# DWINDLE

[![make.fun](https://img.shields.io/badge/make.fun-make--minecraft--01-cyan)](https://make.fun/c/make-minecraft-01)
[![Freebuff](https://img.shields.io/badge/built%20with-Freebuff-8b5cf6)](https://freebuff.com)
[![license: MIT](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

A voxel sandbox where **every block you mine shrinks your world**.

You wake on a small floating island. Its heart-gem sits deep in the core. Dig it out —
but each block you break costs the island a block of its own mass. The rim collapses as
the island thins, and if the mass runs out or the ground leaves your feet, the void takes
the run. Mine surgically, not greedily.

> **Status:** skeleton. The game is being built feature by feature from
> [`feature_list.json`](./feature_list.json). Nothing below the fold is final yet.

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

## Layout

```
game/            static game, no build step, 100% offline
  index.html     page shell, loads the ES modules
  src/           world, renderer, player, interaction, HUD, audio, screenshots
screenshots/     3-4 real browser captures (first by name = cover)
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

<!-- TODO(builder): replace this section with a short "what's in the build" summary
     once the core loop plays; add a GIF-free still if useful and keep the badges. -->
