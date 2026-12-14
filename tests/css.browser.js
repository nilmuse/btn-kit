import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { chromium, webkit } from 'playwright';

assert.ok(process.env.PLAYWRIGHT_BROWSERS_PATH, 'Use inherited PLAYWRIGHT_BROWSERS_PATH');
const output = process.env.BTN_KIT_TEST_OUTPUT && resolve(process.env.BTN_KIT_TEST_OUTPUT);
if (output) await mkdir(output, { recursive: true });
const css = await readFile(new URL('../dist/btn-kit.css', import.meta.url));
const html =
  '<!doctype html><html lang="en"><meta charset="utf-8"><link rel="stylesheet" href="/btn-kit.css"><style>body{font-family:Arial,sans-serif;margin:24px}main>div{margin-block:12px}.limited{width:100px}</style><main></main></html>';
const server = createServer((request, response) => {
  response.setHeader('Content-Type', request.url === '/btn-kit.css' ? 'text/css' : 'text/html');
  response.end(request.url === '/btn-kit.css' ? css : html);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const results = [];
const icon =
  '<span class="bk__icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path fill="currentColor" d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z"/></svg></span>';
const label = '<span class="bk__label">Save</span>';
const button = (id, classes = '', content = 'Save', attrs = '', tag = 'button') =>
  `<${tag} id="${id}" class="bk ${classes}" ${tag === 'button' ? 'type="button"' : 'href="#guide"'} ${attrs}><span class="bk__content">${content}</span></${tag}>`;
const luminance = (rgb) =>
  rgb.reduce((sum, channel, index) => {
    const value = channel / 255;
    return (
      sum +
      [0.2126, 0.7152, 0.0722][index] *
        (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
const contrast = (foreground, background) => {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};
assert.equal(contrast([0, 0, 0], [255, 255, 255]), 21);
assert.equal(contrast([85, 85, 85], [85, 85, 85]), 1);

const engines = { chromium, webkit, chrome: chromium, edge: chromium };
const selected = process.env.BTN_KIT_BROWSERS?.split(',') ?? ['chromium', 'webkit'];
assert.ok(
  selected.length && selected.every((name) => name in engines),
  'Unknown browser selection',
);
try {
  for (const name of selected) {
    const channel = name === 'chrome' ? 'chrome' : name === 'edge' ? 'msedge' : undefined;
    const browser = await engines[name].launch({ headless: true, channel });
    const report = { browser: name, version: browser.version(), checks: [], errors: [] };
    results.push(report);
    const check = (condition, message, detail) => {
      report.checks.push({ message, pass: Boolean(condition), ...(condition ? {} : { detail }) });
      assert.ok(condition, `${name}: ${message}: ${JSON.stringify(detail)}`);
    };
    const near = (actual, expected, message, tolerance = 0.1) =>
      check(Math.abs(actual - expected) < tolerance, message, { actual, expected });
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => report.errors.push(error.message));
    const requests = [];
    page.on('request', (request) => requests.push(request.url()));
    const set = async (markup) => {
      await page.goto(url);
      await page.locator('main').evaluate((main, value) => {
        main.innerHTML = value;
      }, markup);
      await page.mouse.move(1190, 890);
    };
    const measure = (id) =>
      page.locator(`#${id}`).evaluate((element) => {
        const style = getComputedStyle(element);
        const before = getComputedStyle(element, '::before');
        const after = getComputedStyle(element, '::after');
        const content = element.querySelector('.bk__content');
        const rect = element.getBoundingClientRect();
        const contentRect = content.getBoundingClientRect();
        const iconElement = element.querySelector('.bk__icon');
        return {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          contentWidth: contentRect.width,
          contentHeight: contentRect.height,
          contentX: contentRect.x,
          contentOpacity: getComputedStyle(content).opacity,
          font: parseFloat(style.fontSize),
          line: parseFloat(style.lineHeight),
          gap: parseFloat(getComputedStyle(content).gap),
          icon: iconElement?.getBoundingClientRect().width,
          paddingStart: parseFloat(style.paddingInlineStart),
          paddingEnd: parseFloat(style.paddingInlineEnd),
          borderStart: parseFloat(style.borderInlineStartWidth),
          borderEnd: parseFloat(style.borderInlineEndWidth),
          radius: style.borderStartStartRadius,
          corners: [
            style.borderStartStartRadius,
            style.borderStartEndRadius,
            style.borderEndStartRadius,
            style.borderEndEndRadius,
          ],
          background: style.backgroundColor,
          color: style.color,
          borderColor: style.borderTopColor,
          opacity: style.opacity,
          layer: before.opacity,
          resolvedHover: Number(style.getPropertyValue('--_bk-hover-opacity')),
          resolvedPressed: Number(style.getPropertyValue('--_bk-pressed-opacity')),
          layerColor: before.backgroundColor,
          layerInset: before.insetInlineStart,
          layerRadius: before.borderStartStartRadius,
          cornerShape: style.getPropertyValue('corner-shape'),
          layerShape: before.getPropertyValue('corner-shape'),
          spinner: after.content,
          spinnerSize: after.width,
          spinnerColor: after.borderTopColor,
          spinnerBorder: after.borderTopWidth,
          spinnerPadding: after.paddingTop,
          spinnerBackground: after.backgroundImage,
          spinnerMask: after.maskImage,
          spinnerComposite: after.maskComposite,
          animation: after.animationName,
          duration: after.animationDuration,
          transition: before.transitionDuration,
          overflow: style.overflow,
          outline: style.outlineStyle,
          zIndex: style.zIndex,
        };
      });
    try {
      const shapedCorners = await page.evaluate(() =>
        CSS.supports('corner-shape', 'superellipse(calc(1 + 0.5 * clamp(0, 0.5, 1)))'),
      );
      let markup = '';
      const presets = {
        lt: [28, 12, 16, 16, 4, shapedCorners ? 10 : 6],
        sm: [36, 14, 20, 20, 6, shapedCorners ? 13 : 8],
        md: [44, 14, 20, 20, 8, shapedCorners ? 16 : 10],
        lg: [52, 16, 24, 24, 8, shapedCorners ? 19 : 12],
      };
      for (const size of Object.keys(presets)) {
        markup += '<div>';
        for (const variant of ['contained', 'outlined', 'text']) {
          markup += button(`${size}-${variant}`, `bk--${size} bk--${variant}`);
        }
        markup += button(`${size}-icon`, `bk--${size} bk--icon-only`, icon, 'aria-label="Add"');
        markup += '</div>';
      }
      markup += button('implicit') + button('explicit', 'bk--md bk--contained bk--rounded');
      await set(markup);
      for (const [size, [height, font, line, iconSize, gap, radius]] of Object.entries(presets)) {
        for (const variant of ['contained', 'outlined', 'text']) {
          const value = await measure(`${size}-${variant}`);
          near(value.height, height, `${size}/${variant} minimum height`);
          near(value.font, font, `${size}/${variant} font`);
          near(value.line, line, `${size}/${variant} line height`);
          near(
            value.paddingStart + value.borderStart,
            height / 2 - 2,
            `${size}/${variant} compact outer padding`,
          );
          near(parseFloat(value.radius), radius, `${size}/${variant} radius`);
          check(
            value.layerRadius === value.radius &&
              value.layerShape === value.cornerShape &&
              (!shapedCorners || value.cornerShape === 'superellipse(1.5)'),
            `${size}/${variant} button and State Layer share corner geometry`,
          );
          check(
            value.background === (variant === 'contained' ? 'rgb(85, 85, 85)' : 'rgba(0, 0, 0, 0)'),
            `${size}/${variant} background`,
            value,
          );
          check(
            value.color === (variant === 'contained' ? 'rgb(255, 255, 255)' : 'rgb(85, 85, 85)'),
            `${size}/${variant} content color`,
            value,
          );
          check(
            value.borderColor === (variant === 'outlined' ? 'rgb(85, 85, 85)' : 'rgba(0, 0, 0, 0)'),
            `${size}/${variant} border color`,
            value,
          );
        }
        const value = await measure(`${size}-icon`);
        near(value.width, height, `${size} icon-only width`);
        near(value.height, height, `${size} icon-only height`);
        near(value.icon, iconSize, `${size} icon size`);
        near(value.gap, gap, `${size} gap`);
        check(
          (await page.locator(`#${size}-icon`).ariaSnapshot()).includes('button "Add"'),
          `${size} icon accessible name`,
        );
      }
      const implicit = await measure('implicit');
      const explicit = await measure('explicit');
      for (const key of ['height', 'width', 'radius', 'cornerShape', 'background', 'color'])
        check(implicit[key] === explicit[key], `implicit/explicit ${key}`);
      check(implicit.transition === '0.25s, 0.125s', 'independent Hover and Pressed defaults');
      check(
        (await page
          .locator('#implicit')
          .evaluate((element) => getComputedStyle(element).touchAction)) === 'manipulation',
        'touch gestures allow panning and pinch without double-tap zoom',
      );
      await page.locator('#implicit').hover();
      await page.waitForTimeout(270);
      near(Number((await measure('implicit')).layer), 0.08, 'default Hover opacity', 0.001);
      await page.mouse.down();
      near(
        Number((await measure('implicit')).layer),
        0.18,
        'default Contained Pressed opacity',
        0.001,
      );
      await page.mouse.up();
      report.externalScriptOrigins = [
        ...new Set(
          requests
            .filter((request) => /\.(?:js|ts)(?:\?|$)/.test(request))
            .map((request) => new URL(request).origin)
            .filter((origin) => origin !== new URL(url).origin),
        ),
      ];
      check(
        requests.every(
          (request) =>
            new URL(request).origin !== new URL(url).origin || !/\.(?:js|ts)(?:\?|$)/.test(request),
        ),
        'plain HTML loads no application JS/Vue',
      );

      for (const [variant, expected] of [
        ['contained', 0.18],
        ['outlined', 0.1],
        ['text', 0.1],
      ]) {
        const id = `md-${variant}`;
        const resolved = await measure(id);
        near(resolved.resolvedHover, 0.08, `${variant} resolved Hover`, 0.001);
        near(
          resolved.resolvedPressed,
          expected,
          `${variant} resolved Pressed for future Ripple`,
          0.001,
        );
        near(
          resolved.resolvedHover / resolved.resolvedPressed,
          0.08 / expected,
          `${variant} Ripple outside alpha`,
          0.001,
        );
        await page.locator(`#${id}`).hover();
        await page.waitForTimeout(270);
        await page.mouse.down();
        const pressed = await measure(id);
        near(Number(pressed.layer), expected, `${variant} immediate short Pressed`, 0.001);
        check(pressed.transition === '0.25s', `${variant} entry leaves only Hover transition`);
        await page.waitForTimeout(24);
        await page.mouse.up();
        const release = await page.locator(`#${id}`).evaluate((element) => {
          const animation = element
            .getAnimations({ subtree: true })
            .find((item) => item.transitionProperty === '--_bk-pressed-progress');
          if (!animation) return null;
          animation.pause();
          const duration = animation.effect.getTiming().duration;
          animation.currentTime = duration / 2;
          const midpoint = Number(getComputedStyle(element, '::before').opacity);
          animation.finish();
          return { duration, midpoint, end: Number(getComputedStyle(element, '::before').opacity) };
        });
        check(
          release?.duration === 125 && release.midpoint > 0.08 && release.midpoint < expected,
          `${variant} short press releases smoothly`,
          release,
        );
        near(release.end, 0.08, `${variant} release returns to Hover`, 0.001);
      }
      await set(button('timing'));
      const timing = page.locator('#timing');
      await timing.hover();
      const hoverDuration = await timing.evaluate((element) => {
        const animation = element
          .getAnimations({ subtree: true })
          .find((item) => item.transitionProperty === '--_bk-hover-alpha');
        const duration = animation.effect.getTiming().duration;
        animation.finish();
        return duration;
      });
      check(hoverDuration === 250, 'Hover still enters over 250 ms');
      await page.mouse.move(1190, 890);
      await timing.evaluate((element) => {
        for (const animation of element.getAnimations({ subtree: true })) animation.finish();
        element.setAttribute('data-bk-pressed', '');
      });
      near(
        Number((await measure('timing')).layer),
        0.18,
        'non-Hover Pressed enters immediately',
        0.001,
      );
      const releaseToNormal = await timing.evaluate((element) => {
        element.removeAttribute('data-bk-pressed');
        getComputedStyle(element, '::before').opacity;
        const animation = element
          .getAnimations({ subtree: true })
          .find((item) => item.transitionProperty === '--_bk-pressed-progress');
        const result = animation.effect.getTiming();
        animation.finish();
        return [
          result.duration,
          result.delay,
          result.easing,
          getComputedStyle(element, '::before').opacity,
        ];
      });
      check(
        JSON.stringify(releaseToNormal) ===
          JSON.stringify([125, 0, 'cubic-bezier(0.2, 0, 0, 1)', '0']),
        'Pressed releases to Normal in 125 ms without delay',
        releaseToNormal,
      );
      for (const attribute of ['disabled', 'aria-disabled', 'aria-busy']) {
        const interrupted = await timing.evaluate((element, attribute) => {
          element.setAttribute('data-bk-pressed', '');
          getComputedStyle(element, '::before').opacity;
          element.removeAttribute('data-bk-pressed');
          getComputedStyle(element, '::before').opacity;
          element.setAttribute(attribute, attribute === 'disabled' ? '' : 'true');
          const opacity = getComputedStyle(element, '::before').opacity;
          const animations = element
            .getAnimations({ subtree: true })
            .filter((item) => item instanceof CSSTransition).length;
          element.removeAttribute(attribute);
          return [opacity, animations, getComputedStyle(element, '::before').opacity];
        }, attribute);
        check(
          JSON.stringify(interrupted) === '["0",0,"0"]',
          `${attribute} interrupts fade without revival`,
          interrupted,
        );
      }
      await timing.evaluate((element) => {
        element.parentElement.style.setProperty('--bk-state-duration', '600ms');
        element.parentElement.style.setProperty('--bk-state-easing', 'linear');
      });
      check(
        (await measure('timing')).transition === '0.6s, 0.6s',
        'inherited state duration still overrides both channels',
      );
      const customTiming = await timing.evaluate((element) => {
        element.setAttribute('data-bk-pressed', '');
        getComputedStyle(element, '::before').opacity;
        element.removeAttribute('data-bk-pressed');
        getComputedStyle(element, '::before').opacity;
        const animation = element
          .getAnimations({ subtree: true })
          .find((item) => item.transitionProperty === '--_bk-pressed-progress');
        const result = animation.effect.getTiming();
        animation.finish();
        return [result.duration, result.delay, result.easing];
      });
      check(
        JSON.stringify(customTiming) === '[600,0,"linear"]',
        'inherited duration/easing overrides drive the actual release',
        customTiming,
      );
      await timing.evaluate((element) => {
        element.style.setProperty('--bk-state-duration', '0ms');
        element.setAttribute('data-bk-pressed', '');
      });
      near(
        Number((await measure('timing')).layer),
        0.18,
        'zero duration preserves immediate Pressed',
        0.001,
      );
      await timing.evaluate((element) => element.removeAttribute('data-bk-pressed'));
      check(
        (await measure('timing')).layer === '0',
        'local zero duration suppresses release animation',
      );
      await set(
        `<div style="--bk-pressed-opacity:.26">${['contained', 'outlined', 'text'].map((variant) => button(`override-${variant}`, `bk--${variant}`)).join('')}</div>`,
      );
      for (const variant of ['contained', 'outlined', 'text']) {
        const id = `override-${variant}`;
        await page
          .locator(`#${id}`)
          .evaluate((element) => element.setAttribute('data-bk-pressed', ''));
        near(
          Number((await measure(id)).layer),
          0.26,
          `${variant} inherits the same public override`,
          0.001,
        );
        await page
          .locator(`#${id}`)
          .evaluate((element) => element.style.setProperty('--bk-pressed-opacity', 'initial'));
        near(
          Number((await measure(id)).layer),
          variant === 'contained' ? 0.18 : 0.1,
          `${variant} resets to variant default`,
          0.001,
        );
      }

      report.contrast = [];
      for (const surface of ['#ffffff', '#f6f5f2']) {
        await set(
          `<div style="background:${surface};padding:24px">${['contained', 'outlined', 'text'].map((variant) => button(`contrast-${variant}`, `bk--${variant}`)).join('')}</div>`,
        );
        for (const variant of ['contained', 'outlined', 'text']) {
          const target = page.locator(`#contrast-${variant}`);
          await page.mouse.move(1190, 890);
          for (const state of ['normal', 'hover', 'pressed']) {
            if (state === 'hover') {
              await target.hover();
              await page.waitForTimeout(270);
            }
            if (state === 'pressed') await page.mouse.down();
            const png = await target.screenshot();
            const sampled = await target.evaluate(async (element, encoded) => {
              const image = new Image();
              image.src = `data:image/png;base64,${encoded}`;
              await image.decode();
              const canvas = document.createElement('canvas');
              canvas.width = image.width;
              canvas.height = image.height;
              const context = canvas.getContext('2d');
              context.drawImage(image, 0, 0);
              const background = Array.from(
                context.getImageData(Math.floor(image.width / 2), 4, 1, 1).data,
              ).slice(0, 3);
              context.fillStyle = getComputedStyle(element).color;
              context.fillRect(0, 0, 1, 1);
              const foreground = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
              return { background, foreground };
            }, png.toString('base64'));
            const ratio = contrast(sampled.foreground, sampled.background);
            report.contrast.push({ surface, variant, state, ...sampled, ratio });
            check(ratio >= 4.5, `${variant}/${state} text contrast on ${surface}`, {
              ...sampled,
              ratio,
            });
            if (state === 'pressed') await page.mouse.up();
          }
        }
      }

      await set(
        `<div style="--bk-color:#174ea6;--bk-on-color:#fff;--bk-height:64px">${button('inherited', 'bk--lt')}${button('local', 'bk--lt', 'Save', 'style="--bk-height:80px"')}${button('reset', 'bk--lt', 'Save', 'style="--bk-height:initial"')}</div>`,
      );
      const inherited = await measure('inherited');
      near(inherited.height, 64, 'inherited height');
      near(inherited.paddingStart + inherited.borderStart, 30, 'inherited local formula');
      near(inherited.font, 12, 'height preserves discrete font');
      near(inherited.gap, 4, 'height preserves discrete gap');
      check(inherited.background === 'rgb(23, 78, 166)', 'ancestor theme inherits');
      near((await measure('local')).paddingStart + 1, 38, 'local height recalculates formula');
      near((await measure('reset')).height, 28, 'initial resets to preset');
      await page
        .locator('#local')
        .evaluate((element) => element.style.setProperty('--bk-padding-text', '11px'));
      near((await measure('local')).paddingStart, 10, 'public derived override wins');

      await set(
        button('start', 'bk--icon-start', icon + label) +
          button('end', 'bk--icon-end', label + icon) +
          button('both', 'bk--icon-start bk--icon-end', icon + label + icon) +
          `<div dir="rtl">${button('rtl', 'bk--icon-start', icon + label)}</div>` +
          button('square', 'bk--square') +
          button('round', 'bk--round') +
          button('radius', 'bk--round', 'Save', 'style="--bk-radius:5px"') +
          button('link', 'bk--outlined', 'Guide', '', 'a'),
      );
      for (const id of ['start', 'end', 'both', 'rtl']) {
        const value = await measure(id);
        near(
          value.paddingStart + value.borderStart,
          ['start', 'both', 'rtl'].includes(id) ? 12 : 20,
          `${id} logical start`,
        );
        near(
          value.paddingEnd + value.borderEnd,
          ['end', 'both'].includes(id) ? 12 : 20,
          `${id} logical end`,
        );
        near(value.height, 44, `${id} geometry`);
      }
      check((await measure('square')).radius === '0px', 'Square');
      check(parseFloat((await measure('round')).radius) >= 999, 'Round');
      check((await measure('radius')).radius === '5px', 'public radius overrides shape');
      for (const id of ['square', 'round', 'radius'])
        check(
          (await measure(id)).cornerShape !== 'superellipse(1.5)',
          `${id} keeps ordinary corner shape`,
        );
      await page.locator('#square').evaluate((element) => {
        element.classList.remove('bk--square');
        element.style.setProperty('--bk-height', '80px');
      });
      near(
        parseFloat((await measure('square')).radius),
        shapedCorners ? 29.5 : 19,
        'Rounded follows custom height',
      );
      await page
        .locator('#square')
        .evaluate((element) => element.style.setProperty('--bk-height', '1px'));
      near(parseFloat((await measure('square')).radius), 0, 'Rounded clamps at zero');
      near((await measure('link')).height, 44, 'anchor shares sizing');
      check(
        (await page.locator('#link').ariaSnapshot()).includes('link "Guide"'),
        'native link semantics',
      );

      await set(
        `<div style="--bk-radius:7px">${button('inherited-radius')}${button('local-radius', '', 'Save', 'style="--bk-radius:11px"')}${button('reset-radius', '', 'Save', 'style="--bk-radius:initial"')}</div>`,
      );
      for (const [id, radius] of [
        ['inherited-radius', 7],
        ['local-radius', 11],
        ['reset-radius', shapedCorners ? 16 : 10],
      ]) {
        const value = await measure(id);
        near(parseFloat(value.radius), radius, `${id} public radius precedence`);
        check(value.layerRadius === value.radius, `${id} State Layer follows override`);
      }

      for (const smoothing of [-1, 0, 0.25, 0.5, 0.75, 1, 2]) {
        const effective = shapedCorners ? Math.max(0, Math.min(1, smoothing)) : 0;
        await set(
          `<div style="--bk-corner-smoothing:${smoothing}">${Object.keys(presets)
            .flatMap((size) =>
              ['', 'bk--rounded'].map((shape, index) =>
                button(`smooth-${size}-${index}`, `bk--${size} ${shape}`),
              ),
            )
            .join(
              '',
            )}${button('smooth-square', 'bk--square')}${button('smooth-round', 'bk--round')}${button('smooth-radius', '', 'Save', 'style="--bk-radius:5px"')}</div>`,
        );
        for (const [size, [height]] of Object.entries(presets)) {
          for (const index of [0, 1]) {
            const value = await measure(`smooth-${size}-${index}`);
            near(
              parseFloat(value.radius),
              height / 4 - 1 + (height / 8 + 0.5) * effective,
              `${size}/${index} inherited smoothing ${smoothing} interpolates radius`,
            );
            check(
              value.layerRadius === value.radius &&
                value.layerShape === value.cornerShape &&
                (!shapedCorners ||
                  value.cornerShape === `superellipse(${1 + 0.5 * effective})` ||
                  (effective === 0 && value.cornerShape === 'round')),
              `${size}/${index} smoothing ${smoothing} interpolates shape and State Layer`,
              value,
            );
          }
        }
        check(
          (await measure('smooth-square')).radius === '0px' &&
            parseFloat((await measure('smooth-round')).radius) >= 999 &&
            (await measure('smooth-square')).cornerShape !== 'superellipse(1.5)' &&
            (await measure('smooth-round')).cornerShape !== 'superellipse(1.5)',
          `smoothing ${smoothing} preserves Square and Round`,
        );
        near(parseFloat((await measure('smooth-radius')).radius), 5, 'radius overrides smoothing');
      }

      await set(
        `<div style="--bk-corner-smoothing:0;--bk-radius:7px">${button('smooth-local', '', 'Save', 'style="--bk-corner-smoothing:.5;--bk-radius:initial"')}${button('smooth-reset', '', 'Save', 'style="--bk-corner-smoothing:initial;--bk-radius:initial"')}${button('smooth-inherited-radius')}${button('smooth-local-radius', '', 'Save', 'style="--bk-radius:0px"')}${button('smooth-height', '', 'Save', 'style="--bk-height:80px;--bk-corner-smoothing:calc(1 / 2);--bk-radius:initial"')}${button('smooth-clamp', '', 'Save', 'style="--bk-height:1px;--bk-corner-smoothing:.5;--bk-radius:initial"')}</div>`,
      );
      for (const [id, radius] of [
        ['local', shapedCorners ? 13 : 10],
        ['reset', shapedCorners ? 16 : 10],
        ['inherited-radius', 7],
        ['local-radius', 0],
        ['height', shapedCorners ? 24.25 : 19],
        ['clamp', 0],
      ])
        near(
          parseFloat((await measure(`smooth-${id}`)).radius),
          radius,
          `${id} smoothing override`,
        );
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      near(
        parseFloat((await measure('smooth-local')).radius),
        shapedCorners ? 26 : 20,
        'intermediate smoothing scales with rem',
      );
      await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));

      for (const [direction, smoothing] of ['ltr', 'rtl'].flatMap((direction) =>
        [0, 0.5, 1].map((smoothing) => [direction, smoothing]),
      )) {
        await set(
          `<div dir="${direction}" class="bk-group bk-group--merge">${[0, 1, 2]
            .map((index) => button(`contour-${index}`, 'bk--outlined'))
            .join('')}</div>` +
            button('contour-default') +
            button('contour-square', 'bk--square') +
            button('contour-round', 'bk--round') +
            button(
              'contour-override',
              'bk--outlined',
              'Save',
              'style="--bk-radius:5px;--bk-border-width:3px"',
            ),
        );
        await page.locator('main').evaluate((main, smoothing) => {
          main.style.setProperty('--bk-corner-smoothing', smoothing);
        }, String(smoothing));
        const radius = shapedCorners ? 10 + 6 * smoothing : 10;
        for (const [index, corners] of [
          [0, [radius, 0, radius, 0]],
          [1, [0, 0, 0, 0]],
          [2, [0, radius, 0, radius]],
        ])
          check(
            (await measure(`contour-${index}`)).corners.every(
              (value, corner) => parseFloat(value) === corners[corner],
            ),
            `${direction}/${smoothing} Merge ${index} preserves logical outer and internal corners`,
          );
        for (const id of [
          'contour-0',
          'contour-1',
          'contour-2',
          'contour-default',
          'contour-square',
          'contour-round',
          'contour-override',
        ]) {
          const element = page.locator(`#${id}`);
          await element.evaluate((button) => {
            button.style.cssText +=
              ';background:black;border-color:transparent;--bk-state-color:black;--bk-hover-opacity:0;--bk-pressed-opacity:1;--bk-state-duration:0ms';
            button.querySelector('.bk__content').style.visibility = 'hidden';
          });
          const host = await element.screenshot();
          await element.evaluate((button) => {
            button.style.background = 'transparent';
            button.setAttribute('data-bk-pressed', '');
          });
          check(
            host.equals(await element.screenshot()),
            `${direction}/${smoothing}/${id} host and Pressed rasterized contours match`,
          );
          await element.evaluate((button) => {
            button.removeAttribute('data-bk-pressed');
            button.style.setProperty('--bk-hover-opacity', '1');
          });
          await element.hover();
          check(
            host.equals(await element.screenshot()),
            `${direction}/${smoothing}/${id} host and Hover rasterized contours match`,
          );
          await page.mouse.move(1190, 890);
        }
        if (output)
          await page.screenshot({
            path: join(output, `${name}-rounded-${direction}-${smoothing}.png`),
          });
      }

      const removedCornerEnhancements = await page.evaluate(() => {
        let removed = 0;
        for (const sheet of document.styleSheets) {
          for (let index = sheet.cssRules.length - 1; index >= 0; index--) {
            const rule = sheet.cssRules[index];
            if (rule instanceof CSSSupportsRule && rule.conditionText.includes('corner-shape')) {
              sheet.deleteRule(index);
              removed++;
            }
          }
        }
        return removed;
      });
      check(removedCornerEnhancements === 1, 'omit corner-shape enhancement to test fallback');
      await page.locator('main').evaluate(
        (main, markup) => (main.innerHTML = markup),
        Object.keys(presets)
          .map((size) => button(`fallback-${size}`, `bk--${size}`))
          .join('') +
          button('fallback-height', '', 'Save', 'style="--bk-height:80px"') +
          button('fallback-radius', '', 'Save', 'style="--bk-radius:5px"') +
          [0, 0.5, 1]
            .map((smoothing) =>
              button(
                `fallback-smoothing-${smoothing * 100}`,
                '',
                'Save',
                `style="--bk-corner-smoothing:${smoothing}"`,
              ),
            )
            .join(''),
      );
      for (const [id, radius] of [
        ['lt', 6],
        ['sm', 8],
        ['md', 10],
        ['lg', 12],
        ['height', 19],
        ['radius', 5],
        ['smoothing-0', 10],
        ['smoothing-50', 10],
        ['smoothing-100', 10],
      ]) {
        const value = await measure(`fallback-${id}`);
        near(parseFloat(value.radius), radius, `${id} keeps original fallback radius`);
        check(
          value.layerRadius === value.radius && value.cornerShape !== 'superellipse(1.5)',
          `${id} fallback State Layer follows ordinary rounding`,
        );
      }

      for (const border of [0, 1, 3]) {
        await set(
          button(
            'reserve',
            '',
            'Save',
            `style="--bk-border-width:${border}px;--bk-spinner-size:60px"`,
          ) +
            button(
              'oversized-icon',
              'bk--icon-only',
              icon,
              `aria-label="Add" style="--bk-icon-size:60px;--bk-border-width:${border}px"`,
            ),
        );
        const idle = await measure('reserve');
        near(idle.height, 68 + 2 * border, `spinner reservation B${border}`);
        near(
          (await measure('oversized-icon')).width,
          68 + 2 * border,
          `oversized icon width B${border}`,
        );
        near(
          (await measure('oversized-icon')).height,
          68 + 2 * border,
          `oversized icon height B${border}`,
        );
        const nameBefore = await page.locator('#reserve').ariaSnapshot();
        await page.locator('#reserve').focus();
        await page
          .locator('#reserve')
          .evaluate((element) => element.setAttribute('aria-busy', 'true'));
        const busy = await measure('reserve');
        near(busy.width, idle.width, `Progress width stable B${border}`);
        near(busy.height, idle.height, `Progress height stable B${border}`);
        check(
          busy.contentOpacity === '0' && busy.spinner !== 'none',
          `Progress visual content B${border}`,
        );
        check(
          (await page.locator('#reserve').ariaSnapshot()).includes('button "Save"'),
          `Progress name retained B${border}: ${nameBefore}`,
        );
        check(
          await page
            .locator('#reserve')
            .evaluate((element) => document.activeElement === element && !element.disabled),
          `Progress focus/native enabled B${border}`,
        );
        const iconIdle = await measure('oversized-icon');
        await page
          .locator('#oversized-icon')
          .evaluate((element) => element.setAttribute('aria-busy', 'true'));
        const iconBusy = await measure('oversized-icon');
        near(iconBusy.width, iconIdle.width, `icon-only Progress width B${border}`);
        near(iconBusy.height, iconIdle.height, `icon-only Progress height B${border}`);
        check(
          (await page.locator('#oversized-icon').ariaSnapshot()).includes('button "Add"'),
          `icon-only Progress name B${border}`,
        );
      }

      await set(
        `<div class="limited">${button('wrap', '', 'A very long unbrokenwordabcdefghij', 'style="width:100%"')}${button('large-text', '', 'Two lines', 'style="font-size:200%;width:100%"')}</div>${button('public', '', icon + label, 'style="--bk-height:64px;--bk-font-size:18px;--bk-line-height:1.5;--bk-icon-size:28px;--bk-gap:10px;--bk-padding-text:15px;--bk-padding-icon:9px;--bk-padding-block:6px;--bk-border-width:3px;--bk-background:rgb(1,2,3);--bk-content-color:rgb(4,5,6);--bk-border-color:rgb(7,8,9)"')}`,
      );
      const wrap = await measure('wrap');
      check(
        wrap.height > 44 && wrap.contentWidth <= wrap.width - 39,
        'narrow label wraps without horizontal overflow',
        wrap,
      );
      const large = await measure('large-text');
      check(
        large.height > 44 && large.contentHeight < large.height,
        '200% text grows without clipping',
        large,
      );
      const custom = await measure('public');
      near(custom.height, 64, 'custom H');
      near(custom.icon, 28, 'custom I');
      near(custom.gap, 10, 'custom gap');
      near(custom.line, 27, 'custom typography');
      check(
        custom.background === 'rgb(1, 2, 3)' &&
          custom.color === 'rgb(4, 5, 6)' &&
          custom.borderColor === 'rgb(7, 8, 9)',
        'normal role overrides',
        custom,
      );
      await page
        .locator('#public')
        .evaluate((element) => element.classList.add('bk--lt', 'bk--icon-start'));
      const overriddenPreset = await measure('public');
      near(overriddenPreset.font, 18, 'font override survives size modifier');
      near(overriddenPreset.icon, 28, 'icon override survives size modifier');
      near(
        overriddenPreset.paddingStart + overriddenPreset.borderStart,
        9,
        'custom icon-side outer padding',
      );
      near(
        overriddenPreset.paddingEnd + overriddenPreset.borderEnd,
        15,
        'custom text-side outer padding',
      );

      await set(
        `<fieldset disabled><legend>${button('legend')}</legend>${button('fieldset')}</fieldset>${button('disabled', '', 'Save', 'disabled style="--bk-disabled-background:#123456;--bk-disabled-content-color:white;--bk-disabled-border-color:#654321;--bk-disabled-opacity:1"')}${button('disabled-link', 'bk--disabled', 'Guide', 'aria-disabled="true"', 'a')}${button('feedback', '', 'Save', 'style="--bk-hover-opacity:.12;--bk-pressed-opacity:.20;--bk-state-color:rgb(1,2,3)"')}`,
      );
      check((await measure('fieldset')).opacity === '0.38', 'fieldset effective Disabled');
      check((await measure('legend')).opacity === '1', 'first legend exception');
      const disabled = await measure('disabled');
      check(
        disabled.opacity === '1' &&
          disabled.background === 'rgb(18, 52, 86)' &&
          disabled.borderColor === 'rgb(101, 67, 33)',
        'Disabled overrides',
        disabled,
      );
      check((await measure('disabled-link')).opacity === '0.38', 'anchor explicit Disabled visual');
      await page.locator('#feedback').hover();
      await page.waitForTimeout(270);
      near(Number((await measure('feedback')).layer), 0.12, 'single Hover opacity override', 0.001);
      await page.mouse.down();
      near(
        Number((await measure('feedback')).layer),
        0.2,
        'Pressed replaces Hover without accumulation',
        0.001,
      );
      await page
        .locator('#feedback')
        .evaluate((element) => element.setAttribute('aria-busy', 'true'));
      const unavailable = await measure('feedback');
      check(
        unavailable.layer === '0' && unavailable.opacity === '1',
        'Progress immediately suppresses feedback without Disabled opacity',
      );
      check(unavailable.layerColor === 'rgb(1, 2, 3)', 'state color override');
      check(unavailable.duration === '0.825s', 'working spinner duration');
      const admitted = await page.locator('#feedback').evaluate((element) => {
        let count = 0;
        element.addEventListener('click', () => {
          count++;
        });
        element.click();
        return count;
      });
      check(admitted === 1, 'CSS Progress does not claim an activation guard');
      await page.locator('#feedback').evaluate((element) => {
        element.disabled = true;
      });
      check(
        (await measure('feedback')).opacity === '0.38' &&
          (await measure('feedback')).spinner !== 'none',
        'Disabled + Progress',
      );
      await page.mouse.up();

      await set(
        `<div class="bk-group bk-group--fill" style="width:500px;--bk-group-gap:12px">${button('fill-a')}${button('fill-b', '', 'Longer label')}${button('fill-icon', 'bk--icon-only', icon, 'aria-label="Add"')}</div><div class="bk-group bk-group--merge bk-group--fill" style="width:500px">${button('merge-a', 'bk--outlined')}${button('merge-b', 'bk--outlined')}${button('merge-c', 'bk--outlined')}</div><div dir="rtl" class="bk-group bk-group--merge">${button('rtl-a', 'bk--outlined bk--round')}${button('rtl-b', 'bk--outlined bk--round')}</div>`,
      );
      const fillA = await measure('fill-a');
      const fillB = await measure('fill-b');
      const fillIcon = await measure('fill-icon');
      near(fillA.width, fillB.width, 'Fill text shares width');
      near(fillIcon.width, 44, 'Fill keeps icon square');
      near(fillB.x - fillA.x - fillA.width, 12, 'group gap override');
      const first = await measure('merge-a');
      const middle = await measure('merge-b');
      const last = await measure('merge-c');
      near(middle.x, first.x + first.width, 'Merge no gap or overlap');
      near(last.x, middle.x + middle.width, 'Merge second seam');
      check(
        first.borderStart === 1 && middle.borderStart === 0 && last.borderStart === 0,
        'Merge one border per seam',
      );
      near(middle.paddingStart, 20, 'Merge seam padding compensation');
      check(
        first.corners.join() === (shapedCorners ? '16px,0px,16px,0px' : '10px,0px,10px,0px') &&
          middle.corners.every((value) => value === '0px') &&
          last.corners.join() === (shapedCorners ? '0px,16px,0px,16px' : '0px,10px,0px,10px'),
        'Merge logical corners',
        { first, middle, last },
      );
      check(
        middle.layerInset === '0px' && middle.layerRadius === '0px',
        'State Layer follows Merge seam/corners',
      );
      const rtlA = await measure('rtl-a');
      const rtlB = await measure('rtl-b');
      near(rtlB.x + rtlB.width, rtlA.x, 'RTL Merge seam');
      await page.locator('#merge-a').focus();
      await page.keyboard.press('Tab');
      const focused = await measure('merge-b');
      check(
        focused.outline !== 'none' && focused.overflow === 'visible' && focused.zIndex === '1',
        'Merge keyboard focus visible above neighbors',
        focused,
      );
      if (output) await page.screenshot({ path: join(output, `${name}-groups.png`) });

      await set(
        `<div id="aligned" class="bk-group bk-group--end" style="width:500px">${button('aligned-child')}</div><div class="bk-group" style="width:100px">${button('wrap-a')}${button('wrap-b')}</div><div class="bk-group bk-group--merge">${button('icon-a', 'bk--outlined bk--icon-only', icon, 'aria-label="Add"')}${button('icon-b', 'bk--outlined bk--icon-only', icon, 'aria-label="Add"')}</div>`,
      );
      const aligned = await page.locator('#aligned').boundingBox();
      const child = await measure('aligned-child');
      near(child.x + child.width, aligned.x + aligned.width, 'group logical end alignment');
      await page
        .locator('#aligned')
        .evaluate((element) => (element.className = 'bk-group bk-group--center'));
      near(
        (await measure('aligned-child')).x,
        aligned.x + (aligned.width - child.width) / 2,
        'group center alignment',
      );
      check((await measure('wrap-b')).y > (await measure('wrap-a')).y, 'ordinary group wraps');
      near((await measure('icon-a')).width, 44, 'Merge icon-only first remains square');
      near((await measure('icon-b')).width, 44, 'Merge icon-only next remains square');

      await set(
        `<form id="native-form"><input id="required" required name="query">${button('submit', '', 'Submit', 'name="action" value="save"').replace('type="button"', 'type="submit"')}</form>`,
      );
      await page.locator('#native-form').evaluate((form) => {
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          form.dataset.submits = String(Number(form.dataset.submits || 0) + 1);
          form.dataset.action = new FormData(form, event.submitter).get('action');
        });
      });
      await page.locator('#submit').click();
      check(
        (await page.locator('#native-form').getAttribute('data-submits')) === null,
        'CSS preserves native validation',
      );
      await page.locator('#required').fill('valid');
      await page.locator('#submit').click();
      check(
        (await page.locator('#native-form').getAttribute('data-submits')) === '1' &&
          (await page.locator('#native-form').getAttribute('data-action')) === 'save',
        'CSS preserves submitter name/value and submit',
      );

      await set(button('focus-start') + button('focus-default'));
      await page.locator('#focus-start').focus();
      await page.keyboard.press('Tab');
      await page.waitForTimeout(270);
      for (const progress of [false, true]) {
        const indicator = await page.locator('#focus-default').evaluate((element, progress) => {
          if (progress) element.setAttribute('aria-busy', 'true');
          const style = getComputedStyle(element);
          return {
            visible: element.matches(':focus-visible'),
            color: style.outlineColor
              .match(/[\d.]+/g)
              .slice(0, 3)
              .map(Number),
          };
        }, progress);
        check(
          indicator.visible && contrast(indicator.color, [255, 255, 255]) >= 3,
          `default focus indicator contrasts with white surface, Progress=${progress}`,
          indicator,
        );
      }

      const spinnerSizes = { lt: 16, sm: 20, md: 20, lg: 24 };
      await set(
        Object.keys(spinnerSizes)
          .flatMap((size) =>
            ['contained', 'outlined', 'text'].map((variant) =>
              button(
                `spinner-${size}-${variant}`,
                `bk--${size} bk--${variant}`,
                'Save',
                'aria-busy="true"',
              ),
            ),
          )
          .join(''),
      );
      for (const [size, diameter] of Object.entries(spinnerSizes)) {
        for (const variant of ['contained', 'outlined', 'text']) {
          const spinner = await measure(`spinner-${size}-${variant}`);
          near(parseFloat(spinner.spinnerSize), diameter, `${size}/${variant} spinner diameter`);
          near(
            parseFloat(spinner.spinnerPadding),
            (diameter * 5) / 24,
            `${size}/${variant} ring thickness`,
          );
          check(
            spinner.spinnerBackground.includes('conic-gradient') &&
              spinner.spinnerBackground.includes(spinner.color) &&
              spinner.spinnerMask !== 'none' &&
              spinner.spinnerComposite.includes('exclude') &&
              spinner.spinnerBorder === '0px',
            `${size}/${variant} gradient ring uses content color`,
            spinner,
          );
        }
      }
      const removedEnhancements = await page.evaluate(() => {
        let removed = 0;
        for (const sheet of document.styleSheets) {
          for (let index = sheet.cssRules.length - 1; index >= 0; index--) {
            const rule = sheet.cssRules[index];
            if (rule instanceof CSSSupportsRule && rule.conditionText.includes('conic-gradient')) {
              sheet.deleteRule(index);
              removed++;
            }
          }
        }
        return removed;
      });
      check(
        removedEnhancements === 1,
        'Simulate unsupported gradient or mask by omitting enhancement',
      );
      for (const size of Object.keys(spinnerSizes)) {
        for (const variant of ['contained', 'outlined', 'text']) {
          const spinner = await measure(`spinner-${size}-${variant}`);
          check(
            spinner.spinner !== 'none' &&
              spinner.spinnerBackground === 'none' &&
              spinner.spinnerMask === 'none' &&
              spinner.spinnerBorder === '2px' &&
              spinner.spinnerPadding === '0px' &&
              spinner.spinnerColor === spinner.color &&
              spinner.animation === 'bk-spin' &&
              spinner.duration === '0.825s',
            `${size}/${variant} unsupported-effect fallback stays visible and animated`,
            spinner,
          );
        }
      }
      const rotationBefore = await page
        .locator('#spinner-md-contained')
        .evaluate((element) => getComputedStyle(element, '::after').transform);
      await page.waitForTimeout(80);
      check(
        (await page
          .locator('#spinner-md-contained')
          .evaluate((element) => getComputedStyle(element, '::after').transform)) !==
          rotationBefore,
        'Fallback spinner rotates',
      );
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const reducedFallback = await measure('spinner-md-contained');
      check(
        reducedFallback.animation === 'none' &&
          reducedFallback.spinner !== 'none' &&
          reducedFallback.spinnerBorder === '2px',
        'Reduced motion retains visible fallback spinner',
      );
      await page.emulateMedia({ reducedMotion: 'no-preference' });

      await set(
        button(
          'media',
          '',
          'Save',
          'aria-busy="true" style="--bk-spinner-size:24px;--bk-spinner-duration:1s;--bk-spinner-color:rgb(12,34,56)"',
        ) + button('media-feedback'),
      );
      check(
        (await measure('media')).spinnerBackground.includes('rgb(12, 34, 56)') &&
          (await measure('media')).spinnerPadding === '5px' &&
          (await measure('media')).duration === '1s',
        'spinner overrides',
      );
      await page.emulateMedia({ reducedMotion: 'reduce' });
      check(
        (await measure('media')).animation === 'none' &&
          (await measure('media')).spinner !== 'none' &&
          (await measure('media')).spinnerBackground.includes('conic-gradient') &&
          (await measure('media')).transition === '0s',
        'Reduced motion retains static spinner',
      );
      await page
        .locator('#media-feedback')
        .evaluate((element) => element.setAttribute('data-bk-pressed', ''));
      near(
        Number((await measure('media-feedback')).layer),
        0.18,
        'Reduced motion retains static Pressed',
        0.001,
      );
      await page
        .locator('#media-feedback')
        .evaluate((element) => element.removeAttribute('data-bk-pressed'));
      check(
        (await measure('media-feedback')).layer === '0',
        'Reduced motion removes Pressed release fade',
      );
      await page.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'active' });
      const forcedSupported = await page.evaluate(
        () => matchMedia('(forced-colors: active)').matches,
      );
      if (forcedSupported) {
        await page
          .locator('#media-feedback')
          .evaluate((element) => element.setAttribute('data-bk-pressed', ''));
        check(
          (await measure('media-feedback')).transition === '0s' &&
            Number((await measure('media-feedback')).layer) > 0,
          'Forced colors retains static Pressed without transitions',
        );
        await page
          .locator('#media-feedback')
          .evaluate((element) => element.setAttribute('aria-busy', 'true'));
        check(
          (await measure('media-feedback')).layer === '0',
          'Forced colors Progress interrupts Pressed',
        );
        const forced = await measure('media');
        check(
          forced.borderColor === forced.color &&
            forced.spinnerColor === forced.color &&
            forced.spinnerBackground === 'none' &&
            forced.spinnerMask === 'none' &&
            forced.spinnerBorder === '2px' &&
            forced.spinnerPadding === '0px' &&
            forced.spinner !== 'none' &&
            forced.animation === 'bk-spin',
          'Forced colors system border and spinner',
          forced,
        );
        await page.locator('#media').evaluate((element) => {
          element.disabled = true;
        });
        check((await measure('media')).opacity === '1', 'Forced colors Disabled remains legible');
      } else report.forcedColors = 'Media emulation unsupported by this engine';
      await page.emulateMedia({ forcedColors: 'none' });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '32px';
      });
      near((await measure('media')).height, 88, '200% root rem sizing');
      near(
        parseFloat((await measure('media')).radius),
        shapedCorners ? 32 : 20,
        'Rounded radius scales with root rem size',
      );
      check(report.errors.length === 0, 'no page errors', report.errors);
      report.pass = true;
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
  if (output) {
    await writeFile(join(output, 'browser-results.json'), `${JSON.stringify(results, null, 2)}\n`);
  }
}
console.log(
  results
    .map((report) => `${report.browser} ${report.version}: ${report.checks.length} checks passed`)
    .join('\n'),
);
