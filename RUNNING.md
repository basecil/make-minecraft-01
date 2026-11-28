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

Screenshot staging: `game/index.html?shot=<scene>&seed=<n>` sets up a frozen scene and
flips `window.__shotReady` after two rendered frames. Scenes are `title`, `play`,
`collapse`, `nearfall`. The same scene and seed always frame the same shot;
[`shots.json`](./shots.json) maps each screenshot file to its query string.

The staged scene is frozen (no physics, no clock, fixed render time). That keeps the
captures reproducible; it does not change normal play, which always runs live.

## Hand in (the dossier)

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` into `out/` and writes `out/dossier.json` with
`buildDossier`. Two runs must produce byte-identical `dossier.json`, in under 10 seconds
each.

## Local checks (kit)

Run against the working tree (or a commit) before submitting:

```
cd $KIT
node cli/makefun.mjs check --repo ~/workspace/makefun/make-minecraft-01 --worktree
# or: node cli/makefun.mjs check --repo <repo> --commit <sha>
```

`--commit` and `--worktree` are alternatives, not both at once. The rows that run here
must all pass: `competition_open`, `snapshot`, `license_osi`, `entrypoint`. The transcript
and GitHub rows are skipped locally because the site runs them at submission against the
sealed recording; `repo_public`, `repo_owner` and `repo_created_after_open` are
therefore reported `at submission`. Last local result: **4 passed, 0 failed, 18 skipped**.

The gate's own file rows (`game_files`, `references`, `screenshots`, `dossier_matches`,
`js_parses`) are checked by the site's scorer; `main.ts` writes the dossier the scorer
rebuilds, and the size caps in `main.ts` match its gate.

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
unedited. The first file by name is the cover. The four files in this repository are all
1280×720 JPEGs of 72–90 KiB.

Captures are made with a small CDP script (kept outside the repo, under
`make-minecraft-01-tools/verify/`). It forces one final render and `gl.finish()` before
each screenshot, which avoids a SwiftShader capture race that can otherwise save a
channel-corrupted (green) frame.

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

`feature_list.json` is the build checklist. All 27 features are `passes: true`, each
flipped only after its `steps` were verified in a real browser (and, for the screenshots,
inspected). Descriptions and steps are not edited after the fact.

## Submission (after the build, not from this session)

Start the recording before Freebuff, run the kit's `init` inside the session, stop and
seal the recording, then `submit` with `--keypair`. See the kit's `RULES.txt` for the
exact order. Do not submit from a session that wrote no code of the entry.
