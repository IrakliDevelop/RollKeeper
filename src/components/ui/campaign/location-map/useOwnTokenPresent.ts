'use client';

import { useCallback } from 'react';

import { useElements } from '@fieldnotes/react';

import { playerTokenCharacterId } from './tokenIdentity';

import type { CanvasElement } from '@fieldnotes/core';

export function isOwnPlayerToken(
  el: CanvasElement,
  characterId: string
): boolean {
  return playerTokenCharacterId(el) === characterId;
}

function isEqual(a: boolean, b: boolean): boolean {
  return a === b;
}

/**
 * True once the player has placed their own (stamped) token on the map.
 * Tokens placed before the ownership-stamping feature shipped lack the
 * stamp — this returns false for those, so the "place your token" hint
 * keeps pulsing until the player places a fresh (stamped) one.
 */
export function useOwnTokenPresent(characterId: string): boolean {
  const selectHasOwnToken = useCallback(
    (elements: CanvasElement[]) =>
      elements.some(el => isOwnPlayerToken(el, characterId)),
    [characterId]
  );
  return useElements(selectHasOwnToken, isEqual);
}
