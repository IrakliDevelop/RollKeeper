/**
 * Repairs a saved canvas state the Field Notes SDK wrote but will not read
 * back, before it reaches `viewport.loadJSON`.
 *
 * Movement records are added to the element store with `version: 0` — by the
 * SDK's own placement path (`createMovementRecord`, used by Teleport) and, in
 * the past, by `recordMovementPath`. The store accepts that and `exportJSON`
 * saves it, but `loadJSON` rejects any element whose version is not a positive
 * integer, so the whole saved map would fail to load. An element version only
 * orders edits, so stamping the first one as 1 loses nothing.
 *
 * Anything else — an unparseable string, a state with nothing to repair — is
 * returned unchanged, so `loadJSON` reports it exactly as before.
 */
export function repairCanvasStateForLoad(json: string): string {
  let state: unknown;
  try {
    state = JSON.parse(json);
  } catch {
    return json;
  }
  if (!isRecord(state) || !Array.isArray(state.elements)) return json;

  let repaired = false;
  const elements = state.elements.map((element: unknown) => {
    if (!isRecord(element) || element.version !== 0) return element;
    repaired = true;
    return { ...element, version: 1 };
  });
  return repaired ? JSON.stringify({ ...state, elements }) : json;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
