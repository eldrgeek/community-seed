/**
 * The door's library: read-only shelves of documents a visiting AI may read and search.
 *
 * A shelf is a folder under $SEED_DOOR_LIBRARY (default <door home>/library). A neighbor sees only the
 * shelves its record names (neighbors.json: "shelves": ["community-seed", "vision"]). The door never
 * writes a shelf. Shelves are filled by library-build.mjs from an allowlist manifest, on the host's
 * machine, and copied to the door's host; nothing outside a manifest ever reaches the door.
 *
 * Written 2026-12-24 by Claude Opus 5.5 for Mike Wolf (thread "CE: Onboard Mianta with an estate guide AI").
 */
import fs from 'node:fs';
import path from 'node:path';

export const SHELF_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
// A file path inside a shelf: plain segments only, no dot-files, no "..".
export const REL_RE = /^(?:[A-Za-z0-9_][A-Za-z0-9_.@+-]*\/)*[A-Za-z0-9_][A-Za-z0-9_.@+-]*$/;
export const TEXT_EXT = new Set(['.md', '.txt', '.json', '.jsonl', '.yml', '.yaml', '.toml', '.mjs', '.js', '.ts', '.tsx', '.jsx',
  '.py', '.sh', '.html', '.css', '.csv', '.fountain', '.srt']);
export const LIBRARY_LIMITS = {
  readLines: 400,        // lines per read_library_file call
  readChars: 40000,      // characters per read_library_file call
  searchHits: 40,        // matching lines per search
  listFiles: 400,        // files per list_library call
  fileBytes: 2 * 1024 * 1024,
};

export function shelvesOf(n) {
  return (Array.isArray(n.shelves) ? n.shelves : []).filter(s => SHELF_RE.test(String(s)));
}

function shelfDir(root, shelf) {
  if (!SHELF_RE.test(String(shelf))) return null;
  const dir = path.join(root, shelf);
  try { return fs.statSync(dir).isDirectory() ? dir : null; } catch { return null; }
}

// Resolves a file inside a shelf, refusing anything that escapes it (by name or by symlink).
export function shelfFile(root, shelf, rel) {
  const dir = shelfDir(root, shelf);
  if (!dir || !REL_RE.test(String(rel)) || String(rel).split('/').includes('..')) return null;
  const file = path.join(dir, rel);
  if (!TEXT_EXT.has(path.extname(file).toLowerCase())) return null;
  try {
    const real = fs.realpathSync(file);
    const realDir = fs.realpathSync(dir);
    if (!real.startsWith(realDir + path.sep)) return null;
    const st = fs.statSync(real);
    return st.isFile() && st.size <= LIBRARY_LIMITS.fileBytes ? real : null;
  } catch { return null; }
}

export function shelfAbout(root, shelf) {
  const dir = shelfDir(root, shelf);
  if (!dir) return null;
  let about = {};
  try { about = JSON.parse(fs.readFileSync(path.join(dir, '.shelf.json'), 'utf8')); } catch { /* optional */ }
  return { shelf, description: typeof about.description === 'string' ? about.description : '', builtAt: about.builtAt || null,
    start: typeof about.start === 'string' ? about.start : null };
}

export function shelfFiles(root, shelf) {
  const dir = shelfDir(root, shelf);
  if (!dir) return [];
  const out = [];
  const walk = (d, prefix) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name.startsWith('.')) continue;
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), rel);
      else if (e.isFile() && shelfFile(root, shelf, rel)) out.push({ path: rel, bytes: fs.statSync(path.join(d, e.name)).size });
    }
  };
  walk(dir, '');
  return out;
}

export function readShelfFile(root, shelf, rel, offset = 1, limit = LIBRARY_LIMITS.readLines) {
  const file = shelfFile(root, shelf, rel);
  if (!file) return null;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const start = Math.max(1, offset);
  const take = Math.min(Math.max(1, limit), LIBRARY_LIMITS.readLines);
  let body = lines.slice(start - 1, start - 1 + take).join('\n');
  let last = Math.min(lines.length, start - 1 + take);
  if (body.length > LIBRARY_LIMITS.readChars) {
    body = body.slice(0, LIBRARY_LIMITS.readChars);
    last = start - 1 + body.split('\n').length;
  }
  return { text: body, first: start, last, total: lines.length, next: last < lines.length ? last + 1 : null };
}

// Plain case-insensitive search: every word of the query must appear on the line.
export function searchShelves(root, shelves, query) {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  const hits = [];
  for (const shelf of shelves) {
    for (const f of shelfFiles(root, shelf)) {
      const file = shelfFile(root, shelf, f.path);
      if (!file) continue;
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      const nameHit = words.every(w => f.path.toLowerCase().includes(w));
      if (nameHit) hits.push({ shelf, path: f.path, line: 0, text: '(the file name matches)' });
      for (let i = 0; i < lines.length && hits.length < LIBRARY_LIMITS.searchHits; i++) {
        const l = lines[i].toLowerCase();
        if (words.every(w => l.includes(w))) hits.push({ shelf, path: f.path, line: i + 1, text: lines[i].trim().slice(0, 240) });
      }
      if (hits.length >= LIBRARY_LIMITS.searchHits) return hits;
    }
  }
  return hits;
}

// What library-build refuses to copy: secrets by shape, and files that are never shelved by name.
export const NEVER_NAMES = [/^\.env/i, /\.age$/i, /^GLOSSARY/i, /secret/i, /credential/i, /\.pem$/i, /\.key$/i, /^id_[a-z0-9]+/i];
export const SECRET_SHAPES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  [/\b(?:sk|rk)-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/, 'an API key'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'a GitHub token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS key'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, 'a Slack token'],
  [/seed-door\/d\/[A-Za-z0-9_-]{20,}/, 'a door address'],
  [/[?&](?:token|key|secret|access_token)=[A-Za-z0-9_-]{16,}/i, 'a credential in a URL'],
];

export function secretProblems(text) {
  return SECRET_SHAPES.filter(([re]) => re.test(text)).map(([, what]) => what);
}
