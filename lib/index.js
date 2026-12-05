// Generated from src/index.ts by build.js — do not edit directly.
/**
 * dsh-deeplink host half: registers the model-visible deep-link prompt section
 * so the agent knows this Web GUI supports `conversation://`, `?session=`,
 * `?workspace=`, and `#turn-N` deep links.
 *
 * Zero runtime dependencies; browser toggles live per-client in `localStorage`
 * and render on `plugins.bundle.config`.
 */
export const name = "dsh-deeplink";

export const inject = ["systemPrompt", "webServer"];

export function deeplinkPrompt(webUrl        )         {
  return [
    `A deep-link plugin is active in this Web GUI (${webUrl}). When your reply refers to another conversation, a specific turn, or another workspace, include a clickable link so the user can jump there in one click:`,
    `- [Title](conversation://<sessionId>) or [Title · Turn N](conversation://<sessionId>#turn-<N>) — primary in-app link: switches conversation and scrolls to turn N in-place without opening a new tab (full UUIDs and >=8-char hex prefixes both work).`,
    `- ${webUrl}/?session=<sessionId> (optional #turn-<N>) — browser URL for a conversation or turn.`,
    `- ${webUrl}/?workspace=<workspaceId> — opens that workspace's blank or latest conversation.`,
    `To discover real IDs, use the session_query tool when available, or read $DSH_HOME/storages/workspace.json (keys of tables.workspaces are workspace IDs; each record's sessionIds lists its session IDs). Only link IDs that actually exist; never invent one.`,
  ].join("\n");
}

export function apply(ctx     )       {
  const port = ctx.webServer?.port ?? ctx.get?.("webServer")?.port;
  if (port === undefined || port === null) return;

  const webUrl = `http://127.0.0.1:${String(port)}`;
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
        text: deeplinkPrompt(webUrl),
        interpolate: false,
        retirement: "The deep-link instructions no longer apply.",
      }),
    "dsh-deeplink: prompt section",
  );
}
