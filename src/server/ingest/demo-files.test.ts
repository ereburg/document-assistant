import { describe, expect, it } from "vitest";
import { demoFiles } from "./demo-files";

describe("demoFiles", () => {
  it("bundles the five clinic documents", () => {
    expect(demoFiles.map((file) => file.name)).toEqual([
      "pamyatka-severnaya.docx",
      "podgotovka-k-issledovaniyam.md",
      "pravila-kliniki-severnaya.md",
      "tarify-kliniki-severnaya.md",
      "tarify-severnaya.pdf",
    ]);
  });
});
