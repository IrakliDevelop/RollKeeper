'use client';

import { useMemo, useSyncExternalStore } from 'react';

import type { Theme } from '@fieldnotes/core';

const LIGHT = 'light';

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  return () => observer.disconnect();
}

/**
 * `'light'`, or `'dark|<surface colour>'`. A string so the external-store
 * snapshot stays referentially stable between theme changes.
 */
function getSnapshot(): string {
  const root = document.documentElement;
  const applied = root.getAttribute('data-theme');
  if (!applied || applied === LIGHT) return LIGHT;
  // Every non-paper app theme (dark, blue) is a dark board. Read the page
  // surface the app actually applied so the board matches the felt around it.
  const surface = getComputedStyle(root).getPropertyValue('--surface').trim();
  return `dark|${surface}`;
}

const getServerSnapshot = (): string => LIGHT;

/**
 * The Field Notes board theme that follows the app's theme toggle
 * (`<html data-theme>`). On a dark app theme the board is painted with the
 * app's own `--surface` colour and core lightens dark ink so it stays
 * readable; stored element colours never change. Pass the result to the
 * canvas `theme` prop — it is memoised, as that prop requires.
 *
 * `lightPattern` keeps a canvas's own background dot colour on the paper
 * theme; dark boards use core's dark pattern colour.
 */
export function useBoardTheme(lightPattern?: string): Theme {
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );
  return useMemo<Theme>(() => {
    if (snapshot === LIGHT) {
      return lightPattern
        ? { base: 'light', tokens: { pattern: lightPattern } }
        : 'light';
    }
    const surface = snapshot.slice('dark|'.length);
    return surface ? { base: 'dark', tokens: { board: surface } } : 'dark';
  }, [snapshot, lightPattern]);
}
