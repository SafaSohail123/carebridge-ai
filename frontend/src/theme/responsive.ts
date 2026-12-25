import { useWindowDimensions } from 'react-native';

import { breakpoints, contentWidth } from './tokens';

export type Breakpoint = 'compact' | 'medium' | 'expanded';

/**
 * Responsive helpers shared by web and mobile layouts.
 *  - compact:  phones
 *  - medium:   large phones / small tablets / narrow browser windows
 *  - expanded: desktop browsers and tablets in landscape
 */
export function useResponsive() {
  const { width, height } = useWindowDimensions();
  const breakpoint: Breakpoint =
    width >= breakpoints.expanded ? 'expanded' : width >= breakpoints.medium ? 'medium' : 'compact';

  return {
    width,
    height,
    breakpoint,
    isCompact: breakpoint === 'compact',
    isMedium: breakpoint === 'medium',
    isExpanded: breakpoint === 'expanded',
    /** Horizontal page padding that grows with the viewport. */
    gutter: breakpoint === 'compact' ? 16 : breakpoint === 'medium' ? 24 : 32,
    contentWidth,
  };
}
