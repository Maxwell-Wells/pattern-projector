#!/usr/bin/env node
/* eslint-disable no-console, @typescript-eslint/no-var-requires */
/**
 * One-time setup for running Pattern Projector on this computer only.
 * Started by local/setup-windows.bat, local/setup-mac.command or
 * local/setup-linux.sh, which first check that Node.js is installed.
 *
 * 1. checks the Node.js version
 * 2. stops an older copy of the app if one is running
 * 3. installs the dependencies (yarn, or yarn through npx if it is missing)
 * 4. builds the app for production (`next build`)
 * 5. puts a "Pattern Projector" icon on the desktop (and in the Start menu
 *    on Windows / the applications menu on Linux)
 * 6. opens the app once, so the setup person can see it works
 *
 * Options: --skip-install, --skip-build, --no-launch, --icon-only
 * (= --skip-install --skip-build --no-launch). Run it again at any time,
 * e.g. after downloading a newer version; it is safe to repeat.
 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const launcher = require("./launch");

const ROOT = launcher.ROOT;
const NAME = "Pattern Projector";
const LAUNCH_JS = path.join(__dirname, "launch.js");
const ICON_DIR = path.join(__dirname, "icons");
const NODE = process.execPath;
const YARN_VERSION = "1.22.22";
const RECOMMENDED_NODE = 22;

const args = process.argv.slice(2);
const iconOnly = args.includes("--icon-only");
const skipInstall = iconOnly || args.includes("--skip-install");
const skipBuild = iconOnly || args.includes("--skip-build");
const noLaunch = iconOnly || args.includes("--no-launch");

function step(text) {
  console.log(`\n=== ${text}`);
}

function fail(text) {
  console.error(`\n!!! ${text}\n`);
  process.exit(1);
}

// Child processes find node/npx next to the node running this script, even
// when that folder isn't on PATH (e.g. a Mac app started from Finder).
const childEnv = {
  ...process.env,
  PATH: [path.dirname(NODE), process.env.PATH || ""].join(path.delimiter),
  CYPRESS_INSTALL_BINARY: "0", // the test runner's 500 MB browser isn't needed
  NEXT_TELEMETRY_DISABLED: "1",
  // package.json asks for Node 22. Other versions from 18 up work, but yarn
  // refuses them, also in the nested `yarn run postinstall` that
  // postinstall-postinstall starts, where --ignore-engines doesn't reach.
  YARN_IGNORE_ENGINES: "true",
};

function run(cmd, cmdArgs, opts = {}) {
  console.log(`> ${[cmd, ...cmdArgs].join(" ")}`);
  // With a shell, Node wants one command line (the words here are fixed,
  // never paths, so nothing needs quoting).
  const res = spawnSync(
    opts.shell ? [cmd, ...cmdArgs].join(" ") : cmd,
    opts.shell ? [] : cmdArgs,
    {
      cwd: ROOT,
      env: childEnv,
      stdio: "inherit",
      ...opts,
    },
  );
  if (res.error) console.error(res.error.message);
  return res.status === 0;
}

function checkNode() {
  step(`Checking Node.js (found ${process.version} at ${NODE})`);
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 18) {
    fail(
      `This Node.js is too old (${process.version}). Install the LTS version of Node.js ${RECOMMENDED_NODE} from https://nodejs.org, then run this setup again.`,
    );
  }
  if (major !== RECOMMENDED_NODE) {
    console.log(
      `Note: Pattern Projector is tested with Node.js ${RECOMMENDED_NODE}. Node.js ${major} usually works too; if the build below fails, install Node.js ${RECOMMENDED_NODE} LTS from https://nodejs.org and run this setup again.`,
    );
  }
}

function checkFolder() {
  if (!fs.existsSync(path.join(ROOT, "package.json"))) {
    fail(
      `Can't find package.json in ${ROOT}. Run the setup from inside the downloaded pattern-projector folder.`,
    );
  }
  const lower = ROOT.toLowerCase();
  if (
    process.platform === "win32" &&
    (lower.includes(`${path.sep}temp${path.sep}`) || lower.includes(".zip"))
  ) {
    fail(
      `It looks like the setup is running from inside the ZIP file (${ROOT}). Right-click the ZIP, choose "Extract All...", move the extracted folder somewhere permanent such as Documents, and run the setup from there.`,
    );
  }
  if (process.platform === "darwin") {
    const home = os.homedir();
    const tcc = ["Desktop", "Documents", "Downloads"].map(
      (d) => path.join(home, d) + path.sep,
    );
    if (tcc.some((d) => (ROOT + path.sep).startsWith(d))) {
      console.log(
        `\nNote: the app folder is in Desktop, Documents or Downloads. macOS will then ask once whether "${NAME}" may access that folder: press Allow. To avoid that question, move the folder straight into your home folder (${home}) and run the setup again from there.`,
      );
    }
  }
  console.log(`App folder: ${ROOT}`);
  console.log(
    "The desktop icon will point to this folder, so don't move or rename it afterwards (or run the setup again if you do).",
  );
}

function hasYarn() {
  const res = spawnSync("yarn --version", {
    env: childEnv,
    shell: true,
    stdio: "pipe",
    windowsHide: true,
  });
  return res.status === 0 && /^1\./.test(String(res.stdout).trim());
}

function install() {
  step("Installing the parts the app needs (a few minutes, needs internet)");
  console.log(
    'Lots of text scrolls past. Warnings, and an error about the optional part "canvas", are normal and harmless: only the end of this step matters.',
  );
  const yarnArgs = [
    "install",
    "--frozen-lockfile",
    "--ignore-engines",
    "--non-interactive",
    "--network-timeout",
    "600000",
  ];
  // shell: true so Windows finds yarn.cmd / npx.cmd. Only fixed words are
  // passed, never paths, so quoting doesn't matter.
  const ok = hasYarn()
    ? run("yarn", yarnArgs, { shell: true })
    : run("npx", ["--yes", `yarn@${YARN_VERSION}`, ...yarnArgs], {
        shell: true,
      });
  if (!ok) {
    fail(
      "Installing didn't work. Check the internet connection and run the setup again. If it fails again, the messages above say why.",
    );
  }
}

function build() {
  step("Building the app (a few minutes)");
  const nextBin = path.join(
    ROOT,
    "node_modules",
    "next",
    "dist",
    "bin",
    "next",
  );
  if (!fs.existsSync(nextBin))
    fail(
      "The install step didn't finish (next is missing). Run the setup again.",
    );
  if (!run(NODE, [nextBin, "build"])) {
    fail("Building the app didn't work. The messages above say why.");
  }
  if (!fs.existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
    fail("The build finished without output. Run the setup again.");
  }
}

// ---------------------------------------------------------------- Windows

function psQuote(s) {
  return `'${s.replace(/'/g, "''")}'`;
}

const SYSTEM32 = path.join(process.env.SystemRoot || "C:\\Windows", "System32");
const GENERATED = path.join(__dirname, "generated");

function powershell(script, env, stdout = "inherit") {
  // -EncodedCommand: no quoting problems, whatever the script contains.
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  return spawnSync(
    path.join(SYSTEM32, "WindowsPowerShell", "v1.0", "powershell.exe"),
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-EncodedCommand",
      encoded,
    ],
    {
      env: { ...childEnv, ...env },
      stdio: ["ignore", stdout, "inherit"],
      windowsHide: true,
    },
  );
}

/** Windows Script Host can be switched off, and VBScript is being phased out. */
function vbscriptWorks() {
  try {
    fs.mkdirSync(GENERATED, { recursive: true });
    const probe = path.join(GENERATED, "probe.vbs");
    fs.writeFileSync(probe, "WScript.Quit 7\r\n");
    const res = spawnSync(
      path.join(SYSTEM32, "cscript.exe"),
      ["//NoLogo", "//B", probe],
      {
        stdio: "ignore",
        windowsHide: true,
        timeout: 20000,
      },
    );
    fs.rmSync(probe, { force: true });
    return res.status === 7;
  } catch (e) {
    return false;
  }
}

