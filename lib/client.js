// dsh-deeplink browser half — hand-written client bundle (no build step).
// Registers through the DSH module-loader protocol; the loader materializes
// this factory once and calls apply() when the injected services exist.
//
// Deep links (read from the page URL):
//   ?session=<id>    open that conversation in this page.
//   ?workspace=<id>  connect that project in this page.
// The GUI's markdown renderer marks these http links target=_blank, so a
// click opens a fresh tab; this plugin then switches THAT tab to the target.
// session wins when both params are present.
//
// Persistent link: after the deep-link switch settles (or when there is no
// deep-link param at all), the address bar follows the current conversation.
// Every change of the current session rewrites the URL to `?session=<id>`
// (or drops the params when no session is current) via history.replaceState —
// no history pollution, no reload.
//
// Two independent toggles (设置 → 插件 → 插件配置):
//   jump   — process ?session= / ?workspace= deep links on load (default on)
//   follow — keep the address bar following the current session (default on)
// Both persist in localStorage; follow is read on every sync so it takes
// effect immediately, jump is read once per page load.
window.__ModuleLoader__.load({
  id: '@dsh-community/dsh-deeplink',
  factory: (require) => {
    const React = require('react');
    const inject = ['slots', 'sessions', 'workspaces'];

    const JUMP_KEY = 'dsh-deeplink.jump';
    const FOLLOW_KEY = 'dsh-deeplink.follow';
    const SMOOTH_KEY = 'dsh-deeplink.smooth';

    function readFlag(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        if (raw === null) return fallback;
        return raw !== '0' && raw !== 'false';
      } catch { return fallback; }
    }

    function writeFlag(key, value) {
      try { localStorage.setItem(key, value ? '1' : '0'); } catch { /* storage unavailable */ }
    }

    // Inject CSS styles for settings card and turn highlight glow.
    if (typeof document !== 'undefined'
      && document.querySelector('style[data-plugin-css="@dsh-community/dsh-deeplink"]') === null) {
      const style = document.createElement('style');
      style.dataset.plugin = '@dsh-community/dsh-deeplink';
      style.dataset.pluginCss = '@dsh-community/dsh-deeplink';
      style.textContent = [
        '.dshdl-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px 0}',
        '.dshdl-text{display:flex;flex-direction:column;gap:2px;min-width:0}',
        '.dshdl-row-title{color:var(--dsw-alias-label-primary);font-size:14px;line-height:20px}',
        '.dshdl-row-desc{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}',
        '.dshdl-chevron{font-size:16px;line-height:1;display:inline-block}',
        '.dshdl-switch{position:relative;flex:none;width:40px;height:22px;border:0;border-radius:11px;background:var(--dsw-alias-interactive-bg-hover);cursor:pointer;padding:0;transition:background .15s ease}',
        '.dshdl-switch.dshdl-on{background:var(--dsw-alias-state-business-primary)}',
        '.dshdl-knob{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s ease}',
        '.dshdl-switch.dshdl-on .dshdl-knob{left:20px}',
      ].join('\n');
      document.head.appendChild(style);
    }

    // One-shot deep-link target from URL (supports ?session=<uuid>#turn-<N> and #conversation://<uuid>#turn-<N>).
    function readTarget() {
      if (typeof location === 'undefined') return null;
      const params = new URLSearchParams(location.search);
      const rawSession = params.get('session');
      const session = rawSession ? rawSession.replace(/^session-/, '') : null;
      const workspace = params.get('workspace');

      let targetTurn = null;
      if (location.hash) {
        const turnMatch = location.hash.match(/turn[-=_]?(\d+)/i) || location.hash.match(/#(\d+)$/);
        if (turnMatch && turnMatch[1]) {
          targetTurn = parseInt(turnMatch[1], 10);
        }
      }

      if (session !== null && session !== '') return { kind: 'session', id: session, turn: targetTurn };
      if (workspace !== null && workspace !== '') return { kind: 'workspace', id: workspace, turn: targetTurn };
      if (location.hash) {
        const m = location.hash.match(/(?:conversation:\/\/|session=)([a-f0-9\-]+)/i);
        if (m && m[1]) return { kind: 'session', id: m[1].replace(/^session-/, ''), turn: targetTurn };
      }
      return null;
    }

    function apply(ctx) {
      const jumpEnabled = readFlag(JUMP_KEY, true);
      const target = jumpEnabled ? readTarget() : null;

      const sessions = ctx.get('sessions');
      const workspaces = ctx.get('workspaces');
      if (sessions === undefined || workspaces === undefined) return;

      const resolveInternalId = (id) => {
        if (!id) return null;
        const list = sessions.list.getSnapshot();
        if (list.byId[id]) return id;
        if (list.byId['session-' + id]) return 'session-' + id;
        const stripped = id.replace(/^session-/, '');
        if (list.byId[stripped]) return stripped;
        return null;
      };

      // ---- Turn navigation: autonomous session.loadThrough(seq) & data-chat-turn scroll ----
      let autoScrolling = false;

      async function scrollToTurn(turnNum, explicitSid = null) {
        if (typeof document === 'undefined' || !turnNum) return;

        const targetSid = explicitSid || sessions.list.getSnapshot().current;

        // 1. Is the turn already in the DOM?
        let el = document.querySelector(`[data-chat-turn="${turnNum}"]`) ||
                 document.querySelector(`[data-turn-process="${turnNum}"]`) ||
                 document.querySelector(`[data-turn-tail="${turnNum}"]`) ||
                 document.querySelector(`#turn-${turnNum}`);

        // 2. If not yet in DOM, use DSH core session.loadThrough(seq) via turnOutline
        if (!el && targetSid) {
          try {
            const binding = sessions.binding(targetSid);
            const session = binding?.session;
            if (session && typeof session.loadThrough === 'function') {
              const outlineFace = session.projections?.faceOf('turnOutline');
              const outline = outlineFace?.getSnapshot();
              const turnsList = outline?.turns || (Array.isArray(outline) ? outline : null);
              const targetEntry = turnsList?.find(entry => entry.turn === turnNum);

              if (targetEntry?.seq !== undefined) {
                autoScrolling = true;
                await session.loadThrough(targetEntry.seq);
              }
            }
          } catch (err) {
            console.warn('[dsh-deeplink] loadThrough failed for turn:', turnNum, err);
          }
        }

        // 3. Scroll to the mounted turn element (adaptive: smooth if smooth-stream plugin / CSS active, else instant matching native DSH)
        const attemptScroll = () => {
          const targetEl = document.querySelector(`[data-chat-turn="${turnNum}"]`) ||
                           document.querySelector(`[data-turn-process="${turnNum}"]`) ||
                           document.querySelector(`[data-turn-tail="${turnNum}"]`) ||
                           document.querySelector(`#turn-${turnNum}`);

          if (targetEl) {
            autoScrolling = true;
            const container = targetEl.closest('.EvIC1a_flowItem') || targetEl;
            const scrollEl = document.querySelector('[data-conversation-scroll]') ||
                             document.querySelector('.EvIC1a_scroll') ||
                             document.documentElement;

            const prefersReduced = typeof window !== 'undefined'
              && window.matchMedia
              && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

            const isSmooth = !prefersReduced && (
              readFlag(SMOOTH_KEY, false) ||
              (typeof document !== 'undefined' && document.body.classList.contains('dsh-smooth-nav')) ||
              (typeof getComputedStyle === 'function' && (
                getComputedStyle(scrollEl).scrollBehavior === 'smooth' ||
                getComputedStyle(document.documentElement).scrollBehavior === 'smooth'
              ))
            );

            const scrollBehavior = isSmooth ? 'smooth' : 'auto';

            if (typeof scrollEl.scrollTo === 'function') {
              const diff = container.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top;
              scrollEl.scrollTo({
                top: scrollEl.scrollTop + diff - 24,
                behavior: scrollBehavior,
              });
            } else {
              container.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
            }
            setTimeout(() => { autoScrolling = false; }, 800);
            return true;
          }

          return false;
        };

        if (!attemptScroll()) {
          let attempts = 0;
          const timer = setInterval(() => {
            attempts++;
            if (attemptScroll() || attempts > 10) {
              clearInterval(timer);
            }
          }, 150);
        }
      }

      // ---- persistent link: address bar follows current session & supports back/forward ----
      let navigatingViaPopstate = false;
      let lastSyncedId = null;
      let lastSyncedUrl = null;

      const syncUrl = (currentId, forcePush = false, turnNum = null) => {
        if (!readFlag(FOLLOW_KEY, true)) return;
        try {
          const params = new URLSearchParams(location.search);
          params.delete('session');
          params.delete('workspace');
          params.delete('new');
          const cleanId = currentId !== undefined ? currentId.replace(/^session-/, '') : undefined;
          if (cleanId !== undefined) params.set('session', cleanId);
          const query = params.toString();

          let hashPart = '';
          if (turnNum !== null && turnNum !== undefined) {
            hashPart = `#turn-${turnNum}`;
          } else if (location.hash && /turn[-=_]?\d+/i.test(location.hash)) {
            hashPart = location.hash;
          }

          const next = location.pathname + (query === '' ? '' : `?${query}`) + hashPart;
          if (next === lastSyncedUrl) return;

          const isNav = forcePush || (!navigatingViaPopstate && lastSyncedId !== null && cleanId !== undefined && cleanId !== lastSyncedId);
          lastSyncedUrl = next;
          lastSyncedId = cleanId;

          if (isNav) {
            history.pushState({ sessionId: cleanId, turn: turnNum }, '', next);
          } else {
            history.replaceState({ sessionId: cleanId, turn: turnNum }, '', next);
          }
        } catch { /* same-origin only */ }
      };

      // ---- Discourse-style Auto-hash tracking (autonomous data-chat-turn hit-testing) ----
      let scrollDebounceTimer = null;
      let lastVisibleTurn = null;

      const getActiveTurnFromDom = () => {
        // 1. DSH canonical reading line hit-test on [data-chat-turn] rows
        const scrollEl = document.querySelector('[data-conversation-scroll]') ||
                         document.querySelector('.EvIC1a_scroll') ||
                         document.documentElement;
        if (scrollEl) {
          const rect = scrollEl.getBoundingClientRect();
          const readingLine = rect.top + Math.min(96, scrollEl.clientHeight * 0.2);
          let found = null;
          for (const row of document.querySelectorAll('[data-chat-turn]')) {
            if (row.getBoundingClientRect().top > readingLine) break;
            const t = Number(row.dataset.chatTurn);
            if (Number.isSafeInteger(t)) found = t;
          }
          if (found !== null) return found;
        }

        // 2. Centroid fallback across visible elements ([data-chat-turn], [data-turn-tail], [data-turn-process])
        const turnElements = document.querySelectorAll('[data-chat-turn], [data-turn-tail], [data-turn-process]');
        const viewportCenter = window.innerHeight / 2;
        let closestTurn = null;
        let closestDist = Infinity;
        for (const el of turnElements) {
          const elRect = el.getBoundingClientRect();
          if (elRect.top <= window.innerHeight && elRect.bottom >= 0) {
            const dist = Math.abs((elRect.top + elRect.bottom) / 2 - viewportCenter);
            if (dist < closestDist) {
              closestDist = dist;
              const rawTurn = el.getAttribute('data-turn-tail') || el.getAttribute('data-turn-process');
              if (rawTurn) closestTurn = parseInt(rawTurn, 10);
            }
          }
        }
        return closestTurn;
      };

      const updateVisibleTurn = () => {
        if (autoScrolling) return;
        const currentTurn = getActiveTurnFromDom();
        if (currentTurn !== null && currentTurn !== lastVisibleTurn) {
          lastVisibleTurn = currentTurn;
          if (readFlag(FOLLOW_KEY, true)) {
            const currentUrl = new URL(location.href);
            currentUrl.hash = `turn-${currentTurn}`;
            history.replaceState(history.state, '', currentUrl.toString());
          }
        }
      };

      const onScroll = () => {
        if (scrollDebounceTimer) clearTimeout(scrollDebounceTimer);
        scrollDebounceTimer = setTimeout(updateVisibleTurn, 150);
      };
      window.addEventListener('scroll', onScroll, { passive: true, capture: true });

      // ---- browser Back/Forward (popstate) navigation ----
      const onPopState = () => {
        const t = readTarget();
        if (t && t.kind === 'session') {
          const current = sessions.list.getSnapshot().current;
          const targetInternal = resolveInternalId(t.id);
          if (targetInternal && targetInternal !== current) {
            navigatingViaPopstate = true;
            try {
              sessions.open(targetInternal);
            } finally {
              setTimeout(() => { navigatingViaPopstate = false; }, 150);
            }
          }
          if (t.turn !== null) {
            scrollToTurn(t.turn);
          }
        }
      };
      window.addEventListener('popstate', onPopState);

      // ---- click interceptor: conversation:// links & smooth Turn Rail jumps ----
      const onDocumentClick = (e) => {
        const anchor = e.target && typeof e.target.closest === 'function' ? e.target.closest('a') : null;
        if (anchor) {
          const href = anchor.getAttribute('href') || '';
          if (href.startsWith('conversation://')) {
            e.preventDefault();
            e.stopPropagation();

            const urlPart = href.replace(/^conversation:\/\//, '').trim();
            let targetSid = urlPart;
            let targetTurn = null;

            if (urlPart.includes('#')) {
              const [sidPart, hashPart] = urlPart.split('#');
              targetSid = sidPart.replace(/\/.*$/, '').trim();
              const tm = hashPart.match(/turn[-=_]?(\d+)/i) || hashPart.match(/(\d+)/);
              if (tm && tm[1]) targetTurn = parseInt(tm[1], 10);
            } else {
              targetSid = targetSid.replace(/\/.*$/, '').trim();
            }

            const actualSid = resolveInternalId(targetSid) || targetSid;
            const currentSid = sessions.list.getSnapshot().current;

            if (actualSid) {
              if (actualSid !== currentSid) {
                sessions.open(actualSid);
                syncUrl(actualSid, true, targetTurn);
              }
              if (targetTurn !== null) {
                scrollToTurn(targetTurn, actualSid);
              }
            }
          }
        }
      };
      document.addEventListener('click', onDocumentClick, true);

      // ---- one-shot deep-link switch; URL following starts once settled ----
      let settled = target === null;

      const onSessionList = () => {
        if (settled) {
          syncUrl(sessions.list.getSnapshot().current);
          return;
        }
        if (target.kind !== 'session') return;
        const sessionList = sessions.list.getSnapshot();
        if (sessionList.phase !== 'ready') return;
        const actualId = resolveInternalId(target.id);
        if (!actualId) {
          console.warn(`[dsh-deeplink] 会话 '${target.id}' 不在会话列表中，忽略深链参数`);
          settled = true;
          syncUrl(sessionList.current);
          return;
        }
        settled = true;
        sessions.open(actualId);
        syncUrl(actualId, false, target.turn);
        if (target.turn !== null) {
          scrollToTurn(target.turn);
        }
      };

      const onWorkspaceList = () => {
        if (settled || target.kind !== 'workspace') return;
        const workspaceList = workspaces.list.getSnapshot();
        if (workspaceList.phase !== 'ready') return;
        const workspace = workspaceList.items.find(item => item.workspaceId === target.id);
        if (workspace === undefined) {
          console.warn(`[dsh-deeplink] 工程 '${target.id}' 不在工程列表中，忽略深链参数`);
          settled = true;
          syncUrl(sessions.list.getSnapshot().current);
          return;
        }
        settled = true;
        workspaces.connectWorkspace(target.id).then(sessionId => {
          sessions.open(sessionId);
          syncUrl(sessions.list.getSnapshot().current);
        }).catch(err => {
          console.warn('[dsh-deeplink] 连接工程失败:', err);
          syncUrl(sessions.list.getSnapshot().current);
        });
      };

      const offSessions = sessions.list.subscribe(onSessionList);
      const offWorkspaces = workspaces.list.subscribe(onWorkspaceList);
      onSessionList();
      onWorkspaceList();
      ctx.effect(() => () => {
        offSessions();
        offWorkspaces();
        window.removeEventListener('popstate', onPopState);
        window.removeEventListener('scroll', onScroll, { capture: true });
        document.removeEventListener('click', onDocumentClick, true);
        if (scrollDebounceTimer) clearTimeout(scrollDebounceTimer);
      }, 'dsh-deeplink: list subscriptions and listeners');

      // ---- Settings card inside 插件配置 (Plugins → 插件配置) ----
      // The configurable-plugins tab dispatches `settings.plugin.item` keyed by
      // the namespace it edits; our host half registers the 'dsh-deeplink'
      // namespace (see lib/index.js), so this card renders next to 终端 /
      // Agent 循环 / 网页搜索.
      ctx.slots.inject('settings.plugin.item', () => ctx.slots.register({
        name: 'settings.plugin.item',
        key: 'dsh-deeplink',
      }, DeeplinkSettings));
    }

    // Configurable-plugins card: same structure and classes as the official
    // PluginCard (li.YyYd_a_card → header → body). Disclosure is local state;
    // the two toggles read/write localStorage directly (no save button).
    function DeeplinkSettings() {
      const [open, setOpen] = React.useState(false);
      const [jump, setJump] = React.useState(() => readFlag(JUMP_KEY, true));
      const [follow, setFollow] = React.useState(() => readFlag(FOLLOW_KEY, true));
      const [smooth, setSmooth] = React.useState(() => readFlag(SMOOTH_KEY, false));

      const toggleJump = () => {
        const next = !jump;
        setJump(next);
        writeFlag(JUMP_KEY, next);
      };
      const toggleFollow = () => {
        const next = !follow;
        setFollow(next);
        writeFlag(FOLLOW_KEY, next);
      };
      const toggleSmooth = () => {
        const next = !smooth;
        setSmooth(next);
        writeFlag(SMOOTH_KEY, next);
      };

      const row = (title, desc, checked, onToggle) =>
        React.createElement('div', { className: 'dshdl-row' },
          React.createElement('div', { className: 'dshdl-text' },
            React.createElement('div', { className: 'dshdl-row-title' }, title),
            React.createElement('div', { className: 'dshdl-row-desc' }, desc)),
          React.createElement('button', {
            type: 'button',
            role: 'switch',
            'aria-checked': checked,
            className: 'dshdl-switch' + (checked ? ' dshdl-on' : ''),
            onClick: onToggle,
          }, React.createElement('span', { className: 'dshdl-knob' })));

      return React.createElement('li', {
        className: 'YyYd_a_card' + (open ? ' YyYd_a_cardOpen' : ''),
      },
        React.createElement('button', {
          type: 'button',
          className: 'YyYd_a_header',
          'aria-expanded': open,
          onClick: () => setOpen(!open),
        },
          React.createElement('span', { className: 'YyYd_a_headText' },
            React.createElement('span', { className: 'YyYd_a_name' }, '深链'),
            React.createElement('span', { className: 'YyYd_a_description' },
              '控制 URL 参数（?session= / ?workspace=）跳转与地址栏跟随')),
          React.createElement('span', {
            className: 'YyYd_a_chevron dshdl-chevron' + (open ? ' YyYd_a_chevronOpen' : ''),
            'aria-hidden': 'true',
          }, '⌄')),
        open ? React.createElement('div', { className: 'YyYd_a_body' },
          row('跳转到指定对话', '读取 ?session= / ?workspace= 参数并打开对应会话或工程（页面加载时生效）', jump, toggleJump),
          row('地址栏跟随', '切换会话时用 replaceState 把地址栏更新为当前会话的链接', follow, toggleFollow),
          row('平滑跳转 (Smooth jump)', '根据链接或历史跳转到指定轮次时启用平滑滑动（默认关闭，保持 DSH 原生即时跳转）', smooth, toggleSmooth),
        ) : null);
    }

    return { apply, inject };
  },
});
