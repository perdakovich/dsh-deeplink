import {
  formatCopyUrl,
  resolveEffectiveCopyFormat,
  stripSessionPrefix,
} from "../shared/url.ts";
import { useDeeplinkLocale } from "./locales.ts";
import {
  readCopyFormatPreference,
  readPublicOriginPreference,
} from "./settings.ts";

export interface PermalinkDeps {
  readonly ctx: any;
  readonly getActiveSessionId: () => string | null;
  readonly primitives: {
    readonly Tooltip: any;
    readonly IconLinkOutlineRegular: any;
    readonly IconCheckOutlineRegular: any;
    readonly writeClipboard: (text: string) => Promise<boolean>;
  };
}

export function createTurnPermalinkAction(React: any, deps: PermalinkDeps) {
  const { Tooltip, IconLinkOutlineRegular, IconCheckOutlineRegular, writeClipboard } =
    deps.primitives;

  return function TurnPermalinkAction(props?: any) {
    const t = useDeeplinkLocale(React, deps.ctx);
    const [copied, setCopied] = React.useState(false);
    const timerRef = React.useRef(null as ReturnType<typeof setTimeout> | null);

    React.useEffect(
      () => () => {
        if (timerRef.current !== null) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      },
      [],
    );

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
        Boolean(e?.shiftKey),
      );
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
      Tooltip,
      { label, side: "bottom" },
      React.createElement(
        "button",
        {
          type: "button",
          className: "dshdl-action-btn",
          "aria-label": label,
          onClick: onCopy,
        },
        copied
          ? React.createElement(IconCheckOutlineRegular, null)
          : React.createElement(IconLinkOutlineRegular, null),
      ),
    );
  };
}
