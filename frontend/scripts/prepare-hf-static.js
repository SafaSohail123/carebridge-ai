/* eslint-env node */
/**
 * Stages `frontend/dist/` into `../deploy/hf-static/` for Hugging Face Static Space
 * upload (`Safa05/carebridge-ai`), adds required YAML frontmatter README.md,
 * creates route-level index.html + 404.html SPA fallbacks, and audits for
 * forbidden files or accidental secret strings.
 */

const fs = require("fs");
const path = require("path");

const FRONTEND_DIR = path.resolve(__dirname, "..");
const DIST_DIR = path.join(FRONTEND_DIR, "dist");
const OUT_DIR = path.resolve(FRONTEND_DIR, "..", "deploy", "hf-static");

const ROUTES = [
  "dashboard",
  "pharmacist",
  "medicines",
  "hospitals",
  "doctors",
  "pharmacies",
  "profile",
  "family",
  "records",
  "reminders",
  "appointments",
  "budget",
  "notifications",
  "subscription",
  "settings",
  "help",
  "about",
  "privacy",
  "terms",
  "login",
  "register",
  "coming-soon",
];

const FORBIDDEN_EXTS = new Set([
  ".env",
  ".sqlite",
  ".sqlite3",
  ".db",
  ".csv",
  ".xlsx",
  ".xls",
  ".pdf",
  ".pem",
  ".key",
  ".bak",
]);

const SECRET_PATTERNS = [
  { name: "private_key", re: /BEGIN [A-Z0-9 ]*PRIVATE KEY/ },
  { name: "hf_token", re: /\bhf_[A-Za-z0-9]{20,}/ },
  { name: "openai_key", re: /\bsk-[A-Za-z0-9_-]{20,}/ },
  { name: "github_token", re: /\bgh[pousr]_[A-Za-z0-9_]{20,}/ },
  { name: "aws_key", re: /\bAKIA[0-9A-Z]{16}\b/ },
];

const SPACE_README = `---
title: CareBridge AI
emoji: 🩺
colorFrom: green
colorTo: blue
sdk: static
app_file: index.html
pinned: false
---

# CareBridge AI

Educational healthcare guidance, verified Pakistani hospital/doctor/pharmacy directories, and grounded AI Pharmacist frontend (React Native / Expo Router Web).

> **Educational Notice:** CareBridge does not diagnose diseases, prescribe medicines, or replace licensed doctors and pharmacists.
`;

// Synchronous, zero-logging pre-boot path normalizer for Hugging Face Static Spaces.
// Preserves window.location.search (e.g. private Space signed params) and hash verbatim.
const ROUTE_NORMALIZER_SCRIPT = `<script id="cb-hf-route-fix">
(function () {
  try {
    var known = ${JSON.stringify(ROUTES)};
    var path = window.location.pathname || "/";
    var stripped = path.replace(/\\/index\\.html$/i, "").replace(/\\/+$/, "");
    var target = "/";
    if (stripped && stripped !== "/") {
      var parts = stripped.split("/").filter(Boolean);
      var last = parts[parts.length - 1];
      if (known.indexOf(last) !== -1) {
        target = "/" + last;
      }
    }
    if (path !== target) {
      window.history.replaceState(null, "", target + window.location.search + window.location.hash);
    }
  } catch (e) {}
})();
</script>`;

