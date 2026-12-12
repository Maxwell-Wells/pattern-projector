import {
  GLOSSARY_TERM_IDS,
  GlossaryEntry,
  parseAliases,
  searchGlossary,
} from "@/_lib/glossary";
import en from "../../messages/en.json";

const entries: GlossaryEntry[] = [
  { id: "selvage", term: "Selvage", definition: "The finished edge.", aliases: ["selvedge"] },
  { id: "bias", term: "Bias", definition: "The diagonal at 45 degrees to the selvage.", aliases: [] },
  { id: "nap", term: "Nap", definition: "Pile direction.", aliases: [] },
] as any;

test("search ranks terms and aliases above definitions", () => {
  expect(searchGlossary(entries, "selvage").map((e) => e.id)).toEqual(["selvage", "bias"]);
  expect(searchGlossary(entries, "selvedge")[0].id).toBe("selvage");
  expect(searchGlossary(entries, "zzz")).toEqual([]);
  expect(searchGlossary(entries, "")).toHaveLength(3);
});

test("parseAliases", () => {
  expect(parseAliases("a, b ,,c")).toEqual(["a", "b", "c"]);
  expect(parseAliases(undefined)).toEqual([]);
});

test("every glossary id has English text and there are about 40", () => {
  const terms = (en as any).Glossary.terms;
  for (const id of GLOSSARY_TERM_IDS) {
    expect(terms[id]?.term).toBeTruthy();
    expect(terms[id]?.definition).toBeTruthy();
  }
  expect(GLOSSARY_TERM_IDS.length).toBeGreaterThanOrEqual(40);
});
