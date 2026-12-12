import { describe, expect, it } from "vitest";
import { freq, level, signed } from "./format";

describe("format", () => {
  it("prints a true minus and a plus", () => {
    expect(signed(-2.34)).toBe("−2.3");
    expect(signed(2.36)).toBe("+2.4");
    expect(signed(0.04)).toBe("0.0");
  });
  it("prints levels with a floor", () => {
    expect(level(-7.04)).toBe("−7.0");
    expect(level(-80)).toBe("—");
    expect(level(Number.NEGATIVE_INFINITY)).toBe("—");
  });
  it("prints frequencies the way the panel labels them", () => {
    expect(freq(250)).toBe("250");
    expect(freq(1500)).toBe("1.5k");
    expect(freq(10000)).toBe("10k");
    expect(freq(20000)).toBe("20k");
  });
});
