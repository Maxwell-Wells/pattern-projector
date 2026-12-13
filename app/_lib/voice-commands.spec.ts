import en from "../../messages/en.json";
import {
  AMBIGUITY_MARGIN,
  blockedWhileLocked,
  levenshtein,
  matchVoiceCommand,
  mergeVocabularies,
  movesProjection,
  nudgeOffset,
  nudgeStepPx,
  normalise,
  parseNumber,
  parseVocabulary,
  parseVoiceSettings,
  getDefaultVoiceSettings,
  similarity,
  MatchOptions,
  RawVocabulary,
} from "./voice-commands";
import { CM, IN } from "./unit";

const vocabulary = parseVocabulary(en.Voice.vocabulary as RawVocabulary);

function match(
  text: string,
  confidence = 0.9,
  options: Partial<MatchOptions> = {},
) {
  return matchVoiceCommand([{ transcript: text, confidence }], {
    vocabulary,
    ...options,
  });
}

function expectCommand(text: string, id: string, extra: object = {}) {
  const r = match(text);
  expect(r.kind).toBe("command");
  if (r.kind === "command") {
    expect(r.command).toMatchObject({ id, ...extra });
  }
}

describe("normalise", () => {
  it("lower cases, strips punctuation and accents", () => {
    expect(normalise("  Next, Piece! ")).toBe("next piece");
    expect(normalise("Café")).toBe("cafe");
  });
  it("keeps decimals", () => {
    expect(normalise("2,5")).toBe("2.5");
  });
});

describe("similarity", () => {
  it("measures edit distance", () => {
    expect(levenshtein("kitten", "sitting")).toBe(3);
    expect(similarity("abc", "abc")).toBe(1);
    expect(similarity("", "")).toBe(1);
  });
});

describe("parseNumber", () => {
  const words = vocabulary.numberWords;
  it("parses digits and words", () => {
    expect(parseNumber(["5"], words)).toBe(5);
    expect(parseNumber(["five"], words)).toBe(5);
    expect(parseNumber(["twenty"], words)).toBe(20);
    expect(parseNumber(["twenty", "one"], words)).toBe(21);
  });
  it("rejects non numbers", () => {
    expect(parseNumber(["banana"], words)).toBeNull();
    expect(parseNumber([], words)).toBeNull();
    expect(parseNumber(["one", "two"], words)).toBeNull();
  });
});

describe("matchVoiceCommand: simple commands", () => {
  it.each([
    ["next", "next"],
    ["Next piece", "next"],
    ["previous", "previous"],
    ["back", "previous"],
    ["go back", "previous"],
    ["mark cut", "markCut"],
    ["done", "markCut"],
    ["rotate", "rotate"],
    ["flip horizontal", "flipHorizontal"],
    ["flip vertical", "flipVertical"],
    ["flip along line", "flipAlongLine"],
    ["center", "recenter"],
    ["invert", "invert"],
    ["lines white", "linesWhite"],
    ["lines green", "linesGreen"],
    ["lines black", "linesBlack"],
    ["grid on", "gridOn"],
    ["grid off", "gridOff"],
    ["magnify", "magnify"],
    ["zoom out", "zoomOut"],
    ["stop listening", "stopListening"],
    ["please next piece", "next"],
  ])("%s", (text, id) => {
    expectCommand(text, id);
  });

  it("tolerates a small recognition error on harmless commands", () => {
    expectCommand("lines whight", "linesWhite");
  });

  it("ignores unrelated speech", () => {
    expect(match("could you pass the scissors").kind).toBe("none");
    expect(match("").kind).toBe("none");
  });
});

describe("matchVoiceCommand: nudge", () => {
  it("defaults to one step", () => {
    expectCommand("nudge left", "nudge", { direction: "left", steps: 1 });
  });
  it("reads digits and number words", () => {
    expectCommand("nudge right 5", "nudge", { direction: "right", steps: 5 });
    expectCommand("nudge up three", "nudge", { direction: "up", steps: 3 });
    expectCommand("move down twenty", "nudge", {
      direction: "down",
      steps: 20,
    });
    expectCommand("nudge left fifteen", "nudge", {
      direction: "left",
      steps: 15,
    });
    expectCommand("nudge left to", "nudge", { direction: "left", steps: 2 });
  });
  it("refuses amounts out of range or unclear and never moves", () => {
    expect(match("nudge left 0").kind).toBe("invalid-amount");
    expect(match("nudge left 99").kind).toBe("invalid-amount");
    expect(match("nudge left banana").kind).toBe("invalid-amount");
    expect(match("nudge left 2.5").kind).toBe("invalid-amount");
  });
  it("needs a clear direction", () => {
    const r = match("nudge");
    expect(r.kind).not.toBe("command");
    expect(match("nudge sideways 3").kind).not.toBe("command");
  });
});

