/**
 * Tells apart entries that would read the same: the first keeps its name, later ones are numbered.
 * Entries are [name, detail]; a different detail (such as the file name) already tells them apart.
 */
export function numberDuplicates(entries: ReadonlyArray<readonly [name: string, detail: string]>): string[] {
  const seen = new Map<string, number>();
  return entries.map(([name, detail]) => {
    const key = JSON.stringify([name, detail]);
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return count === 1 ? name : `${name} (${count})`;
  });
}
