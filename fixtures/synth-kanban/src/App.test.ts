import { describe, expect, it } from "vitest";
import { columns, filters } from "./data";

describe("kanban fixture data", () => {
  it("keeps three lanes for board layout checks", () => {
    expect(columns).toHaveLength(3);
    expect(columns.every((column) => column.cards.length >= 3)).toBe(true);
  });

  it("keeps a default all filter", () => {
    expect(filters[0]).toBe("All");
  });
});
