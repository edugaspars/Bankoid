const P = { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;
type I = { size?: number };
const svg = (size: number, children: preact.ComponentChildren) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...P}>{children}</svg>
);
export const IHome = ({ size = 24 }: I) => svg(size, <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></>);
export const IChart = ({ size = 24 }: I) => svg(size, <><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M22 20H2" /></>);
export const IPiggy = ({ size = 24 }: I) => svg(size, <><path d="M19 9c1.5 0 2 1 2 2.5V13h-2l-1 3h-2v2h-3v-2H9v2H6v-2.5C4.2 14.4 3 12.6 3 11c0-3.3 3.6-6 8-6 2 0 3.8.5 5.2 1.4L19 5v4Z" /><circle cx="15" cy="10" r=".6" fill="currentColor" /></>);
export const IUpload = ({ size = 24 }: I) => svg(size, <><path d="M12 15V3" /><path d="m7 8 5-5 5 5" /><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" /></>);
export const IGear = ({ size = 24 }: I) => svg(size, <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></>);
export const IPlus = ({ size = 24 }: I) => svg(size, <><path d="M12 5v14" /><path d="M5 12h14" /></>);
export const IBack = ({ size = 24 }: I) => svg(size, <path d="m15 18-6-6 6-6" />);
export const IChevron = ({ size = 20 }: I) => svg(size, <path d="m9 18 6-6-6-6" />);
export const ICard = ({ size = 24 }: I) => svg(size, <><rect x="2" y="5" width="20" height="14" rx="3" /><path d="M2 10h20" /></>);
export const IFile = ({ size = 24 }: I) => svg(size, <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5" /></>);
export const ICheck = ({ size = 18 }: I) => svg(size, <path d="M20 6 9 17l-5-5" />);
export const ICloud = ({ size = 22 }: I) => svg(size, <path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.8A6 6 0 0 0 4.3 12.5 3.5 3.5 0 0 0 6.5 19Z" />);
export const IWallet = ({ size = 24 }: I) => svg(size, <><path d="M20 7V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3v-3" /><path d="M3 6v12a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-2" /></>);
