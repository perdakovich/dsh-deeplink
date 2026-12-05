import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = dirname(fileURLToPath(import.meta.url));
const CLIENT_BUNDLE_PATH = join(ROOT, "..", "lib", "client.js");

function createClientHarness(opts: {
  search?: string;
  hash?: string;
  initialStoredSession?: string | null;
  byId?: Record<string, any>;
  archivedSessionIds?: string[];
  phase?: "loading" | "ready";
  locale?: string;
}) {
  const code = readFileSync(CLIENT_BUNDLE_PATH, "utf8");
  const storage = new Map<string, string>();
  if (opts.initialStoredSession) {
    storage.set("dsh.sessions.current", JSON.stringify({ sessionId: opts.initialStoredSession }));
  }

  const locationState = {
    origin: "http://127.0.0.1:3080",
    pathname: "/",
    search: opts.search ?? "",
    hash: opts.hash ?? "",
    get href() {
      return this.origin + this.pathname + this.search + this.hash;
    },
  };

  const historyCalls: Array<{ method: "pushState" | "replaceState"; state: any; url: string }> = [];
  const applyUrl = (url: string) => {
    const parsed = new URL(url, locationState.origin);
    locationState.pathname = parsed.pathname;
    locationState.search = parsed.search;
    locationState.hash = parsed.hash;
  };

  const history = {
    pushState(state: any, _title: string, url: string) {
      historyCalls.push({ method: "pushState", state, url });
      applyUrl(url);
    },
    replaceState(state: any, _title: string, url: string) {
      historyCalls.push({ method: "replaceState", state, url });
      applyUrl(url);
    },
  };

  const windowListeners = new Map<string, Set<(...args: any[]) => void>>();
  const docListeners = new Map<string, Set<(...args: any[]) => void>>();
  const headChildren: any[] = [];
  let domConversationSid: string | null = null;
  let domTurnNodes: Array<{ turn: number; top: number; bottom: number }> = [];

  const scroller = {
    scrollTop: 0,
    scrollHeight: 1200,
    clientHeight: 600,
    scrollCalls: [] as Array<{ top: number; behavior: string }>,
    getBoundingClientRect: () => ({ top: 0, bottom: 600 }),
    scrollTo(arg: { top: number; behavior: string }) {
      this.scrollCalls.push(arg);
      this.scrollTop = arg.top;
    },
  };

  const makeTurnEl = (node: { turn: number; top: number; bottom: number }) => ({
    dataset: { chatTurn: String(node.turn) },
    parentElement: null,
    getAttribute(attr: string) {
      if (attr === "data-chat-turn" || attr === "data-turn-tail") return String(node.turn);
      return null;
    },
    closest(sel: string) {
      if (sel === ".EvIC1a_scroll") return scroller;
      if (sel === "[data-chat-flow-key]") return this;
      return null;
    },
    getBoundingClientRect: () => ({ top: node.top, bottom: node.bottom }),
  });

  const document = {
    head: {
      appendChild(el: any) {
        el.remove = () => {
          const i = headChildren.indexOf(el);
          if (i >= 0) headChildren.splice(i, 1);
        };
        headChildren.push(el);
      },
    },
    body: {
      appendChild() {},
    },
    documentElement: {
      scrollHeight: 1200,
      clientHeight: 600,
      getBoundingClientRect: () => ({ top: 0, bottom: 600 }),
    },
    createElement(tag: string) {
      return { tag, dataset: {}, style: {}, setAttribute() {}, remove() {} };
    },
    querySelector(sel: string) {
      if (sel === "[data-conversation-session]") {
        return domConversationSid
          ? { getAttribute: () => domConversationSid }
          : null;
      }
      if (sel === ".EvIC1a_scroll") return scroller;
      const turnMatch = sel.match(/\[data-(?:chat-turn|turn-process|turn-tail)="(\d+)"\]/);
      if (turnMatch) {
        const t = Number(turnMatch[1]);
        const found = domTurnNodes.find((n) => n.turn === t);
        return found ? makeTurnEl(found) : null;
      }
      return null;
    },
    querySelectorAll(sel: string) {
      if (sel.includes("[data-chat-turn]")) {
        return domTurnNodes.map(makeTurnEl);
      }
      return [];
    },
    addEventListener(type: string, fn: any) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: any) {
      docListeners.get(type)?.delete(fn);
    },
  };

  let loadedModule: any = null;
  const windowObj: any = {
    location: locationState,
    history,
    innerHeight: 600,
    scrollY: 0,
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ overflowY: "visible" }),
    addEventListener(type: string, fn: any) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: any) {
      windowListeners.get(type)?.delete(fn);
    },
    __ModuleLoader__: {
      load(entry: any) {
        loadedModule = entry;
      },
    },
  };

  let clipboardText: string | null = null;
  const navigatorObj = {
    language: opts.locale || "en-US",
    clipboard: {
      async writeText(text: string) {
        clipboardText = text;
      },
    },
  };

  const reactStub = {
    createElement(type: any, props: any, ...children: any[]) {
      return { type, props: props || {}, children };
    },
    useState(init: any) {
      const val = typeof init === "function" ? init() : init;
      return [val, () => {}];
    },
    useEffect() {},
    useRef(init: any) {
      return { current: init };
    },
  };

  const sandbox = vm.createContext({
    window: windowObj,
    location: locationState,
    history,
    document,
    navigator: navigatorObj,
    localStorage: {
      getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
      setItem: (k: string, v: string) => {
        storage.set(k, String(v));
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
    },
    URL,
    URLSearchParams,
    console: { warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  });

  new vm.Script(code, { filename: "lib/client.js" }).runInContext(sandbox);
  assert.ok(loadedModule, "window.__ModuleLoader__.load should be invoked");

  const exportsObj = loadedModule.factory((id: string) => {
    if (id === "react") return reactStub;
    throw new Error(`Unexpected require: ${id}`);
  });

  // Mock DSH 0.2.x services
  const sessionSubs = new Set<() => void>();
  const workspaceSubs = new Set<() => void>();
  let sessionPhase: "loading" | "ready" = opts.phase ?? "ready";
  const byId: Record<string, any> = { ...(opts.byId || {}) };
  const archived = new Set<string>(opts.archivedSessionIds || []);
  const openedSessions: string[] = [];
  const unarchivedSessions: string[] = [];
  const loadThroughCalls: Array<{ sid: string; seq: number }> = [];
  const registeredSlots = new Map<string, { meta: any; component: any }>();
  const cleanups: Array<() => void> = [];

  const setActiveMainView = (sid: string | null, commitDomImmediately = true) => {
    for (const entry of Object.values(byId)) {
      if (entry.retainedBy) delete entry.retainedBy.mainView;
    }
    if (sid && byId[sid]) {
      byId[sid].retainedBy = { ...(byId[sid].retainedBy || {}), mainView: 1 };
    }
    if (commitDomImmediately) {
      domConversationSid = sid;
    }
    for (const sub of sessionSubs) sub();
  };

  const sessions = {
    list: {
      getSnapshot: () => ({ phase: sessionPhase, byId }),
      subscribe: (fn: () => void) => {
        sessionSubs.add(fn);
        return () => sessionSubs.delete(fn);
      },
    },
    binding(id: string) {
      const entry = byId[id];
      if (!entry) return undefined;
      return {
        session: {
          projections: {
            faceOf(key: string) {
              if (key !== "turnOutline") return undefined;
              return { getSnapshot: () => ({ turns: entry.turns || [] }) };
            },
          },
          async loadThrough(seq: number) {
            loadThroughCalls.push({ sid: id, seq });
          },
        },
      };
    },
  };

  const workspaces = {
    list: {
      getSnapshot: () => ({
        phase: "ready",
        items: [{ workspaceId: "ws-1" }],
        archivedSessionIds: [...archived],
      }),
      subscribe: (fn: () => void) => {
        workspaceSubs.add(fn);
        return () => workspaceSubs.delete(fn);
      },
    },
  };

  let deferDomOnOpen = false;
  const uiWorkspace = {
    openSession(id: string) {
      openedSessions.push(id);
      setActiveMainView(id, !deferDomOnOpen);
    },
    async unarchiveSession(id: string) {
      unarchivedSessions.push(id);
      archived.delete(id);
    },
    async openWorkspace() {},
  };

  const ctx = {
    locale: {
      getSnapshot: () => ({ active: opts.locale || "en" }),
      subscribe: () => () => {},
    },
    slots: {
      inject(_slot: string, fn: () => any) {
        return fn();
      },
      register(meta: any, component: any) {
        const key = meta.key ? `${meta.name}:${meta.key}` : `${meta.name}:${meta.id}`;
        registeredSlots.set(key, { meta, component });
        return () => registeredSlots.delete(key);
      },
    },
    get(serviceName: string) {
      if (serviceName === "sessions") return sessions;
      if (serviceName === "workspaces") return workspaces;
      if (serviceName === "uiWorkspace") return uiWorkspace;
      return undefined;
    },
    effect(fn: () => () => void) {
      const cleanup = fn();
      if (typeof cleanup === "function") cleanups.push(cleanup);
    },
  };

  return {
    loadedModule,
    exportsObj,
    ctx,
    storage,
    locationState,
    historyCalls,
    openedSessions,
    unarchivedSessions,
    loadThroughCalls,
    registeredSlots,
    headChildren,
    scroller,
    docListeners,
    windowListeners,
    getClipboard: () => clipboardText,
    setActiveMainView,
    setDomConversation(sid: string | null, turns: Array<{ turn: number; top: number; bottom: number }>) {
      domConversationSid = sid;
      domTurnNodes = turns;
    },
    setDeferDomOnOpen(v: boolean) {
      deferDomOnOpen = v;
    },
    disposeAll() {
      for (const fn of cleanups.splice(0)) fn();
    },
  };
}

test("built lib/client.js registers unscoped id 'dsh-deeplink' and matching plugins.bundle.config key", () => {
  const h = createClientHarness({
    byId: {
      "session-aaaa1111-2222-3333-4444-555555555555": {
        id: "session-aaaa1111-2222-3333-4444-555555555555",
        retainedBy: { mainView: 1 },
      },
    },
  });

  assert.equal(h.loadedModule.id, "dsh-deeplink");
  h.exportsObj.apply(h.ctx);

  // Verify plugins.bundle.config matches package.json name 'dsh-deeplink' and uses zero dead YyYd_a_* classes
  const bundleSlot = h.registeredSlots.get("plugins.bundle.config:dsh-deeplink");
  assert.ok(bundleSlot, "plugins.bundle.config must be registered under key 'dsh-deeplink'");
  const tree = JSON.stringify(bundleSlot!.component());
  assert.ok(!tree.includes("YyYd_a_"), "must not render removed 0.1.x YyYd_a_* classes");
  assert.ok(tree.includes("dshdl-config"));

  // Verify style tag uses unscoped dataset.plugin
  assert.equal(h.headChildren.length, 1);
  assert.equal(h.headChildren[0].dataset.plugin, "dsh-deeplink");

  h.disposeAll();
  assert.equal(h.headChildren.length, 0);
});

test("unknown ?session= rolls back pre-seeded localStorage and falls back to previous session", () => {
  const prevId = "session-99999999-8888-7777-6666-555555555555";
  const h = createClientHarness({
    search: "?session=11111111-2222-3333-4444-555555555555",
    initialStoredSession: prevId,
    byId: {
      [prevId]: { id: prevId, title: "Previous Session", retainedBy: {} },
    },
  });

  // Pre-seed happened on load because target was a full UUID
  assert.match(h.storage.get("dsh.sessions.current") || "", /11111111-2222/);

  h.exportsObj.apply(h.ctx);

  // Target was missing from byId -> rolled back storage, opened previous session, synced URL to previous session
  assert.deepEqual(h.openedSessions, [prevId]);
  assert.equal(
    h.locationState.search,
    "?session=99999999-8888-7777-6666-555555555555",
  );
  assert.equal(
    h.storage.get("dsh.sessions.current"),
    JSON.stringify({ sessionId: prevId }),
  );
  h.disposeAll();
});

test("switching sessions or clearing to New Session never leaks old #turn-N or stale ?session=", () => {
  const sidA = "session-aaaa1111-2222-3333-4444-555555555555";
  const sidB = "session-bbbb1111-2222-3333-4444-555555555555";
  const h = createClientHarness({
    search: "?session=aaaa1111-2222-3333-4444-555555555555",
    hash: "#turn-14",
    byId: {
      [sidA]: { id: sidA, retainedBy: { mainView: 1 } },
      [sidB]: { id: sidB, retainedBy: {} },
    },
  });

  h.exportsObj.apply(h.ctx);
  assert.equal(h.locationState.hash, "#turn-14");

  // Switch to Session B (e.g. sidebar click or prompt-edit fork): #turn-14 MUST NOT leak!
  h.setActiveMainView(sidB);
  assert.equal(h.locationState.search, "?session=bbbb1111-2222-3333-4444-555555555555");
  assert.equal(h.locationState.hash, "");

  // Clear selection (New Session blank hero): ?session= MUST be stripped!
  h.setActiveMainView(null);
  assert.equal(h.locationState.search, "");
  assert.equal(h.locationState.hash, "");

  h.disposeAll();
});

test("cross-session conversation://#turn-3 click does NOT scroll Session A's stale Turn 3", async () => {
  const sidA = "session-aaaa1111-2222-3333-4444-555555555555";
  const sidB = "session-bbbb1111-2222-3333-4444-555555555555";
  const h = createClientHarness({
    byId: {
      [sidA]: { id: sidA, retainedBy: { mainView: 1 }, turns: [{ turn: 3, seq: 30 }] },
      [sidB]: { id: sidB, retainedBy: {}, turns: [{ turn: 3, seq: 90 }] },
    },
  });

  // Session A currently has Turn 3 mounted in the DOM; defer Session B DOM commit on openSession
  h.setDomConversation(sidA, [{ turn: 3, top: 200, bottom: 320 }]);
  h.setDeferDomOnOpen(true);

  h.exportsObj.apply(h.ctx);

  const clickHandlers = [...(h.docListeners.get("click") || [])];
  assert.equal(clickHandlers.length, 1);

  let prevented = false;
  clickHandlers[0]({
    defaultPrevented: false,
    button: 0,
    target: {
      closest: (sel: string) =>
        sel === "a"
          ? { getAttribute: (a: string) => (a === "href" ? "conversation://bbbb1111#turn-3" : null) }
          : null,
    },
    preventDefault() {
      prevented = true;
    },
    stopPropagation() {},
  });

  assert.equal(prevented, true);
  assert.deepEqual(h.openedSessions, [sidB]);
  assert.equal(h.locationState.search, "?session=bbbb1111-2222-3333-4444-555555555555");
  assert.equal(h.locationState.hash, "#turn-3");

  // Crucial check: Session A's scroller was NOT scrolled synchronously, and loadThrough targeted Session B (seq 90)!
  assert.equal(h.scroller.scrollCalls.length, 0);
  assert.deepEqual(h.loadThroughCalls, [{ sid: sidB, seq: 90 }]);

  h.disposeAll();
});

test("auto-unarchives archived session on deep-link jump and copies sanitized hashlet permalink", async () => {
  const sid = "session-cff15814-325f-488e-88bf-1e166e457f91";
  const h = createClientHarness({
    search: "?session=cff15814",
    archivedSessionIds: [sid],
    byId: {
      [sid]: { id: sid, title: "Audit [v2]", retainedBy: {} },
    },
  });

  h.exportsObj.apply(h.ctx);
  await new Promise((r) => setTimeout(r, 10));

  assert.deepEqual(h.unarchivedSessions, [sid]);
  assert.deepEqual(h.openedSessions, [sid]);

  // Exercise TurnPermalinkAction button click
  const actionSlot = h.registeredSlots.get(
    "conversation.chat.assistant-actions:turn-permalink-action",
  );
  assert.ok(actionSlot);
  const vnode = actionSlot!.component();
  vnode.props.onClick({
    preventDefault() {},
    stopPropagation() {},
    currentTarget: {
      closest: (sel: string) =>
        sel === "[data-turn-tail]"
          ? { getAttribute: (a: string) => (a === "data-turn-tail" ? "8" : null) }
          : null,
    },
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(h.getClipboard(), "[Audit (v2) · Turn 8](conversation://cff15814#turn-8)");

  h.disposeAll();
});

test("same-session conversation:// quote click pushes #turn-N history and popstate navigates back", () => {
  const sidA = "session-aaaa1111-2222-3333-4444-555555555555";
  const sidB = "session-bbbb1111-2222-3333-4444-555555555555";
  const h = createClientHarness({
    search: "?session=aaaa1111-2222-3333-4444-555555555555",
    byId: {
      [sidA]: { id: sidA, retainedBy: { mainView: 1 } },
      [sidB]: { id: sidB, retainedBy: {} },
    },
  });

  h.setDomConversation(sidA, [{ turn: 5, top: 240, bottom: 380 }]);
  h.exportsObj.apply(h.ctx);

  const clickHandler = [...(h.docListeners.get("click") || [])][0];
  clickHandler({
    defaultPrevented: false,
    button: 0,
    target: {
      closest: (sel: string) =>
        sel === "a"
          ? { getAttribute: (a: string) => (a === "href" ? "conversation://aaaa1111#turn-5" : null) }
          : null,
    },
    preventDefault() {},
    stopPropagation() {},
  });

  // Same-session turn link MUST update URL hash and push history so Back returns cleanly
  assert.equal(h.locationState.hash, "#turn-5");
  assert.equal(h.historyCalls.at(-1)?.method, "pushState");

  // Simulate browser Back (popstate) to Session B
  h.locationState.search = "?session=bbbb1111-2222-3333-4444-555555555555";
  h.locationState.hash = "";
  const popHandler = [...(h.windowListeners.get("popstate") || [])][0];
  popHandler();

  assert.deepEqual(h.openedSessions, [sidB]);
  // Popstate settlement must use replaceState rather than pushing a duplicate history entry
  assert.equal(h.historyCalls.at(-1)?.method, "replaceState");

  h.disposeAll();
});

test("DeeplinkSettings localizes into Russian when locale is ru", () => {
  const h = createClientHarness({
    locale: "ru",
    byId: {},
  });

  h.exportsObj.apply(h.ctx);
  const bundleSlot = h.registeredSlots.get("plugins.bundle.config:dsh-deeplink");
  assert.ok(bundleSlot);
  const rendered = JSON.stringify(bundleSlot!.component());
  assert.ok(rendered.includes("Прямые ссылки"));
  assert.ok(rendered.includes("Синхронизировать адресную строку"));

  h.disposeAll();
});

