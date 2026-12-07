import {
  COPY_FORMAT_KEY,
  PUBLIC_ORIGIN_KEY,
  SMOOTH_KEY,
  TRACK_TURN_KEY,
  normalizePublicOrigin,
  type CopyLinkFormat,
} from "../shared/url.ts";
import { useDeeplinkLocale } from "./locales.ts";

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage unavailable
  }
}

function readDefaultOriginProtocol(): string {
  const proto =
    (typeof window !== "undefined" && window.location?.protocol) ||
    (typeof location !== "undefined" && location.protocol) ||
    "";
  return proto === "http:" ? "http:" : "https:";
}

function readCurrentHttpOrigin(): string {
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

function readFlag(key: string, fallback: boolean): boolean {
  const raw = readStorage(key);
  return raw === null ? fallback : raw !== "0" && raw !== "false";
}

function writeFlag(key: string, value: boolean): void {
  writeStorage(key, value ? "1" : "0");
}

export function readTrackTurnPreference(): boolean {
  return readFlag(TRACK_TURN_KEY, true);
}

export function readSmoothPreference(ctx?: any): boolean {
  const raw = readStorage(SMOOTH_KEY);
  if (raw !== null) return raw !== "0" && raw !== "false";
  try {
    const smoothNav = ctx?.get?.("smoothNav");
    if (smoothNav && typeof smoothNav.isEnabled === "function") {
      return Boolean(smoothNav.isEnabled());
    }
  } catch {
    // ignore optional sibling probe
  }
  return true;
}

export function readCopyFormatPreference(): CopyLinkFormat {
  return readStorage(COPY_FORMAT_KEY) === "conversation" ? "conversation" : "http";
}

export function readPublicOriginPreference(): string {
  return normalizePublicOrigin(readStorage(PUBLIC_ORIGIN_KEY), readDefaultOriginProtocol()) || "";
}

export interface SettingsPrimitives {
  readonly Switch: any;
  readonly SegmentedControl: any;
  readonly Input: any;
  readonly Tooltip: any;
  readonly IconCloseOutlineRegular: any;
}

export function createDeeplinkSettings(
  React: any,
  pluginCtx: any,
  primitives: SettingsPrimitives,
  onTrackTurnChanged?: (enabled: boolean) => void,
) {
  const { Switch, SegmentedControl, Input, Tooltip, IconCloseOutlineRegular } = primitives;

  return function DeeplinkSettings() {
    const t = useDeeplinkLocale(React, pluginCtx);
    const [originDraft, setOriginDraft] = React.useState(() => readPublicOriginPreference());
    const [originInvalid, setOriginInvalid] = React.useState(false);
    const [copyFormat, setCopyFormat] = React.useState(
      () => readCopyFormatPreference() as CopyLinkFormat,
    );
    const [trackTurn, setTrackTurn] = React.useState(() => readTrackTurnPreference());
    const [smooth, setSmooth] = React.useState(() => readSmoothPreference(pluginCtx));

    const commitOrigin = (raw: string, normalizeDraft: boolean) => {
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

    const handleOriginChange = (e: any) => {
      const nextRaw = String(e?.target?.value ?? "");
      setOriginDraft(nextRaw);
      commitOrigin(nextRaw, false);
    };

    const handleOriginClear = () => {
      setOriginDraft("");
      setOriginInvalid(false);
      writeStorage(PUBLIC_ORIGIN_KEY, null);
    };

    const selectCopyFormat = (next: CopyLinkFormat) => {
      const value: CopyLinkFormat = next === "conversation" ? "conversation" : "http";
      setCopyFormat(value);
      writeStorage(COPY_FORMAT_KEY, value);
    };

    const renderSwitchRow = (
      key: string,
      title: string,
      desc: string,
      checked: boolean,
      onChange: (next: boolean) => void,
    ) =>
      React.createElement(
        "div",
        { key, className: "dshdl-row" },
        React.createElement(
          "div",
          { className: "dshdl-text" },
          React.createElement("div", { className: "dshdl-row-title" }, title),
          React.createElement("div", { className: "dshdl-row-desc" }, desc),
        ),
        React.createElement(Switch, { checked, onChange, label: title }),
      );

    return React.createElement(
      "div",
      { className: "dshdl-config", "data-deeplink-settings": "true" },
      React.createElement("h3", { className: "dshdl-title" }, t("settingsTitle")),
      React.createElement(
        "div",
        { className: "dshdl-card" },
        React.createElement(
          "div",
          { key: "origin", className: "dshdl-row dshdl-row-wrap" },
          React.createElement(
            "div",
            { className: "dshdl-text" },
            React.createElement("div", { className: "dshdl-row-title" }, t("originTitle")),
            React.createElement("div", { className: "dshdl-row-desc" }, t("originDesc")),
          ),
          React.createElement(
            "div",
            { className: "dshdl-input-wrap" },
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
              onKeyDown: (e: any) => {
                if (e?.key === "Enter") e.currentTarget?.blur?.();
              },
            }),
            originDraft.length > 0
              ? React.createElement(
                  Tooltip,
                  { label: t("originClear"), side: "bottom" },
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "dshdl-clear",
                      "aria-label": t("originClear"),
                      onClick: handleOriginClear,
                    },
                    React.createElement(IconCloseOutlineRegular, { size: 12 }),
                  ),
                )
              : null,
          ),
        ),
        React.createElement(
          "div",
          { key: "copyFormat", className: "dshdl-row dshdl-row-wrap" },
          React.createElement(
            "div",
            { className: "dshdl-text" },
            React.createElement("div", { className: "dshdl-row-title" }, t("formatTitle")),
            React.createElement("div", { className: "dshdl-row-desc" }, t("formatDesc")),
          ),
          React.createElement(SegmentedControl, {
            id: "dsh-deeplink-copy-format",
            value: copyFormat,
            label: t("formatTitle"),
            onChange: selectCopyFormat,
            options: [
              { value: "http", label: t("formatHttp") },
              { value: "conversation", label: t("formatConv") },
            ],
          }),
        ),
        renderSwitchRow("trackTurn", t("trackTurnTitle"), t("trackTurnDesc"), trackTurn, (next) => {
          setTrackTurn(next);
          writeFlag(TRACK_TURN_KEY, next);
          onTrackTurnChanged?.(next);
        }),
        renderSwitchRow("smooth", t("smoothTitle"), t("smoothDesc"), smooth, (next) => {
          setSmooth(next);
          writeFlag(SMOOTH_KEY, next);
        }),
      ),
    );
  };
}
