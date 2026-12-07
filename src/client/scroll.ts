import { resolveTurnForSeq, stripSessionPrefix } from "../shared/url.ts";
import { readSmoothPreference } from "./settings.ts";

export interface ScrollControllerDeps {
  readonly ctx: any;
  readonly sessions: any;
  readonly getActiveSessionId: () => string | null;
  readonly onResolvedTurn: (cleanSid: string, turn: number) => void;
}

const NAV_INTERRUPT_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
]);

export function createScrollController(deps: ScrollControllerDeps) {
  let autoScrolling = false;
  let scrollGeneration = 0;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;
  let detachUserInterrupt: (() => void) | null = null;
  let cachedScroller: any = null;
  let pinnedTurn: number | null = null;
  let pinnedScrollTop = 0;

  const isScrollableEl = (el: any): boolean => {
    if (!el || el.isConnected === false) return false;
    if (
      typeof document !== "undefined" &&
      (el === document.documentElement || el === document.body)
    ) {
      return true;
    }
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      try {
        const overflowY = window.getComputedStyle(el).overflowY;
        if (overflowY && overflowY !== "auto" && overflowY !== "scroll" && overflowY !== "overlay") {
          return false;
        }
      } catch {
        // ignore style probe errors
      }
    }
    return true;
  };

  const findChatScroller = (seedEl?: any): any => {
    if (seedEl && typeof seedEl.closest === "function") {
      const explicit = seedEl.closest("[data-conversation-scroll]");
      if (isScrollableEl(explicit)) {
        cachedScroller = explicit;
        return explicit;
      }
    }

    if (isScrollableEl(cachedScroller)) {
      return cachedScroller;
    }
    cachedScroller = null;

    const startNode =
      seedEl ||
      (typeof document !== "undefined"
        ? document.querySelector?.(
            "[data-chat-turn], [data-turn-tail], [data-turn-process], [data-conversation-session]",
          )
        : null);

    if (startNode && typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      let cursor = startNode.parentElement;
      while (cursor && cursor !== document.body && cursor !== document.documentElement) {
        try {
          const overflowY = window.getComputedStyle(cursor).overflowY;
          if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
            cachedScroller = cursor;
            return cursor;
          }
        } catch {
          // ignore style probe errors
        }
        cursor = cursor.parentElement;
      }
    }

    if (typeof document !== "undefined") {
      const explicitDoc = document.querySelector?.("[data-conversation-scroll]");
      if (isScrollableEl(explicitDoc)) {
        cachedScroller = explicitDoc;
        return explicitDoc;
      }
      return document.documentElement;
    }
    return null;
  };

  const isChatScrollEvent = (event: any): boolean => {
    if (!event || !event.target) return true;
    const target = event.target;
    if (typeof document !== "undefined" && (target === document || target === document.documentElement || target === document.body)) {
      return true;
    }
    if (typeof window !== "undefined" && target === window) {
      return true;
    }
    const scroller = findChatScroller();
    if (scroller && target === scroller) return true;
    if (typeof target.querySelector === "function" && target.querySelector("[data-chat-turn]")) {
      cachedScroller = target;
      return true;
    }
    return false;
  };

  // Clears ONLY the polling interval while keeping scrollGeneration and autoScrolling alive
  const stopPolling = () => {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const detachInterruptListeners = () => {
    if (detachUserInterrupt !== null) {
      detachUserInterrupt();
      detachUserInterrupt = null;
    }
  };

  const cancel = () => {
    scrollGeneration += 1;
    stopPolling();
    if (settleTimer !== null) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    detachInterruptListeners();
    autoScrolling = false;
  };

  const attachInterruptListeners = () => {
    detachInterruptListeners();
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;

    const onInterrupt = () => {
      pinnedTurn = null;
      cancel();
    };
    const onKeyDown = (e: any) => {
      if (e && NAV_INTERRUPT_KEYS.has(e.key)) {
        const tag = e.target?.tagName?.toLowerCase?.() || "";
        if (tag === "input" || tag === "textarea" || e.target?.isContentEditable) return;
        onInterrupt();
      }
    };

    window.addEventListener("wheel", onInterrupt, { passive: true, capture: true });
    window.addEventListener("touchmove", onInterrupt, { passive: true, capture: true });
    window.addEventListener("keydown", onKeyDown, { capture: true });

    detachUserInterrupt = () => {
      window.removeEventListener("wheel", onInterrupt, { capture: true } as any);
      window.removeEventListener("touchmove", onInterrupt, { capture: true } as any);
      window.removeEventListener("keydown", onKeyDown, { capture: true } as any);
    };
  };

  const resolveBinding = (cleanSid: string) => {
    if (!cleanSid || typeof deps.sessions?.binding !== "function") return undefined;
    return (
      deps.sessions.binding("session-" + cleanSid) ||
      deps.sessions.binding(cleanSid) ||
      undefined
    );
  };

  const readTurnOutline = (cleanSid: string): Array<{ turn: number; seq: number }> | null => {
    if (!cleanSid) return null;
    const outline = resolveBinding(cleanSid)?.session?.projections?.faceOf?.("turnOutline")?.getSnapshot?.();
    const list = outline?.turns || (Array.isArray(outline) ? outline : null);
    return Array.isArray(list) ? list : null;
  };

  const resolveAnchor = (
    cleanSid: string,
    turnNum: number | null,
    seqNum: number | null,
    loadCompleted = false,
  ): { turn: number | null; loadSeq: number | null } => {
    const turns = readTurnOutline(cleanSid);
    if (turnNum !== null && turnNum >= 0) {
      const entry = turns?.find((item) => item.turn === turnNum);
      return { turn: turnNum, loadSeq: entry?.seq ?? seqNum };
    }
    if (seqNum !== null && seqNum >= 0) {
      return resolveTurnForSeq(turns, seqNum, loadCompleted);
    }
    return { turn: null, loadSeq: null };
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

  const readCurrentScrollTop = (): number | null => {
    const scroller = findChatScroller();
    if (!scroller) return null;
    if (
      typeof document !== "undefined" &&
      (scroller === document.documentElement || scroller === document.body)
    ) {
      return typeof window !== "undefined" ? window.scrollY || 0 : 0;
    }
    return typeof scroller.scrollTop === "number" ? scroller.scrollTop : null;
  };

  const restoreScrollTop = (top: number): void => {
    if (!Number.isFinite(top) || top < 0) return;
    cancel();
    pinnedTurn = null;
    const scroller = findChatScroller();
    if (!scroller) return;
    if (
      typeof document !== "undefined" &&
      (scroller === document.documentElement || scroller === document.body)
    ) {
      window?.scrollTo?.({ top, behavior: "auto" });
    } else if (typeof scroller.scrollTo === "function") {
      scroller.scrollTo({ top, behavior: "auto" });
    } else {
      scroller.scrollTop = top;
    }
  };

  async function scrollToAnchor(
    turnNum: number | null,
    seqNum: number | null,
    explicitSid: string | null = null,
    switchingSession = false,
  ): Promise<void> {
    if (
      typeof document === "undefined" ||
      ((turnNum === null || turnNum < 0) && (seqNum === null || seqNum < 0))
    ) {
      return;
    }

    cancel();
    const myGen = scrollGeneration;
    autoScrolling = true;
    attachInterruptListeners();
    safetyTimer = setTimeout(() => {
      if (scrollGeneration === myGen) {
        detachInterruptListeners();
        autoScrolling = false;
      }
    }, 10_000);

    const targetSid = stripSessionPrefix(explicitSid || deps.getActiveSessionId() || "");
    let loadCompleted = false;
    let didLoadThrough = false;
    let lastRequestedLoadSeq: number | null = null;
    let resolved = resolveAnchor(targetSid, turnNum, seqNum, false);

    const triggerLoadThroughOnce = (loadSeq: number | null): Promise<void> | undefined => {
      if (!targetSid || loadSeq === null || loadSeq < 0 || lastRequestedLoadSeq === loadSeq) {
        return undefined;
      }
      const session = resolveBinding(targetSid)?.session;
      if (!session || typeof session.loadThrough !== "function") return undefined;
      lastRequestedLoadSeq = loadSeq;
      didLoadThrough = true;
      try {
        return session.loadThrough(loadSeq).then(
          () => {
            loadCompleted = true;
          },
          (err: unknown) => {
            loadCompleted = true;
            console.warn("[dsh-deeplink] loadThrough failed:", err);
          },
        );
      } catch (err) {
        loadCompleted = true;
        console.warn("[dsh-deeplink] loadThrough threw:", err);
        return undefined;
      }
    };

    const findTarget = () => {
      if (targetSid && !isDomShowingSession(targetSid)) return null;
      if (resolved.turn === null && seqNum !== null) {
        resolved = resolveAnchor(targetSid, turnNum, seqNum, loadCompleted);
      }
      if (resolved.turn === null) return null;
      return (
        document.querySelector?.(`[data-chat-turn="${resolved.turn}"]`) ||
        document.querySelector?.(`[data-turn-process="${resolved.turn}"]`) ||
        document.querySelector?.(`[data-turn-tail="${resolved.turn}"]`) ||
        null
      );
    };

    const existing = switchingSession ? null : findTarget();
    if (!existing && targetSid && resolved.loadSeq !== null) {
      const pendingLoad = triggerLoadThroughOnce(resolved.loadSeq);
      if (pendingLoad) {
        await pendingLoad;
        if (scrollGeneration !== myGen) return;
        resolved = resolveAnchor(targetSid, turnNum, seqNum, true);
      }
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      Boolean(window.matchMedia("(prefers-reduced-motion: reduce)")?.matches);

    const computeScrollTarget = (targetEl: any) => {
      const container =
        targetEl.closest?.("[data-chat-flow-key]") || targetEl.parentElement || targetEl;
      const scrollEl = findChatScroller(targetEl);
      const vh = (typeof window !== "undefined" && window.innerHeight) || 800;

      if (!scrollEl || scrollEl === document.documentElement || scrollEl === document.body) {
        const currentY = (typeof window !== "undefined" && window.scrollY) || 0;
        const desired = Math.max(0, container.getBoundingClientRect().top + currentY - 24);
        return { scrollEl, isWindow: true, currentTop: currentY, desiredTop: desired, vh };
      }

      const currentTop = scrollEl.scrollTop || 0;
      const diff = container.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top;
      const rawDesired = Math.max(0, currentTop + diff - 24);
      const maxScrollTop = Math.max(
        0,
        (scrollEl.scrollHeight || 0) - (scrollEl.clientHeight || vh),
      );
      const desiredTop = maxScrollTop > 0 ? Math.min(rawDesired, maxScrollTop) : rawDesired;
      return { scrollEl, isWindow: false, currentTop, desiredTop, vh };
    };

    const positionOnce = (behavior: "smooth" | "auto"): { ok: boolean; desiredTop: number } => {
      const targetEl = findTarget();
      if (!targetEl) return { ok: false, desiredTop: 0 };
      const { scrollEl, isWindow, desiredTop } = computeScrollTarget(targetEl);

      if (isWindow) {
        window?.scrollTo?.({ top: desiredTop, behavior });
      } else if (typeof scrollEl?.scrollTo === "function") {
        scrollEl.scrollTo({ top: desiredTop, behavior });
      } else if (typeof targetEl.scrollIntoView === "function") {
        targetEl.scrollIntoView({ behavior, block: "start" });
      }
      return { ok: true, desiredTop };
    };

    const chooseBehavior = (targetEl: any): "smooth" | "auto" => {
      if (switchingSession || didLoadThrough || prefersReduced || !readSmoothPreference(deps.ctx)) {
        return "auto";
      }
      const { currentTop, desiredTop, vh } = computeScrollTarget(targetEl);
      return Math.abs(desiredTop - currentTop) <= vh * 1.5 ? "smooth" : "auto";
    };

    const executeJump = (): boolean => {
      const targetEl = findTarget();
      if (!targetEl) return false;
      const behavior = chooseBehavior(targetEl);
      const { ok, desiredTop } = positionOnce(behavior);
      if (!ok) return false;

      if (resolved.turn !== null) {
        pinnedTurn = resolved.turn;
        pinnedScrollTop = desiredTop;
        if (targetSid) {
          deps.onResolvedTurn(targetSid, resolved.turn);
        }
      }

      settleTimer = setTimeout(
        () => {
          if (scrollGeneration !== myGen) return;
          settleTimer = null;
          if (safetyTimer !== null) {
            clearTimeout(safetyTimer);
            safetyTimer = null;
          }
          detachInterruptListeners();
          autoScrolling = false;

          const verifyEl = findTarget();
          if (!verifyEl) return;
          const { currentTop, desiredTop: verifyDesired } = computeScrollTarget(verifyEl);
          if (Math.abs(currentTop - verifyDesired) > 24) {
            const nudged = positionOnce("auto");
            if (nudged.ok) pinnedScrollTop = nudged.desiredTop;
          }
        },
        behavior === "smooth" ? 650 : 100,
      );
      return true;
    };

    if (!switchingSession && !didLoadThrough) {
      const immediate = findTarget();
      if (immediate) {
        executeJump();
        return;
      }
    }

    let lastHeight = -1;
    let lastCount = -1;
    let lastTargetTop: number | null = null;
    let stableTicks = 0;
    let attempts = 0;

    pollTimer = setInterval(() => {
      if (scrollGeneration !== myGen) {
        stopPolling();
        return;
      }
      attempts += 1;

      let targetEl = findTarget();
      if (!targetEl && attempts <= 24 && attempts % 3 === 1 && targetSid) {
        resolved = resolveAnchor(targetSid, turnNum, seqNum, loadCompleted);
        void triggerLoadThroughOnce(resolved.loadSeq);
        targetEl = findTarget();
      }

      const scroller = targetEl ? findChatScroller(targetEl) : null;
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

      const timedOut = attempts > 60;
      if (targetEl && (stableTicks >= 2 || timedOut)) {
        stopPolling();
        executeJump();
      } else if (timedOut) {
        cancel();
      }
    }, 120);
  }

  // v3 Tail-Clean reading tracker: returns null at live bottom (<= 64px), otherwise reading-line turn
  const readTailCleanTurn = (): { atBottom: boolean; turn: number | null } | null => {
    if (typeof document === "undefined") return null;
    const scrollEl = findChatScroller();
    if (!scrollEl || typeof scrollEl.getBoundingClientRect !== "function") return null;

    const vh = (typeof window !== "undefined" && window.innerHeight) || 800;
    const isWindow = scrollEl === document.documentElement || scrollEl === document.body;
    const currentTop = isWindow
      ? (typeof window !== "undefined" && window.scrollY) || 0
      : scrollEl.scrollTop || 0;
    const scrollHeight = scrollEl.scrollHeight || 0;
    const clientHeight = (isWindow ? vh : scrollEl.clientHeight) || vh;
    const maxScrollTop = Math.max(0, scrollHeight - clientHeight);

    // Clear #turn-N whenever parked at the live bottom (or content fits without scrolling)
    if (maxScrollTop <= 8 || maxScrollTop - currentTop <= 64) {
      pinnedTurn = null;
      return { atBottom: true, turn: null };
    }

    // Hysteresis after an explicit jump so micro-reflows don't overwrite the target turn
    if (pinnedTurn !== null && Math.abs(currentTop - pinnedScrollTop) <= 32) {
      return { atBottom: false, turn: pinnedTurn };
    }
    pinnedTurn = null;

    const rect = scrollEl.getBoundingClientRect();
    const readingLine = rect.top + Math.min(96, clientHeight * 0.2);

    const chatRows = document.querySelectorAll?.("[data-chat-turn]") || [];
    let found: number | null = null;
    for (const row of chatRows as Iterable<any>) {
      if (row.getBoundingClientRect().top > readingLine) break;
      const raw = row.dataset?.chatTurn ?? row.getAttribute?.("data-chat-turn");
      const parsed = Number(raw);
      if (Number.isSafeInteger(parsed) && parsed >= 0) found = parsed;
    }
    if (found !== null) return { atBottom: false, turn: found };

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
    return { atBottom: false, turn: closestTurn };
  };

  return {
    isAutoScrolling: () => autoScrolling,
    isChatScrollEvent,
    resolveAnchor,
    readCurrentScrollTop,
    restoreScrollTop,
    readTailCleanTurn,
    scrollToAnchor,
    clearPinnedTurn: () => {
      pinnedTurn = null;
    },
    cancel,
  };
}
