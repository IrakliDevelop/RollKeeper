// Shared by the weapon, magic item and armor slices of the character store.
export function reorderEquipmentById<
  T extends { id: string; updatedAt?: string },
>(items: T[], sourceId: string, destinationId: string): T[] | null {
  if (sourceId === destinationId) return null;
  const sourceIndex = items.findIndex(item => item.id === sourceId);
  const destinationIndex = items.findIndex(item => item.id === destinationId);
  if (sourceIndex < 0 || destinationIndex < 0) return null;

  const reordered = [...items];
  const [moved] = reordered.splice(sourceIndex, 1);
  reordered.splice(destinationIndex, 0, moved);
  const updatedAt = new Date().toISOString();
  return reordered.map(item => ({ ...item, updatedAt }));
}
