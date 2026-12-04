import type { ReactNode, SVGProps } from 'react';

export type IconName =
  | 'glasses' | 'scan-text' | 'banknote' | 'eye' | 'alert' | 'spark' | 'sliders' | 'mic' | 'mic-off'
  | 'play' | 'stop' | 'camera' | 'wifi' | 'wifi-off' | 'check' | 'x' | 'check-circle' | 'x-circle'
  | 'volume' | 'volume-off' | 'chevron-down' | 'arrow' | 'refresh' | 'info' | 'globe' | 'contrast'
  | 'text-size' | 'search' | 'hotspot' | 'shield' | 'download' | 'replay' | 'bolt' | 'lock'
  | 'cloud' | 'cloud-off' | 'image' | 'bluetooth' | 'bluetooth-off';

const PATHS: Record<IconName, ReactNode> = {
  glasses: (<><circle cx="6.5" cy="14.5" r="3.5" /><circle cx="17.5" cy="14.5" r="3.5" /><path d="M10 14.5c1.3-1.2 2.7-1.2 4 0" /><path d="M3.2 13.5 5 7.5h2M20.8 13.5 19 7.5h-2" /></>),
  'scan-text': (<><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" /><path d="M8 9h8M8 12h8M8 15h5" /></>),
  banknote: (<><rect x="2.5" y="6" width="19" height="12" rx="2.5" /><circle cx="12" cy="12" r="2.6" /><path d="M6 12h.01M18 12h.01" /></>),
  eye: (<><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>),
  alert: (<><path d="M12 3.5 2.8 19.5h18.4L12 3.5z" /><path d="M12 10v4.5M12 17.2v.01" /></>),
  spark: (<><path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5z" /><path d="M19 15.5v3M17.5 17h3" /></>),
  sliders: (<><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>),
  mic: (<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" /></>),
  'mic-off': (<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" /><path d="M4 4l16 16" /></>),
  play: <path d="M8 5.5v13l11-6.5-11-6.5z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  camera: (<><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.2-2h5.6L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-9z" /><circle cx="12" cy="13" r="3.5" /></>),
  wifi: (<><path d="M2.5 9.5a14 14 0 0 1 19 0M5.5 13a9.5 9.5 0 0 1 13 0M8.6 16.4a5 5 0 0 1 6.8 0" /><path d="M12 19.8v.01" /></>),
  'wifi-off': (<><path d="M2.5 9.5a14 14 0 0 1 19 0M5.5 13a9.5 9.5 0 0 1 13 0M8.6 16.4a5 5 0 0 1 6.8 0" /><path d="M12 19.8v.01" /><path d="M4 4l16 16" /></>),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  'check-circle': (<><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.8 2.8L16 9.8" /></>),
  'x-circle': (<><circle cx="12" cy="12" r="9" /><path d="M9 9l6 6M15 9l-6 6" /></>),
  volume: (<><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></>),
  'volume-off': (<><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></>),
  'chevron-down': <path d="M6 9l6 6 6-6" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  refresh: (<><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 5v6h-6" /></>),
  info: (<><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.8v.01" /></>),
  globe: (<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" /></>),
  contrast: (<><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></>),
  'text-size': (<><path d="M3 18 8 6l5 12M5 14h6" /><path d="M15.5 18l3-7 3 7M16.5 16h4" /></>),
  search: (<><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>),
  hotspot: (<><circle cx="12" cy="12" r="1.8" /><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9.2 9.2 0 0 0 0 13M18.5 5.5a9.2 9.2 0 0 1 0 13" /></>),
  shield: (<><path d="M12 3.2 5 6v5.5c0 4.3 2.9 7.4 7 9.3 4.1-1.9 7-5 7-9.3V6l-7-2.8z" /><path d="M12 8.5v4M12 15.3v.01" /></>),
  download: <path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14" />,
  replay: (<><path d="M4 12a8 8 0 1 1 2.3 5.7" /><path d="M4 18v-6h6" /></>),
  bolt: <path d="M13 3 5 13h6l-1 8 8-10h-6l1-8z" />,
  lock: (<><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>),
  cloud: <path d="M7 18.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 9.3 4.6 4.6 0 0 0 7 18.5z" />,
  'cloud-off': (<><path d="M7 18.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 9.3 4.6 4.6 0 0 0 7 18.5z" /><path d="M4 4l16 16" /></>),
  bluetooth: <path d="m7 7 10 10-5 5V2l5 5L7 17" />,
  'bluetooth-off': (<><path d="m17 17-5 5V12l-5 5" /><path d="M14.5 9.5 17 7l-5-5v4.5" /><path d="m2 2 20 20" /></>),
  image: (<><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5" /></>),
};

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  /** Number = px (scales with root font size), string = any CSS size. */
  size?: number | string;
  filled?: boolean;
}

export function Icon({ name, size = 24, filled = false, strokeWidth = 1.8, className, ...rest }: IconProps) {
  const dim = typeof size === 'number' ? `${size / 16}rem` : size;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={dim}
      height={dim}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
