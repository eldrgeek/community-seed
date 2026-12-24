// Library self-test: library-build from an allowlist, then a real MCP client reading a library-only door.
// Run: npm test (no network beyond 127.0.0.1, no secrets).
// Written 2026-12-24 by Claude Opus 5.5 for Mike Wolf (thread "CE: Onboard Mianta with an estate guide AI").
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-door-lib-home-'));
const SRC = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-door-lib-src-'));
const OUTSIDE = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-door-lib-outside-'));
const LIBRARY = path.join(HOME, 'library');
const put = (rel, body) => { fs.mkdirSync(path.dirname(path.join(SRC, rel)), { recursive: true }); fs.writeFileSync(path.join(SRC, rel), body); };

put('vision/MINDS.md', '# Minds aligned\n\nEvery AI we work with is a teammate.\nPeople decide; AIs propose.\n');
put('vision/long.md', Array.from({ length: 900 }, (_, i) => `line ${i + 1}`).join('\n'));
put('vision/private/notes.md', 'never shelved: excluded folder\n');
put('vision/.env', 'KEY=1\n');
put('vision/GLOSSARY.md', 'private glossary\n');
put('vision/leak.md', 'token ghp_' + 'a'.repeat(36) + '\n');
put('vision/photo.png', 'not text');
put('seed/README.md', '# Community Seed\n\nA teammate is hired, not installed.\n');
fs.writeFileSync(path.join(OUTSIDE, 'secret-plan.md'), 'outside the root\n');
fs.symlinkSync(path.join(OUTSIDE, 'secret-plan.md'), path.join(SRC, 'vision', 'link.md'));

const TOKEN = 'L'.repeat(43);
let door, doorPort, report;

async function connect() {
  const client = new Client({ name: 'library-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${doorPort}/d/${TOKEN}/mcp`)));
  return client;
}
const call = async (client, name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  return { text: r.content.map(c => c.text).join('\n'), isError: !!r.isError };
};

before(async () => {
  process.env.SEED_DOOR_NO_START = '1';
  process.env.SEED_DOOR_HOME = HOME;
  process.env.SEED_DOOR_LIBRARY = LIBRARY;
  const { build } = await import('../library-build.mjs');
  report = build({ root: SRC, shelves: {
    vision: { description: 'How we work, and why.', start: 'MINDS.md', root: path.join(SRC, 'vision'), include: ['.'], exclude: ['private/'] },
    seed: { description: 'The kit.', include: ['seed/README.md'] },
    other: { description: 'Not this neighbor\'s.', include: ['seed/README.md'] },
  } }, LIBRARY);
  const lib = await import('../lib.mjs');
  const serverMod = await import('../server.mjs');
  lib.ensureHome(HOME);
  lib.writeJson(lib.paths(HOME).neighbors, { neighbors: [{ id: 'guest', name: 'Akari', runtime: 'ChatGPT (OpenAI)', person: 'the learner',
    sponsor: 'Mike Wolf', tokenHash: lib.hashToken(TOKEN), rooms: [], shelves: ['vision', 'seed'] }] });
  door = serverMod.httpServer;
  await new Promise(r => door.listen(0, '127.0.0.1', r));
  doorPort = door.address().port;
});

after(() => { door.close(); });

test('library-build copies only the allowlist and refuses secrets, private names, symlinks and non-text', () => {
  const vision = fs.readdirSync(path.join(LIBRARY, 'vision')).sort();
  assert.deepEqual(vision, ['.shelf.json', 'MINDS.md', 'long.md']);
  const why = Object.fromEntries(report.vision.refused.map(r => [path.basename(r.path), r.why]));
  assert.match(why['leak.md'], /GitHub token/);
  assert.match(why['GLOSSARY.md'], /never shelved/);
  assert.match(why['link.md'], /symlink/);
  assert.match(why['photo.png'], /not a text file/);
  assert.equal(why['.env'], undefined, 'dot-files are skipped silently');
  assert.ok(!fs.existsSync(path.join(LIBRARY, 'vision', 'private')));
  assert.equal(fs.statSync(path.join(LIBRARY, 'vision', 'MINDS.md')).mode & 0o777, 0o644);
});

test('a library-only neighbor gets read-only library tools and no room tools', async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  const names = tools.map(t => t.name).sort();
  assert.deepEqual(names, ['door_status', 'get_seed_skill', 'list_library', 'list_seed_skills', 'read_library_file', 'search_library']);
  for (const t of tools) assert.equal(t.annotations?.readOnlyHint, true, `${t.name} is read-only`);
  const status = await call(client, 'door_status');
  assert.match(status.text, /Rooms: none/);
  assert.match(status.text, /Library shelves: vision, seed/);
  assert.match(status.text, /cannot write anything/);
  await client.close();
});

test('list, read with paging, and search stay inside the neighbor\'s shelves', async () => {
  const client = await connect();
  const shelves = await call(client, 'list_library');
  assert.match(shelves.text, /vision: How we work, and why\. Start with MINDS\.md\./);
  assert.doesNotMatch(shelves.text, /other/);
  const files = await call(client, 'list_library', { shelf: 'vision' });
  assert.match(files.text, /MINDS\.md/);
  const page1 = await call(client, 'read_library_file', { shelf: 'vision', path: 'long.md' });
  assert.match(page1.text, /lines 1-400 of 900; read_library_file with offset=401 continues/);
  const page3 = await call(client, 'read_library_file', { shelf: 'vision', path: 'long.md', offset: 801 });
  assert.match(page3.text, /line 900\n>>>\n\[lines 801-900 of 900; the end\]/);
  const hits = await call(client, 'search_library', { query: 'teammate' });
  assert.match(hits.text, /vision\/MINDS\.md:3/);
  assert.match(hits.text, /seed\/seed\/README\.md:3/);
  assert.equal((await call(client, 'list_library', { shelf: 'other' })).isError, true);
  assert.equal((await call(client, 'read_library_file', { shelf: 'other', path: 'README.md' })).isError, true);
  await client.close();
});

test('paths that try to leave a shelf are refused', async () => {
  const client = await connect();
  for (const p of ['../seed/README.md', 'private/notes.md', '.shelf.json', '/etc/passwd']) {
    const r = await client.callTool({ name: 'read_library_file', arguments: { shelf: 'vision', path: p } });
    assert.equal(!!r.isError, true, `${p} is refused`);
  }
  await client.close();
});
