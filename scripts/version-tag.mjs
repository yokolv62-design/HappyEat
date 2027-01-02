#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const PKG_PATH = path.join(ROOT, "package.json");

function git(args, opts = {}) {
  return execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  }).trim();
}

function readPkg() {
  return JSON.parse(fs.readFileSync(PKG_PATH, "utf8"));
}

function parseBaseVersion(versionStr) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(versionStr || "").trim());
  if (!m) {
    throw new Error(`Invalid package.json version: ${versionStr}`);
  }
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    base: `${m[1]}.${m[2]}.${m[3]}`,
  };
}

function listTags(pattern) {
  const out = git(["tag", "-l", pattern]);
  return out ? out.split(/\r?\n/).filter(Boolean) : [];
}

function autoTag() {
  if (process.env.SKIP_AUTO_TAG === "1") {
    return;
  }

  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
  if (branch !== "main" && branch !== "dev") {
    return;
  }

  const existingOnHead = git(["tag", "--points-at", "HEAD", "v*"]);
  if (existingOnHead) {
    return;
  }

  const pkg = readPkg();
  const { major, minor, patch, base } = parseBaseVersion(pkg.version);
  const subject = git(["log", "-1", "--pretty=%s"]);

  let nextTag = "";

  if (branch === "dev") {
    const devTags = listTags(`v${base}-dev.*`);
    let maxNum = -1;
    const re = new RegExp(`^v${major}\\.${minor}\\.${patch}-dev\\.(\\d+)$`);
    for (const t of devTags) {
      const m = re.exec(t);
      if (m) {
        const n = Number(m[1]);
        if (n > maxNum) maxNum = n;
      }
    }
    nextTag = `v${base}-dev.${maxNum + 1}`;
  } else if (branch === "main") {
    const exactExists = listTags(`v${base}`).includes(`v${base}`);
    if (!exactExists) {
      nextTag = `v${base}`;
    } else {
      const releaseTags = listTags(`v${major}.${minor}.*`);
      let maxPatch = patch;
      const re = new RegExp(`^v${major}\\.${minor}\\.(\\d+)$`);
      for (const t of releaseTags) {
        const m = re.exec(t);
        if (m) {
          const p = Number(m[1]);
          if (p > maxPatch) maxPatch = p;
        }
      }
      nextTag = `v${major}.${minor}.${maxPatch + 1}`;
    }
  }

  if (!nextTag) return;

  const tagMsg = `[${branch}] ${nextTag}: ${subject}`;
  git(["tag", "-a", nextTag, "-m", tagMsg]);
  console.log(`[version-tag] Auto-tagged ${branch} HEAD -> ${nextTag}`);
  console.log(`[version-tag] Push with: git push origin ${branch} --follow-tags`);
}

function releaseTag(versionArg) {
  if (!versionArg) {
    console.error("Usage: npm run tag:release -- <version>  (e.g. 2.0.0 or 2.0.0-dev.0)");
    process.exit(1);
  }
  const cleanVersion = versionArg.replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(cleanVersion)) {
    console.error(`Invalid semver version: ${versionArg}`);
    process.exit(1);
  }

  const status = git(["status", "--porcelain"]);
  if (status) {
    console.error("Working tree is not clean. Please commit or stash changes first.");
    process.exit(1);
  }

  const tagName = `v${cleanVersion}`;
  if (listTags(tagName).includes(tagName)) {
    console.error(`Tag ${tagName} already exists.`);
    process.exit(1);
  }

  const pkg = readPkg();
  pkg.version = cleanVersion;
  fs.writeFileSync(PKG_PATH, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
  git(["add", "package.json"]);
  execFileSync("git", ["commit", "-m", `chore(release): bump version to ${tagName}`], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, SKIP_AUTO_TAG: "1" },
  });
  git(["tag", "-a", tagName, "-m", `[${branch}] Release ${tagName}`]);
  console.log(`[version-tag] Released ${tagName} on branch ${branch}`);
  console.log(`[version-tag] Push with: git push origin ${branch} --follow-tags`);
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === "auto") {
  autoTag();
} else if (cmd === "release") {
  releaseTag(arg);
} else {
  console.error("Usage: node scripts/version-tag.mjs <auto|release> [version]");
  process.exit(1);
}
