import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { apply, deeplinkPrompt, inject, name } from "../src/index.ts";

const ROOT = dirname(fileURLToPath(import.meta.url));

test("package manifest and cordis.patch.yml use unscoped dsh-deeplink, zero deps, and valid CalVer", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "..", "package.json"), "utf8"));
  const patch = readFileSync(join(ROOT, "..", "cordis.patch.yml"), "utf8");

  assert.equal(pkg.name, "dsh-deeplink");
  assert.equal(name, "dsh-deeplink");
  assert.match(
    pkg.version,
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/,
  );
  assert.equal(pkg.dependencies, undefined);
  assert.ok(!pkg.dsh.client.inject.includes("@deepseek-ai/dsh-client-ui-primitives"));
  assert.ok(!pkg.dsh.client.inject.includes("@deepseek-ai/dsh-client-runtime"));
  assert.match(pkg.peerDependencies.react, /\^19\.0\.0/);
  assert.match(patch, /id:\s*dsh-deeplink/);
  assert.match(patch, /name:\s*dsh-deeplink/);
});

test("host apply registers ~38-token prompt with baseUrl override, prompt:false opt-out, and no $DSH_HOME", () => {
  assert.deepEqual(inject, ["systemPrompt", "webServer"]);

  const registered: any[] = [];
  const cleanups: Array<() => void> = [];
  let disposed = false;
  const makeCtx = () => ({
    webServer: { port: 3080 },
    systemPrompt: {
      getSectionOrder: (slot: string) => (slot === "WEB_SURFACE" ? 10100 : 0),
      section(spec: any) {
        registered.push(spec);
        return () => {
          disposed = true;
        };
      },
    },
    effect(fn: () => () => void) {
      cleanups.push(fn());
    },
  });

  // 1. Opt-out via config.prompt === false registers nothing
  apply(makeCtx(), { prompt: false });
  assert.equal(registered.length, 0);

  // 2. Default registration + custom baseUrl override
  apply(makeCtx(), { baseUrl: "https://dsh.example.ts.net/" });
  assert.equal(registered.length, 1);
  const section = registered[0];
  assert.equal(section.name, "plugin:dsh-deeplink");
  assert.equal(section.order, 10110);
  assert.equal(section.interpolate, false);
  assert.match(section.text, /https:\/\/dsh\.example\.ts\.net\/\?session=<id>/);
  assert.match(section.text, /&seq=<N>/);
  assert.match(section.text, /never conversation:\/\//);
  assert.ok(!section.text.includes("$DSH_HOME"));
  assert.ok(!section.text.includes("?workspace="));
  assert.ok(deeplinkPrompt("http://127.0.0.1:3080").length < 320);

  cleanups[0]();
  assert.equal(disposed, true);

  // 3. Bare host baseUrl normalizes to http://, while unsafe scheme falls back to loopback port
  apply(makeCtx(), { baseUrl: "dsh.lan:3080/" });
  assert.match(registered[1].text, /http:\/\/dsh\.lan:3080\/\?session=<id>/);

  apply(makeCtx(), { baseUrl: "javascript:alert(1)" });
  assert.match(registered[2].text, /http:\/\/127\.0\.0\.1:3080\/\?session=<id>/);
});
