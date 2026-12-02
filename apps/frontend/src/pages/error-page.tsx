import { useRouteError } from 'react-router';

export function ErrorPage() {
  const error = useRouteError();
  const message = error instanceof Error ? error.message : 'Неизвестная ошибка';

  return (
    <section className="p-4">
      <h1 className="text-xl font-semibold">Что-то пошло не так</h1>
      <p className="text-muted-foreground">{message}</p>
    </section>
  );
}
