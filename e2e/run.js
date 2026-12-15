/* eslint-disable no-console, @typescript-eslint/no-var-requires */
/**
 * Starts the production server (`next start`, after `next build`) on
 * E2E_PORT (default 3141), runs the piece-workflow walk against it and stops
 * the server again. Used by `yarn e2e`.
 */
const { spawn } = require("child_process");
const http = require("http");
const path = require("path");

const port = process.env.E2E_PORT || "3141";
const root = path.join(__dirname, "..");

function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on("error", () => {
          if (Date.now() - start > timeoutMs)
            reject(new Error("server did not start"));
          else setTimeout(tryOnce, 500);
        });
    };
    tryOnce();
  });
}

(async () => {
  const server = spawn(
    process.execPath,
    [require.resolve("next/dist/bin/next"), "start", "-p", port],
    {
      cwd: root,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
      stdio: ["ignore", "inherit", "inherit"],
    },
  );
  let code = 1;
  try {
    await waitForServer(`http://localhost:${port}/en`);
    code = await new Promise((resolve) => {
      const walk = spawn(
        process.execPath,
        [path.join(__dirname, "piece-workflow.js")],
        {
          stdio: "inherit",
          env: { ...process.env, E2E_BASE: `http://localhost:${port}` },
        },
      );
      walk.on("exit", (c) => resolve(c ?? 1));
    });
  } catch (e) {
    console.error(e);
  } finally {
    server.kill("SIGTERM");
  }
  process.exit(code);
})();
