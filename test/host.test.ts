import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { apply, deeplinkPrompt, inject, name } from "../src/index.ts";

const ROOT = dirname(fileURLToPath(import.meta.url));

test("package manifest and cordis.patch.yml use unscoped dsh-deeplink and valid SemVer/CalVer", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "..", "package.json"), "utf8"));
  const patch = readFileSync(join(ROOT, "..", "cordis.patch.yml"), "utf8");

  assert.equal(pkg.name, "dsh-deeplink");
  assert.equal(name, "dsh-deeplink");
  assert.match(
    pkg.version,
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/,
    "version must be strict SemVer without leading zeros",
  );
  assert.equal(pkg.dependencies, undefined, "dsh-deeplink should have zero runtime dependencies");
  assert.match(pkg.peerDependencies.react, /\^19\.0\.0/);
  assert.ok(!pkg.dsh.client.inject.includes("@deepseek-ai/dsh-client-runtime"));
  assert.match(patch, /id:\s*dsh-deeplink/);
  assert.match(patch, /name:\s*dsh-deeplink/);
  assert.ok(!patch.includes("@dsh-community/"));
});

test("host apply registers plugin:dsh-deeplink after WEB_SURFACE with interpolate:false and retirement", () => {
  assert.deepEqual(inject, ["systemPrompt", "webServer"]);

  const registered: any[] = [];
  const effects: Array<() => () => void> = [];
  let disposed = false;

  const ctx = {
    webServer: { port: 3080 },
    systemPrompt: {
      getSectionOrder(slot: string) {
        return slot === "WEB_SURFACE" ? 10100 : 0;
      },
      section(spec: any) {
        registered.push(spec);
        return () => {
          disposed = true;
        };
      },
    },
    effect(fn: () => () => void) {
      effects.push(fn);
    },
  };

  apply(ctx);
  assert.equal(effects.length, 1);
  const cleanup = effects[0]();

  assert.equal(registered.length, 1);
  const section = registered[0];
  assert.equal(section.name, "plugin:dsh-deeplink");
  assert.equal(section.order, 10110);
  assert.equal(section.interpolate, false);
  assert.ok(typeof section.retirement === "string" && section.retirement.length > 0);
  assert.match(section.text, /http:\/\/127\.0\.0\.1:3080\/\?session=<sessionId>/);
  assert.match(section.text, /conversation:\/\/<sessionId>#turn-<N>/);
  assert.match(section.text, /session_query/);
  assert.ok(
    !section.text.includes("$DSH_HOME/sessions/<project>/"),
    "prompt must not hardcode legacy pre-SQLite directory layout",
  );

  cleanup();
  assert.equal(disposed, true);
});

test("deeplinkPrompt: includes webUrl, turn anchors, and workspace links", () => {
  const text = deeplinkPrompt("http://127.0.0.1:4190");
  assert.ok(text.includes("http://127.0.0.1:4190/?session=<sessionId>"));
  assert.ok(text.includes("http://127.0.0.1:4190/?workspace=<workspaceId>"));
  assert.ok(text.includes("#turn-<N>"));
});
