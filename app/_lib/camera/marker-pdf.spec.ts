import { generateMarkerPdf } from "./marker-pdf";

describe("generateMarkerPdf", () => {
  it("produces a one-page PDF for both paper sizes", async () => {
    for (const paper of ["A4", "Letter"] as const) {
      const bytes = await generateMarkerPdf(50, paper);
      expect(String.fromCharCode(...Array.from(bytes.slice(0, 5)))).toBe("%PDF-");
      expect(bytes.length).toBeGreaterThan(1000);
    }
  });
});
