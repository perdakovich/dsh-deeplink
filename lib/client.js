// Generated from src/ by build.js — do not edit directly.
window.__ModuleLoader__.load({
  id: "dsh-deeplink",
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;

  // --- src/shared/url.ts ---
  const PACKAGE_NAME = "dsh-deeplink";
  const TRACK_TURN_KEY = "dsh-deeplink.trackTurn";
  const SMOOTH_KEY = "dsh-deeplink.smooth";
  const PUBLIC_ORIGIN_KEY = "dsh-deeplink.publicOrigin";
  const COPY_FORMAT_KEY = "dsh-deeplink.copyFormat";
  const DSH_CURRENT_SESSION_KEY = "dsh.sessions.current";
  function stripSessionPrefix(id ) {
    return id.trim().replace(/^session-/i, "");
  }
  function isFullUuid(value ) {
    return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      stripSessionPrefix(value), );
  }
  function isHexPrefix(value , minLength = 8) {
    const stripped = stripSessionPrefix(value);
    return stripped.length >= minLength && /^[a-f0-9]+(?:-[a-f0-9]+)*$/i.test(stripped);
  }
  function isLoopbackHostname(hostname ) {
    if (!hostname) return false;
    const h = hostname.toLowerCase();
    return h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
  }
  function parseStrictTurnHash(hash ) {
    if (!hash) return null;
    const match = hash.trim().match(/^#?turn-(\d+)$/i);
    if (!match || !match[1]) return null;
    const parsed = Number.parseInt(match[1], 10);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  function parseStrictSeqParam(raw ) {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number.parseInt(trimmed, 10);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  function resolveTurnForSeq(
    turns ,
    targetSeq ,
    loadCompleted = false,
  ) {
    if (!turns || turns.length === 0) {
      return { turn: null, loadSeq: targetSeq };
    }
    if (typeof turns[0]?.seq === "number" && targetSeq < turns[0].seq) {
      if (!loadCompleted) {
        return { turn: null, loadSeq: targetSeq };
      }
      return { turn: turns[0].turn, loadSeq: turns[0].seq };
    }
    let matched = null;
    for (const entry of turns) {
      if (typeof entry?.seq === "number" && entry.seq <= targetSeq) {
        matched = entry;
      } else if (typeof entry?.seq === "number" && entry.seq > targetSeq) {
        break;
      }
    }
    if (matched) {
      return { turn: matched.turn, loadSeq: matched.seq };
    }
    return { turn: null, loadSeq: targetSeq };
  }
  function resolveSessionId(
    rawId ,
    byId ,
    options = {},
  ) {
    if (!rawId || !byId || typeof byId !== "object") return null;
    const trimmed = rawId.trim();
    if (!trimmed) return null;
    const stripped = stripSessionPrefix(trimmed);
    if (!stripped) return null;
    if (options.requireFullUuid && !isFullUuid(stripped)) {
      return null;
    }
    if (Object.prototype.hasOwnProperty.call(byId, trimmed)) return trimmed;
    if (Object.prototype.hasOwnProperty.call(byId, "session-" + stripped)) {
      return "session-" + stripped;
    }
    if (Object.prototype.hasOwnProperty.call(byId, stripped)) return stripped;
    const lower = stripped.toLowerCase();
    const keys = Object.keys(byId);
    const exactCi = keys.find((k) => stripSessionPrefix(k).toLowerCase() === lower);
    if (exactCi) return exactCi;
    if (options.requireFullUuid) return null;
    const minLen = options.minPrefixLength ?? 8;
    if (isHexPrefix(stripped, minLen)) {
      const matches = keys.filter((k) => stripSessionPrefix(k).toLowerCase().startsWith(lower));
      if (matches.length === 1) return matches[0];
    }
    return null;
  }
  function readLocationTarget(loc ) {
    if (!loc) return null;
    const params = new URLSearchParams(loc.search || "");
    const rawSession = params.get("session");
    const session = rawSession ? stripSessionPrefix(rawSession) : "";
    const rawWorkspace = params.get("workspace");
    const workspace = rawWorkspace ? rawWorkspace.trim() : "";
    const turn = parseStrictTurnHash(loc.hash);
    const seq = turn === null ? parseStrictSeqParam(params.get("seq")) : null;
    if (session !== "") {
      return { kind: "session", id: session, turn, seq };
    }
    if (workspace !== "") {
      return { kind: "workspace", id: workspace };
    }
    if (turn !== null) {
      return { kind: "turn", turn };
    }
    return null;
  }
  function parseReadOnlySchemeAlias(trimmed ) {
    if (/^conversation:\/\//i.test(trimmed)) {
      const rest = trimmed.replace(/^conversation:\/\//i, "").trim();
      const [pathPart, hashPart = ""] = rest.split("#", 2);
      const cleanSid = stripSessionPrefix(pathPart.replace(/\/.*$/, ""));
      const turn = parseStrictTurnHash(hashPart);
      if (cleanSid) {
        return { kind: "session", id: cleanSid, turn, seq: null };
      }
      if (turn !== null) {
        return { kind: "turn", turn };
      }
      return null;
    }
    if (/^dsh:\/\/open(?=[/?#]|$)/i.test(trimmed)) {
      const rest = trimmed.replace(/^dsh:\/\/open\/?/i, "").trim();
      const [beforeHash, hashPart = ""] = rest.split("#", 2);
      const queryStr = beforeHash.startsWith("?") ? beforeHash.slice(1) : "";
      const params = new URLSearchParams(queryStr);
      const rawSession = params.get("session");
      const cleanSid = rawSession ? stripSessionPrefix(rawSession) : "";
      if (!cleanSid) return null;
      const turn = parseStrictTurnHash(hashPart);
      const seq = turn === null ? parseStrictSeqParam(params.get("seq")) : null;
      return { kind: "session", id: cleanSid, turn, seq };
    }
    return null;
  }
  function classifyHref(
    href ,
    currentOrigin = null,
    currentPathname = "/",
  ) {
    if (!href) return null;
    const trimmed = href.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("#")) {
      const turn = parseStrictTurnHash(trimmed);
      return turn !== null ? { target: { kind: "turn", turn }, scope: "fragment" } : null;
    }
    const schemeTarget = parseReadOnlySchemeAlias(trimmed);
    if (schemeTarget) {
      return { target: schemeTarget, scope: "scheme" };
    }
    const base =
      currentOrigin && /^https?:\/\//i.test(currentOrigin)
        ? currentOrigin
        : "http://127.0.0.1:3080";
    try {
      const url = new URL(trimmed, base);
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      const trimPath = (p ) => (p === "/" ? "/" : p.replace(/\/+$/, "") || "/");
      const normPath = trimPath(currentPathname || "/");
      const urlPath = trimPath(url.pathname || "/");
      if (urlPath !== "/" && urlPath !== normPath) return null;
      const isSameOrigin = Boolean(currentOrigin && url.origin === currentOrigin);
      const scope = isSameOrigin
        ? "same-origin"
        : isLoopbackHostname(url.hostname)
          ? "loopback"
          : "cross-origin";
      const rawSession = url.searchParams.get("session");
      const session = rawSession ? stripSessionPrefix(rawSession) : "";
      const rawWorkspace = url.searchParams.get("workspace");
      const workspace = rawWorkspace ? rawWorkspace.trim() : "";
      const turn = parseStrictTurnHash(url.hash);
      const seq = turn === null ? parseStrictSeqParam(url.searchParams.get("seq")) : null;
      if (session !== "") {
        return {
          target: { kind: "session", id: session, turn, seq },
          scope,
        };
      }
      if (workspace !== "" && (scope === "same-origin" || scope === "loopback")) {
        return {
          target: { kind: "workspace", id: workspace },
          scope,
        };
      }
    } catch {
    }
    return null;
  }
  function formatAddressBarUrl(options ) {
    const { pathname, search, sessionId, turn, preserveSeq, preserveHash } = options;
    const params = new URLSearchParams(search || "");
    params.delete("session");
    params.delete("workspace");
    params.delete("seq");
    params.delete("new");
    params.delete("prompt");
    params.delete("turn");
    const cleanId = sessionId ? stripSessionPrefix(sessionId) : "";
    if (cleanId) {
      params.set("session", cleanId);
      if (
        (turn === null || turn === undefined) &&
        preserveSeq !== null &&
        preserveSeq !== undefined &&
        Number.isSafeInteger(preserveSeq) &&
        preserveSeq >= 0 ) {
        params.set("seq", String(preserveSeq));
      }
    }
    const query = params.toString();
    let hashPart = "";
    if (cleanId) {
      if (turn !== null && turn !== undefined && Number.isSafeInteger(turn) && turn >= 0) {
        hashPart = `#turn-${turn}`;
      } else if (preserveHash && /^#turn-\d+$/i.test(preserveHash)) {
        hashPart = preserveHash;
      }
    }
    return (pathname || "/") + (query === "" ? "" : `?${query}`) + hashPart;
  }
  function normalizePublicOrigin(
    raw ,
    defaultProtocol = "http:",
  ) {
    if (raw === null || raw === undefined) return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    if (/\s/.test(trimmed) || trimmed.startsWith("/")) return null;
    if (/^(?:javascript|data|vbscript|mailto|blob|file|about):/i.test(trimmed)) return null;
    let candidate = trimmed;
    if (/^https?:\/\//i.test(candidate)) {
    } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
      return null;
    } else if (/^[a-z][a-z0-9+.-]*:(?!\d+(?:[/?#]|$))/i.test(candidate)) {
      return null;
    } else {
      const proto = defaultProtocol === "https:" ? "https://" : "http://";
      candidate = proto + candidate;
    }
    try {
      const url = new URL(candidate);
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      if (!url.hostname || url.username || url.password) return null;
      const validHost =
        url.hostname === "localhost" ||
        /^\[[a-f0-9:]+\]$/i.test(url.hostname) ||
        /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i.test(
          url.hostname, );
      if (!validHost) return null;
      const cleanPath = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
      return url.origin + cleanPath;
    } catch {
      return null;
    }
  }
  function resolveEffectiveCopyFormat(
    preferred ,
    shiftKey = false,
  ) {
    const norm = preferred === "conversation" ? "conversation" : "http";
    if (!shiftKey) return norm;
    return norm === "conversation" ? "http" : "conversation";
  }
  function formatCopyUrl(
    loc ,
    sessionId ,
    turnNum = null,
    options = {},
  ) {
    const cleanSid = stripSessionPrefix(sessionId || "");
    const hashSuffix =
      turnNum !== null && Number.isSafeInteger(turnNum) && turnNum >= 0 ? `#turn-${turnNum}` : "";
    if (options.format === "conversation") {
      return `conversation://${cleanSid}${hashSuffix}`;
    }
    const customOrigin = normalizePublicOrigin(options.publicOrigin, loc?.protocol || "http:");
    if (customOrigin) {
      return `${customOrigin}/?session=${cleanSid}${hashSuffix}`;
    }
    if (loc?.origin && /^https?:\/\//i.test(loc.origin)) {
      const base = loc.origin.replace(/\/+$/, "");
      const rawPath = loc.pathname || "/";
      const cleanPath = rawPath === "/" ? "/" : `${rawPath.replace(/\/+$/, "")}/`;
      return `${base}${cleanPath}?session=${cleanSid}${hashSuffix}`;
    }
    return `dsh://open?session=${cleanSid}${hashSuffix}`;
  }

  // --- src/client/locales.ts ---
  const DICTIONARIES = {
    en: {
      settingsTitle: "Deep Links",
      originTitle: "Base URL",
      originDesc: "Host for copied links; blank uses current tab",
      originAutoSuffix: "auto",
      originClear: "Clear",
      formatTitle: "Link format",
      formatDesc: "Default on click; Shift+click flips",
      formatHttp: "HTTP URL",
      formatConv: "conversation://",
      trackTurnTitle: "Track turn in URL",
      trackTurnDesc: "Show #turn-N when scrolling up; clears at bottom",
      smoothTitle: "Smooth scroll",
      smoothDesc: "Animate nearby jumps in the same session",
      copyLink: "Copy link",
      copied: "Copied",
    },
    zh: {
      settingsTitle: "深链",
      originTitle: "基础 URL",
      originDesc: "复制链接时使用的域名；留空则使用当前标签页",
      originAutoSuffix: "自动",
      originClear: "清除",
      formatTitle: "链接格式",
      formatDesc: "单击默认格式；Shift+单击切换",
      formatHttp: "HTTP 链接",
      formatConv: "conversation://",
      trackTurnTitle: "在 URL 中追踪轮次",
      trackTurnDesc: "上翻时显示 #turn-N，回到底部时自动清除",
      smoothTitle: "平滑滚动",
      smoothDesc: "同会话近距跳转时使用平滑动画",
      copyLink: "复制链接",
      copied: "已复制",
    },
    ja: {
      settingsTitle: "ディープリンク",
      originTitle: "ベース URL",
      originDesc: "コピー時のホスト；空欄なら現在のタブを使用",
      originAutoSuffix: "自動",
      originClear: "クリア",
      formatTitle: "リンク形式",
      formatDesc: "クリックで標準形式；Shift+クリックで切替",
      formatHttp: "HTTP URL",
      formatConv: "conversation://",
      trackTurnTitle: "URL でターンを追跡",
      trackTurnDesc: "履歴を遡ると #turn-N を表示、最下部で消去",
      smoothTitle: "スムーズスクロール",
      smoothDesc: "同一セッション内の近距移動を滑らかに表示",
      copyLink: "リンクをコピー",
      copied: "コピーしました",
    },
    ru: {
      settingsTitle: "Прямые ссылки",
      originTitle: "Базовый URL",
      originDesc: "Хост для скопированных ссылок; пусто — текущая вкладка",
      originAutoSuffix: "авто",
      originClear: "Очистить",
      formatTitle: "Формат ссылки",
      formatDesc: "По клику; Shift+клик меняет формат",
      formatHttp: "HTTP URL",
      formatConv: "conversation://",
      trackTurnTitle: "Отслеживать ход в URL",
      trackTurnDesc: "Писать #turn-N при прокрутке вверх; очищается внизу",
      smoothTitle: "Плавная прокрутка",
      smoothDesc: "Анимировать близкие переходы в этом чате",
      copyLink: "Скопировать ссылку",
      copied: "Скопировано",
    },
  };
  function normalizeLocaleTag(raw ) {
    if (!raw || typeof raw !== "string") return "";
    const cleaned = raw.toLowerCase().trim();
    if (cleaned in DICTIONARIES) return cleaned;
    const base = cleaned.split(/[-_]/)[0] || "";
    return base in DICTIONARIES ? base : "";
  }
  function getOptionalLocaleService(ctx ) {
    if (!ctx) return undefined;
    if (typeof ctx.get === "function") {
      try {
        return ctx.get("locale");
      } catch {
        return undefined;
      }
    }
    try {
      return ctx.locale;
    } catch {
      return undefined;
    }
  }
  function resolveActiveLocale(ctx ) {
    try {
      const localeSvc = getOptionalLocaleService(ctx);
      const snap =
        localeSvc && typeof localeSvc.getSnapshot === "function"
          ? localeSvc.getSnapshot()
          : localeSvc;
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
      const localeSvc = getOptionalLocaleService(ctx);
      const sub = localeSvc?.subscribe;
      if (typeof sub !== "function") return undefined;
      return sub.call(localeSvc, () => {
        setLocale(resolveActiveLocale(ctx));
      });
    }, [ctx]);
    return (key ) => translateDeeplink(locale, key);
  }

  // --- src/client/styles.ts ---
  const DEEPLINK_CSS = [
    ".dshdl-config{display:flex;flex-direction:column;gap:10px}",
    ".dshdl-title{margin:0;color:var(--dsw-alias-label-primary,inherit);font-size:14px;font-weight:500;line-height:20px}",
    ".dshdl-card{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.22));border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.06));padding:2px 16px;box-sizing:border-box}",
    ".dshdl-row{display:flex;align-items:center;justify-content:space-between;gap:12px 16px;padding:12px 0}",
    ".dshdl-row-wrap{flex-wrap:wrap}",
    ".dshdl-row+.dshdl-row{border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.16))}",
    ".dshdl-text{display:flex;flex-direction:column;gap:2px;min-width:180px;flex:1 1 220px}",
    ".dshdl-row-title{color:var(--dsw-alias-label-primary,inherit);font-size:14px;line-height:20px}",
    ".dshdl-row-desc{color:var(--dsw-alias-label-tertiary,#8b9098);font-size:12px;line-height:18px}",
    ".dshdl-input-wrap{position:relative;display:flex;align-items:center;flex:0 1 250px;min-width:200px}",
    ".dshdl-input{width:100%;box-sizing:border-box;padding-right:28px}",
    ".dshdl-input.dshdl-invalid{border-color:var(--dsw-alias-state-error-primary,#e5534b)}",
    ".dshdl-clear{position:absolute;right:6px;width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#8b9098);cursor:pointer;padding:0}",
    ".dshdl-clear:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,inherit)}",
    ".dshdl-clear:focus-visible{outline:var(--dsw-focus-ring-width,1.5px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#679efe));outline-offset:1px}",
    ".dshdl-action-btn{width:calc(28px + var(--dsh-content-font-delta,0px));height:calc(28px + var(--dsh-content-font-delta,0px));display:inline-flex;align-items:center;justify-content:center;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-tertiary,#8b9098);cursor:pointer;padding:6px;margin:0}",
    ".dshdl-action-btn svg{width:calc(17px + var(--dsh-content-font-delta,0px));height:calc(17px + var(--dsh-content-font-delta,0px));flex:none}",
    ".dshdl-action-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-secondary,inherit)}",
    ".dshdl-action-btn:focus-visible{outline:var(--dsw-focus-ring-width,1.5px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#679efe));outline-offset:1px}",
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
  function readStorage(key ) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  function writeStorage(key , value ) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
    }
  }
  function readDefaultOriginProtocol() {
    const proto =
      (typeof window !== "undefined" && window.location?.protocol) ||
      (typeof location !== "undefined" && location.protocol) ||
      "";
    return proto === "http:" ? "http:" : "https:";
  }
  function readCurrentHttpOrigin() {
    const loc =
      typeof window !== "undefined" && window.location
        ? window.location
        : typeof location !== "undefined"
          ? location
          : null;
    if (loc?.origin && /^https?:\/\//i.test(loc.origin)) {
      return loc.origin.replace(/\/+$/, "");
    }
    return "https://dsh.lan";
  }
  function readFlag(key , fallback ) {
    const raw = readStorage(key);
    return raw === null ? fallback : raw !== "0" && raw !== "false";
  }
  function writeFlag(key , value ) {
    writeStorage(key, value ? "1" : "0");
  }
  function readTrackTurnPreference() {
    return readFlag(TRACK_TURN_KEY, true);
  }
  function readSmoothPreference(ctx ) {
    const raw = readStorage(SMOOTH_KEY);
    if (raw !== null) return raw !== "0" && raw !== "false";
    try {
      const smoothNav = ctx?.get?.("smoothNav");
      if (smoothNav && typeof smoothNav.isEnabled === "function") {
        return Boolean(smoothNav.isEnabled());
      }
    } catch {
    }
    return true;
  }
  function readCopyFormatPreference() {
    return readStorage(COPY_FORMAT_KEY) === "conversation" ? "conversation" : "http";
  }
  function readPublicOriginPreference() {
    return normalizePublicOrigin(readStorage(PUBLIC_ORIGIN_KEY), readDefaultOriginProtocol()) || "";
  }
  function createDeeplinkSettings(
    React ,
    pluginCtx ,
    primitives ,
    onTrackTurnChanged ,
  ) {
    const { Switch, SegmentedControl, Input, Tooltip, IconCloseOutlineRegular } = primitives;
    return function DeeplinkSettings() {
      const t = useDeeplinkLocale(React, pluginCtx);
      const [originDraft, setOriginDraft] = React.useState(() => readPublicOriginPreference());
      const [originInvalid, setOriginInvalid] = React.useState(false);
      const [copyFormat, setCopyFormat] = React.useState(
        () => readCopyFormatPreference() , );
      const [trackTurn, setTrackTurn] = React.useState(() => readTrackTurnPreference());
      const [smooth, setSmooth] = React.useState(() => readSmoothPreference(pluginCtx));
      const commitOrigin = (raw , normalizeDraft ) => {
        if (raw.trim() === "") {
          if (normalizeDraft && raw !== "") setOriginDraft("");
          setOriginInvalid(false);
          writeStorage(PUBLIC_ORIGIN_KEY, null);
          return;
        }
        const norm = normalizePublicOrigin(raw, readDefaultOriginProtocol());
        if (norm !== null) {
          if (normalizeDraft) setOriginDraft(norm);
          setOriginInvalid(false);
          writeStorage(PUBLIC_ORIGIN_KEY, norm);
        } else {
          setOriginInvalid(true);
        }
      };
      const handleOriginChange = (e ) => {
        const nextRaw = String(e?.target?.value ?? "");
        setOriginDraft(nextRaw);
        commitOrigin(nextRaw, false);
      };
      const handleOriginClear = () => {
        setOriginDraft("");
        setOriginInvalid(false);
        writeStorage(PUBLIC_ORIGIN_KEY, null);
      };
      const selectCopyFormat = (next ) => {
        const value = next === "conversation" ? "conversation" : "http";
        setCopyFormat(value);
        writeStorage(COPY_FORMAT_KEY, value);
      };
      const renderSwitchRow = (
        key ,
        title ,
        desc ,
        checked ,
        onChange , ) =>
        React.createElement(
          "div", { key, className: "dshdl-row" },
          React.createElement(
            "div", { className: "dshdl-text" },
            React.createElement("div", { className: "dshdl-row-title" }, title),
            React.createElement("div", { className: "dshdl-row-desc" }, desc), ),
          React.createElement(Switch, { checked, onChange, label: title }), );
      return React.createElement(
        "div", { className: "dshdl-config", "data-deeplink-settings": "true" },
        React.createElement("h3", { className: "dshdl-title" }, t("settingsTitle")),
        React.createElement(
          "div", { className: "dshdl-card" },
          React.createElement(
            "div", { key: "origin", className: "dshdl-row dshdl-row-wrap" },
            React.createElement(
              "div", { className: "dshdl-text" },
              React.createElement("div", { className: "dshdl-row-title" }, t("originTitle")),
              React.createElement("div", { className: "dshdl-row-desc" }, t("originDesc")), ),
            React.createElement(
              "div", { className: "dshdl-input-wrap" },
              React.createElement(Input, {
                type: "text",
                spellCheck: false,
                autoComplete: "off",
                "aria-label": t("originTitle"),
                "aria-invalid": originInvalid || undefined,
                className: "dshdl-input" + (originInvalid ? " dshdl-invalid" : ""),
                placeholder: `${readCurrentHttpOrigin()} (${t("originAutoSuffix")})`,
                value: originDraft,
                onChange: handleOriginChange,
                onBlur: () => commitOrigin(originDraft, true),
                onKeyDown: (e ) => {
                  if (e?.key === "Enter") e.currentTarget?.blur?.();
                },
              }),
              originDraft.length > 0
                ? React.createElement(
                    Tooltip, { label: t("originClear"), side: "bottom" },
                    React.createElement(
                      "button", {
                        type: "button",
                        className: "dshdl-clear",
                        "aria-label": t("originClear"),
                        onClick: handleOriginClear,
                      },
                      React.createElement(IconCloseOutlineRegular, { size: 12 }), ), )
                : null, ), ),
          React.createElement(
            "div", { key: "copyFormat", className: "dshdl-row dshdl-row-wrap" },
            React.createElement(
              "div", { className: "dshdl-text" },
              React.createElement("div", { className: "dshdl-row-title" }, t("formatTitle")),
              React.createElement("div", { className: "dshdl-row-desc" }, t("formatDesc")), ),
            React.createElement(SegmentedControl, {
              id: "dsh-deeplink-copy-format",
              value: copyFormat,
              label: t("formatTitle"),
              onChange: selectCopyFormat,
              options: [ { value: "http", label: t("formatHttp") }, { value: "conversation", label: t("formatConv") },
              ],
            }), ),
          renderSwitchRow("trackTurn", t("trackTurnTitle"), t("trackTurnDesc"), trackTurn, (next) => {
            setTrackTurn(next);
            writeFlag(TRACK_TURN_KEY, next);
            onTrackTurnChanged?.(next);
          }),
          renderSwitchRow("smooth", t("smoothTitle"), t("smoothDesc"), smooth, (next) => {
            setSmooth(next);
            writeFlag(SMOOTH_KEY, next);
          }), ), );
    };
  }

  // --- src/client/scroll.ts ---
  const NAV_INTERRUPT_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "PageUp",
    "PageDown",
    "Home",
    "End",
    " ",
  ]);
  function createScrollController(deps ) {
    let autoScrolling = false;
    let scrollGeneration = 0;
    let pollTimer = null;
    let settleTimer = null;
    let safetyTimer = null;
    let detachUserInterrupt = null;
    let cachedScroller = null;
    let pinnedTurn = null;
    let pinnedScrollTop = 0;
    const isScrollableEl = (el ) => {
      if (!el || el.isConnected === false) return false;
      if (
        typeof document !== "undefined" &&
        (el === document.documentElement || el === document.body) ) {
        return true;
      }
      if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
        try {
          const overflowY = window.getComputedStyle(el).overflowY;
          if (overflowY && overflowY !== "auto" && overflowY !== "scroll" && overflowY !== "overlay") {
            return false;
          }
        } catch {
        }
      }
      return true;
    };
    const findChatScroller = (seedEl ) => {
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
              "[data-chat-turn], [data-turn-tail], [data-turn-process], [data-conversation-session]", )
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
    const isChatScrollEvent = (event ) => {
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
      const onKeyDown = (e ) => {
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
        window.removeEventListener("wheel", onInterrupt, { capture: true } );
        window.removeEventListener("touchmove", onInterrupt, { capture: true } );
        window.removeEventListener("keydown", onKeyDown, { capture: true } );
      };
    };
    const resolveBinding = (cleanSid ) => {
      if (!cleanSid || typeof deps.sessions?.binding !== "function") return undefined;
      return (
        deps.sessions.binding("session-" + cleanSid) ||
        deps.sessions.binding(cleanSid) ||
        undefined );
    };
    const readTurnOutline = (cleanSid ) => {
      if (!cleanSid) return null;
      const outline = resolveBinding(cleanSid)?.session?.projections?.faceOf?.("turnOutline")?.getSnapshot?.();
      const list = outline?.turns || (Array.isArray(outline) ? outline : null);
      return Array.isArray(list) ? list : null;
    };
    const resolveAnchor = (
      cleanSid ,
      turnNum ,
      seqNum ,
      loadCompleted = false, ) => {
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
    const isDomShowingSession = (expectedCleanSid ) => {
      if (!expectedCleanSid || typeof document === "undefined") return true;
      const conv = document.querySelector?.("[data-conversation-session]");
      const domSid = conv?.getAttribute?.("data-conversation-session");
      if (domSid && stripSessionPrefix(domSid) !== expectedCleanSid) {
        return false;
      }
      return true;
    };
    const readCurrentScrollTop = () => {
      const scroller = findChatScroller();
      if (!scroller) return null;
      if (
        typeof document !== "undefined" &&
        (scroller === document.documentElement || scroller === document.body) ) {
        return typeof window !== "undefined" ? window.scrollY || 0 : 0;
      }
      return typeof scroller.scrollTop === "number" ? scroller.scrollTop : null;
    };
    const restoreScrollTop = (top ) => {
      if (!Number.isFinite(top) || top < 0) return;
      cancel();
      pinnedTurn = null;
      const scroller = findChatScroller();
      if (!scroller) return;
      if (
        typeof document !== "undefined" &&
        (scroller === document.documentElement || scroller === document.body) ) {
        window?.scrollTo?.({ top, behavior: "auto" });
      } else if (typeof scroller.scrollTo === "function") {
        scroller.scrollTo({ top, behavior: "auto" });
      } else {
        scroller.scrollTop = top;
      }
    };
    async function scrollToAnchor(
      turnNum ,
      seqNum ,
      explicitSid = null,
      switchingSession = false, ) {
      if (
        typeof document === "undefined" ||
        ((turnNum === null || turnNum < 0) && (seqNum === null || seqNum < 0)) ) {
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
      let lastRequestedLoadSeq = null;
      let resolved = resolveAnchor(targetSid, turnNum, seqNum, false);
      const triggerLoadThroughOnce = (loadSeq ) => {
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
            (err ) => {
              loadCompleted = true;
              console.warn("[dsh-deeplink] loadThrough failed:", err);
            }, );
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
          null );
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
      const computeScrollTarget = (targetEl ) => {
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
          (scrollEl.scrollHeight || 0) - (scrollEl.clientHeight || vh), );
        const desiredTop = maxScrollTop > 0 ? Math.min(rawDesired, maxScrollTop) : rawDesired;
        return { scrollEl, isWindow: false, currentTop, desiredTop, vh };
      };
      const positionOnce = (behavior ) => {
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
      const chooseBehavior = (targetEl ) => {
        if (switchingSession || didLoadThrough || prefersReduced || !readSmoothPreference(deps.ctx)) {
          return "auto";
        }
        const { currentTop, desiredTop, vh } = computeScrollTarget(targetEl);
        return Math.abs(desiredTop - currentTop) <= vh * 1.5 ? "smooth" : "auto";
      };
      const executeJump = () => {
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
          behavior === "smooth" ? 650 : 100, );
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
      let lastTargetTop = null;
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
    const readTailCleanTurn = () => {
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
      if (maxScrollTop <= 8 || maxScrollTop - currentTop <= 64) {
        pinnedTurn = null;
        return { atBottom: true, turn: null };
      }
      if (pinnedTurn !== null && Math.abs(currentTop - pinnedScrollTop) <= 32) {
        return { atBottom: false, turn: pinnedTurn };
      }
      pinnedTurn = null;
      const rect = scrollEl.getBoundingClientRect();
      const readingLine = rect.top + Math.min(96, clientHeight * 0.2);
      const chatRows = document.querySelectorAll?.("[data-chat-turn]") || [];
      let found = null;
      for (const row of chatRows ) {
        if (row.getBoundingClientRect().top > readingLine) break;
        const raw = row.dataset?.chatTurn ?? row.getAttribute?.("data-chat-turn");
        const parsed = Number(raw);
        if (Number.isSafeInteger(parsed) && parsed >= 0) found = parsed;
      }
      if (found !== null) return { atBottom: false, turn: found };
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

  // --- src/client/permalink.ts ---
  function createTurnPermalinkAction(React , deps ) {
    const { Tooltip, IconLinkOutlineRegular, IconCheckOutlineRegular, writeClipboard } =
      deps.primitives;
    return function TurnPermalinkAction(props ) {
      const t = useDeeplinkLocale(React, deps.ctx);
      const [copied, setCopied] = React.useState(false);
      const timerRef = React.useRef(null );
      React.useEffect(
        () => () => {
          if (timerRef.current !== null) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
          }
        },
        [], );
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
        const rawActive =
          props?.sessionId ||
          btn?.closest?.("[data-conversation-session]")?.getAttribute?.("data-conversation-session") ||
          btn?.closest?.("[data-sidebar-right-session]")?.getAttribute?.("data-sidebar-right-session") ||
          deps.getActiveSessionId() ||
          "";
        const currentSid = stripSessionPrefix(rawActive);
        if (!currentSid) return;
        const loc =
          typeof window !== "undefined" && window.location
            ? window.location
            : typeof location !== "undefined"
              ? location
              : null;
        const effectiveFormat = resolveEffectiveCopyFormat(
          readCopyFormatPreference(),
          Boolean(e?.shiftKey), );
        const urlText = formatCopyUrl(loc, currentSid, turnNum, {
          format: effectiveFormat,
          publicOrigin: readPublicOriginPreference(),
        });
        void writeClipboard(urlText).then((ok) => {
          if (!ok) return;
          setCopied(true);
          if (timerRef.current !== null) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            setCopied(false);
          }, 1500);
        });
      };
      const label = copied ? t("copied") : t("copyLink");
      return React.createElement(
        Tooltip, { label, side: "bottom" },
        React.createElement(
          "button", {
            type: "button",
            className: "dshdl-action-btn",
            "aria-label": label,
            onClick: onCopy,
          },
          copied
            ? React.createElement(IconCheckOutlineRegular, null)
            : React.createElement(IconLinkOutlineRegular, null), ), );
    };
  }

  // --- src/client/index.ts ---
  const React = require("react");
  const Primitives = require("@deepseek-ai/dsh-client-ui-primitives");
  const inject = ["slots", "sessions", "workspaces", "uiWorkspace"];
  function readCurrentLocationTarget() {
    if (typeof location === "undefined") return null;
    return readLocationTarget(location);
  }
  let previousStoredSessionRaw = null;
  let preseededValue = null;
  try {
    const earlyTarget = readCurrentLocationTarget();
    if (earlyTarget && earlyTarget.kind === "session" && isFullUuid(earlyTarget.id)) {
      previousStoredSessionRaw = localStorage.getItem(DSH_CURRENT_SESSION_KEY);
      const nextValue = JSON.stringify({ sessionId: "session-" + stripSessionPrefix(earlyTarget.id) });
      localStorage.setItem(DSH_CURRENT_SESSION_KEY, nextValue);
      preseededValue = nextValue;
    }
  } catch {
  }
  function rollbackPreseededStorage() {
    if (preseededValue === null) return null;
    const expected = preseededValue;
    preseededValue = null;
    try {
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
  function apply(ctx ) {
    const sessions = ctx.get("sessions");
    const workspaces = ctx.get("workspaces");
    const uiWorkspace = ctx.get("uiWorkspace");
    if (sessions === undefined || workspaces === undefined) return;
    const bootTarget = readCurrentLocationTarget();
    const getById = () => sessions?.list?.getSnapshot?.()?.byId || {};
    const isProvisionalBlank = (sid ) => {
      const clean = stripSessionPrefix(sid);
      const byId = getById();
      const entry = byId[sid] || byId["session-" + clean] || byId[clean];
      return entry?.blank === true;
    };
    const getActiveSessionId = () => {
      try {
        const byId = getById();
        for (const [key, entry] of Object.entries(byId)) {
          if ((entry?.retainedBy?.mainView ?? 0) > 0) {
            if (entry?.blank === true) return null;
            return stripSessionPrefix(String(entry?.id || key));
          }
        }
      } catch {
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
    const openSession = async (id ) => {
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
    const openWorkspace = async (workspaceId ) => {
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
          const sessionId = await connector.connectWorkspace(workspaceId);
          await openSession(sessionId);
          syncUrl(getActiveSessionId());
        } catch (err) {
          console.warn("[dsh-deeplink] connectWorkspace failed:", err);
          syncUrl(getActiveSessionId());
        }
      }
    };
    let settled = bootTarget === null;
    let bootInFlight = false;
    let popstatePendingSid = null;
    let popstatePendingBlank = false;
    let lastSyncedId = null;
    let lastSyncedUrl = null;
    let lastVisibleTurn = null;
    let pendingSeqForSession = null;
    const stampOutgoingScrollTop = () => {
      if (typeof history === "undefined" || typeof location === "undefined") return;
      const top = scrollCtrl.readCurrentScrollTop();
      if (top === null) return;
      try {
        const currentState =
          history.state && typeof history.state === "object" ? history.state : {};
        const href = (location.pathname || "/") + (location.search || "") + (location.hash || "");
        history.replaceState({ ...currentState, scrollTop: top }, "", href);
      } catch {
      }
    };
    const syncUrl = (currentId , opts = {}) => {
      if (typeof location === "undefined" || typeof history === "undefined") return;
      try {
        const resolvedRaw = currentId !== undefined ? currentId : getActiveSessionId();
        const cleanId = resolvedRaw ? stripSessionPrefix(resolvedRaw) : null;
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
    let scrollDebounceTimer = null;
    const updateVisibleTurn = () => {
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
    const onScroll = (event ) => {
      if (scrollCtrl.isAutoScrolling() || !readTrackTurnPreference()) return;
      if (!scrollCtrl.isChatScrollEvent(event)) return;
      if (scrollDebounceTimer !== null) clearTimeout(scrollDebounceTimer);
      scrollDebounceTimer = setTimeout(updateVisibleTurn, 150);
    };
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    }
    const onPopState = (event ) => {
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
    const verifyClassifiedLink = (
      classified , ) => {
      const { target, scope } = classified;
      if (target.kind === "turn") {
        return { kind: "turn", turn: target.turn };
      }
      if (target.kind === "workspace") {
        if (scope === "same-origin") {
          return { kind: "workspace", workspaceId: target.id };
        }
        const items = workspaces?.list?.getSnapshot?.()?.items;
        const exists = Boolean(items?.some?.((w ) => w.workspaceId === target.id));
        return exists ? { kind: "workspace", workspaceId: target.id } : null;
      }
      const resolved = resolveSessionId(target.id, getById(), {
        minPrefixLength: 8,
        requireFullUuid: scope === "cross-origin",
      });
      if (!resolved) {
        if (scope === "same-origin" || scope === "scheme") {
          console.warn(`[dsh-deeplink] session '${target.id}' not found in catalog`);
        }
        return null;
      }
      return { kind: "session", canonicalId: resolved, turn: target.turn, seq: target.seq };
    };
    const buildRebasedUrl = (
      verified , ) => {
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
    const findAnchorClassified = (e ) => {
      const anchor =
        e.target && typeof e.target.closest === "function" ? e.target.closest("a") : null;
      if (!anchor) return null;
      const href = anchor.getAttribute?.("href") || "";
      if (!href) return null;
      const origin = typeof window !== "undefined" ? window.location?.origin || null : null;
      const pathname = typeof window !== "undefined" ? window.location?.pathname || "/" : "/";
      return classifyHref(href, origin, pathname);
    };
    const onDocumentClick = (e ) => {
      if (e.defaultPrevented || e.shiftKey || e.altKey) return;
      const isModifierNewTab = e.button === 0 && (e.metaKey || e.ctrlKey);
      const isPlainLeftClick = e.button === 0 && !e.metaKey && !e.ctrlKey;
      if (!isPlainLeftClick && !isModifierNewTab) return;
      const classified = findAnchorClassified(e);
      if (!classified) return;
      const verified = verifyClassifiedLink(classified);
      if (!verified) {
        if (isPlainLeftClick && (classified.scope === "same-origin" || classified.scope === "scheme")) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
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
          false, );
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
                true, );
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
    const onDocumentAuxClick = (e ) => {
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
    const trySettleBoot = () => {
      if (settled || bootInFlight || !bootTarget) return;
      const sessionList = sessions.list.getSnapshot();
      const workspaceList = workspaces.list.getSnapshot();
      if (bootTarget.kind === "workspace") {
        if (workspaceList.phase !== "ready") return;
        const found = workspaceList.items?.some?.(
          (item ) => item.workspaceId === bootTarget.id, );
        if (!found) {
          console.warn(
            `[dsh-deeplink] workspace '${bootTarget.id}' not found; ignoring deep-link parameter`, );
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
          `[dsh-deeplink] session '${bootTarget.id}' not found; falling back to previous session`, );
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
        false, );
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
    const onCatalogChange = () => {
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
        ctx.slots.register( {
            name: "plugins.bundle.config",
            key: PACKAGE_NAME,
          },
          DeeplinkSettings, ), );
    }, "dsh-deeplink: bundle config slot");
    const TurnPermalinkAction = createTurnPermalinkAction(React, {
      ctx,
      getActiveSessionId,
      primitives: Primitives,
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
          document.removeEventListener("auxclick", onDocumentAuxClick, true);
        }
        if (scrollDebounceTimer !== null) {
          clearTimeout(scrollDebounceTimer);
          scrollDebounceTimer = null;
        }
        scrollCtrl.cancel();
      },
      "dsh-deeplink: subscriptions and DOM listeners", );
  }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
