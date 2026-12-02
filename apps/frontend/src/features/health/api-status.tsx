import { useHealthQuery } from './use-health-query';

export function ApiStatus() {
  const { data, isPending, isError } = useHealthQuery();

  if (isPending) return <p data-testid="api-status">API: проверка…</p>;
  if (isError) return <p data-testid="api-status">API: недоступен</p>;
  return <p data-testid="api-status">API: {data.status}</p>;
}
