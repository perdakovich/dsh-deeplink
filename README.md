# dsh-deeplink

url routing, `#turn-N` anchors, and `conversation://` permalinks for DeepSeek Harness

bookmark any chat, link directly to a turn, jump across sessions in-place

## features

* **deep links:** open any conversation or workspace directly via `?session=<id>` or `?workspace=<id>`
* **turn anchors:** jump straight to `#turn-<n>` — pages older history via `session.loadThrough` and glides once virtualized rows settle
* **live address bar:** tracks your active session and reading position (`#turn-<n>`) as you scroll, clearing cleanly on new session
* **in-place `conversation://` routing:** intercepts `conversation://<id>#turn-<n>` and same-origin links without spawning duplicate tabs
* **hashlet prefixes:** resolves 8-char session prefixes (`conversation://cff15814#turn-3`) alongside full uuids
* **one-click permalinks:** adds a link button on assistant replies to copy `[Title · Turn N](conversation://<hashlet>#turn-<N>)`
* **auto-unarchive:** restores archived sessions automatically when opened from a deep link
* **browser history:** back / forward jumps cleanly across visited sessions and turns
* **model-aware:** injects a lightweight system-prompt hint so the agent can cite other sessions and turns with clickable links
* **dsh-native & multilingual:** blends with dark/light `--dsw-*` tokens // `en // zh // ja // ru` auto-detected

## links

| format | behavior |
|---|---|
| `?session=<id>` | open conversation (full uuid or `>=6`-char hex prefix) |
| `?session=<id>#turn-<n>` | open conversation and scroll to turn `n` |
| `?workspace=<id>` | open workspace's reusable blank or latest session |
| `conversation://<id>#turn-<n>` | switch conversation and jump to turn `n` in-place |

## install

```bash
dsh plugin --profile web add github:perdakovich/dsh-deeplink
```

restart `dsh web` and refresh the page.

## settings

open **plugins → dsh-deeplink** to toggle independently (stored per browser in `localStorage`):

* **jump** (`dsh-deeplink.jump`) // handle `?session=`, `?workspace=`, and `#turn-N` on load (default: on)
* **follow** (`dsh-deeplink.follow`) // sync address bar with active session and visible turn (default: on)
* **smooth** (`dsh-deeplink.smooth`) // smooth glide vs instant jump on turn navigation (default: on, honors `prefers-reduced-motion`)

## license

MIT © qyw233, PERDUN PERDAKOVICH
