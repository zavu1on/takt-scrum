import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { isRetroCardGone, retroCardsPath, retroQuery } from '@/entities/retro';
import { apiFetch } from '@/shared/api/http';

/**
 * Sends `DELETE .../retro/cards/:cardId`. The card leaves the cached retro on `204`, and also when
 * someone else has already deleted it. Any other failure shows a toast and keeps the card.
 * @param onDeleted Called when the card is gone.
 */
export function useDeleteRetroCardMutation(
  organizationId: string,
  projectKey: string,
  sprintNumber: string,
  cardId: string,
  onDeleted: () => void,
) {
  const { t } = useTranslation('retro');
  const queryClient = useQueryClient();
  const { queryKey } = retroQuery(organizationId, projectKey, sprintNumber);

  // These callbacks run even when the card, and with it this button, has left the board meanwhile.
  function drop() {
    onDeleted();
    queryClient.setQueryData(queryKey, (retro) =>
      retro ? { ...retro, cards: retro.cards.filter((item) => item.id !== cardId) } : retro,
    );
    void queryClient.invalidateQueries({ queryKey });
  }

  return useMutation<void, Error, void>({
    mutationFn: () =>
      apiFetch(retroCardsPath(organizationId, projectKey, sprintNumber, cardId), {
        method: 'DELETE',
        schema: z.void(),
      }),
    onSuccess: drop,
    onError: (error) => {
      if (isRetroCardGone(error)) drop();
      else toast.error(t('card.deleteFailed'));
    },
  });
}
