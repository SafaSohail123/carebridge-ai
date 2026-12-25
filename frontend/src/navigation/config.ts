import { type Ionicons } from '@expo/vector-icons';

import { type StringKey } from '../preferences/i18n';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Breakpoint separating desktop top navigation from mobile header + bottom navigation. */
export const DESKTOP_NAV_BREAKPOINT = 1024;

export type NavItem = {
  id: string;
  key: StringKey;
  shortKey?: StringKey;
  path: string;
  matchPath: string;
  matchFeature?: string;
  matchSection?: string;
  icon: IconName;
  activeIcon?: IconName;
  available: boolean;
};

export const DESKTOP_NAV_ITEMS: NavItem[] = [
  {
    id: 'home',
    key: 'nav.home',
    path: '/',
    matchPath: '/',
    icon: 'home-outline',
    activeIcon: 'home',
    available: true,
  },
  {
    id: 'pharmacist',
    key: 'nav.pharmacist',
    path: '/pharmacist',
    matchPath: '/pharmacist',
    icon: 'chatbubbles-outline',
    activeIcon: 'chatbubbles',
    available: true,
  },
  {
    id: 'medicines',
    key: 'nav.medicines',
    path: '/medicines',
    matchPath: '/medicines',
    icon: 'medkit-outline',
    activeIcon: 'medkit',
    available: true,
  },
  {
    id: 'doctors',
    key: 'nav.doctors',
    path: '/doctors',
    matchPath: '/doctors',
    icon: 'person-outline',
    activeIcon: 'person',
    available: true,
  },
  {
    id: 'hospitals',
    key: 'nav.hospitals',
    path: '/hospitals',
    matchPath: '/hospitals',
    icon: 'business-outline',
    activeIcon: 'business',
    available: true,
  },
  {
    id: 'services',
    key: 'nav.services',
    path: '/dashboard',
    matchPath: '/dashboard',
    icon: 'grid-outline',
    activeIcon: 'grid',
    available: true,
  },
];

export const MOBILE_PRIMARY_TABS: NavItem[] = [
  {
    id: 'home',
    key: 'nav.home',
    path: '/',
    matchPath: '/',
    icon: 'home-outline',
    activeIcon: 'home',
    available: true,
  },
  {
    id: 'pharmacist',
    key: 'nav.pharmacist',
    shortKey: 'nav.pharmacistShort',
    path: '/pharmacist',
    matchPath: '/pharmacist',
    icon: 'chatbubbles-outline',
    activeIcon: 'chatbubbles',
    available: true,
  },
  {
    id: 'medicines',
    key: 'nav.medicines',
    path: '/medicines',
    matchPath: '/medicines',
    icon: 'medkit-outline',
    activeIcon: 'medkit',
    available: true,
  },
  {
    id: 'services',
    key: 'nav.services',
    path: '/dashboard',
    matchPath: '/dashboard',
    icon: 'grid-outline',
    activeIcon: 'grid',
    available: true,
  },
];

export const MOBILE_SECONDARY_TOOLS: NavItem[] = [
  {
    id: 'scanner',
    key: 'nav.prescriptionScanner',
    path: '/pharmacist?mode=with',
    matchPath: '/pharmacist',
    icon: 'scan-outline',
    available: true,
  },
  {
    id: 'doctors',
    key: 'nav.doctors',
    path: '/doctors',
    matchPath: '/doctors',
    icon: 'person-outline',
    available: true,
  },
  {
    id: 'hospitals',
    key: 'nav.hospitals',
    path: '/hospitals',
    matchPath: '/hospitals',
    icon: 'business-outline',
    available: true,
  },
  {
    id: 'pharmacies',
    key: 'nav.pharmacies',
    path: '/pharmacies',
    matchPath: '/pharmacies',
    icon: 'storefront-outline',
    available: true,
  },
];

