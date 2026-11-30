import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DIAGRAM_LIMITS } from "@dumb-diagrams/runtime/core";

import { FAVORITE_KEY, readIds, RECENT_KEY, rememberRecent, toggleFavorite, writeIds } from "./AssetBrowser";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe("AssetBrowser localStorage helpers", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("tracks recent assets in most-recent-first order without duplicates and caps at 24", () => {
    for (let index = 0; index < 30; index++) {
      rememberRecent(`aws.service-${index}`);
    }
    const recents = readIds(RECENT_KEY);
    expect(recents).toHaveLength(24);
    expect(recents[0]).toBe("aws.service-29");

    rememberRecent("aws.service-20");
    const updated = readIds(RECENT_KEY);
    expect(updated[0]).toBe("aws.service-20");
    expect(updated.filter((id) => id === "aws.service-20")).toHaveLength(1);
  });

  it("toggles favorites on and off and persists them", () => {
    expect(toggleFavorite("aws.aws-lambda")).toEqual(["aws.aws-lambda"]);
    expect(toggleFavorite("aws.dynamodb")).toEqual(["aws.dynamodb", "aws.aws-lambda"]);
    expect(readIds(FAVORITE_KEY)).toEqual(["aws.dynamodb", "aws.aws-lambda"]);
    expect(toggleFavorite("aws.aws-lambda")).toEqual(["aws.dynamodb"]);
    expect(readIds(FAVORITE_KEY)).toEqual(["aws.dynamodb"]);
  });

  it("filters non-string and oversized entries and tolerates corrupt or throwing storage", () => {
    localStorage.setItem(
      FAVORITE_KEY,
      JSON.stringify(["aws.s3", 42, null, "x".repeat(DIAGRAM_LIMITS.idCharacters + 1), "aws.sqs"]),
    );
    expect(readIds(FAVORITE_KEY)).toEqual(["aws.s3", "aws.sqs"]);

    localStorage.setItem(FAVORITE_KEY, "{broken-json");
    expect(readIds(FAVORITE_KEY)).toEqual([]);

    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    });
    expect(readIds(FAVORITE_KEY)).toEqual([]);
    expect(() => writeIds(FAVORITE_KEY, ["aws.s3"])).not.toThrow();
  });
});
