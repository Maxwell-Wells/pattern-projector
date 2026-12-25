# Deploying the gift version

> **Hosting is optional now.** The simplest gift setup runs the app on her laptop only, from a desktop icon, with no hosting, account or internet needed afterwards: see [run-locally.md](run-locally.md). Use this page only if you'd rather host it on Vercel, for example to use it from several devices or to pair a phone as a remote.

The app needs a small Node server, because `middleware.ts` picks the language and redirects `/` to `/en`. Static hosting won't work. Vercel's free Hobby plan runs it as is. The service worker, "Install App" and full-screen handling also need HTTPS, which Vercel provides.

`vercel.json` holds the build settings, so nothing needs to be typed into Vercel:

- the install skips the Cypress binary download, which is only needed for tests;
- the build runs `next build` only, without the `prettier --write` step of `yarn build`;
- `package.json` asks for Node 22.

## 1. Put the app on Vercel (once, about 10 minutes)

1. Sign in at vercel.com with the GitHub account that owns the fork (`Maxwell-Wells/pattern-projector`).
2. Choose **Add New… → Project** and **Import** the `pattern-projector` repository. Allow Vercel to read the repository if it asks.
3. On the configuration screen, leave everything as it is. The framework shows "Next.js" and the root directory is `./`. You don't need environment variables. Press **Deploy**.
4. Once it has deployed, open the project's **Settings → Git**. Set **Production Branch** to `claude/gift-ready` and save. Then go to **Deployments**, open the menu (⋯) on the newest `claude/gift-ready` deployment and choose **Promote to Production**. If it isn't listed yet, push any commit to the branch, or use **Redeploy**.
5. Note the production address, for example `https://pattern-projector-xyz.vercel.app`. This is the address to write on the printed guide. Optionally rename it under **Settings → Domains**.
6. Leave **Analytics** and **Speed Insights** switched off. The app makes no requests to other sites, and these would add tracking.

To check it, open `https://<address>/en/calibrate`. The calibration grid and "Step 1 of 8" guide should appear.

Later pushes to `claude/gift-ready` deploy automatically. If you'd rather freeze the gift, switch off automatic deployments in **Settings → Git**, or stop pushing to that branch.

## 2. Install it on her laptop (in Chrome or Edge, while online)

1. Open `https://<address>/en`. Use the `/en/...` address, so the app stays in English even if the browser is set to another language: other translations are incomplete.
2. Press **Install App** at the top of the page, or the install icon at the right of the address bar. Confirm. The app opens in its own window and gets a desktop / Start menu / Dock icon called "Pattern Projector".
3. While still online, open each page once in that window. Each page is stored for offline use the first time it is opened:

   - `https://<address>/en` (home)
   - `https://<address>/en/calibrate` (the app itself; the installed icon opens this page)
   - `https://<address>/en/projects`
   - `https://<address>/en/projects/instructions`
   - `https://<address>/en/digitize`
   - `https://<address>/en/remote`

   On `/en/calibrate`, wait until the grid is drawn, then open a PDF once (any pattern), press **Project** → **Project anyway**, and let the pattern appear. This loads the PDF reader code into the offline store too. Then go back with **Calibrate**.

4. Test offline: turn off Wi-Fi, close the app window, and open "Pattern Projector" from its icon. The calibration page should open. Turn Wi-Fi back on.
5. Pin the app to the taskbar / Dock, and add a bookmark to `https://<address>/en/calibrate` in Chrome as a fallback.

Don't clear the browser's site data for this address: calibrations, settings and the last pattern are stored there.

## Run it on the laptop without hosting

[run-locally.md](run-locally.md) has setup scripts that do this and create a desktop icon. By hand, it needs Node 22 and a terminal:

```sh
git clone https://github.com/Maxwell-Wells/pattern-projector.git
cd pattern-projector
git checkout claude/gift-ready
CYPRESS_INSTALL_BINARY=0 yarn install --frozen-lockfile
yarn next build
yarn start   # then open http://localhost:3000/en/calibrate
```

`localhost` counts as a secure origin, so installing and offline use work there too. The server must be running whenever the app is used. Note that `yarn start` listens on port 3000 on every network interface, while the setup scripts use `localhost:3737` only. The browser keeps calibrations per address, so pick one and stick to it.
