/** Return the status of the complete command search, retaining successful output
 * even if another argument is absent. Each runtime supplies its own path lookup. */
export async function whichCommand(names: readonly string[], locate: (name: string) => Promise<number>): Promise<number> {
  let status = 0;
  for (const name of names) {
    if (await locate(name) !== 0) status = 1;
  }
  return status;
}
