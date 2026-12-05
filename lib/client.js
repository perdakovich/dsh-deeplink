// Generated from src/ by build.js — do not edit directly.
window.__ModuleLoader__.load({
  id: "dsh-deeplink",
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;

  // --- src/shared/url.ts ---
  const PACKAGE_NAME = "dsh-deeplink";
  const JUMP_KEY = "dsh-deeplink.jump";
  const FOLLOW_KEY = "dsh-deeplink.follow";
  const SMOOTH_KEY = "dsh-deeplink.smooth";
  const DSH_CURRENT_SESSION_KEY = "dsh.sessions.current";
  function stripSessionPrefix(id ) {
    return id.trim().replace(/^session-/i, "");
  }
  function isFullUuid(value ) {
    return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      stripSessionPrefix(value), );
  }
  function parseTurnNumber(raw ) {
    if (!raw) return null;
    const match = raw.match(/turn[-=_]?(\d+)/i) || raw.match(/^#?(\d+)$/);
    if (!match || !match[1]) return null;
    const parsed = Number.parseInt(match[1], 10);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  function readTargetFromLocation(loc ) {
    if (!loc) return null;
    const params = new URLSearchParams(loc.search || "");
    const rawSession = params.get("session");
    const session = rawSession ? stripSessionPrefix(rawSession) : null;
    const rawWorkspace = params.get("workspace");
    const workspace = rawWorkspace ? rawWorkspace.trim() : null;
    const targetTurn = parseTurnNumber(loc.hash);
    if (session !== null && session !== "") {
      return { kind: "session", id: session, turn: targetTurn };
    }
    if (workspace !== null && workspace !== "") {
      return { kind: "workspace", id: workspace, turn: targetTurn };
    }
    if (loc.hash) {
      const embedded = loc.hash.match(/(?:conversation:\/\/|session=)([a-f0-9-]+)/i);
      if (embedded && embedded[1]) {
        const embeddedId = stripSessionPrefix(embedded[1]);
        if (embeddedId) {
          return { kind: "session", id: embeddedId, turn: targetTurn };
        }
      }
      const explicitTurnOnly = loc.hash.match(/^#turn[-=_]?(\d+)$/i);
      if (explicitTurnOnly && explicitTurnOnly[1]) {
        const turn = Number.parseInt(explicitTurnOnly[1], 10);
        if (Number.isSafeInteger(turn) && turn >= 0) {
          return { kind: "turn", turn };
        }
      }
    }
    return null;
  }
  function resolveSessionId(
    rawId ,
    byId ,
  ) {
    if (!rawId || !byId || typeof byId !== "object") return null;
    const trimmed = rawId.trim();
    if (!trimmed) return null;
    if (Object.prototype.hasOwnProperty.call(byId, trimmed)) return trimmed;
    const prefixedRaw = "session-" + trimmed;
    if (Object.prototype.hasOwnProperty.call(byId, prefixedRaw)) return prefixedRaw;
    const stripped = stripSessionPrefix(trimmed);
    if (!stripped) return null;
    if (Object.prototype.hasOwnProperty.call(byId, stripped)) return stripped;
    const prefixedStripped = "session-" + stripped;
    if (Object.prototype.hasOwnProperty.call(byId, prefixedStripped)) return prefixedStripped;
    if (stripped.length >= 6 && /^[a-f0-9-]+$/i.test(stripped)) {
      const lower = stripped.toLowerCase();
      const keys = Object.keys(byId);
      const exactCi = keys.find((k) => stripSessionPrefix(k).toLowerCase() === lower);
      if (exactCi) return exactCi;
      const prefixMatches = keys.filter((k) => stripSessionPrefix(k).toLowerCase().startsWith(lower));
      if (prefixMatches.length > 0) return prefixMatches[0];
    }
    return null;
  }
  function parseInChatLink(
    href ,
    currentOrigin = null,
    currentPathname = "/",
  ) {
    if (!href) return null;
    const trimmed = href.trim();
    if (!trimmed) return null;
    if (/^conversation:\/\//i.test(trimmed)) {
      const rest = trimmed.replace(/^conversation:\/\//i, "").trim();
      let sidPart = rest;
      let hashPart = "";
      const hashIdx = rest.indexOf("#");
      if (hashIdx >= 0) {
        sidPart = rest.slice(0, hashIdx);
        hashPart = rest.slice(hashIdx + 1);
      }
      const cleanSid = stripSessionPrefix(sidPart.replace(/\/.*$/, ""));
      const turn = parseTurnNumber(hashPart);
      if (cleanSid) {
        return { kind: "session", sessionId: cleanSid, turn };
      }
      if (turn !== null) {
        return { kind: "turn", turn };
      }
      return null;
    }
    const samePageTurn = trimmed.match(/^#turn[-=_]?(\d+)$/i);
    if (samePageTurn && samePageTurn[1]) {
      const turn = Number.parseInt(samePageTurn[1], 10);
      if (Number.isSafeInteger(turn) && turn >= 0) {
        return { kind: "turn", turn };
      }
    }
    if (currentOrigin) {
      try {
        const url = new URL(trimmed, currentOrigin);
        const normPath = currentPathname || "/";
        if (url.origin === currentOrigin && (url.pathname === "/" || url.pathname === normPath)) {
          const rawSession = url.searchParams.get("session");
          const session = rawSession ? stripSessionPrefix(rawSession) : "";
          const rawWorkspace = url.searchParams.get("workspace");
          const workspace = rawWorkspace ? rawWorkspace.trim() : "";
          const turn = parseTurnNumber(url.hash);
          if (session) return { kind: "session", sessionId: session, turn };
          if (workspace) return { kind: "workspace", workspaceId: workspace, turn };
        }
      } catch {
      }
    }
    return null;
  }
  function formatDeepLinkUrl(options ) {
    const { pathname, search, sessionId, turn, preserveHash } = options;
    const params = new URLSearchParams(search || "");
    params.delete("session");
    params.delete("workspace");
    params.delete("new");
    const cleanId = sessionId ? stripSessionPrefix(sessionId) : "";
    if (cleanId) {
      params.set("session", cleanId);
    }
    const query = params.toString();
    let hashPart = "";
    if (cleanId) {
      if (turn !== null && turn !== undefined && Number.isSafeInteger(turn) && turn >= 0) {
        hashPart = `#turn-${turn}`;
      } else if (preserveHash && /^#turn[-=_]?\d+$/i.test(preserveHash)) {
        hashPart = preserveHash;
      }
    }
    return pathname + (query === "" ? "" : `?${query}`) + hashPart;
  }
  function sanitizePermalinkLabel(raw ) {
    if (!raw) return "";
    return raw
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\[/g, "(")
      .replace(/\]/g, ")")
      .replace(/\s{2,}/g, " ")
      .trim();
  }
  function formatTurnPermalink(
    sessionId ,
    turnNum ,
    rawTitle = null,
  ) {
    const cleanSid = sessionId ? stripSessionPrefix(sessionId) : "";
    const hashlet = cleanSid.length >= 8 ? cleanSid.slice(0, 8) : cleanSid;
    const safeTitle = sanitizePermalinkLabel(rawTitle);
    if (turnNum !== null && Number.isSafeInteger(turnNum) && turnNum >= 0) {
      const label = safeTitle ? `${safeTitle} · Turn ${turnNum}` : `Turn ${turnNum}`;
      return `[${label}](conversation://${hashlet}#turn-${turnNum})`;
    }
    const fallbackLabel = safeTitle || "Conversation";
    return `[${fallbackLabel}](conversation://${hashlet})`;
  }

  // --- src/client/locales.ts ---
  const DICTIONARIES = {
    en: {
      settingsTitle: "Deep Links",
      settingsDesc: "URL routing (?session= / ?workspace=), #turn-N anchors, and address-bar sync",
      jumpTitle: "Open target from URL on load",
      jumpDesc: "Read ?session=, ?workspace=, and #turn-N when the page opens",
      followTitle: "Keep address bar synced",
      followDesc: "Track the active conversation and visible turn in the URL via History API",
      smoothTitle: "Smooth turn glide",
      smoothDesc: "Glide smoothly to #turn-N and conversation:// targets (instant when off)",
      copyTurnLink: "Copy turn link",
      copiedTurnLink: "Turn link copied",
    },
    zh: {
      settingsTitle: "深链",
      settingsDesc: "控制 URL 参数（?session= / ?workspace=）、轮次锚点 (#turn-N) 与地址栏同步",
      jumpTitle: "加载时跳转到指定对话",
      jumpDesc: "页面打开时读取 ?session=、?workspace= 与 #turn-N 并切换至目标位置",
      followTitle: "地址栏实时跟随",
      followDesc: "随当前对话与阅读轮次自动同步浏览器地址栏链接",
      smoothTitle: "平滑轮次跳转",
      smoothDesc: "点击轮次链接或历史跳转时使用平滑滚动（关闭则即时定位）",
      copyTurnLink: "复制轮次链接",
      copiedTurnLink: "已复制轮次链接",
    },
    ja: {
      settingsTitle: "ディープリンク",
      settingsDesc: "URL パラメータ（?session= / ?workspace=）、#turn-N アンカー、アドレスバー同期",
      jumpTitle: "読み込み時に URL の対象を開く",
      jumpDesc: "ページ起動時に ?session=・?workspace=・#turn-N を読み取って移動します",
      followTitle: "アドレスバーを自動同期",
      followDesc: "表示中の会話とターンに合わせてブラウザの URL を更新します",
      smoothTitle: "スムーズなターン移動",
      smoothDesc: "ターンリンクへの移動をスムーズスクロールで行います（オフで即時移動）",
      copyTurnLink: "ターンリンクをコピー",
      copiedTurnLink: "リンクをコピーしました",
    },
    ru: {
      settingsTitle: "Прямые ссылки",
      settingsDesc: "Маршрутизация URL (?session= / ?workspace=), якоря #turn-N и синхронизация адреса",
      jumpTitle: "Переходить по URL при загрузке",
      jumpDesc: "Открывать диалог, проект и ход из ?session=, ?workspace= и #turn-N при старте",
      followTitle: "Синхронизировать адресную строку",
      followDesc: "Обновлять URL при переключении диалогов и прокрутке ходов",
      smoothTitle: "Плавная прокрутка к ходу",
      smoothDesc: "Плавно прокручивать к #turn-N и ссылкам conversation:// (мгновенно, если выкл.)",
      copyTurnLink: "Скопировать ссылку на ход",
      copiedTurnLink: "Ссылка скопирована",
    },
  };
  function normalizeLocaleTag(raw ) {
    if (!raw || typeof raw !== "string") return "";
    const cleaned = raw.toLowerCase().trim();
    if (cleaned in DICTIONARIES) return cleaned;
    const base = cleaned.split(/[-_]/)[0] || "";
    return base in DICTIONARIES ? base : "";
  }
  function resolveActiveLocale(ctx ) {
    try {
      const snap =
        ctx?.locale && typeof ctx.locale.getSnapshot === "function"
          ? ctx.locale.getSnapshot()
          : ctx?.locale;
      const active = normalizeLocaleTag(snap?.active);
      if (active && active !== "en") return active;
      if (typeof navigator !== "undefined" && typeof navigator.language === "string") {
        const nav = normalizeLocaleTag(navigator.language);
        if (active === "en" && nav === "ru") return "ru";
        if (!active && nav) return nav;
      }
      if (active) return active;
    } catch {
    }
    return "en";
  }
  function translateDeeplink(locale , key ) {
    const dict = DICTIONARIES[locale] || DICTIONARIES.en;
    return dict[key] || DICTIONARIES.en[key] || key;
  }
  function useDeeplinkLocale(React , ctx ) {
    const [locale, setLocale] = React.useState(() => resolveActiveLocale(ctx));
    React.useEffect(() => {
      setLocale(resolveActiveLocale(ctx));
      const sub = ctx?.locale?.subscribe;
      if (typeof sub !== "function") return undefined;
      return sub.call(ctx.locale, () => {
        setLocale(resolveActiveLocale(ctx));
      });
    }, [ctx]);
    return (key ) => translateDeeplink(locale, key);
  }

  // --- src/client/styles.ts ---
  const DEEPLINK_CSS = [
    ".dshdl-config{display:flex;flex-direction:column;gap:10px}",
    ".dshdl-head{display:flex;flex-direction:column;gap:2px}",
    ".dshdl-title{margin:0;color:var(--dsw-alias-label-primary,inherit);font-size:14px;font-weight:500;line-height:20px}",
    ".dshdl-subtitle{color:var(--dsw-alias-label-secondary,#8b9098);font-size:12px;line-height:18px}",
    ".dshdl-card{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.22));border-radius:12px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.06));padding:2px 16px;box-sizing:border-box}",
    ".dshdl-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 0}",
    ".dshdl-row+.dshdl-row{border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.16))}",
    ".dshdl-text{display:flex;flex-direction:column;gap:2px;min-width:0}",
    ".dshdl-row-title{color:var(--dsw-alias-label-primary,inherit);font-size:14px;line-height:20px}",
    ".dshdl-row-desc{color:var(--dsw-alias-label-tertiary,#8b9098);font-size:12px;line-height:18px}",
    ".dshdl-switch{position:relative;flex:none;width:40px;height:22px;border:0;border-radius:11px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.28));cursor:pointer;padding:0;transition:background .15s ease}",
    ".dshdl-switch:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#679efe);outline-offset:2px}",
    ".dshdl-switch.dshdl-on{background:var(--dsw-alias-state-business-primary,#679efe)}",
    ".dshdl-knob{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s ease;box-shadow:0 1px 2px rgba(0,0,0,.2)}",
    ".dshdl-switch.dshdl-on .dshdl-knob{left:20px}",
    ".dshdl-action-btn{width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b9098);cursor:pointer;padding:0;margin:0;transition:background .15s ease,color .15s ease;vertical-align:middle}",
    ".dshdl-action-btn:hover,.dshdl-action-btn:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,inherit);outline:none}",
    ".dshdl-action-btn.dshdl-copied{color:var(--dsw-alias-state-business-primary,#679efe)}",
    "@media (prefers-reduced-motion: reduce){.dshdl-switch,.dshdl-knob,.dshdl-action-btn{transition:none !important}}",
  ].join("\n");
  function mountDeeplinkStyles() {
    if (typeof document === "undefined" || !document.head) {
      return () => {};
    }
    const style = document.createElement("style");
    style.dataset.plugin = PACKAGE_NAME;
    style.textContent = DEEPLINK_CSS;
    document.head.appendChild(style);
    return () => {
      style.remove();
    };
  }

  // --- src/client/settings.ts ---
  function readFlag(key , fallback ) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return raw !== "0" && raw !== "false";
    } catch {
      return fallback;
    }
  }
  function writeFlag(key , value ) {
    try {
      localStorage.setItem(key, value ? "1" : "0");
    } catch {
    }
  }
  function readSmoothPreference() {
    return readFlag(SMOOTH_KEY, true);
  }
  function createDeeplinkSettings(React , pluginCtx ) {
    return function DeeplinkSettings() {
      const t = useDeeplinkLocale(React, pluginCtx);
      const [jump, setJump] = React.useState(() => readFlag(JUMP_KEY, true));
      const [follow, setFollow] = React.useState(() => readFlag(FOLLOW_KEY, true));
      const [smooth, setSmooth] = React.useState(() => readSmoothPreference());
      const toggle = (
        current ,
        setter ,
        storageKey , ) => () => {
        const next = !current;
        setter(next);
        writeFlag(storageKey, next);
      };
      const renderRow = (
        key ,
        title ,
        desc ,
        checked ,
        onToggle , ) =>
        React.createElement(
          "div", { key, className: "dshdl-row" },
          React.createElement(
            "div", { className: "dshdl-text" },
            React.createElement("div", { className: "dshdl-row-title" }, title),
            React.createElement("div", { className: "dshdl-row-desc" }, desc), ),
          React.createElement(
            "button", {
              type: "button",
              role: "switch",
              "aria-label": title,
              "aria-checked": checked,
              className: "dshdl-switch" + (checked ? " dshdl-on" : ""),
              onClick: onToggle,
            },
            React.createElement("span", { className: "dshdl-knob" }), ), );
      return React.createElement(
        "div", { className: "dshdl-config", "data-deeplink-settings": "true" },
        React.createElement(
          "div", { className: "dshdl-head" },
          React.createElement("h3", { className: "dshdl-title" }, t("settingsTitle")),
          React.createElement("div", { className: "dshdl-subtitle" }, t("settingsDesc")), ),
        React.createElement(
          "div", { className: "dshdl-card" },
          renderRow("jump", t("jumpTitle"), t("jumpDesc"), jump, toggle(jump, setJump, JUMP_KEY)),
          renderRow(
            "follow",
            t("followTitle"),
            t("followDesc"),
            follow,
            toggle(follow, setFollow, FOLLOW_KEY), ),
          renderRow(
            "smooth",
            t("smoothTitle"),
            t("smoothDesc"),
            smooth,
            toggle(smooth, setSmooth, SMOOTH_KEY), ), ), );
    };
  }

  // --- src/client/permalink.ts ---
  async function copyTextWithFallback(text ) {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
      }
    }
    if (typeof document !== "undefined" && document.body && typeof document.execCommand === "function") {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "true");
      area.style.position = "fixed";
      area.style.opacity = "0";
      area.style.pointerEvents = "none";
      document.body.appendChild(area);
      try {
        area.select?.();
        return Boolean(document.execCommand("copy"));
      } catch {
        return false;
      } finally {
        area.remove?.();
      }
    }
    return false;
  }
  function createTurnPermalinkAction(React , deps ) {
    return function TurnPermalinkAction() {
      const t = useDeeplinkLocale(React, deps.ctx);
      const [copied, setCopied] = React.useState(false);
      const timerRef = React.useRef(null );
      React.useEffect(() => {
        return () => {
          if (timerRef.current !== null) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
          }
        };
      }, []);
      const onCopy = (e ) => {
        e.preventDefault();
        e.stopPropagation();
        const btn = e.currentTarget;
        const turnContainer =
          btn?.closest?.("[data-turn-tail]") || btn?.closest?.("[data-chat-turn]");
        const rawTurn =
          turnContainer?.getAttribute?.("data-turn-tail") ||
          turnContainer?.getAttribute?.("data-chat-turn");
        const parsedTurn = rawTurn ? Number.parseInt(rawTurn, 10) : Number.NaN;
        const turnNum = Number.isSafeInteger(parsedTurn) && parsedTurn >= 0 ? parsedTurn : null;
        const rawActive = deps.getActiveSessionId() || "";
        const currentSid = stripSessionPrefix(rawActive);
        if (!currentSid) return;
        const byId = deps.sessions?.list?.getSnapshot?.()?.byId || {};
        const summary =
          byId[rawActive] || byId[currentSid] || byId["session-" + currentSid] || null;
        const rawTitle = summary?.title || summary?.displayTitle || null;
        const linkText = formatTurnPermalink(currentSid, turnNum, rawTitle);
        void copyTextWithFallback(linkText).then((ok) => {
          if (!ok) return;
          setCopied(true);
          if (timerRef.current !== null) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            setCopied(false);
          }, 1500);
        });
      };
      const label = copied ? t("copiedTurnLink") : t("copyTurnLink");
      return React.createElement(
        "button", {
          type: "button",
          className: "dshdl-action-btn" + (copied ? " dshdl-copied" : ""),
          title: label,
          "aria-label": label,
          onClick: onCopy,
        },
        copied
          ? React.createElement(
              "svg", { width: 14, height: 14, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true" },
              React.createElement("path", {
                d: "M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0z",
              }), )
          : React.createElement(
              "svg", { width: 14, height: 14, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true" },
              React.createElement("path", {
                d: "M7.775 3.275a.75.75 0 0 0 1.06 1.06l1.25-1.25a2 2 0 1 1 2.83 2.83l-2.5 2.5a2 2 0 0 1-2.83 0 .75.75 0 0 0-1.06 1.06 3.5 3.5 0 0 0 4.95 0l2.5-2.5a3.5 3.5 0 0 0-4.95-4.95l-1.25 1.25zm-.65 9.45a.75.75 0 0 0-1.06-1.06l-1.25 1.25a2 2 0 0 1-2.83-2.83l2.5-2.5a2 2 0 0 1 2.83 0 .75.75 0 0 0 1.06-1.06 3.5 3.5 0 0 0-4.95 0l-2.5 2.5a3.5 3.5 0 0 0 4.95 4.95l1.25-1.25z",
              }), ), );
    };
  }

  // --- src/client/index.ts ---
  const React = require("react");
  const inject = ["slots", "sessions", "workspaces", "uiWorkspace"];
  function readCurrentLocationTarget() {
    if (typeof location === "undefined") return null;
    return readTargetFromLocation(location);
  }
  let previousStoredSessionRaw = null;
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
  }
  function rollbackPreseededStorage() {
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
  function apply(ctx ) {
    const sessions = ctx.get("sessions");
    const workspaces = ctx.get("workspaces");
    const uiWorkspace = ctx.get("uiWorkspace");
    if (sessions === undefined || workspaces === undefined) return;
    const jumpEnabled = readFlag(JUMP_KEY, true);
    const target = jumpEnabled ? readCurrentLocationTarget() : null;
    const getById = () => sessions?.list?.getSnapshot?.()?.byId || {};
    const getActiveSessionId = () => {
      try {
        const byId = getById();
        for (const [key, entry] of Object.entries(byId)) {
          if ((entry?.retainedBy?.mainView ?? 0) > 0) {
            return stripSessionPrefix(String(entry?.id || key));
          }
        }
      } catch {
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
    const openSession = (id ) => {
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
          .catch((err ) => {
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
    const openWorkspace = (workspaceId ) => {
      if (!workspaceId) return undefined;
      if (uiWorkspace && typeof uiWorkspace.openWorkspace === "function") {
        return uiWorkspace.openWorkspace(workspaceId).catch((err ) => {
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
          .then((sessionId ) => {
            openSession(sessionId);
            syncUrl(sessionId);
          })
          .catch((err ) => {
            console.warn("[dsh-deeplink] connectWorkspace failed:", err);
            syncUrl(getActiveSessionId());
          });
      }
      return undefined;
    };
    let autoScrolling = false;
    let scrollGeneration = 0;
    let activeScrollTimer = null;
    let autoScrollResetTimer = null;
    const clearScrollTimers = () => {
      scrollGeneration += 1;
      if (activeScrollTimer !== null) {
        clearInterval(activeScrollTimer );
        clearTimeout(activeScrollTimer );
        activeScrollTimer = null;
      }
      if (autoScrollResetTimer !== null) {
        clearTimeout(autoScrollResetTimer);
        autoScrollResetTimer = null;
      }
      autoScrolling = false;
    };
    const findScroller = (targetEl ) => {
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
          document.documentElement );
      }
      return null;
    };
    const resolveBindingForSession = (cleanSid ) => {
      if (!cleanSid || typeof sessions.binding !== "function") return undefined;
      return (
        sessions.binding("session-" + cleanSid) ||
        sessions.binding(cleanSid) ||
        undefined );
    };
    const requestLoadThroughForTurn = (cleanSid , turnNum ) => {
      if (!cleanSid) return undefined;
      try {
        const binding = resolveBindingForSession(cleanSid);
        const session = binding?.session;
        if (session && typeof session.loadThrough === "function") {
          const outlineFace = session.projections?.faceOf?.("turnOutline");
          const outline = outlineFace?.getSnapshot?.();
          const turnsList = outline?.turns || (Array.isArray(outline) ? outline : null);
          const targetEntry = turnsList?.find?.((entry ) => entry.turn === turnNum);
          if (targetEntry?.seq !== undefined) {
            return session.loadThrough(targetEntry.seq);
          }
        }
      } catch (err) {
        console.warn("[dsh-deeplink] loadThrough failed for turn:", turnNum, err);
      }
      return undefined;
    };
    const isDomShowingSession = (expectedCleanSid ) => {
      if (!expectedCleanSid || typeof document === "undefined") return true;
      const conv = document.querySelector?.("[data-conversation-session]");
      const domSid = conv?.getAttribute?.("data-conversation-session");
      if (domSid && stripSessionPrefix(domSid) !== expectedCleanSid) {
        return false;
      }
      return true;
    };
    async function scrollToTurn(
      turnNum ,
      explicitSid = null,
      switchingSession = false, ) {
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
          null );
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
      const positionOnce = (behavior ) => {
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
      const jump = () => {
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
          scrollBehavior === "smooth" ? 900 : 120, );
        return true;
      };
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
      let lastHeight = -1;
      let lastCount = -1;
      let lastTargetTop = null;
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
    let settled = target === null;
    let popstatePendingSid = null;
    let lastSyncedId = null;
    let lastSyncedUrl = null;
    let lastVisibleTurn = null;
    const syncUrl = (currentId , opts = {}) => {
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
      }
    };
    let scrollDebounceTimer = null;
    const getActiveTurnFromDom = () => {
      if (typeof document === "undefined") return null;
      const scrollEl = findScroller(null);
      if (!scrollEl || typeof scrollEl.getBoundingClientRect !== "function") return null;
      const rect = scrollEl.getBoundingClientRect();
      const vh = (typeof window !== "undefined" && window.innerHeight) || 800;
      const readingLine = rect.top + Math.min(96, (scrollEl.clientHeight || vh) * 0.2);
      const chatRows = document.querySelectorAll?.("[data-chat-turn]") || [];
      let found = null;
      for (const row of chatRows ) {
        if (row.getBoundingClientRect().top > readingLine) break;
        const raw = row.dataset?.chatTurn ?? row.getAttribute?.("data-chat-turn");
        const parsed = Number(raw);
        if (Number.isSafeInteger(parsed) && parsed >= 0) found = parsed;
      }
      if (found !== null) return found;
      const turnElements =
        document.querySelectorAll?.("[data-chat-turn], [data-turn-tail], [data-turn-process]") || [];
      const viewportCenter = vh / 2;
      let closestTurn = null;
      let closestDist = Infinity;
      for (const el of turnElements ) {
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
    const updateVisibleTurn = () => {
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
    const onScroll = () => {
      if (scrollDebounceTimer !== null) clearTimeout(scrollDebounceTimer);
      scrollDebounceTimer = setTimeout(updateVisibleTurn, 150);
    };
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    }
    const onPopState = () => {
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
    const onDocumentClick = (e ) => {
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
    const onSessionList = () => {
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
    const onWorkspaceList = () => {
      if (settled || !target || target.kind !== "workspace") return;
      const workspaceList = workspaces.list.getSnapshot();
      if (workspaceList.phase !== "ready") return;
      const workspace = workspaceList.items?.find?.(
        (item ) => item.workspaceId === target.id, );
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
        ctx.slots.register( {
            name: "plugins.bundle.config",
            key: PACKAGE_NAME,
          },
          DeeplinkSettings, ), );
    }, "dsh-deeplink: bundle config slot");
    const TurnPermalinkAction = createTurnPermalinkAction(React, {
      ctx,
      sessions,
      getActiveSessionId,
    });
    ctx.effect(() => {
      return ctx.slots.inject("conversation.chat.assistant-actions", () =>
        ctx.slots.register( {
            name: "conversation.chat.assistant-actions",
            id: "turn-permalink-action",
            order: 10,
          },
          TurnPermalinkAction, ), );
    }, "dsh-deeplink: assistant-actions permalink button");
    ctx.effect(
      () => () => {
        offSessions();
        offWorkspaces();
        if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
          window.removeEventListener("popstate", onPopState);
          window.removeEventListener("scroll", onScroll, { capture: true } );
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
      "dsh-deeplink: subscriptions and DOM listeners", );
  }

    exports.apply = apply;
    exports.inject = inject;
    exports.readTargetFromLocation = readTargetFromLocation;
    exports.resolveSessionId = resolveSessionId;
    exports.parseInChatLink = parseInChatLink;
    exports.formatDeepLinkUrl = formatDeepLinkUrl;
    exports.formatTurnPermalink = formatTurnPermalink;
    return module.exports;
  },
});
