// Takes the Chrome Web Store screenshots of the buttons in Teams and Outlook:
// assets/screenshot-teams-1280x800.png and assets/screenshot-outlook-1280x800.png.
//
// Same staging as record.mjs: Chromium loads the real extension/, and every
// request to a real site is answered with a hand-made page from
// scripts/demo/pages (made-up people and content), so nothing reaches
// Microsoft. The store wants 1280x800 PNGs without an alpha channel, so each
// screenshot is flattened to RGB with ffmpeg.
//
// Usage: npm run screenshots   (needs ffmpeg on PATH and `npx playwright install chromium`)
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const DEMO = join(ROOT, "scripts/demo");
const EXTENSION = join(ROOT, "extension");
const SELF_ID = "ifijanjjndpinimkbobdpkejgdepfddf";
const W = 1280;
const H = 800;

const SHOTS = [
  { url: "https://teams.cloud.microsoft/", page: "teams.html", label: "Teams: in each message's hover bar",
    hover: '[data-mid="1764926100000"] [id="content-1764926100000"]', ready: '[data-tab2agent-mid="1764926100000"][data-tab2agent-mode="work"]', out: "assets/screenshot-teams-1280x800.png" },
  { url: "https://outlook.office.com/mail/", page: "outlook.html", label: "Outlook on the web: next to Reactions",
    ready: '[data-tab2agent-mode="wait"]', out: "assets/screenshot-outlook-1280x800.png" },
];

const work = mkdtempSync(join(tmpdir(), "t2a-shots-"));
const context = await chromium.launchPersistentContext(join(work, "profile"), {
  channel: "chromium", // the full build: the headless shell cannot load extensions
  headless: true,
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
});

try {
  await context.route((url) => url.protocol === "http:" || url.protocol === "https:", (route) => route.abort());
  for (const shot of SHOTS) {
    const body = readFileSync(join(DEMO, "pages", shot.page));
    await context.route(new URL(shot.url).origin + "/**", (route) =>
      route.request().resourceType() === "document"
        ? route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body })
        : route.abort());
  }

  for (let i = 0; !context.serviceWorkers().some((w) => w.url().includes(SELF_ID)); i++) {
    if (i > 50) throw new Error("the extension did not load");
    await new Promise((r) => setTimeout(r, 100));
  }

  const page = context.pages()[0] ?? await context.newPage();
  for (const shot of SHOTS) {
    await page.goto(shot.url);
    // Teams shows the buttons only in a hovered message's hover bar.
    if (shot.hover) await page.hover(shot.hover);
    await page.waitForSelector(shot.ready);
    // The same caption the demo video shows, so the picture says where the
    // buttons are.
    await page.evaluate((text) => {
      const tag = document.createElement("div");
      tag.textContent = text;
      tag.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;" +
        "background:#202124;color:#fff;font:600 17px/1 system-ui,-apple-system,'Segoe UI',sans-serif;" +
        "padding:12px 18px;border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.25);pointer-events:none";
      document.documentElement.append(tag);
    }, shot.label);
    await page.waitForTimeout(300);
    const raw = join(work, "raw.png");
    await page.screenshot({ path: raw });
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", raw, "-pix_fmt", "rgb24", join(ROOT, shot.out)]);
    console.log(`wrote ${shot.out}`);
  }
} finally {
  await context.close();
  rmSync(work, { recursive: true, force: true });
}
