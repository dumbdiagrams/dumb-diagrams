/** An element id as a diagnostic mentions it, with the words in front of it. */
const MENTION =
  /(?<=\b(?:edges?|resources?|connector|boundary label|icon of|obstacle of|label of|on icon) )([\w.-]+)( and )?/gi;

/** Rewrites a diagnostic that names elements by id so it uses the names lists show. */
export function readableIssue(message: string, names: ReadonlyMap<string, string>): string {
  let paired = false;
  const quote = (id: string) => `“${names.get(id)}”`;
  const named = message.replace(MENTION, (whole, id: string, and?: string) => {
    if (!names.has(id)) return whole;
    paired ||= Boolean(and);
    return `${quote(id)}${and ?? ""}`;
  });
  // "Edges a and b": the second id follows only the first.
  const both = paired ? named.replace(/(?<=” and )([\w.-]+)/g, (id) => (names.has(id) ? quote(id) : id)) : named;
  return both.replace(/\b(e)dge(s?) (?=“)/gi, (_, e: string, s: string) => `${e === "E" ? "C" : "c"}onnector${s} `);
}
