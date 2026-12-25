#!/usr/bin/env node
/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const EN_PATH = path.join(SRC_DIR, 'i18n', 'locales', 'en.ts');
const UR_PATH = path.join(SRC_DIR, 'i18n', 'locales', 'ur.ts');

/** Known dynamic template literal patterns and their allowed suffix values. */
const KNOWN_DYNAMIC_TEMPLATES = {
  'hospitals.types.${h.type}': ['public', 'private', 'charitable'],
  'hospitals.types.${typeKey}': ['public', 'private', 'charitable'],
};

function loadLocaleObject(filePath) {
  const src = fs.readFileSync(filePath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', transpiled);
  fn(mod.exports, () => ({}), mod);
  const data = mod.exports.default;
  if (!data || typeof data !== 'object') {
    throw new Error(`Could not load default export object from ${filePath}`);
  }
  return data;
}

function compareStructure(enObj, urObj, prefix = '', diffs = []) {
  const enKeys = Object.keys(enObj || {});
  const urKeys = Object.keys(urObj || {});

  for (const key of enKeys) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (!(key in urObj)) {
      diffs.push(`Missing in ur.ts: ${full}`);
      continue;
    }
    const enVal = enObj[key];
    const urVal = urObj[key];
    const enIsObj = Boolean(enVal) && typeof enVal === 'object' && !Array.isArray(enVal);
    const urIsObj = Boolean(urVal) && typeof urVal === 'object' && !Array.isArray(urVal);
    if (enIsObj !== urIsObj || typeof enVal !== typeof urVal) {
      diffs.push(
        `Type mismatch at "${full}": en=${enIsObj ? 'object' : typeof enVal}, ur=${urIsObj ? 'object' : typeof urVal}`
      );
      continue;
    }
    if (enIsObj && urIsObj) {
      compareStructure(enVal, urVal, full, diffs);
    }
  }

  for (const key of urKeys) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (!(key in enObj)) {
      diffs.push(`Missing in en.ts: ${full}`);
    }
  }

  return diffs;
}

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flatten(v, full, out);
    } else {
      out[full] = v;
    }
  }
  return out;
}

function walkSourceFiles(dir, acc = []) {
  const localesDir = path.join(SRC_DIR, 'i18n', 'locales');
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full === localesDir) continue;
      walkSourceFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

function extractPlaceholders(value) {
  const matches = [...String(value).matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)];
  return matches.map((m) => m[1]).sort().join(',');
}

