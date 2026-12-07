export type DeeplinkLocaleKey =
  | "settingsTitle"
  | "originTitle"
  | "originDesc"
  | "originAutoSuffix"
  | "originClear"
  | "formatTitle"
  | "formatDesc"
  | "formatHttp"
  | "formatConv"
  | "trackTurnTitle"
  | "trackTurnDesc"
  | "smoothTitle"
  | "smoothDesc"
  | "copyLink"
  | "copied";

export const DICTIONARIES: Record<string, Record<DeeplinkLocaleKey, string>> = {
  en: {
    settingsTitle: "Deep Links",
    originTitle: "Base URL",
    originDesc: "Host for copied links; blank uses current tab",
    originAutoSuffix: "auto",
    originClear: "Clear",
    formatTitle: "Link format",
    formatDesc: "Default on click; Shift+click flips",
    formatHttp: "HTTP URL",
    formatConv: "conversation://",
    trackTurnTitle: "Track turn in URL",
    trackTurnDesc: "Show #turn-N when scrolling up; clears at bottom",
    smoothTitle: "Smooth scroll",
    smoothDesc: "Animate nearby jumps in the same session",
    copyLink: "Copy link",
    copied: "Copied",
  },
  zh: {
    settingsTitle: "深链",
    originTitle: "基础 URL",
    originDesc: "复制链接时使用的域名；留空则使用当前标签页",
    originAutoSuffix: "自动",
    originClear: "清除",
    formatTitle: "链接格式",
    formatDesc: "单击默认格式；Shift+单击切换",
    formatHttp: "HTTP 链接",
    formatConv: "conversation://",
    trackTurnTitle: "在 URL 中追踪轮次",
    trackTurnDesc: "上翻时显示 #turn-N，回到底部时自动清除",
    smoothTitle: "平滑滚动",
    smoothDesc: "同会话近距跳转时使用平滑动画",
    copyLink: "复制链接",
    copied: "已复制",
  },
  ja: {
    settingsTitle: "ディープリンク",
    originTitle: "ベース URL",
    originDesc: "コピー時のホスト；空欄なら現在のタブを使用",
    originAutoSuffix: "自動",
    originClear: "クリア",
    formatTitle: "リンク形式",
    formatDesc: "クリックで標準形式；Shift+クリックで切替",
    formatHttp: "HTTP URL",
    formatConv: "conversation://",
    trackTurnTitle: "URL でターンを追跡",
    trackTurnDesc: "履歴を遡ると #turn-N を表示、最下部で消去",
    smoothTitle: "スムーズスクロール",
    smoothDesc: "同一セッション内の近距移動を滑らかに表示",
    copyLink: "リンクをコピー",
    copied: "コピーしました",
  },
  ru: {
    settingsTitle: "Прямые ссылки",
    originTitle: "Базовый URL",
    originDesc: "Хост для скопированных ссылок; пусто — текущая вкладка",
    originAutoSuffix: "авто",
    originClear: "Очистить",
    formatTitle: "Формат ссылки",
    formatDesc: "По клику; Shift+клик меняет формат",
    formatHttp: "HTTP URL",
    formatConv: "conversation://",
    trackTurnTitle: "Отслеживать ход в URL",
    trackTurnDesc: "Писать #turn-N при прокрутке вверх; очищается внизу",
    smoothTitle: "Плавная прокрутка",
    smoothDesc: "Анимировать близкие переходы в этом чате",
    copyLink: "Скопировать ссылку",
    copied: "Скопировано",
  },
};

export function normalizeLocaleTag(raw: string | undefined | null): string {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw.toLowerCase().trim();
  if (cleaned in DICTIONARIES) return cleaned;
  const base = cleaned.split(/[-_]/)[0] || "";
  return base in DICTIONARIES ? base : "";
}

function getOptionalLocaleService(ctx: any): any {
  if (!ctx) return undefined;
  if (typeof ctx.get === "function") {
    try {
      return ctx.get("locale");
    } catch {
      return undefined;
    }
  }
  try {
    return ctx.locale;
  } catch {
    return undefined;
  }
}

export function resolveActiveLocale(ctx: any): string {
  try {
    const localeSvc = getOptionalLocaleService(ctx);
    const snap =
      localeSvc && typeof localeSvc.getSnapshot === "function"
        ? localeSvc.getSnapshot()
        : localeSvc;
    const active = normalizeLocaleTag(snap?.active);
    if (active && active !== "en") return active;
    if (typeof navigator !== "undefined" && typeof navigator.language === "string") {
      const nav = normalizeLocaleTag(navigator.language);
      if (active === "en" && nav === "ru") return "ru";
      if (!active && nav) return nav;
    }
    if (active) return active;
  } catch {
    // ignore locale probe failure
  }
  return "en";
}

export function translateDeeplink(locale: string, key: DeeplinkLocaleKey): string {
  const dict = DICTIONARIES[locale] || DICTIONARIES.en;
  return dict[key] || DICTIONARIES.en[key] || key;
}

export function useDeeplinkLocale(React: any, ctx: any): (key: DeeplinkLocaleKey) => string {
  const [locale, setLocale] = React.useState(() => resolveActiveLocale(ctx));
  React.useEffect(() => {
    setLocale(resolveActiveLocale(ctx));
    const localeSvc = getOptionalLocaleService(ctx);
    const sub = localeSvc?.subscribe;
    if (typeof sub !== "function") return undefined;
    return sub.call(localeSvc, () => {
      setLocale(resolveActiveLocale(ctx));
    });
  }, [ctx]);
  return (key: DeeplinkLocaleKey) => translateDeeplink(locale, key);
}
