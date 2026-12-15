/* eslint-disable no-console, @typescript-eslint/no-var-requires */
/**
 * End-to-end walk of the core pattern-piece workflow in a real browser.
 *
 *   yarn e2e           # builds, starts `next start` on port 3141, runs, stops
 *   E2E_BASE=http://localhost:3000 node e2e/piece-workflow.js   # existing server
 *
 * First the gift checks: the calibration guide's orientation step, Project
 * blocked until calibrated ("Calibrate now" / "Project anyway") and Simple
 * mode as the default (then switched off for the piece walk).
 * Open a generated PDF with two pieces -> auto-detect one, lasso the other
 * -> set grainlines -> cut quantity -> seam allowance -> fabric layout ->
 * step pieces with N/P and Page Down/Up -> mark cut / undo cut -> reload and
 * check that pieces, grainlines and cut marks persist -> export a tiled PDF.
 * Also loads the projects and remote pages. Fails on any console error and
 * on any request to a host other than localhost. Not part of the jest suite.
 * Needs Playwright with Chromium (not a project dependency). Screenshots
 * (deviceScaleFactor 1), the test PDF and the export go to E2E_SHOTS
 * (default: <tmp>/pattern-projector-e2e). E2E_DEBUG=1 prints more detail.
 */
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch (e) {
  console.error(
    "Playwright is not installed. It is not a project dependency: install it globally (npm i -g playwright && npx playwright install chromium) or put it on NODE_PATH.",
  );
  process.exit(2);
}
const fs = require("fs");
const os = require("os");
const path = require("path");
const { makeTestPattern, PIECES, PAGE } = require("./make-test-pattern");

const BASE = process.env.E2E_BASE || "http://localhost:3141";
const OUT =
  process.env.E2E_SHOTS || path.join(os.tmpdir(), "pattern-projector-e2e");
const FILE = "e2e-pattern.pdf";

