#!/usr/bin/env node
/* eslint-disable no-console, @typescript-eslint/no-var-requires */
/**
 * What the "Pattern Projector" desktop icon runs.
 *
 * 1. If the app's server isn't running yet, start `next start` on
 *    localhost:3737 in the background (output goes to local/logs/server.log).
 * 2. Wait until it answers (90 s at most, then show a friendly message).
 * 3. Open http://localhost:3737/en/calibrate in a Chrome or Edge app window
 *    (`--app=`), or in the default browser if neither is installed.
 *
 * Double-clicking again while the server runs just opens another window.
 * The server only listens on the loopback address (localhost: 127.0.0.1 or
 * ::1), so nothing else on the network can reach it, no firewall question
 * pops up, and the app makes no requests to other sites.
 *
 * Why "localhost" and not "127.0.0.1": with `-H 127.0.0.1`, Next.js 13.4
 * answers every page with a 500 error. Its middleware turns the next-intl
 * rewrite into http://localhost:<port>/..., which doesn't match the
 * configured host, so the router proxies the request to itself in a loop
 * until the headers overflow. With `-H localhost` the hosts match. The
 * address must also stay the same for good, because the browser keeps her
 * calibrations and settings per address (origin).
 *
 *   node local/launch.js           start if needed, then open the app
 *   node local/launch.js --stop    stop the background server
 *   node local/launch.js --status  print whether the server is running
 *   node local/launch.js --no-open start if needed, don't open a browser
 *
 * No dependencies besides Node itself, so it works before `yarn install`.
 * PATTERN_PROJECTOR_PORT and PATTERN_PROJECTOR_BROWSER (a program that is
 * given the address as its only argument) exist for testing; the port must
 * stay the same for real use, because the browser keeps her calibrations and
 * settings per address.
 */
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

const HOST = "localhost";
const PORT = Number(process.env.PATTERN_PROJECTOR_PORT) || 3737;
const START_PATH = "/en/calibrate";
const APP_URL = `http://${HOST}:${PORT}${START_PATH}`;
const ROOT = path.resolve(__dirname, "..");
const LOG_DIR = path.join(__dirname, "logs");
const SERVER_LOG = path.join(LOG_DIR, "server.log");
const LAUNCHER_LOG = path.join(LOG_DIR, "launcher.log");
const PID_FILE = path.join(LOG_DIR, "server.pid");
const NEXT_BIN = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
const BUILD_ID = path.join(ROOT, ".next", "BUILD_ID");
const START_TIMEOUT_MS = 90 * 1000;
const MAX_LOG_BYTES = 2 * 1024 * 1024;

function ensureLogDir() {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

function rotate(file) {
  try {
    if (fs.statSync(file).size > MAX_LOG_BYTES) {
      fs.renameSync(file, `${file}.old`);
    }
  } catch (e) {
    // no log yet
  }
}

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  try {
    ensureLogDir();
    rotate(LAUNCHER_LOG);
    fs.appendFileSync(LAUNCHER_LOG, line + os.EOL);
  } catch (e) {
    // logging must never stop the app from opening
  }
}

/**
 * "ours" if Pattern Projector answers on the port, "other" if some other
 * program does, "none" if nothing answers.
 */
async function probe(timeoutMs = 2000) {
  // The server binds 127.0.0.1 (see --dns-result-order below); ::1 is only a
  // fallback for a computer without IPv4 loopback.
  for (const address of ["127.0.0.1", "::1"]) {
    const status = await probeAddress(address, timeoutMs);
    if (status !== "none") return status;
  }
  return "none";
}

function probeAddress(address, timeoutMs) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        host: address,
        headers: { Host: `${HOST}:${PORT}` },
        port: PORT,
        path: "/manifest.webmanifest",
        timeout: timeoutMs,
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          if (body.length < 10000) body += chunk;
        });
        res.on("end", () =>
          resolve(
            res.statusCode === 200 && body.includes("Pattern Projector")
              ? "ours"
              : "other",
          ),
        );
      },
    );
    req.on("timeout", () => {
      req.destroy();
      resolve("none");
    });
    req.on("error", () => resolve("none"));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tail(file, lines = 15) {
  try {
    return fs
      .readFileSync(file, "utf8")
      .trimEnd()
      .split(/\r?\n/)
      .slice(-lines)
      .join("\n");
  } catch (e) {
    return "";
  }
}

