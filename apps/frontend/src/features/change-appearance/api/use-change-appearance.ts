import {
  currentUserResponseSchema,
  type CurrentUserResponse,
  type Locale,
  type Theme,
} from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { currentUserQuery } from '@/entities/session';
import { apiFetch } from '@/shared/api/http';
import { useTheme } from '@/shared/lib/theme';

interface AppearanceChange {
  theme?: Theme;
  locale?: Locale;
}

interface Snapshot {
  previous: CurrentUserResponse | null | undefined;
}

/**
 * Changes the theme or the language of the profile at once and saves it with `PATCH /api/me`.
 * The `currentUser` cache is updated before the answer, so the theme, the language and every
 * place that shows them follow. If the server refuses, the old values come back and a toast tells it.
 */
export function useChangeAppearance() {
  const { t } = useTranslation('profile');
  const queryClient = useQueryClient();
  const { setTheme } = useTheme();
  const key = currentUserQuery.queryKey;

  return useMutation<CurrentUserResponse, Error, AppearanceChange, Snapshot>({
    mutationFn: (change) =>
      apiFetch('/me', { method: 'PATCH', body: change, schema: currentUserResponseSchema }),
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData(key);
      if (previous) queryClient.setQueryData(key, { ...previous, ...change });
      // The animated switch is used here, because the user picked this theme by hand.
      if (change.theme) setTheme(change.theme);
      return { previous };
    },
    onError: (_error, change, context) => {
      if (context?.previous) {
        queryClient.setQueryData(key, context.previous);
        if (change.theme) setTheme(context.previous.theme);
      }
      toast.error(t('appearance.failed'));
    },
    onSuccess: (user) => queryClient.setQueryData(key, user),
  });
}
