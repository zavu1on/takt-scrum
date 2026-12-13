import type { resources } from './resources';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    // The Russian dictionary is the source of truth for the key types.
    resources: (typeof resources)['ru'];
  }
}
