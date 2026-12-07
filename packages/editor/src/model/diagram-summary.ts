import { parseDgmResult } from "@dumb-diagrams/runtime/dsl";

import { displayNames } from "./display-names";

const NAMES_SHOWN = 3;
const counted = (count: number, one: string, many: string) => (count ? `${count} ${count === 1 ? one : many}` : "");

/** One line saying what a closed diagram holds, so entries with the same title can be told apart. */
export function diagramSummary(source: string): string {
  const parsed = parseDgmResult(source);
  if (parsed.isErr()) return "Unfinished source";
  const doc = parsed.value;
  const counts = [
    counted(doc.resources.length, "item", "items"),
    counted(doc.groups.length, "boundary", "boundaries"),
    counted(doc.edges.length, "connector", "connectors"),
    counted(doc.annotations.length, "note", "notes"),
  ].filter(Boolean);
  if (!counts.length) return "Empty canvas";
  const names = displayNames(doc);
  const listed = [...doc.resources, ...doc.groups, ...doc.annotations].map(({ id }) => names.get(id) ?? id);
  const more = listed.length > NAMES_SHOWN ? ", …" : "";
  return `${counts.join(", ")}: ${listed.slice(0, NAMES_SHOWN).join(", ")}${more}`;
}
