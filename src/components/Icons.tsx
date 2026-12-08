import type { SVGProps } from 'react';

const base = (size: number, sw = 2): SVGProps<SVGSVGElement> => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: sw, 'aria-hidden': true,
});
type P = { size?: number };

export const Bolt = ({ size = 16 }: P) => <svg {...base(size)}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>;
export const Spark = ({ size = 15 }: P) => <svg {...base(size)}><path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" /></svg>;
export const Check = ({ size = 14 }: P) => <svg {...base(size)}><path d="M5 12l5 5L20 7" /></svg>;
export const Note = ({ size = 14 }: P) => <svg {...base(size)}><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h5" /></svg>;
export const Bell = ({ size = 14 }: P) => <svg {...base(size)}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>;
export const Log = ({ size = 14 }: P) => <svg {...base(size)}><path d="M4 6h16M4 12h10M4 18h7" /></svg>;
export const Bookmark = ({ size = 14, filled = false }: P & { filled?: boolean }) => <svg {...base(size)} fill={filled ? 'currentColor' : 'none'}><path d="M6 3h12v18l-6-4-6 4z" /></svg>;
export const Close = ({ size = 14 }: P) => <svg {...base(size)}><path d="M6 6l12 12M18 6 6 18" /></svg>;
export const Menu = ({ size = 18 }: P) => <svg {...base(size)}><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
export const Info = ({ size = 16 }: P) => <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></svg>;
export const Lock = ({ size = 12 }: P) => <svg {...base(size)}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>;
export const Back = ({ size = 16 }: P) => <svg {...base(size)}><path d="M15 18l-6-6 6-6" /></svg>;
export const Plus = ({ size = 16 }: P) => <svg {...base(size)}><path d="M12 5v14M5 12h14" /></svg>;
export const Search = ({ size = 14 }: P) => <svg {...base(size)}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>;
export const Clip = ({ size = 16 }: P) => <svg {...base(size)}><path d="M21 11l-9 9a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8" /></svg>;
export const Mic = ({ size = 16 }: P) => <svg {...base(size)}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>;
export const Logout = ({ size = 16 }: P) => <svg {...base(size)}><path d="M15 4h4v16h-4M10 17l5-5-5-5M15 12H3" /></svg>;
export const Alert = ({ size = 14 }: P) => <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" /></svg>;

export const Phone = ({ size = 16 }: P) => <svg {...base(size)}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>;
export const PhoneOff = ({ size = 18 }: P) => <svg {...base(size)}><path d="M3 13.5c5-4.5 13-4.5 18 0l-2.5 3-3.5-1.5v-3a10 10 0 0 0-6 0v3l-3.5 1.5z" /></svg>;
export const Video = ({ size = 16 }: P) => <svg {...base(size)}><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></svg>;
export const VideoOff = ({ size = 18 }: P) => <svg {...base(size)}><path d="M16 16v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h2m4 0h5a1 1 0 0 1 1 1v3l5-3v10M2 2l20 20" /></svg>;
export const MicOff = ({ size = 18 }: P) => <svg {...base(size)}><path d="M9 9v2a3 3 0 0 0 5 2.2M15 9.3V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.3 5.5M19 11a7 7 0 0 1-.6 2.8M12 18v3M2 2l20 20" /></svg>;
export const Screen = ({ size = 18 }: P) => <svg {...base(size)}><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4M9 10l3-3 3 3M12 7v6" /></svg>;
export const Expand = ({ size = 16 }: P) => <svg {...base(size)}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>;
export const Shrink = ({ size = 16 }: P) => <svg {...base(size)}><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></svg>;
export const Shield = ({ size = 16 }: P) => <svg {...base(size)}><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /><path d="m9 12 2 2 4-4" /></svg>;
export const History = ({ size = 14 }: P) => <svg {...base(size)}><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" /></svg>;
export const Download = ({ size = 14 }: P) => <svg {...base(size)}><path d="M12 3v12M7 10l5 5 5-5M4 21h16" /></svg>;

export const Rail = {
  Dashboard: () => <svg {...base(20, 1.8)}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>,
  Contacts: () => <svg {...base(20, 1.8)}><circle cx="9" cy="8" r="4" /><path d="M2 21c0-4 3-6 7-6s7 2 7 6" /><path d="M17 11a3 3 0 1 0 0-6M22 21c0-3-2-5-4-5.5" /></svg>,
  Pipelines: () => <svg {...base(20, 1.8)}><path d="M4 4h16l-6 8v6l-4 2v-8z" /></svg>,
  Conversations: () => <svg {...base(20, 1.8)}><path d="M4 4h16v12H8l-4 4z" /></svg>,
  TeamChat: () => <svg {...base(20, 1.8)}><path d="M3 6h13v9H7l-4 3z" /><path d="M16 9h5v9l-3-2h-7v-1" /></svg>,
  Automations: () => <svg {...base(20, 1.8)}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>,
  Calendar: () => <svg {...base(20, 1.8)}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>,
  Reports: () => <svg {...base(20, 1.8)}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
};
/** A room for a deal or contact: a door. */
export const Room = ({ size = 14 }: P) => <svg {...base(size)}><path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17" /><path d="M3 21h18M14 12v.5" /></svg>;
