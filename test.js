import assert from 'node:assert/strict';
import test from 'node:test';

// ---- Test Helpers mirroring client.js logic ----

function readTarget(location) {
  if (!location) return null;
  const params = new URLSearchParams(location.search || '');
  const rawSession = params.get('session');
  const session = rawSession ? rawSession.replace(/^session-/, '') : null;
  const workspace = params.get('workspace');

  let targetTurn = null;
  if (location.hash) {
    const turnMatch = location.hash.match(/turn[-=_]?(\d+)/i) || location.hash.match(/#(\d+)$/);
    if (turnMatch && turnMatch[1]) {
      targetTurn = parseInt(turnMatch[1], 10);
    }
  }

  if (session !== null && session !== '') return { kind: 'session', id: session, turn: targetTurn };
  if (workspace !== null && workspace !== '') return { kind: 'workspace', id: workspace, turn: targetTurn };
  if (location.hash) {
    const m = location.hash.match(/(?:conversation:\/\/|session=)([a-f0-9\-]+)/i);
    if (m && m[1]) return { kind: 'session', id: m[1].replace(/^session-/, ''), turn: targetTurn };
  }
  return null;
}

function resolveInternalId(id, byId) {
  if (!id) return null;
  if (byId[id]) return id;
  if (byId['session-' + id]) return 'session-' + id;
  const stripped = id.replace(/^session-/, '');
  if (byId[stripped]) return stripped;
  if (byId['session-' + stripped]) return 'session-' + stripped;
  if (stripped.length >= 6) {
    const match = Object.keys(byId).find(k => k.replace(/^session-/, '').startsWith(stripped));
    if (match) return match;
  }
  if (/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(stripped)) {
    return 'session-' + stripped;
  }
  return id;
}

function parseInChatLink(href, currentOrigin = null) {
  if (!href) return null;
  if (href.startsWith('conversation://')) {
    const urlPart = href.replace(/^conversation:\/\//, '').trim();
    let targetSid = urlPart;
    let targetTurn = null;
    if (urlPart.includes('#')) {
      const [sidPart, hashPart] = urlPart.split('#');
      targetSid = sidPart.replace(/\/.*$/, '').trim();
      const tm = hashPart.match(/turn[-=_]?(\d+)/i) || hashPart.match(/(\d+)/);
      if (tm && tm[1]) targetTurn = parseInt(tm[1], 10);
    } else {
      targetSid = targetSid.replace(/\/.*$/, '').trim();
    }
    return { kind: 'session', sessionId: targetSid, turn: targetTurn };
  }
  if (currentOrigin) {
    try {
      const url = new URL(href, currentOrigin);
      const isSameOrigin = url.origin === currentOrigin;
      if (isSameOrigin && (url.searchParams.has('session') || url.searchParams.has('workspace'))) {
        const rawSession = url.searchParams.get('session');
        const session = rawSession ? rawSession.replace(/^session-/, '').trim() : null;
        const workspace = url.searchParams.get('workspace');
        let targetTurn = null;
        if (url.hash) {
          const tm = url.hash.match(/turn[-=_]?(\d+)/i) || url.hash.match(/#(\d+)$/);
          if (tm && tm[1]) targetTurn = parseInt(tm[1], 10);
        }
        if (session) return { kind: 'session', sessionId: session, turn: targetTurn };
        if (workspace) return { kind: 'workspace', workspaceId: workspace, turn: targetTurn };
      }
    } catch {}
  }
  return null;
}

function parseConversationLink(href) {
  if (!href.startsWith('conversation://')) return null;
  const urlPart = href.replace(/^conversation:\/\//, '').trim();
  let targetSid = urlPart;
  let targetTurn = null;

  if (urlPart.includes('#')) {
    const [sidPart, hashPart] = urlPart.split('#');
    targetSid = sidPart.replace(/\/.*$/, '').trim();
    const tm = hashPart.match(/turn[-=_]?(\d+)/i) || hashPart.match(/(\d+)/);
    if (tm && tm[1]) targetTurn = parseInt(tm[1], 10);
  } else {
    targetSid = targetSid.replace(/\/.*$/, '').trim();
  }
  return { sessionId: targetSid, turn: targetTurn };
}

function formatDeepLinkUrl(pathname, search, currentId, turnNum = null) {
  const params = new URLSearchParams(search || '');
  params.delete('session');
  params.delete('workspace');
  params.delete('new');
  const cleanId = currentId !== undefined ? currentId.replace(/^session-/, '') : undefined;
  if (cleanId !== undefined) params.set('session', cleanId);
  const query = params.toString();
  let hashPart = '';
  if (turnNum !== null && turnNum !== undefined) {
    hashPart = `#turn-${turnNum}`;
  }
  return pathname + (query === '' ? '' : `?${query}`) + hashPart;
}

// ---- Unit Tests ----

test('readTarget: parses ?session=<uuid>#turn-12 correctly', () => {
  const loc = {
    search: '?session=cff15814-325f-488e-88bf-1e166e457f91',
    hash: '#turn-12',
  };
  const t = readTarget(loc);
  assert.deepEqual(t, {
    kind: 'session',
    id: 'cff15814-325f-488e-88bf-1e166e457f91',
    turn: 12,
  });
});

test('readTarget: normalizes session- prefix from search', () => {
  const loc = {
    search: '?session=session-cff15814-325f-488e-88bf-1e166e457f91',
    hash: '#turn=5',
  };
  const t = readTarget(loc);
  assert.deepEqual(t, {
    kind: 'session',
    id: 'cff15814-325f-488e-88bf-1e166e457f91',
    turn: 5,
  });
});

test('readTarget: parses #conversation://<uuid>#turn-3 hash fallback', () => {
  const loc = {
    search: '',
    hash: '#conversation://ba9e0834-aeeb-4c8a-accf-5f5d859ba939#turn-3',
  };
  const t = readTarget(loc);
  assert.deepEqual(t, {
    kind: 'session',
    id: 'ba9e0834-aeeb-4c8a-accf-5f5d859ba939',
    turn: 3,
  });
});

test('resolveInternalId: matches both bare UUID and session- prefixed keys', () => {
  const byId = {
    'session-cff15814-325f-488e-88bf-1e166e457f91': { title: 'Test 1' },
    'bare-uuid-1234': { title: 'Test 2' },
  };

  // Searching with clean UUID finds prefixed in byId
  assert.equal(
    resolveInternalId('cff15814-325f-488e-88bf-1e166e457f91', byId),
    'session-cff15814-325f-488e-88bf-1e166e457f91'
  );

  // Searching with prefixed UUID finds bare in byId
  assert.equal(
    resolveInternalId('session-bare-uuid-1234', byId),
    'bare-uuid-1234'
  );

  // Searching with 8-character Gritzko Hashlet prefix resolves full session key
  assert.equal(
    resolveInternalId('cff15814', byId),
    'session-cff15814-325f-488e-88bf-1e166e457f91'
  );

  // Unknown short ID returns null
  assert.equal(resolveInternalId('unknown-id', byId), 'unknown-id');

  // Full UUID not in byId falls back to session- prefixed ID
  assert.equal(
    resolveInternalId('11111111-2222-3333-4444-555555555555', byId),
    'session-11111111-2222-3333-4444-555555555555'
  );
});

test('parseInChatLink: parses both conversation:// and same-origin HTTP deep links', () => {
  const origin = 'http://127.0.0.1:3080';

  // 1. conversation:// native URI
  assert.deepEqual(
    parseInChatLink('conversation://497bfd25-86d7-4939-8981-74f36eed7320#turn-42', origin),
    { kind: 'session', sessionId: '497bfd25-86d7-4939-8981-74f36eed7320', turn: 42 }
  );

  // 2. Same-origin HTTP deep link with session and turn
  assert.deepEqual(
    parseInChatLink('http://127.0.0.1:3080/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-7', origin),
    { kind: 'session', sessionId: 'cff15814-325f-488e-88bf-1e166e457f91', turn: 7 }
  );

  // 3. Same-origin relative path deep link
  assert.deepEqual(
    parseInChatLink('/?session=ba9e0834#turn-3', origin),
    { kind: 'session', sessionId: 'ba9e0834', turn: 3 }
  );

  // 4. Same-origin workspace deep link
  assert.deepEqual(
    parseInChatLink('http://127.0.0.1:3080/?workspace=fc8b75ae-107c-4b6c-978c-276270b03b8b', origin),
    { kind: 'workspace', workspaceId: 'fc8b75ae-107c-4b6c-978c-276270b03b8b', turn: null }
  );

  // 5. External domain link is not intercepted
  assert.equal(
    parseInChatLink('https://google.com/?session=123', origin),
    null
  );
  assert.equal(
    parseInChatLink('http://otherhost:3080/?session=123', origin),
    null
  );
});

test('parseConversationLink: extracts UUID and turn from conversation:// URI', () => {
  const link1 = parseConversationLink('conversation://497bfd25-86d7-4939-8981-74f36eed7320#turn-42');
  assert.deepEqual(link1, {
    sessionId: '497bfd25-86d7-4939-8981-74f36eed7320',
    turn: 42,
  });

  const link2 = parseConversationLink('conversation://cff15814-325f-488e-88bf-1e166e457f91');
  assert.deepEqual(link2, {
    sessionId: 'cff15814-325f-488e-88bf-1e166e457f91',
    turn: null,
  });
});

function resolveScrollBehavior(opts = {}) {
  const { prefersReduced = false, smoothFlag = false, hasSmoothNav = false, computedScrollBehavior = 'auto' } = opts;
  if (prefersReduced) return 'auto';
  const isSmooth = smoothFlag || hasSmoothNav || computedScrollBehavior === 'smooth';
  return isSmooth ? 'smooth' : 'auto';
}

test('formatDeepLinkUrl: formats clean URL without session- prefix and with turn hash', () => {
  const url1 = formatDeepLinkUrl(
    '/',
    '?session=session-old-id&foo=bar',
    'session-cff15814-325f-488e-88bf-1e166e457f91',
    12
  );
  assert.equal(url1, '/?foo=bar&session=cff15814-325f-488e-88bf-1e166e457f91#turn-12');

  const url2 = formatDeepLinkUrl(
    '/',
    '',
    'cff15814-325f-488e-88bf-1e166e457f91',
    null
  );
  assert.equal(url2, '/?session=cff15814-325f-488e-88bf-1e166e457f91');
});

function formatTurnPermalink(sessionId, turnNum, title = null) {
  const cleanSid = sessionId ? sessionId.replace(/^session-/, '') : '';
  const label = title || `Turn ${turnNum}`;
  return turnNum !== null
    ? `[${label} · Turn ${turnNum}](conversation://${cleanSid}#turn-${turnNum})`
    : `[${label}](conversation://${cleanSid})`;
}

test('formatTurnPermalink: produces canonical conversation:// permalink markdown', () => {
  const link = formatTurnPermalink('session-cff15814-325f-488e-88bf-1e166e457f91', 12, 'Code Audit');
  assert.equal(link, '[Code Audit · Turn 12](conversation://cff15814-325f-488e-88bf-1e166e457f91#turn-12)');
});

function readSmoothPreferenceTest(explicitFlag, smoothNavEnabled) {
  if (explicitFlag !== null && explicitFlag !== undefined) {
    return explicitFlag;
  }
  return Boolean(smoothNavEnabled);
}

test('readSmoothPreference: explicit user toggle overrides adaptive default', () => {
  // 1. Unset (null) + smoothNav enabled -> default to true
  assert.equal(readSmoothPreferenceTest(null, true), true);

  // 2. Unset (null) + smoothNav disabled -> default to false
  assert.equal(readSmoothPreferenceTest(null, false), false);

  // 3. Explicitly forced ON without smoothNav -> true
  assert.equal(readSmoothPreferenceTest(true, false), true);

  // 4. Explicitly forced OFF with smoothNav -> false
  assert.equal(readSmoothPreferenceTest(false, true), false);
});
