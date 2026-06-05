import { describe, expect, it } from "vitest";
import { customers, metrics } from "./data";

describe("dashboard fixture data", () => {
  it("keeps enough customers to exercise table layout", () => {
    expect(customers.length).toBeGreaterThanOrEqual(4);
    expect(customers.some((customer) => customer.name.length > 30)).toBe(true);
  });

  it("keeps status metric coverage", () => {
    expect(metrics.map((metric) => metric.status)).toContain("warn");
    expect(metrics.map((metric) => metric.status)).toContain("ok");
  });
});
