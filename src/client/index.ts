import {
  DSH_CURRENT_SESSION_KEY,
  PACKAGE_NAME,
  classifyHref,
  formatAddressBarUrl,
  isFullUuid,
  readLocationTarget,
  resolveSessionId,
  stripSessionPrefix,
  type ClassifiedLink,
} from "../shared/url.ts";
import { createTurnPermalinkAction } from "./permalink.ts";
import { createScrollController } from "./scroll.ts";
import { createDeeplinkSettings, readTrackTurnPreference } from "./settings.ts";
import { mountDeeplinkStyles } from "./styles.ts";

declare const require: (id: string) => any;

const React = require("react");
const Primitives = require("@deepseek-ai/dsh-client-ui-primitives");

export const inject = ["slots", "sessions", "workspaces", "uiWorkspace"];

function readCurrentLocationTarget() {
  if (typeof location === "undefined") return null;
  return readLocationTarget(location);
}

// Compare-and-swap localStorage pre-seed for flash-free cold boot on full-UUID ?session= links
let previousStoredSessionRaw: string | null = null;
let preseededValue: string | null = null;

try {
  const earlyTarget = readCurrentLocationTarget();
  if (earlyTarget && earlyTarget.kind === "session" && isFullUuid(earlyTarget.id)) {
    previousStoredSessionRaw = localStorage.getItem(DSH_CURRENT_SESSION_KEY);
    const nextValue = JSON.stringify({ sessionId: "session-" + stripSessionPrefix(earlyTarget.id) });
    localStorage.setItem(DSH_CURRENT_SESSION_KEY, nextValue);
    preseededValue = nextValue;
  }
} catch {
  // storage unavailable
}

