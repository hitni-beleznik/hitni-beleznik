import { expect, it, vi } from "vitest";
import { href, selectedAssignment } from "../src/ui/routes";

it("keeps context in the fragment without URLSearchParams.size", () => {
  const size = vi.spyOn(URLSearchParams.prototype, "size", "get").mockReturnValue(0);
  try {
    expect(href("/t/student/", { a: "IV & 3", s: "Ђ", d: "2026-12-14", edit: undefined }))
      .toBe("/t/student/#a=IV+%26+3&s=%D0%82&d=2026-12-14");
    expect(href("/t/")).toBe("/t/");
  } finally { size.mockRestore(); }
});

it("requires a choice for multiple assignments and rejects an unknown selection", () => {
  const a = { id: "a" }, b = { id: "b" };
  expect(selectedAssignment([a], null)).toBe(a);
  expect(selectedAssignment([a, b], null)).toBeUndefined();
  expect(selectedAssignment([a, b], "b")).toBe(b);
  expect(selectedAssignment([a], "stale")).toBeUndefined();
});
