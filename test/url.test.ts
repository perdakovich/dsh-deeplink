import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyHref,
  formatAddressBarUrl,
  formatCopyUrl,
  isFullUuid,
  normalizePublicOrigin,
  readLocationTarget,
  resolveEffectiveCopyFormat,
  resolveSessionId,
  resolveTurnForSeq,
} from "../src/shared/url.ts";

test("readLocationTarget: parses strict ?session=, ?workspace=, #turn-N, and &seq=N", () => {
  assert.deepEqual(
    readLocationTarget({
      search: "?session=cff15814-325f-488e-88bf-1e166e457f91",
      hash: "#turn-12",
    }),
    { kind: "session", id: "cff15814-325f-488e-88bf-1e166e457f91", turn: 12, seq: null },
  );

  // #turn-N wins when both #turn-N and &seq=M are present
  assert.deepEqual(
    readLocationTarget({
      search: "?session=session-cff15814-325f-488e-88bf-1e166e457f91&seq=94",
      hash: "#turn-5",
    }),
    { kind: "session", id: "cff15814-325f-488e-88bf-1e166e457f91", turn: 5, seq: null },
  );

  assert.deepEqual(
    readLocationTarget({
      search: "?session=cff15814-325f-488e-88bf-1e166e457f91&seq=94",
      hash: "",
    }),
    { kind: "session", id: "cff15814-325f-488e-88bf-1e166e457f91", turn: null, seq: 94 },
  );

  assert.deepEqual(
    readLocationTarget({
      search: "?workspace=fc8b75ae-107c-4b6c-978c-276270b03b8b",
      hash: "",
    }),
    { kind: "workspace", id: "fc8b75ae-107c-4b6c-978c-276270b03b8b" },
  );

  assert.deepEqual(readLocationTarget({ search: "", hash: "#turn-9" }), {
    kind: "turn",
    turn: 9,
  });

  // Unanchored #return-2 or #12 or ?new must NOT match
  assert.equal(readLocationTarget({ search: "", hash: "#return-2" }), null);
  assert.equal(readLocationTarget({ search: "", hash: "#12" }), null);
  assert.equal(readLocationTarget({ search: "?new=1&prompt=hi", hash: "" }), null);
});

test("resolveTurnForSeq: waits for loadThrough on partial outline before falling back to turns[0]", () => {
  const partialOutline = [
    { turn: 5, seq: 80 },
    { turn: 6, seq: 110 },
  ];
  // Before loadThrough completes, seq 30 < turns[0].seq (80) must return turn: null so loadThrough(30) runs!
  assert.deepEqual(resolveTurnForSeq(partialOutline, 30, false), { turn: null, loadSeq: 30 });
  // After loadThrough completes, if seq 30 is still before turns[0].seq (e.g. system event), fall back to turns[0]
  assert.deepEqual(resolveTurnForSeq(partialOutline, 30, true), { turn: 5, loadSeq: 80 });
  assert.deepEqual(resolveTurnForSeq(partialOutline, 95, false), { turn: 5, loadSeq: 80 });
  assert.deepEqual(resolveTurnForSeq([], 50, false), { turn: null, loadSeq: 50 });
});

test("resolveSessionId: requires unambiguous >=8-char hex prefix and supports requireFullUuid", () => {
  const byId = {
    "session-cff15814-325f-488e-88bf-1e166e457f91": { title: "Session 1" },
    "session-deadbeef-1111-2222-3333-444444444444": { title: "Collision A" },
    "session-deadbeef-9999-8888-7777-666666666666": { title: "Collision B" },
  };

  assert.equal(
    resolveSessionId("cff15814-325f-488e-88bf-1e166e457f91", byId),
    "session-cff15814-325f-488e-88bf-1e166e457f91",
  );
  assert.equal(
    resolveSessionId("cff15814", byId),
    "session-cff15814-325f-488e-88bf-1e166e457f91",
  );

  // Ambiguous prefix collision MUST return null instead of picking matches[0]
  assert.equal(resolveSessionId("deadbeef", byId), null);

  // Non-loopback cross-origin gate requires full UUID
  assert.equal(resolveSessionId("cff15814", byId, { requireFullUuid: true }), null);
  assert.equal(
    resolveSessionId("cff15814-325f-488e-88bf-1e166e457f91", byId, { requireFullUuid: true }),
    "session-cff15814-325f-488e-88bf-1e166e457f91",
  );

  // Unknown IDs and all-hyphens must return null
  assert.equal(resolveSessionId("unknown-id", byId), null);
  assert.equal(resolveSessionId("--------", byId), null);
  assert.equal(resolveSessionId("11111111-2222-3333-4444-555555555555", byId), null);
  assert.equal(isFullUuid("cff15814-325f-488e-88bf-1e166e457f91"), true);
});

test("classifyHref: distinguishes same-origin, loopback, cross-origin, scheme, and fragment scopes", () => {
  const origin = "http://192.168.1.20:3080";

  assert.deepEqual(classifyHref("http://192.168.1.20:3080/?session=cff15814&seq=94", origin), {
    target: { kind: "session", id: "cff15814", turn: null, seq: 94 },
    scope: "same-origin",
  });

  assert.deepEqual(classifyHref("http://127.0.0.1:4999/?session=cff15814#turn-7", origin), {
    target: { kind: "session", id: "cff15814", turn: 7, seq: null },
    scope: "loopback",
  });

  assert.deepEqual(
    classifyHref(
      "https://mybox.ts.net/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-3",
      origin,
    ),
    {
      target: {
        kind: "session",
        id: "cff15814-325f-488e-88bf-1e166e457f91",
        turn: 3,
        seq: null,
      },
      scope: "cross-origin",
    },
  );

  assert.deepEqual(classifyHref("conversation://497bfd25#turn-42", origin), {
    target: { kind: "session", id: "497bfd25", turn: 42, seq: null },
    scope: "scheme",
  });

  assert.deepEqual(classifyHref("dsh://open?session=497bfd25#turn-4", origin), {
    target: { kind: "session", id: "497bfd25", turn: 4, seq: null },
    scope: "scheme",
  });

  assert.deepEqual(classifyHref("#turn-5", origin), {
    target: { kind: "turn", turn: 5 },
    scope: "fragment",
  });

  // Non-root API paths and cross-origin ?workspace= are ignored
  assert.equal(classifyHref("http://127.0.0.1:3080/api/export?session=123", origin), null);
  assert.equal(classifyHref("https://mybox.ts.net/?workspace=ws-1", origin), null);
});

