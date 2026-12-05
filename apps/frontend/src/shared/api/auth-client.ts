import { userAdditionalFields } from '@takt/contracts';
import { inferAdditionalFields } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

export const authClient = createAuthClient({
  baseURL: window.location.origin,
  plugins: [inferAdditionalFields({ user: userAdditionalFields })],
});
