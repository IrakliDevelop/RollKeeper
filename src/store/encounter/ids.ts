// Id generators and the d20 roll used by the encounter store.

export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

/** A cross-device stable identity, so cloud documents keep one legacy ID. */
export function generateEncounterId(): string {
  return crypto.randomUUID();
}

export function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
}
