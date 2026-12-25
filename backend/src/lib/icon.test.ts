import { describe, expect, it } from "vitest";
import { iconSchema, restoredIconSchema } from "./icon";

describe("icons", () => {
  it("accept emoji and older names, refuse names every object inherits", () => {
    for (const ok of ["🚗", "home", "gamepad-2"]) expect(iconSchema.safeParse(ok).success).toBe(true);
    for (const bad of ["constructor", "__proto__", "valueOf"]) expect(iconSchema.safeParse(bad).success).toBe(false);
  });
  it("a backup with such an icon is still restored, without it", () => {
    expect(restoredIconSchema.parse("constructor")).toBeNull();
    expect(restoredIconSchema.parse("🚗")).toBe("🚗");
    expect(restoredIconSchema.parse(null)).toBeNull();
  });
});
