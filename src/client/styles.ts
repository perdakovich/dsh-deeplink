import { PACKAGE_NAME } from "../shared/url.ts";

export const DEEPLINK_CSS = [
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

export function mountDeeplinkStyles(): () => void {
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
