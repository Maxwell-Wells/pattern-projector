import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";

/**
 * Screen reader announcements for important state changes (file loaded,
 * line added, ...). The page owns the live region; components call
 * useAnnounce() to say something.
 */
const AnnounceContext = createContext<(message: string) => void>(() => {});

export const AnnounceProvider = AnnounceContext.Provider;

export function useAnnounce() {
  return useContext(AnnounceContext);
}

/** State for a polite live region. Repeating a message re-announces it. */
export function useAnnouncerState(): [string, (message: string) => void] {
  const [message, setMessage] = useState("");
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const announce = useCallback((m: string) => {
    if (timeout.current) {
      clearTimeout(timeout.current);
    }
    // Clear first so the same text is announced again.
    setMessage("");
    timeout.current = setTimeout(() => setMessage(m), 100);
  }, []);
  return [message, announce];
}

export function LiveRegion({ message }: { message: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
    >
      {message}
    </div>
  );
}
