import { useCallback, useEffect, useState } from "react";
import {
  TOOL_SETTINGS_KEY,
  ToolSettings,
  getDefaultToolSettings,
  parseToolSettings,
} from "@/_lib/simple-mode";

/** Simple mode and the experimental opt-ins, saved on this device. */
export function useToolSettings() {
  // Starts in simple mode, so the full tool set never flashes up first.
  const [settings, setState] = useState<ToolSettings>(getDefaultToolSettings);

  useEffect(() => {
    try {
      setState(parseToolSettings(localStorage.getItem(TOOL_SETTINGS_KEY)));
    } catch (e) {}
  }, []);

  const setSettings = useCallback((next: ToolSettings) => {
    setState(next);
    try {
      localStorage.setItem(TOOL_SETTINGS_KEY, JSON.stringify(next));
    } catch (e) {}
  }, []);

  return { settings, setSettings };
}
