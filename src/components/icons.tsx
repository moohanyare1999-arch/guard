import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 20, ...rest }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...rest,
  };
}

export const IconHome = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 10.5 12 4l8 6.5" />
    <path d="M6 10v9a1 1 0 0 0 1 1h3.5v-5h3v5H17a1 1 0 0 0 1-1v-9" />
  </svg>
);

export const IconClock = (p: IconProps) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.2" />
    <path d="M12 7.6V12l3 1.9" />
  </svg>
);

export const IconReport = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" />
    <path d="M13.6 3.6V8h4.2" />
    <path d="M9 12.5h6M9 16h4" />
  </svg>
);

export const IconCamera = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M3.5 8.5h3l1.3-2h6.4l1.3 2h3a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13.4" r="3.1" />
  </svg>
);

export const IconChat = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M20.5 12.4c0 3.9-3.8 7-8.5 7-1 0-2-.14-2.9-.4L4 20.5l1.4-3.7a6.6 6.6 0 0 1-1.9-4.4c0-3.9 3.8-7 8.5-7s8.5 3.1 8.5 7Z" />
    <path d="M8.8 12.3h6.4" />
  </svg>
);

export const IconUsers = (p: IconProps) => (
  <svg {...base(p)}>
    <circle cx="9.4" cy="8.6" r="3.1" />
    <path d="M3.8 19.4c0-3 2.5-5.2 5.6-5.2s5.6 2.2 5.6 5.2" />
    <path d="M16.4 6.2a3 3 0 0 1 0 5.8" />
    <path d="M17.6 14.4c1.7.6 2.9 2.2 2.9 4.2" />
  </svg>
);

export const IconGear = (p: IconProps) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3.5v2M12 18.5v2M4.9 7.8l1.7 1M17.4 15.2l1.7 1M4.9 16.2l1.7-1M17.4 8.8l1.7-1" />
  </svg>
);

export const IconBell = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M17.6 15.6V11a5.6 5.6 0 1 0-11.2 0v4.6L4.8 18h14.4l-1.6-2.4Z" />
    <path d="M10.2 21h3.6" />
  </svg>
);

export const IconShield = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 3.2 19 6v5.4c0 4.4-2.8 7.6-7 9.4-4.2-1.8-7-5-7-9.4V6l7-2.8Z" />
    <path d="m9.2 11.8 2 2 3.6-3.8" />
  </svg>
);

export const IconLogout = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M15 5.5H6.8a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1H15" />
    <path d="M14.6 12h6M17.8 9l3 3-3 3" />
  </svg>
);

export const IconPlus = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 5.5v13M5.5 12h13" />
  </svg>
);

export const IconCheck = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="m5 12.8 4.4 4.2L19 7.5" />
  </svg>
);

export const IconDownload = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 4v10" />
    <path d="m8 10.6 4 3.9 4-3.9" />
    <path d="M4.8 18.5h14.4" />
  </svg>
);

export const IconSearch = (p: IconProps) => (
  <svg {...base(p)}>
    <circle cx="11" cy="11" r="6.4" />
    <path d="m16 16 3.6 3.6" />
  </svg>
);

export const IconClose = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
  </svg>
);

export const IconPhoto = (p: IconProps) => (
  <svg {...base(p)}>
    <rect x="3.6" y="4.6" width="16.8" height="14.8" rx="2.4" />
    <circle cx="9" cy="9.6" r="1.6" />
    <path d="m5 17.4 4.2-4 3 2.6 3-3.4 4 4.8" />
  </svg>
);

export const IconSend = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M20.4 4 3.9 10.6l6.2 2.4 2.3 6.1L20.4 4Z" />
    <path d="m10.1 13 4.4-4.3" />
  </svg>
);

export const IconEdit = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4.5 19.5h4l10-10a2 2 0 0 0 0-2.8l-1.2-1.2a2 2 0 0 0-2.8 0l-10 10v4Z" />
    <path d="m13.6 7.4 3 3" />
  </svg>
);

export const IconLock = (p: IconProps) => (
  <svg {...base(p)}>
    <rect x="5.4" y="10.4" width="13.2" height="9.4" rx="2" />
    <path d="M8.6 10.4V8a3.4 3.4 0 0 1 6.8 0v2.4" />
  </svg>
);

export const IconEye = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M2.8 12S6 6.6 12 6.6 21.2 12 21.2 12 18 17.4 12 17.4 2.8 12 2.8 12Z" />
    <circle cx="12" cy="12" r="2.7" />
  </svg>
);

export const IconEyeOff = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 4l16 16" />
    <path d="M9.6 5.2A9.9 9.9 0 0 1 12 5c6 0 9.2 7 9.2 7a17 17 0 0 1-2.6 3.4" />
    <path d="M6.3 7.4A16 16 0 0 0 2.8 12S6 19 12 19a9.4 9.4 0 0 0 3.5-.7" />
    <path d="M10.2 10.4a2.6 2.6 0 0 0 3.5 3.6" />
  </svg>
);

export const IconBuilding = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M5.5 20.5V4.6a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v15.9" />
    <path d="M13.5 9.5h4a1 1 0 0 1 1 1v10" />
    <path d="M8 7.4h3M8 11h3M8 14.6h3M16 13h1.4M16 16.6h1.4" />
    <path d="M3.5 20.5h17" />
  </svg>
);

export const IconAlert = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M12 4.2 21 19.4H3L12 4.2Z" />
    <path d="M12 10v4M12 16.7v.1" />
  </svg>
);

export const IconBack = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </svg>
);

export const IconFilter = (p: IconProps) => (
  <svg {...base(p)}>
    <path d="M4 6.5h16M7 12h10M10 17.5h4" />
  </svg>
);
