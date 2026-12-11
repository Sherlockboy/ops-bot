// Small text helpers for form input.

/** Splits a textarea or comma list into trimmed values. */
export function parseList(value: File | string | null): string[] {
  return String(value ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}
