import {
  movementRecordId,
  movementRecordTypeDefinition,
} from '@fieldnotes/vtt';
import type { MovementTracker } from '@fieldnotes/vtt';
import type { Viewport } from '@fieldnotes/core';

interface Point {
  x: number;
  y: number;
}
interface TurnStart {
  epoch: string;
  position: Point;
}

const turnStarts = new WeakMap<Viewport, Map<string, TurnStart>>();

function startsFor(viewport: Viewport): Map<string, TurnStart> {
  let starts = turnStarts.get(viewport);
  if (!starts) {
    starts = new Map();
    turnStarts.set(viewport, starts);
  }
  return starts;
}

function movementRecord(viewport: Viewport, id: string) {
  const stored = viewport.store.getById(movementRecordId(id));
  if (
    stored?.type !== 'extension' ||
    stored.extensionType !== movementRecordTypeDefinition.type ||
    !movementRecordTypeDefinition.validateData(stored.data)
  )
    return null;
  const record = movementRecordTypeDefinition.unwrap(stored);
  return record.targetId === id ? record : null;
}

/** Top-left position for the first trail point of this epoch's record (centres are stored). */
function trailStart(viewport: Viewport, id: string, epoch: string) {
  const record = movementRecord(viewport, id);
  const target = viewport.store.getById(id);
  const first = record?.epoch === epoch ? record.trail[0]?.[0] : undefined;
  if (!first || !target || !('size' in target) || !target.size) return null;
  return {
    x: first.x - target.size.w / 2,
    y: first.y - target.size.h / 2,
  };
}

/**
 * Remembers where `id` stands when it is first tracked for `epoch`. A later
 * call for the same epoch (a remote or local move) keeps the first capture.
 * When this client joins mid-turn (a record for the epoch already exists),
 * nothing is captured and the trail's first point is used instead.
 */
export function noteTurnStart(
  viewport: Viewport,
  id: string,
  epoch: string
): void {
  const starts = startsFor(viewport);
  if (starts.get(id)?.epoch === epoch) return;
  const target = viewport.store.getById(id);
  if (!target) return;
  const record = movementRecord(viewport, id);
  if (record?.epoch === epoch) {
    starts.delete(id);
    return;
  }
  starts.set(id, { epoch, position: { ...target.position } });
}

/** Where `id` stood at the start of `epoch`, or null when it is not known. */
export function turnStartPosition(
  viewport: Viewport,
  id: string,
  epoch: string
): Point | null {
  const captured = turnStarts.get(viewport)?.get(id);
  if (captured?.epoch === epoch) return captured.position;
  return trailStart(viewport, id, epoch);
}

/** Moves `id` back to its turn start and zeroes its movement as one undo step. */
export function returnToTurnStart(
  viewport: Viewport,
  tracker: MovementTracker,
  id: string,
  epoch: string
): boolean {
  const origin = turnStartPosition(viewport, id, epoch);
  const target = viewport.store.getById(id);
  if (!origin || !target) return false;
  viewport.transaction(() => {
    if (target.position.x !== origin.x || target.position.y !== origin.y)
      viewport.store.update(id, { position: { ...origin } });
    tracker.reset(id);
  });
  return true;
}
