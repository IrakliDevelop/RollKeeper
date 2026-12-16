import { renderHook } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { useFollowMap } from '../useFollowMap';

it('follows A to B and back to A without dropping the character or adding history entries', () => {
  const original = location.href;
  const path = '/player/campaign/ABC/battlemap/';
  const query = '?character=mira#table';
  const refresh = vi.fn();
  history.replaceState(null, '', path + 'a' + query);
  const length = history.length;
  const view = renderHook(
    (id: string) => useFollowMap('ABC', id, true, refresh),
    { initialProps: 'a' }
  );
  try {
    view.rerender('b');
    expect(location.pathname).toBe(path + 'b');
    view.rerender('a');
    expect(location.pathname + location.search + location.hash).toBe(
      path + 'a' + query
    );
    expect(history.length).toBe(length);
  } finally {
    view.unmount();
    history.replaceState(null, '', original);
  }
});
