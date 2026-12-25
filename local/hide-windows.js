/* eslint-disable @typescript-eslint/no-var-requires */
/**
 * Loaded into the app's server (and its worker processes) with
 * NODE_OPTIONS=--require by local/launch.js.
 *
 * On Windows the server runs without a console, so that no black window
 * stays open. Next.js 13.4 starts its render workers with child_process.fork
 * without `windowsHide`, and Windows gives each such worker a new, visible
 * console window; closing one would break the app. This makes `windowsHide`
 * the default for every child process. On macOS and Linux it changes nothing.
 */
const childProcess = require("child_process");

function withHide(options) {
  if (options && typeof options === "object" && !Array.isArray(options)) {
    return "windowsHide" in options
      ? options
      : { ...options, windowsHide: true };
  }
  return { windowsHide: true };
}

// (file, args?, options?, callback?) / (command, options?, callback?)
function patch(name, optionsIndexes) {
  const original = childProcess[name];
  if (typeof original !== "function") return;
  childProcess[name] = function (...args) {
    for (const i of optionsIndexes) {
      const arg = args[i];
      if (arg === undefined || typeof arg === "function") {
        // options left out: insert them before the callback
        if (typeof arg === "function") args.splice(i, 0, withHide());
        else args[i] = withHide();
        return original.apply(this, args);
      }
      if (arg && typeof arg === "object" && !Array.isArray(arg)) {
        args[i] = withHide(arg);
        return original.apply(this, args);
      }
    }
    return original.apply(this, args);
  };
}

// PATTERN_PROJECTOR_FORCE_HIDE=1 applies it elsewhere too, for testing.
if (process.platform === "win32" || process.env.PATTERN_PROJECTOR_FORCE_HIDE) {
  patch("spawn", [1, 2]);
  patch("fork", [1, 2]);
  patch("execFile", [1, 2]);
  patch("exec", [1]);
  patch("spawnSync", [1, 2]);
  patch("execFileSync", [1, 2]);
  patch("execSync", [1]);
  if (process.env.PATTERN_PROJECTOR_FORCE_HIDE) {
    console.error(`[hide-windows] active in pid ${process.pid}`);
  }
}