function rollbackPreseededStorage(): string | null {
  if (preseededValue === null) return null;
  const expected = preseededValue;
  preseededValue = null;
  try {
    // Compare-and-swap: never clobber a session written concurrently by another tab
    if (localStorage.getItem(DSH_CURRENT_SESSION_KEY) === expected) {
      if (previousStoredSessionRaw === null) {
        localStorage.removeItem(DSH_CURRENT_SESSION_KEY);
      } else {
        localStorage.setItem(DSH_CURRENT_SESSION_KEY, previousStoredSessionRaw);
      }
    }
    if (previousStoredSessionRaw === null) return null;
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

  const bootTarget = readCurrentLocationTarget();

  const getById = (): Record<string, any> => sessions?.list?.getSnapshot?.()?.byId || {};

  const isProvisionalBlank = (sid: string): boolean => {
    const clean = stripSessionPrefix(sid);
    const byId = getById();
    const entry = byId[sid] || byId["session-" + clean] || byId[clean];
    return entry?.blank === true;
  };

  const getActiveSessionId = (): string | null => {
    try {
      const byId = getById();
      for (const [key, entry] of Object.entries(byId)) {
        if ((entry?.retainedBy?.mainView ?? 0) > 0) {
          if (entry?.blank === true) return null;
          return stripSessionPrefix(String(entry?.id || key));
        }
      }
    } catch {
      // ignore snapshot read error
    }
    if (typeof document !== "undefined") {
      const conv = document.querySelector?.("[data-conversation-session]");
      const sid = conv?.getAttribute?.("data-conversation-session");
      if (sid && !isProvisionalBlank(sid)) return stripSessionPrefix(sid);
      const right = document.querySelector?.("[data-sidebar-right-session]");
      const sidRight = right?.getAttribute?.("data-sidebar-right-session");
      if (sidRight && !isProvisionalBlank(sidRight)) return stripSessionPrefix(sidRight);
    }
    return null;
  };

  const openSession = async (id: string): Promise<void> => {
    if (!id) return;
    const canonicalId = resolveSessionId(id, getById()) || id;
    const wsSnap = workspaces?.list?.getSnapshot?.();
    const isArchived = Boolean(wsSnap?.archivedSessionIds?.includes?.(canonicalId));

    if (isArchived && uiWorkspace && typeof uiWorkspace.unarchiveSession === "function") {
      try {
        await uiWorkspace.unarchiveSession(canonicalId);
      } catch (err) {
        console.warn("[dsh-deeplink] unarchive before open failed:", err);
      }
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

  const openWorkspace = async (workspaceId: string): Promise<void> => {
    if (!workspaceId) return;
    if (uiWorkspace && typeof uiWorkspace.openWorkspace === "function") {
      try {
        await uiWorkspace.openWorkspace(workspaceId);
      } catch (err) {
        console.warn("[dsh-deeplink] uiWorkspace.openWorkspace failed:", err);
      }
      syncUrl(getActiveSessionId());
      return;
    }
    const connector =
      uiWorkspace && typeof uiWorkspace.connectWorkspace === "function"
        ? uiWorkspace
        : workspaces && typeof workspaces.connectWorkspace === "function"
          ? workspaces
          : null;
    if (connector) {
      try {
        const sessionId: string = await connector.connectWorkspace(workspaceId);
        await openSession(sessionId);
        syncUrl(getActiveSessionId());
      } catch (err) {
        console.warn("[dsh-deeplink] connectWorkspace failed:", err);
        syncUrl(getActiveSessionId());
      }
    }
  };

  // ---- History & URL state machine ----
  let settled = bootTarget === null;
  let bootInFlight = false;
  let popstatePendingSid: string | null = null;
  let popstatePendingBlank = false;
  let lastSyncedId: string | null = null;
  let lastSyncedUrl: string | null = null;
  let lastVisibleTurn: number | null = null;
  let pendingSeqForSession: { sid: string; seq: number } | null = null;

  const stampOutgoingScrollTop = (): void => {
    if (typeof history === "undefined" || typeof location === "undefined") return;
    const top = scrollCtrl.readCurrentScrollTop();
    if (top === null) return;
    try {
      const currentState =
        history.state && typeof history.state === "object" ? history.state : {};
      const href = (location.pathname || "/") + (location.search || "") + (location.hash || "");
      history.replaceState({ ...currentState, scrollTop: top }, "", href);
    } catch {
      // ignore History API error
    }
  };

  interface SyncUrlOptions {
    readonly push?: boolean;
    readonly turn?: number | null;
    readonly preserveSeq?: number | null;
  }

  const syncUrl = (currentId?: string | null, opts: SyncUrlOptions = {}): void => {
    if (typeof location === "undefined" || typeof history === "undefined") return;
    try {
      const resolvedRaw = currentId !== undefined ? currentId : getActiveSessionId();
      const cleanId = resolvedRaw ? stripSessionPrefix(resolvedRaw) : null;

      // Blank / "+ New Chat" state: pushState("/") when leaving an active session so Back returns to it!
      if (!cleanId) {
        if (!settled) return;
        const hadSession = lastSyncedId !== null;
        const hasUrlParams =
          /[?&](?:session|workspace|seq|new|prompt|turn)=/.test(location.search || "") ||
          /^#turn-\d+$/i.test(location.hash || "");
        if (!hadSession && !hasUrlParams) return;

        const cleared = formatAddressBarUrl({
          pathname: location.pathname || "/",
          search: location.search || "",
          sessionId: null,
        });

        const isPopBlank = popstatePendingBlank;
        popstatePendingBlank = false;
        popstatePendingSid = null;
        pendingSeqForSession = null;
        lastVisibleTurn = null;
        lastSyncedId = null;

        if (cleared === lastSyncedUrl && !hadSession) return;
        lastSyncedUrl = cleared;

        if (hadSession && !isPopBlank) {
          history.pushState({ sessionId: null, turn: null }, "", cleared);
        } else {
          history.replaceState({ sessionId: null, turn: null }, "", cleared);
        }
        return;
      }

      const isSameSession = cleanId === lastSyncedId;
      if (!isSameSession) {
        if (pendingSeqForSession && pendingSeqForSession.sid !== cleanId) {
          pendingSeqForSession = null;
        }
        if (opts.turn === undefined) {
          lastVisibleTurn = null;
          // Cancel any in-flight scroll poll belonging to the previous session (e.g. sidebar click / prompt-edit fork)
          scrollCtrl.cancel();
        }
      }

      const activePendingSeq =
        opts.preserveSeq !== undefined
          ? opts.preserveSeq
          : pendingSeqForSession?.sid === cleanId
            ? pendingSeqForSession.seq
            : null;

      const preserveHash =
        opts.turn === undefined && isSameSession && activePendingSeq === null
          ? location.hash || null
          : null;

      const next = formatAddressBarUrl({
        pathname: location.pathname || "/",
        search: location.search || "",
        sessionId: cleanId,
        turn: opts.turn,
        preserveSeq: opts.turn !== null && opts.turn !== undefined ? null : activePendingSeq,
        preserveHash,
      });

      if (next === lastSyncedUrl) return;

      const isPopstateMatch =
        popstatePendingSid !== null && cleanId === stripSessionPrefix(popstatePendingSid);
      // Materializing a blank chat (lastSyncedId === null) uses replaceState; switching S1 -> S2 uses pushState!
      const shouldPush =
        Boolean(opts.push) ||
        (!isPopstateMatch && lastSyncedId !== null && cleanId !== lastSyncedId);

      popstatePendingBlank = false;
      if (!isPopstateMatch && opts.push) {
        popstatePendingSid = null;
      }

      lastSyncedUrl = next;
      lastSyncedId = cleanId;
      if (opts.turn !== undefined) {
        lastVisibleTurn = opts.turn;
      }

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
      // ignore History API error
    }
  };

  const scrollCtrl = createScrollController({
    ctx,
    sessions,
    getActiveSessionId,
    onResolvedTurn: (cleanSid, resolvedTurn) => {
      if (pendingSeqForSession?.sid === cleanSid) {
        pendingSeqForSession = null;
      }
      if (cleanSid === (lastSyncedId || getActiveSessionId())) {
        lastVisibleTurn = resolvedTurn;
        syncUrl(cleanSid, { push: false, turn: resolvedTurn, preserveSeq: null });
      }
    },
  });

  // ---- Tail-clean passive scroll #turn-N tracking ----
  let scrollDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  const updateVisibleTurn = (): void => {
    if (scrollCtrl.isAutoScrolling() || !settled || !readTrackTurnPreference()) return;
    const activeSid = getActiveSessionId();
    if (!activeSid) return;

    const reading = scrollCtrl.readTailCleanTurn();
    if (!reading) return;

    if (reading.atBottom) {
      if (lastVisibleTurn !== null || (location?.hash && /^#turn-\d+$/i.test(location.hash))) {
        lastVisibleTurn = null;
        syncUrl(activeSid, { turn: null });
      }
      return;
    }

    if (reading.turn !== null && (reading.turn !== lastVisibleTurn || activeSid !== lastSyncedId)) {
      lastVisibleTurn = reading.turn;
      syncUrl(activeSid, { turn: reading.turn });
    }
  };

  const onScroll = (event: any): void => {
    if (scrollCtrl.isAutoScrolling() || !readTrackTurnPreference()) return;
    if (!scrollCtrl.isChatScrollEvent(event)) return;
    if (scrollDebounceTimer !== null) clearTimeout(scrollDebounceTimer);
    scrollDebounceTimer = setTimeout(updateVisibleTurn, 150);
  };

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
  }

  // ---- Browser Back / Forward (popstate) ----
  const onPopState = (event: any): void => {
    scrollCtrl.cancel();
    if (typeof location !== "undefined") {
      lastSyncedUrl = (location.pathname || "/") + (location.search || "") + (location.hash || "");
    }

    const nextTarget = readCurrentLocationTarget();
    const current = getActiveSessionId();

    if (!nextTarget) {
      lastVisibleTurn = null;
      lastSyncedId = null;
      if (current && uiWorkspace && typeof uiWorkspace.startSession === "function") {
        popstatePendingBlank = true;
        try {
          uiWorkspace.startSession();
        } catch {
          popstatePendingBlank = false;
        }
      }
      return;
    }

    if (nextTarget.kind === "session") {
      const actualId = resolveSessionId(nextTarget.id, getById());
      if (!actualId) return;
      const cleanTarget = stripSessionPrefix(actualId);
      const switching = cleanTarget !== current;
      lastSyncedId = cleanTarget;
      lastVisibleTurn = nextTarget.turn;

      if (switching) {
        popstatePendingSid = cleanTarget;
        void openSession(actualId).then(() => {
          if (nextTarget.turn !== null || nextTarget.seq !== null) {
            void scrollCtrl.scrollToAnchor(nextTarget.turn, nextTarget.seq, actualId, true);
          }
        });
      } else if (nextTarget.turn !== null || nextTarget.seq !== null) {
        void scrollCtrl.scrollToAnchor(nextTarget.turn, nextTarget.seq, actualId, false);
      } else if (typeof event?.state?.scrollTop === "number") {
        scrollCtrl.restoreScrollTop(event.state.scrollTop);
      }
    } else if (nextTarget.kind === "turn") {
      lastVisibleTurn = nextTarget.turn;
      void scrollCtrl.scrollToAnchor(nextTarget.turn, null, current, false);
    } else if (nextTarget.kind === "workspace") {
      void openWorkspace(nextTarget.id);
    }
  };

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("popstate", onPopState);
  }

  // ---- Tiered catalog-verified link interceptor + modifier/auxclick rebasing ----
  const verifyClassifiedLink = (
    classified: ClassifiedLink,
  ):
    | { kind: "session"; canonicalId: string; turn: number | null; seq: number | null }
    | { kind: "workspace"; workspaceId: string }
    | { kind: "turn"; turn: number }
    | null => {
    const { target, scope } = classified;
    if (target.kind === "turn") {
      return { kind: "turn", turn: target.turn };
    }
    if (target.kind === "workspace") {
      if (scope === "same-origin") {
        return { kind: "workspace", workspaceId: target.id };
      }
      const items = workspaces?.list?.getSnapshot?.()?.items;
      const exists = Boolean(items?.some?.((w: any) => w.workspaceId === target.id));
      return exists ? { kind: "workspace", workspaceId: target.id } : null;
    }

    // Session target: tiered verification BEFORE preventDefault()
    // - same-origin / scheme / loopback: full UUID or unambiguous >=8-char hex prefix in byId
    // - arbitrary cross-origin (e.g. saved Tailscale/LAN URL): strict full UUID exact match in byId
    const resolved = resolveSessionId(target.id, getById(), {
      minPrefixLength: 8,
      requireFullUuid: scope === "cross-origin",
    });
    if (!resolved) {
      // On same-origin only, warn without hijacking external/dev-server URLs
      if (scope === "same-origin" || scope === "scheme") {
        console.warn(`[dsh-deeplink] session '${target.id}' not found in catalog`);
      }
      return null;
    }
    return { kind: "session", canonicalId: resolved, turn: target.turn, seq: target.seq };
  };

  const buildRebasedUrl = (
    verified:
      | { kind: "session"; canonicalId: string; turn: number | null; seq: number | null }
      | { kind: "workspace"; workspaceId: string },
  ): string | null => {
    if (typeof window === "undefined" || !window.location?.origin) return null;
    const base = window.location.origin.replace(/\/+$/, "");
    const path = window.location.pathname || "/";
    if (verified.kind === "workspace") {
      return `${base}${path}?workspace=${encodeURIComponent(verified.workspaceId)}`;
    }
    const cleanSid = stripSessionPrefix(verified.canonicalId);
    const seqParam =
      verified.turn === null && verified.seq !== null ? `&seq=${verified.seq}` : "";
    const hash = verified.turn !== null ? `#turn-${verified.turn}` : "";
    return `${base}${path}?session=${cleanSid}${seqParam}${hash}`;
  };

  const findAnchorClassified = (e: any): ClassifiedLink | null => {
    const anchor =
      e.target && typeof e.target.closest === "function" ? e.target.closest("a") : null;
    if (!anchor) return null;
    const href = anchor.getAttribute?.("href") || "";
    if (!href) return null;
    const origin = typeof window !== "undefined" ? window.location?.origin || null : null;
    const pathname = typeof window !== "undefined" ? window.location?.pathname || "/" : "/";
    return classifyHref(href, origin, pathname);
  };

  const onDocumentClick = (e: any): void => {
    if (e.defaultPrevented || e.shiftKey || e.altKey) return;
    const isModifierNewTab = e.button === 0 && (e.metaKey || e.ctrlKey);
    const isPlainLeftClick = e.button === 0 && !e.metaKey && !e.ctrlKey;
    if (!isPlainLeftClick && !isModifierNewTab) return;

    const classified = findAnchorClassified(e);
    if (!classified) return;

    const verified = verifyClassifiedLink(classified);
    if (!verified) {
      // Same-origin dead session links shouldn't spawn duplicate broken tabs
      if (isPlainLeftClick && (classified.scope === "same-origin" || classified.scope === "scheme")) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    // Cmd/Ctrl+click on cross-origin or scheme link: rebase to current origin and open new tab!
    if (isModifierNewTab) {
      if (classified.scope !== "same-origin" && verified.kind !== "turn") {
        const rebased = buildRebasedUrl(verified);
        if (rebased && typeof window !== "undefined" && typeof window.open === "function") {
          e.preventDefault();
          e.stopPropagation();
          window.open(rebased, "_blank", "noopener,noreferrer");
        }
      }
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    popstatePendingSid = null;
    popstatePendingBlank = false;

    if (verified.kind === "session") {
      const cleanActual = stripSessionPrefix(verified.canonicalId);
      const cleanCurrent = getActiveSessionId();
      const switching = cleanActual !== cleanCurrent;
      const resolvedAnchor = scrollCtrl.resolveAnchor(
        cleanActual,
        verified.turn,
        verified.seq,
        false,
      );

      if (!switching && (resolvedAnchor.turn !== null || verified.seq !== null)) {
        stampOutgoingScrollTop();
      } else if (switching) {
        stampOutgoingScrollTop();
      }

      if (resolvedAnchor.turn === null && verified.seq !== null) {
        pendingSeqForSession = { sid: cleanActual, seq: verified.seq };
      } else {
        pendingSeqForSession = null;
      }

      if (switching) {
        syncUrl(cleanActual, {
          push: true,
          turn: resolvedAnchor.turn,
          preserveSeq: resolvedAnchor.turn === null ? verified.seq : null,
        });
        void openSession(verified.canonicalId).then(() => {
          if (verified.turn !== null || verified.seq !== null) {
            void scrollCtrl.scrollToAnchor(
              verified.turn,
              verified.seq,
              verified.canonicalId,
              true,
            );
          }
        });
      } else if (verified.turn !== null || verified.seq !== null) {
        syncUrl(cleanActual, {
          push: true,
          turn: resolvedAnchor.turn,
          preserveSeq: resolvedAnchor.turn === null ? verified.seq : null,
        });
        void scrollCtrl.scrollToAnchor(verified.turn, verified.seq, verified.canonicalId, false);
      }
    } else if (verified.kind === "turn") {
      const activeSid = getActiveSessionId();
      stampOutgoingScrollTop();
      if (activeSid) {
        syncUrl(activeSid, { push: true, turn: verified.turn });
      }
      void scrollCtrl.scrollToAnchor(verified.turn, null, activeSid, false);
    } else if (verified.kind === "workspace") {
      stampOutgoingScrollTop();
      void openWorkspace(verified.workspaceId);
    }
  };

  const onDocumentAuxClick = (e: any): void => {
    if (e.defaultPrevented || e.button !== 1) return;
    const classified = findAnchorClassified(e);
    if (!classified || classified.scope === "same-origin") return;
    const verified = verifyClassifiedLink(classified);
    if (!verified || verified.kind === "turn") return;
    const rebased = buildRebasedUrl(verified);
    if (rebased && typeof window !== "undefined" && typeof window.open === "function") {
      e.preventDefault();
      e.stopPropagation();
      window.open(rebased, "_blank", "noopener,noreferrer");
    }
  };

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("click", onDocumentClick, true);
    document.addEventListener("auxclick", onDocumentAuxClick, true);
  }

  // ---- Dual-ready cold boot settlement + reactive session following ----
  const trySettleBoot = (): void => {
    if (settled || bootInFlight || !bootTarget) return;

    const sessionList = sessions.list.getSnapshot();
    const workspaceList = workspaces.list.getSnapshot();

    if (bootTarget.kind === "workspace") {
      if (workspaceList.phase !== "ready") return;
      const found = workspaceList.items?.some?.(
        (item: any) => item.workspaceId === bootTarget.id,
      );
      if (!found) {
        console.warn(
          `[dsh-deeplink] workspace '${bootTarget.id}' not found; ignoring deep-link parameter`,
        );
        settled = true;
        syncUrl(getActiveSessionId());
        return;
      }
      bootInFlight = true;
      void openWorkspace(bootTarget.id).finally(() => {
        bootInFlight = false;
        settled = true;
        syncUrl(getActiveSessionId());
      });
      return;
    }

    // Wait for BOTH sessions.list and workspaces.list so archivedSessionIds is populated
    if (sessionList.phase !== "ready" || workspaceList.phase !== "ready") return;

    const activeSid = getActiveSessionId();

    if (bootTarget.kind === "turn") {
      settled = true;
      if (activeSid) {
        syncUrl(activeSid, { push: false, turn: bootTarget.turn });
      }
      void scrollCtrl.scrollToAnchor(bootTarget.turn, null, activeSid, false);
      return;
    }

    const actualId = resolveSessionId(bootTarget.id, sessionList.byId, { minPrefixLength: 8 });
    if (!actualId) {
      console.warn(
        `[dsh-deeplink] session '${bootTarget.id}' not found; falling back to previous session`,
      );
      settled = true;
      const rolledBack = rollbackPreseededStorage();
      const fallbackId = rolledBack
        ? resolveSessionId(rolledBack, sessionList.byId, { minPrefixLength: 8 })
        : null;
      if (!activeSid && fallbackId) {
        void openSession(fallbackId).then(() => {
          syncUrl(fallbackId);
        });
      } else {
        syncUrl(activeSid);
      }
      return;
    }

    preseededValue = null;
    const cleanActual = stripSessionPrefix(actualId);
    const switching = cleanActual !== activeSid;
    const resolvedAnchor = scrollCtrl.resolveAnchor(
      cleanActual,
      bootTarget.turn,
      bootTarget.seq,
      false,
    );

    if (resolvedAnchor.turn === null && bootTarget.seq !== null) {
      pendingSeqForSession = { sid: cleanActual, seq: bootTarget.seq };
    }

    bootInFlight = true;
    const openPromise = switching ? openSession(actualId) : Promise.resolve();
    void openPromise.finally(() => {
      bootInFlight = false;
      settled = true;
      syncUrl(cleanActual, {
        push: false,
        turn: resolvedAnchor.turn,
        preserveSeq: resolvedAnchor.turn === null ? bootTarget.seq : null,
      });
      if (bootTarget.turn !== null || bootTarget.seq !== null) {
        void scrollCtrl.scrollToAnchor(bootTarget.turn, bootTarget.seq, actualId, switching);
      }
    });
  };

  const onCatalogChange = (): void => {
    if (!settled) {
      trySettleBoot();
      return;
    }
    syncUrl(getActiveSessionId());
  };

  const offSessions = sessions.list.subscribe(onCatalogChange);
  const offWorkspaces = workspaces.list.subscribe(onCatalogChange);
  onCatalogChange();

  ctx.effect(() => mountDeeplinkStyles(), "dsh-deeplink: styles");

  const DeeplinkSettings = createDeeplinkSettings(React, ctx, Primitives, (trackTurnEnabled) => {
    if (!trackTurnEnabled) {
      scrollCtrl.clearPinnedTurn();
      const activeSid = getActiveSessionId();
      if (activeSid && lastVisibleTurn !== null) {
        lastVisibleTurn = null;
        syncUrl(activeSid, { push: false, turn: null });
      }
    }
  });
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
    getActiveSessionId,
    primitives: Primitives,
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
        document.removeEventListener("auxclick", onDocumentAuxClick, true);
      }
      if (scrollDebounceTimer !== null) {
        clearTimeout(scrollDebounceTimer);
        scrollDebounceTimer = null;
      }
      scrollCtrl.cancel();
    },
    "dsh-deeplink: subscriptions and DOM listeners",
  );
}
