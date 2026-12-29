import { retroCardSchema, type RetroCard, type RetroColumn } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { retroCardsPath, retroQuery } from '@/entities/retro';
import { apiFetch } from '@/shared/api/http';

/**
 * Sends `POST .../retro/cards`. The new card goes to the top of the cached retro, and the retro is
 * read again to bring the cards of others. That cancels a read that started before the card existed.
 */
export function useAddRetroCardMutation(
  organizationId: string,
  projectKey: string,
  sprintNumber: string,
  column: RetroColumn,
) {
  const queryClient = useQueryClient();
  const { queryKey } = retroQuery(organizationId, projectKey, sprintNumber);

  return useMutation<RetroCard, Error, string>({
    mutationFn: (text) =>
      apiFetch(retroCardsPath(organizationId, projectKey, sprintNumber), {
        method: 'POST',
        body: { column, text },
        schema: retroCardSchema,
      }),
    onSuccess: (card) => {
      queryClient.setQueryData(queryKey, (retro) =>
        retro
          ? { ...retro, cards: [card, ...retro.cards.filter((item) => item.id !== card.id)] }
          : retro,
      );
      void queryClient.invalidateQueries({ queryKey });
    },
  });
}
