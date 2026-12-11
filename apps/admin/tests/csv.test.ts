import { describe, expect, it } from "vitest";
import { toCsv } from "../src/lib/csv";

describe("toCsv", () => {
  it("quotes cells and neutralises formulas", () => {
    expect(toCsv([{ name: '=HYPERLINK("x")', amount: -5, note: null }]))
      .toBe('﻿"name","amount","note"\r\n"\'=HYPERLINK(""x"")","-5",""');
  });

  it("is empty for no rows", () => {
    expect(toCsv([])).toBe("");
  });
});