function main() {
  const enObj = loadLocaleObject(EN_PATH);
  const urObj = loadLocaleObject(UR_PATH);

  const structureDiffs = compareStructure(enObj, urObj);
  const enFlat = flatten(enObj);
  const urFlat = flatten(urObj);
  const namespaces = new Set(Object.keys(enObj));

  const emptyEn = [];
  const emptyUr = [];
  const placeholderMismatches = [];

  for (const [key, val] of Object.entries(enFlat)) {
    if (typeof val !== 'string' || val.trim().length === 0) {
      emptyEn.push(key);
    }
    if (key in urFlat && typeof val === 'string' && typeof urFlat[key] === 'string') {
      const enPh = extractPlaceholders(val);
      const urPh = extractPlaceholders(urFlat[key]);
      if (enPh !== urPh) {
        placeholderMismatches.push(`${key}: en={{${enPh || 'none'}}} ur={{${urPh || 'none'}}}`);
      }
    }
  }

  for (const [key, val] of Object.entries(urFlat)) {
    if (typeof val !== 'string' || val.trim().length === 0) {
      emptyUr.push(key);
    }
  }

  const files = walkSourceFiles(SRC_DIR);
  const missingInEnFromCode = new Map();
  const missingInUrFromCode = new Map();
  const unrecognizedDynamic = [];
  const checkedKeys = new Set();

  function recordMissing(map, key, loc) {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(loc);
  }

  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const code = fs.readFileSync(file, 'utf8');
    const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);

    function visit(node) {
      // 1. Check literal t('...') / i18n.t('...') calls and dynamic template literals
      if (ts.isCallExpression(node)) {
        const expr = node.expression;
        const isTCall =
          (ts.isIdentifier(expr) && expr.text === 't') ||
          (ts.isPropertyAccessExpression(expr) && expr.name.text === 't');

        if (isTCall && node.arguments.length > 0) {
          const arg0 = node.arguments[0];
          const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
          const loc = `${rel}:${line}`;

          if (ts.isStringLiteral(arg0) || ts.isNoSubstitutionTemplateLiteral(arg0)) {
            const key = arg0.text;
            checkedKeys.add(key);
            if (!(key in enFlat)) recordMissing(missingInEnFromCode, key, loc);
            if (!(key in urFlat)) recordMissing(missingInUrFromCode, key, loc);
          } else if (ts.isTemplateExpression(arg0)) {
            const raw = arg0.getText(sf).slice(1, -1);
            const allowedSuffixes = KNOWN_DYNAMIC_TEMPLATES[raw];
            if (allowedSuffixes) {
              const prefix = raw.slice(0, raw.indexOf('${'));
              for (const suffix of allowedSuffixes) {
                const expanded = `${prefix}${suffix}`;
                checkedKeys.add(expanded);
                if (!(expanded in enFlat)) recordMissing(missingInEnFromCode, expanded, loc);
                if (!(expanded in urFlat)) recordMissing(missingInUrFromCode, expanded, loc);
              }
            } else {
              unrecognizedDynamic.push(`${loc}: t(\`${raw}\`)`);
            }
          }
        }
      }

      // 2. Check all namespace-prefixed dotted string literals (covers config/data objects)
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        const val = node.text;
        const firstSeg = val.split('.')[0];
        if (
          val.includes('.') &&
          namespaces.has(firstSeg) &&
          /^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+$/.test(val)
        ) {
          const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
          const loc = `${rel}:${line}`;
          checkedKeys.add(val);
          if (!(val in enFlat)) recordMissing(missingInEnFromCode, val, loc);
          if (!(val in urFlat)) recordMissing(missingInUrFromCode, val, loc);
        }
      }

      ts.forEachChild(node, visit);
    }

    visit(sf);
  }

  console.log('CareBridge i18n Validation Report');
  console.log('---------------------------------');
  console.log(`English keys: ${Object.keys(enFlat).length}`);
  console.log(`Urdu keys:    ${Object.keys(urFlat).length}`);
  console.log(`Files scanned: ${files.length}`);
  console.log(`Keys checked from code: ${checkedKeys.size}`);

  let failed = false;

  if (structureDiffs.length > 0) {
    failed = true;
    console.error('\n[FAIL] Structure / parity mismatches:');
    for (const d of structureDiffs) console.error(`  - ${d}`);
  }
  if (emptyEn.length > 0) {
    failed = true;
    console.error('\n[FAIL] Empty or non-string English values:');
    for (const k of emptyEn) console.error(`  - ${k}`);
  }
  if (emptyUr.length > 0) {
    failed = true;
    console.error('\n[FAIL] Empty or non-string Urdu values:');
    for (const k of emptyUr) console.error(`  - ${k}`);
  }
  if (placeholderMismatches.length > 0) {
    failed = true;
    console.error('\n[FAIL] Interpolation placeholder mismatches:');
    for (const m of placeholderMismatches) console.error(`  - ${m}`);
  }
  if (missingInEnFromCode.size > 0) {
    failed = true;
    console.error('\n[FAIL] Keys used in code but missing in en.ts:');
    for (const [k, locs] of missingInEnFromCode.entries()) {
      console.error(`  - ${k} (${[...locs].join(', ')})`);
    }
  }
  if (missingInUrFromCode.size > 0) {
    failed = true;
    console.error('\n[FAIL] Keys used in code but missing in ur.ts:');
    for (const [k, locs] of missingInUrFromCode.entries()) {
      console.error(`  - ${k} (${[...locs].join(', ')})`);
    }
  }
  if (unrecognizedDynamic.length > 0) {
    failed = true;
    console.error('\n[FAIL] Unverified dynamic template literal t() calls:');
    for (const entry of unrecognizedDynamic) console.error(`  - ${entry}`);
  }

  if (failed) {
    process.exit(1);
  }

  console.log('\n[PASS] All English and Urdu translation keys, structures, placeholders, and code references are valid.');
}

main();
