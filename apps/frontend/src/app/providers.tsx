import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { createQueryClient } from './query-client';
import { createRoutes } from './routes';
import { ThemeProvider } from './theme-provider';

const queryClient = createQueryClient();
// Created once outside the React tree, as required for data routers.
const router = createBrowserRouter(createRoutes(queryClient));

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        {import.meta.env.DEV && <ReactQueryDevtools />}
      </QueryClientProvider>
    </ThemeProvider>
  );
}
