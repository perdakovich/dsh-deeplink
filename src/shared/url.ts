export const PACKAGE_NAME = "dsh-deeplink";

export const TRACK_TURN_KEY = "dsh-deeplink.trackTurn";
export const SMOOTH_KEY = "dsh-deeplink.smooth";
export const PUBLIC_ORIGIN_KEY = "dsh-deeplink.publicOrigin";
export const COPY_FORMAT_KEY = "dsh-deeplink.copyFormat";
export const DSH_CURRENT_SESSION_KEY = "dsh.sessions.current";

export type CopyLinkFormat = "http" | "conversation";

export interface FormatCopyUrlOptions {
  readonly format?: CopyLinkFormat;
  readonly publicOrigin?: string | null;
}

export type RouteTarget =
  | {
      readonly kind: "session";
      readonly id: string;
      readonly turn: number | null;
      readonly seq: number | null;
    }
  | {
      readonly kind: "workspace";
      readonly id: string;
    }
  | {
      readonly kind: "turn";
      readonly turn: number;
    };

export type LinkOriginScope =
  | "same-origin"
  | "loopback"
  | "cross-origin"
  | "scheme"
  | "fragment";

export interface ClassifiedLink {
  readonly target: RouteTarget;
  readonly scope: LinkOriginScope;
}

export interface LocationLike {
  readonly origin?: string;
  readonly protocol?: string;
  readonly pathname?: string;
  readonly search?: string;
  readonly hash?: string;
}

export interface FormatAddressBarOptions {
  readonly pathname: string;
  readonly search: string;
  readonly sessionId: string | null;
  readonly turn?: number | null | undefined;
  readonly preserveSeq?: number | null | undefined;
  readonly preserveHash?: string | null | undefined;
}

export interface TurnOutlineEntryLike {
  readonly turn: number;
  readonly seq: number;
}

export interface ResolveSessionOptions {
  readonly minPrefixLength?: number;
  readonly requireFullUuid?: boolean;
}

export function stripSessionPrefix(id: string): string {
  return id.trim().replace(/^session-/i, "");
}

export function isFullUuid(value: string): boolean {
  return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
    stripSessionPrefix(value),
  );
}

export function isHexPrefix(value: string, minLength = 8): boolean {
  const stripped = stripSessionPrefix(value);
  return stripped.length >= minLength && /^[a-f0-9]+(?:-[a-f0-9]+)*$/i.test(stripped);
}

export function isLoopbackHostname(hostname: string | null | undefined): boolean {
  if (!hostname) return false;
  const h = hostname.toLowerCase();
  return h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
}

export function parseStrictTurnHash(hash: string | null | undefined): number | null {
  if (!hash) return null;
  const match = hash.trim().match(/^#?turn-(\d+)$/i);
  if (!match || !match[1]) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function parseStrictSeqParam(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function resolveTurnForSeq(
  turns: ReadonlyArray<TurnOutlineEntryLike> | null | undefined,
  targetSeq: number,
  loadCompleted = false,
): { readonly turn: number | null; readonly loadSeq: number } {
  if (!turns || turns.length === 0) {
    return { turn: null, loadSeq: targetSeq };
  }
  if (typeof turns[0]?.seq === "number" && targetSeq < turns[0].seq) {
    if (!loadCompleted) {
      return { turn: null, loadSeq: targetSeq };
    }
    return { turn: turns[0].turn, loadSeq: turns[0].seq };
  }
  let matched: TurnOutlineEntryLike | null = null;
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
  rawId: string | null | undefined,
  byId: Record<string, unknown> | null | undefined,
  options: ResolveSessionOptions = {},
): string | null {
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

export function readLocationTarget(loc: LocationLike | null | undefined): RouteTarget | null {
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
function parseReadOnlySchemeAlias(trimmed: string): RouteTarget | null {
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
  href: string | null | undefined,
  currentOrigin: string | null = null,
  currentPathname = "/",
): ClassifiedLink | null {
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

    const trimPath = (p: string) => (p === "/" ? "/" : p.replace(/\/+$/, "") || "/");
    const normPath = trimPath(currentPathname || "/");
    const urlPath = trimPath(url.pathname || "/");
    if (urlPath !== "/" && urlPath !== normPath) return null;

    const isSameOrigin = Boolean(currentOrigin && url.origin === currentOrigin);
    const scope: LinkOriginScope = isSameOrigin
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

export function formatAddressBarUrl(options: FormatAddressBarOptions): string {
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
  raw: string | null | undefined,
  defaultProtocol = "http:",
): string | null {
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
  preferred: CopyLinkFormat,
  shiftKey = false,
): CopyLinkFormat {
  const norm: CopyLinkFormat = preferred === "conversation" ? "conversation" : "http";
  if (!shiftKey) return norm;
  return norm === "conversation" ? "http" : "conversation";
}

export function formatCopyUrl(
  loc: LocationLike | null | undefined,
  sessionId: string,
  turnNum: number | null = null,
  options: FormatCopyUrlOptions = {},
): string {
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
