# Running DWINDLE

Everything below runs from the repository root unless a line says otherwise.
Node 22+ is required (`main.ts` uses the standard library only). The game itself needs
nothing but desktop Chrome and a static file server.

Kit path used in the commands:

```
KIT=~/workspace/makefun/make-minecraft-01-tools/kit/make-minecraft-01-kit
```

## Play it locally

```
node serve.ts
```

`serve.ts` serves `game/` on <http://localhost:8080>. Open it in desktop Chrome and play.
Any other static server rooted at `game/` works the same way; there is no build step.

Screenshot staging: `game/index.html?shot=<scene>&seed=<n>` sets up a scene and flips
`window.__shotReady` when the frame is ready. Scenes are `title`, `play`, `collapse`,
`nearfall`; `shots.json` maps each screenshot file to its query string.

## Hand in (the dossier)

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` into `out/` and writes `out/dossier.json` with
`buildDossier`. Two runs must produce byte-identical `dossier.json`, in under 10 seconds
each.

## Local checks (kit)

Run from the kit directory, against the commit being entered:

```
cd $KIT
node cli/makefun.mjs check --repo ~/workspace/makefun/make-minecraft-01 --commit <sha> --worktree
```

Expected rows: `game_files`, `references`, `screenshots`, `dossier_matches`, `js_parses`
pass. `transcripts_present` may fail until the recording is bundled — that is expected
before submission.

## Screenshots

Captures must be real renders of the game running in Chrome, taken inside the recorded
session, and written to `screenshots/`:

| File | Scene | Must show |
| --- | --- | --- |
| `1-cover.jpg` | `shot=collapse` (late run) | visibly shrunk island, large "Island mass %" HUD, glowing heart-gem |
| `2-mineplace.jpg` | `shot=play` | a block mid-break and a freshly placed block, inventory counts |
| `3-title.jpg` | `shot=title` | DWINDLE title screen with premise and Play button |
| `4-collapse.jpg` | `shot=nearfall` | rim columns falling into the void / player at the edge |

Limits per file: ≤ 256 KiB, long side ≤ 1280 px, short side ≥ 480 px, PNG or JPEG,
unedited. The first file by name is the cover.

## Troubleshooting

- **Black canvas in automation:** headless Chrome needs `--use-gl=swiftshader` (or
  `--enable-unsafe-swiftshader`) for WebGL; check `webgl` in `chrome://gpu` first.
- **Pointer lock missing:** it only engages after a click inside the canvas, so a
  staged scene must call the same resume path the Play button uses.
- **Screenshots too large:** capture at 1280x720 and save JPEG quality ~82; re-check
  the byte size after writing, not before.
- **Kit check fails on `references`:** a bare import survived into a reachable module;
  the detail line names the file and specifier.

## Feature list

`feature_list.json` is the build checklist. Work it top-down; a feature flips to
`passes: true` only after its `steps` have actually been verified (kit check, real
browser render, inspected screenshot). Never edit a description or steps once written.

## Submission (after the build, not from this session)

Start the recording before Freebuff, run the kit's `init` inside the session, stop and
seal the recording, then `submit` with `--keypair`. See the kit's `RULES.txt` for the
exact order. Do not submit from a session that wrote no code of the entry.