function iconWindows() {
  let target;
  let shortcutArgs;
  if (vbscriptWorks()) {
    // wscript.exe has no console, and runs node with its window hidden
    // (style 0), so nothing flashes up. The server itself is started without
    // a console by launch.js. Saved as UTF-16 so any folder name works.
    const vbs = path.join(GENERATED, "Pattern Projector.vbs");
    const command = `"${NODE}" "${LAUNCH_JS}"`.replace(/"/g, '""');
    const text = [
      "' Started by the Pattern Projector shortcut. Made by local/setup.js.",
      `CreateObject("WScript.Shell").Run "${command}", 0, False`,
      "",
    ].join("\r\n");
    fs.writeFileSync(
      vbs,
      Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]),
    );
    target = path.join(SYSTEM32, "wscript.exe");
    shortcutArgs = `"${vbs}"`;
    console.log(
      "The shortcut starts the app through Windows Script Host (no window).",
    );
  } else {
    // Fallback: a hidden PowerShell. It may show briefly; "exit 0" makes
    // sure a Windows Terminal window closes again even after an error.
    target = path.join(SYSTEM32, "WindowsPowerShell", "v1.0", "powershell.exe");
    shortcutArgs = `-NoProfile -NonInteractive -WindowStyle Hidden -Command "& ${psQuote(NODE)} ${psQuote(LAUNCH_JS)}; exit 0"`;
    console.log(
      "Windows Script Host is off, so the shortcut starts the app through a hidden PowerShell.",
    );
  }
  const script = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ws = New-Object -ComObject WScript.Shell
