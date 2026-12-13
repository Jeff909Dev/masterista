// Thin-stroke icons drawn for Masterista: 1.5 px strokes on a 16 px grid, readable at 14 px on a 1x screen.
import type { SVGProps } from "react";

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & { size?: number };

function Icon({ size = 16, children, ...rest }: IconProps & { children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

export const IconChevronLeft = (p: IconProps) => <Icon {...p}><path d="M10 3.5 5.5 8l4.5 4.5" /></Icon>;
export const IconChevronRight = (p: IconProps) => <Icon {...p}><path d="M6 3.5 10.5 8 6 12.5" /></Icon>;
export const IconClear = (p: IconProps) => <Icon {...p}><path d="m4.5 4.5 7 7m0-7-7 7" /></Icon>;
export const IconChevronDown = (p: IconProps) => <Icon {...p}><path d="M3.5 6 8 10.5 12.5 6" /></Icon>;
export const IconLock = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" />
    <path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" />
  </Icon>
);
export const IconUnlock = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" />
    <path d="M5.5 7V5.2a2.5 2.5 0 0 1 4.8-1" />
  </Icon>
);
export const IconCopy = (p: IconProps) => (
  <Icon {...p}>
    <rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.2" />
    <path d="M3 10.5V4a1 1 0 0 1 1-1h6.5" />
  </Icon>
);
export const IconPlay = (p: IconProps) => <Icon {...p}><path d="M5 3.5v9l7-4.5z" fill="currentColor" stroke="none" /></Icon>;
export const IconStop = (p: IconProps) => <Icon {...p}><rect x="4.5" y="4.5" width="7" height="7" rx="1" fill="currentColor" stroke="none" /></Icon>;
export const IconReapply = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 8a5 5 0 1 0 1.6-3.7" />
    <path d="M3.2 2.6v2.6h2.6" />
  </Icon>
);
/** ANALYZE: a waveform under a listening arc. */
export const IconAnalyze = (p: IconProps) => (
  <Icon {...p}>
    <path d="M1.5 9.5h2l1.3-3 1.7 6 1.8-9 1.7 7.5 1.3-3h3.2" />
  </Icon>
);
export const IconSmart = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 2.5 9.3 6.2 13 7.5 9.3 8.8 8 12.5 6.7 8.8 3 7.5 6.7 6.2z" />
  </Icon>
);
/** UNDO and REDO: a hooked arrow back and forward, square corners so they stay sharp at 14 px on 1x. */
export const IconUndo = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5.5 3.5 2.5 6.5l3 3" />
    <path d="M2.5 6.5h7a3.5 3.5 0 0 1 0 7H7" />
  </Icon>
);
export const IconRedo = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10.5 3.5l3 3-3 3" />
    <path d="M13.5 6.5h-7a3.5 3.5 0 0 0 0 7H9" />
  </Icon>
);
/** REFERENCE: a record. */
export const IconReference = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="8" cy="8" r="5.5" />
    <circle cx="8" cy="8" r="1.5" />
  </Icon>
);
/** The EQ's mouse gestures (drag, wheel, double-click) where their three hint lines have no room. */
export const IconMouse = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3.5" y="1.5" width="9" height="13" rx="4.5" />
    <path d="M8 1.5V7M3.5 7h9" />
  </Icon>
);
