export const PACKAGE_NAME = "dsh-deeplink";

export const JUMP_KEY = "dsh-deeplink.jump";
export const FOLLOW_KEY = "dsh-deeplink.follow";
export const SMOOTH_KEY = "dsh-deeplink.smooth";
export const DSH_CURRENT_SESSION_KEY = "dsh.sessions.current";

export type DeepLinkTarget =
  | { readonly kind: "session"; readonly id: string; readonly turn: number | null }
  | { readonly kind: "workspace"; readonly id: string; readonly turn: number | null }
  | { readonly kind: "turn"; readonly turn: number };

export type InChatLinkTarget =
  | { readonly kind: "session"; readonly sessionId: string; readonly turn: number | null }
  | { readonly kind: "workspace"; readonly workspaceId: string; readonly turn: number | null }
  | { readonly kind: "turn"; readonly turn: number };

export interface LocationLike {
  readonly pathname?: string;
  readonly search?: string;
  readonly hash?: string;
}

export interface FormatDeepLinkOptions {
  readonly pathname: string;
  readonly search: string;
  readonly sessionId: string | null;
  readonly turn?: number | null | undefined;
  readonly preserveHash?: string | null | undefined;
}

export function stripSessionPrefix(id: string): string {
  return id.trim().replace(/^session-/i, "");
}

export function isFullUuid(value: string): boolean {
  return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
    stripSessionPrefix(value),
  );
}

export function parseTurnNumber(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const match = raw.match(/turn[-=_]?(\d+)/i) || raw.match(/^#?(\d+)$/);
  if (!match || !match[1]) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function readTargetFromLocation(loc: LocationLike | null | undefined): DeepLinkTarget | null {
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

export function resolveSessionId(
  rawId: string | null | undefined,
  byId: Record<string, unknown> | null | undefined,
): string | null {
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

  // Case-insensitive exact or >=6-char hex Gritzko hashlet prefix resolution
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

export function parseInChatLink(
  href: string | null | undefined,
  currentOrigin: string | null = null,
  currentPathname = "/",
): InChatLinkTarget | null {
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
      // external or non-URL href
    }
  }

  return null;
}

export function formatDeepLinkUrl(options: FormatDeepLinkOptions): string {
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

export function sanitizePermalinkLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\[/g, "(")
    .replace(/\]/g, ")")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function formatTurnPermalink(
  sessionId: string,
  turnNum: number | null,
  rawTitle: string | null = null,
): string {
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
