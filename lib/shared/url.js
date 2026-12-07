// Generated from src/shared/url.ts by build.js — do not edit directly.
export const PACKAGE_NAME = "dsh-deeplink";

export const TRACK_TURN_KEY = "dsh-deeplink.trackTurn";
export const SMOOTH_KEY = "dsh-deeplink.smooth";
export const PUBLIC_ORIGIN_KEY = "dsh-deeplink.publicOrigin";
export const COPY_FORMAT_KEY = "dsh-deeplink.copyFormat";
export const DSH_CURRENT_SESSION_KEY = "dsh.sessions.current";

export function stripSessionPrefix(id        )         {
  return id.trim().replace(/^session-/i, "");
}

export function isFullUuid(value        )          {
  return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
    stripSessionPrefix(value),
  );
}

export function isHexPrefix(value        , minLength = 8)          {
  const stripped = stripSessionPrefix(value);
  return stripped.length >= minLength && /^[a-f0-9]+(?:-[a-f0-9]+)*$/i.test(stripped);
}

export function isLoopbackHostname(hostname                           )          {
  if (!hostname) return false;
  const h = hostname.toLowerCase();
  return h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
}

export function parseStrictTurnHash(hash                           )                {
  if (!hash) return null;
  const match = hash.trim().match(/^#?turn-(\d+)$/i);
  if (!match || !match[1]) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function parseStrictSeqParam(raw                           )                {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function resolveTurnForSeq(
  turns                                                        ,
  targetSeq        ,
  loadCompleted = false,
)                                                             {
  if (!turns || turns.length === 0) {
    return { turn: null, loadSeq: targetSeq };
  }
  if (typeof turns[0]?.seq === "number" && targetSeq < turns[0].seq) {
    if (!loadCompleted) {
      return { turn: null, loadSeq: targetSeq };
    }
    return { turn: turns[0].turn, loadSeq: turns[0].seq };
  }
  let matched                              = null;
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

export function resolveSessionId(
  rawId                           ,
  byId                                            ,
  options                        = {},
)                {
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

export function readLocationTarget(loc                                 )                     {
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

// String-parsed read-only aliases for conversation:// and dsh://open (immune to WebView non-special URL bugs)
function parseReadOnlySchemeAlias(trimmed        )                     {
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

export function classifyHref(
  href                           ,
  currentOrigin                = null,
  currentPathname = "/",
)                        {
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

    const trimPath = (p        ) => (p === "/" ? "/" : p.replace(/\/+$/, "") || "/");
    const normPath = trimPath(currentPathname || "/");
    const urlPath = trimPath(url.pathname || "/");
    if (urlPath !== "/" && urlPath !== normPath) return null;

    const isSameOrigin = Boolean(currentOrigin && url.origin === currentOrigin);
    const scope                  = isSameOrigin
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
    // invalid or non-HTTP URL
  }

  return null;
}

export function formatAddressBarUrl(options                         )         {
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
      preserveSeq >= 0
    ) {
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

export function normalizePublicOrigin(
  raw                           ,
  defaultProtocol = "http:",
)                {
  if (raw === null || raw === undefined) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/\s/.test(trimmed) || trimmed.startsWith("/")) return null;
  if (/^(?:javascript|data|vbscript|mailto|blob|file|about):/i.test(trimmed)) return null;

  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    // already http(s)://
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
        url.hostname,
      );
    if (!validHost) return null;
    const cleanPath = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
    return url.origin + cleanPath;
  } catch {
    return null;
  }
}

export function resolveEffectiveCopyFormat(
  preferred                ,
  shiftKey = false,
)                 {
  const norm                 = preferred === "conversation" ? "conversation" : "http";
  if (!shiftKey) return norm;
  return norm === "conversation" ? "http" : "conversation";
}

export function formatCopyUrl(
  loc                                 ,
  sessionId        ,
  turnNum                = null,
  options                       = {},
)         {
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
