import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';
import { rolldown } from 'rolldown';

const output = resolve(process.env.BTN_KIT_TEST_OUTPUT || '.work/checks');
const packedConsumer = `${output}/packed-consumer`;
const consumers = `${packedConsumer}/consumers`;
await mkdir(consumers, { recursive: true });
const npm = process.env.npm_execpath;
assert.ok(npm, 'Run through npm run test:consumers to use the current npm CLI');
const [pack] = Object.values(
  JSON.parse(
    execFileSync(
      process.execPath,
      [npm, 'pack', '--ignore-scripts', '--json', '--pack-destination', output],
      { encoding: 'utf8' },
    ),
  ),
);
assert.equal(typeof pack?.filename, 'string', 'npm pack must return an archive filename');
const archive = `${output}/${pack.filename}`;
const packedLibrary = `${packedConsumer}/node_modules/btn-kit`;
await mkdir(packedLibrary, { recursive: true });
await writeFile(
  `${packedConsumer}/package.json`,
  '{"name":"btn-kit-consumer","private":true,"type":"module"}\n',
);
execFileSync('tar', ['-xf', archive, '--strip-components=1', '-C', packedLibrary]);
const gzip = (body) => gzipSync(body, { level: 9 }).length;
const sizes = {};
for (const [name, code] of Object.entries({
  behavior: "export { attachButton } from 'btn-kit';",
  ripple: "export { attachButton } from 'btn-kit'; export { attachRipple } from 'btn-kit/ripple';",
  vue: "export { Btn } from 'btn-kit/vue';",
  all: "export { attachButton } from 'btn-kit'; export { attachRipple } from 'btn-kit/ripple'; export { Btn } from 'btn-kit/vue';",
})) {
  const file = `${consumers}/${name}.mjs`;
  await writeFile(file, code);
  assert.equal(createRequire(file).resolve('btn-kit'), resolve(packedLibrary, 'dist/index.cjs'));
  const bundle = await rolldown({ input: file, platform: 'browser', external: ['vue'] });
  const { output: chunks } = await bundle.generate({ format: 'esm', minify: true });
  await bundle.close();
  const js = chunks
    .filter((chunk) => chunk.type === 'chunk')
    .map((chunk) => chunk.code)
    .join('\n');
  await writeFile(`${consumers}/${name}.min.js`, js);
  sizes[name] = { bytes: Buffer.byteLength(js), gzip9: gzip(js) };
  if (name === 'behavior' || name === 'vue')
    assert.doesNotMatch(
      js,
      /pointerdown|KeyframeEffect|matchMedia|getBoundingClientRect|attachRipple/,
    );
  if (name === 'behavior' || name === 'ripple') assert.doesNotMatch(js, /["']vue["']/);
  if (name === 'all') assert.match(js, /pointerdown/);
}
const common = `
import { attachButton, type ButtonElement, type RippleFactory } from 'btn-kit';
import { attachRipple } from 'btn-kit/ripple';
import { Btn, type BtnProps } from 'btn-kit/vue';
import { h } from 'vue';
const props: BtnProps = {
  size: 'sm', href: '/guide', disabled: false, ripple: attachRipple,
  onClick: (event) => { const mouse: MouseEvent = event; mouse.preventDefault(); },
  onClickCaptureOnce: (event) => { const mouse: MouseEvent = event; mouse.preventDefault(); },
  onKeydown: (event) => { const key: KeyboardEvent = event; key.preventDefault(); },
  onFocus: (event) => { const focus: FocusEvent = event; focus.preventDefault(); },
};
const factory: RippleFactory = attachRipple;
const owner = attachButton(document.createElement('button'), { ripple: factory });
owner.update({ progress: true }); owner.dispose();
h(Btn, { onClick: (event: MouseEvent) => event.preventDefault(), ...props });
declare const instance: InstanceType<typeof Btn>;
const native: ButtonElement | null = instance.el;
// @ts-expect-error Ripple is a factory, never true.
const invalid: BtnProps = { ripple: true };
// @ts-expect-error Only the three button types are supported.
const invalidType: BtnProps = { type: 'div' };
void native; void invalid; void invalidType;
`;
await writeFile(`${packedConsumer}/types.mts`, common);
await writeFile(
  `${packedConsumer}/types.cts`,
  common.replace("import { h } from 'vue';", "import Vue = require('vue'); const { h } = Vue;"),
);
for (const [mode, files] of [
  ['Bundler', ['types.mts']],
  ['Node16', ['types.mts', 'types.cts']],
]) {
  execFileSync(
    process.execPath,
    [
      'node_modules/typescript/bin/tsc',
      '--ignoreConfig',
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      '--target',
      'ES2022',
      '--module',
      mode === 'Bundler' ? 'ESNext' : 'Node16',
      '--moduleResolution',
      mode,
      ...files.map((file) => `${packedConsumer}/${file}`),
    ],
    { stdio: 'inherit' },
  );
}
execFileSync(
  process.execPath,
  [
    '--input-type=module',
    '-e',
    `
import assert from 'node:assert/strict';
import { createRequire, registerHooks } from 'node:module';
registerHooks({resolve(s,c,next){if(s==='vue'||s.startsWith('vue/'))throw Error('Vue unavailable');return next(s,c)}});
const require=createRequire(import.meta.url);
for(const name of ['btn-kit','btn-kit/ripple']) {await import(name);require(name)}
await assert.rejects(import('btn-kit/vue'), /Vue unavailable/);
`,
  ],
  { stdio: 'pipe', cwd: packedConsumer },
);
execFileSync(
  process.execPath,
  [
    '--input-type=module',
    '-e',
    `
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
const require=createRequire(import.meta.url);
for(const name of ['btn-kit','btn-kit/ripple','btn-kit/vue']) {await import(name);require(name)}
const {Btn}=await import('btn-kit/vue');
assert.match(await renderToString(createSSRApp({render:()=>h(Btn,{progress:true},()=> 'Save')})), /aria-busy="true"/);
`,
  ],
  { stdio: 'pipe', cwd: packedConsumer },
);

const mappings = [];
for (const name of (await readdir('dist')).filter((name) => /\.(?:js|cjs)$/.test(name))) {
  const js = await readFile(`dist/${name}`, 'utf8');
  const map = new TraceMap(JSON.parse(await readFile(`dist/${name}.map`, 'utf8')));
  const pattern = /function (?:attachButton|attachRipple|assertButton)|const component/;
  const match = pattern.exec(js);
  assert.ok(match, `${name}: traceable runtime code`);
  const before = js.slice(0, match.index);
  const line = before.split('\n').length;
  const column = before.length - before.lastIndexOf('\n') - 1;
  const original = originalPositionFor(map, { line, column });
  assert.ok(original.source?.endsWith('.ts') && original.line > 0, `${name}: original TS location`);
  mappings.push({ name, generated: { line, column }, original });
}
const css = await readFile('dist/btn-kit.css');
sizes.css = { bytes: css.length, gzip9: gzip(css) };
const budgets = {
  css: { actual: sizes.css.gzip9, guideline: 4096 },
  behavior: { actual: sizes.behavior.gzip9, guideline: 2048 },
  rippleAdditional: { actual: sizes.ripple.gzip9 - sizes.behavior.gzip9, guideline: 2048 },
  vueAdditional: { actual: sizes.all.gzip9 - sizes.ripple.gzip9, guideline: 2048 },
  total: { actual: sizes.all.gzip9 + sizes.css.gzip9, guideline: 10240 },
};
const members = execFileSync('tar', ['-tf', archive], { encoding: 'utf8' }).trim().split(/\r?\n/);
const forbidden =
  /(?:^|\/)(?:AGENTS|ARCHITECTURE|CONCEPT|ROADMAP|HANDOFF|AUDIT|PROGRESS|CHANGELOG|REPORT)\.md$|(?:^|\/)(?:\.work|benchmarks|examples)(?:\/|$)/i;
for (const member of members) {
  assert.ok(!forbidden.test(member), member);
  const body = execFileSync('tar', ['-xOf', archive, member], { encoding: 'utf8' });
  assert.doesNotMatch(
    body,
    /(?:AGENTS|ARCHITECTURE|CONCEPT|ROADMAP|HANDOFF|AUDIT|PROGRESS|CHANGELOG|REPORT)\.md|\.work[/]|[CD]:[\\/](?:Users|Projects)/i,
  );
}
const dist = {};
for (const name of await readdir('dist')) dist[name] = (await stat(`dist/${name}`)).size;
await writeFile(
  `${output}/package-results.json`,
  JSON.stringify(
    {
      sizes,
      budgets,
      dist,
      sourcemaps: mappings,
      tarball: {
        filename: pack.filename,
        bytes: pack.size,
        unpackedBytes: pack.unpackedSize,
        members,
      },
    },
    null,
    2,
  ),
);
console.log(
  JSON.stringify(
    {
      budgets,
      tarballFiles: members.length,
      sourcemaps: mappings.length,
      consumers: 'Bundler/Node16/ESM/CJS/optional-peer PASS',
    },
    null,
    2,
  ),
);
