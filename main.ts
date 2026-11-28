// DWINDLE hand-in program (Node 22+, standard library only).
//
// Copies the playable static game in game/ and the real browser captures in
// screenshots/ into the output directory, then writes dossier.json with the
// vendored make.fun library. The scorer re-runs buildDossier on what is handed
// in, so the same caps are passed here: a hand-in that would be refused fails
// loudly now instead of at grading time.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// In the grader, MAKEFUN_OUTPUT_DIR is absent and /output is used.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(root, 'game'), join(outputDir, 'game'), { recursive: true });

const shotsDir = join(root, 'screenshots');
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(shotsDir)) {
  cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });
}

// Caps from the bounty gate: 160 KiB of source text, at most 4 captures of
// 256 KiB each, 993 entries / 48 MiB under game/ and 1000-byte paths.
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`dossier.json: ${dossier.length} bytes -> ${outputDir}`);