$made = @()
foreach ($dir in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
  if (-not $dir) { continue }
  $file = Join-Path $dir ($env:PP_NAME + '.lnk')
  $lnk = $ws.CreateShortcut($file)
  $lnk.TargetPath = $env:PP_TARGET
  $lnk.Arguments = $env:PP_ARGS
  $lnk.WorkingDirectory = $env:PP_ROOT
  $lnk.IconLocation = $env:PP_ICON + ',0'
  $lnk.WindowStyle = 7
  $lnk.Description = 'Open Pattern Projector'
  $lnk.Save()
  $made += $file
}
$made -join [Environment]::NewLine
`;
  const res = powershell(
    script,
    {
      PP_NAME: NAME,
      PP_TARGET: target,
      PP_ARGS: shortcutArgs,
      PP_ROOT: ROOT,
      PP_ICON: path.join(ICON_DIR, "pattern-projector.ico"),
    },
    "pipe",
  );
  if (res.status !== 0) fail("Couldn't create the desktop shortcut.");
  return String(res.stdout).trim().split(/\r?\n/);
}

// ------------------------------------------------------------------ macOS

function appleScriptString(s) {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function iconMac() {
  const desktop = path.join(os.homedir(), "Desktop");
  fs.mkdirSync(desktop, { recursive: true });
  const app = path.join(desktop, `${NAME}.app`);
  fs.rmSync(app, { recursive: true, force: true });
  // launch.js shows its own message and exits with 1 when something is
  // wrong; any other failure (e.g. Node was uninstalled) is shown here.
  const source = `on run
  try
    do shell script quoted form of ${appleScriptString(NODE)} & " " & quoted form of ${appleScriptString(LAUNCH_JS)}
  on error errMsg number errNum
    if errNum is not 1 then
      display dialog "Pattern Projector could not start." & return & return & errMsg buttons {"OK"} default button 1 with icon caution
    end if
  end try
