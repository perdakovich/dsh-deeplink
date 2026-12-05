import { FOLLOW_KEY, JUMP_KEY, SMOOTH_KEY } from "../shared/url.ts";
import { useDeeplinkLocale } from "./locales.ts";

export function readFlag(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw !== "0" && raw !== "false";
  } catch {
    return fallback;
  }
}

export function writeFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {
    // storage unavailable
  }
}

export function readSmoothPreference(): boolean {
  return readFlag(SMOOTH_KEY, true);
}

export function createDeeplinkSettings(React: any, pluginCtx: any) {
  return function DeeplinkSettings() {
    const t = useDeeplinkLocale(React, pluginCtx);
    const [jump, setJump] = React.useState(() => readFlag(JUMP_KEY, true));
    const [follow, setFollow] = React.useState(() => readFlag(FOLLOW_KEY, true));
    const [smooth, setSmooth] = React.useState(() => readSmoothPreference());

    const toggle = (
      current: boolean,
      setter: (next: boolean) => void,
      storageKey: string,
    ) => () => {
      const next = !current;
      setter(next);
      writeFlag(storageKey, next);
    };

    const renderRow = (
      key: string,
      title: string,
      desc: string,
      checked: boolean,
      onToggle: () => void,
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
        React.createElement(
          "button",
          {
            type: "button",
            role: "switch",
            "aria-label": title,
            "aria-checked": checked,
            className: "dshdl-switch" + (checked ? " dshdl-on" : ""),
            onClick: onToggle,
          },
          React.createElement("span", { className: "dshdl-knob" }),
        ),
      );

    return React.createElement(
      "div",
      { className: "dshdl-config", "data-deeplink-settings": "true" },
      React.createElement(
        "div",
        { className: "dshdl-head" },
        React.createElement("h3", { className: "dshdl-title" }, t("settingsTitle")),
        React.createElement("div", { className: "dshdl-subtitle" }, t("settingsDesc")),
      ),
      React.createElement(
        "div",
        { className: "dshdl-card" },
        renderRow("jump", t("jumpTitle"), t("jumpDesc"), jump, toggle(jump, setJump, JUMP_KEY)),
        renderRow(
          "follow",
          t("followTitle"),
          t("followDesc"),
          follow,
          toggle(follow, setFollow, FOLLOW_KEY),
        ),
        renderRow(
          "smooth",
          t("smoothTitle"),
          t("smoothDesc"),
          smooth,
          toggle(smooth, setSmooth, SMOOTH_KEY),
        ),
      ),
    );
  };
}
