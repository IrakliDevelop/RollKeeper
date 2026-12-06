export interface PlannerGrid {
  shape: 'square' | 'hex';
  cellsAcross: number;
  feetPerCell: number;
  visible: boolean;
}

export type GridDraft = Omit<PlannerGrid, 'feetPerCell'> & {
  feetPerCell?: number;
};

export const MAX_CELLS_ACROSS = 100;

export function isPlannerGrid(value: unknown): value is PlannerGrid {
  if (!value || typeof value !== 'object') return false;
  const grid = value as Partial<PlannerGrid>;
  return (
    (grid.shape === 'square' || grid.shape === 'hex') &&
    typeof grid.cellsAcross === 'number' &&
    Number.isInteger(grid.cellsAcross) &&
    grid.cellsAcross >= 1 &&
    grid.cellsAcross <= MAX_CELLS_ACROSS &&
    typeof grid.feetPerCell === 'number' &&
    Number.isFinite(grid.feetPerCell) &&
    grid.feetPerCell > 0 &&
    typeof grid.visible === 'boolean'
  );
}

// For point-up hexes the flat-to-flat width also equals the distance
// between centers of any two neighboring cells.
export function cellWidth(imageWidth: number, cellsAcross: number) {
  return imageWidth / cellsAcross;
}

export function gridScale(grid: PlannerGrid, imageWidth: number) {
  return grid.feetPerCell / cellWidth(imageWidth, grid.cellsAcross);
}
