// dsh-deeplink browser half — resilient deep-link and history routing.
// Registers through the DSH module-loader protocol; the loader materializes
// this factory once and calls apply() when the injected services exist.

window.__ModuleLoader__.load({
  id: '@dsh-community/dsh-deeplink',
  factory: (require) => {
    const React = require('react');
    const inject = ['slots', 'sessions', 'workspaces', 'uiWorkspace'];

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

    // Turn-jump scroll mode — exactly two modes:
    //   smooth (default) | instant
    // The explicit plugin-settings toggle always rules; unset means smooth.
    // Deliberately NOT coupled to dsh-smooth-nav: that plugin governs its own
    // surfaces (turn rail / bottom button); the turn-link jump mode is owned here.
    function readSmoothPreference(ctx) {
      try {
        const raw = localStorage.getItem(SMOOTH_KEY);
        if (raw !== null) {
          return raw !== '0' && raw !== 'false';
        }
      } catch { /* storage unavailable */ }
      return true;
    }

    // One-shot deep-link target from URL (supports ?session=<uuid>#turn-<N> and #conversation://<uuid>#turn-<N>).
    function readTarget() {
      if (typeof location === 'undefined') return null;
      const params = new URLSearchParams(location.search || '');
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

    // Pre-seed localStorage before uiWorkspace.restoreSelection reads it
    try {
      const earlyTarget = readTarget();
      if (earlyTarget && earlyTarget.kind === 'session' && readFlag(JUMP_KEY, true)) {
        const stripped = earlyTarget.id.replace(/^session-/, '');
        localStorage.setItem('dsh.sessions.current', JSON.stringify({ sessionId: 'session-' + stripped }));
      }
    } catch { /* storage unavailable */ }

    function apply(ctx) {
      const jumpEnabled = readFlag(JUMP_KEY, true);
      const target = jumpEnabled ? readTarget() : null;

      if (target && target.kind === 'session') {
        try {
          const stripped = target.id.replace(/^session-/, '');
          localStorage.setItem('dsh.sessions.current', JSON.stringify({ sessionId: 'session-' + stripped }));
        } catch { /* storage unavailable */ }
      }

      const sessions = ctx.get('sessions');
      const workspaces = ctx.get('workspaces');
      const uiWorkspace = ctx.get('uiWorkspace');
      if (sessions === undefined || workspaces === undefined) return;

      const resolveInternalId = (id) => {
        if (!id) return null;
        const list = sessions.list.getSnapshot();
        if (list.byId[id]) return id;
        if (list.byId['session-' + id]) return 'session-' + id;
        const stripped = id.replace(/^session-/, '');
        if (list.byId[stripped]) return stripped;
        if (list.byId['session-' + stripped]) return 'session-' + stripped;

        // Gritzko Hashlet prefix resolution (e.g. "cff15814" -> full UUID):
        if (stripped.length >= 6) {
          const keys = Object.keys(list.byId);
          const match = keys.find(k => k.replace(/^session-/, '').startsWith(stripped));
          if (match) return match;
        }
        // Fallback for valid full UUID: default to session- prefixed ID
        if (/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(stripped)) {
          return 'session-' + stripped;
        }
        return id;
      };

      const getCurrentSessionId = () => {
        if (uiWorkspace && uiWorkspace.selection) {
          try {
            const sid = uiWorkspace.selection.getSnapshot()?.sessionId;
            if (sid) return sid.replace(/^session-/, '');
          } catch {}
        }
        if (typeof document !== 'undefined') {
          const conv = document.querySelector('[data-conversation-session]');
          const sid = conv?.getAttribute('data-conversation-session');
          if (sid) return sid.replace(/^session-/, '');
          const right = document.querySelector('[data-sidebar-right-session]');
          const sidRight = right?.getAttribute('data-sidebar-right-session');
          if (sidRight) return sidRight.replace(/^session-/, '');
        }
        const snap = sessions?.list?.getSnapshot?.();
        const cur = snap?.current;
        return cur ? String(cur).replace(/^session-/, '') : null;
      };

      const openSession = (id) => {
        if (!id) return;
        const canonicalId = resolveInternalId(id) || id;
        const wsSnap = workspaces?.list?.getSnapshot?.();
        const isArchived = wsSnap?.archivedSessionIds?.includes?.(canonicalId);
        if (isArchived && uiWorkspace && typeof uiWorkspace.unarchiveSession === 'function') {
          uiWorkspace.unarchiveSession(canonicalId).then(() => {
            if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
              uiWorkspace.openSession(canonicalId);
            }
          }).catch((err) => {
            console.warn('[dsh-deeplink] unarchive before open failed:', err);
            if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
              uiWorkspace.openSession(canonicalId);
            }
          });
          return;
        }
        if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
          try {
            uiWorkspace.openSession(canonicalId);
            return;
          } catch (err) {
            console.warn('[dsh-deeplink] uiWorkspace.openSession failed:', err);
          }
        }
        if (sessions && typeof sessions.open === 'function') {
          try {
            sessions.open(canonicalId);
            return;
          } catch (err) {
            console.warn('[dsh-deeplink] sessions.open failed:', err);
          }
        }
      };

      const openWorkspace = (workspaceId) => {
        if (!workspaceId) return;
        if (uiWorkspace && typeof uiWorkspace.openWorkspace === 'function') {
          return uiWorkspace.openWorkspace(workspaceId).catch(err => {
            console.warn('[dsh-deeplink] uiWorkspace.openWorkspace failed:', err);
            syncUrl(getCurrentSessionId());
          });
        }
        if (uiWorkspace && typeof uiWorkspace.connectWorkspace === 'function') {
          return uiWorkspace.connectWorkspace(workspaceId).then(sessionId => {
            openSession(sessionId);
            syncUrl(getCurrentSessionId());
          }).catch(err => {
            console.warn('[dsh-deeplink] uiWorkspace.connectWorkspace failed:', err);
            syncUrl(getCurrentSessionId());
          });
        }
        if (workspaces && typeof workspaces.connectWorkspace === 'function') {
          return workspaces.connectWorkspace(workspaceId).then(sessionId => {
            openSession(sessionId);
            syncUrl(getCurrentSessionId());
          }).catch(err => {
            console.warn('[dsh-deeplink] workspaces.connectWorkspace failed:', err);
            syncUrl(getCurrentSessionId());
          });
        }
      };

      // ---- Scoped timers & autoScrolling state guard ----
      let autoScrolling = false;
      let activeScrollTimer = null;
      let autoScrollResetTimer = null;

      const clearScrollTimers = () => {
        if (activeScrollTimer !== null) {
          // holds either a wait-interval or a verify-timeout; clear both kinds
          clearInterval(activeScrollTimer);
          clearTimeout(activeScrollTimer);
          activeScrollTimer = null;
        }
        if (autoScrollResetTimer !== null) {
          clearTimeout(autoScrollResetTimer);
          autoScrollResetTimer = null;
        }
        autoScrolling = false;
      };

      // ---- Autonomous turn navigation via session.loadThrough and semantic [data-chat-turn] ----
      async function scrollToTurn(turnNum, explicitSid = null) {
        if (typeof document === 'undefined' || !turnNum) return;

        clearScrollTimers();
        autoScrolling = true;
        autoScrollResetTimer = setTimeout(() => { autoScrolling = false; }, 1600);

        const targetSid = (explicitSid || getCurrentSessionId() || '').replace(/^session-/, '');

        // 1. Is the turn already in the DOM?
        let el = document.querySelector(`[data-chat-turn="${turnNum}"]`) ||
                 document.querySelector(`[data-turn-process="${turnNum}"]`) ||
                 document.querySelector(`[data-turn-tail="${turnNum}"]`);

        // 2. If not yet in DOM, load through event seq via turnOutline projection
        if (!el && targetSid) {
          try {
            let binding = sessions.binding(targetSid);
            if (!binding && !targetSid.startsWith('session-')) binding = sessions.binding('session-' + targetSid);
            if (!binding && targetSid.startsWith('session-')) binding = sessions.binding(targetSid.replace(/^session-/, ''));
            const session = binding?.session;
            if (session && typeof session.loadThrough === 'function') {
              const outlineFace = session.projections?.faceOf('turnOutline');
              const outline = outlineFace?.getSnapshot();
              const turnsList = outline?.turns || (Array.isArray(outline) ? outline : null);
              const targetEntry = turnsList?.find(entry => entry.turn === turnNum);

              if (targetEntry?.seq !== undefined) {
                await session.loadThrough(targetEntry.seq);
              }
            }
          } catch (err) {
            console.warn('[dsh-deeplink] loadThrough failed for turn:', turnNum, err);
          }
        }

        // 3. Jump to the mounted turn element — exactly two modes:
        //    smooth (default) or instant (plugin setting / reduced motion).
        const prefersReduced = typeof window !== 'undefined'
          && window.matchMedia
          && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const scrollBehavior = (!prefersReduced && readSmoothPreference(ctx)) ? 'smooth' : 'auto';

        const findTarget = () => document.querySelector(`[data-chat-turn="${turnNum}"]`) ||
                           document.querySelector(`[data-turn-process="${turnNum}"]`) ||
                           document.querySelector(`[data-turn-tail="${turnNum}"]`);

        // 0.2: the chat scrolls inside .EvIC1a_scroll; the legacy
        // [data-conversation-scroll] hook is gone from the DOM. Resolve the
        // scroller from the target element so the jump works in both layouts.
        const findScroller = (targetEl) => targetEl.closest('.EvIC1a_scroll')
                             || targetEl.closest('[data-composer-fix="scroller"]')
                             || document.querySelector('.EvIC1a_scroll')
                             || document.querySelector('[data-composer-fix="scroller"]')
                             || document.querySelector('[data-conversation-scroll]')
                             || document.documentElement;

        const positionOnce = (behavior) => {
          const targetEl = findTarget();
          if (!targetEl) return false;
          const container = targetEl.closest('[data-chat-flow-key]') || targetEl.parentElement || targetEl;
          const scrollEl = findScroller(targetEl);

          if (scrollEl === document.documentElement || scrollEl === document.body) {
            const top = container.getBoundingClientRect().top + (window.scrollY || 0) - 24;
            window.scrollTo({ top: Math.max(0, top), behavior });
          } else if (typeof scrollEl.scrollTo === 'function') {
            const diff = container.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top;
            scrollEl.scrollTo({
              top: Math.max(0, scrollEl.scrollTop + diff - 24),
              behavior,
            });
          } else {
            container.scrollIntoView({ behavior, block: 'start' });
          }
          return true;
        };

        // One clean jump; afterwards one silent verification that the target
        // actually rests in the top band (virtualization can trim the window),
        // with a single instant nudge if layout moved it out.
        const jump = () => {
          if (!positionOnce(scrollBehavior)) return false;
          activeScrollTimer = setTimeout(() => {
            activeScrollTimer = null;
            autoScrolling = false;
            const targetEl = findTarget();
            if (!targetEl) return;
            const top = targetEl.getBoundingClientRect().top;
            if (top < 0 || top > 140) positionOnce('auto');
          }, scrollBehavior === 'smooth' ? 900 : 120);
          return true;
        };

        // Fast path: target already mounted nearby → no mounting storm, jump now.
        const immediate = findTarget();
        if (immediate) {
          const rect = immediate.getBoundingClientRect();
          const vh = window.innerHeight || 800;
          if (rect.bottom > -vh && rect.top < vh * 2) {
            jump();
            return;
          }
        }

        // Far/absent target: 0.2 loadThrough mounts thousands of back turns
        // asynchronously and the virtualized window re-flows while rows
        // arrive. Wait until the target row itself has stopped moving
        // (its viewport position stable across samples), so the single
        // smooth glide lands exactly where it aimed instead of being
        // corrected by a visible end-snap.
        let lastHeight = -1;
        let lastCount = -1;
        let lastTargetTop = null;
        let stableTicks = 0;
        let attempts = 0;

        activeScrollTimer = setInterval(() => {
          attempts++;
          let targetEl = findTarget();
          if (!targetEl && attempts <= 20 && attempts % 3 === 0 && targetSid) {
            try {
              let binding = sessions.binding(targetSid);
              if (!binding && !targetSid.startsWith('session-')) binding = sessions.binding('session-' + targetSid);
              if (!binding && targetSid.startsWith('session-')) binding = sessions.binding(targetSid.replace(/^session-/, ''));
              const session = binding?.session;
              if (session && typeof session.loadThrough === 'function') {
                const outlineFace = session.projections?.faceOf('turnOutline');
                const outline = outlineFace?.getSnapshot();
                const turnsList = outline?.turns || (Array.isArray(outline) ? outline : null);
                const targetEntry = turnsList?.find(entry => entry.turn === turnNum);
                if (targetEntry?.seq !== undefined) {
                  session.loadThrough(targetEntry.seq);
                }
              }
            } catch (_) {}
            targetEl = findTarget();
          }
          const scroller = targetEl ? findScroller(targetEl) : null;
          const height = scroller ? scroller.scrollHeight : -1;
          const count = document.querySelectorAll('[data-chat-turn]').length;
          const top = targetEl ? Math.round(targetEl.getBoundingClientRect().top) : null;

          const stable = targetEl
            && height === lastHeight
            && count === lastCount
            && lastTargetTop !== null
            && Math.abs(top - lastTargetTop) < 2;
          if (stable) stableTicks++;
          else stableTicks = 0;
          lastHeight = height;
          lastCount = count;
          lastTargetTop = top;

          const timedOut = attempts > 80; // ~10s hard cap
          if (targetEl && (stableTicks >= 2 || timedOut)) {
            clearScrollTimers();
            jump();
          } else if (timedOut) {
            clearScrollTimers();
          }
        }, 120);
      }

      // ---- persistent link: address bar follows current session & supports back/forward ----
      let popstatePendingSid = null;
      let lastSyncedId = null;
      let lastSyncedUrl = null;

      const syncUrl = (currentId, forcePush = false, turnNum = null) => {
        if (!readFlag(FOLLOW_KEY, true)) return;
        try {
          const rawId = currentId !== undefined && currentId !== null ? currentId : getCurrentSessionId();
          if (!rawId) return;

          const params = new URLSearchParams(location.search || '');
          params.delete('session');
          params.delete('workspace');
          params.delete('new');

          const cleanId = typeof rawId === 'string' ? rawId.replace(/^session-/, '') : undefined;
          if (cleanId !== undefined && cleanId !== '') params.set('session', cleanId);
          const query = params.toString();

          let hashPart = '';
          if (turnNum !== null && turnNum !== undefined) {
            hashPart = `#turn-${turnNum}`;
          } else if (location.hash && /turn[-=_]?\d+/i.test(location.hash)) {
            hashPart = location.hash;
          }

          const next = location.pathname + (query === '' ? '' : `?${query}`) + hashPart;
          if (next === lastSyncedUrl) return;

          const isPopstateMatch = popstatePendingSid !== null && (cleanId === popstatePendingSid || currentId === popstatePendingSid);
          const isNav = forcePush || (!isPopstateMatch && lastSyncedId !== null && cleanId !== undefined && cleanId !== lastSyncedId);

          lastSyncedUrl = next;
          lastSyncedId = cleanId;

          if (isPopstateMatch) {
            popstatePendingSid = null;
            history.replaceState({ sessionId: cleanId, turn: turnNum }, '', next);
          } else if (isNav) {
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
        // 0.2: the chat scroller is .EvIC1a_scroll; keep the legacy hook as fallback.
        const scrollEl = document.querySelector('.EvIC1a_scroll') ||
                         document.querySelector('[data-conversation-scroll]') ||
                         document.documentElement;
        if (!scrollEl) return null;

        const rect = scrollEl.getBoundingClientRect();
        const readingLine = rect.top + Math.min(96, (scrollEl.clientHeight || window.innerHeight) * 0.2);

        // 1. DSH canonical reading line hit-test on [data-chat-turn] rows
        const chatRows = document.querySelectorAll('[data-chat-turn]');
        let found = null;
        for (const row of chatRows) {
          if (row.getBoundingClientRect().top > readingLine) break;
          const t = Number(row.dataset?.chatTurn || row.getAttribute('data-chat-turn'));
          if (Number.isSafeInteger(t)) found = t;
        }
        if (found !== null) return found;

        // 2. Centroid fallback across visible elements
        const turnElements = document.querySelectorAll('[data-chat-turn], [data-turn-tail], [data-turn-process]');
        const viewportCenter = window.innerHeight / 2;
        let closestTurn = null;
        let closestDist = Infinity;

        for (const el of turnElements) {
          const elRect = el.getBoundingClientRect();
          if (elRect.top <= window.innerHeight && elRect.bottom >= 0) {
            const rawTurn = el.dataset?.chatTurn ||
                            el.getAttribute('data-chat-turn') ||
                            el.getAttribute('data-turn-tail') ||
                            el.getAttribute('data-turn-process');
            if (rawTurn) {
              const dist = Math.abs((elRect.top + elRect.bottom) / 2 - viewportCenter);
              if (dist < closestDist) {
                closestDist = dist;
                closestTurn = parseInt(rawTurn, 10);
              }
            }
          }
        }
        return closestTurn;
      };

      const updateVisibleTurn = () => {
        if (autoScrolling) return;
        const currentTurn = getActiveTurnFromDom();
        const activeSid = getCurrentSessionId();
        if (currentTurn !== null) {
          if (currentTurn !== lastVisibleTurn || (activeSid && activeSid.replace(/^session-/, '') !== lastSyncedId)) {
            lastVisibleTurn = currentTurn;
            syncUrl(activeSid, false, currentTurn);
          }
        } else if (activeSid && activeSid.replace(/^session-/, '') !== lastSyncedId) {
          syncUrl(activeSid, false, null);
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
          const current = getCurrentSessionId();
          const targetInternal = resolveInternalId(t.id);
          const cleanTarget = (targetInternal || t.id).replace(/^session-/, '');
          if (cleanTarget !== current) {
            popstatePendingSid = t.id;
            try {
              openSession(targetInternal || t.id);
            } catch {
              popstatePendingSid = null;
            }
          }
          if (t.turn !== null) {
            scrollToTurn(t.turn, targetInternal || t.id);
          }
        }
      };
      window.addEventListener('popstate', onPopState);

      // ---- in-chat link interceptor: conversation://[uuid][#turn-N] and same-origin ?session= ----
      const onDocumentClick = (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const anchor = e.target && typeof e.target.closest === 'function' ? e.target.closest('a') : null;
        if (!anchor) return;
        const href = anchor.getAttribute('href') || '';
        if (!href) return;

        let targetSid = null;
        let targetTurn = null;
        let targetWorkspace = null;

        if (href.startsWith('conversation://')) {
          const urlPart = href.replace(/^conversation:\/\//, '').trim();
          if (urlPart.includes('#')) {
            const [sidPart, hashPart] = urlPart.split('#');
            targetSid = sidPart.replace(/\/.*$/, '').trim();
            const tm = hashPart.match(/turn[-=_]?(\d+)/i) || hashPart.match(/(\d+)/);
            if (tm && tm[1]) targetTurn = parseInt(tm[1], 10);
          } else {
            targetSid = urlPart.replace(/\/.*$/, '').trim();
          }
        } else {
          try {
            const url = new URL(href, window.location.href);
            const isSameOrigin = url.origin === window.location.origin;
            if (isSameOrigin && (url.searchParams.has('session') || url.searchParams.has('workspace'))) {
              const rawSession = url.searchParams.get('session');
              targetSid = rawSession ? rawSession.replace(/^session-/, '').trim() : null;
              targetWorkspace = url.searchParams.get('workspace');
              if (url.hash) {
                const tm = url.hash.match(/turn[-=_]?(\d+)/i) || url.hash.match(/#(\d+)$/);
                if (tm && tm[1]) targetTurn = parseInt(tm[1], 10);
              }
            }
          } catch { /* external or unparseable URL */ }
        }

        if (targetSid !== null || targetWorkspace !== null) {
          e.preventDefault();
          e.stopPropagation();

          if (targetSid !== null) {
            const currentSid = getCurrentSessionId();
            const rawSid = targetSid || currentSid;
            const actualSid = resolveInternalId(rawSid) || rawSid;

            if (actualSid) {
              const cleanActual = actualSid.replace(/^session-/, '');
              const cleanCurrent = currentSid ? currentSid.replace(/^session-/, '') : null;
              if (cleanActual !== cleanCurrent) {
                openSession(actualSid);
                syncUrl(actualSid, true, targetTurn);
              }
              if (targetTurn !== null) {
                scrollToTurn(targetTurn, actualSid);
              }
            }
          } else if (targetWorkspace !== null) {
            openWorkspace(targetWorkspace);
          }
        }
      };
      document.addEventListener('click', onDocumentClick, true);

      // ---- one-shot deep-link switch; URL following starts once settled ----
      let settled = target === null;

      const onSessionList = () => {
        const activeSid = getCurrentSessionId();
        if (settled) {
          if (activeSid) syncUrl(activeSid);
          return;
        }
        if (target.kind !== 'session') return;
        const sessionList = sessions.list.getSnapshot();
        if (sessionList.phase !== 'ready') return;
        const actualId = resolveInternalId(target.id);
        if (!actualId) {
          console.warn(`[dsh-deeplink] 会话 '${target.id}' 不在会话列表中，忽略深链参数`);
          settled = true;
          if (activeSid) syncUrl(activeSid);
          return;
        }
        settled = true;
        openSession(actualId);
        syncUrl(actualId, false, target.turn);
        if (target.turn !== null) {
          scrollToTurn(target.turn, actualId);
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
          syncUrl(getCurrentSessionId());
          return;
        }
        settled = true;
        openWorkspace(target.id);
      };

      const offSessions = sessions.list.subscribe(onSessionList);
      const offWorkspaces = workspaces.list.subscribe(onWorkspaceList);
      onSessionList();
      onWorkspaceList();

      if (uiWorkspace && uiWorkspace.selection && typeof uiWorkspace.selection.subscribe === 'function') {
        const offSelection = uiWorkspace.selection.subscribe(() => {
          const sid = getCurrentSessionId();
          // If we have an unsettled deep-link target and DSH selection flipped away during boot, re-assert target
          if (!settled && target && target.kind === 'session') {
            const actualId = resolveInternalId(target.id);
            const cleanTarget = (actualId || target.id).replace(/^session-/, '');
            if (sid && sid !== cleanTarget) {
              openSession(actualId || target.id);
              return;
            }
            settled = true;
          }
          if (sid && sid !== lastSyncedId) {
            syncUrl(sid, false, getActiveTurnFromDom());
          }
        });
        ctx.effect(() => offSelection, 'dsh-deeplink: workspace selection subscription');
      }

      if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
        const obs = new MutationObserver(() => {
          const sid = getCurrentSessionId();
          if (sid && sid !== lastSyncedId) {
            syncUrl(sid, false, getActiveTurnFromDom());
          }
        });
        if (document.body) {
          obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-conversation-session'] });
        }
        ctx.effect(() => () => obs.disconnect(), 'dsh-deeplink: session observer');
      }

      // Scoped DOM injection for styles
      ctx.effect(() => {
        if (typeof document === 'undefined' || !document.head) return () => {};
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
          '.dshdl-action-btn{width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;padding:0;margin:0;transition:all .15s ease;vertical-align:middle}',
          '.dshdl-action-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
          '.dshdl-action-btn.dshdl-copied{color:var(--dsw-alias-state-business-primary)}',
          '@media (prefers-reduced-motion: reduce){.dshdl-switch,.dshdl-knob,.dshdl-action-btn{transition:none !important}}',
        ].join('\n');
        document.head.appendChild(style);
        return () => { style.remove(); };
      }, 'dsh-deeplink: styles');

      // 0.2.x Plugins page configuration slot
      ctx.effect(() => {
        return ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: 'dsh-deeplink',
        }, () => DeeplinkSettings(ctx)));
      }, 'dsh-deeplink: bundle config slot');

      // Scoped slot registration for assistant-actions permalink button (🔗)
      ctx.effect(() => {
        return ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions',
          id: 'turn-permalink-action',
          order: 10,
        }, TurnPermalinkAction));
      }, 'dsh-deeplink: assistant-actions permalink button');

      function TurnPermalinkAction(props) {
        const [copied, setCopied] = React.useState(false);

        const onCopy = (e) => {
          e.preventDefault();
          e.stopPropagation();
          const btn = e.currentTarget;
          const turnContainer = btn.closest('[data-turn-tail]') || btn.closest('[data-chat-turn]');
          const rawTurn = turnContainer?.getAttribute('data-turn-tail') || turnContainer?.getAttribute('data-chat-turn');
          const turnNum = rawTurn ? parseInt(rawTurn, 10) : null;

          const rawActive = getCurrentSessionId() || '';
          const currentSid = rawActive.replace(/^session-/, '');
          const hashlet = currentSid.length >= 8 ? currentSid.slice(0, 8) : currentSid;
          const listSnap = sessions.list.getSnapshot();
          const summary = listSnap.byId[rawActive] || listSnap.byId[currentSid] || listSnap.byId['session-' + currentSid];
          const title = summary?.title || summary?.displayTitle || (turnNum !== null ? `Turn ${turnNum}` : 'Conversation');
          const linkText = turnNum !== null
            ? `[${title} · Turn ${turnNum}](conversation://${hashlet}#turn-${turnNum})`
            : `[${title}](conversation://${hashlet})`;

          if (typeof navigator !== 'undefined' && navigator.clipboard) {
            navigator.clipboard.writeText(linkText).then(() => {
              setCopied(true);
              setTimeout(() => { setCopied(false); }, 1500);
            }).catch(() => {});
          }
        };

        return React.createElement('button', {
          type: 'button',
          className: 'dshdl-action-btn' + (copied ? ' dshdl-copied' : ''),
          title: copied ? '已复制轮次链接' : '复制轮次链接 (Copy turn link)',
          'aria-label': copied ? 'Turn link copied' : 'Copy turn link',
          onClick: onCopy,
        },
          copied
            ? React.createElement('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'currentColor' },
                React.createElement('path', { d: 'M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0z' })
              )
            : React.createElement('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'currentColor' },
                React.createElement('path', { d: 'M7.775 3.275a.75.75 0 0 0 1.06 1.06l1.25-1.25a2 2 0 1 1 2.83 2.83l-2.5 2.5a2 2 0 0 1-2.83 0 .75.75 0 0 0-1.06 1.06 3.5 3.5 0 0 0 4.95 0l2.5-2.5a3.5 3.5 0 0 0-4.95-4.95l-1.25 1.25zm-.65 9.45a.75.75 0 0 0-1.06-1.06l-1.25 1.25a2 2 0 0 1-2.83-2.83l2.5-2.5a2 2 0 0 1 2.83 0 .75.75 0 0 0 1.06-1.06 3.5 3.5 0 0 0-4.95 0l-2.5 2.5a3.5 3.5 0 0 0 4.95 4.95l1.25-1.25z' })
              )
        );
      }

      // Comprehensive runtime teardown
      ctx.effect(() => () => {
        offSessions();
        offWorkspaces();
        window.removeEventListener('popstate', onPopState);
        window.removeEventListener('scroll', onScroll, { capture: true });
        document.removeEventListener('click', onDocumentClick, true);
        if (scrollDebounceTimer) clearTimeout(scrollDebounceTimer);
        clearScrollTimers();
      }, 'dsh-deeplink: list subscriptions and listeners');
    }

    function DeeplinkSettings(pluginCtx) {
      const [open, setOpen] = React.useState(false);
      const [jump, setJump] = React.useState(() => readFlag(JUMP_KEY, true));
      const [follow, setFollow] = React.useState(() => readFlag(FOLLOW_KEY, true));
      const [smooth, setSmooth] = React.useState(() => readSmoothPreference(pluginCtx));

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
            React.createElement('span', { className: 'YyYd_a_name' }, '深链 (Deep Link)'),
            React.createElement('span', { className: 'YyYd_a_description' },
              '控制 URL 参数（?session= / ?workspace=）跳转、轮次锚点 (#turn-N) 与地址栏跟随')),
          React.createElement('span', {
            className: 'YyYd_a_chevron dshdl-chevron' + (open ? ' YyYd_a_chevronOpen' : ''),
            'aria-hidden': 'true',
          }, '⌄')),
        open ? React.createElement('div', { className: 'YyYd_a_body' },
          row('跳转到指定对话', '读取 ?session= / ?workspace= 参数并打开对应会话或工程（页面加载时生效）', jump, toggleJump),
          row('地址栏跟随', '切换会话时用 replaceState 把地址栏更新为当前会话的链接', follow, toggleFollow),
          row('平滑跳转 (Smooth jump)', '点击 turn 链接或历史跳转时的滚动模式：默认平滑（smooth）；关闭则即时（instant）', smooth, toggleSmooth),
        ) : null);
    }

    return { apply, inject };
  },
});
