import { isDeepStrictEqual } from 'node:util';
import type {
  Authenticate,
  Authorize,
  AuthorizeLayer,
  CanRead,
  CanReadLayer,
  OwnedElement,
  ResolvePresenceAudience,
} from '@fieldnotes/sync-server';
import type { FogAuthorizationContext } from '@fieldnotes/vtt/server';
import { verifyBattleMapToken } from './token.js';

export const DM_AUDIENCE = 'dm';
/** Mirrors `PLAYER_TOKEN_KIND` in the app's `PlayerTokenTool.ts`. */
export const PLAYER_TOKEN_KIND = 'player';
const COMBATANT_TOKEN_KIND = 'combatant';

type TokenIdentity = { tokenKind?: unknown; characterId?: unknown };

function tokenIdentity(element?: OwnedElement): TokenIdentity | undefined {
  return element as (OwnedElement & TokenIdentity) | undefined;
}

const movementKeys = new Set(['position', 'version', 'editor', 'ownerId']);
function identityFields(element: OwnedElement) {
  return Object.fromEntries(
    Object.entries(element).filter(([key]) => !movementKeys.has(key))
  );
}

function canUpdateToken(
  element: OwnedElement,
  currentElement: OwnedElement | undefined,
  userId: string | undefined
) {
  // The hub stamps ownerId with the creator, including when the DM
  // places a party token. Its stored characterId grants position edits
  // to that player while the DM keeps control of the token's identity.
  const currentToken = tokenIdentity(currentElement);
  const nextToken = tokenIdentity(element);
  if (currentToken?.tokenKind === COMBATANT_TOKEN_KIND) {
    return (
      currentElement !== undefined &&
      !!userId &&
      currentToken.characterId === userId &&
      isDeepStrictEqual(identityFields(element), identityFields(currentElement))
    );
  }
  if (nextToken?.tokenKind === COMBATANT_TOKEN_KIND) return false;
  if (currentElement === undefined) return true; // creating their own element
  return currentElement.ownerId === userId;
}

/**
 * The whole security model of the live battle map lives in these hooks.
 * They run on the relay; clients never see elements canRead filters out.
 * Layer definitions are presentation-only (never element bytes), so
 * authorizeLayer guards edit ownership, not privacy.
 */
export function makePolicies(secret: string): {
  authenticate: Authenticate;
  authorize: Authorize;
  authorizeFog: (context: FogAuthorizationContext) => boolean;
  authorizeLayer: AuthorizeLayer;
  canRead: CanRead;
  canReadFog: (viewer: { role?: string }) => boolean;
  canReadLayer: CanReadLayer;
  seesUnderFog: (
    viewer: { role?: string; userId?: string },
    element: { ownerId?: unknown; tokenKind?: unknown; characterId?: unknown }
  ) => boolean;
  resolvePresenceAudience: ResolvePresenceAudience;
} {
  const authenticate: Authenticate = ({ req, room }) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '', 'http://relay');
    } catch {
      return null;
    }
    const token = url.searchParams.get('token');
    if (!token) return null;
    const payload = verifyBattleMapToken(token, secret);
    if (!payload || payload.room !== room) return null;
    return { userId: payload.userId, role: payload.role };
  };

  const authorize: Authorize = ({ role, userId, op, currentElement }) => {
    if (role === 'dm') return true;
    if (role !== 'player') return false; // display and anything unexpected: read-only
    if (op.kind === 'clear') return false;
    // A DM-hidden element is untouchable by players regardless of ownership:
    // otherwise a player could reveal (upsert without the audience field,
    // which overwrites it) or delete content the DM has hidden.
    const hidden = currentElement?.audience === DM_AUDIENCE;
    if (op.kind === 'upsert') {
      if (hidden) return false;
      const element = op.element as OwnedElement;
      if (element.audience === DM_AUDIENCE) return false; // cannot forge hidden content
      return canUpdateToken(element, currentElement, userId);
    }
    if (op.kind === 'remove') {
      if (hidden) return false;
      return (
        currentElement !== undefined &&
        tokenIdentity(currentElement)?.tokenKind !== COMBATANT_TOKEN_KIND &&
        currentElement.ownerId === userId
      );
    }
    // The hub only invokes authorize for upsert/remove/clear
    // (request-snapshot and presence are handled before it is called —
    // verified in @fieldnotes/sync-server dist). Fail closed so any future
    // mutating op kind is denied for players until explicitly allowed.
    return false;
  };

  const canRead: CanRead = ({ role, audience }) =>
    audience !== DM_AUDIENCE || role === 'dm';

  // The DM owns the scene; a player may only define/edit their own
  // player-<characterId> layer; the display is read-only. A denied edit is
  // answered by the hub with an authoritative correction to the sender.
  const authorizeLayer: AuthorizeLayer = ({ role, userId, op }) => {
    if (role === 'dm') return true;
    if (role !== 'player') return false;
    const layerId = op.kind === 'layer-upsert' ? op.layer.id : op.id;
    return userId !== undefined && layerId === `player-${userId}`;
  };

  // sync-server 0.31 checks presence against `canRead` and requires these two
  // hooks next to it. Presence (cursors, laser, ping, measure, movement
  // previews, camera focus) stays room-visible: it resolves to no audience,
  // which `canRead` admits for every role.
  const resolvePresenceAudience: ResolvePresenceAudience = () => undefined;

  // Layer definitions are presentation-only (never element bytes), so every
  // room member receives all of them.
  const canReadLayer: CanReadLayer = () => true;

  const authorizeFog = ({ role, userId }: FogAuthorizationContext) =>
    role === 'dm' && typeof userId === 'string' && userId.length > 0;

  // Only authenticated RollKeeper battle-map roles receive fog state, in the
  // snapshot and in live fog ops alike.
  const canReadFog = ({ role }: { role?: string }) =>
    role === 'dm' || role === 'player' || role === 'display';

  // The relay withholds an element that lies fully under fog (vtt 0.20) unless
  // this returns true. The DM sees everything. A player still receives what
  // is theirs — elements they created, and their own character's token even
  // when the DM placed it — so their token never vanishes from their own map.
  // Everyone else's elements, and everything for the display, arrive only
  // once the fog over them is revealed.
  const seesUnderFog = (
    viewer: { role?: string; userId?: string },
    element: { ownerId?: unknown; tokenKind?: unknown; characterId?: unknown }
  ): boolean => {
    if (viewer.role === 'dm') return true;
    if (viewer.role !== 'player') return false;
    const { userId } = viewer;
    if (typeof userId !== 'string' || userId.length === 0) return false;
    if (element.ownerId === userId) return true;
    return (
      (element.tokenKind === PLAYER_TOKEN_KIND ||
        element.tokenKind === COMBATANT_TOKEN_KIND) &&
      element.characterId === userId
    );
  };

  return {
    authenticate,
    authorize,
    authorizeFog,
    authorizeLayer,
    canRead,
    canReadFog,
    canReadLayer,
    seesUnderFog,
    resolvePresenceAudience,
  };
}
