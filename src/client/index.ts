import {
  DSH_CURRENT_SESSION_KEY,
  FOLLOW_KEY,
  JUMP_KEY,
  PACKAGE_NAME,
  formatDeepLinkUrl,
  isFullUuid,
  parseInChatLink,
  readTargetFromLocation,
  resolveSessionId,
  stripSessionPrefix,
} from "../shared/url.ts";
import { createTurnPermalinkAction } from "./permalink.ts";
import { createDeeplinkSettings, readFlag, readSmoothPreference } from "./settings.ts";
import { mountDeeplinkStyles } from "./styles.ts";

declare const require: (id: string) => any;

const React = require("react");

export const inject = ["slots", "sessions", "workspaces", "uiWorkspace"];

function readCurrentLocationTarget() {
  if (typeof location === "undefined") return null;
  return readTargetFromLocation(location);
}

// Pre-seed DSH's last-session storage before uiWorkspace.restoreSelection reads it,
// but ONLY for full UUIDs — and keep the previous value so an invalid target can roll back cleanly.
let previousStoredSessionRaw: string | null = null;
let didPreseedStorage = false;

try {
  const earlyTarget = readCurrentLocationTarget();
  if (earlyTarget && earlyTarget.kind === "session" && isFullUuid(earlyTarget.id) && readFlag(JUMP_KEY, true)) {
    previousStoredSessionRaw = localStorage.getItem(DSH_CURRENT_SESSION_KEY);
    const stripped = stripSessionPrefix(earlyTarget.id);
    localStorage.setItem(DSH_CURRENT_SESSION_KEY, JSON.stringify({ sessionId: "session-" + stripped }));
    didPreseedStorage = true;
  }
} catch {
  // storage unavailable
}

function rollbackPreseededStorage(): string | null {
  if (!didPreseedStorage) return null;
  didPreseedStorage = false;
  try {
    if (previousStoredSessionRaw === null) {
      localStorage.removeItem(DSH_CURRENT_SESSION_KEY);
      return null;
    }
    localStorage.setItem(DSH_CURRENT_SESSION_KEY, previousStoredSessionRaw);
    const parsed = JSON.parse(previousStoredSessionRaw);
    return typeof parsed?.sessionId === "string" ? parsed.sessionId : null;
  } catch {
    return null;
  }
}

