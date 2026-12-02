import { QueryClient } from '@tanstack/react-query';

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { refetchOnWindowFocus: true, staleTime: 30_000, retry: 1 },
      mutations: { retry: 0 },
    },
  });
}
