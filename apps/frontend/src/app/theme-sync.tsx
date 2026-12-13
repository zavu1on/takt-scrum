import { useEffect } from 'react';
import { useCurrentUser } from '@/entities/session';
import { useTheme } from '@/shared/lib/theme';

/**
 * Takes the theme of a signed-in user from the profile, so it wins over the one stored in the browser.
 * `ThemeProvider` writes it to `localStorage`, and the next reload shows it before the app loads.
 */
export function ThemeSync() {
  const { data: user } = useCurrentUser();
  const { setTheme } = useTheme();
  const profileTheme = user?.theme;

  useEffect(() => {
    if (profileTheme) setTheme(profileTheme, { instant: true });
  }, [profileTheme, setTheme]);

  return null;
}