describe("matchVoiceCommand: safety (D#16)", () => {
  it("does not move on a near miss", () => {
    // Too far from "next piece": refused, nothing moves.
    const r = match("nixt peace");
    expect(r.kind).toBe("ambiguous");
    expect(match("nex").kind).toBe("ambiguous");
    expect(match("rotor").kind).toBe("none");
    // A one letter slip on a long phrase is still clear.
    expectCommand("flip horizonal", "flipHorizontal");
    expect(movesProjection("flipHorizontal")).toBe(true);
    expect(movesProjection("invert")).toBe(false);
  });
  it("refuses a tie between flips", () => {
    const r = match("flip");
    expect(r.kind).not.toBe("command");
  });
  it("reports a tie with candidates", () => {
    const r = match("grid of");
    expect(r.kind).toBe("ambiguous");
    if (r.kind === "ambiguous") {
      expect(r.candidates.sort()).toEqual(["gridOff", "gridOn"]);
    }
    expect(AMBIGUITY_MARGIN).toBeGreaterThan(0);
  });
  it("applies the confidence threshold", () => {
    expect(match("next", 0.2).kind).toBe("low-confidence");
    expect(match("next", 0.2, { minConfidence: 0.1 }).kind).toBe("command");
    // Confidence 0 means unknown (Safari/Firefox): accepted.
    expect(match("next", 0).kind).toBe("command");
  });
  it("uses a later alternative only if the first matched nothing", () => {
    const r = matchVoiceCommand(
      [
        { transcript: "next pierce", confidence: 0.9 },
        { transcript: "next piece", confidence: 0.8 },
      ],
      { vocabulary },
    );
    expect(r.kind).toBe("command");
    const refused = matchVoiceCommand(
      [
        { transcript: "nixt peace", confidence: 0.9 },
        { transcript: "next piece", confidence: 0.8 },
      ],
      { vocabulary },
    );
    expect(refused.kind).toBe("ambiguous");
    const bad = matchVoiceCommand(
      [
        { transcript: "flip", confidence: 0.9 },
        { transcript: "rotate", confidence: 0.8 },
      ],
      { vocabulary },
    );
    expect(bad.kind).not.toBe("command");
  });
});

describe("matchVoiceCommand: wake word", () => {
  const wake = { wakeWord: "projector" };
  it("ignores speech without the wake word", () => {
    expect(match("next piece", 0.9, wake).kind).toBe("none");
  });
  it("accepts wake word plus command", () => {
    const r = match("projector next piece", 0.9, wake);
    expect(r.kind).toBe("command");
    if (r.kind === "command") expect(r.command.id).toBe("next");
  });
  it("wake word alone arms the next utterance", () => {
    expect(match("projector", 0.9, wake).kind).toBe("wake");
    const r = match("next", 0.9, { ...wake, armed: true });
    expect(r.kind).toBe("command");
  });
  it("tolerates a slightly misheard wake word", () => {
    expect(match("projecter rotate", 0.9, wake).kind).toBe("command");
  });
});

describe("mergeVocabularies and settings", () => {
  it("merges phrases and numbers", () => {
    const other = parseVocabulary({
      ...(en.Voice.vocabulary as RawVocabulary),
      phrases: { ...en.Voice.vocabulary.phrases, next: "siguiente" },
      numberWords: "cero|uno",
    });
    const merged = mergeVocabularies(vocabulary, other);
    expect(merged.phrases.next).toContain("siguiente");
    expect(merged.phrases.next).toContain("next");
    expect(merged.numberWords.get("one")).toBe(1);
    expect(merged.numberWords.get("uno")).toBe(1);
  });
  it("defaults to off and survives bad data", () => {
    expect(getDefaultVoiceSettings().enabled).toBe(false);
    expect(getDefaultVoiceSettings().allowCloud).toBe(false);
    expect(parseVoiceSettings(null).enabled).toBe(false);
    expect(parseVoiceSettings("{bad").enabled).toBe(false);
    expect(
      parseVoiceSettings('{"enabled":true,"minConfidence":7,"wakeWord":" "}'),
    ).toMatchObject({
      enabled: true,
      minConfidence: 0.5,
      wakeWord: "projector",
    });
  });
});

describe("nudge distances", () => {
  it("is a quarter inch, or half a centimetre", () => {
    expect(nudgeStepPx(IN)).toBeCloseTo(96 / 4);
    expect(nudgeStepPx(CM)).toBeCloseTo(96 / 2.54 / 2);
    expect(nudgeOffset("left", 4, IN)).toEqual({ x: -96, y: 0 });
    expect(nudgeOffset("down", 2, IN)).toEqual({ x: 0, y: 48 });
  });
});

describe("blockedWhileLocked", () => {
  it("blocks moving commands but not line stepping or view toggles", () => {
    expect(blockedWhileLocked("rotate")).toBe(true);
    expect(blockedWhileLocked("nudge")).toBe(true);
    expect(blockedWhileLocked("next")).toBe(false);
    expect(blockedWhileLocked("previous")).toBe(false);
    expect(blockedWhileLocked("magnify")).toBe(false);
    expect(blockedWhileLocked("invert")).toBe(false);
  });
});
