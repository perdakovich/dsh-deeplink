/**
 * dsh-deeplink host half: registers a minimal (~38-token) system-prompt hint
 * teaching the canonical stock-DSH-safe HTTP deep-link format (`?session=<id>`
 * with `#turn-<N>` or `&seq=<N>`). Zero runtime dependencies.
 */
import { normalizePublicOrigin } from "./shared/url.ts";

export const name = "dsh-deeplink";

export const inject = ["systemPrompt", "webServer"];

export interface DeeplinkHostConfig {
  readonly prompt?: boolean;
  readonly baseUrl?: string;
}

export function deeplinkPrompt(baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return [
    `When citing a session in context (from session_search, session_trace, or quotes), link it as [Label](${cleanBase}/?session=<id>) with optional #turn-<N> or &seq=<N> (never conversation://, which Markdown strips).`,
    `Never invent session IDs.`,
  ].join("\n");
}

export function apply(ctx: any, config: DeeplinkHostConfig = {}): void {
  if (config?.prompt === false) return;

  const port = ctx.webServer?.port ?? ctx.get?.("webServer")?.port;
  const configuredBase = normalizePublicOrigin(config?.baseUrl, "http:") || null;
  const rawBase =
    configuredBase ??
    (port !== undefined && port !== null ? `http://127.0.0.1:${String(port)}` : null);
  if (!rawBase) return;

  const webSurfaceOrder =
    typeof ctx.systemPrompt?.getSectionOrder === "function"
      ? ctx.systemPrompt.getSectionOrder("WEB_SURFACE")
      : 10100;
  const order = (Number.isFinite(webSurfaceOrder) ? webSurfaceOrder : 10100) + 10;

  ctx.effect(
    () =>
      ctx.systemPrompt.section({
        name: "plugin:dsh-deeplink",
        order,
        text: deeplinkPrompt(rawBase),
        interpolate: false,
        retirement: "The deep-link instructions no longer apply.",
      }),
    "dsh-deeplink: prompt section",
  );
}
