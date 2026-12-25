# Run Pattern Projector on your own computer (no hosting)

This sets up Pattern Projector so it runs only on one laptop, from an icon on the desktop. No website, no account and no internet are needed afterwards. The person setting it up does the steps below once (about 15 minutes, most of it waiting). After that, she only ever double-clicks the **Pattern Projector** icon.

The icon is a white rounded square with a black outline cube and the letters "PP" on it.

## What happens when she double-clicks the icon

1. A small program checks whether Pattern Projector is already running. If it isn't, it starts it in the background. Nothing extra appears on screen.
2. After a second or two, Pattern Projector opens in its own window: Chrome or Edge without tabs or an address bar. If neither browser is installed, it opens in the normal browser instead.
3. The window opens on the calibration page, with the "Step 1 of 8" guide the first time.

Double-clicking again while it is running just opens another window. Closing the window leaves the app running quietly in the background (it uses very little) until the computer is shut down or restarted. The next double-click starts it again.

The app can only be reached from this laptop. It doesn't listen on the network, so no firewall question appears, and it makes no requests to other websites. Calibrations, settings and the last pattern are saved in the browser on this laptop, as before.

## Before you start

- **Chrome or Edge.** Windows always has Edge. On a Mac, install Google Chrome if it isn't there yet: Safari works, but the app window without tabs needs Chrome or Edge.
- **Node.js**, the engine that runs the app. Install it once:

  1. Go to <https://nodejs.org/en/download>.
  2. Pick version **22** (marked "LTS") and download the installer for the computer: the **Windows Installer (.msi)** or the **macOS Installer (.pkg)**. On Linux, use the distribution's package manager or the same page.
  3. Run the installer and keep all the default options. No other tools are needed: if it offers "Tools for Native Modules", leave that unticked.

  Newer versions (24, 26) work too, and the setup tells you if the version is too old. Version 22 is the one the app is tested with.

- **Internet**, for the setup only. It downloads a few hundred MB, and the app folder grows to about 1 GB.

## 1. Download the app

Either:

- **ZIP (easiest):** open <https://github.com/Maxwell-Wells/pattern-projector/tree/claude/gift-ready>, press the green **Code** button, then **Download ZIP**. Unzip it: on Windows, right-click the ZIP → **Extract All…**; on a Mac, double-click it.
- **Git:** `git clone -b claude/gift-ready https://github.com/Maxwell-Wells/pattern-projector.git`

Then **move the folder to its permanent place before running the setup**, because the icon will point there:

- Windows: for example `Documents\pattern-projector`.
- Mac: straight into the home folder (the one with the house icon), for example `/Users/<name>/pattern-projector`. If it stays in Documents, Desktop or Downloads, macOS asks once whether "Pattern Projector" may access that folder. Pressing **Allow** is fine too.
- Linux: anywhere in the home folder.

Don't rename or move the folder afterwards. If you do, run the setup again.

## 2. Run the setup for this computer

The setup checks Node.js, downloads what the app needs, builds it, puts the icon on the desktop and opens the app once, so you can see it works. A lot of text scrolls past. Warnings, and an error about an optional part called "canvas", are normal. Only the last lines matter: they say **Done** or explain what went wrong.

You don't need administrator rights.

### Windows

1. Open the folder, then the `local` folder.
2. Double-click **`setup-windows.bat`**.
   - If a blue "Windows protected your PC" box appears, press **More info** → **Run anyway**. It appears because the file was downloaded.
3. Wait for **Done**, then press a key to close the window.

The icon appears on the desktop and in the Start menu as **Pattern Projector**. You can right-click it in the Start menu → **Pin to taskbar**.

### Mac

1. Open **Terminal** (Applications → Utilities → Terminal).
2. Type `bash ` (with a space after it), then drag the file **`setup-mac.command`** from the `local` folder into the Terminal window, and press Return.

   (Double-clicking `setup-mac.command` also works, but macOS usually blocks downloaded scripts. If it says it "cannot be opened", use the Terminal way above, or allow it under System Settings → Privacy & Security → **Open Anyway**.)

3. Wait for **Done**.

A **Pattern Projector** app appears on the desktop. Drag it onto the Dock to keep it there too. The first time it opens, macOS may ask whether it may control or access something: press **OK** or **Allow**.

### Linux

1. Open a terminal in the folder.
2. Run `bash local/setup-linux.sh`.

The icon appears on the desktop and in the applications menu. On GNOME, if the desktop icon shows a warning, right-click it → **Allow Launching** once.

## 3. Check it

When the setup finishes, the app opens on its own. Check that the calibration grid and the "Step 1 of 8" guide appear. Close the window and open it again from the desktop icon.

For the projector: drag the window onto the projector's screen and press the full-screen button (the four corners, top left). Full screen works in the app window like in a normal browser window.

To check that it works without internet: turn off Wi-Fi, double-click the icon, and the calibration page should open. Turn Wi-Fi back on.

## If it doesn't start

Double-clicking the icon shows a message when something is wrong. Common causes:

| Message                                                         | What to do                                                                           |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| "isn't set up on this computer yet, or its setup didn't finish" | Run the setup again (step 2). Also after moving or renaming the folder.              |
| "didn't start within 90 seconds" or "stopped while starting"    | Restart the laptop and try again. If it keeps happening, look at the log (below).    |
| "Another program … is using the connection"                     | Restart the laptop. Some other program uses port 3737.                               |
| Nothing happens at all                                          | Node.js may have been uninstalled. Reinstall it (see above) and run the setup again. |

The details are written to two files inside the app folder:

- `local/logs/server.log`: what the app itself printed (errors appear here).
- `local/logs/launcher.log`: each double-click: whether it started the app, which browser it opened.

To stop the background app by hand (rarely needed): open a terminal in the folder and run `node local/launch.js --stop`. `node local/launch.js --status` says whether it is running. Restarting the laptop stops it too.

## Updating later

Download the newer version into the **same** folder (or `git pull`) and run the setup again. Her calibrations and settings are kept: they are stored in the browser for the address `http://localhost:3737`, which never changes.

Don't clear the browser's site data for `localhost`: that erases her calibrations, settings and last pattern.

## Technical notes

- The setup runs `yarn install --frozen-lockfile` (through `npx yarn@1.22.22` if yarn isn't installed, with `CYPRESS_INSTALL_BINARY=0`, ignoring the Node 22 engine pin) and `next build`, then makes the icon: a `.lnk` shortcut on Windows (via Windows Script Host so no window flashes, or a hidden PowerShell if Script Host is switched off), an AppleScript `.app` (made with `osacompile`) on a Mac, a `.desktop` file on Linux. Its code is in `local/setup.js`.
- The icon runs `local/launch.js` with the Node.js found during setup. It starts `next start -H localhost -p 3737` in the background if nothing answers on that port, waits for it, and opens `http://localhost:3737/en/calibrate` with `--app=` in Chrome or Edge. The server binds to 127.0.0.1 only. `localhost` is used rather than `127.0.0.1` because Next.js 13.4 answers every page with an error when started with `-H 127.0.0.1` (see the comment in `launch.js`).
- `localhost` counts as a secure origin, so the service worker (offline use), full screen and the other browser features work as they do on HTTPS. Next.js telemetry is switched off.
- The companion remote works between two windows on the same laptop. A phone can't open the app, because the app isn't reachable from the network.
