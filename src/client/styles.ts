import { PACKAGE_NAME } from "../shared/url.ts";

export const DEEPLINK_CSS = [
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
  // Assistant action button — mirrors @deepseek-ai/dsh-client-ui-chat MessageIconActions (clock="end") via semantic tokens
  ".dshdl-action-btn{width:calc(28px + var(--dsh-content-font-delta,0px));height:calc(28px + var(--dsh-content-font-delta,0px));display:inline-flex;align-items:center;justify-content:center;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-tertiary,#8b9098);cursor:pointer;padding:6px;margin:0}",
  ".dshdl-action-btn svg{width:calc(17px + var(--dsh-content-font-delta,0px));height:calc(17px + var(--dsh-content-font-delta,0px));flex:none}",
  ".dshdl-action-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-secondary,inherit)}",
  ".dshdl-action-btn:focus-visible{outline:var(--dsw-focus-ring-width,1.5px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#679efe));outline-offset:1px}",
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
