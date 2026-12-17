import {
  GraduationCap, Briefcase, CalendarDays, Users, Receipt, Plane, ShoppingBag, Code, Heart, Building2, Bell,
  BookOpen, Wallet, Newspaper, Trophy, Landmark, Stethoscope, Tag, VolumeX, Inbox,
} from 'lucide-react';

// Icon names the server/AI can pick for a section (keep in sync with server/services/sections.js).
export const SECTION_ICONS = {
  GraduationCap, Briefcase, CalendarDays, Users, Receipt, Plane, ShoppingBag, Code, Heart, Building2, Bell,
  BookOpen, Wallet, Newspaper, Trophy, Landmark, Stethoscope, Tag,
};

// Soft color per section position, so chips are distinguishable without the AI choosing colors.
// chip = small label; dot = icon color in the sidebar.
const PALETTE = Array.from({ length: 7 }, (_, i) => ({ chip: `tint-${i}`, dot: `dot-${i}` })); // muted tints, see index.css
const MUTED = { chip: 'bg-sunken text-ink-3', dot: 'text-ink-3' };

export const NOISE = { id: 'noise', name: 'Noise', description: 'Promotions, social notifications, OTPs', icon: VolumeX };
export const OTHER = { id: 'other', name: 'Other', description: 'Did not fit any section', icon: Inbox };

// Returns { [id]: { ...section, Icon, chip } } including the built-ins.
export function sectionMap(sections = []) {
  const map = {};
  sections.forEach((s, i) => {
    map[s.id] = { ...s, Icon: SECTION_ICONS[s.icon] || Tag, ...PALETTE[i % PALETTE.length] };
  });
  map.noise = { ...NOISE, Icon: NOISE.icon, ...MUTED };
  map.other = { ...OTHER, Icon: OTHER.icon, ...MUTED };
  return map;
}