test("formatAddressBarUrl & formatCopyUrl: preserve mid-load seq, emit plain full-UUID URL, and support dsh-app fallback", () => {
  // Mid-load seq preserved while turn is still null
  assert.equal(
    formatAddressBarUrl({
      pathname: "/",
      search: "?workspace=ws1&foo=bar",
      sessionId: "session-cff15814-325f-488e-88bf-1e166e457f91",
      turn: null,
      preserveSeq: 94,
    }),
    "/?foo=bar&session=cff15814-325f-488e-88bf-1e166e457f91&seq=94",
  );

  // Once turn resolves, seq is stripped and #turn-N is written
  assert.equal(
    formatAddressBarUrl({
      pathname: "/",
      search: "?session=cff15814&seq=94&foo=bar",
      sessionId: "session-cff15814-325f-488e-88bf-1e166e457f91",
      turn: 7,
    }),
    "/?foo=bar&session=cff15814-325f-488e-88bf-1e166e457f91#turn-7",
  );

  // Plain full-UUID HTTP URL on web
  assert.equal(
    formatCopyUrl(
      { origin: "https://box.ts.net", pathname: "/" },
      "session-cff15814-325f-488e-88bf-1e166e457f91",
      12,
    ),
    "https://box.ts.net/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-12",
  );

  // Electron dsh-app:// fallback emits dsh://open?session=<full-uuid> (never a fabricated port)
  assert.equal(
    formatCopyUrl(
      { origin: "dsh-app://app", protocol: "dsh-app:", pathname: "/" },
      "session-cff15814-325f-488e-88bf-1e166e457f91",
      4,
    ),
    "dsh://open?session=cff15814-325f-488e-88bf-1e166e457f91#turn-4",
  );

  // Canonical publicOrigin overrides disparate loopback/LAN tab origin
  assert.equal(
    formatCopyUrl(
      { origin: "http://127.0.0.1:3080", protocol: "http:", pathname: "/" },
      "session-cff15814-325f-488e-88bf-1e166e457f91",
      12,
      { format: "http", publicOrigin: "https://dsh.lan/" },
    ),
    "https://dsh.lan/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-12",
  );

  // conversation:// format emits clean origin-free logical URI
  assert.equal(
    formatCopyUrl(
      { origin: "http://127.0.0.1:3080", protocol: "http:", pathname: "/" },
      "session-cff15814-325f-488e-88bf-1e166e457f91",
      12,
      { format: "conversation", publicOrigin: "https://dsh.lan" },
    ),
    "conversation://cff15814-325f-488e-88bf-1e166e457f91#turn-12",
  );
  assert.equal(
    formatCopyUrl(
      { origin: "http://127.0.0.1:3080", protocol: "http:", pathname: "/" },
      "session-cff15814-325f-488e-88bf-1e166e457f91",
      null,
      { format: "conversation" },
    ),
    "conversation://cff15814-325f-488e-88bf-1e166e457f91",
  );
});

test("normalizePublicOrigin & resolveEffectiveCopyFormat: clean origin parsing and Shift+click toggle", () => {
  assert.equal(normalizePublicOrigin(""), "");
  assert.equal(normalizePublicOrigin("   "), "");
  assert.equal(normalizePublicOrigin(null), "");
  assert.equal(normalizePublicOrigin("https://dsh.lan/"), "https://dsh.lan");
  assert.equal(normalizePublicOrigin("dsh.lan", "http:"), "http://dsh.lan");
  assert.equal(normalizePublicOrigin("dsh.lan", "https:"), "https://dsh.lan");
  assert.equal(normalizePublicOrigin("192.168.1.42:3080/"), "http://192.168.1.42:3080");
  assert.equal(normalizePublicOrigin("mybox:3080"), "http://mybox:3080");
  assert.equal(normalizePublicOrigin("[::1]:3080"), "http://[::1]:3080");
  assert.equal(
    normalizePublicOrigin("https://dsh.lan/subpath/?session=abc#turn-9"),
    "https://dsh.lan/subpath",
  );

  // Reject unsafe schemes, credentials, relative paths, or malformed hosts
  assert.equal(normalizePublicOrigin("javascript:alert(1)"), null);
  assert.equal(normalizePublicOrigin("conversation://abc"), null);
  assert.equal(normalizePublicOrigin("ftp://dsh.lan"), null);
  assert.equal(normalizePublicOrigin("/just/path"), null);
  assert.equal(normalizePublicOrigin("http://"), null);
  assert.equal(normalizePublicOrigin("https://user:pass@dsh.lan"), null);
  assert.equal(normalizePublicOrigin("bad host"), null);

  assert.equal(resolveEffectiveCopyFormat("http", false), "http");
  assert.equal(resolveEffectiveCopyFormat("http", true), "conversation");
  assert.equal(resolveEffectiveCopyFormat("conversation", false), "conversation");
  assert.equal(resolveEffectiveCopyFormat("conversation", true), "http");
});
