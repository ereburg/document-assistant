export const axeLimit = 700_000;

/** @param {readonly string[]} ids */
export function chunkLimit(ids) {
  // Only the standalone accessibility engine gets an exception.
  return ids.length === 1 && /[/\\]node_modules[/\\]axe-core[/\\]axe\.js$/.test(ids[0]) ? axeLimit : 500_000;
}
