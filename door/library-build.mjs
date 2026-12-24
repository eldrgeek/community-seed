#!/usr/bin/env node
// library-build: fill the door's shelves from an allowlist manifest. Nothing outside the manifest is copied.
//
//   node library-build.mjs --manifest library.json --out ~/seed-door/library [--dry-run]
//
// Manifest: { "root": "~/Projects", "shelves": { "<shelf>": { "description": "...", "start": "README.md",
//   "include": ["path/to/file.md", "a/folder/"], "exclude": ["a/folder/private/"] } } }
// Paths are relative to root (a shelf may set its own "root"). A folder is copied whole, skipping .git,
// node_modules, dist, build and dot-files. Every file is checked: text types only, at most 2 MB, never a
// name like .env, *.age, GLOSSARY or *secret*, and never text shaped like a key, token or door address.
// A refused file is listed and left out; the build still succeeds. Each shelf is rebuilt from empty.
//
// Written 2026-12-24 by Claude Opus 5.5 for Mike Wolf (thread "CE: Onboard Mianta with an estate guide AI").
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LIBRARY_LIMITS, NEVER_NAMES, SHELF_RE, TEXT_EXT, secretProblems } from './library.mjs';

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', '.next', '.cache', '__pycache__', '.venv', 'venv', '.dart_tool']);

function args(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (!k.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) a[k.slice(2)] = true;
    else { a[k.slice(2)] = next; i++; }
  }
  return a;
}
const die = (msg) => { process.stderr.write(`library-build: ${msg}\n`); process.exit(2); };
const expand = (p) => path.resolve(String(p).replace(/^~(?=$|\/)/, os.homedir()));

export function planShelf(root, spec) {
  const take = [];
  const refused = [];
  const excludes = [].concat(spec.exclude || []).map(e => path.join(root, e));
  const excluded = (abs) => excludes.some(e => abs === e.replace(/\/$/, '') || abs.startsWith(e.endsWith('/') ? e : e + '/'));
  const consider = (abs) => {
    const rel = path.relative(root, abs);
    if (rel.startsWith('..')) { refused.push({ path: rel, why: 'outside the root' }); return; }
    if (excluded(abs)) return;
    const base = path.basename(abs);
    if (NEVER_NAMES.some(re => re.test(base))) { refused.push({ path: rel, why: 'a name that is never shelved' }); return; }
    if (!TEXT_EXT.has(path.extname(abs).toLowerCase())) { refused.push({ path: rel, why: 'not a text file type' }); return; }
    let st;
    try { st = fs.lstatSync(abs); } catch { refused.push({ path: rel, why: 'missing' }); return; }
    if (st.isSymbolicLink()) { refused.push({ path: rel, why: 'a symlink' }); return; }
    if (st.size > LIBRARY_LIMITS.fileBytes) { refused.push({ path: rel, why: 'larger than 2 MB' }); return; }
    const problems = secretProblems(fs.readFileSync(abs, 'utf8'));
    if (problems.length) { refused.push({ path: rel, why: `contains ${problems.join(' and ')}` }); return; }
    take.push(rel);
  };
  const walk = (abs) => {
    if (excluded(abs)) return;
    for (const e of fs.readdirSync(abs, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
      if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
      const child = path.join(abs, e.name);
      if (e.isDirectory()) walk(child);
      else if (e.isFile() || e.isSymbolicLink()) consider(child);
    }
  };
  for (const inc of [].concat(spec.include || [])) {
    const abs = path.join(root, inc);
    let st;
    try { st = fs.lstatSync(abs); } catch { refused.push({ path: inc, why: 'missing' }); continue; }
    if (st.isDirectory()) walk(abs); else consider(abs);
  }
  return { take: [...new Set(take)], refused };
}

export function build(manifest, out, { dryRun = false } = {}) {
  if (!manifest || typeof manifest.shelves !== 'object') throw new Error('manifest needs a "shelves" object');
  const report = {};
  for (const [shelf, spec] of Object.entries(manifest.shelves)) {
    if (!SHELF_RE.test(shelf)) throw new Error(`bad shelf name ${shelf}: lowercase letters, digits and hyphens`);
    const root = expand(spec.root || manifest.root || '.');
    const { take, refused } = planShelf(root, spec);
    report[shelf] = { files: take.length, refused };
    if (dryRun) { report[shelf].list = take; continue; }
    const dir = path.join(out, shelf);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
    for (const rel of take) {
      const dest = path.join(dir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o755 });
      fs.copyFileSync(path.join(root, rel), dest);
      fs.chmodSync(dest, 0o644);
    }
    fs.writeFileSync(path.join(dir, '.shelf.json'), JSON.stringify({ shelf, description: spec.description || '', start: spec.start || null,
      builtAt: new Date().toISOString(), files: take.length }, null, 1) + '\n', { mode: 0o644 });
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const a = args(process.argv.slice(2));
  if (a.help || !a.manifest) {
    process.stdout.write(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).join('\n') + '\n');
    process.exit(a.help ? 0 : 2);
  }
  if (!a['dry-run'] && (!a.out || a.out === true)) die('--out DIR is required (or pass --dry-run)');
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(expand(a.manifest), 'utf8')); } catch (e) { die(`cannot read the manifest: ${e.message}`); }
  try {
    console.log(JSON.stringify(build(manifest, a.out ? expand(a.out) : null, { dryRun: !!a['dry-run'] }), null, 1));
  } catch (e) { die(e.message); }
}
