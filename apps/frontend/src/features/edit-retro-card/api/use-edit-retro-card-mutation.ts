import { retroCardSchema, type RetroCard } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isRetroCardGone, retroCardsPath, retroQuery } from '@/entities/retro';
import { apiFetch } from '@/shared/api/http';

/**
 * Sends `PATCH .../retro/cards/:cardId`. The answer replaces the card in the cached retro. A card
 * that is already deleted leaves the cache. Both ways the retro is read again.
 */
export function useEditRetroCardMutation(
  organizationId: string,
  projectKey: string,
  sprintNumber: string,
  cardId: string,
) {
  const queryClient = useQueryClient();
  const { queryKey } = retroQuery(organizationId, projectKey, sprintNumber);

  return useMutation<RetroCard, Error, string>({
    mutationFn: (text) =>
      apiFetch(retroCardsPath(organizationId, projectKey, sprintNumber, cardId), {
        method: 'PATCH',
        body: { text },
        schema: retroCardSchema,
      }),
    onSuccess: (card) => {
      queryClient.setQueryData(queryKey, (retro) =>
        retro
          ? { ...retro, cards: retro.cards.map((item) => (item.id === card.id ? card : item)) }
          : retro,
      );
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      if (!isRetroCardGone(error)) return;
      queryClient.setQueryData(queryKey, (retro) =>
        retro ? { ...retro, cards: retro.cards.filter((item) => item.id !== cardId) } : retro,
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
}
