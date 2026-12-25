#!/usr/bin/env node
/**
 * verify-local.mjs
 * Audit URL lokal pada 4 breakpoint (1440x900, 1280x720, 768x1024, 390x844).
 * Usage:
 *   npx -y -p playwright node .opencode/skills/web-clone-architect/scripts/verify-local.mjs \
 *     --url "http://127.0.0.1:4173/" --out .tmp-clone/local [--wait 1200] [--storage-state state.json] [--strict]
 */

import fs from "node:fs/promises";
import path from "node:path";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1280", width: 1280, height: 720 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-390", width: 390, height: 844 },
];

function parseArgs(argv) {
  const args = {
    url: "",
    out: ".tmp-clone/local",
    wait: 1200,
    storageState: "",
    strict: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--url" && argv[i + 1]) args.url = argv[++i];
    else if (token === "--out" && argv[i + 1]) args.out = argv[++i];
    else if (token === "--wait" && argv[i + 1]) args.wait = Number(argv[++i]) || 0;
    else if (token === "--storage-state" && argv[i + 1]) args.storageState = argv[++i];
    else if (token === "--strict") args.strict = true;
  }

  return args;
}

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    console.error(
      "Playwright tidak ditemukan. Jalankan dengan:\n" +
        "  npx -y -p playwright node .opencode/skills/web-clone-architect/scripts/verify-local.mjs --url http://127.0.0.1:4173/ --out .tmp-clone/local"
    );
    process.exit(2);
  }
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.url) {
    console.error("Argumen --url wajib diisi.");
    process.exit(1);
  }

  const outDir = path.resolve(args.out);
  await fs.mkdir(outDir, { recursive: true });

  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ headless: true });

  const contextOptions = {
    viewport: { width: 1440, height: 900 },
  };
  if (args.storageState) {
    contextOptions.storageState = path.resolve(args.storageState);
  }

  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();

  const pageErrors = [];
  const consoleErrors = [];
  const failedRequests = [];

  page.on("pageerror", (err) => pageErrors.push(String(err.message || err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("requestfailed", (req) => {
    failedRequests.push({
      url: req.url(),
      method: req.method(),
      failure: req.failure()?.errorText || "failed",
    });
  });

  const overflowViewports = [];
  const viewportResults = [];

  try {
    await page.goto(args.url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
    if (args.wait > 0) await page.waitForTimeout(args.wait);

    let desktopAudit = null;

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(350);

      const metrics = await page.evaluate(() => {
        const scrollWidth = document.documentElement.scrollWidth;
        const innerWidth = window.innerWidth;
        const hasOverflow = scrollWidth > innerWidth + 1;

        const imgs = Array.from(document.querySelectorAll("img"));
        const brokenImages = imgs
          .filter((img) => img.complete && img.naturalWidth === 0)
          .map((img) => img.currentSrc || img.getAttribute("src") || "unknown");

        const buttons = Array.from(document.querySelectorAll("button"));
        const unlabeledIconButtons = buttons.filter((btn) => {
          const text = (btn.textContent || "").trim();
          const hasAria = Boolean(btn.getAttribute("aria-label") || btn.getAttribute("title"));
          const hasIcon = Boolean(btn.querySelector("svg, img"));
          return hasIcon && !text && !hasAria;
        }).length;

        return {
          scrollWidth,
          innerWidth,
          hasOverflow,
          brokenImages,
          unlabeledIconButtons,
        };
      });

      if (metrics.hasOverflow) {
        overflowViewports.push(`${vp.name} (${metrics.scrollWidth}px > ${metrics.innerWidth}px)`);
      }

      const screenshotFile = `${vp.name}.png`;
      await page.screenshot({ path: path.join(outDir, screenshotFile), fullPage: false });

      viewportResults.push({
        ...vp,
        screenshot: screenshotFile,
        ...metrics,
      });

      if (vp.name === "desktop-1440") {
        desktopAudit = await page.evaluate(() => {
          const parseRgb = (str) => {
            const m = String(str || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
            if (!m) return null;
            return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
          };
          const luminance = ({ r, g, b }) => {
            const channel = (c) => {
              const s = c / 255;
              return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
            };
            return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
          };
          const contrastRatio = (fg, bg) => {
            if (!fg || !bg) return null;
            const l1 = luminance(fg);
            const l2 = luminance(bg);
            const lighter = Math.max(l1, l2);
            const darker = Math.min(l1, l2);
            return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
          };

          const styleOf = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const cs = getComputedStyle(el);
            return {
              fontFamily: cs.fontFamily,
              fontSize: cs.fontSize,
              fontWeight: cs.fontWeight,
              lineHeight: cs.lineHeight,
              color: cs.color,
              backgroundColor: cs.backgroundColor,
            };
          };

          const bodyCs = getComputedStyle(document.body);
          let bgRgb = parseRgb(bodyCs.backgroundColor);
          if (!bgRgb || bgRgb.a === 0) {
            bgRgb = parseRgb(getComputedStyle(document.documentElement).backgroundColor);
          }
          const fgRgb = parseRgb(bodyCs.color);

          const radiusCounts = new Map();
          for (const el of Array.from(document.querySelectorAll("*")).slice(0, 800)) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            const r = getComputedStyle(el).borderRadius;
            if (r && r !== "0px") {
              radiusCounts.set(r, (radiusCounts.get(r) || 0) + 1);
            }
          }
          const topRadii = [...radiusCounts.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
            .map(([value, count]) => ({ value, count }));

          const loadedFonts = Array.from(document.fonts || [])
            .filter((f) => f.status === "loaded")
            .map((f) => ({ family: f.family.replace(/^["']|["']$/g, ""), weight: f.weight }));
          const uniqueFonts = [...new Map(loadedFonts.map((f) => [`${f.family}:${f.weight}`, f])).values()];

          const headerEl = document.querySelector("header, [role='banner']");
          return {
            title: document.title,
            fonts: uniqueFonts,
            colors: {
              bodyBackground: bodyCs.backgroundColor,
              bodyText: bodyCs.color,
            },
            bodyContrastRatio: contrastRatio(fgRgb, bgRgb),
            radii: {
              dominant: topRadii[0]?.value || null,
              top: topRadii,
            },
            typography: {
              body: styleOf("body"),
              h1: styleOf("h1"),
              h2: styleOf("h2"),
              h3: styleOf("h3"),
              p: styleOf("p"),
              button: styleOf("button"),
            },
            layout: {
              headerHeight: headerEl ? `${Math.round(headerEl.getBoundingClientRect().height)}px` : null,
            },
          };
        });
      }
    }

    const desktopBroken = viewportResults[0]?.brokenImages || [];
    const desktopUnlabeled = viewportResults[0]?.unlabeledIconButtons || 0;

    const report = {
      url: args.url,
      capturedAt: new Date().toISOString(),
      ...desktopAudit,
      pageErrors,
      consoleErrors,
      failedRequests,
      overflowViewports,
      brokenImages: desktopBroken,
      unlabeledIconButtons: desktopUnlabeled,
      viewports: viewportResults,
    };

    await fs.writeFile(path.join(outDir, "report.json"), JSON.stringify(report, null, 2), "utf8");

    console.log(`Verifikasi lokal selesai -> ${outDir}`);
    console.log(`- pageErrors: ${pageErrors.length}`);
    console.log(`- consoleErrors: ${consoleErrors.length}`);
    console.log(`- failedRequests: ${failedRequests.length}`);
    console.log(`- overflowViewports: ${overflowViewports.length}`);
    console.log(`- brokenImages: ${desktopBroken.length}`);
    console.log(`- unlabeledIconButtons: ${desktopUnlabeled}`);
    console.log(`- bodyContrastRatio: ${report.bodyContrastRatio ?? "n/a"}`);

    if (args.strict) {
      const hasIssue =
        pageErrors.length > 0 ||
        consoleErrors.length > 0 ||
        overflowViewports.length > 0 ||
        desktopBroken.length > 0;
      if (hasIssue) {
        process.exitCode = 1;
      }
    }
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("verify-local gagal:", err);
  process.exit(1);
});
