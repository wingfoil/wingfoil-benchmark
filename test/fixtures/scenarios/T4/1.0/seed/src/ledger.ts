export interface Entry {
  readonly amount: number;
}

export function balance(entries: readonly Entry[]): number {
  return entries.reduce((sum, entry) => sum + entry.amount, 0);
}
