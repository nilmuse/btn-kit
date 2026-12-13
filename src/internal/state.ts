import type { ButtonElement, RippleFactory, RippleHandle } from '../types';

export function assertButton(element: ButtonElement): void {
  if (
    element?.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
    !['BUTTON', 'A'].includes(element.tagName)
  ) {
    throw new TypeError('Expected a native button or anchor');
  }
}

export function unavailable(element: ButtonElement, disabled = false, progress = false): boolean {
  return (
    disabled ||
    progress ||
    element.matches(':disabled') ||
    element.classList.contains('bk--disabled') ||
    element.getAttribute('aria-disabled') === 'true' ||
    element.getAttribute('aria-busy') === 'true'
  );
}

export function admit(event: Event, blocked: boolean): boolean {
  if (blocked) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  return !blocked;
}

export function activationListeners(
  element: ButtonElement,
  blocked: () => boolean,
  read: () => Record<string, unknown>,
) {
  const guard = (event: Event) => admit(event, blocked());
  const listeners = new Map<
    string,
    { type: string; listener: EventListener; options: AddEventListenerOptions }
  >();
  element.addEventListener('click', guard, true);
  element.addEventListener('auxclick', guard, true);
  return {
    update() {
      const attrs = read();
      for (const [key, entry] of listeners) {
        if (!attrs[key]) {
          element.removeEventListener(entry.type, entry.listener, entry.options);
          listeners.delete(key);
        }
      }
      for (const key of Object.keys(attrs)) {
        if (
          !/^on(?:Click|Auxclick)(?:Capture|Once|Passive)*$/.test(key) ||
          listeners.has(key) ||
          !attrs[key]
        )
          continue;
        const options: AddEventListenerOptions = {
          capture: key.includes('Capture'),
          once: key.includes('Once'),
          passive: key.includes('Passive'),
        };
        const type = key.startsWith('onAuxclick') ? 'auxclick' : 'click';
        const listener = (event: Event) => {
          const callbacks = read()[key];
          const stop = event.stopImmediatePropagation;
          let stopped = false;
          event.stopImmediatePropagation = () => {
            stopped = true;
            stop.call(event);
          };
          try {
            for (const callback of Array.isArray(callbacks) ? callbacks : [callbacks]) {
              if (!stopped) (callback as EventListener)(event);
            }
          } finally {
            event.stopImmediatePropagation = stop;
          }
        };
        element.addEventListener(type, listener, options);
        listeners.set(key, { type, listener, options });
      }
    },
    dispose() {
      element.removeEventListener('click', guard, true);
      element.removeEventListener('auxclick', guard, true);
      for (const { type, listener, options } of listeners.values())
        element.removeEventListener(type, listener, options);
      listeners.clear();
    },
  };
}

export function linkState(
  disabled: boolean,
  progress: boolean,
  href: string | null,
  role: string | null,
  tabindex: string | null,
) {
  return {
    href: disabled || progress ? null : href,
    role: disabled || progress ? 'link' : role,
    tabindex: disabled ? '-1' : progress ? (tabindex ?? (href === null ? null : '0')) : tabindex,
  };
}

// Restore only fields whose last value still belongs to this owner.
export function ownFields(
  read: (key: string) => string | null,
  write: (key: string, value: string | null) => void,
) {
  const fields = new Map<string, { before: string | null; last: string | null }>();
  return {
    set(key: string, value: string | null) {
      const field = fields.get(key) ?? { before: read(key), last: null };
      field.last = value;
      fields.set(key, field);
      write(key, value);
    },
    release(key: string, value = fields.get(key)?.before ?? null) {
      const field = fields.get(key);
      if (field && read(key) === field.last) write(key, value);
      fields.delete(key);
    },
    dispose() {
      for (const key of fields.keys()) this.release(key);
    },
  };
}

export function ownAttributes(element: ButtonElement) {
  return ownFields(
    (key) => element.getAttribute(key),
    (key, value) => {
      if (value === null) element.removeAttribute(key);
      else element.setAttribute(key, value);
    },
  );
}

export function buttonResources(element: ButtonElement, blocked: () => boolean) {
  const attrs = ownAttributes(element);
  // Safari needs a touch listener for prompt native :active feedback.
  const touchstart = () => {};
  let factory: RippleFactory | false = false;
  let effect: RippleHandle | undefined;
  const clear = () => attrs.release('data-bk-pressed');
  const keydown = (input: Event) => {
    const event = input as KeyboardEvent;
    if (
      !blocked() &&
      (event.key === 'Enter' || (element.tagName === 'BUTTON' && event.key === ' '))
    ) {
      attrs.set('data-bk-pressed', '');
    }
  };
  element.addEventListener('keydown', keydown);
  element.addEventListener('keyup', clear);
  element.addEventListener('blur', clear);
  element.addEventListener('touchstart', touchstart, { passive: true });
  return {
    update(next: RippleFactory | false = false) {
      if (blocked()) clear();
      if (factory !== next) {
        const previous = effect;
        effect = undefined;
        factory = false;
        previous?.dispose();
        if (next) {
          factory = next;
          effect = next(element);
        }
      } else effect?.update();
    },
    dispose() {
      try {
        effect?.dispose();
      } finally {
        effect = undefined;
        factory = false;
        element.removeEventListener('keydown', keydown);
        element.removeEventListener('keyup', clear);
        element.removeEventListener('blur', clear);
        element.removeEventListener('touchstart', touchstart);
        attrs.dispose();
      }
    },
  };
}
