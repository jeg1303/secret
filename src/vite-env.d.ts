/// <reference types="vite/client" />

// Ambient declaration for framer-motion (types missing from partial install)
declare module 'framer-motion' {
  import type { ComponentType, CSSProperties, ReactNode, HTMLAttributes, ForwardRefExoticComponent, RefAttributes } from 'react';

  type MotionStyle = CSSProperties & Record<string, unknown>;
  type Variant = Record<string, unknown>;
  type Variants = Record<string, Variant>;
  type Transition = Record<string, unknown>;

  interface MotionProps extends HTMLAttributes<HTMLElement> {
    initial?: Variant | boolean | string;
    animate?: Variant | string;
    exit?: Variant | string;
    variants?: Variants;
    transition?: Transition;
    layout?: boolean | string;
    whileHover?: Variant | string;
    whileTap?: Variant | string;
    whileFocus?: Variant | string;
    style?: MotionStyle;
    className?: string;
    children?: ReactNode;
    onClick?: React.MouseEventHandler;
    key?: string | number;
    [key: string]: unknown;
  }

  type MotionComponent<T extends keyof JSX.IntrinsicElements = 'div'> =
    ForwardRefExoticComponent<MotionProps & JSX.IntrinsicElements[T] & RefAttributes<HTMLElement>>;

  export const motion: {
    div: MotionComponent<'div'>;
    span: MotionComponent<'span'>;
    button: MotionComponent<'button'>;
    form: MotionComponent<'form'>;
    p: MotionComponent<'p'>;
    h1: MotionComponent<'h1'>;
    h2: MotionComponent<'h2'>;
    h3: MotionComponent<'h3'>;
    img: MotionComponent<'img'>;
    ul: MotionComponent<'ul'>;
    li: MotionComponent<'li'>;
    nav: MotionComponent<'nav'>;
    section: MotionComponent<'section'>;
    article: MotionComponent<'article'>;
    aside: MotionComponent<'aside'>;
    header: MotionComponent<'header'>;
    footer: MotionComponent<'footer'>;
    main: MotionComponent<'main'>;
  };

  interface AnimatePresenceProps {
    children?: ReactNode;
    mode?: 'sync' | 'wait' | 'popLayout';
    initial?: boolean;
    onExitComplete?: () => void;
  }

  export const AnimatePresence: ComponentType<AnimatePresenceProps>;

  export function useAnimation(): unknown;
  export function useMotionValue(initial: number): unknown;
  export function useTransform(...args: unknown[]): unknown;
  export function useSpring(...args: unknown[]): unknown;
}