/** NODE_OPTIONS reads "..." with backslash escapes, like a shell. */
function nodeOptionsQuote(value) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function startServer() {
  ensureLogDir();
  rotate(SERVER_LOG);
  const out = fs.openSync(SERVER_LOG, "a");
  fs.writeSync(
    out,
    `${os.EOL}===== ${new Date().toISOString()} starting Pattern Projector on ${HOST}:${PORT} =====${os.EOL}`,
  );
  const child = spawn(
    process.execPath,
    [NEXT_BIN, "start", "-H", HOST, "-p", String(PORT)],
    {
      cwd: ROOT,
      detached: true, // keeps running after this launcher exits
      windowsHide: true, // no console window on Windows
      stdio: ["ignore", out, out],
      env: {
        ...process.env,
        NODE_ENV: "production",
        // "localhost" can resolve to ::1 or 127.0.0.1 first, depending on the
        // system. This makes Next.js bind 127.0.0.1 everywhere (its workers
        // inherit NODE_OPTIONS), so the address is the same on every OS.
        // hide-windows.js: see there (Windows only).
        NODE_OPTIONS: [
          process.env.NODE_OPTIONS,
          "--dns-result-order=ipv4first",
          `--require ${nodeOptionsQuote(path.join(__dirname, "hide-windows.js"))}`,
        ]
          .filter(Boolean)
          .join(" "),
        NEXT_TELEMETRY_DISABLED: "1", // Next.js would otherwise phone home
        HOSTNAME: HOST,
        PORT: String(PORT),
      },
    },
  );
  fs.closeSync(out);
  fs.writeFileSync(PID_FILE, String(child.pid));
  const state = { exited: false, code: null };
  child.on("exit", (code) => {
    state.exited = true;
    state.code = code;
  });
  child.on("error", (e) => {
    state.exited = true;
    state.code = e.message;
  });
  child.unref();
  log(`started server, pid ${child.pid}`);
  return state;
}

async function waitUntilUp(state) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const status = await probe(1500);
    if (status === "ours") return "ours";
    if (state && state.exited) {
      // It may have lost a race with another launcher that started first.
      if ((await probe(1500)) === "ours") return "ours";
      return "exited";
    }
    await sleep(400);
  }
  return "timeout";
}

function exists(file) {
  try {
    return fs.statSync(file).isFile();
  } catch (e) {
    return false;
  }
}

function which(cmd) {
  const dirs = (process.env.PATH || "").split(path.delimiter);
  for (const dir of dirs) {
    if (dir && exists(path.join(dir, cmd))) return path.join(dir, cmd);
  }
  return null;
}

