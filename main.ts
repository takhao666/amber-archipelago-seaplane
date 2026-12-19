// Amber Archipelago — make.fun hand-in program (Node 22, standard library only).
// Copies this repository's game/ and screenshots/ to the output directory and
// writes dossier.json there with the vendored make.fun library, so the judge
// sees exactly the game that ships in this repo. Outside the grader,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (!existsSync(join(here, 'screenshots'))) {
  // The judge sees the game through its screenshots; handing in without
  // them would be a silent own goal, so fail loudly instead.
  throw new Error('screenshots/ is missing — run tools/shots.py first');
}
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's caps: only text_max_bytes shapes the dossier bytes; the others
// refuse an entry the scorer would refuse, so a local run fails the same way.
const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`dossier.json written (${dossier.length} bytes) to ${out}`);
