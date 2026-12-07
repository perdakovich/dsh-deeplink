import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = dirname(fileURLToPath(import.meta.url));
const CLIENT_BUNDLE_PATH = join(ROOT, "..", "lib", "client.js");

function createClientHarness(opts: {
  origin?: string;
  search?: string;
  hash?: string;
  initialStoredSession?: string | null;
  byId?: Record<string, any>;
  archivedSessionIds?: string[];
  sessionPhase?: "loading" | "ready";
  workspacePhase?: "loading" | "ready";
  locale?: string;
  primitives?: any;
}) {
  const code = readFileSync(CLIENT_BUNDLE_PATH, "utf8");
  const storage = new Map<string, string>();
  if (opts.initialStoredSession) {
    storage.set("dsh.sessions.current", JSON.stringify({ sessionId: opts.initialStoredSession }));
  }

  const locationState = {
    origin: opts.origin ?? "http://127.0.0.1:3080",
    protocol: (opts.origin ?? "http://127.0.0.1:3080").startsWith("https:") ? "https:" : "http:",
    pathname: "/",
    search: opts.search ?? "",
    hash: opts.hash ?? "",
    get href() {
      return this.origin + this.pathname + this.search + this.hash;
    },
  };

  let historyState: any = null;
  const historyCalls: Array<{ method: "pushState" | "replaceState"; state: any; url: string }> = [];
  const applyUrl = (url: string) => {
    const parsed = new URL(url, "http://127.0.0.1:3080");
    locationState.pathname = parsed.pathname;
    locationState.search = parsed.search;
    locationState.hash = parsed.hash;
  };

  const history = {
    get state() {
      return historyState;
    },
    pushState(state: any, _title: string, url: string) {
      historyState = state;
      historyCalls.push({ method: "pushState", state, url });
      applyUrl(url);
    },
    replaceState(state: any, _title: string, url: string) {
      historyState = state;
      historyCalls.push({ method: "replaceState", state, url });
      applyUrl(url);
    },
  };

  const windowListeners = new Map<string, Set<(...args: any[]) => void>>();
  const docListeners = new Map<string, Set<(...args: any[]) => void>>();
  const windowOpenCalls: Array<{ url: string; target: string }> = [];
  const headChildren: any[] = [];
  let domConversationSid: string | null = null;
  let domTurnNodes: Array<{ turn: number; top: number; bottom: number }> = [];

  const scroller = {
    isConnected: true,
    scrollTop: 0,
    scrollHeight: 2000,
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
    parentElement: scroller,
    getAttribute(attr: string) {
      if (attr === "data-chat-turn" || attr === "data-turn-tail") return String(node.turn);
      return null;
    },
    closest(sel: string) {
      if (sel === "[data-conversation-scroll]") return scroller;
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
      scrollHeight: 2000,
      clientHeight: 600,
      getBoundingClientRect: () => ({ top: 0, bottom: 600 }),
    },
    createElement(tag: string) {
      return { tag, dataset: {}, style: {}, setAttribute() {}, remove() {} };
    },
    querySelector(sel: string) {
      if (sel === "[data-conversation-session]") {
        return domConversationSid
          ? { getAttribute: () => domConversationSid, parentElement: scroller }
          : null;
      }
      if (sel === "[data-conversation-scroll]") return scroller;
      if (sel.includes("[data-chat-turn]") && !sel.includes("=")) {
        return domTurnNodes.length > 0 ? makeTurnEl(domTurnNodes[0]) : null;
      }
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
    getComputedStyle: (el: any) => ({ overflowY: el === scroller ? "auto" : "visible" }),
    open(url: string, target: string) {
      windowOpenCalls.push({ url, target });
    },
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
  assert.ok(loadedModule);

  const defaultPrimitives = {
    Tooltip: function TooltipStub() {},
    Switch: function SwitchStub() {},
    SegmentedControl: function SegmentedControlStub() {},
    Input: function InputStub() {},
    IconLinkOutlineRegular: function IconLinkStub() {},
    IconCheckOutlineRegular: function IconCheckStub() {},
    IconCloseOutlineRegular: function IconCloseStub() {},
    async writeClipboard(text: string) {
      await navigatorObj.clipboard.writeText(text);
      return true;
    },
  };
  const primitivesStub = opts.primitives
    ? { ...defaultPrimitives, ...opts.primitives }
    : defaultPrimitives;

  const requiredIds: string[] = [];
  const exportsObj = loadedModule.factory((id: string) => {
    requiredIds.push(id);
    if (id === "react") return reactStub;
    if (id === "@deepseek-ai/dsh-client-ui-primitives") return primitivesStub;
    throw new Error(`Unexpected require: ${id}`);
  });

  const sessionSubs = new Set<() => void>();
  const workspaceSubs = new Set<() => void>();
  const sessionPhase: "loading" | "ready" = opts.sessionPhase ?? "ready";
  let workspacePhase: "loading" | "ready" = opts.workspacePhase ?? "ready";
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
            if (typeof entry.onLoadThrough === "function") {
              entry.onLoadThrough(seq);
            }
          },
        },
      };
    },
  };

  const workspaces = {
    list: {
      getSnapshot: () => ({
        phase: workspacePhase,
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
  let startSessionCalls = 0;
  const uiWorkspace = {
    openSession(id: string) {
      openedSessions.push(id);
      setActiveMainView(id, !deferDomOnOpen);
    },
    startSession() {
      startSessionCalls += 1;
      setActiveMainView(null);
    },
    async unarchiveSession(id: string) {
      unarchivedSessions.push(id);
      archived.delete(id);
    },
    async openWorkspace() {},
  };

  const localeService = {
    getSnapshot: () => ({ active: opts.locale || "en" }),
    subscribe: () => () => {},
  };

  const rawCtx: Record<string, any> = {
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
    sessions,
    workspaces,
    uiWorkspace,
    get(serviceName: string) {
      if (serviceName === "sessions") return sessions;
      if (serviceName === "workspaces") return workspaces;
      if (serviceName === "uiWorkspace") return uiWorkspace;
      if (serviceName === "locale") return localeService;
      return undefined;
    },
    effect(fn: () => () => void) {
      const cleanup = fn();
      if (typeof cleanup === "function") cleanups.push(cleanup);
    },
  };

  // Enforce Cordis 4 Proxy isolation: accessing any un-injected property (like ctx.locale) throws!
  const allowedProps = new Set([...exportsObj.inject, "get", "effect", "then"]);
  const ctx = new Proxy(rawCtx, {
    get(target, prop, receiver) {
      if (typeof prop === "symbol" || prop === "then") return Reflect.get(target, prop, receiver);
      if (!allowedProps.has(prop)) {
        throw new Error(`cannot get property "${prop}" without inject`);
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  return {
    loadedModule,
    exportsObj,
    requiredIds,
    ctx,
    storage,
    locationState,
    history,
    historyCalls,
    windowOpenCalls,
    openedSessions,
    unarchivedSessions,
    loadThroughCalls,
    registeredSlots,
    headChildren,
    scroller,
    docListeners,
    windowListeners,
    getClipboard: () => clipboardText,
    getStartSessionCalls: () => startSessionCalls,
    setWorkspacePhase(phase: "loading" | "ready") {
      workspacePhase = phase;
      for (const sub of workspaceSubs) sub();
    },
    setActiveMainView,
    setDomConversation(
      sid: string | null,
      turns: Array<{ turn: number; top: number; bottom: number }>,
    ) {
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

test("registers settings card (origin + copyFormat + trackTurn + smooth) and zero .EvIC1a_scroll CSS hashes", () => {
  const code = readFileSync(CLIENT_BUNDLE_PATH, "utf8");
  assert.ok(!code.includes("EvIC1a_scroll"), "bundle must not contain build-hashed CSS selectors");
  assert.ok(!code.includes("data-composer-fix"), "bundle must not couple to foreign plugin attributes");

  const h = createClientHarness({
    locale: "ru",
    byId: {},
  });
  h.exportsObj.apply(h.ctx);

  const bundleSlot = h.registeredSlots.get("plugins.bundle.config:dsh-deeplink");
  assert.ok(bundleSlot);
  const rendered = JSON.stringify(bundleSlot!.component());
  assert.ok(rendered.includes("Базовый URL"));
  assert.ok(rendered.includes("Формат ссылки"));
  assert.ok(rendered.includes("conversation://"));
  assert.ok(rendered.includes("Отслеживать ход в URL"));
  assert.ok(rendered.includes("Плавная прокрутка"));

  h.disposeAll();
});

test("settings origin + copyFormat + Click vs Shift+Click on 🔗 work end-to-end", async () => {
  const sid = "session-cff15814-325f-488e-88bf-1e166e457f91";
  const h = createClientHarness({
    origin: "http://127.0.0.1:3080",
    byId: {
      [sid]: { id: sid, retainedBy: { mainView: 1 } },
    },
  });
  h.exportsObj.apply(h.ctx);

  const bundleSlot = h.registeredSlots.get("plugins.bundle.config:dsh-deeplink")!;
  const actionSlot = h.registeredSlots.get(
    "conversation.chat.assistant-actions:turn-permalink-action",
  )!;

  const findInTree = (node: any, pred: (n: any) => boolean): any => {
    if (!node || typeof node !== "object") return null;
    if (pred(node)) return node;
    for (const child of node.children || []) {
      const found = findInTree(child, pred);
      if (found) return found;
    }
    return null;
  };

  const clickCopy = async (shiftKey = false) => {
    const btn = findInTree(actionSlot.component(), (n) => n.type === "button");
    btn.props.onClick({
      shiftKey,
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
    return h.getClipboard();
  };

  // 1. Default settings (blank origin, format = http):
  //    Click -> tab origin HTTP URL; Shift+Click -> conversation://
  assert.equal(
    await clickCopy(false),
    "http://127.0.0.1:3080/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-8",
  );
  assert.equal(
    await clickCopy(true),
    "conversation://cff15814-325f-488e-88bf-1e166e457f91#turn-8",
  );

  // 2. Configure Canonical Origin in Settings ("https://dsh.lan/") -> normalizes & overrides 127.0.0.1!
  let settingsTree = bundleSlot.component();
  const originInput = findInTree(
    settingsTree,
    (n) => typeof n.props?.onChange === "function" && String(n.props?.className || "").includes("dshdl-input"),
  );
  assert.ok(originInput);
  assert.match(originInput.props.placeholder, /http:\/\/127\.0\.0\.1:3080/);
  originInput.props.onChange({ target: { value: "https://dsh.lan/" } });
  assert.equal(h.storage.get("dsh-deeplink.publicOrigin"), "https://dsh.lan");

  assert.equal(
    await clickCopy(false),
    "https://dsh.lan/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-8",
  );
  assert.equal(
    await clickCopy(true),
    "conversation://cff15814-325f-488e-88bf-1e166e457f91#turn-8",
  );

  // 3. Switch default Copy Format to conversation:// via native Primitives.SegmentedControl:
  //    Click -> conversation://; Shift+Click -> canonical https://dsh.lan HTTP URL!
  settingsTree = bundleSlot.component();
  const segControl = findInTree(
    settingsTree,
    (n) => n.props?.id === "dsh-deeplink-copy-format" && Array.isArray(n.props?.options),
  );
  assert.ok(segControl);
  segControl.props.onChange("conversation");
  assert.equal(h.storage.get("dsh-deeplink.copyFormat"), "conversation");

  assert.equal(
    await clickCopy(false),
    "conversation://cff15814-325f-488e-88bf-1e166e457f91#turn-8",
  );
  assert.equal(
    await clickCopy(true),
    "https://dsh.lan/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-8",
  );

  // 4. Click clear button on Canonical Origin -> wrapped in Tooltip without raw title, reverts to tab origin
  settingsTree = bundleSlot.component();
  const clearBtn = findInTree(
    settingsTree,
    (n) => n.type === "button" && String(n.props?.className || "").includes("dshdl-clear"),
  );
  assert.ok(clearBtn);
  assert.equal("title" in clearBtn.props, false, "clear button must omit raw HTML title");
  clearBtn.props.onClick();
  assert.equal(h.storage.has("dsh-deeplink.publicOrigin"), false);
  assert.equal(
    await clickCopy(true),
    "http://127.0.0.1:3080/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-8",
  );

  h.disposeAll();
});

test("CAS localStorage rollback: unknown ?session= does NOT clobber concurrent tab updates", () => {
  const prevId = "session-99999999-8888-7777-6666-555555555555";
  const otherTabId = "session-77777777-6666-5555-4444-333333333333";
  const h = createClientHarness({
    search: "?session=11111111-2222-3333-4444-555555555555",
    initialStoredSession: prevId,
    byId: {
      [prevId]: { id: prevId, retainedBy: {} },
    },
  });

  // Simulate another tab writing a newer session before this tab's sessions.list settles
  h.storage.set("dsh.sessions.current", JSON.stringify({ sessionId: otherTabId }));

  h.exportsObj.apply(h.ctx);
  // CAS check preserves the other tab's storage entry while still falling back locally to prevId!
  assert.equal(h.storage.get("dsh.sessions.current"), JSON.stringify({ sessionId: otherTabId }));
  h.disposeAll();
});

test("dual-ready cold boot waits for workspaces.list before unarchiving, and 🔗 copies plain full-UUID URL", async () => {
  const sid = "session-cff15814-325f-488e-88bf-1e166e457f91";
  const h = createClientHarness({
    origin: "https://mybox.ts.net",
    search: "?session=cff15814",
    workspacePhase: "loading",
    archivedSessionIds: [sid],
    byId: {
      [sid]: { id: sid, title: "Audit [v2]", retainedBy: {} },
    },
  });

  h.exportsObj.apply(h.ctx);
  // Must NOT open prematurely before workspaces.list reaches 'ready'
  assert.deepEqual(h.openedSessions, []);

  h.setWorkspacePhase("ready");
  await new Promise((r) => setTimeout(r, 15));

  assert.deepEqual(h.unarchivedSessions, [sid]);
  assert.deepEqual(h.openedSessions, [sid]);

  const actionSlot = h.registeredSlots.get(
    "conversation.chat.assistant-actions:turn-permalink-action",
  );
  const vnode = actionSlot!.component();
  const btn = vnode.children[0];
  btn.props.onClick({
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

  // Plain full-UUID URL (no Markdown brackets, no 8-char truncation!)
  assert.equal(
    h.getClipboard(),
    "https://mybox.ts.net/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-8",
  );
  h.disposeAll();
});

test("catalog-verified clicks: ignores localhost dev servers, routes Tailscale/loopback UUIDs, and rebases Cmd+click", async () => {
  const sidA = "session-aaaa1111-2222-3333-4444-555555555555";
  const sidB = "session-bbbb1111-2222-3333-4444-555555555555";
  const h = createClientHarness({
    origin: "https://mybox.ts.net",
    byId: {
      [sidA]: { id: sidA, retainedBy: { mainView: 1 }, turns: [{ turn: 3, seq: 30 }] },
      [sidB]: { id: sidB, retainedBy: {}, turns: [{ turn: 3, seq: 90 }] },
    },
  });

  h.setDomConversation(sidA, [{ turn: 3, top: 200, bottom: 320 }]);
  h.setDeferDomOnOpen(true);
  h.exportsObj.apply(h.ctx);

  const clickHandler = [...(h.docListeners.get("click") || [])][0];
  const auxClickHandler = [...(h.docListeners.get("auxclick") || [])][0];

  // 1. Unrelated dev server link (localhost:3000/?session=debug) MUST NOT be hijacked!
  let devPrevented = false;
  clickHandler({
    defaultPrevented: false,
    button: 0,
    target: {
      closest: () => ({
        getAttribute: () => "http://localhost:3000/?session=debug",
      }),
    },
    preventDefault() {
      devPrevented = true;
    },
    stopPropagation() {},
  });
  assert.equal(devPrevented, false);

  // 2. Cmd+click on loopback model link while viewing on https://mybox.ts.net rebases to https://mybox.ts.net!
  let cmdPrevented = false;
  clickHandler({
    defaultPrevented: false,
    button: 0,
    metaKey: true,
    target: {
      closest: () => ({
        getAttribute: () => "http://127.0.0.1:3080/?session=bbbb1111&seq=95",
      }),
    },
    preventDefault() {
      cmdPrevented = true;
    },
    stopPropagation() {},
  });
  assert.equal(cmdPrevented, true);
  assert.deepEqual(h.windowOpenCalls, [
    {
      url: "https://mybox.ts.net/?session=bbbb1111-2222-3333-4444-555555555555&seq=95",
      target: "_blank",
    },
  ]);

  // 3. Middle-click (auxclick button === 1) also rebases cross-origin DSH links
  auxClickHandler({
    defaultPrevented: false,
    button: 1,
    target: {
      closest: () => ({
        getAttribute: () =>
          "http://192.168.1.50:3080/?session=bbbb1111-2222-3333-4444-555555555555#turn-3",
      }),
    },
    preventDefault() {},
    stopPropagation() {},
  });
  assert.equal(
    h.windowOpenCalls.at(-1)?.url,
    "https://mybox.ts.net/?session=bbbb1111-2222-3333-4444-555555555555#turn-3",
  );

  // 4. Plain left-click on cross-origin full-UUID link routes in-place and awaits openSession
  let crossPrevented = false;
  clickHandler({
    defaultPrevented: false,
    button: 0,
    target: {
      closest: () => ({
        getAttribute: () =>
          "http://192.168.1.50:3080/?session=bbbb1111-2222-3333-4444-555555555555&seq=95",
      }),
    },
    preventDefault() {
      crossPrevented = true;
    },
    stopPropagation() {},
  });
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(crossPrevented, true);
  assert.deepEqual(h.openedSessions, [sidB]);
  assert.equal(h.locationState.hash, "#turn-3");
  assert.deepEqual(h.loadThroughCalls, [{ sid: sidB, seq: 90 }]);

  h.disposeAll();
});

test("3-rule history FSM: + New Chat pushes '/', same-session #turn-N Back restores scrollTop, and tail-clean clears hash at bottom", async () => {
  const sidA = "session-aaaa1111-2222-3333-4444-555555555555";
  const h = createClientHarness({
    search: "?session=aaaa1111-2222-3333-4444-555555555555",
    byId: {
      [sidA]: { id: sidA, retainedBy: { mainView: 1 } },
    },
  });

  // Start scrolled at 850px, then click same-session #turn-2
  h.scroller.scrollTop = 850;
  h.setDomConversation(sidA, [
    { turn: 2, top: 40, bottom: 200 },
    { turn: 9, top: 500, bottom: 580 },
  ]);
  h.exportsObj.apply(h.ctx);

  const clickHandler = [...(h.docListeners.get("click") || [])][0];
  clickHandler({
    defaultPrevented: false,
    button: 0,
    target: {
      closest: () => ({ getAttribute: () => "#turn-2" }),
    },
    preventDefault() {},
    stopPropagation() {},
  });

  assert.equal(h.locationState.hash, "#turn-2");
  assert.equal(h.historyCalls.at(-1)?.method, "pushState");
  // Wait for 100ms instant-jump settle timer
  await new Promise((r) => setTimeout(r, 140));

  // Simulate Browser Back to ?session=aaaa... (turn: null) carrying prior scrollTop: 850!
  h.locationState.hash = "";
  const popHandler = [...(h.windowListeners.get("popstate") || [])][0];
  popHandler({ state: { sessionId: sidA, turn: null, scrollTop: 850 } });
  assert.equal(h.scroller.scrollTop, 850);

  // Scroll up into history (scrollTop = 400, maxScrollTop = 1400 -> > 64px from bottom) -> writes #turn-2
  h.scroller.scrollTop = 400;
  const scrollHandler = [...(h.windowListeners.get("scroll") || [])][0];
  scrollHandler({ target: h.scroller });
  await new Promise((r) => setTimeout(r, 180));
  assert.equal(h.locationState.hash, "#turn-2");

  // Scroll to live bottom (scrollTop = 1360, maxScrollTop = 1400 -> <= 64px) -> tail-clean clears #turn-2!
  h.scroller.scrollTop = 1360;
  scrollHandler({ target: h.scroller });
  await new Promise((r) => setTimeout(r, 180));
  assert.equal(h.locationState.hash, "");

  // Click "+ New Chat" (sidA -> null): MUST pushState("/") instead of overwriting sidA with replaceState!
  h.setActiveMainView(null);
  assert.equal(h.locationState.search, "");
  assert.equal(h.historyCalls.at(-1)?.method, "pushState");

  h.disposeAll();
});

test("user wheel event immediately cancels in-flight cross-session scroll polling", async () => {
  const sidA = "session-aaaa1111-2222-3333-4444-555555555555";
  const sidB = "session-bbbb1111-2222-3333-4444-555555555555";
  const h = createClientHarness({
    byId: {
      [sidA]: { id: sidA, retainedBy: { mainView: 1 } },
      [sidB]: { id: sidB, retainedBy: {}, turns: [{ turn: 4, seq: 40 }] },
    },
  });

  h.setDeferDomOnOpen(true);
  h.exportsObj.apply(h.ctx);

  const clickHandler = [...(h.docListeners.get("click") || [])][0];
  clickHandler({
    defaultPrevented: false,
    button: 0,
    target: {
      closest: () => ({
        getAttribute: () => "conversation://bbbb1111#turn-4",
      }),
    },
    preventDefault() {},
    stopPropagation() {},
  });
  await new Promise((r) => setTimeout(r, 20));

  // User manually wheels while Session B is still mounting
  const wheelHandlers = [...(h.windowListeners.get("wheel") || [])];
  assert.ok(wheelHandlers.length > 0, "wheel interrupt listener should be attached during poll");
  for (const fn of wheelHandlers) fn({});

  // Now mount Session B's Turn 4 — cancelled jump must NOT yank the user's scroll position!
  h.setDomConversation(sidB, [{ turn: 4, top: 300, bottom: 450 }]);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(h.scroller.scrollCalls.length, 0);

  h.disposeAll();
});

test("assistant-actions button integrates native DSH Tooltip + Regular outline icons without duplicate OS title", async () => {
  const sid = "session-cff15814-325f-488e-88bf-1e166e457f91";
  let primClipboard: string | null = null;
  const FakeTooltip = (props: any) => ({ type: "FakeTooltip", props });
  const FakeLinkIcon = () => ({ type: "FakeLinkIcon" });
  const FakeCheckIcon = () => ({ type: "FakeCheckIcon" });

  const h = createClientHarness({
    origin: "http://127.0.0.1:3080",
    byId: { [sid]: { id: sid, retainedBy: { mainView: 1 } } },
    primitives: {
      Tooltip: FakeTooltip,
      IconLinkOutlineRegular: FakeLinkIcon,
      IconCheckOutlineRegular: FakeCheckIcon,
      async writeClipboard(text: string) {
        primClipboard = text;
        return true;
      },
    },
  });

  // Bare @deepseek-ai/dsh-client-ui-primitives must be requested BEFORE any /client suffix
  assert.equal(h.requiredIds[1], "@deepseek-ai/dsh-client-ui-primitives");
  assert.equal(h.requiredIds.includes("@deepseek-ai/dsh-client-ui-primitives/client"), false);

  h.exportsObj.apply(h.ctx);
  const cssText = String(h.headChildren[0]?.textContent || "");
  assert.ok(cssText.includes("var(--dsw-radius-sm,8px)"), "button must use DSH sm radius token");
  assert.ok(cssText.includes("var(--dsh-content-font-delta,0px)"), "button must scale with DSH content font delta");

  const actionSlot = h.registeredSlots.get(
    "conversation.chat.assistant-actions:turn-permalink-action",
  )!;
  const vnode = actionSlot.component();
  assert.equal(vnode.type, FakeTooltip);
  assert.equal(vnode.props.side, "bottom");

  const btnNode = vnode.children[0];
  assert.equal(btnNode.type, "button");
  assert.equal("title" in btnNode.props, false, "must omit HTML title when native Tooltip is mounted");
  assert.ok(btnNode.props["aria-label"]);
  assert.equal(btnNode.children[0].type, FakeLinkIcon);

  btnNode.props.onClick({
    shiftKey: false,
    preventDefault() {},
    stopPropagation() {},
    currentTarget: {
      closest: (sel: string) =>
        sel === "[data-turn-tail]"
          ? { getAttribute: (a: string) => (a === "data-turn-tail" ? "3" : null) }
          : null,
    },
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(
    primClipboard,
    "http://127.0.0.1:3080/?session=cff15814-325f-488e-88bf-1e166e457f91#turn-3",
  );

  // Right-sidebar / scoped sessionId prop must win over global mainView session
  const subagentSid = "session-deadbeef-1111-2222-3333-444444444444";
  const subVnode = actionSlot.component({ sessionId: subagentSid });
  subVnode.children[0].props.onClick({
    shiftKey: false,
    preventDefault() {},
    stopPropagation() {},
    currentTarget: {
      closest: (sel: string) =>
        sel === "[data-turn-tail]"
          ? { getAttribute: (a: string) => (a === "data-turn-tail" ? "2" : null) }
          : null,
    },
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(
    primClipboard,
    "http://127.0.0.1:3080/?session=deadbeef-1111-2222-3333-444444444444#turn-2",
  );

  h.disposeAll();
});

test("provisional blank sessions (blank: true) clear URL to '/' instead of leaking ephemeral UUIDs", () => {
  const realSid = "session-11111111-2222-3333-4444-555555555555";
  const blankSid = "session-bbbbbbbb-cccc-dddd-eeee-ffffffffffff";
  const h = createClientHarness({
    byId: {
      [realSid]: { id: realSid, retainedBy: { mainView: 1 } },
      [blankSid]: { id: blankSid, blank: true, retainedBy: {} },
    },
  });

  h.exportsObj.apply(h.ctx);
  assert.equal(h.locationState.search, "?session=11111111-2222-3333-4444-555555555555");

  // Simulate "+ New Chat" activating a provisional blank session with retainedBy.mainView = 1
  h.setActiveMainView(blankSid);
  assert.equal(h.locationState.search, "");
  assert.equal(h.historyCalls.at(-1)?.method, "pushState");
  assert.equal(h.historyCalls.at(-1)?.url, "/");

  h.disposeAll();
});

