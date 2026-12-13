export type ButtonElement = HTMLButtonElement | HTMLAnchorElement;

export interface RippleHandle {
  update(): void;
  dispose(): void;
}

export type RippleFactory = (element: ButtonElement) => RippleHandle;

export interface ButtonOptions {
  disabled?: boolean;
  progress?: boolean;
  href?: string | null;
  ripple?: RippleFactory | false;
}

export interface ButtonController {
  update(options?: ButtonOptions): void;
  dispose(): void;
}