export const MOBILE_SECONDARY_ACCOUNT: NavItem[] = [
  {
    id: 'profile',
    key: 'menu.profile',
    path: '/profile',
    matchPath: '/profile',
    icon: 'person-circle-outline',
    available: true,
  },
  {
    id: 'family',
    key: 'menu.family',
    path: '/family',
    matchPath: '/family',
    icon: 'people-outline',
    available: true,
  },
  {
    id: 'records',
    key: 'menu.records',
    path: '/records',
    matchPath: '/records',
    icon: 'document-text-outline',
    available: true,
  },
  {
    id: 'reminders',
    key: 'menu.reminders',
    path: '/reminders',
    matchPath: '/reminders',
    icon: 'alarm-outline',
    available: true,
  },
  {
    id: 'appointments',
    key: 'menu.appointments',
    path: '/appointments',
    matchPath: '/appointments',
    icon: 'calendar-outline',
    available: true,
  },
  {
    id: 'budget',
    key: 'menu.budget',
    path: '/budget',
    matchPath: '/budget',
    icon: 'wallet-outline',
    available: true,
  },
  {
    id: 'notifications',
    key: 'menu.notifications',
    path: '/notifications',
    matchPath: '/notifications',
    icon: 'notifications-outline',
    available: true,
  },
  {
    id: 'subscription',
    key: 'menu.subscription',
    path: '/subscription',
    matchPath: '/subscription',
    icon: 'ribbon-outline',
    available: true,
  },
  {
    id: 'settings',
    key: 'menu.settings',
    path: '/settings',
    matchPath: '/settings',
    icon: 'settings-outline',
    available: true,
  },
  {
    id: 'help',
    key: 'menu.help',
    path: '/help',
    matchPath: '/help',
    icon: 'help-buoy-outline',
    available: true,
  },
  {
    id: 'about',
    key: 'menu.about',
    path: '/about',
    matchPath: '/about',
    icon: 'information-circle-outline',
    available: true,
  },
  {
    id: 'privacy',
    key: 'menu.privacyPolicy',
    path: '/privacy',
    matchPath: '/privacy',
    icon: 'shield-checkmark-outline',
    available: true,
  },
  {
    id: 'terms',
    key: 'menu.termsOfUse',
    path: '/terms',
    matchPath: '/terms',
    icon: 'document-outline',
    available: true,
  },
];

export const MOBILE_SECONDARY_ITEMS: NavItem[] = [
  ...MOBILE_SECONDARY_TOOLS,
  ...MOBILE_SECONDARY_ACCOUNT,
];

export const PROFILE_MENU_ITEMS: NavItem[] = [
  {
    id: 'profile',
    key: 'menu.profile',
    path: '/profile',
    matchPath: '/profile',
    icon: 'person-outline',
    available: true,
  },
  {
    id: 'dashboard',
    key: 'menu.dashboard',
    path: '/dashboard',
    matchPath: '/dashboard',
    icon: 'grid-outline',
    available: true,
  },
  {
    id: 'family',
    key: 'menu.family',
    path: '/family',
    matchPath: '/family',
    icon: 'people-outline',
    available: true,
  },
  {
    id: 'records',
    key: 'menu.records',
    path: '/records',
    matchPath: '/records',
    icon: 'document-text-outline',
    available: true,
  },
  {
    id: 'reminders',
    key: 'menu.reminders',
    path: '/reminders',
    matchPath: '/reminders',
    icon: 'alarm-outline',
    available: true,
  },
  {
    id: 'appointments',
    key: 'menu.appointments',
    path: '/appointments',
    matchPath: '/appointments',
    icon: 'calendar-outline',
    available: true,
  },
  {
    id: 'budget',
    key: 'menu.budget',
    path: '/budget',
    matchPath: '/budget',
    icon: 'wallet-outline',
    available: true,
  },
  {
    id: 'notifications',
    key: 'menu.notifications',
    path: '/notifications',
    matchPath: '/notifications',
    icon: 'notifications-outline',
    available: true,
  },
  {
    id: 'subscription',
    key: 'menu.subscription',
    path: '/subscription',
    matchPath: '/subscription',
    icon: 'ribbon-outline',
    available: true,
  },
  {
    id: 'settings',
    key: 'menu.settings',
    path: '/settings',
    matchPath: '/settings',
    icon: 'settings-outline',
    available: true,
  },
  {
    id: 'help',
    key: 'menu.help',
    path: '/help',
    matchPath: '/help',
    icon: 'help-buoy-outline',
    available: true,
  },
];

export type RouteParams = {
  feature?: string;
  section?: string;
};

export function normalizePathname(pathname: string): string {
  if (!pathname || pathname === '/index') return '/';
  return pathname;
}

export function isNavItemActive(item: NavItem, pathname: string, params: RouteParams): boolean {
  const current = normalizePathname(pathname);

  if (item.matchFeature) {
    return current === '/coming-soon' && params.feature === item.matchFeature;
  }

  if (item.matchSection) {
    return current === '/settings' && params.section === item.matchSection;
  }

  if (item.matchPath === '/settings') {
    return current === '/settings' && !params.section;
  }

  return current === item.matchPath;
}
