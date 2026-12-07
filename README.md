# dsh-deeplink

url routing, `#turn-N` / `&seq=N` anchors, and turn permalinks for DeepSeek Harness

bookmark any chat, link straight to a turn or search hit, jump across sessions in-place

## features

* **canonical web urls, zero core patches:** emits clean `<origin>/?session=<uuid>#turn-<n>` links that pass stock dsh markdown sanitization, work in browsers and notes, and route **in-place** inside dsh without spawning duplicate tabs
* **catalog-verified cross-origin routing:** verifies cross-origin / changed-port / tailscale / lan links against live `sessions.list` before intercepting — never hijacks local dev servers (`localhost:3000/?session=debug`), and rebases `Cmd/Ctrl+click` & middle-click to your active origin
* **turn & event anchors:** jumps to `#turn-<n>` or `&seq=<n>` (from `session_search` / `session_event_search`), paging history via `session.loadThrough` and resolving event `seq` through `turnOutline`
* **tail-clean address bar:** keeps `?session=<uuid>` synced, tracks `#turn-<n>` while reading up-thread, and clears `#turn-<n>` automatically at the live bottom so bookmarks and `Cmd+R` stay clean
* **one-click turn link (`click` / `shift+click`):** copies a plain full-uuid `http(s)` url or `conversation://<uuid>#turn-<n>` (`shift+click` copies the alternate format; `dsh://open` fallback on desktop electron, `<textarea>` fallback on plain-http lan)
* **browser history & auto-unarchive:** restores archived sessions on jump, preserves `New Chat` and prior `scrollTop` across back / forward
* **minimal host prompt (~38 tokens):** teaches one stock-safe link format for `session_search` / `session_trace` citations (configurable via `prompt` and `baseUrl` in `cordis.patch.yml`)
* **dsh-native & multilingual:** `--dsw-*` theme tokens // `en // zh // ja // ru` auto-detected

## links

| format | behavior |
|---|---|
| `?session=<uuid>` | open conversation (full uuid or unambiguous `>=8`-char hex prefix) |
| `?session=<uuid>#turn-<n>` | open conversation and jump to turn `n` |
| `?session=<uuid>&seq=<n>` | page through event `seq`, resolve its turn, and canonicalize to `#turn-<n>` |
| `?workspace=<id>` | open workspace's reusable blank or latest session |
| `conversation://<id>` · `dsh://open?session=<id>` | accepted in-app & optional copy format (stock dsh markdown `sanitizeUrl` strips `conversation://`) |

## install

```bash
dsh plugin --profile web add github:perdakovich/dsh-deeplink
```

restart `dsh web` and refresh the page.

## settings

open **plugins → dsh-deeplink** to configure browser preferences (`localStorage`):

* **base url** (`dsh-deeplink.publicOrigin`) // fixed host (e.g. `https://dsh.lan`) for copied `http(s)` links so tabs opened via `127.0.0.1` or lan ips emit one consistent origin (default: blank = current tab)
* **link format** (`dsh-deeplink.copyFormat`) // choose `http` url or `conversation://` on click (`shift+click` flips; default: `http`)
* **track turn in url** (`dsh-deeplink.trackTurn`) // show `#turn-N` when scrolled up, clearing at the live bottom (`?session=` always stays synced; default: on)
* **smooth scroll** (`dsh-deeplink.smooth`) // animate nearby same-session jumps; cross-session and `loadThrough` jumps stay instant (default: on, honors `prefers-reduced-motion` and `dsh-smooth-nav`)

optional host config in `cordis.patch.yml`:

```yaml
- id: dsh-deeplink
  name: dsh-deeplink
  config:
    prompt: true # set false to omit the system-prompt hint
    # baseUrl: https://dsh.example.ts.net
```

## license

MIT © qyw233, PERDUN PERDAKOVICH
