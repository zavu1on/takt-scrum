import { healthResponseSchema } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export function useHealthQuery() {
  return useQuery({
    queryKey: ['health'],
    queryFn: () => apiFetch('/health', { schema: healthResponseSchema }),
  });
}
