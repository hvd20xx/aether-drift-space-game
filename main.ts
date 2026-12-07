// Aether Drift: Deep Space & Surface Expedition entrypoint (Node 22, standard library only).
// Copies game/ and screenshots/ to /output (or MAKEFUN_OUTPUT_DIR) and builds /output/dossier.json.

import { cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, closeSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(formatRefusalReport(outDir, caps, err));
  process.exitCode = 1;
}

function collectDossierRefusals(dir: string, capsToCheck: DossierCaps): string[] {
  const issues: string[] = [];
  const fmt = (v: number) => v.toLocaleString('en-US');

  const isDir = (p: string): boolean => {
    try {
      return lstatSync(p).isDirectory();
    } catch {
      return false;
    }
  };

  const listDir = (p: string, label: string) => {
    try {
      return readdirSync(p, { withFileTypes: true });
    } catch {
      issues.push(`dossier: ${label} cannot be read`);
      return [];
    }
  };

  const gameDir = join(dir, 'game');
  const maxFiles = capsToCheck.game_max_files ?? Infinity;
  const maxBytes = capsToCheck.game_max_bytes ?? Infinity;
  const maxPathBytes = capsToCheck.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  if (!isDir(gameDir)) {
    issues.push('dossier: game/ is missing or not a directory');
  } else {
    const files: { path: string; bytes: number }[] = [];
    const dirs: string[] = [];
    let count = 0;
    const stack = [''];

    while (stack.length > 0) {
      const rel = stack.pop()!;
      const curDir = rel === '' ? gameDir : join(gameDir, rel);
      for (const entry of listDir(curDir, rel === '' ? 'game/' : `game/${rel}/`)) {
        const relPath = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const pathBytes = Buffer.byteLength(relPath);
        if (pathBytes > maxPathBytes) {
          issues.push(`dossier cap: game/${relPath} is ${fmt(pathBytes)} bytes (max ${fmt(maxPathBytes)})`);
        }
        count++;
        const st = lstatSync(join(gameDir, relPath));
        if (st.isDirectory()) {
          dirs.push(relPath);
          stack.push(relPath);
        } else if (st.isFile()) {
          files.push({ path: relPath, bytes: st.size });
        } else {
          issues.push(`dossier: game/${relPath} is not a regular file or directory`);
        }
      }
    }

    if (count > maxFiles) {
      issues.push(`dossier cap: game/ has ${fmt(count)} entries (max ${fmt(maxFiles)})`);
    }
    const totalBytes = files.reduce((acc, f) => acc + f.bytes, 0);
    if (totalBytes > maxBytes) {
      issues.push(`dossier cap: game/ totals ${fmt(totalBytes)} bytes (max ${fmt(maxBytes)})`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (dirs.includes('index.html')) {
      issues.push('dossier: game/index.html is a directory');
    } else if (!index) {
      issues.push('dossier: game/index.html is missing');
    } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
      issues.push(`dossier cap: game/index.html is ${fmt(index.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(capsToCheck.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(capsToCheck.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);

  if (!isDir(shotsDir)) {
    issues.push('dossier: screenshots/ is missing or not a directory');
  } else {
    const shots = listDir(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) issues.push('dossier: screenshots/ contains no images');
    if (shots.length > maxShots) issues.push(`dossier cap: screenshots/ has ${fmt(shots.length)} files (max ${fmt(maxShots)})`);

    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const p = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        issues.push(`dossier: screenshots/${name} has an invalid filename`);
      }
      const size = lstatSync(p).size;
      if (size > maxShotBytes) {
        issues.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(maxShotBytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(p, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngSig);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) {
        issues.push(`dossier: screenshots/${name} is neither PNG nor JPEG`);
      }
    }
  }

  return issues;
}

function formatRefusalReport(dir: string, capsToCheck: DossierCaps, err: Error): string {
  let issues: string[] = [];
  try {
    issues = collectDossierRefusals(dir, capsToCheck);
  } catch {
    // ignore walk errors and fall back to buildDossier message
  }
  if (issues.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written (${issues.length} issue${issues.length === 1 ? '' : 's'}):`,
    ...issues.map((line) => `  ${line}`),
    `(stopped at: ${err.message})`,
  ].join('\n');
}