function detached(cmd, args) {
  const child = spawn(cmd, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  child.on("error", (e) => log(`could not run ${cmd}: ${e.message}`));
  child.unref();
}

/** Finds Chrome or Edge, for an app window without tabs or address bar. */
function findAppModeBrowser() {
  if (process.platform === "win32") {
    const roots = [
      process.env["ProgramFiles"],
      process.env["ProgramFiles(x86)"],
      process.env["LOCALAPPDATA"],
    ].filter(Boolean);
    const exes = [
      ["Google", "Chrome", "Application", "chrome.exe"],
      ["Microsoft", "Edge", "Application", "msedge.exe"],
    ];
    for (const parts of exes) {
      for (const root of roots) {
        const file = path.join(root, ...parts);
        if (exists(file)) return { kind: "exe", file };
      }
    }
    return null;
  }
  if (process.platform === "darwin") {
    const apps = ["Google Chrome.app", "Microsoft Edge.app", "Chromium.app"];
    const dirs = ["/Applications", path.join(os.homedir(), "Applications")];
    for (const app of apps) {
      for (const dir of dirs) {
        const bundle = path.join(dir, app);
        if (fs.existsSync(bundle)) return { kind: "mac-app", file: bundle };
      }
    }
    return null;
  }
  const cmds = [
    "google-chrome-stable",
    "google-chrome",
    "chromium",
    "chromium-browser",
    "microsoft-edge-stable",
    "microsoft-edge",
  ];
  for (const cmd of cmds) {
    const file = which(cmd);
    if (file) return { kind: "exe", file };
  }
  return null;
}

function openApp(url) {
  const override = process.env.PATTERN_PROJECTOR_BROWSER;
  if (override) {
    log(`opening ${url} with ${override}`);
    detached(override, [url]);
    return;
  }
  const browser = findAppModeBrowser();
  if (browser && browser.kind === "mac-app") {
    log(`opening ${url} in ${browser.file} (app window)`);
    // -n so the --app argument is passed on even if the browser is running.
    detached("/usr/bin/open", ["-na", browser.file, "--args", `--app=${url}`]);
    return;
  }
  if (browser) {
    log(`opening ${url} in ${browser.file} (app window)`);
    detached(browser.file, [`--app=${url}`]);
    return;
  }
  log(`no Chrome or Edge found, opening ${url} in the default browser`);
  if (process.platform === "win32") {
    detached("rundll32.exe", ["url.dll,FileProtocolHandler", url]);
  } else if (process.platform === "darwin") {
    detached("/usr/bin/open", [url]);
  } else {
    detached("xdg-open", [url]);
  }
}

/** Shows a message box. The icon runs without a terminal, so print isn't enough. */
function showMessage(title, message) {
  console.error(`${title}\n${message}`);
  log(`message shown: ${message.replace(/\s+/g, " ")}`);
  if (process.env.PATTERN_PROJECTOR_NO_DIALOG) return;
  const env = { ...process.env, PP_TITLE: title, PP_MSG: message };
  try {
    if (process.platform === "win32") {
      spawnSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show($env:PP_MSG, $env:PP_TITLE, 'OK', 'Warning')",
        ],
        // Not hidden: a hidden start could hide the message box itself. It
        // shares this launcher's (hidden) console, so no window appears.
        { env, windowsHide: false, stdio: "ignore" },
      );
    } else if (process.platform === "darwin") {
      spawnSync(
        "/usr/bin/osascript",
        [
          "-e",
          'display dialog (system attribute "PP_MSG") with title (system attribute "PP_TITLE") buttons {"OK"} default button 1 with icon caution',
        ],
        { env, stdio: "ignore" },
      );
    } else {
      const tries = [
        [
          "zenity",
          [
            "--error",
            "--no-wrap",
            "--no-markup",
            `--title=${title}`,
            `--text=${message}`,
          ],
        ],
        ["kdialog", ["--title", title, "--error", message]],
        ["xmessage", ["-center", `${title}\n\n${message}`]],
        ["notify-send", [title, message]],
      ];
      for (const [cmd, args] of tries) {
        if (which(cmd)) {
          spawnSync(cmd, args, { env, stdio: "ignore" });
          break;
        }
      }
    }
  } catch (e) {
    log(`could not show message box: ${e.message}`);
  }
}

const TITLE = "Pattern Projector";
const LOCK_FILE = path.join(LOG_DIR, "starting.lock");

function takeStartLock() {
  ensureLogDir();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.closeSync(fs.openSync(LOCK_FILE, "wx"));
      return true;
    } catch (e) {
      if (e.code !== "EEXIST") return true; // can't lock: just start
      let age = Infinity;
      try {
        age = Date.now() - fs.statSync(LOCK_FILE).mtimeMs;
      } catch (e2) {
        // removed in the meantime
      }
      if (age < START_TIMEOUT_MS + 10000) return false;
      try {
        fs.unlinkSync(LOCK_FILE); // left over from a crash
      } catch (e2) {
        // already gone
      }
    }
  }
  return true;
}

