import { formatTurnPermalink, stripSessionPrefix } from "../shared/url.ts";
import { useDeeplinkLocale } from "./locales.ts";

export interface PermalinkDeps {
  readonly ctx: any;
  readonly sessions: any;
  readonly getActiveSessionId: () => string | null;
}

export async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to textarea copy on insecure HTTP origins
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

export function createTurnPermalinkAction(React: any, deps: PermalinkDeps) {
  return function TurnPermalinkAction() {
    const t = useDeeplinkLocale(React, deps.ctx);
    const [copied, setCopied] = React.useState(false);
    const timerRef = React.useRef(null as ReturnType<typeof setTimeout> | null);

    React.useEffect(() => {
      return () => {
        if (timerRef.current !== null) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      };
    }, []);

    const onCopy = (e: any) => {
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
      "button",
      {
        type: "button",
        className: "dshdl-action-btn" + (copied ? " dshdl-copied" : ""),
        title: label,
        "aria-label": label,
        onClick: onCopy,
      },
      copied
        ? React.createElement(
            "svg",
            { width: 14, height: 14, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true" },
            React.createElement("path", {
              d: "M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0z",
            }),
          )
        : React.createElement(
            "svg",
            { width: 14, height: 14, viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": "true" },
            React.createElement("path", {
              d: "M7.775 3.275a.75.75 0 0 0 1.06 1.06l1.25-1.25a2 2 0 1 1 2.83 2.83l-2.5 2.5a2 2 0 0 1-2.83 0 .75.75 0 0 0-1.06 1.06 3.5 3.5 0 0 0 4.95 0l2.5-2.5a3.5 3.5 0 0 0-4.95-4.95l-1.25 1.25zm-.65 9.45a.75.75 0 0 0-1.06-1.06l-1.25 1.25a2 2 0 0 1-2.83-2.83l2.5-2.5a2 2 0 0 1 2.83 0 .75.75 0 0 0 1.06-1.06 3.5 3.5 0 0 0-4.95 0l-2.5 2.5a3.5 3.5 0 0 0 4.95 4.95l1.25-1.25z",
            }),
          ),
    );
  };
}
