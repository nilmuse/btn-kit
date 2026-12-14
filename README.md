# btn-kit

A compact button system with inherited CSS parameters, native behavior, optional Ripple and a Vue 3 adapter.

[![npm latest](https://img.shields.io/npm/v/btn-kit.svg?label=npm%20latest&colorB=brightgreen)](https://www.npmjs.com/package/btn-kit)
[![NPM Downloads](https://img.shields.io/npm/dm/btn-kit.svg?style=flat)](https://www.npmjs.com/package/btn-kit)

## Installation

This README describes the `1.0` development API. Version `1.0.0-dev.4` is available on the npm `dev` channel.

Install the exact development version:

```bash
npm install --save-exact btn-kit@1.0.0-dev.4
```

The npm `latest` channel still provides `0.1.4` with the previous API.

Import the stylesheet once, after your reset:

```js
import 'btn-kit/btn-kit.css';
```

For plain HTML, serve the same CSS file as an asset and load it with a stylesheet link. CSS requires no JavaScript or Vue. Behavior, Ripple and Vue are separate JavaScript entries; none inject CSS.

## Quick start

```html
<button class="bk" type="button">
  <span class="bk__content">Save</span>
</button>

<a class="bk bk--outlined" href="/guide">
  <span class="bk__content">Guide</span>
</a>
```

The default is a 44px minimum height at a 16px root font size, rounded corners and a contained `#555555` background with `#ffffff` content. Buttons can grow when text wraps or content needs more space.

## Behavior

Attach after the native root exists. The controller adds state management and guards; it does not create markup or run your operation.

```js
import 'btn-kit/btn-kit.css';
import { attachButton } from 'btn-kit';

const element = document.querySelector('button.bk');
const button = attachButton(element);
element.addEventListener('click', () => {
  button.update({ progress: true });
  setTimeout(() => button.update({ progress: false }), 1000);
});

// Before removing the root: button.dispose();
```

The first click is admitted; further clicks are blocked while Progress is true. This example uses `type="button"`. For forms, use `type="submit"` and start Progress in the form's submit handler, after native validation. The controller preserves native submitter, name, value and focus. It does not guard other submitters, `requestSubmit()` or `form.submit()`.

`attachButton(element, options?)` accepts a native button or anchor and returns `{ update, dispose }`. Attaching twice, passing another root type or setting `href` on a button throws `TypeError`.

| Option | Type | Initial value | Description |
| --- | --- | --- | --- |
| `disabled` | `boolean` | Native disabled attribute or `bk--disabled` | Explicit Disabled; inherited fieldset availability is checked separately |
| `progress` | `boolean` | `aria-busy="true"` | Busy indicator and activation guard, without native disabled |
| `href` | `string \| null` | Literal anchor attribute | Latest desired destination, including changes while blocked |
| `ripple` | `RippleFactory \| false` | `false` | Optional effect factory |

`update(options?)` is a synchronous patch: omitted or undefined fields retain their values; false clears a boolean; `href: null` clears the destination. An empty update synchronizes external fieldset/CSS changes. Do not write controlled state attributes directly while attached. Other classes, content and styles remain yours.

Disabled anchors lose `href`, use `role="link"` and leave Tab order. Progress anchors lose `href` while preserving focusability. Unblocking restores the latest destination. Guards check current native/ARIA availability on click and auxclick. Attach before application root capture listeners; ancestor capture remains outside the guard. An admitted dispatch is not reconsidered after a callback changes state.

`dispose()` releases the effect, listeners and keyboard feedback. It restores owned fields only when they still contain the controller's last write; href uses the latest desired value. Repeated disposal and updates after disposal are safe. Call dispose before replacing a root, then attach the new root.

Behavior and Btn share one empty passive `touchstart` listener per root to improve Safari's native `:active` feedback. Updates reuse it; disposal, root replacement and Vue unmount remove it. It does not cancel gestures, synthesize activation or replace application handlers.

The root exports `ButtonElement`, `ButtonOptions`, `ButtonController`, `RippleFactory` and `RippleHandle` as types. Root and Ripple imports work without Vue or a DOM.

## Optional Ripple

```js
import { attachButton } from 'btn-kit';
import { attachRipple } from 'btn-kit/ripple';

const button = attachButton(document.querySelector('button.bk'), {
  ripple: attachRipple,
});

// Disable and release it: button.update({ ripple: false });
// Before removing the root: button.dispose();
```

Pass the factory to one owner. Standalone `attachRipple(element)` returns `{ update(), dispose() }` for applications that already manage their own semantics. Do not attach a second Ripple to the same root.

Primary pointer input starts growth and fading together with cubic-bezier(.61, 1, .88, 1). Fading lasts 750ms. Growth takes 675ms at the center and smoothly approaches 750ms at the boundary; custom growth durations use the same 90–100% position adjustment. The final radius still reaches the farthest corner from the press origin. Release continues the same animation without restarting it or adding a second fade. A held wave settles before release; cleanup preserves a continuous Hover/Normal fill. Cancellation, mouse leave, scroll, blur, unavailability and disposal release its resources. Keyboard input uses static feedback. Reduced motion, forced colors, unsupported pseudo-element animation or incompatible CSS values use the static State Layer. There is no second color overlay.

The effect reads CSS settings, including the current variation's Pressed intensity. Hover enters and leaves smoothly during a released wave, using `--bk-state-duration` and `--bk-state-easing` (250ms by default). The wave keeps its timing, and cleanup continues from the current fill if the Hover transition is still running. Resolvable numeric intensities require `0 ≤ hover ≤ pressed ≤ 1` and pressed greater than zero; other expressions retain their static CSS appearance. Use stable roots without rotation, skew or custom CSS zoom. Notify the owner after changing external fieldsets or effect settings; no observer polls the DOM. An equal update preserves the wave; changed settings cancel it.

Without the factory there are no Ripple pointer listeners, media subscriptions, measurements or animations. Vue does not import it. CSS-only consumers load neither JavaScript nor Vue.

## Vue 3

Install Vue 3.5 or newer in the 3.x line. It is an optional peer dependency.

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

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `size` | `'lt' \| 'sm' \| 'md' \| 'lg'` | CSS `md` | Size modifier |
| `variant` | `'contained' \| 'outlined' \| 'text'` | CSS `contained` | Color roles |
| `shape` | `'square' \| 'rounded' \| 'round'` | CSS `rounded` | Shape modifier |
| `disabled`, `progress` | `boolean` | `false` | Controlled availability and busy state |
| `href` | `string \| undefined` | `undefined` | A string, including empty, selects an anchor; otherwise a button |
| `type` | `'button' \| 'submit' \| 'reset'` | `'button'` | Native button type |
| `ripple` | `RippleFactory \| false` | `false` | Explicit effect opt-in; true is unsupported |

The default slot holds noninteractive content. `leading` and `trailing` are decorative icons; `icon` is the sole icon-only content and takes precedence over other content slots, with a development warning on conflicts. Set an accessible name on icon-only roots. CSS controls theme, geometry and motion; there are no duplicate color or geometry props.

Class/style arrays and objects, ARIA/data attributes and native form/link attributes pass to the root. Controlled semantics take priority over conflicting state attributes. Native click/auxclick listeners, including capture and once, run only after admission; events retain their original identity. Keyboard/focus listeners and Vue modifiers retain their native meaning. There is no duplicate emit or synthetic action event. The component ref exposes `el: ButtonElement | null`.

SSR renders the same state and content markup used by hydration. Effects attach on mount and dispose on unmount, factory replacement or root replacement. Changing href while blocked preserves anchor identity and the latest destination.

A changed parent ref reaches child props during Vue's reactive flush. A nested click before that flush may still be admitted; one after it is blocked. Use an application pending lock when an operation must reject reentrant calls before child props update. The component never resets Progress on your behalf.

### Vue Router

Use the application's RouterLink custom slot; vue-router is not a runtime dependency of btn-kit.

```vue
<RouterLink to="/settings" custom v-slot="{ href, navigate }">
  <Btn :href="href" :disabled="locked" @click="navigate">Settings</Btn>
</RouterLink>
```

`locked` is application state. Allowed native click calls navigate once; modifier, middle and `_blank` behavior stays with Router/native anchor. Do not navigate from pointerdown or keyup.

## Styling

### Classes and content

Use one modifier from each row. Omit a modifier to use the default.

| Purpose | Classes | Default |
| --- | --- | --- |
| Size | `bk--lt`, `bk--sm`, `bk--md`, `bk--lg` | `md` |
| Variation | `bk--contained`, `bk--outlined`, `bk--text` | `contained` |
| Shape | `bk--square`, `bk--rounded`, `bk--round` | `rounded` |
| Icons | `bk--icon-start`, `bk--icon-end`, both, or `bk--icon-only` | Text |

Sizes have minimum heights of 28/36/44/52px at root 16px. Rounded (including the default shape) uses `--bk-corner-smoothing: 1` by default: `superellipse(1.5)` with radii of 10/13/16/19px. Set `--bk-corner-smoothing: 0` to restore classic Rounded with radii of 6/8/10/12px; overriding `corner-shape: round` alone does not restore the classic radius. Intermediate values linearly interpolate the radius and the superellipse parameter. Square and Round are unchanged. Hover, Pressed and Ripple follow the button contour, and Merge keeps its internal corners square. Focus remains native and unclipped. Typography, icons and spacing use discrete presets; changing height alone does not switch those presets.

For nominal height `H` and smoothing `s`, the radius is `max(0px, R₀ + (R₁ - R₀) * s)`, where `R₀ = H / 4 - .0625rem` and `R₁ = .375 * H - .03125rem`; the shape is `superellipse(1 + .5 * s)`. Numeric smoothing values are clamped to 0–1. Browsers without support for these calculations inside `superellipse()` use classic Rounded geometry regardless of smoothing. An explicit inherited or local `--bk-radius` takes precedence over the calculated radius at every smoothing value; the shape still follows smoothing.

```html
<button class="bk bk--icon-start" type="button">
  <span class="bk__content">
    <span class="bk__icon" aria-hidden="true">+</span>
    <span class="bk__label">Add item</span>
  </span>
</button>

<button class="bk bk--icon-only bk--round" type="button" aria-label="Add item">
  <span class="bk__content">
    <span class="bk__icon" aria-hidden="true">+</span>
  </span>
</button>
```

Keep one direct `bk__content` wrapper. Plain text needs no `bk__label`; use it beside icons. Icons are decorative; icon-only buttons need an accessible name on the root. SVG icons should use `focusable="false"`. Nested interactive elements are unsupported.

### Inherited parameters

Set public custom properties on an ancestor or an individual button. Defaults live in fallbacks, so size modifiers preserve explicit overrides. Set a property to `initial` to return to its preset or fallback.

```css
.actions {
  --bk-color: #174ea6;
  --bk-on-color: #ffffff;
  --bk-corner-smoothing: 0;
}

.large-action {
  --bk-height: 4rem;
  --bk-radius: 0.5rem;
}
```

| Parameters | Default or role |
| --- | --- |
| `--bk-color`, `--bk-on-color` | `#555555`, `#ffffff`; outlined/text use the main color for content |
| `--bk-height` | Preset minimum height |
| `--bk-font-size`, `--bk-line-height` | Preset font size and unitless line height |
| `--bk-icon-size`, `--bk-gap` | Preset icon size and content gap |
| `--bk-padding-text`, `--bk-padding-icon` | Outer text/icon-side distances, derived from height and icon size |
| `--bk-padding-block` | `0.25rem` inner vertical minimum |
| `--bk-border-width`, `--bk-radius` | `1px`; radius derived from height and shape |
| `--bk-corner-smoothing` | `1`; unitless number from `0` (classic Rounded) to `1` (`superellipse(1.5)`), interpolating shape and radius where supported |
| `--bk-background`, `--bk-content-color`, `--bk-border-color` | Override resolved variation roles |
| `--bk-state-color` | `currentColor` |
| `--bk-hover-opacity`, `--bk-pressed-opacity` | Hover `0.08`; Pressed `0.18` for contained, `0.10` for outlined/text; one State Layer and one shared pressed override |
| `--bk-disabled-background`, `--bk-disabled-content-color`, `--bk-disabled-border-color` | Normal resolved roles |
| `--bk-disabled-opacity` | `0.38`; use `1` to avoid extra fading |
| `--bk-spinner-size`, `--bk-spinner-color` | Icon size, `currentColor`; space reserved before Progress |
| `--bk-group-gap` | `0.5rem`; Merge always uses zero gap |
| `--bk-state-duration`, `--bk-state-easing` | Hover, color and Ripple base transitions: `250ms`; Pressed release: `125ms`. An explicit duration overrides both. Easing: `cubic-bezier(.2, 0, 0, 1)` |
| `--bk-ripple-duration`, `--bk-ripple-fade-duration`, `--bk-ripple-easing` | `750ms` at the boundary (90% at the center), `750ms`, `cubic-bezier(.61, 1, .88, 1)`; growth and fading start together |
| `--bk-spinner-duration` | `825ms`, linear rotation |

Use valid CSS colors and lengths; line height is a positive number and opacity ranges from 0 to 1. `--_bk-*` properties and `data-bk-*` attributes are private. Applications own width, layout and other ordinary CSS properties. The root's two pseudo-elements belong to the library.

### Groups

```html
<div class="bk-group bk-group--end">
  <button class="bk bk--outlined" type="button"><span class="bk__content">Cancel</span></button>
  <button class="bk" type="button"><span class="bk__content">Save</span></button>
</div>
```

`bk-group` wraps with logical start alignment. `bk-group--start/center/end` select alignment. `bk-group--fill` shares width between text buttons while keeping icon-only buttons square.

`bk-group--merge` joins direct button children without gaps or doubled borders. Use matching sizes, shapes, borders, variations and actual heights on one line. Merge + Fill supports homogeneous text buttons; Merge icon-only supports homogeneous buttons without Fill. Use an ordinary group for mixed multiline content. Add a group role and accessible name when the context calls for them.

## States and accessibility

Native `disabled` styles buttons, including disabled fieldsets and their first-legend exception. `bk--disabled` provides explicit disabled styling for links; it does not prevent navigation or events.

`aria-busy="true"` shows the spinner and visually hides content while preserving its space and accessible name. Progress alone keeps normal colors and opacity. Disabled + Progress retains both the faded appearance and spinner. **CSS and ARIA do not block activation.** Use Behavior or Btn for Progress and blocked links, or supply equivalent application guards. Busy does not guarantee a screen reader announcement; use an application status region when needed.

The spinner uses a thick conic-gradient ring when CSS gradients and mask compositing are supported. Its thickness scales with its diameter (5px at 24px). Other browsers and forced-colors mode retain a border spinner.

Pressed appears immediately and fades over 125ms without delay, using the existing state easing. Hover enters and leaves over 250ms. Setting `--bk-state-duration` preserves a shared custom duration for both; `--bk-state-easing` also applies to both. Disabled and Progress immediately interrupt the State Layer. A press shorter than a display frame is not guaranteed its own visible frame. Native keyboard focus remains visible and can be overridden with ordinary CSS. Reduced motion stops transitions and spinner rotation while keeping the indicator visible. Forced colors uses system colors and borders.

The root uses `touch-action: manipulation` to avoid double-tap zoom delays while allowing panning and pinch-to-zoom. Native tap highlight is transparent because the State Layer provides feedback. These ordinary CSS properties can be overridden by the application.

### Safari touch feedback

Safari can show CSS-only `:active` feedback late or only after release. Behavior and Btn include the passive listener described above. CSS-only consumers can optionally register the same empty listener on each native root; JavaScript does not control Pressed:

```js
const element = document.querySelector('button.bk');
const onTouchStart = () => {};
element.addEventListener('touchstart', onTouchStart, { passive: true });

// When releasing this root:
// element.removeEventListener('touchstart', onTouchStart);
```

No inline handler is added automatically. An existing application touch handler remains yours. Actual feedback timing depends on Safari, the device and page scale; check short taps, holding, scrolling from the button and pinch-to-zoom in your application.

Check contrast on the actual surface in normal, hover, pressed and focus states. Custom colors are not corrected automatically. A 28px round icon button needs target-area and spacing assessment; its bounding box alone does not establish accessibility compliance.

## Browser support

The compatibility target is Chrome/Edge 120, Firefox 128 and Safari/iOS 16.4 or newer. Minimum versions and real Safari/iOS still require validation; this is not a verified release support matrix.

## License

MIT