function releaseStartLock() {
  try {
    fs.unlinkSync(LOCK_FILE);
  } catch (e) {
    // already gone
  }
}

async function launch({ open }) {
  log(`launch (node ${process.version}, ${process.platform})`);
  let status = await probe();
  if (status === "other") {
    showMessage(
      TITLE,
      `Another program on this computer is using the connection Pattern Projector needs (port ${PORT}).\n\nRestart the computer, then double-click the Pattern Projector icon again.`,
    );
    return 1;
  }
  if (status === "none") {
    if (!exists(BUILD_ID) || !exists(NEXT_BIN)) {
      showMessage(
        TITLE,
        `Pattern Projector isn't set up on this computer yet, or its setup didn't finish.\n\nWhoever set it up: please run the setup for this computer again (see docs/run-locally.md).\n\nFolder: ${ROOT}`,
      );
      return 1;
    }
    // Only one launcher starts the server; a second double-click while it
    // is starting just waits for it.
    const lock = takeStartLock();
    const state = lock ? startServer() : null;
    if (!lock) log("another launcher is starting the server, waiting for it");
    try {
      status = await waitUntilUp(state);
    } finally {
      if (lock) releaseStartLock();
    }
    if (status !== "ours") {
      const why =
        status === "timeout"
          ? "didn't start within 90 seconds"
          : "stopped while starting";
      log(`server ${why}. Last lines of the server log:\n${tail(SERVER_LOG)}`);
      showMessage(
        TITLE,
        `Pattern Projector ${why}.\n\nRestart the computer and double-click the icon again. If it still doesn't open, the details for whoever set it up are in:\n${SERVER_LOG}`,
      );
      return 1;
    }
    log("server is up");
  } else {
    log("server already running");
  }
  if (open) openApp(APP_URL);
  return 0;
}

function readPid() {
  try {
    const pid = Number(fs.readFileSync(PID_FILE, "utf8").trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch (e) {
    return null;
  }
}

async function stop() {
  const pid = readPid();
  const status = await probe();
  if (status !== "ours") {
    console.log("Pattern Projector is not running.");
    try {
      fs.unlinkSync(PID_FILE);
    } catch (e) {
      // already gone
    }
    return 0;
  }
  if (!pid) {
    console.log(
      `Pattern Projector is running, but its process number is unknown (${PID_FILE} is missing). Restart the computer to stop it.`,
    );
    return 1;
  }
  log(`stopping server, pid ${pid}`);
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
  } else {
    try {
      process.kill(-pid, "SIGTERM"); // its whole process group
    } catch (e) {
      try {
        process.kill(pid, "SIGTERM");
      } catch (e2) {
        // already gone
      }
    }
  }
  for (let i = 0; i < 25; i++) {
    if ((await probe(500)) !== "ours") {
      try {
        fs.unlinkSync(PID_FILE);
      } catch (e) {
        // already gone
      }
      console.log("Pattern Projector stopped.");
      return 0;
    }
    await sleep(200);
  }
  console.log(
    "Pattern Projector did not stop. Restart the computer to stop it.",
  );
  return 1;
}

module.exports = { HOST, PORT, APP_URL, ROOT, SERVER_LOG, probe, stop };

if (require.main === module) {
  const args = process.argv.slice(2);
  let run;
  if (args.includes("--stop")) run = stop();
  else if (args.includes("--status"))
    run = probe().then((s) => {
      console.log(
        s === "ours"
          ? `Pattern Projector is running at ${APP_URL}`
          : s === "other"
            ? `Another program is using port ${PORT}`
            : "Pattern Projector is not running",
      );
      return s === "ours" ? 0 : 1;
    });
  else run = launch({ open: !args.includes("--no-open") });
  run
    .then((code) => process.exit(code))
    .catch((e) => {
      log(`unexpected error: ${e && e.stack ? e.stack : e}`);
      showMessage(
        TITLE,
        `Something went wrong while starting Pattern Projector.\n\nDetails for whoever set it up are in:\n${LAUNCHER_LOG}`,
      );
      process.exit(1);
    });
}
