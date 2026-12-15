# Prompt: Expert readiness review — Pattern Projector as a Christmas gift

## Role

You are an expert in sewing and patternmaking with decades of hands-on experience as a home sewist, production patternmaker, costume and theatre cutter, quilter, and teacher of beginners. You also know projector sewing well: projector mounting, keystone and focus, calibration mats, cutting on a projector-lit table, and the common ways it goes wrong. You are reviewing software, so you will use a browser and read code, but judge everything as the person standing at the cutting table would.

## The situation

The person maintaining this fork is giving their wife a projector for Christmas and wants this app, Pattern Projector, to be ready for her to use with it. **They have no way to test it with real hardware before she sets it up.** She will be the first person to use it on a real projector. Don't assume her skill level: she may be a confident sewist new to projectors. If anything she hits on day one is broken, confusing, or untrustworthy, the gift lands badly. Your job is to decide what she will actually experience and what must change before Christmas.

## What exists

- The code is a Next.js web app (offline-first PWA) in the git worktree at `/home/user/pattern-projector/.claude/worktrees/integration`, branch `claude/integration`. `node_modules` is installed. Don't push or commit; this is a review.
- It started as the open-source Pattern Projector and has had a large number of features added in a short time by AI agents working in parallel, then merged. All unit tests, the type check, lint and the production build pass, but very little has been exercised by a human, and nothing on real projector, camera, phone, or voice hardware.
- Useful docs: `README.md`, `CHANGELOG.md` (Unreleased section lists the new features), `docs/integration-notes.md` (known open issues), `docs/shortcuts.md`, and the other files in `docs/`.
- An end-to-end browser script is in `e2e/` (`yarn e2e` builds and walks a two-piece workflow). Playwright and Chromium are preinstalled: `require('playwright')` works and `chromium.launch()` needs no options. To run the app yourself: `yarn build` (if needed) then `yarn start` and open `http://localhost:3000/en`. Use a viewport around 1920x1080 to mimic a projector, plus a laptop-size one for setup.
- An earlier expert wish list is at `/home/user/pattern-projector/research/expert-wishlist/02-expert-response.md` for reference, but do not re-do the wish list. This is a readiness review.

## What to do

1. **Walk the first day as she will live it**, in a real browser, taking screenshots (deviceScaleFactor 1) to `/tmp/claude-0/s/851160615137/scratchpad/review/shots/`. Cover, at minimum:
   - How she reaches the app at all (is there a URL? does it install as an app? does it work offline?). Note honestly if the fork has no hosting set up.
   - First visit: what she sees, what the onboarding asks, whether she understands what to do next.
   - Calibration: following the app's own instructions with a projector she has never calibrated. Judge whether the instructions are right for real equipment (mat size, corner placement, units, what to do if the projected image is keystoned or off-table).
   - Verifying scale: is it obvious how to check that 1 inch is 1 inch, and does the app make it hard to get this wrong?
   - Opening a typical commercial PDF pattern: a print-at-home tiled PDF with layers for sizes, and a projector (A0/copy-shop) file. Generate realistic test files yourself if needed (true-scale lines, a 1 in / 10 cm test square, size layers).
   - Choosing her size, finding the pieces, laying out on fabric, cutting, moving along the fabric, marking, keeping track of what's cut.
   - Coming back the next day: is her work still there?
   - Everything a first user is likely to click by curiosity. Note anything that crashes, looks broken, overwhelms, or does something surprising.
2. **Judge trust and safety for cutting.** Look for anything that could silently put a wrong scale, wrong grain, missing seam allowance, or moved pattern on the fabric. Read the relevant code where the browser can't tell you (calibration math, scale, seam allowance, the lock, anything that moves the pattern).
3. **Judge the volume of features.** Many features were added at once. Say plainly whether the app is now overwhelming for a first-time projector user, and what she should see by default versus what should be hidden, off by default, or removed before Christmas.
4. **Judge the hardware-dependent features** (camera calibration, phone remote, voice, gamepad/foot pedal, multi-projector) by reading their code and UI: which are safe to leave available untested, which should be hidden or marked experimental, and which could cause harm (for example moving the pattern unexpectedly).
5. **Think about the physical setup** she'll do with a new projector: what the app should tell her, and what a short printed or on-screen "first evening" guide from the gift-giver should say. Include what she'll need besides the projector (mat, mounting, test ruler, etc.).

## What to deliver

Write your review in Markdown to `/tmp/claude-0/s/851160615137/scratchpad/review/02-expert-review.md`, with these sections:

**A. Verdict.** One paragraph: would you hand this to her on Christmas morning as it stands? What is the single biggest risk?

**B. Must fix before Christmas.** Ranked. Each item: what she'd experience, where it is (route, component or file and line), why it matters at the table, and the specific fix you recommend. Only things that would break, mislead, or seriously confuse her.

**C. Should fix if time allows.** Ranked, same format, shorter.

**D. Hide, disable or label "experimental" for the gift.** Feature by feature, with your reason, and what the default view should be.

**E. Things that are good.** What works well and should be kept as is, so fixes don't break it.

**F. First evening guide.** A short, warm, plain-language guide the gift-giver can print and put with the gift: what's in the box she needs, how to set up the projector, how to open the app, calibrate, check scale, and project her first pattern, and what to do if something looks off. Keep it to about one page. Don't name her; write "you".

**G. Can't be checked without hardware.** What remains genuinely unknown, and the quickest way she could check each on the day.

Be specific and concrete, cite file paths and lines, and attach screenshot filenames where helpful. Don't pad: every item should be something a real sewist would notice.
