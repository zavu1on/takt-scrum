import { act, renderHook } from '@testing-library/react';
import { createMemoryRouter, useLocation } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { emptyBacklogFilter } from '../model';
import { useBacklogFilter } from './use-backlog-filter';

describe('useBacklogFilter', () => {
  it('reads the filter from the address and writes it back without a history entry', () => {
    let hook: ReturnType<typeof useBacklogFilter> | undefined;
    function Probe() {
      hook = useBacklogFilter();
      useLocation();
      return null;
    }
    const router = createMemoryRouter([{ path: '*', element: <Probe /> }], {
      initialEntries: ['/p?type=bug&issue=TKT-1'],
    });
    renderHook(() => null, {
      wrapper: () => <RouterProvider router={router} />,
    });
    expect(hook?.[0].types).toEqual(['bug']);

    act(() => hook?.[1]({ ...emptyBacklogFilter(), query: 'вход' }));

    expect(router.state.location.search).toBe(`?issue=TKT-1&q=${encodeURIComponent('вход')}`);
    expect(hook?.[0].query).toBe('вход');
    expect(router.state.historyAction).toBe('REPLACE');
  });
});
