import { ApiRequestError } from '@/shared/api/http';

/** Tells whether the server refused because the card is no longer in the retro. */
export const isRetroCardGone = (error: unknown) =>
  error instanceof ApiRequestError && error.apiError.code === 'RETRO_CARD_NOT_FOUND';
