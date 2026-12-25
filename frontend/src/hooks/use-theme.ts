import { Colors } from '@/constants/theme';
import { useAppTheme } from '@/theme/ThemeProvider';

/** Legacy accessor for the template ThemedText/ThemedView components. */
export function useTheme() {
  const { scheme } = useAppTheme();
  return Colors[scheme];
}
