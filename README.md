# btn-kit

A compact, parameter-driven button system for CSS, JavaScript and Vue.

Choose a size and two colors to build consistent buttons with native interaction and optional Ripple. Adjust the details with inherited CSS parameters. btn-kit standardizes how buttons are built, while leaving their visual identity to your application.

[![npm version](https://img.shields.io/npm/v/btn-kit.svg)](https://www.npmjs.com/package/btn-kit)
[![npm downloads](https://img.shields.io/npm/dm/btn-kit.svg)](https://www.npmjs.com/package/btn-kit)

[Documentation](https://btn-kit.nilmuse.com/docs/) · [Button builder](https://btn-kit.nilmuse.com/build) · [CodePen Demo](https://codepen.io/nilmuse/pen/NWJZNaP)

## Installation

```sh
npm install btn-kit
# or
pnpm add btn-kit
```

Import the stylesheet once, after your reset:

```js
import 'btn-kit/btn-kit.css';
```

If you use plain HTML, serve the package stylesheet as an asset and link to it from your page. CSS works without JavaScript or Vue. Behavior, Ripple and Vue have separate entry points, each with ESM and CommonJS builds and TypeScript declarations. None inject CSS.

Version 1.0 introduces a new API and is not a drop-in replacement for 0.1.4.

## Quick start

```html
<button class="bk" type="button">
  <span class="bk__content">Save</span>
</button>

<a class="bk bk--outlined" href="/guide">
  <span class="bk__content">Guide</span>
</a>
```

```css
:root {
  --bk-color: #174ea6;
  --bk-on-color: #ffffff;
}
```

The default button is Medium, Contained and Rounded, with a minimum height of 44px at a 16px root font size. Its default colors are `#555555` and `#ffffff`. Buttons can grow if their content needs more room.

## Behavior

Call `attachButton` once the native button or anchor exists. It manages Disabled and Progress, guards activation and can attach Ripple.

```js
import { attachButton } from 'btn-kit';

const element = document.querySelector('button.bk');
const button = attachButton(element);

element.addEventListener('click', () => {
  button.update({ progress: true });
  setTimeout(() => button.update({ progress: false }), 1000);
});

// Before removing the element: button.dispose();
```

| Option | Type | Initial value |
| --- | --- | --- |
| `disabled` | `boolean` | Native `disabled` or `bk--disabled` |
| `progress` | `boolean` | `aria-busy="true"` |
| `href` | `string \| null` | Anchor's `href` attribute |
| `ripple` | `RippleFactory \| false` | `false` |

`update(options?)` applies changes synchronously. Options you omit or set to `undefined` keep their previous values. Call `update()` without arguments to pick up external changes to availability or effect settings. `dispose()` releases the controller's resources. Use one controller per root and let it manage the state attributes it controls.

Progress blocks further activation without setting native `disabled`. Disabled links lose their destination and leave the Tab order. Links in Progress remain focusable. When you unblock a link, btn-kit restores its latest destination.

Your application controls the operation and its pending state. For forms, start Progress in the submit handler after native validation. Guard the operation at the form level as well: other submission paths can bypass the button controller.

[JavaScript API](https://btn-kit.nilmuse.com/docs/#javascript-api)

## Optional Ripple

Pass `attachRipple` to the controller to enable Ripple:

```js
import { attachButton } from 'btn-kit';
import { attachRipple } from 'btn-kit/ripple';

const button = attachButton(document.querySelector('button.bk'), {
  ripple: attachRipple,
});

// Disable the effect: button.update({ ripple: false });
// Before removing the element: button.dispose();
```

Ripple uses the same State Layer as Hover and Pressed. Adjust its color, intensity and timing through CSS. If spatial animation is unavailable or reduced motion is requested, the button falls back to static state feedback.

Ripple is off by default. Pass the factory to a single owner and do not attach a second Ripple to the same root. Call `attachRipple(element)` directly if your application manages its own button semantics and lifecycle.

[Ripple documentation](https://btn-kit.nilmuse.com/docs/#ripple)

## Vue 3

The Vue adapter uses the same CSS and Behavior as native buttons. It requires Vue 3.5 or later in the 3.x series (an optional peer dependency).

```vue
<script setup>
import { ref } from 'vue';
import 'btn-kit/btn-kit.css';
import { Btn } from 'btn-kit/vue';
import { attachRipple } from 'btn-kit/ripple';

const pending = ref(false);
function save() {
  if (pending.value) return;
  pending.value = true;
  setTimeout(() => { pending.value = false; }, 1000);
}
</script>

<template>
  <Btn :progress="pending" :ripple="attachRipple" @click="save">
    <template #leading>+</template>
    Save
  </Btn>
  <Btn href="/guide" variant="text">Guide</Btn>
  <Btn aria-label="Next"><template #icon>→</template></Btn>
</template>
```

| Prop | Values | Default |
| --- | --- | --- |
| `size` | `lt`, `sm`, `md`, `lg` | `md` |
| `variant` | `contained`, `outlined`, `text` | `contained` |
| `shape` | `square`, `rounded`, `round` | `rounded` |
| `disabled`, `progress` | boolean | `false` |
| `href` | string | `undefined` (button) |
| `type` | `button`, `submit`, `reset` | `button` |
| `ripple` | `RippleFactory \| false` | `false` |

The default slot holds the label or noninteractive content. Use `leading` and `trailing` for decorative icons, or `icon` for icon-only buttons. Give icon-only buttons an accessible name.

Pass a string as `href` to render an anchor instead of a button. Native attributes and events pass through, subject to the activation guard. The parent controls Progress. Keep a pending lock in your application to guard reentrant calls before Vue updates the child. For Ripple, pass a factory such as `attachRipple`, not `true`.

[Vue API, slots and Vue Router](https://btn-kit.nilmuse.com/docs/#vue-api)

## Customization

### Classes

Use at most one modifier from each size, variant and shape family.

| Purpose | Classes | Default |
| --- | --- | --- |
| Size | `bk--lt`, `bk--sm`, `bk--md`, `bk--lg` | `md` |
| Variant | `bk--contained`, `bk--outlined`, `bk--text` | `contained` |
| Shape | `bk--square`, `bk--rounded`, `bk--round` | `rounded` |
| Icons | `bk--icon-start`, `bk--icon-end`, both, or `bk--icon-only` | Text |

Minimum heights are 28 / 36 / 44 / 52px at a 16px root font size. Typography, icon size and spacing follow the selected preset.

For buttons with icons, keep the icon and label inside one direct `bk__content` wrapper:

```html
<button class="bk bk--icon-start" type="button">
  <span class="bk__content">
    <span class="bk__icon" aria-hidden="true">+</span>
    <span class="bk__label">Add item</span>
  </span>
</button>
```

For icon-only buttons, use `bk--icon-only`, omit the label and set `aria-label` or `aria-labelledby` on the root. No icon pack is included.

### CSS parameters

Set public CSS parameters on a button or an ancestor. They inherit and take precedence over size presets. Set a parameter to `initial` to remove an inherited override and use the preset or fallback again.

```css
.actions {
  --bk-color: #174ea6;
  --bk-on-color: #ffffff;
  --bk-corner-smoothing: 0;
}

.large-action {
  --bk-height: 4rem;
  --bk-font-size: 1rem;
  --bk-radius: 0.5rem;
}
```

| Parameter | Default or role |
| --- | --- |
| `--bk-color`, `--bk-on-color` | Main and on-color; `#555555`, `#ffffff` |
| `--bk-height` | Preset minimum height |
| `--bk-font-size`, `--bk-line-height` | Preset font size and unitless line height |
| `--bk-icon-size`, `--bk-gap` | Preset icon size and gap |
| `--bk-radius` | Derived from nominal height and shape |
| `--bk-corner-smoothing` | Rounded: `0` classic, `1` enhanced (default) |
| `--bk-state-color` | `currentColor` |
| `--bk-hover-opacity` | `0.08` |
| `--bk-pressed-opacity` | `0.18` Contained; `0.10` Outlined/Text; also controls Ripple |
| `--bk-disabled-opacity` | `0.38` |
| `--bk-group-gap` | `0.5rem` in ordinary groups |

Changing `--bk-height` does not change the typography or icon presets. Rounded uses `superellipse(1.5)` where supported and classic rounding otherwise. Set `--bk-corner-smoothing` to `0` to restore classic geometry. Changing `corner-shape` alone does not reset the radius.

The full CSS API also covers padding, borders, resolved color roles, spinner styling and motion. The `--_bk-*` properties and `data-bk-*` attributes are private; the root's pseudo-elements belong to the library.

[Full CSS API](https://btn-kit.nilmuse.com/docs/#css-api)

## Groups

```html
<div class="bk-group bk-group--end">
  <button class="bk bk--outlined" type="button"><span class="bk__content">Cancel</span></button>
  <button class="bk" type="button"><span class="bk__content">Save</span></button>
</div>
```

Groups support wrapping, logical alignment (`start`, `center`, `end`) and shared width with `bk-group--fill`. Use `bk-group--merge` for joined buttons with matching geometry and appearance on one line. Groups do not add selection or keyboard navigation behavior.

[Groups documentation](https://btn-kit.nilmuse.com/docs/#groups)

## Accessibility

- Use native buttons for actions and anchors for navigation. Keep interactive elements outside the button and leave the keyboard focus indicator visible.
- Native `disabled` blocks button activation. On a link, `bk--disabled` only changes its appearance. `aria-busy="true"` shows Progress without changing the accessible name or the space occupied by the content. **CSS and ARIA do not provide activation guards.** Use Behavior, Btn or equivalent application logic for Progress and blocked links.
- Check contrast against the actual background in all states. Also check the clickable area and the spacing around the button. btn-kit does not correct custom colors automatically.
- With reduced motion, the busy indicator and state feedback are static. In forced-colors mode, the library uses system colors and a border spinner. Provide an application status message when an announcement is needed.
- CSS-only Pressed feedback may appear late in Safari. Behavior and Btn include a passive touch listener to improve native `:active` feedback.

[States](https://btn-kit.nilmuse.com/docs/#states) · [Accessibility](https://btn-kit.nilmuse.com/docs/#accessibility)

## Browser support

btn-kit targets Chrome/Edge 120+, Firefox 128+ and Safari/iOS 16.4+. Testing the minimum versions and real Safari/iOS browsers is not yet complete, so treat these versions as targets rather than a verified support matrix. Enhanced rounding, gradient spinners and spatial Ripple fall back to the baseline appearance when unsupported.

[Browser support](https://btn-kit.nilmuse.com/docs/#browser-support)

## License

[MIT](./LICENSE)
