import React from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ToastProvider } from '@components/ui/Toast';

/** Shows where the router ended up, so tests can assert on navigation. */
const WhereAmI: React.FC = () => {
  const { pathname } = useLocation();
  return <div data-testid="location">{pathname}</div>;
};

/**
 * Render a screen with the app's providers: a fresh query cache (no retries), a router
 * starting at `route`, and toasts. Any other path renders a marker showing the location.
 */
export function renderScreen(ui: React.ReactElement, { route = '/' }: { route?: string } = {}) {
  const path = route.split('?')[0];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path={path} element={ui} />
            <Route path="*" element={<WhereAmI />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}
