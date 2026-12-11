import { describe, expect, it } from "vitest";
import { brandVariables } from "../src/lib/brandTheme";

describe("brandVariables", () => {
  it("uses the client's colour as the primary colour", () => {
    expect(brandVariables("#ff0000", "light")["--primary"]).toBe("0 100% 50%");
    expect(brandVariables("#0000ff", "light")["--primary"]).toBe("240 100% 50%");
  });

  it("keeps a black brand black on the light theme, with white text", () => {
    const vars = brandVariables("#111111", "light");
    expect(vars["--primary"]).toBe("0 0% 7%");
    expect(vars["--primary-foreground"]).toBe("0 0% 100%");
    expect(vars["--background"]).toBe("0 0% 92%");
  });

  it("lightens a black brand on the dark theme so it stays visible", () => {
    const vars = brandVariables("#111111", "dark");
    expect(vars["--primary"]).toBe("0 0% 55%");
  });

  it("darkens a very pale brand on the light theme", () => {
    expect(brandVariables("#fff8b0", "light")["--primary"]).toMatch(/ 60%$/);
  });
});
