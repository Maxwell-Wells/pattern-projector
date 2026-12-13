import { useCallback, useEffect, useRef, useState } from "react";

import { SpeechAlternative } from "@/_lib/voice-commands";

// Minimal typings: the Web Speech API is not in lib.dom for all TS versions.
interface RecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface RecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [index: number]: RecognitionResult };
}
interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  processLocally?: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
interface RecognitionConstructor {
  new (): Recognition;
  available?: (o: {
    langs: string[];
    processLocally: boolean;
  }) => Promise<string>;
  install?: (o: {
    langs: string[];
    processLocally: boolean;
  }) => Promise<boolean>;
}

function getConstructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface SpeechSupport {
  /** The browser has speech recognition at all. */
  supported: boolean;
  /** The browser can be told to recognise on this device (Chrome 139+). */
  onDeviceCapable: boolean;
}

export function detectSpeechSupport(): SpeechSupport {
  const Ctor = getConstructor();
  return {
    supported: Ctor !== null,
    onDeviceCapable:
      Ctor !== null && "processLocally" in (Ctor.prototype ?? {}),
  };
}

export type SpeechErrorKind =
  | "permission"
  | "network"
  | "no-mic"
  | "cloud-refused"
  | "language-not-installed"
  | "other";

export interface SpeechError {
  kind: SpeechErrorKind;
  detail?: string;
}

export type SpeechStatus = "off" | "starting" | "listening";

/**
 * Continuous speech recognition with auto restart. Browsers end a session after
 * some silence; this restarts until `stop` is called or a fatal error occurs.
 *
 * Privacy: unless `allowCloud` is true, recognition is only started in
 * on-device mode (`processLocally`). Where a browser cannot guarantee that, it
 * is refused rather than silently using a cloud service.
 */
export function useSpeechRecognition({
  lang,
  allowCloud,
  onResult,
}: {
  lang: string;
  allowCloud: boolean;
  onResult: (alternatives: SpeechAlternative[]) => void;
}) {
  const [status, setStatus] = useState<SpeechStatus>("off");
  const [error, setError] = useState<SpeechError | null>(null);
  const [support, setSupport] = useState<SpeechSupport>({
    supported: false,
    onDeviceCapable: false,
  });

  const recognitionRef = useRef<Recognition | null>(null);
  const wantRef = useRef(false);
  const restartsRef = useRef<number[]>([]);
  const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onResultRef = useRef(onResult);
  const optionsRef = useRef({ lang, allowCloud });
  onResultRef.current = onResult;
  optionsRef.current = { lang, allowCloud };

  useEffect(() => {
    setSupport(detectSpeechSupport());
  }, []);

  const fail = useCallback((e: SpeechError) => {
    wantRef.current = false;
    setError(e);
    setStatus("off");
  }, []);

  const begin = useCallback(async () => {
    const Ctor = getConstructor();
    if (!Ctor || !wantRef.current) return;
    const { lang, allowCloud } = optionsRef.current;
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.maxAlternatives = 3;
    recognition.lang = lang;

    if ("processLocally" in recognition || "processLocally" in Ctor.prototype) {
      if (!allowCloud) {
        recognition.processLocally = true;
        // Make sure the on-device language pack exists.
        if (Ctor.available) {
          try {
            const availability = await Ctor.available({
              langs: [lang],
              processLocally: true,
            });
            if (availability === "unavailable") {
              return fail({ kind: "language-not-installed" });
            }
            if (
              (availability === "downloadable" ||
                availability === "downloading") &&
              Ctor.install
            ) {
              Ctor.install({ langs: [lang], processLocally: true }).catch(
                () => {},
              );
              return fail({ kind: "language-not-installed" });
            }
          } catch (e) {
            // Fall through: start() reports language-not-supported if needed.
          }
        }
      }
    } else if (!allowCloud) {
      return fail({ kind: "cloud-refused" });
    }
    if (!wantRef.current) return;

    recognition.onstart = () => setStatus("listening");
    recognition.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        if (!result.isFinal) continue;
        const alternatives: SpeechAlternative[] = [];
        for (let j = 0; j < result.length; j++) {
          alternatives.push({
            transcript: result[j].transcript,
            confidence: result[j].confidence,
          });
        }
        onResultRef.current(alternatives);
      }
    };
    recognition.onerror = (e) => {
      switch (e.error) {
        case "no-speech":
        case "aborted":
          return; // Normal; onend restarts.
        case "not-allowed":
        case "service-not-allowed":
          return fail({ kind: "permission" });
        case "audio-capture":
          return fail({ kind: "no-mic" });
        case "network":
          return fail({ kind: "network" });
        case "language-not-supported":
          return fail({ kind: "language-not-installed" });
        default:
          return fail({ kind: "other", detail: e.error });
      }
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      if (!wantRef.current) {
        setStatus("off");
        return;
      }
      // Restart, but give up if the browser keeps ending immediately.
      const now = Date.now();
      restartsRef.current = restartsRef.current
        .filter((t) => now - t < 10000)
        .concat(now);
      if (restartsRef.current.length > 8) {
        return fail({ kind: "other", detail: "restart loop" });
      }
      restartTimer.current = setTimeout(begin, 250);
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (e) {
      // Already started: ignore.
    }
  }, [fail]);

  const start = useCallback(() => {
    if (wantRef.current) return;
    wantRef.current = true;
    restartsRef.current = [];
    setError(null);
    setStatus("starting");
    begin();
  }, [begin]);

  const stop = useCallback(() => {
    wantRef.current = false;
    if (restartTimer.current) clearTimeout(restartTimer.current);
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    setStatus("off");
  }, []);

  // Never leave the microphone open when leaving the page.
  useEffect(() => stop, [stop]);

  return {
    status,
    error,
    support,
    start,
    stop,
    clearError: () => setError(null),
  };
}
