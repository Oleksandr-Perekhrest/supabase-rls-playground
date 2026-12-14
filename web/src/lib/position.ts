// Card/column ordering: positions are floats, and a drop takes the midpoint of its neighbours.

export function positionBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return 1
  if (before === null) return (after as number) - 1
  if (after === null) return before + 1
  return before + (after - before) / 2
}

/**
 * `siblings`: the target column's positions sorted ascending, excluding the moved card.
 * `index`: the drop index within that list (clamped to its bounds).
 */
export function positionForDrop(siblings: number[], index: number): number {
  const i = Math.min(Math.max(index, 0), siblings.length)
  return positionBetween(siblings[i - 1] ?? null, siblings[i] ?? null)
}
