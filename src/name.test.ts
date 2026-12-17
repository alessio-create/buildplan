// The name, the version, the port and the data folder: what tells Buildplan apart from Funnelplan, which it was copied from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));

test('package.json, the MCP server and the page are named Buildplan, at one version', () => {
  assert.equal(pkg.name, 'buildplan');
  const mcp = /new McpServer\(\{ name: '([^']+)', version: '([^']+)' \}\)/.exec(read('server/mcp.ts'));
  assert.ok(mcp, 'server/mcp.ts names itself');
  assert.deepEqual([mcp[1], mcp[2]], ['buildplan', pkg.version]);
  assert.deepEqual(Object.keys(JSON.parse(read('.mcp.json')).mcpServers), ['buildplan']);
  assert.match(read('index.html'), /<title>Buildplan · /);
});

test('the files live in ~/.buildplan when BUILDPLAN_HOME is not set', async () => {
  delete process.env.BUILDPLAN_HOME;
  const { DIR } = await import('../server/store.ts');
  assert.equal(DIR, join(homedir(), '.buildplan'));
});

test('the app runs on port 4327, never on Funnelplan\'s', async () => {
  const { PORT, default: configFor } = await import('../vite.config.ts');
  const config = await configFor({ command: 'serve', mode: 'development' });
  assert.equal(PORT, 4327);
  assert.equal(config.server?.port, 4327);
  assert.equal(config.preview?.port, 4327);
});

test('no Funnelplan name is left in the code (comments in the CSS may say where a rule came from)', () => {
  const files = [...readdirSync(new URL('../src', import.meta.url)).map((f) => `src/${f}`), ...readdirSync(new URL('../server', import.meta.url)).map((f) => `server/${f}`), 'index.html']
    .filter((f) => /\.(tsx?|html)$/.test(f) && !f.endsWith('name.test.ts'));
  for (const f of files) assert.doesNotMatch(read(f), /funnelplan|sitemap.studio/i, f);
});
