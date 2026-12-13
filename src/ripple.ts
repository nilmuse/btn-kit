import { assertButton, ownAttributes, ownFields, unavailable } from './internal/state';
import type { ButtonElement, RippleHandle } from './types';

const owners = new WeakSet<ButtonElement>();

export function attachRipple(element: ButtonElement): RippleHandle {
  assertButton(element);
  if (owners.has(element)) throw new TypeError('Ripple already attached');
  const ownerView = element.ownerDocument.defaultView;
  if (!ownerView) throw new TypeError('Ripple requires a window');
  const view = ownerView;
  const reduced = view.matchMedia('(prefers-reduced-motion: reduce)');
  const forced = view.matchMedia('(forced-colors: active)');
  const attrs = ownAttributes(element);
  const styles = ownFields(
    (key) =>
      JSON.stringify([element.style.getPropertyValue(key), element.style.getPropertyPriority(key)]),
    (key, value) => {
      const [text, priority] = value === null ? ['', ''] : JSON.parse(value);
      if (text) element.style.setProperty(key, text, priority);
      else element.style.removeProperty(key);
    },
  );
  const set = (key: string, value: string) => styles.set(key, JSON.stringify([value, '']));
  let animation: Animation | undefined;
  let active: number | undefined;
  let released = false;
  let settled = false;
  let frame: number | undefined;
  let generation = 0;
  let disposed = false;
  let settings = '';
  const signature = (css: CSSStyleDeclaration) =>
    [
      ...[
        'hover-opacity',
        'pressed-opacity',
        'ripple-duration',
        'ripple-center-scale',
        'ripple-fade-duration',
        'ripple-easing',
      ].map((key) => css.getPropertyValue(`--_bk-${key}`)),
      css.color,
      css.width,
      css.height,
      css.borderRadius,
      css.borderWidth,
      css.direction,
    ].join('|');

  function unlisten() {
    view.removeEventListener('pointerup', up, true);
    view.removeEventListener('pointercancel', cancelPointer, true);
    view.removeEventListener('scroll', cancel, true);
    view.removeEventListener('blur', cancel);
    element.removeEventListener('pointerleave', leave);
    element.removeEventListener('lostpointercapture', cancelPointer);
    element.removeEventListener('contextmenu', cancel);
  }
  function cancel() {
    generation++;
    unlisten();
    if (frame !== undefined) view.cancelAnimationFrame(frame);
    frame = undefined;
    animation?.cancel();
    animation = undefined;
    active = undefined;
    released = false;
    settled = false;
    attrs.dispose();
    styles.dispose();
  }
  function cancelPointer(input: Event) {
    const event = input as PointerEvent;
    if (event.pointerId === active) cancel();
  }
  function leave(input: Event) {
    const event = input as PointerEvent;
    if (event.pointerType === 'mouse') cancelPointer(event);
  }
  function up(event: PointerEvent) {
    if (event.pointerId !== active) return;
    released = true;
    unlisten();
    if (settled) {
      // Native :active clears after pointerup dispatch.
      frame = view.requestAnimationFrame(() => {
        frame = undefined;
        cancel();
      });
    }
  }
  function play(frames: Keyframe[], duration: number) {
    const effect = new KeyframeEffect(element, frames, {
      duration,
      easing: 'linear',
      fill: 'forwards',
      pseudoElement: '::before',
    });
    if (effect.pseudoElement !== '::before')
      throw new Error('Pseudo-element animation unavailable');
    animation = new Animation(effect, element.ownerDocument.timeline);
    animation.play();
    return animation.finished;
  }
  function down(input: Event) {
    const event = input as PointerEvent;
    if (!event.isPrimary || event.button !== 0) return;
    cancel();
    if (unavailable(element) || reduced.matches || forced.matches) return;
    try {
      if (
        !('CSSPropertyRule' in view) ||
        !view.CSS.supports('mask-image', 'radial-gradient(black, transparent)') ||
        view
          .getComputedStyle(element, '::before')
          .getPropertyValue('--_bk-ripple-radius')
          .trim() !== '0px'
      )
        return;
      const css = view.getComputedStyle(element);
      const read = (key: string) => css.getPropertyValue(`--_bk-${key}`).trim();
      const number = (text: string) =>
        text && view.CSS.supports('opacity', text) ? Number(text) : Number.NaN;
      const time = (text: string) => {
        if (
          !/^\+?(?:\d+(?:\.\d*)?|\.\d+)(ms|s)$/.test(text) ||
          !view.CSS.supports('animation-duration', text)
        )
          return Number.NaN;
        return Number.parseFloat(text) * (text.endsWith('ms') ? 1 : 1000);
      };
      const h = number(read('hover-opacity'));
      const p = number(read('pressed-opacity'));
      const duration = time(read('ripple-duration'));
      const centerScale = number(read('ripple-center-scale'));
      const fade = time(read('ripple-fade-duration'));
      const easing = read('ripple-easing');
      if (
        ![h, p, duration, fade, centerScale].every(Number.isFinite) ||
        h < 0 ||
        h > p ||
        p <= 0 ||
        p > 1 ||
        duration < 0 ||
        fade < 0 ||
        centerScale <= 0 ||
        centerScale > 1 ||
        duration + fade === 0 ||
        !view.CSS.supports('animation-timing-function', easing)
      )
        return;
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      settings = signature(css);
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const radius = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));
      const centerWeight = Math.max(
        0,
        1 - Math.max(Math.abs((2 * x) / rect.width - 1), Math.abs((2 * y) / rect.height - 1)),
      );
      const growth = duration * (1 - (1 - centerScale) * centerWeight);
      set('--_bk-ripple-x', `${x}px`);
      set('--_bk-ripple-y', `${y}px`);
      attrs.set('data-bk-ripple', '');
      active = event.pointerId;
      const token = generation;
      const total = Math.max(growth, fade);
      const frames = new Map<number, Keyframe>([
        [0, { offset: 0, easing, '--_bk-ripple-radius': '0px', '--_bk-ripple-alpha': 1 }],
      ]);
      for (const [time, key, value] of [
        [growth, '--_bk-ripple-radius', `${radius}px`],
        [fade, '--_bk-ripple-alpha', 0],
      ] as const) {
        const offset = time / total;
        frames.set(offset, { ...frames.get(offset), offset, [key]: value });
      }
      frames.set(1, {
        ...frames.get(1),
        offset: 1,
        '--_bk-ripple-radius': `${radius}px`,
        '--_bk-ripple-alpha': 0,
      });
      play(
        [...frames.values()].sort((a, b) => Number(a.offset) - Number(b.offset)),
        total,
      ).then(
        () => {
          if (token !== generation) return;
          settled = true;
          set(
            '--_bk-ripple-rest-base',
            view.getComputedStyle(element, '::before').getPropertyValue('--_bk-ripple-base'),
          );
          attrs.set('data-bk-ripple', 'settled');
          // Resolve the matching static fill before cancel resets animated properties.
          view.getComputedStyle(element, '::before').opacity;
          animation?.cancel();
          animation = undefined;
          if (released) cancel();
        },
        () => {
          if (token === generation) cancel();
        },
      );
      view.addEventListener('pointerup', up, true);
      view.addEventListener('pointercancel', cancelPointer, true);
      view.addEventListener('scroll', cancel, true);
      view.addEventListener('blur', cancel);
      element.addEventListener('pointerleave', leave);
      element.addEventListener('lostpointercapture', cancelPointer);
      element.addEventListener('contextmenu', cancel);
    } catch {
      cancel();
    }
  }
  owners.add(element);
  element.addEventListener('pointerdown', down);
  reduced.addEventListener('change', cancel);
  forced.addEventListener('change', cancel);
  return {
    update() {
      if (
        !disposed &&
        active !== undefined &&
        (unavailable(element) || signature(view.getComputedStyle(element)) !== settings)
      )
        cancel();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancel();
      element.removeEventListener('pointerdown', down);
      reduced.removeEventListener('change', cancel);
      forced.removeEventListener('change', cancel);
      owners.delete(element);
    },
  };
}
