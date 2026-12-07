import { StringStream } from "@codemirror/language";
import { describe, expect, it } from "vitest";

import { dgmStreamParser } from "./dgm-language";

function tokens(line: string): Array<[string, string | null]> {
  const state = dgmStreamParser.startState!(2);
  const stream = new StringStream(line, 2, 2);
  const result: Array<[string, string | null]> = [];
  while (!stream.eol()) {
    const type = dgmStreamParser.token(stream, state);
    if (stream.current()) result.push([stream.current(), type]);
    stream.start = stream.pos;
  }
  return result.filter(([text]) => text.trim());
}

describe("dgm syntax tokens", () => {
  it("colours a declaration by role", () => {
    expect(tokens('aws.api-gateway api "Upload API" {}')).toEqual([
      ["aws.api-gateway", "typeName"],
      ["api", "def"],
      ['"Upload API"', "string"],
      ["{", "bracket"],
      ["}", "bracket"],
    ]);
  });

  it("separates keywords, enum values and numbers", () => {
    expect(tokens("flow lr")).toEqual([
      ["flow", "keyword"],
      ["lr", "atom"],
    ]);
    expect(tokens("size 14")).toEqual([
      ["size", "keyword"],
      ["14", "number"],
    ]);
  });

  it("marks edges", () => {
    expect(tokens("uploader -> api")).toEqual([
      ["uploader", "variableName"],
      ["->", "operator"],
      ["api", "variableName"],
    ]);
  });

  it("keeps escaped quotes inside a string", () => {
    expect(tokens('label "say \\"hi\\""')).toEqual([
      ["label", "keyword"],
      ['"say \\"hi\\""', "string"],
    ]);
  });
});
