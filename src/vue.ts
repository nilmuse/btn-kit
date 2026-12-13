import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  defineComponent,
  type HTMLAttributes,
  h,
  onBeforeUnmount,
  onUpdated,
  type PropType,
  warn,
} from 'vue';
import { activationListeners, buttonResources, linkState, unavailable } from './internal/state';
import type { ButtonElement, RippleFactory } from './types';

type ListenerModifiers = {
  [K in keyof HTMLAttributes as K extends `on${string}`
    ? `${K}${'Capture' | 'Once' | 'OnceCapture' | 'CaptureOnce' | 'Passive'}`
    : never]?: HTMLAttributes[K];
};

export interface BtnProps
  extends Omit<ButtonHTMLAttributes & AnchorHTMLAttributes, 'disabled' | 'type'>,
    ListenerModifiers {
  size?: 'lt' | 'sm' | 'md' | 'lg';
  variant?: 'contained' | 'outlined' | 'text';
  shape?: 'square' | 'rounded' | 'round';
  disabled?: boolean;
  progress?: boolean;
  href?: string;
  type?: 'button' | 'submit' | 'reset';
  ripple?: RippleFactory | false;
}

const component = defineComponent(
  (props: BtnProps, { attrs, slots, expose }) => {
    let root: ButtonElement | null = null;
    let resources: ReturnType<typeof buttonResources> | undefined;
    let listeners: ReturnType<typeof activationListeners> | undefined;
    const blocked = () => !!root && unavailable(root, props.disabled, props.progress);
    const sync = () => {
      listeners?.update();
      resources?.update(props.ripple || false);
    };
    const dispose = () => {
      try {
        resources?.dispose();
      } finally {
        listeners?.dispose();
        listeners = undefined;
        resources = undefined;
        root = null;
      }
    };
    expose({
      get el() {
        return root;
      },
    });
    onUpdated(sync);
    onBeforeUnmount(dispose);
    const setRoot = (element: unknown) => {
      if (element === root) return;
      dispose();
      root = element as ButtonElement | null;
      if (root) {
        listeners = activationListeners(root, blocked, () => attrs);
        resources = buttonResources(root, blocked);
        try {
          sync();
        } catch (error) {
          dispose();
          throw error;
        }
      }
    };
    let warned = false;
    return () => {
      const anchor = typeof props.href === 'string';
      const iconOnly = !!slots.icon;
      if (iconOnly && (slots.default || slots.leading || slots.trailing) && !warned) {
        warn('[btn-kit] The icon slot takes precedence over other content slots');
        warned = true;
      }
      const icon = (name: 'icon' | 'leading' | 'trailing') =>
        slots[name] && h('span', { class: 'bk__icon', 'aria-hidden': 'true' }, slots[name]?.());
      const children = iconOnly
        ? [icon('icon')]
        : [
            icon('leading'),
            slots.leading || slots.trailing
              ? h('span', { class: 'bk__label' }, slots.default?.())
              : slots.default?.(),
            icon('trailing'),
          ];
      const link = linkState(
        !!props.disabled,
        !!props.progress,
        props.href ?? null,
        (attrs.role as string) ?? null,
        (attrs.tabindex as string) ?? null,
      );
      const forwarded = Object.fromEntries(
        Object.entries(attrs).filter(
          ([key]) => !/^on(?:Click|Auxclick)(?:Capture|Once|Passive)*$/.test(key),
        ),
      );
      return h(
        anchor ? 'a' : 'button',
        {
          ...forwarded,
          ref: setRoot,
          class: [
            'bk',
            props.size && `bk--${props.size}`,
            props.variant && `bk--${props.variant}`,
            props.shape && `bk--${props.shape}`,
            {
              'bk--disabled': props.disabled,
              'bk--icon-only': iconOnly,
              'bk--icon-start': !iconOnly && !!slots.leading,
              'bk--icon-end': !iconOnly && !!slots.trailing,
            },
            attrs.class,
          ],
          style: attrs.style,
          type: anchor ? undefined : (props.type ?? 'button'),
          disabled: anchor ? undefined : props.disabled || undefined,
          href: anchor ? link.href : undefined,
          role: anchor ? link.role : attrs.role,
          tabindex: anchor ? link.tabindex : attrs.tabindex,
          'aria-disabled': props.disabled || props.progress ? 'true' : attrs['aria-disabled'],
          'aria-busy': props.progress ? 'true' : attrs['aria-busy'],
        },
        [h('span', { class: 'bk__content' }, children)],
      );
    };
  },
  {
    name: 'Btn',
    inheritAttrs: false,
    props: {
      size: String as PropType<BtnProps['size']>,
      variant: String as PropType<BtnProps['variant']>,
      shape: String as PropType<BtnProps['shape']>,
      disabled: Boolean,
      progress: Boolean,
      href: String,
      type: String as PropType<BtnProps['type']>,
      ripple: [Function, Boolean] as PropType<RippleFactory | false>,
    },
  },
);

export const Btn = component as typeof component & {
  new (): InstanceType<typeof component> & { readonly el: ButtonElement | null };
};
