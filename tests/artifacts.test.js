import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('CSS and all declared entry targets exist', async () => {
  const targets = [];
  const visit = (value) => {
    if (typeof value === 'string') targets.push(value);
    else for (const child of Object.values(value)) visit(child);
  };
  visit(pkg.exports);
  targets.push(pkg.main, pkg.module, pkg.types, pkg.style);
  for (const target of new Set(targets)) {
    assert.ok((await stat(new URL(`../${target}`, import.meta.url))).isFile(), target);
  }
  assert.equal(require.resolve('btn-kit/btn-kit.css'), require.resolve('../dist/btn-kit.css'));
});

test('ESM/CJS imports are DOM-free and entries stay independent', async () => {
  for (const [entry, name] of [
    ['', 'attachButton'],
    ['/ripple', 'attachRipple'],
    ['/vue', 'Btn'],
  ]) {
    assert.deepEqual(Object.keys(await import(`btn-kit${entry}`)), [name]);
    assert.deepEqual(Object.keys(require(`btn-kit${entry}`)), [name]);
  }
  for (const entry of ['index.js', 'index.cjs', 'ripple.js', 'ripple.cjs', 'vue.js', 'vue.cjs']) {
    const js = await readFile(new URL(`../dist/${entry}`, import.meta.url), 'utf8');
    assert.doesNotMatch(js, /\.css['"]|createElement\(['"]style/);
    if (!entry.startsWith('vue')) assert.doesNotMatch(js, /(?:from\s*|require\()['"]vue/);
    if (entry.startsWith('vue')) assert.doesNotMatch(js, /attachRipple|radial-gradient/);
    const map = JSON.parse(
      await readFile(new URL(`../dist/${entry}.map`, import.meta.url), 'utf8'),
    );
    assert.ok(map.mappings.length > 0);
    assert.equal(map.sources.length, map.sourcesContent.length);
    assert.ok(map.sources.every((source) => /\.ts$/.test(source)));
  }
});

test('CSS defaults inherit and artifacts contain no local work material', async () => {
  const source = await readFile(new URL('../src/btn-kit.css', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /(?:^|[;{\n])\s*--bk-[\w-]+\s*:/);
  assert.doesNotMatch(source, /@layer|@import|color-mix\(|:has\(/);
  const css = await readFile(new URL('../dist/btn-kit.css', import.meta.url));
  assert.ok(gzipSync(css, { level: 9 }).length <= 4096, 'CSS gzip size guideline');
  for (const name of await readdir(new URL('../dist/', import.meta.url))) {
    assert.doesNotMatch(
      name,
      /(?:AGENTS|ARCHITECTURE|CONCEPT|ROADMAP|HANDOFF|AUDIT|PROGRESS|CHANGELOG|\.work|benchmarks|examples)/i,
    );
    const body = await readFile(new URL(`../dist/${name}`, import.meta.url), 'utf8');
    assert.doesNotMatch(
      body,
      /(?:AGENTS|ARCHITECTURE|CONCEPT|ROADMAP|HANDOFF)\.md|\.work\/|[CD]:[\\/](?:Users|Projects)/i,
    );
  }
});