export function apply(ctx: any): void {
  const sessions = ctx.get("sessions");
  const workspaces = ctx.get("workspaces");
  const uiWorkspace = ctx.get("uiWorkspace");
  if (sessions === undefined || workspaces === undefined) return;

  const jumpEnabled = readFlag(JUMP_KEY, true);
  const target = jumpEnabled ? readCurrentLocationTarget() : null;

  const getById = (): Record<string, any> => sessions?.list?.getSnapshot?.()?.byId || {};

  // Canonical DSH 0.2.x active session read via public ISessions mainView retention,
  // with semantic DOM attributes as secondary fallback. Zero MutationObserver needed.
  const getActiveSessionId = (): string | null => {
    try {
      const byId = getById();
      for (const [key, entry] of Object.entries(byId)) {
        if ((entry?.retainedBy?.mainView ?? 0) > 0) {
          return stripSessionPrefix(String(entry?.id || key));
        }
      }
    } catch {
      // ignore snapshot read error
    }
    if (typeof document !== "undefined") {
      const conv = document.querySelector?.("[data-conversation-session]");
      const sid = conv?.getAttribute?.("data-conversation-session");
      if (sid) return stripSessionPrefix(sid);
      const right = document.querySelector?.("[data-sidebar-right-session]");
      const sidRight = right?.getAttribute?.("data-sidebar-right-session");
      if (sidRight) return stripSessionPrefix(sidRight);
    }
    return null;
  };

  const openSession = (id: string): void => {
    if (!id) return;
    const canonicalId = resolveSessionId(id, getById()) || id;
    const wsSnap = workspaces?.list?.getSnapshot?.();
    const isArchived = Boolean(wsSnap?.archivedSessionIds?.includes?.(canonicalId));

    if (isArchived && uiWorkspace && typeof uiWorkspace.unarchiveSession === "function") {
      uiWorkspace
        .unarchiveSession(canonicalId)
        .then(() => {
          if (typeof uiWorkspace.openSession === "function") {
            uiWorkspace.openSession(canonicalId);
          }
        })
        .catch((err: unknown) => {
          console.warn("[dsh-deeplink] unarchive before open failed:", err);
          if (typeof uiWorkspace.openSession === "function") {
            uiWorkspace.openSession(canonicalId);
          }
        });
      return;
    }

    if (uiWorkspace && typeof uiWorkspace.openSession === "function") {
      try {
        uiWorkspace.openSession(canonicalId);
        return;
      } catch (err) {
        console.warn("[dsh-deeplink] uiWorkspace.openSession failed:", err);
      }
    }
    if (typeof sessions.open === "function") {
      try {
        sessions.open(canonicalId);
      } catch (err) {
        console.warn("[dsh-deeplink] sessions.open failed:", err);
      }
    }
  };

  const openWorkspace = (workspaceId: string) => {
    if (!workspaceId) return undefined;
    if (uiWorkspace && typeof uiWorkspace.openWorkspace === "function") {
      return uiWorkspace.openWorkspace(workspaceId).catch((err: unknown) => {
        console.warn("[dsh-deeplink] uiWorkspace.openWorkspace failed:", err);
        syncUrl(getActiveSessionId());
      });
    }
    const connector =
      uiWorkspace && typeof uiWorkspace.connectWorkspace === "function"
        ? uiWorkspace
        : workspaces && typeof workspaces.connectWorkspace === "function"
          ? workspaces
          : null;
    if (connector) {
      return connector
        .connectWorkspace(workspaceId)
        .then((sessionId: string) => {
          openSession(sessionId);
          syncUrl(sessionId);
        })
        .catch((err: unknown) => {
          console.warn("[dsh-deeplink] connectWorkspace failed:", err);
          syncUrl(getActiveSessionId());
        });
    }
    return undefined;
  };

  // ---- Scoped scroll timers & generation guard ----
  let autoScrolling = false;
  let scrollGeneration = 0;
  let activeScrollTimer: ReturnType<typeof setInterval> | ReturnType<typeof setTimeout> | null = null;
  let autoScrollResetTimer: ReturnType<typeof setTimeout> | null = null;

  const clearScrollTimers = () => {
    scrollGeneration += 1;
    if (activeScrollTimer !== null) {
      clearInterval(activeScrollTimer as ReturnType<typeof setInterval>);
      clearTimeout(activeScrollTimer as ReturnType<typeof setTimeout>);
      activeScrollTimer = null;
    }
    if (autoScrollResetTimer !== null) {
      clearTimeout(autoScrollResetTimer);
      autoScrollResetTimer = null;
    }
    autoScrolling = false;
  };

  const findScroller = (targetEl?: Element | null): any => {
    if (targetEl && typeof targetEl.closest === "function") {
      const matched =
        targetEl.closest(".EvIC1a_scroll") ||
        targetEl.closest('[data-composer-fix="scroller"]') ||
        targetEl.closest("[data-conversation-scroll]");
      if (matched) return matched;

      if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
        let cursor = targetEl.parentElement;
        while (cursor && cursor !== document.body && cursor !== document.documentElement) {
          try {
            const overflowY = window.getComputedStyle(cursor).overflowY;
            if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
              return cursor;
            }
          } catch {
            // ignore style probe errors
          }
          cursor = cursor.parentElement;
        }
      }
    }
    if (typeof document !== "undefined") {
      return (
        document.querySelector?.(".EvIC1a_scroll") ||
        document.querySelector?.('[data-composer-fix="scroller"]') ||
        document.querySelector?.("[data-conversation-scroll]") ||
        document.documentElement
      );
    }
    return null;
  };

  const resolveBindingForSession = (cleanSid: string) => {
    if (!cleanSid || typeof sessions.binding !== "function") return undefined;
    return (
      sessions.binding("session-" + cleanSid) ||
      sessions.binding(cleanSid) ||
      undefined
    );
  };

  const requestLoadThroughForTurn = (cleanSid: string, turnNum: number): Promise<void> | undefined => {
    if (!cleanSid) return undefined;
    try {
      const binding = resolveBindingForSession(cleanSid);
      const session = binding?.session;
      if (session && typeof session.loadThrough === "function") {
        const outlineFace = session.projections?.faceOf?.("turnOutline");
        const outline = outlineFace?.getSnapshot?.();
        const turnsList = outline?.turns || (Array.isArray(outline) ? outline : null);
        const targetEntry = turnsList?.find?.((entry: any) => entry.turn === turnNum);
        if (targetEntry?.seq !== undefined) {
          return session.loadThrough(targetEntry.seq);
        }
      }
    } catch (err) {
      console.warn("[dsh-deeplink] loadThrough failed for turn:", turnNum, err);
    }
    return undefined;
  };

  const isDomShowingSession = (expectedCleanSid: string): boolean => {
    if (!expectedCleanSid || typeof document === "undefined") return true;
    const conv = document.querySelector?.("[data-conversation-session]");
    const domSid = conv?.getAttribute?.("data-conversation-session");
    if (domSid && stripSessionPrefix(domSid) !== expectedCleanSid) {
      return false;
    }
    return true;
  };

  async function scrollToTurn(
    turnNum: number,
    explicitSid: string | null = null,
    switchingSession = false,
  ): Promise<void> {
    if (typeof document === "undefined" || turnNum === null || turnNum === undefined || turnNum < 0) {
      return;
    }

    clearScrollTimers();
    const myGen = scrollGeneration;
    autoScrolling = true;
    autoScrollResetTimer = setTimeout(() => {
      if (scrollGeneration === myGen) autoScrolling = false;
    }, 1800);

    const targetSid = stripSessionPrefix(explicitSid || getActiveSessionId() || "");

    const findTarget = () => {
      if (targetSid && !isDomShowingSession(targetSid)) return null;
      return (
        document.querySelector?.(`[data-chat-turn="${turnNum}"]`) ||
        document.querySelector?.(`[data-turn-process="${turnNum}"]`) ||
        document.querySelector?.(`[data-turn-tail="${turnNum}"]`) ||
        null
      );
    };

    const existing = switchingSession ? null : findTarget();
    if (!existing && targetSid) {
      const pendingLoad = requestLoadThroughForTurn(targetSid, turnNum);
      if (pendingLoad) {
        await pendingLoad;
        if (scrollGeneration !== myGen) return;
      }
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      Boolean(window.matchMedia("(prefers-reduced-motion: reduce)")?.matches);
    const scrollBehavior = !prefersReduced && readSmoothPreference() ? "smooth" : "auto";

    const positionOnce = (behavior: "smooth" | "auto"): boolean => {
      const targetEl = findTarget();
      if (!targetEl) return false;
      const container =
        targetEl.closest?.("[data-chat-flow-key]") || targetEl.parentElement || targetEl;
      const scrollEl = findScroller(targetEl);

      if (!scrollEl || scrollEl === document.documentElement || scrollEl === document.body) {
        if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
          const top = container.getBoundingClientRect().top + (window.scrollY || 0) - 24;
          window.scrollTo({ top: Math.max(0, top), behavior });
        }
      } else if (typeof scrollEl.scrollTo === "function") {
        const diff =
          container.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top;
        scrollEl.scrollTo({
          top: Math.max(0, (scrollEl.scrollTop || 0) + diff - 24),
          behavior,
        });
      } else if (typeof container.scrollIntoView === "function") {
        container.scrollIntoView({ behavior, block: "start" });
      }
      return true;
    };

    const jump = (): boolean => {
      if (!positionOnce(scrollBehavior)) return false;
      activeScrollTimer = setTimeout(
        () => {
          if (scrollGeneration !== myGen) return;
          activeScrollTimer = null;
          autoScrolling = false;
          const targetEl = findTarget();
          if (!targetEl) return;
          const top = targetEl.getBoundingClientRect().top;
          if (top < 0 || top > 140) positionOnce("auto");
        },
        scrollBehavior === "smooth" ? 900 : 120,
      );
      return true;
    };

    // Fast path ONLY when staying inside an already-mounted session
    if (!switchingSession) {
      const immediate = findTarget();
      if (immediate) {
        const rect = immediate.getBoundingClientRect();
        const vh = (typeof window !== "undefined" && window.innerHeight) || 800;
        if (rect.bottom > -vh && rect.top < vh * 2) {
          jump();
          return;
        }
      }
    }

    // Cross-session or far/unmounted turn: wait for loadThrough + virtualized row position stability
    let lastHeight = -1;
    let lastCount = -1;
    let lastTargetTop: number | null = null;
    let stableTicks = 0;
    let attempts = 0;

    activeScrollTimer = setInterval(() => {
      if (scrollGeneration !== myGen) return;
      attempts += 1;

      let targetEl = findTarget();
      if (!targetEl && attempts <= 24 && attempts % 3 === 1 && targetSid) {
        void requestLoadThroughForTurn(targetSid, turnNum);
        targetEl = findTarget();
      }

      const scroller = targetEl ? findScroller(targetEl) : null;
      const height = scroller ? scroller.scrollHeight ?? -1 : -1;
      const count = document.querySelectorAll?.("[data-chat-turn]")?.length ?? 0;
      const top = targetEl ? Math.round(targetEl.getBoundingClientRect().top) : null;

      const stable =
        Boolean(targetEl) &&
        height === lastHeight &&
        count === lastCount &&
        lastTargetTop !== null &&
        top !== null &&
        Math.abs(top - lastTargetTop) < 2;

      if (stable) stableTicks += 1;
      else stableTicks = 0;

      lastHeight = height;
      lastCount = count;
      lastTargetTop = top;

      const timedOut = attempts > 80;
      if (targetEl && (stableTicks >= 2 || timedOut)) {
        clearScrollTimers();
        jump();
      } else if (timedOut) {
        clearScrollTimers();
      }
    }, 120);
  }

  // ---- Address-bar following & browser Back/Forward synchronization ----
  let settled = target === null;
  let popstatePendingSid: string | null = null;
  let lastSyncedId: string | null = null;
  let lastSyncedUrl: string | null = null;
  let lastVisibleTurn: number | null = null;

  interface SyncUrlOptions {
    readonly push?: boolean;
    readonly turn?: number | null;
  }

  const syncUrl = (currentId?: string | null, opts: SyncUrlOptions = {}): void => {
    if (!readFlag(FOLLOW_KEY, true) || typeof location === "undefined" || typeof history === "undefined") {
      return;
    }
    try {
      const resolvedRaw = currentId !== undefined ? currentId : getActiveSessionId();
      const cleanId = resolvedRaw ? stripSessionPrefix(resolvedRaw) : null;

      if (!cleanId) {
        if (!settled) return;
        const hasStaleParams =
          lastSyncedId !== null ||
          /[?&](?:session|workspace|new)=/.test(location.search || "") ||
          /^#turn[-=_]?\d+$/i.test(location.hash || "");
        if (!hasStaleParams) return;

        const cleared = formatDeepLinkUrl({
          pathname: location.pathname || "/",
          search: location.search || "",
          sessionId: null,
        });
        lastVisibleTurn = null;
        lastSyncedId = null;
        if (cleared === lastSyncedUrl) return;
        lastSyncedUrl = cleared;
        history.replaceState({ sessionId: null, turn: null }, "", cleared);
        return;
      }

      const isSameSession = cleanId === lastSyncedId;
      if (!isSameSession && opts.turn === undefined) {
        lastVisibleTurn = null;
      }

      // Preserve existing #turn-N hash ONLY while staying on the same session
      // (prevents leaking Session A's #turn-14 onto Session B on switch or fork).
      const preserveHash =
        opts.turn === undefined && isSameSession ? location.hash || null : null;

      const next = formatDeepLinkUrl({
        pathname: location.pathname || "/",
        search: location.search || "",
        sessionId: cleanId,
        turn: opts.turn,
        preserveHash,
      });

      if (next === lastSyncedUrl) return;

      const isPopstateMatch =
        popstatePendingSid !== null && cleanId === stripSessionPrefix(popstatePendingSid);
      const shouldPush =
        Boolean(opts.push) ||
        (!isPopstateMatch && lastSyncedId !== null && cleanId !== lastSyncedId);

      lastSyncedUrl = next;
      lastSyncedId = cleanId;

      const statePayload = { sessionId: cleanId, turn: opts.turn ?? null };
      if (isPopstateMatch) {
        popstatePendingSid = null;
        history.replaceState(statePayload, "", next);
      } else if (shouldPush) {
        history.pushState(statePayload, "", next);
      } else {
        history.replaceState(statePayload, "", next);
      }
    } catch {
      // ignore cross-origin or History API errors
    }
  };

  // ---- Discourse-style reading-line #turn-N tracking ----
  let scrollDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  const getActiveTurnFromDom = (): number | null => {
    if (typeof document === "undefined") return null;
    const scrollEl = findScroller(null);
    if (!scrollEl || typeof scrollEl.getBoundingClientRect !== "function") return null;

    const rect = scrollEl.getBoundingClientRect();
    const vh = (typeof window !== "undefined" && window.innerHeight) || 800;
    const readingLine = rect.top + Math.min(96, (scrollEl.clientHeight || vh) * 0.2);

    const chatRows = document.querySelectorAll?.("[data-chat-turn]") || [];
    let found: number | null = null;
    for (const row of chatRows as Iterable<any>) {
      if (row.getBoundingClientRect().top > readingLine) break;
      const raw = row.dataset?.chatTurn ?? row.getAttribute?.("data-chat-turn");
      const parsed = Number(raw);
      if (Number.isSafeInteger(parsed) && parsed >= 0) found = parsed;
    }
    if (found !== null) return found;

    const turnElements =
      document.querySelectorAll?.("[data-chat-turn], [data-turn-tail], [data-turn-process]") || [];
    const viewportCenter = vh / 2;
    let closestTurn: number | null = null;
    let closestDist = Infinity;

    for (const el of turnElements as Iterable<any>) {
      const elRect = el.getBoundingClientRect();
      if (elRect.top <= vh && elRect.bottom >= 0) {
        const rawTurn =
          el.dataset?.chatTurn ||
          el.getAttribute?.("data-chat-turn") ||
          el.getAttribute?.("data-turn-tail") ||
          el.getAttribute?.("data-turn-process");
        if (rawTurn !== null && rawTurn !== undefined && rawTurn !== "") {
          const parsed = Number.parseInt(String(rawTurn), 10);
          if (Number.isSafeInteger(parsed) && parsed >= 0) {
            const dist = Math.abs((elRect.top + elRect.bottom) / 2 - viewportCenter);
            if (dist < closestDist) {
              closestDist = dist;
              closestTurn = parsed;
            }
          }
        }
      }
    }
    return closestTurn;
  };

  const updateVisibleTurn = (): void => {
    if (autoScrolling || !settled) return;
    const activeSid = getActiveSessionId();
    if (!activeSid) return;
    const currentTurn = getActiveTurnFromDom();
    if (currentTurn !== null) {
      if (currentTurn !== lastVisibleTurn || activeSid !== lastSyncedId) {
        lastVisibleTurn = currentTurn;
        syncUrl(activeSid, { turn: currentTurn });
      }
    } else if (activeSid !== lastSyncedId) {
      syncUrl(activeSid);
    }
  };

  const onScroll = (): void => {
    if (scrollDebounceTimer !== null) clearTimeout(scrollDebounceTimer);
    scrollDebounceTimer = setTimeout(updateVisibleTurn, 150);
  };

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
  }

  // ---- Browser Back / Forward (popstate) ----
  const onPopState = (): void => {
    const nextTarget = readCurrentLocationTarget();
    if (!nextTarget) return;

    if (nextTarget.kind === "session") {
      const actualId = resolveSessionId(nextTarget.id, getById());
      if (!actualId) return;
      const cleanTarget = stripSessionPrefix(actualId);
      const current = getActiveSessionId();
      const switching = cleanTarget !== current;
      if (switching) {
        popstatePendingSid = cleanTarget;
        openSession(actualId);
      }
      if (nextTarget.turn !== null) {
        void scrollToTurn(nextTarget.turn, actualId, switching);
      }
    } else if (nextTarget.kind === "turn") {
      void scrollToTurn(nextTarget.turn, getActiveSessionId(), false);
    } else if (nextTarget.kind === "workspace") {
      void openWorkspace(nextTarget.id);
    }
  };

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("popstate", onPopState);
  }

  // ---- In-chat link interceptor (conversation://, #turn-N, and same-origin ?session=/?workspace=) ----
  const onDocumentClick = (e: any): void => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    const anchor =
      e.target && typeof e.target.closest === "function" ? e.target.closest("a") : null;
    if (!anchor) return;
    const href = anchor.getAttribute?.("href") || "";
    if (!href) return;

    const origin = typeof window !== "undefined" ? window.location?.origin || null : null;
    const pathname = typeof window !== "undefined" ? window.location?.pathname || "/" : "/";
    const parsed = parseInChatLink(href, origin, pathname);
    if (!parsed) return;

    e.preventDefault();
    e.stopPropagation();

    if (parsed.kind === "session") {
      const actualSid = resolveSessionId(parsed.sessionId, getById());
      if (!actualSid) {
        console.warn(`[dsh-deeplink] session '${parsed.sessionId}' not found in catalog`);
        return;
      }
      const cleanActual = stripSessionPrefix(actualSid);
      const cleanCurrent = getActiveSessionId();
      const switching = cleanActual !== cleanCurrent;

      if (switching) {
        openSession(actualSid);
        syncUrl(actualSid, { push: true, turn: parsed.turn });
      } else if (parsed.turn !== null) {
        syncUrl(actualSid, { push: true, turn: parsed.turn });
      }
      if (parsed.turn !== null) {
        void scrollToTurn(parsed.turn, actualSid, switching);
      }
    } else if (parsed.kind === "turn") {
      const activeSid = getActiveSessionId();
      if (activeSid) {
        syncUrl(activeSid, { push: true, turn: parsed.turn });
      }
      void scrollToTurn(parsed.turn, activeSid, false);
    } else if (parsed.kind === "workspace") {
      void openWorkspace(parsed.workspaceId);
    }
  };

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("click", onDocumentClick, true);
  }

  // ---- One-shot boot target resolution + reactive session following ----
  const onSessionList = (): void => {
    const sessionList = sessions.list.getSnapshot();
    const activeSid = getActiveSessionId();

    if (settled) {
      syncUrl(activeSid);
      return;
    }

    if (!target || target.kind === "workspace") return;
    if (sessionList.phase !== "ready") return;

    if (target.kind === "turn") {
      settled = true;
      if (activeSid) syncUrl(activeSid, { turn: target.turn });
      void scrollToTurn(target.turn, activeSid, false);
      return;
    }

    const actualId = resolveSessionId(target.id, sessionList.byId);
    if (!actualId) {
      console.warn(`[dsh-deeplink] session '${target.id}' not found; falling back to previous session`);
      settled = true;
      const rolledBack = rollbackPreseededStorage();
      const fallbackId = rolledBack ? resolveSessionId(rolledBack, sessionList.byId) : null;
      if (!activeSid && fallbackId) {
        openSession(fallbackId);
        syncUrl(fallbackId);
      } else {
        syncUrl(activeSid);
      }
      return;
    }

    settled = true;
    didPreseedStorage = false;
    const cleanActual = stripSessionPrefix(actualId);
    const switching = cleanActual !== activeSid;
    if (switching) {
      openSession(actualId);
    }
    syncUrl(actualId, { push: false, turn: target.turn });
    if (target.turn !== null) {
      void scrollToTurn(target.turn, actualId, switching);
    }
  };

  const onWorkspaceList = (): void => {
    if (settled || !target || target.kind !== "workspace") return;
    const workspaceList = workspaces.list.getSnapshot();
    if (workspaceList.phase !== "ready") return;
    const workspace = workspaceList.items?.find?.(
      (item: any) => item.workspaceId === target.id,
    );
    if (workspace === undefined) {
      console.warn(`[dsh-deeplink] workspace '${target.id}' not found; ignoring deep-link parameter`);
      settled = true;
      syncUrl(getActiveSessionId());
      return;
    }
    settled = true;
    void openWorkspace(target.id);
  };

  const offSessions = sessions.list.subscribe(onSessionList);
  const offWorkspaces = workspaces.list.subscribe(onWorkspaceList);
  onSessionList();
  onWorkspaceList();

  ctx.effect(() => mountDeeplinkStyles(), "dsh-deeplink: styles");

  const DeeplinkSettings = createDeeplinkSettings(React, ctx);
  ctx.effect(() => {
    return ctx.slots.inject("plugins.bundle.config", () =>
      ctx.slots.register(
        {
          name: "plugins.bundle.config",
          key: PACKAGE_NAME,
        },
        DeeplinkSettings,
      ),
    );
  }, "dsh-deeplink: bundle config slot");

  const TurnPermalinkAction = createTurnPermalinkAction(React, {
    ctx,
    sessions,
    getActiveSessionId,
  });
  ctx.effect(() => {
    return ctx.slots.inject("conversation.chat.assistant-actions", () =>
      ctx.slots.register(
        {
          name: "conversation.chat.assistant-actions",
          id: "turn-permalink-action",
          order: 10,
        },
        TurnPermalinkAction,
      ),
    );
  }, "dsh-deeplink: assistant-actions permalink button");

  ctx.effect(
    () => () => {
      offSessions();
      offWorkspaces();
      if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
        window.removeEventListener("popstate", onPopState);
        window.removeEventListener("scroll", onScroll, { capture: true } as any);
      }
      if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
        document.removeEventListener("click", onDocumentClick, true);
      }
      if (scrollDebounceTimer !== null) {
        clearTimeout(scrollDebounceTimer);
        scrollDebounceTimer = null;
      }
      clearScrollTimers();
    },
    "dsh-deeplink: subscriptions and DOM listeners",
  );
}