end run
`;
  // One -e per line: arguments are always read as Unicode, a file may not be.
  const lines = source.split("\n").filter((line) => line.trim() !== "");
  const osaArgs = ["-o", app, ...lines.flatMap((line) => ["-e", line])];
  if (!run("/usr/bin/osacompile", osaArgs))
    fail("Couldn't create the app icon (osacompile failed).");

  // Our icon instead of the generic script icon.
  const resources = path.join(app, "Contents", "Resources");
  const plist = path.join(app, "Contents", "Info.plist");
  fs.copyFileSync(
    path.join(ICON_DIR, "pattern-projector.icns"),
    path.join(resources, "applet.icns"),
  );
  fs.rmSync(path.join(resources, "Assets.car"), { force: true });
  const buddy = "/usr/libexec/PlistBuddy";
  spawnSync(buddy, ["-c", "Delete :CFBundleIconName", plist], {
    stdio: "ignore",
  });
  spawnSync(buddy, ["-c", "Set :CFBundleIconFile applet", plist], {
    stdio: "ignore",
  });
  spawnSync(buddy, ["-c", "Set :CFBundleName Pattern Projector", plist], {
    stdio: "ignore",
  });
  // Changing the bundle invalidates osacompile's ad-hoc signature, which
  // Apple Silicon Macs require: sign it again (ad hoc, no account needed).
  spawnSync("/usr/bin/codesign", ["--force", "--deep", "--sign", "-", app], {
    stdio: "inherit",
  });
  spawnSync("/usr/bin/xattr", ["-cr", app], { stdio: "ignore" });
  spawnSync("/usr/bin/touch", [app], { stdio: "ignore" });
  return [app];
}

// ------------------------------------------------------------------ Linux

function desktopExecArg(s) {
  // Desktop Entry spec: quote the argument, escape " ` $ \ inside it, then
  // escape backslashes again for the string value, and % as %%.
  const quoted = `"${s.replace(/[\\"`$]/g, (c) => `\\${c}`)}"`;
  return quoted.replace(/\\/g, "\\\\").replace(/%/g, "%%");
}

function linuxDesktopDir() {
  const res = spawnSync("xdg-user-dir", ["DESKTOP"], { stdio: "pipe" });
  const dir = res.status === 0 ? String(res.stdout).trim() : "";
  return dir && dir !== os.homedir() ? dir : path.join(os.homedir(), "Desktop");
}

function iconLinux() {
  const entry = `[Desktop Entry]
Type=Application
Version=1.0
Name=${NAME}
Comment=Project sewing patterns at true scale
Exec=${desktopExecArg(NODE)} ${desktopExecArg(LAUNCH_JS)}
Path=${ROOT}
Icon=${path.join(ICON_DIR, "pattern-projector.png")}
Terminal=false
Categories=Graphics;
StartupNotify=false
`;
  const appsDir = path.join(
    process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"),
    "applications",
  );
  const made = [];
  for (const dir of [linuxDesktopDir(), appsDir]) {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "pattern-projector.desktop");
    fs.writeFileSync(file, entry, { mode: 0o755 });
    fs.chmodSync(file, 0o755);
    // GNOME only launches desktop files marked as trusted.
    spawnSync("gio", ["set", file, "metadata::trusted", "true"], {
      stdio: "ignore",
    });
    made.push(file);
  }
  spawnSync("update-desktop-database", [appsDir], { stdio: "ignore" });
  return made;
}

// ------------------------------------------------------------------- main

async function main() {
  console.log(`${NAME}: one-time setup for running on this computer only`);
  checkFolder();
  checkNode();

  step("Stopping Pattern Projector if it is running");
  if ((await launcher.stop()) !== 0) {
    fail(
      "The running copy of Pattern Projector could not be stopped. Restart the computer, then run this setup again.",
    );
  }

  if (!skipInstall) install();
  if (!skipBuild) build();

  step("Creating the desktop icon");
  const made =
    process.platform === "win32"
      ? iconWindows()
      : process.platform === "darwin"
        ? iconMac()
        : iconLinux();
  for (const file of made) console.log(`Created ${file}`);

  if (!noLaunch) {
    step("Opening Pattern Projector to check it works");
    if (!run(NODE, [LAUNCH_JS])) {
      fail(`The app didn't start. Details: ${launcher.SERVER_LOG}`);
    }
  }

  console.log(`
=== Done.

From now on, double-click "${NAME}" on the desktop. It opens
${launcher.APP_URL}
and works without internet. The app only runs on this computer.

If it ever doesn't start, the details are in
${launcher.SERVER_LOG}
`);
}

main().catch((e) => fail(e && e.stack ? e.stack : String(e)));
