#!/usr/bin/env node
/**
 * Zero-dependency deterministic builder for dsh-deeplink.
 * Uses Node's built-in `module.stripTypeScriptTypes` + `vm.Script` + `node --check`
 * so `lib/` stays readable, reproducible, and verifiable without native bundler deps.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = dirname(fileURLToPath(import.meta.url));
const LIB = join(ROOT, "lib");
const CHECK_ONLY = process.argv.includes("--check");
const MAX_CLIENT_BYTES = 55_000;

function cleanFormattedJs(code, compact = false) {
  const lines = code
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => !(compact && /^\s*\/\//.test(line)));
  const joined = compact
    ? lines.filter((line) => line.trim().length > 0).join("\n")
    : lines.join("\n").replace(/\n{3,}/g, "\n\n");
  return joined.trim() + "\n";
}

function compileHostModule(relPath) {
  const raw = readFileSync(join(ROOT, relPath), "utf8");
  const stripped = stripTypeScriptTypes(raw, { mode: "strip" });
  const rewritten = stripped.replace(
    /(from\s+["'])(\.\.?\/[^"']+)\.ts(["'])/g,
    "$1$2.js$3",
  );
  return (
    "// Generated from " +
    relPath +
    " by build.js — do not edit directly.\n" +
    cleanFormattedJs(rewritten)
  );
}

function stripClientModule(relPath) {
  const raw = readFileSync(join(ROOT, relPath), "utf8");
  const stripped = stripTypeScriptTypes(raw, { mode: "strip" });
  const withoutRelativeImports = stripped.replace(
    /^\s*import\s+[\s\S]*?\s+from\s+["']\.\.?\/[^"']+["'];?\s*$/gm,
    "",
  );
  const withoutExports = withoutRelativeImports.replace(
    /^(\s*)export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b)/gm,
    "$1",
  );
  // Collapse multi-space gaps left behind where stripTypeScriptTypes erased inline `: Type` annotations
  const collapsedTypeGaps = withoutExports.replace(/([^\s"'])\s{2,}(?=[=,);{])/g, "$1 ");
  return cleanFormattedJs(collapsedTypeGaps, true).trim();
}

function indentBlock(text, spaces) {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => (line.length > 0 ? pad + line : ""))
    .join("\n");
}

function buildClientBundle() {
  const parts = [
    "src/shared/url.ts",
    "src/client/locales.ts",
    "src/client/styles.ts",
    "src/client/settings.ts",
    "src/client/permalink.ts",
    "src/client/index.ts",
  ].map((relPath) => `  // --- ${relPath} ---\n` + indentBlock(stripClientModule(relPath), 2));

  const bundle = [
    "// Generated from src/ by build.js — do not edit directly.",
    "window.__ModuleLoader__.load({",
    '  id: "dsh-deeplink",',
    "  factory: (require) => {",
    "    const module = { exports: {} };",
    "    const exports = module.exports;",
    "",
    parts.join("\n\n"),
    "",
    "    exports.apply = apply;",
    "    exports.inject = inject;",
    "    exports.readTargetFromLocation = readTargetFromLocation;",
    "    exports.resolveSessionId = resolveSessionId;",
    "    exports.parseInChatLink = parseInChatLink;",
    "    exports.formatDeepLinkUrl = formatDeepLinkUrl;",
    "    exports.formatTurnPermalink = formatTurnPermalink;",
    "    return module.exports;",
    "  },",
    "});",
    "",
  ].join("\n");

  if (/^\s*(?:import|export)\b/m.test(bundle)) {
    throw new Error("Client bundle contains raw top-level ESM import/export statements");
  }

  new vm.Script(bundle, { filename: "lib/client.js" });

  const bytes = Buffer.byteLength(bundle, "utf8");
  if (bytes >= MAX_CLIENT_BYTES) {
    throw new Error(`Generated client bundle is ${bytes} bytes; limit is ${MAX_CLIENT_BYTES - 1}`);
  }

  return { bundle, bytes };
}

function assertCurrent(outPath, expected) {
  if (!existsSync(outPath)) {
    throw new Error(`Missing generated file: ${outPath}. Run npm run build.`);
  }
  const actual = readFileSync(outPath, "utf8");
  if (actual !== expected) {
    throw new Error(`Generated file is out of date: ${outPath}. Run npm run build.`);
  }
}

const outputs = new Map([[join(LIB, "index.js"), compileHostModule("src/index.ts")]]);
const { bundle: clientCode, bytes: clientBytes } = buildClientBundle();
outputs.set(join(LIB, "client.js"), clientCode);

if (CHECK_ONLY) {
  for (const [outPath, content] of outputs) {
    assertCurrent(outPath, content);
  }
} else {
  mkdirSync(LIB, { recursive: true });
  for (const [outPath, content] of outputs) {
    writeFileSync(outPath, content, "utf8");
  }
}

for (const outPath of outputs.keys()) {
  execFileSync(process.execPath, ["--check", outPath], { stdio: "pipe" });
}

console.log(
  `${CHECK_ONLY ? "Verified" : "Built"} dsh-deeplink bundles (client ${clientBytes} bytes)`,
);
