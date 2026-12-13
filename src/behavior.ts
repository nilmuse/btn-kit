import {
  admit,
  assertButton,
  buttonResources,
  linkState,
  ownAttributes,
  unavailable,
} from './internal/state';
import type { ButtonController, ButtonElement, ButtonOptions } from './types';

const owners = new WeakSet<ButtonElement>();

export function attachButton(
  element: ButtonElement,
  options: ButtonOptions = {},
): ButtonController {
  assertButton(element);
  const anchor = element.tagName === 'A';
  const validate = (patch: ButtonOptions) => {
    if (!anchor && patch.href !== undefined) throw new TypeError('href requires an anchor');
    if (
      patch.ripple !== undefined &&
      patch.ripple !== false &&
      typeof patch.ripple !== 'function'
    ) {
      throw new TypeError('ripple requires a factory or false');
    }
  };
  validate(options);
  if (owners.has(element)) throw new TypeError('Button already attached');
  owners.add(element);
  const attrs = ownAttributes(element);
  const initialDisabled = element.classList.contains('bk--disabled');
  let lastDisabled = initialDisabled;
  const baseline = {
    busy: element.getAttribute('aria-busy'),
    ariaDisabled: element.getAttribute('aria-disabled'),
    role: element.getAttribute('role'),
    tabindex: element.getAttribute('tabindex'),
  };
  const state = {
    disabled: initialDisabled || element.hasAttribute('disabled'),
    progress: baseline.busy === 'true',
    href: element.getAttribute('href'),
    ripple: false as NonNullable<ButtonOptions['ripple']>,
  };
  let disposed = false;
  const blocked = () => unavailable(element, state.disabled, state.progress);
  const guard = (event: Event) => admit(event, blocked());
  const resources = buttonResources(element, blocked);
  element.addEventListener('click', guard, true);
  element.addEventListener('auxclick', guard, true);
  const controller: ButtonController = {
    update(patch = {}) {
      if (disposed) return;
      validate(patch);
      if (patch.disabled !== undefined) state.disabled = patch.disabled;
      if (patch.progress !== undefined) state.progress = patch.progress;
      if (patch.href !== undefined) state.href = patch.href;
      if (patch.ripple !== undefined) state.ripple = patch.ripple;
      element.classList.toggle('bk--disabled', state.disabled);
      lastDisabled = state.disabled;
      if (!anchor) attrs.set('disabled', state.disabled ? '' : null);
      const disabled = state.disabled || element.matches(':disabled');
      attrs.set(
        'aria-busy',
        state.progress ? 'true' : baseline.busy === 'true' ? null : baseline.busy,
      );
      attrs.set('aria-disabled', disabled || state.progress ? 'true' : baseline.ariaDisabled);
      if (anchor) {
        const link = linkState(
          disabled,
          state.progress,
          state.href,
          baseline.role,
          baseline.tabindex,
        );
        for (const [key, value] of Object.entries(link)) attrs.set(key, value);
      }
      resources.update(state.ripple);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        resources.dispose();
      } finally {
        element.removeEventListener('click', guard, true);
        element.removeEventListener('auxclick', guard, true);
        if (anchor) attrs.release('href', state.href);
        attrs.dispose();
        if (element.classList.contains('bk--disabled') === lastDisabled) {
          element.classList.toggle('bk--disabled', initialDisabled);
        }
        owners.delete(element);
      }
    },
  };
  try {
    controller.update(options);
  } catch (error) {
    controller.dispose();
    throw error;
  }
  return controller;
}