function patchIndexHtml(rawHtml) {
  let html = rawHtml.replace(/<title>frontend<\/title>/i, "<title>CareBridge AI</title>");
  if (!html.includes('id="cb-hf-route-fix"')) {
    html = html.replace("</head>", `${ROUTE_NORMALIZER_SCRIPT}\n</head>`);
  }
  return html;
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function main() {
  if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
    console.error(`[ERROR] Missing ${DIST_DIR}\\index.html. Run 'npm run build:web' first.`);
    process.exit(1);
  }

  // Clean output dir
  if (fs.existsSync(OUT_DIR)) {
    fs.rmSync(OUT_DIR, { recursive: true, force: true });
  }
  copyDirRecursive(DIST_DIR, OUT_DIR);

  // Write HF Static Space README.md
  fs.writeFileSync(path.join(OUT_DIR, "README.md"), SPACE_README, "utf8");

  // Remove Netlify-only _redirects file (unused on HF Static)
  const redirectsPath = path.join(OUT_DIR, "_redirects");
  if (fs.existsSync(redirectsPath)) {
    fs.unlinkSync(redirectsPath);
  }

  // Normalize index.html title & inject safe pre-boot HF Static route normalizer
  const rawIndexHtml = fs.readFileSync(path.join(OUT_DIR, "index.html"), "utf8");
  const patchedIndexHtml = patchIndexHtml(rawIndexHtml);
  fs.writeFileSync(path.join(OUT_DIR, "index.html"), patchedIndexHtml, "utf8");

  // Create SPA deep-link fallbacks for HF Static Space hosting
  fs.writeFileSync(path.join(OUT_DIR, "404.html"), patchedIndexHtml, "utf8");
  for (const route of ROUTES) {
    const routeDir = path.join(OUT_DIR, route);
    fs.mkdirSync(routeDir, { recursive: true });
    fs.writeFileSync(path.join(routeDir, "index.html"), patchedIndexHtml, "utf8");
  }

  // Safety audit: forbid private files & accidental secret strings
  const files = walkFiles(OUT_DIR);
  let totalBytes = 0;
  const badFiles = [];
  const secretHits = [];

  for (const file of files) {
    const stat = fs.statSync(file);
    totalBytes += stat.size;
    const base = path.basename(file).toLowerCase();
    const ext = path.extname(file).toLowerCase();
    if (base.startsWith(".env") || FORBIDDEN_EXTS.has(ext)) {
      badFiles.push(path.relative(OUT_DIR, file));
    }
    if ([".html", ".js", ".css", ".json", ".md"].includes(ext) && stat.size < 5 * 1024 * 1024) {
      const text = fs.readFileSync(file, "utf8");
      for (const pat of SECRET_PATTERNS) {
        if (pat.re.test(text)) {
          secretHits.push({ file: path.relative(OUT_DIR, file), pattern: pat.name });
        }
      }
    }
  }

  // API URL audit: warn clearly if built without a remote HTTPS EXPO_PUBLIC_API_URL
  const configuredApiUrl = (process.env.EXPO_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");
  let remoteHttpsInBundle = false;
  for (const file of files) {
    if (path.extname(file).toLowerCase() === ".js" && configuredApiUrl.startsWith("https://")) {
      const text = fs.readFileSync(file, "utf8");
      if (text.includes(configuredApiUrl)) {
        remoteHttpsInBundle = true;
        break;
      }
    }
  }

  console.log("CareBridge HF Static Space Staging Report");
  console.log("-----------------------------------------");
  console.log(`Output directory:   ${OUT_DIR}`);
  console.log(`Total files:        ${files.length}`);
  console.log(`Total size:         ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);
  console.log(`Route fallbacks:    ${ROUTES.length} routes + 404.html`);
  console.log(`Configured API URL: ${configuredApiUrl || "NONE (offline-safe static mode)"}`);
  console.log(`Forbidden files:    ${badFiles.length}`);
  console.log(`Secret hits:        ${secretHits.length}`);

  if (!configuredApiUrl || !configuredApiUrl.startsWith("https://")) {
    console.warn(
      "[WARN] EXPO_PUBLIC_API_URL is not set to a remote https:// backend. " +
        "Remote visitors on Hugging Face will see offline notices until you rebuild with " +
        "$env:EXPO_PUBLIC_API_URL='https://<your-render-service>.onrender.com' and re-run build:web + prepare:hf-static."
    );
  } else if (!remoteHttpsInBundle) {
    console.warn(
      `[WARN] EXPO_PUBLIC_API_URL (${configuredApiUrl}) was NOT found in dist JS bundles. ` +
        "Re-run 'npm run build:web' with EXPO_PUBLIC_API_URL set before 'npm run prepare:hf-static'."
    );
  }

  if (badFiles.length > 0 || secretHits.length > 0) {
    if (badFiles.length > 0) console.error("Forbidden files:", badFiles);
    if (secretHits.length > 0) console.error("Secret hits:", secretHits);
    process.exit(1);
  }
  console.log("[PASS] Bundle is clean and ready for Hugging Face Static Space upload.");
}

main();
