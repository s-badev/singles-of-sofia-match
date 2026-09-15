import type { ScoreBps } from "./types";

export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

export function clampScore(value: number): ScoreBps {
  return Math.max(0, Math.min(10_000, roundHalfUp(value)));
}

export function canonicalizeToken(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase("en-US")
    .normalize("NFKC")
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_");
}

/** ECMAScript code-unit ordering; stable across host locales and ICU versions. */
export function compareCanonicalStrings(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function canonicalizeForJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeForJson(item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .sort(([left], [right]) => compareCanonicalStrings(left, right))
        .map(([key, item]) => [key, canonicalizeForJson(item)]),
    );
  }

  return value;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(canonicalizeForJson(value));
}

/** Deterministic metadata checksum; it is not intended for cryptographic use. */
export function stableHash(value: unknown): string {
  const input = stableStringify(value);
  let hash = 0x811c9dc5;

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function deepFreeze<T>(value: T): Readonly<T> {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
  }

  return value;
}

export function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values)].sort(compareCanonicalStrings);
}

export function isIntegerInRange(
  value: unknown,
  minimum: number,
  maximum: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= minimum &&
    value <= maximum
  );
}
