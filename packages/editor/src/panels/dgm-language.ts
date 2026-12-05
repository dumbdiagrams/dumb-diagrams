import { HighlightStyle, StreamLanguage, type StreamParser, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { DGM_KEYWORDS } from "@dumb-diagrams/runtime/dsl";

const KEYWORDS: ReadonlySet<string> = new Set(Object.values(DGM_KEYWORDS).flat());
/** Keywords whose value is one of a fixed set of words (`flow lr`, `style dashed`). */
const ENUM_KEYWORDS: ReadonlySet<string> = new Set([
  "grammar",
  "flow",
  "label-position",
  "style",
  "color",
  "fill",
  "role",
  "kind",
  "mode",
  "font",
  "align",
]);

type State = { next: "none" | "enum" | "name" };

/** Tokens for the `.dgm` source format; the token names map onto the highlight tags below. */
export const dgmStreamParser: StreamParser<State> = {
  name: "dgm",
  startState: () => ({ next: "none" }),
  token(stream, state) {
    if (stream.eatSpace()) return null;
    const next = state.next;
    state.next = "none";
    const ch = stream.peek();
    if (ch === '"') {
      stream.next();
      while (!stream.eol()) {
        const current = stream.next();
        if (current === "\\") stream.next();
        else if (current === '"') break;
      }
      return "string";
    }
    if (stream.match("->")) return "operator";
    if (ch === "{" || ch === "}") {
      stream.next();
      return "bracket";
    }
    if (stream.match(/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)) return "number";
    if (stream.match(/^[a-zA-Z_./-][a-zA-Z0-9_./-]*/)) {
      const word = stream.current();
      if (next === "enum") return "atom";
      if (next === "name") return "def";
      if (KEYWORDS.has(word) && !word.includes(".")) {
        if (ENUM_KEYWORDS.has(word)) state.next = "enum";
        return "keyword";
      }
      // `aws.lambda handler "Label"`: a provider type, then the id it declares.
      if (word.includes(".")) {
        state.next = "name";
        return "typeName";
      }
      return "variableName";
    }
    stream.next();
    return null;
  },
  tokenTable: {
    def: tags.definition(tags.variableName),
  },
  languageData: { closeBrackets: { brackets: ['"', "{"] } },
};

export const dgmLanguage = StreamLanguage.define(dgmStreamParser);

/** Atom One Light, the light counterpart of the dark theme's built-in One Dark colours. */
export const lightHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: "#a626a4" },
  { tag: tags.string, color: "#2f7a3b" },
  { tag: tags.number, color: "#986801" },
  { tag: tags.atom, color: "#986801" },
  { tag: tags.typeName, color: "#b07d00" },
  { tag: tags.definition(tags.variableName), color: "#c7392d" },
  { tag: tags.variableName, color: "#c7392d" },
  { tag: tags.operator, color: "#0a7ea4" },
  { tag: tags.bracket, color: "#6b7280" },
]);

export const dgmLightHighlighting = syntaxHighlighting(lightHighlightStyle);