const failures = [];
function check(ok, what) {
  if (process.env.E2E_DEBUG)
    console.log(`  [${new Date().toISOString().slice(17, 23)}]`);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const pdfPath = path.join(OUT, FILE);
  await makeTestPattern(pdfPath);

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
  });
  if (process.env.E2E_DEBUG) {
    // Log the JS stack of React's update-loop warning (names the effect).
    await context.addInitScript(() => {
      const orig = console.error;
      console.error = (...args) => {
        if (String(args[0]).includes("Maximum update depth"))
          orig("STACK " + new Error().stack);
        orig(...args);
      };
    });
  }
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.on("console", (m) => {
    if (m.type() === "error") {
      errors.push(`[${page.url()}] ${m.text()}`);
      if (process.env.E2E_DEBUG)
        console.log("  console error:", m.text().slice(0, 3000));
    }
  });
  page.on("pageerror", (e) => errors.push(`[pageerror] ${e.message}`));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.protocol === "data:" || u.protocol === "blob:") return;
    if (!["localhost", "127.0.0.1"].includes(u.hostname))
      external.push(r.url());
  });
  let n = 0;
  const shot = (name) =>
    page.screenshot({
      path: path.join(OUT, `${String(++n).padStart(2, "0")}-${name}.png`),
    });
  const pause = (ms = 400) => page.waitForTimeout(ms);
  const doc = () =>
    page.evaluate((f) => {
      const raw = localStorage.getItem(`pieces:${f}`);
      return raw ? JSON.parse(raw) : null;
    }, FILE);
  const button = (name) => page.getByRole("button", { name }).first();

  // PDF point -> screen point, from the rendered page canvas.
  async function toScreen([x, y]) {
    const box = await page
      .locator(".react-pdf__Page__canvas")
      .first()
      .boundingBox();
    return {
      x: box.x + (x / PAGE.width) * box.width,
      y: box.y + ((PAGE.height - y) / PAGE.height) * box.height,
    };
  }
  async function clickPdf(pt, opts) {
    const s = await toScreen(pt);
    await page.mouse.click(s.x, s.y, opts);
  }

  // ------------------------------------------- calibration guide (gift)
  await page.goto(`${BASE}/en/calibrate`, { waitUntil: "networkidle" });
  await pause(800);
  const card = page.locator('[role=dialog][aria-modal="false"]');
  check(
    await card.getByText("Step 1 of 8").isVisible(),
    "first visit opens the 8-step calibration guide",
  );
  for (let i = 0; i < 3; i++) {
    await card.getByRole("button", { name: "Next", exact: true }).click();
    await pause(250);
  }
  check(
    await card.getByText("Check the image isn't mirrored").isVisible(),
    "step 4 is the orientation check",
  );
  check(
    (await card.getByRole("button", { name: "Next", exact: true }).count()) ===
      0,
    "the orientation check has no plain Next",
  );
  await shot("orientation-check");
  await card.getByRole("button", { name: /backwards or upside down/ }).click();
  await pause(250);
  check(
    await card.getByText(/projection mode in its own menu/).isVisible(),
    "answering no explains the projector's Front / Rear / Ceiling mode",
  );
  await card.getByRole("button", { name: "Yes, it reads normally" }).click();
  await pause(250);
  check(
    await card.getByText("Is it rectangular?").isVisible(),
    "answering yes moves on to the keystone step",
  );
  await card.getByRole("button", { name: "Skip guide" }).click();
  await pause(250);
  check(
    await card
      .getByText(/Have you used a projector for sewing before/)
      .isVisible(),
    "skipping on the first visit asks first",
  );
  await card.getByRole("button", { name: "No, show me the guide" }).click();
  await pause(250);
  check(
    await card.getByText("Is it rectangular?").isVisible(),
    "'No, show me the guide' stays in the guide",
  );

  // ------------------------------------ Project is blocked until calibrated
  await page.locator("input[type=file]").first().setInputFiles(pdfPath);
  await pause(1500);
  const blockTitle = page.getByText("Calibrate before you project");
  await button(/^Project$/).click();
  await pause(500);
  check(
    await blockTitle.isVisible(),
    "Project with the default grid shows 'Calibrate before you project'",
  );
  await shot("project-blocked");
  await button("Calibrate now").click();
  await pause(500);
  check(
    !(await blockTitle.isVisible()) &&
      (await button(/^Project$/).isVisible()) &&
      (await card.isVisible()),
    "'Calibrate now' stays in calibration with the guide open",
  );
  await button(/^Project$/).click();
  await pause(500);
  check(await blockTitle.isVisible(), "Project asks again");
  await button("Project anyway").click();
  await pause(1200);

  // ---------------------------------------------------------------- open
  const cont = page.getByRole("button", { name: /^Continue$/ });
  if ((await cont.count()) && (await cont.first().isVisible())) {
    await cont.first().click();
    await pause(500);
  }
  await page.waitForSelector(".react-pdf__Page__canvas");
  await pause(800);
  check(
    await button(/^Calibrate$/).isVisible(),
    "'Project anyway' projects the pattern",
  );
  await shot("projecting");

  // ------------------------------------------- Simple mode is the default
  check(
    (await page
      .getByRole("button", { name: "Show pattern pieces" })
      .count()) === 0 &&
      (await page
        .getByRole("button", { name: "Show fabric layout" })
        .count()) === 0,
    "simple mode hides pattern pieces and fabric layout",
  );
  check(
    (await page.getByRole("button", { name: /Camera tools/ }).count()) === 0,
    "camera tools are not rendered",
  );
  check(
    await page
      .getByRole("toolbar")
      .getByRole("button", { name: /^Invert colors/ })
      .isVisible(),
    "invert is in the header",
  );
  await button(/More tools/).click();
  await pause(300);
  const more = page.getByRole("group", { name: /More tools/ });
  check(
    (await more.getByText(/Multi-projector|Connect remote|Voice/).count()) ===
      0,
    "More tools has no experimental hardware in simple mode",
  );
  await shot("simple-more-tools");
  await more.getByRole("button", { name: /Show all tools/ }).click();
  await pause(400);
  const simpleBox = page.getByRole("checkbox", { name: /Simple mode/ });
  check(await simpleBox.isChecked(), "Help → Settings: Simple mode is on");
  await simpleBox.uncheck();
  await pause(400);
  check(
    await page.getByRole("button", { name: "Show pattern pieces" }).isVisible(),
    "unticking Simple mode shows all tools",
  );
  await button(/More tools/).click();
  await pause(300);
  check(
    await more.getByText(/Multi-projector \(experimental\)/).isVisible(),
    "experimental tools are labelled when shown",
  );
  await page.keyboard.press("Escape");
  await pause(200);
  await button("Collapse panel").click();
  await pause(300);

  // ------------------------------------------------------- create pieces
  await button("Show pattern pieces").click();
  await pause(500);
  await button("Auto-detect").click();
  await clickPdf(PIECES[0].inside);
  await page
    .waitForFunction(
      (f) =>
        (JSON.parse(localStorage.getItem(`pieces:${f}`) || "{}").pieces || [])
          .length >= 1,
      FILE,
      { timeout: 15000 },
    )
    .catch(() => {});
  await pause(600);
  let d = await doc();
  check(d?.pieces?.length === 1, "auto-detect created piece 1");
  await shot("autodetect");

  await button("Lasso / outline").click();
  for (const pt of PIECES[1].outline) {
    await clickPdf(pt);
    await pause(120);
  }
  await page.keyboard.press("Enter");
  await pause(800);
  d = await doc();
  check(
    d?.pieces?.length === 2,
    "lasso (Enter closes the outline) created piece 2",
  );
  await shot("lasso");

  // ------------------------------------------------ grainline, name, cuts
  const panel = page.locator("menu").filter({ hasText: "Pattern pieces" });
  for (let i = 0; i < 2; i++) {
    await panel
      .getByRole("button", { name: new RegExp(`^${i + 1}\\. `) })
      .click();
    await pause(300);
    await panel.getByPlaceholder("Piece").fill(PIECES[i].name);
    await panel.getByRole("button", { name: "Set grainline" }).first().click();
    await clickPdf(PIECES[i].grain[0]);
    await pause(150);
    await clickPdf(PIECES[i].grain[1]);
    await pause(400);
  }
  await panel.getByRole("button", { name: /^1\. / }).click();
  await panel.getByLabel("Quantity").fill("2");
  await panel.getByLabel("Copies").selectOption({ label: "pair" });
  await pause(500);
  d = await doc();
  check(
    d.pieces.every((p, i) => p.name === PIECES[i].name),
    "pieces named",
  );
  check(
    d.pieces.every((p) => Array.isArray(p.grainline)),
    "grainlines set on both pieces",
  );
  check(
    d.pieces[0].cuts[0].quantity === 2 &&
      d.pieces[0].cuts[0].mirrorRule === "pair",
    "cut quantity 2 (pair) on piece 1",
  );
  await shot("grain-and-cuts");

  // ------------------------------------------------------ seam allowance
  await panel.getByRole("button", { name: "Allowances", exact: true }).click();
  await pause(400);
  await panel.getByRole("button", { name: "Use these defaults" }).click();
  await pause(300);
  await panel.getByRole("button", { name: "Add seam allowance" }).click();
  await pause(800);
  d = await doc();
  check(Boolean(d.pieces[0].seam), "seam allowance added to piece 1");
  check(
    await page.evaluate(
      (f) => localStorage.getItem(`seamDefaults:${f}`) !== null,
      FILE,
    ),
    "project seam defaults saved",
  );
  await shot("seam-allowance");
  // ------------------------------------------------------- fabric layout
  await button("Show fabric layout").click();
  await pause(600);
  await button("Open layout planner").click();
  await pause(800);
  await button("New fabric").click();
  await pause(600);
  await button("Nest all unlocked").click();
  await page
    .getByText(/2 of 2 placed/)
    .first()
    .waitFor({ timeout: 15000 })
    .catch(() => {});
  check(
    await page
      .getByText(/2 of 2 placed/)
      .first()
      .isVisible(),
    "auto-nest placed both pieces",
  );
  // 5.02 in long piece + 2 x 1.5 cm seam allowance: the cut line is laid out.
  check(
    await page
      .getByText(/Length used: 6\.2 in/)
      .first()
      .isVisible(),
    "layout uses the cut line (length 6.2 in with 1.5 cm allowance)",
  );
  await shot("layout-nested");
  await button("Close").click();
  await pause(600);
  await shot("layout-panel");
  await page.getByLabel("Project layout").check();
  await pause(800);
  await shot("layout-projected");
  await page.getByLabel("Project layout").uncheck();
  await pause(400);
  await button("Hide fabric layout").click();
  await pause(300);

  // ------------------------------------------- step pieces, mark/undo cut
  const blur = () => page.evaluate(() => document.activeElement?.blur());
  const current = async () => {
    const x = await doc();
    return x.pieces.findIndex((p) => p.id === x.currentId);
  };
  await blur();
  await page.keyboard.press("n");
  await pause(300);
  const afterN = await current();
  await page.keyboard.press("p");
  await pause(300);
  const afterP = await current();
  console.log("steps", afterN, afterP);
  check(
    afterN !== afterP && afterN >= 0 && afterP >= 0,
    `N/P step pieces (${afterN} -> ${afterP})`,
  );
  await page.keyboard.press("PageDown");
  await pause(300);
  const afterPgDn = await current();
  await page.keyboard.press("PageUp");
  await pause(300);
  const afterPgUp = await current();
  check(
    afterPgDn !== afterPgUp && afterPgUp === afterP,
    `Page Down/Up step pieces (${afterPgDn} -> ${afterPgUp})`,
  );
  await shot("stepped");

  // Select Front (cut 2, pair), mark both copies, undo one.
  for (let i = 0; i < 4 && (await current()) !== 0; i++) {
    await page.keyboard.press("n");
    await pause(300);
    if (process.env.E2E_DEBUG) console.log("  current", await current());
  }
  check((await current()) === 0, "Front selected for cutting");
  const cutCount = async (i) =>
    (await doc()).pieces[i].cuts[0].cutAt.filter((t) => t !== null).length;
  await page.keyboard.press("x");
  await pause(300);
  check((await cutCount(0)) === 1, "X marks one copy cut");
  await page.keyboard.press("b");
  await pause(300);
  check(
    (await cutCount(0)) === 2,
    "B (clicker mark cut) marks the second copy",
  );
  await shot("marked-cut");
  await page.keyboard.press("u");
  await pause(300);
  check((await cutCount(0)) === 1, "U undoes the last cut mark");
  await shot("undo-cut");

  // ------------------------------------------------- reload and persist
  const before = await doc();
  await page.reload({ waitUntil: "networkidle" });
  await pause(2500);
  const contAgain = page.getByRole("button", { name: /^Continue$/ });
  if ((await contAgain.count()) && (await contAgain.first().isVisible())) {
    await contAgain.first().click();
    await pause(500);
  }
  await shot("after-reload");
  d = await doc();
  check(d?.pieces?.length === 2, "pieces persist after reload");
  check(
    JSON.stringify(
      d.pieces.map((p) => [p.name, p.grainline, p.cuts, Boolean(p.seam)]),
    ) ===
      JSON.stringify(
        before.pieces.map((p) => [
          p.name,
          p.grainline,
          p.cuts,
          Boolean(p.seam),
        ]),
      ),
    "names, grainlines, cut marks and seam allowance persist after reload",
  );
  const restored = await page.locator(".react-pdf__Page__canvas").count();
  check(restored > 0, "the pattern file is reopened after reload");

  // ------------------------------------------------------ export tiled PDF
  await button("Export pieces").click();
  await pause(600);
  await shot("export-panel");
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60000 }),
    page
      .getByRole("button", { name: /Tiled PDF/ })
      .first()
      .click(),
  ]);
  const tiledPath = path.join(OUT, download.suggestedFilename());
  await download.saveAs(tiledPath);
  const tiled = fs.readFileSync(tiledPath);
  const { PDFDocument } = require("@cantoo/pdf-lib");
  const tiledDoc = await PDFDocument.load(tiled);
  check(
    tiled.subarray(0, 5).toString() === "%PDF-" && tiledDoc.getPageCount() >= 2,
    `tiled PDF exported (${download.suggestedFilename()}, ${tiledDoc.getPageCount()} pages)`,
  );
  await shot("exported");

  // ------------------------------------------------ projects and remote
  await page.goto(`${BASE}/en/projects`, { waitUntil: "networkidle" });
  await pause(800);
  await page
    .getByPlaceholder(/Optional, defaults to the file name/)
    .fill("E2E project");
  await page.locator("input[type=file]").first().setInputFiles(pdfPath);
  await page
    .getByText("E2E project")
    .first()
    .waitFor({ timeout: 10000 })
    .catch(() => {});
  check(
    await page.getByText("E2E project").first().isVisible(),
    "projects page: project created from the pattern file",
  );
  await shot("projects");
  await page.goto(`${BASE}/en/remote`, { waitUntil: "networkidle" });
  await pause(800);
  check(
    (await page.locator("body").innerText()).length > 0,
    "remote page loads",
  );
  await shot("remote");

  if (process.env.E2E_DEBUG)
    console.log(
      JSON.stringify(
        d?.pieces?.map((p) => ({
          name: p.name,
          n: p.outline.length,
          grain: p.grainline,
          cuts: p.cuts,
        })),
        null,
        0,
      ),
    );

  await browser.close();
  console.log(`console errors: ${errors.length}`);
  errors.slice(0, 20).forEach((e) => console.log("  ", e.slice(0, 300)));
  console.log(`external requests: ${external.length}`);
  external.slice(0, 20).forEach((e) => console.log("  ", e));
  if (errors.length) failures.push("console errors");
  if (external.length) failures.push("external requests");
  console.log(failures.length ? `FAILED: ${failures.join("; ")}` : "PASSED");
  process.exitCode = failures.length ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
