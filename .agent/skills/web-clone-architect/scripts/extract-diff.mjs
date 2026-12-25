#!/usr/bin/env node
/**
 * extract-diff.mjs
 * Membandingkan report.json referensi vs lokal tanpa dependensi eksternal.
 * Usage:
 *   node .opencode/skills/web-clone-architect/scripts/extract-diff.mjs \
 *     --ref .tmp-clone/ref/report.json \
 *     --local .tmp-clone/local/report.json \
 *     --out .tmp-clone/diff-report.md
 */

import fs from "node:fs/promises";
import path from "node:path";

function parseArgs(argv) {
  const args = { ref: "", local: "", out: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--ref" && argv[i + 1]) args.ref = argv[++i];
    else if (token === "--local" && argv[i + 1]) args.local = argv[++i];
    else if (token === "--out" && argv[i + 1]) args.out = argv[++i];
  }
  return args;
}

function parseRgb(str) {
  const m = String(str || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function rgbDistance(a, b) {
  const ra = parseRgb(a);
  const rb = parseRgb(b);
  if (!ra || !rb) return null;
  const dr = ra[0] - rb[0];
  const dg = ra[1] - rb[1];
  const db = ra[2] - rb[2];
  return Number(Math.sqrt(dr * dr + dg * dg + db * db).toFixed(1));
}

function parsePx(str) {
  const n = Number.parseFloat(String(str || ""));
  return Number.isFinite(n) ? n : null;
}

function primaryFont(fontFamily) {
  if (!fontFamily) return "n/a";
  return String(fontFamily).split(",")[0].replace(/^["']|["']$/g, "").trim();
}

function statusFromDelta(delta, passMax, warnMax) {
  if (delta === null) return "WARN";
  if (delta <= passMax) return "PASS";
  if (delta <= warnMax) return "WARN";
  return "FIX";
}

function compareFontSize(label, refVal, localVal) {
  const r = parsePx(refVal);
  const l = parsePx(localVal);
  if (r === null && l === null) return null;
  const diff = r !== null && l !== null ? Number(Math.abs(r - l).toFixed(1)) : null;
  return {
    metric: `Ukuran Font \`${label}\``,
    ref: refVal || "n/a",
    local: localVal || "n/a",
    delta: diff === null ? "n/a" : `±${diff}px`,
    status: statusFromDelta(diff, 2, 5),
  };
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.ref || !args.local) {
    console.error("Argumen --ref dan --local wajib diisi.");
    process.exit(1);
  }

  const ref = JSON.parse(await fs.readFile(path.resolve(args.ref), "utf8"));
  const local = JSON.parse(await fs.readFile(path.resolve(args.local), "utf8"));

  const rows = [];

  // 1. Font utama
  const refFont = primaryFont(ref.typography?.body?.fontFamily);
  const localFont = primaryFont(local.typography?.body?.fontFamily);
  rows.push({
    metric: "Font Utama (Body)",
    ref: refFont,
    local: localFont,
    delta: refFont.toLowerCase() === localFont.toLowerCase() ? "match" : "berbeda",
    status: refFont.toLowerCase() === localFont.toLowerCase() ? "PASS" : "WARN",
  });

  // 2. ΔRGB Background & Text
  const bgDelta = rgbDistance(ref.colors?.bodyBackground, local.colors?.bodyBackground);
  rows.push({
    metric: "ΔRGB Background Body",
    ref: ref.colors?.bodyBackground || "n/a",
    local: local.colors?.bodyBackground || "n/a",
    delta: bgDelta === null ? "n/a" : `Δ=${bgDelta}`,
    status: statusFromDelta(bgDelta, 20, 55),
  });

  const textDelta = rgbDistance(ref.colors?.bodyText, local.colors?.bodyText);
  rows.push({
    metric: "ΔRGB Teks Body",
    ref: ref.colors?.bodyText || "n/a",
    local: local.colors?.bodyText || "n/a",
    delta: textDelta === null ? "n/a" : `Δ=${textDelta}`,
    status: statusFromDelta(textDelta, 25, 65),
  });

  // 3. Ukuran font h1/h2/h3/p/button
  for (const tag of ["h1", "h2", "h3", "p", "button"]) {
    const row = compareFontSize(tag, ref.typography?.[tag]?.fontSize, local.typography?.[tag]?.fontSize);
    if (row) rows.push(row);
  }

  // 4. Tinggi header
  const refHeader = parsePx(ref.layout?.headerHeight);
  const localHeader = parsePx(local.layout?.headerHeight);
  if (refHeader !== null || localHeader !== null) {
    const diff = refHeader !== null && localHeader !== null ? Number(Math.abs(refHeader - localHeader).toFixed(1)) : null;
    rows.push({
      metric: "Tinggi Header",
      ref: ref.layout?.headerHeight || "n/a",
      local: local.layout?.headerHeight || "n/a",
      delta: diff === null ? "n/a" : `±${diff}px`,
      status: statusFromDelta(diff, 8, 20),
    });
  }

  // 5. Border-radius dominan
  const refRad = parsePx(ref.radii?.dominant);
  const localRad = parsePx(local.radii?.dominant);
  const radDiff = refRad !== null && localRad !== null ? Number(Math.abs(refRad - localRad).toFixed(1)) : null;
  rows.push({
    metric: "Border-Radius Dominan",
    ref: ref.radii?.dominant || "n/a",
    local: local.radii?.dominant || "n/a",
    delta: radDiff === null ? "n/a" : `±${radDiff}px`,
    status: statusFromDelta(radDiff, 4, 8),
  });

  // 6. Runtime & kualitas lokal
  const overflowCount = (local.overflowViewports || []).length;
  rows.push({
    metric: "Horizontal Overflow (4 BP)",
    ref: ref.layout?.horizontalOverflow ? "overflow" : "0",
    local: overflowCount === 0 ? "0" : (local.overflowViewports || []).join(", "),
    delta: overflowCount === 0 ? "bersih" : `${overflowCount} viewport`,
    status: overflowCount === 0 ? "PASS" : "FIX",
  });

  const pageErrCount = (local.pageErrors || []).length;
  const consoleErrCount = (local.consoleErrors || []).length;
  rows.push({
    metric: "Error Runtime (`pageerror` / `console`)",
    ref: `${(ref.runtime?.pageErrors || []).length} / ${(ref.runtime?.consoleErrors || []).length}`,
    local: `${pageErrCount} / ${consoleErrCount}`,
    delta: pageErrCount + consoleErrCount === 0 ? "0 error" : `${pageErrCount + consoleErrCount} error`,
    status: pageErrCount + consoleErrCount === 0 ? "PASS" : "FIX",
  });

  const brokenCount = (local.brokenImages || []).length;
  rows.push({
    metric: "Broken Images",
    ref: String(ref.media?.brokenImages ?? 0),
    local: String(brokenCount),
    delta: brokenCount === 0 ? "0 broken" : `${brokenCount} broken`,
    status: brokenCount === 0 ? "PASS" : "FIX",
  });

  const contrast = local.bodyContrastRatio;
  rows.push({
    metric: "Rasio Kontras Body (WCAG ≥ 4.5)",
    ref: "n/a",
    local: contrast === null || contrast === undefined ? "n/a" : `${contrast}:1`,
    delta: contrast >= 4.5 ? "memenuhi" : contrast ? "di bawah 4.5" : "n/a",
    status: contrast === null || contrast === undefined ? "WARN" : contrast >= 4.5 ? "PASS" : contrast >= 3 ? "WARN" : "FIX",
  });

  const lines = [
    "# Diff Report — Referensi vs Lokal",
    "",
    `- **Referensi:** ${ref.url}`,
    `- **Lokal:** ${local.url}`,
    "",
    "| Metrik | Referensi | Lokal | Selisih | Status |",
    "| --- | --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.metric} | ${r.ref} | ${r.local} | ${r.delta} | \`${r.status}\` |`),
    "",
    `**Ringkasan:** PASS=${rows.filter((r) => r.status === "PASS").length}, WARN=${rows.filter((r) => r.status === "WARN").length}, FIX=${rows.filter((r) => r.status === "FIX").length}`,
    "",
  ];

  const markdown = lines.join("\n");
  if (args.out) {
    const outPath = path.resolve(args.out);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, markdown, "utf8");
    console.log(`Diff report disimpan -> ${outPath}`);
  } else {
    console.log(markdown);
  }
}

run().catch((err) => {
  console.error("extract-diff gagal:", err);
  process.exit(1);
});
