import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { chromium, webkit } from 'playwright';
import { rolldown } from 'rolldown';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { ssrView } from './runtime.fixture.js';

assert.ok(process.env.PLAYWRIGHT_BROWSERS_PATH, 'Use inherited PLAYWRIGHT_BROWSERS_PATH');
const output = resolve(process.env.BTN_KIT_TEST_OUTPUT || '.work/checks');
await mkdir(output, { recursive: true });
const bundle = await rolldown({
  input: 'tests/runtime.fixture.js',
  platform: 'browser',
  transform: {
    define: {
      'process.env.NODE_ENV': '"development"',
      __VUE_OPTIONS_API__: 'true',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
  },
});
await bundle.write({ file: `${output}/fixture.js`, format: 'esm' });
await bundle.close();
const fixture = await readFile(`${output}/fixture.js`);
const css = await readFile('dist/btn-kit.css');
const markup = await renderToString(createSSRApp({ render: ssrView }));
await writeFile(`${output}/ssr.html`, markup);
const server = createServer((request, response) => {
  if (request.url === '/fixture.js') {
    response.setHeader('content-type', 'text/javascript');
    response.end(fixture);
  } else if (request.url === '/btn-kit.css') {
    response.setHeader('content-type', 'text/css');
    response.end(css);
  } else {
    response.setHeader('content-type', 'text/html');
    response.end(
      `<!doctype html><html lang="en"><meta charset="utf-8"><link rel="stylesheet" href="/btn-kit.css"><style>body{font-family:Arial;margin:24px}main{display:flex;flex-wrap:wrap;gap:12px}#ssr{display:none}</style><main></main><div id="ssr">${markup}</div><script type="module" src="/fixture.js"></script></html>`,
    );
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const reports = [];
const engines = { chromium, webkit, chrome: chromium, edge: chromium };
const selected = process.env.BTN_KIT_BROWSERS?.split(',') ?? ['chromium', 'webkit'];
assert.ok(
  selected.length && selected.every((name) => name in engines),
  'Unknown browser selection',
);
try {
  for (const name of selected) {
    const engine = engines[name];
    const channel = name === 'chrome' ? 'chrome' : name === 'edge' ? 'msedge' : undefined;
    const browser = await engine.launch({ headless: true, channel });
    const report = {
      browser: name,
      version: browser.version(),
      checks: [],
      errors: [],
      warnings: [],
    };
    reports.push(report);
    try {
      const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
      page.setDefaultTimeout(15000);
      page.on('pageerror', (error) => report.errors.push(error.message));
      page.on('console', (message) => {
        if (['warning', 'error'].includes(message.type())) report.warnings.push(message.text());
      });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.runContracts);
      report.checks.push(...(await page.evaluate(() => window.runContracts())));
      // Native navigation checks open tabs; keep rAF measurements in the foreground.
      for (const popup of page.context().pages()) {
        if (popup !== page) await popup.close();
      }
      await page.bringToFront();
      const check = (condition, name, detail) => {
        report.checks.push({ name, pass: !!condition });
        assert.ok(condition, `${report.browser}: ${name}: ${JSON.stringify(detail)}`);
      };
      await page.evaluate(() => {
        document.querySelector('main').innerHTML =
          '<button id="pointer" class="bk" type="button"><span class="bk__content">Ripple</span></button><button id="native-key" class="bk" type="button"><span class="bk__content">Keys</span></button>';
        window.pointer = document.querySelector('#pointer');
        window.owner = window.lib.attachButton(window.pointer, { ripple: window.lib.attachRipple });
        window.pointerEvent = (type, options = {}) => {
          const rect = window.pointer.getBoundingClientRect();
          window.pointer.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              isPrimary: true,
              pointerId: 7,
              pointerType: 'mouse',
              button: 0,
              clientX: rect.left + 10,
              clientY: rect.top + 10,
              ...options,
            }),
          );
        };
        window.snapshot = () => ({
          marker: window.pointer.hasAttribute('data-bk-ripple'),
          animations: window.pointer
            .getAnimations({ subtree: true })
            .filter(
              (animation) =>
                animation.effect?.pseudoElement === '::before' &&
                !(animation instanceof CSSTransition) &&
                !(animation instanceof CSSAnimation),
            ).length,
          opacity: getComputedStyle(window.pointer, '::before').opacity,
          outside: getComputedStyle(window.pointer, '::before').getPropertyValue(
            '--_bk-ripple-base',
          ),
        });
        window.keyActions = 0;
        window.lib.attachButton(document.querySelector('#native-key'));
        document.querySelector('#native-key').addEventListener('click', () => window.keyActions++);
      });
      await page.locator('#pointer').hover();
      await page.mouse.down();
      let state = await page.evaluate(() => window.snapshot());
      check(
        state.marker &&
          state.animations === 1 &&
          +state.opacity === 0.18 &&
          Math.abs(+state.outside - 0.08 / 0.18) < 0.001,
        'Contained uses actual .18/.08 one-layer mask',
        state,
      );
      await page.mouse.up();
      await page.waitForFunction(() => !window.snapshot().marker);
      check(
        (await page.evaluate(() => window.snapshot())).animations === 0,
        'normal finish releases WAAPI resources',
      );
      const historical = await page.evaluate(() => {
        const element = window.pointer;
        const rect = element.getBoundingClientRect();
        window.pointerEvent('pointerdown', {
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        });
        const animation = element
          .getAnimations({ subtree: true })
          .find(
            (entry) =>
              !(entry instanceof CSSTransition) && entry.effect?.pseudoElement === '::before',
          );
        animation.pause();
        const samples = [75, 150, 300, 450].map((time) => {
          animation.currentTime = time;
          const css = getComputedStyle(element, '::before');
          return {
            time,
            radius: parseFloat(css.getPropertyValue('--_bk-ripple-radius')),
            alpha: parseFloat(css.getPropertyValue('--_bk-ripple-alpha')),
          };
        });
        const current = animation.currentTime;
        window.pointerEvent('pointerup');
        const result = {
          duration: animation.effect.getTiming().duration,
          growth:
            animation.effect
              .getKeyframes()
              .find((frame) => parseFloat(frame['--_bk-ripple-radius']) > 0).offset *
            animation.effect.getTiming().duration,
          easing: animation.effect.getKeyframes()[0].easing,
          same:
            element.getAnimations({ subtree: true }).includes(animation) &&
            animation.currentTime === current,
          radius: Math.hypot(rect.width / 2, rect.height / 2),
          samples,
        };
        animation.cancel();
        return result;
      });
      check(
        historical.duration === 750 &&
          historical.growth === 675 &&
          historical.easing === 'cubic-bezier(0.61, 1, 0.88, 1)',
        'CSS settings keep 750ms fade and accelerate center growth to 675ms',
      );
      check(historical.same, 'pointerup does not restart growth or add a fade stage');
      for (const [index, strength] of [0.840167, 0.689127, 0.417798, 0.197702].entries()) {
        const sample = historical.samples[index];
        check(
          Math.abs(sample.alpha - strength) < 0.0001 &&
            Math.abs(
              sample.radius - historical.radius * [0.177068, 0.343145, 0.636067, 0.861255][index],
            ) < 0.03,
          `origin-relative radius and historical intensity at ${sample.time}ms`,
          sample,
        );
      }
      await page.waitForFunction(() => !window.snapshot().marker);

      for (const [width, height] of [
        [160, 44],
        [44, 44],
        [280, 44],
      ]) {
        for (const [xRatio, yRatio, growth] of [
          [0.5, 0.5, 675],
          [0.25, 0.5, 712.5],
          [0.75, 0.5, 712.5],
          [0, 0.5, 750],
          [0.5, 0, 750],
        ]) {
          const result = await page.evaluate(
            ([width, height, xRatio, yRatio]) => {
              const element = window.pointer;
              element.style.width = `${width}px`;
              element.style.height = `${height}px`;
              const rect = element.getBoundingClientRect();
              window.pointerEvent('pointerdown', {
                clientX: rect.left + width * xRatio,
                clientY: rect.top + height * yRatio,
              });
              const animation = element
                .getAnimations({ subtree: true })
                .find(
                  (entry) =>
                    !(entry instanceof CSSTransition) && entry.effect?.pseudoElement === '::before',
                );
              animation.pause();
              animation.currentTime = 750;
              const radius = parseFloat(
                getComputedStyle(element, '::before').getPropertyValue('--_bk-ripple-radius'),
              );
              const growth =
                animation.effect
                  .getKeyframes()
                  .find((frame) => parseFloat(frame['--_bk-ripple-radius']) > 0).offset *
                animation.effect.getTiming().duration;
              animation.currentTime = 150;
              const result = {
                radius,
                growth,
                alpha: +getComputedStyle(element, '::before').getPropertyValue(
                  '--_bk-ripple-alpha',
                ),
              };
              window.pointerEvent('pointercancel');
              element.style.removeProperty('width');
              element.style.removeProperty('height');
              return result;
            },
            [width, height, xRatio, yRatio],
          );
          check(
            Math.abs(
              result.radius -
                Math.hypot(
                  width * Math.max(xRatio, 1 - xRatio),
                  height * Math.max(yRatio, 1 - yRatio),
                ),
            ) < 0.01 &&
              Math.abs(result.growth - growth) < 0.01 &&
              Math.abs(result.alpha - 0.689127) < 0.0001,
            `${width}x${height} origin ${xRatio}/${yRatio} preserves radius/fade and uses ${growth}ms growth`,
            result,
          );
        }
      }

      for (const [duration, fade, time, radiusProgress, strength] of [
        ['750ms', '375ms', 75, 0.159833, 0.689127],
        ['375ms', '750ms', 75, 0.310873, 0.840167],
        ['0ms', '750ms', 75, 1, 0.840167],
        ['750ms', '0ms', 75, 0.159833, 0],
      ]) {
        const channels = await page.evaluate(
          ([duration, fade, time]) => {
            window.pointer.style.setProperty('--bk-ripple-duration', duration);
            window.pointer.style.setProperty('--bk-ripple-fade-duration', fade);
            const rect = window.pointer.getBoundingClientRect();
            window.pointerEvent('pointerdown', {
              clientX: rect.left,
              clientY: rect.top + rect.height / 2,
            });
            const animation = window.pointer
              .getAnimations({ subtree: true })
              .find(
                (entry) =>
                  !(entry instanceof CSSTransition) && entry.effect?.pseudoElement === '::before',
              );
            animation.pause();
            animation.currentTime = time;
            const css = getComputedStyle(window.pointer, '::before');
            const result = {
              radius:
                parseFloat(css.getPropertyValue('--_bk-ripple-radius')) /
                Math.hypot(rect.width, rect.height / 2),
              alpha: parseFloat(css.getPropertyValue('--_bk-ripple-alpha')),
            };
            window.pointerEvent('pointercancel');
            window.pointer.style.removeProperty('--bk-ripple-duration');
            window.pointer.style.removeProperty('--bk-ripple-fade-duration');
            return result;
          },
          [duration, fade, time],
        );
        check(
          Math.abs(channels.radius - radiusProgress) < 0.0001 &&
            Math.abs(channels.alpha - strength) < 0.0001,
          `independent simultaneous channels ${duration}/${fade}`,
          channels,
        );
      }

      for (const variant of ['contained', 'outlined', 'text']) {
        for (const [direction, smoothing, mergeDirection] of [
          ['leave', 0],
          ['return', 0.5],
          ['leave', 1],
          ['leave', 0.5, 'ltr'],
          ['leave', 0.5, 'rtl'],
        ]) {
          await page.evaluate(
            ({ variant, smoothing, mergeDirection }) => {
              window.pointer.className = `bk bk--${variant}`;
              window.pointer.style.setProperty('--bk-corner-smoothing', smoothing);
              const group = window.pointer.parentElement;
              group.classList.toggle('bk-group', !!mergeDirection);
              group.classList.toggle('bk-group--merge', !!mergeDirection);
              group.dir = mergeDirection || 'ltr';
              group.style.setProperty('--bk-corner-smoothing', smoothing);
              document.querySelector('#native-key').className = `bk bk--${variant}`;
            },
            { variant, smoothing: String(smoothing), mergeDirection },
          );
          await page.locator('#pointer').hover();
          await page.waitForTimeout(270);
          await page.mouse.down();
          await page.mouse.up();
          await page.evaluate(async () => {
            window.hoverWave = window.pointer
              .getAnimations({ subtree: true })
              .find(
                (entry) =>
                  !(entry instanceof CSSTransition) && entry.effect?.pseudoElement === '::before',
              );
            window.hoverWave.pause();
            await window.hoverWave.ready;
            window.hoverWave.currentTime = 150;
          });
          const contour = await page.locator('#pointer').evaluate((element, smoothing) => {
            const host = getComputedStyle(element);
            const layer = getComputedStyle(element, '::before');
            return {
              matches:
                host.borderRadius === layer.borderRadius &&
                host.getPropertyValue('corner-shape') === layer.getPropertyValue('corner-shape'),
              radius: host.borderStartStartRadius,
              expected: CSS.supports(
                'corner-shape',
                'superellipse(calc(1 + 0.5 * clamp(0, 0.5, 1)))',
              )
                ? `${10 + 6 * smoothing}px`
                : '10px',
              mask: layer.maskImage,
            };
          }, smoothing);
          check(
            contour.matches && contour.radius === contour.expected && contour.mask !== 'none',
            `${variant}/${smoothing}/${mergeDirection || 'standalone'} actual Ripple shares the button corner contour`,
            contour,
          );
          await page.mouse.move(1050, 850);
          const tween = await page.evaluate(async () => {
            window.baseTween = window.pointer
              .getAnimations({ subtree: true })
              .find(
                (entry) =>
                  entry instanceof CSSTransition &&
                  entry.transitionProperty === '--_bk-ripple-base',
              );
            window.baseTween.pause();
            await window.baseTween.ready;
            window.baseTween.currentTime = 60;
            const css = getComputedStyle(window.pointer, '::before');
            return {
              outside: +css.opacity * +css.getPropertyValue('--_bk-ripple-base'),
              duration: window.baseTween.effect.getTiming().duration,
              same:
                window.pointer.getAnimations({ subtree: true }).includes(window.hoverWave) &&
                window.hoverWave.currentTime === 150,
            };
          });
          check(
            tween.same && tween.duration === 250 && tween.outside > 0 && tween.outside < 0.08,
            `${variant} ${direction} smooth Hover preserves the wave`,
            tween,
          );
          if (direction === 'return') {
            await page.evaluate(() => window.baseTween.finish());
            await page.locator('#pointer').hover();
            await page.evaluate(async () => {
              const transition = window.pointer
                .getAnimations({ subtree: true })
                .find(
                  (entry) =>
                    entry instanceof CSSTransition &&
                    entry.transitionProperty === '--_bk-ripple-base',
                );
              transition.pause();
              await transition.ready;
              transition.currentTime = 60;
            });
          }
          const handoff = await page.evaluate(async () => {
            const css = getComputedStyle(window.pointer, '::before');
            const before = +css.opacity * +css.getPropertyValue('--_bk-ripple-base');
            const done = window.hoverWave.finished;
            window.hoverWave.finish();
            await done;
            const samples = [];
            for (let index = 0; index < 20; index++) {
              samples.push(+getComputedStyle(window.pointer, '::before').opacity);
              await new Promise(requestAnimationFrame);
            }
            return { before, samples, marker: window.snapshot().marker };
          });
          check(
            !handoff.marker &&
              Math.abs(handoff.samples[0] - handoff.before) < 0.001 &&
              handoff.samples.every(
                (value, index, samples) =>
                  value >= 0 &&
                  value <= 0.081 &&
                  (!index ||
                    (direction === 'leave'
                      ? value <= samples[index - 1] + 0.001
                      : value >= samples[index - 1] - 0.001)),
              ) &&
              Math.abs(handoff.samples.at(-1) - (direction === 'leave' ? 0 : 0.08)) < 0.001,
            `${variant} ${direction} finishes during Hover transition without a pulse`,
            handoff,
          );
        }
      }
      await page.evaluate(() => {
        window.pointer.className = 'bk';
        window.pointer.style.removeProperty('--bk-corner-smoothing');
        const group = window.pointer.parentElement;
        group.classList.remove('bk-group', 'bk-group--merge');
        group.removeAttribute('dir');
        group.style.removeProperty('--bk-corner-smoothing');
        document.querySelector('#native-key').className = 'bk';
      });
      await page.locator('#pointer').hover();
      await page.waitForTimeout(270);

      await page.evaluate(() => {
        window.pointer.style.setProperty('--bk-state-duration', '240ms');
        window.pointer.style.setProperty('--bk-state-easing', 'linear');
        window.pointerEvent('pointerdown');
        window.pointerEvent('pointerup');
      });
      await page.mouse.move(1050, 850);
      const customHover = await page.evaluate(async () => {
        const transition = window.pointer
          .getAnimations({ subtree: true })
          .find(
            (entry) =>
              entry instanceof CSSTransition && entry.transitionProperty === '--_bk-ripple-base',
          );
        transition.pause();
        await transition.ready;
        transition.currentTime = 120;
        const css = getComputedStyle(window.pointer, '::before');
        return {
          duration: transition.effect.getTiming().duration,
          easing: transition.effect.getTiming().easing,
          outside: +css.opacity * +css.getPropertyValue('--_bk-ripple-base'),
        };
      });
      check(
        customHover.duration === 240 &&
          customHover.easing === 'linear' &&
          Math.abs(customHover.outside - 0.04) < 0.001,
        'Hover during Ripple reads CSS duration and easing overrides',
        customHover,
      );
      const offHover = await page.evaluate(() => {
        window.owner.update({ ripple: false });
        const baseTransitions = window.pointer
          .getAnimations({ subtree: true })
          .filter(
            (entry) =>
              entry instanceof CSSTransition && entry.transitionProperty === '--_bk-ripple-base',
          ).length;
        const result = { ...window.snapshot(), baseTransitions };
        window.pointer.style.removeProperty('--bk-state-duration');
        window.pointer.style.removeProperty('--bk-state-easing');
        window.owner.update({ ripple: window.lib.attachRipple });
        return result;
      });
      check(
        !offHover.marker && offHover.animations === 0 && offHover.baseTransitions === 0,
        'Ripple off releases an in-progress Hover transition',
        offHover,
      );

      for (const mode of ['hover', 'normal']) {
        await page.locator('#pointer').hover();
        await page.evaluate(() => {
          window.pointerEvent('pointerdown');
          window.pointerEvent('pointerup');
        });
        if (mode === 'normal') {
          await page.mouse.move(1050, 850);
          await page.waitForTimeout(270);
        }
        await page.evaluate(() =>
          window.pointer
            .getAnimations({ subtree: true })
            .find(
              (entry) =>
                !(entry instanceof CSSTransition) && entry.effect?.pseudoElement === '::before',
            )
            .finish(),
        );
        await page.waitForFunction(() => !window.snapshot().marker);
        const handoff = await page.evaluate(async () => {
          const samples = [];
          for (let index = 0; index < 10; index++) {
            samples.push({
              opacity: +getComputedStyle(window.pointer, '::before').opacity,
              transitions: window.pointer
                .getAnimations({ subtree: true })
                .filter(
                  (entry) =>
                    entry instanceof CSSTransition && entry.transitionProperty === 'opacity',
                ).length,
            });
            await new Promise(requestAnimationFrame);
          }
          return samples;
        });
        const expected = mode === 'hover' ? 0.08 : 0;
        check(
          handoff.every((sample) => Math.abs(sample.opacity - expected) < 0.001),
          `${mode} handoff has no second opacity pulse`,
          handoff,
        );
      }
      await page.locator('#pointer').hover();
      await page.mouse.down();
      await page.evaluate(() =>
        window.pointer
          .getAnimations({ subtree: true })
          .find(
            (entry) =>
              !(entry instanceof CSSTransition) && entry.effect?.pseudoElement === '::before',
          )
          .finish(),
      );
      await page.waitForFunction(() => window.pointer.getAttribute('data-bk-ripple') === 'settled');
      state = await page.evaluate(() => window.snapshot());
      check(
        state.animations === 0 && Math.abs(+state.opacity - 0.08) < 0.001,
        'held wave settles without a second animation',
      );
      await page.mouse.up();
      await page.waitForFunction(() => !window.snapshot().marker);
      check(
        Math.abs(+(await page.evaluate(() => window.snapshot())).opacity - 0.08) < 0.001,
        'release after settled wave preserves Hover',
      );
      for (const variant of ['outlined', 'text']) {
        state = await page.evaluate((variant) => {
          window.pointer.className = `bk bk--${variant}`;
          window.pointerEvent('pointerdown');
          return window.snapshot();
        }, variant);
        check(
          state.marker && +state.opacity === 0.1 && Math.abs(+state.outside - 0.8) < 0.001,
          `${variant} reads current .10 intensity`,
          state,
        );
        await page.evaluate(() => window.owner.update());
      }
      const values = [
        ['.12', '.20', true],
        ['0', '.20', true],
        ['.2', '.1', false],
        ['.08', '0', false],
        ['-.1', '.2', false],
        ['.08', '1.1', false],
        ['calc(.04 * 2)', '.2', false],
      ];
      for (const [hover, pressed, spatial] of values) {
        state = await page.evaluate(
          ([hover, pressed]) => {
            window.pointer.style.setProperty('--bk-hover-opacity', hover);
            window.pointer.style.setProperty('--bk-pressed-opacity', pressed);
            window.pointerEvent('pointerdown');
            return window.snapshot();
          },
          [hover, pressed],
        );
        check(
          state.marker === spatial && state.animations === (spatial ? 1 : 0),
          `numeric override ${hover}/${pressed}`,
          state,
        );
        await page.evaluate(() => window.owner.update());
      }
      await page.evaluate(() => {
        window.pointer.style.removeProperty('--bk-hover-opacity');
        window.pointer.style.removeProperty('--bk-pressed-opacity');
      });
      for (const [property, value, spatial] of [
        ['--bk-ripple-duration', '0ms', true],
        ['--bk-ripple-duration', 'calc(100ms + 200ms)', false],
        ['--bk-ripple-duration', '-1ms', false],
        ['--bk-ripple-easing', 'nonsense', false],
        ['--_bk-ripple-center-scale', '0', false],
        ['--_bk-ripple-center-scale', '1.1', false],
        ['--_bk-ripple-center-scale', 'nonsense', false],
      ]) {
        state = await page.evaluate(
          ([property, value]) => {
            window.pointer.style.setProperty(property, value);
            window.pointerEvent('pointerdown');
            return window.snapshot();
          },
          [property, value],
        );
        check(state.marker === spatial, `motion override ${property}=${value}`, state);
        await page.evaluate((property) => {
          window.owner.update();
          window.pointer.style.removeProperty(property);
        }, property);
      }
      for (const type of [
        'pointercancel',
        'pointerleave',
        'lostpointercapture',
        'contextmenu',
        'scroll',
        'blur',
      ]) {
        state = await page.evaluate((type) => {
          window.pointerEvent('pointerdown');
          if (['scroll', 'blur'].includes(type)) window.dispatchEvent(new Event(type));
          else if (type === 'contextmenu') window.pointer.dispatchEvent(new MouseEvent(type));
          else window.pointerEvent(type);
          return window.snapshot();
        }, type);
        check(!state.marker && state.animations === 0, `${type} cancels and cleans wave`, state);
      }
      state = await page.evaluate(() => {
        window.pointerEvent('pointerdown', { pointerType: 'touch' });
        window.pointerEvent('pointerup', { pointerType: 'touch' });
        window.pointerEvent('lostpointercapture', { pointerType: 'touch' });
        window.pointerEvent('pointerleave', { pointerType: 'touch' });
        return window.snapshot();
      });
      check(
        state.marker && state.animations === 1,
        'touch boundary/capture after up preserves Finishing',
        state,
      );
      await page.waitForFunction(() => !window.snapshot().marker);
      state = await page.evaluate(() => {
        window.pointerEvent('pointerdown');
        window.pointerEvent('pointercancel');
        window.pointerEvent('pointerdown');
        return window.snapshot();
      });
      await page.waitForTimeout(20);
      check(
        (await page.evaluate(() => window.snapshot())).marker && state.animations === 1,
        'cancelled finished promise cannot clear replacement wave',
      );
      state = await page.evaluate(() => {
        window.owner.update();
        return window.snapshot();
      });
      check(state.marker, 'equal owner update preserves a current wave');
      state = await page.evaluate(() => {
        window.pointer.style.setProperty('--_bk-ripple-center-scale', '.95');
        window.owner.update();
        const result = window.snapshot();
        window.pointer.style.removeProperty('--_bk-ripple-center-scale');
        return result;
      });
      check(!state.marker && state.animations === 0, 'changed center timing cancels stale wave');
      await page.evaluate(() => window.pointerEvent('pointerdown'));
      state = await page.evaluate(() => {
        window.pointer.style.setProperty('--bk-pressed-opacity', '.3');
        window.owner.update();
        return window.snapshot();
      });
      check(!state.marker && state.animations === 0, 'changed CSS settings cancel stale wave');
      state = await page.evaluate(() => {
        window.pointer.style.display = 'none';
        window.pointerEvent('pointerdown');
        const result = window.snapshot();
        window.pointer.style.removeProperty('display');
        return result;
      });
      check(!state.marker && state.animations === 0, 'non-rendered root keeps static fallback');
      await page.evaluate(() => {
        window.pointer.style.removeProperty('--bk-pressed-opacity');
        window.pointerEvent('pointerdown');
      });
      await page.evaluate(() => window.owner.update({ progress: true }));
      state = await page.evaluate(() => window.snapshot());
      check(!state.marker && state.animations === 0, 'Progress immediately cancels wave');
      await page.evaluate(() => window.owner.update({ progress: false }));
      await page.evaluate(() => {
        window.pointerEvent('pointerdown');
        window.pointerEvent('pointerup');
        window.pointer
          .getAnimations({ subtree: true })
          .find(
            (animation) =>
              !(animation instanceof CSSTransition) &&
              animation.effect?.pseudoElement === '::before',
          )
          .cancel();
      });
      await page.waitForFunction(() => !window.snapshot().marker);
      check(
        (await page.evaluate(() => window.snapshot())).animations === 0,
        'external cancellation during early Finishing releases marker and animation',
      );
      await page.evaluate(() => {
        window.fieldset = document.createElement('fieldset');
        window.pointer.parentElement.append(window.fieldset);
        window.fieldset.append(window.pointer);
        window.pointerEvent('pointerdown');
      });
      await page.waitForTimeout(330);
      state = await page.evaluate(() => window.snapshot());
      check(
        state.marker && state.animations === 1,
        'held press continues the same simultaneous growth/fade',
      );
      state = await page.evaluate(() => {
        window.pointerEvent('pointerup');
        window.fieldset.disabled = true;
        return window.snapshot();
      });
      check(+state.opacity === 0, 'inherited Disabled hides fading layer before owner sync');
      state = await page.evaluate(() => {
        window.owner.update();
        return window.snapshot();
      });
      check(
        !state.marker && state.animations === 0,
        'owner sync inherited Disabled cancels owned resources',
      );
      await page.evaluate(() => {
        window.fieldset.disabled = false;
        window.fieldset.parentElement.append(window.pointer);
        window.fieldset.remove();
        window.owner.update();
      });
      for (const options of [{ isPrimary: false }, { button: 1 }]) {
        state = await page.evaluate((options) => {
          window.pointerEvent('pointerdown', options);
          return window.snapshot();
        }, options);
        check(!state.marker, 'non-primary or non-main pointer has no wave', options);
      }
      await page.evaluate(() => window.pointerEvent('pointerdown'));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForFunction(
        () => matchMedia('(prefers-reduced-motion: reduce)').matches && !window.snapshot().marker,
      );
      state = await page.evaluate(() => {
        window.pointerEvent('pointerdown');
        return window.snapshot();
      });
      check(
        !state.marker && state.animations === 0,
        'live reduced motion cancels and disables spatial resources',
      );
      await page.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'active' });
      await page.waitForFunction(
        () =>
          !matchMedia('(prefers-reduced-motion: reduce)').matches &&
          matchMedia('(forced-colors: active)').matches,
      );
      state = await page.evaluate(() => {
        window.pointerEvent('pointerdown');
        return window.snapshot();
      });
      check(!state.marker, 'forced colors uses static fallback');
      await page.emulateMedia({ forcedColors: 'none' });
      await page.waitForFunction(() => !matchMedia('(forced-colors: active)').matches);
      state = await page.evaluate(() => {
        const Original = window.KeyframeEffect;
        window.KeyframeEffect = () => {
          throw new Error('unsupported pseudo');
        };
        window.pointerEvent('pointerdown');
        window.KeyframeEffect = Original;
        return window.snapshot();
      });
      check(
        !state.marker && state.animations === 0,
        'WAAPI capability failure cleans up to static fallback',
      );
      const cleanup = await page.evaluate(() => {
        const element = window.pointer;
        element.style.setProperty('--_bk-ripple-x', '77px', 'important');
        window.pointerEvent('pointerdown');
        element.style.setProperty('--_bk-ripple-y', '123px');
        window.owner.dispose();
        window.pointerEvent('pointerdown');
        return [
          window.snapshot(),
          element.style.getPropertyValue('--_bk-ripple-x'),
          element.style.getPropertyPriority('--_bk-ripple-x'),
          element.style.getPropertyValue('--_bk-ripple-y'),
        ];
      });
      check(
        !cleanup[0].marker &&
          cleanup[0].animations === 0 &&
          cleanup[1] === '77px' &&
          cleanup[2] === 'important' &&
          cleanup[3] === '123px',
        'dispose restores owned declarations/priority and preserves external writes',
        cleanup,
      );
      await page.locator('#native-key').focus();
      await page.keyboard.press('Space');
      await page.keyboard.press('Enter');
      check(
        await page.evaluate(
          () =>
            window.keyActions === 2 &&
            !document.querySelector('#native-key').hasAttribute('data-bk-pressed'),
        ),
        'native keyboard activations are not synthesized or duplicated',
      );
      const touchPage = await browser.newPage({ hasTouch: true });
      try {
        await touchPage.goto(`http://127.0.0.1:${server.address().port}`);
        await touchPage.waitForFunction(() => window.lib);
        await touchPage.evaluate(() => {
          document.querySelector('main').innerHTML =
            '<button id="touch-native" class="bk" type="button"><span class="bk__content">Tap</span></button>';
          window.touchActions = 0;
          window.lib.attachButton(document.querySelector('#touch-native'));
          document
            .querySelector('#touch-native')
            .addEventListener('click', () => window.touchActions++);
        });
        await touchPage.locator('#touch-native').tap();
        await touchPage.locator('#touch-native').tap();
        check(
          await touchPage.evaluate(
            () =>
              window.touchActions === 2 &&
              !document.querySelector('#touch-native').hasAttribute('data-bk-pressed'),
          ),
          'touchstart workaround preserves one native activation per tap without JS Pressed',
        );
      } finally {
        await touchPage.close();
      }
      check(report.errors.length === 0, 'no page errors', report.errors);
      check(report.warnings.length === 0, 'no Vue/hydration warnings', report.warnings);
      console.log(`${name} ${report.version}: ${report.checks.length} runtime checks PASS`);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
  await writeFile(`${output}/runtime-results.json`, JSON.stringify(reports, null, 2));
}
