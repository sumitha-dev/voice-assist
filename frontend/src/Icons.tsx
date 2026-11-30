import type { ReactNode, SVGProps } from "react";

// Stroke icons (24x24, currentColor) so they render identically on every phone, unlike emoji.
function Icon({ children, size = 24, ...rest }: { children: ReactNode; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}
type P = { size?: number };

export const Mic = (p: P) => (
  <Icon {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" /></Icon>
);
export const Stop = (p: P) => (<Icon {...p}><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></Icon>);
export const Play = (p: P) => (<Icon {...p}><path d="M7 4l13 8-13 8z" fill="currentColor" /></Icon>);
export const Repeat = (p: P) => (<Icon {...p}><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></Icon>);
export const Hourglass = (p: P) => (<Icon {...p}><path d="M6 2h12M6 22h12M7 2c0 6 5 6 5 10s-5 4-5 10M17 2c0 6-5 6-5 10s5 4 5 10" /></Icon>);
export const Check = (p: P) => (<Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></Icon>);
export const Ear = (p: P) => (<Icon {...p}><path d="M3 12h2M7 8v8M11 5v14M15 8v8M19 10v4M21 12h0" /></Icon>);
export const Swap = (p: P) => (<Icon {...p}><path d="M4 8h14l-3-3M20 16H6l3 3" /></Icon>);
export const Speaker = (p: P) => (<Icon {...p}><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" /></Icon>);
export const SpeakerOff = (p: P) => (<Icon {...p}><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M17 9l5 6M22 9l-5 6" /></Icon>);
export const Phone = (p: P) => (<Icon {...p}><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></Icon>);
export const Warning = (p: P) => (<Icon {...p}><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18h0" /></Icon>);
export const Pill = (p: P) => (<Icon {...p}><rect x="2" y="8" width="20" height="8" rx="4" transform="rotate(-35 12 12)" /><path d="M9 7.5l6 9" /></Icon>);
export const Chat = (p: P) => (<Icon {...p}><path d="M4 5h16v11H9l-5 4z" /></Icon>);

// Exact glyphs from the BhashaFlow dock design (24x24, stroke 2).
export const SwapV = (p: P) => (<Icon {...p}><path d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" /></Icon>);
export const Clock = (p: P) => (<Icon {...p}><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></Icon>);
export const CheckCircle = (p: P) => (<Icon {...p}><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></Icon>);
export const PlayCircle = (p: P) => (
  <Icon {...p}><path d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" /><path d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></Icon>
);
export const MicHero = (p: P) => (
  <Icon {...p} strokeWidth={2.3}><path d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 003-3V5a3 3 0 00-6 0v6a3 3 0 003 3z" /></Icon>
);
