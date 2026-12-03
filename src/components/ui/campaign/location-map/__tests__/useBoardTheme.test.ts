import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

import { useBoardTheme } from '../useBoardTheme';

const root = document.documentElement;

afterEach(() => {
  root.removeAttribute('data-theme');
  root.style.removeProperty('--surface');
});

describe('useBoardTheme', () => {
  it('is the light board on the paper theme, keeping a canvas pattern colour', () => {
    expect(renderHook(() => useBoardTheme()).result.current).toBe('light');
    expect(renderHook(() => useBoardTheme('#cbd5e1')).result.current).toEqual({
      base: 'light',
      tokens: { pattern: '#cbd5e1' },
    });
  });

  it('paints a dark board in the applied surface colour for dark app themes', () => {
    root.setAttribute('data-theme', 'blue');
    root.style.setProperty('--surface', '#0f172a');
    expect(renderHook(() => useBoardTheme('#cbd5e1')).result.current).toEqual({
      base: 'dark',
      tokens: { board: '#0f172a' },
    });
  });

  it('follows the theme toggle and keeps one object between renders', async () => {
    const { result, rerender } = renderHook(() => useBoardTheme());
    expect(result.current).toBe('light');

    root.style.setProperty('--surface', '#111915');
    act(() => root.setAttribute('data-theme', 'dark'));
    await waitFor(() =>
      expect(result.current).toEqual({
        base: 'dark',
        tokens: { board: '#111915' },
      })
    );
    const dark = result.current;
    rerender();
    expect(result.current).toBe(dark);

    act(() => root.removeAttribute('data-theme'));
    await waitFor(() => expect(result.current).toBe('light'));
  });
});
