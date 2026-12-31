import type { CanvasElement } from '@fieldnotes/core';

export const PLAYER_TOKEN_KIND = 'player';

/**
 * Single source of truth for the combatant token kind. Lives here (not
 * dm-vtt) for the same reason TOKEN_ELEMENT_INDEX lives in tokenSnap.ts:
 * location-map must not import from dm-vtt, so dm-vtt/combatantToken.ts
 * re-exports this value instead of defining its own.
 */
export const COMBATANT_TOKEN_KIND = 'combatant';

export interface MovableTokenIdentity {
  /** entityId for combatants, characterId for player tokens. */
  key: string;
  kind: 'combatant' | 'player';
}

/**
 * The one rule for "is this element a movable token, and whose": mirrors
 * token-overlay's decorationKey but returns the kind too, so movement can
 * route ownership (players move only their own player token) and speed
 * lookup (combatant → stat block, player → character sheet).
 */
export function movableTokenIdentity(
  el: CanvasElement
): MovableTokenIdentity | null {
  const rec = el as Partial<{
    tokenKind: unknown;
    entityId: unknown;
    characterId: unknown;
  }>;
  if (
    rec.tokenKind === COMBATANT_TOKEN_KIND &&
    typeof rec.entityId === 'string' &&
    rec.entityId !== ''
  ) {
    return { key: rec.entityId, kind: 'combatant' };
  }
  if (
    rec.tokenKind === PLAYER_TOKEN_KIND &&
    typeof rec.characterId === 'string' &&
    rec.characterId !== ''
  ) {
    return { key: rec.characterId, kind: 'player' };
  }
  return null;
}

/** Character behind a self-placed token or a party token placed by the DM. */
export function playerTokenCharacterId(
  el: Readonly<CanvasElement>
): string | undefined {
  const { tokenKind, characterId } = el as Partial<{
    tokenKind: unknown;
    characterId: unknown;
  }>;
  if (
    (tokenKind === PLAYER_TOKEN_KIND ||
      (tokenKind === COMBATANT_TOKEN_KIND && movableTokenIdentity(el))) &&
    typeof characterId === 'string' &&
    characterId
  )
    return characterId;
  return undefined;
}

/**
 * Whether the player surface may delete this element locally. Combatant
 * tokens (including party tokens the DM placed on the player's layer) stay
 * the DM's: the relay rejects a player's remove, so deleting one would only
 * flicker it away and leave a dead entry in the player's undo history.
 */
export function playerCanRemove(el: Readonly<CanvasElement>): boolean {
  return (el as { tokenKind?: unknown }).tokenKind !== COMBATANT_TOKEN_KIND;
}
