import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MULTI_PROJECTOR_CONFIG_KEY,
  MultiProjectorConfig,
  ProjectorProfile,
  findProfile,
  loadMultiProjectorConfig,
  resolveWindowProfile,
  saveMultiProjectorConfig,
} from "@/_lib/multi-projector";

/**
 * Multi-projector configuration shared by every window through localStorage
 * (the `storage` event keeps windows in step). `loaded` turns true after the
 * first client-side read, so callers can wait before touching per-window data.
 */
export default function useMultiProjectorConfig() {
  const [config, setConfigState] = useState<MultiProjectorConfig | null>(null);
  const [search, setSearch] = useState("");
  const [loaded, setLoaded] = useState(false);
  const configRef = useRef<MultiProjectorConfig | null>(null);

  useEffect(() => {
    const c = loadMultiProjectorConfig(localStorage);
    configRef.current = c;
    setConfigState(c);
    setSearch(window.location.search);
    setLoaded(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === MULTI_PROJECTOR_CONFIG_KEY) {
        const next = loadMultiProjectorConfig(localStorage);
        configRef.current = next;
        setConfigState(next);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const updateConfig = useCallback(
    (
      update:
        | MultiProjectorConfig
        | ((prev: MultiProjectorConfig | null) => MultiProjectorConfig),
    ) => {
      const next =
        typeof update === "function" ? update(configRef.current) : update;
      configRef.current = next;
      saveMultiProjectorConfig(localStorage, next);
      setConfigState(next);
    },
    [],
  );

  const scope = useMemo(
    () => resolveWindowProfile(config, search),
    [config, search],
  );
  const profile: ProjectorProfile | null = useMemo(
    () => findProfile(config, scope?.profileId ?? null),
    [config, scope],
  );
  const active = Boolean(config?.enabled && scope && profile);

  return { config, updateConfig, scope, profile, active, loaded };
}
