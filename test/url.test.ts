import assert from "node:assert/strict";
import test from "node:test";
import {
  formatDeepLinkUrl,
  formatTurnPermalink,
  isFullUuid,
  parseInChatLink,
  readTargetFromLocation,
  resolveSessionId,
  sanitizePermalinkLabel,
} from "../src/shared/url.ts";

test("readTargetFromLocation: parses ?session=, ?workspace=, #turn-N, and hash fallbacks", () => {
  assert.deepEqual(
    readTargetFromLocation({
      search: "?session=cff15814-325f-488e-88bf-1e166e457f91",
      hash: "#turn-12",
    }),
    { kind: "session", id: "cff15814-325f-488e-88bf-1e166e457f91", turn: 12 },
  );

  assert.deepEqual(
    readTargetFromLocation({
      search: "?session=session-cff15814-325f-488e-88bf-1e166e457f91&workspace=ignored",
      hash: "#turn=5",
    }),
    { kind: "session", id: "cff15814-325f-488e-88bf-1e166e457f91", turn: 5 },
  );

  assert.deepEqual(
    readTargetFromLocation({
      search: "?workspace=fc8b75ae-107c-4b6c-978c-276270b03b8b",
      hash: "",
    }),
    { kind: "workspace", id: "fc8b75ae-107c-4b6c-978c-276270b03b8b", turn: null },
  );

  assert.deepEqual(
    readTargetFromLocation({
      search: "",
      hash: "#conversation://ba9e0834-aeeb-4c8a-accf-5f5d859ba939#turn-3",
    }),
    { kind: "session", id: "ba9e0834-aeeb-4c8a-accf-5f5d859ba939", turn: 3 },
  );

  assert.deepEqual(
    readTargetFromLocation({
      search: "",
      hash: "#turn-9",
    }),
    { kind: "turn", turn: 9 },
  );

  assert.equal(readTargetFromLocation({ search: "", hash: "#some-heading" }), null);
});

test("resolveSessionId: matches bare, prefixed, and >=6-char hex hashlets; returns null when absent", () => {
  const byId = {
    "session-cff15814-325f-488e-88bf-1e166e457f91": { title: "Session 1" },
    "bare-uuid-1234": { title: "Session 2" },
  };

  assert.equal(
    resolveSessionId("cff15814-325f-488e-88bf-1e166e457f91", byId),
    "session-cff15814-325f-488e-88bf-1e166e457f91",
  );
  assert.equal(resolveSessionId("session-bare-uuid-1234", byId), "bare-uuid-1234");
  assert.equal(
    resolveSessionId("cff15814", byId),
    "session-cff15814-325f-488e-88bf-1e166e457f91",
  );
  assert.equal(
    resolveSessionId("CFF15814", byId),
    "session-cff15814-325f-488e-88bf-1e166e457f91",
  );

  // Critical regression checks: unknown IDs (both short strings and full UUIDs) MUST return null
  assert.equal(resolveSessionId("unknown-id", byId), null);
  assert.equal(resolveSessionId("11111111-2222-3333-4444-555555555555", byId), null);
  assert.equal(resolveSessionId("cff15", byId), null); // <6 chars rejected
});

test("isFullUuid: distinguishes full 36-char UUIDs from hashlets and typos", () => {
  assert.equal(isFullUuid("cff15814-325f-488e-88bf-1e166e457f91"), true);
  assert.equal(isFullUuid("session-cff15814-325f-488e-88bf-1e166e457f91"), true);
  assert.equal(isFullUuid("cff15814"), false);
  assert.equal(isFullUuid("not-a-uuid"), false);
});

test("parseInChatLink: routes conversation://, #turn-N, and same-origin GUI links while ignoring API/external URLs", () => {
  const origin = "http://127.0.0.1:3080";

  assert.deepEqual(
    parseInChatLink("conversation://497bfd25-86d7-4939-8981-74f36eed7320#turn-42", origin),
    { kind: "session", sessionId: "497bfd25-86d7-4939-8981-74f36eed7320", turn: 42 },
  );
  assert.deepEqual(parseInChatLink("conversation://cff15814#turn-7", origin), {
    kind: "session",
    sessionId: "cff15814",
    turn: 7,
  });
  assert.deepEqual(parseInChatLink("#turn-5", origin), { kind: "turn", turn: 5 });
  assert.deepEqual(
    parseInChatLink("http://127.0.0.1:3080/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-7", origin),
    { kind: "session", sessionId: "cff15814-325f-488e-88bf-1e166e457f91", turn: 7 },
  );
  assert.deepEqual(parseInChatLink("/?session=ba9e0834#turn-3", origin), {
    kind: "session",
    sessionId: "ba9e0834",
    turn: 3,
  });
  assert.deepEqual(
    parseInChatLink("http://127.0.0.1:3080/?workspace=fc8b75ae-107c-4b6c-978c-276270b03b8b", origin),
    { kind: "workspace", workspaceId: "fc8b75ae-107c-4b6c-978c-276270b03b8b", turn: null },
  );

  // Non-root API paths and external hosts must NOT be intercepted
  assert.equal(parseInChatLink("http://127.0.0.1:3080/api/export?session=123", origin), null);
  assert.equal(parseInChatLink("https://example.com/?session=123", origin), null);
  assert.equal(parseInChatLink("http://otherhost:3080/?session=123", origin), null);
});

test("formatDeepLinkUrl: formats session + turn, preserves unrelated query params, and clears cleanly on null", () => {
  assert.equal(
    formatDeepLinkUrl({
      pathname: "/",
      search: "?session=session-old&workspace=ws1&foo=bar",
      sessionId: "session-cff15814-325f-488e-88bf-1e166e457f91",
      turn: 12,
    }),
    "/?foo=bar&session=cff15814-325f-488e-88bf-1e166e457f91#turn-12",
  );

  // Clearing on blank / New Session strips session, workspace, and #turn-N
  assert.equal(
    formatDeepLinkUrl({
      pathname: "/",
      search: "?session=cff15814&foo=bar",
      sessionId: null,
      preserveHash: "#turn-12",
    }),
    "/?foo=bar",
  );
});

test("formatTurnPermalink: emits 8-char hashlet, avoids duplicate Turn label, and sanitizes brackets", () => {
  assert.equal(
    formatTurnPermalink("session-cff15814-325f-488e-88bf-1e166e457f91", 12, "Code Audit"),
    "[Code Audit · Turn 12](conversation://cff15814#turn-12)",
  );

  // Untitled session should not produce "[Turn 5 · Turn 5]"
  assert.equal(
    formatTurnPermalink("session-cff15814-325f-488e-88bf-1e166e457f91", 5, null),
    "[Turn 5](conversation://cff15814#turn-5)",
  );

  // Brackets and newlines in session title must not corrupt Markdown link syntax
  assert.equal(sanitizePermalinkLabel("Fix [bug]\nin [router]"), "Fix (bug) in (router)");
  assert.equal(
    formatTurnPermalink("session-cff15814-325f-488e-88bf-1e166e457f91", 3, "Fix [bug]\nin [router]"),
    "[Fix (bug) in (router) · Turn 3](conversation://cff15814#turn-3)",
  );
});
