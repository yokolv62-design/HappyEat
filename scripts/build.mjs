import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");
const MAX_PAGES_FILE_BYTES = 25 * 1024 * 1024; // Cloudflare Pages 25 MiB per-file limit
const INCLUDE_FILES = ["index.html", "styles.css"];
const INCLUDE_DIRS = ["assets", "data", "js"];

function fail(message) {
  console.error(`\n[CI FAIL] ${message}`);
  process.exit(1);
}

function walkFiles(dirPath) {
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "Thumbs.db") continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function checkNoConflictMarkers(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  const conflictRe = /^(<{7} |={7}$|>{7} )/m;
  if (conflictRe.test(text)) {
    fail(`Unresolved Git merge conflict marker found in ${path.relative(ROOT, filePath)}`);
  }
  return text;
}

function verifyProject() {
  for (const rel of INCLUDE_FILES) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      fail(`Missing required file: ${rel}`);
    }
  }
  for (const rel of INCLUDE_DIRS) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) {
      fail(`Missing required directory: ${rel}`);
    }
  }

  // 1. Check index.html & styles.css
  const html = checkNoConflictMarkers(path.join(ROOT, "index.html"));
  checkNoConflictMarkers(path.join(ROOT, "styles.css"));

  if (!/<meta\s[^>]*name=["']viewport["']/i.test(html)) {
    fail("index.html is missing a mobile <meta name=\"viewport\"> tag");
  }

  const htmlRefRe = /\b(?:src|href)=["']([^"']+)["']/gi;
  for (const match of html.matchAll(htmlRefRe)) {
    const rawRef = match[1].trim();
    if (/^(?:https?:|\/\/|data:|mailto:|tel:|#)/i.test(rawRef)) continue;
    const cleanRef = rawRef.split(/[?#]/)[0];
    if (!cleanRef) continue;
    const target = path.resolve(ROOT, cleanRef.replace(/^\/+/, ""));
    if (!fs.existsSync(target)) {
      fail(`index.html references missing local file: ${rawRef}`);
    }
  }

  // 2. Syntax-check & asset-reference-check all JS files
  const jsFiles = [
    ...walkFiles(path.join(ROOT, "data")),
    ...walkFiles(path.join(ROOT, "js")),
  ].filter((f) => f.endsWith(".js") || f.endsWith(".mjs"));

  if (jsFiles.length === 0) {
    fail("No JavaScript files found under data/ or js/");
  }

  const assetRefs = new Set();
  for (const jsFile of jsFiles) {
    const code = checkNoConflictMarkers(jsFile);
    try {
      execFileSync(process.execPath, ["--check", jsFile], { stdio: "pipe" });
    } catch (err) {
      const stderr = err.stderr ? err.stderr.toString("utf8").trim() : String(err);
      fail(`JS syntax check failed for ${path.relative(ROOT, jsFile)}:\n${stderr}`);
    }
    for (const m of code.matchAll(/["'`](assets\/[A-Za-z0-9_./-]+)["'`]/g)) {
      assetRefs.add(m[1]);
    }
  }

  for (const assetRel of assetRefs) {
    const target = path.join(ROOT, assetRel);
    if (!fs.existsSync(target)) {
      fail(`JS code references missing asset: ${assetRel}`);
    }
  }

  console.log(
    `[CI PASS] Checked index.html, styles.css, ${jsFiles.length} JS file(s), and ${assetRefs.size} referenced asset(s).`
  );
}

function buildDist() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  let fileCount = 0;
  let totalBytes = 0;

  function copyChecked(src, dest) {
    const stat = fs.statSync(src);
    if (stat.size > MAX_PAGES_FILE_BYTES) {
      fail(
        `File exceeds Cloudflare Pages 25 MiB limit: ${path.relative(ROOT, src)} (${(
          stat.size /
          (1024 * 1024)
        ).toFixed(2)} MiB)`
      );
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    fileCount += 1;
    totalBytes += stat.size;
  }

  for (const rel of INCLUDE_FILES) {
    copyChecked(path.join(ROOT, rel), path.join(DIST, rel));
  }

  for (const dirRel of INCLUDE_DIRS) {
    const files = walkFiles(path.join(ROOT, dirRel));
    for (const full of files) {
      const rel = path.relative(ROOT, full);
      copyChecked(full, path.join(DIST, rel));
    }
  }

  console.log(
    `[BUILD PASS] Packaged ${fileCount} static files into dist/ (${(totalBytes / 1024).toFixed(1)} KiB).`
  );
}

verifyProject();
buildDist();
