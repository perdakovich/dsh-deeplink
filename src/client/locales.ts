export type DeeplinkLocaleKey =
  | "settingsTitle"
  | "settingsDesc"
  | "jumpTitle"
  | "jumpDesc"
  | "followTitle"
  | "followDesc"
  | "smoothTitle"
  | "smoothDesc"
  | "copyTurnLink"
  | "copiedTurnLink";

export const DICTIONARIES: Record<string, Record<DeeplinkLocaleKey, string>> = {
  en: {
    settingsTitle: "Deep Links",
    settingsDesc: "URL routing (?session= / ?workspace=), #turn-N anchors, and address-bar sync",
    jumpTitle: "Open target from URL on load",
    jumpDesc: "Read ?session=, ?workspace=, and #turn-N when the page opens",
    followTitle: "Keep address bar synced",
    followDesc: "Track the active conversation and visible turn in the URL via History API",
    smoothTitle: "Smooth turn glide",
    smoothDesc: "Glide smoothly to #turn-N and conversation:// targets (instant when off)",
    copyTurnLink: "Copy turn link",
    copiedTurnLink: "Turn link copied",
  },
  zh: {
    settingsTitle: "深链",
    settingsDesc: "控制 URL 参数（?session= / ?workspace=）、轮次锚点 (#turn-N) 与地址栏同步",
    jumpTitle: "加载时跳转到指定对话",
    jumpDesc: "页面打开时读取 ?session=、?workspace= 与 #turn-N 并切换至目标位置",
    followTitle: "地址栏实时跟随",
    followDesc: "随当前对话与阅读轮次自动同步浏览器地址栏链接",
    smoothTitle: "平滑轮次跳转",
    smoothDesc: "点击轮次链接或历史跳转时使用平滑滚动（关闭则即时定位）",
    copyTurnLink: "复制轮次链接",
    copiedTurnLink: "已复制轮次链接",
  },
  ja: {
    settingsTitle: "ディープリンク",
    settingsDesc: "URL パラメータ（?session= / ?workspace=）、#turn-N アンカー、アドレスバー同期",
    jumpTitle: "読み込み時に URL の対象を開く",
    jumpDesc: "ページ起動時に ?session=・?workspace=・#turn-N を読み取って移動します",
    followTitle: "アドレスバーを自動同期",
    followDesc: "表示中の会話とターンに合わせてブラウザの URL を更新します",
    smoothTitle: "スムーズなターン移動",
    smoothDesc: "ターンリンクへの移動をスムーズスクロールで行います（オフで即時移動）",
    copyTurnLink: "ターンリンクをコピー",
    copiedTurnLink: "リンクをコピーしました",
  },
  ru: {
    settingsTitle: "Прямые ссылки",
    settingsDesc: "Маршрутизация URL (?session= / ?workspace=), якоря #turn-N и синхронизация адреса",
    jumpTitle: "Переходить по URL при загрузке",
    jumpDesc: "Открывать диалог, проект и ход из ?session=, ?workspace= и #turn-N при старте",
    followTitle: "Синхронизировать адресную строку",
    followDesc: "Обновлять URL при переключении диалогов и прокрутке ходов",
    smoothTitle: "Плавная прокрутка к ходу",
    smoothDesc: "Плавно прокручивать к #turn-N и ссылкам conversation:// (мгновенно, если выкл.)",
    copyTurnLink: "Скопировать ссылку на ход",
    copiedTurnLink: "Ссылка скопирована",
  },
};

export function normalizeLocaleTag(raw: string | undefined | null): string {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw.toLowerCase().trim();
  if (cleaned in DICTIONARIES) return cleaned;
  const base = cleaned.split(/[-_]/)[0] || "";
  return base in DICTIONARIES ? base : "";
}

export function resolveActiveLocale(ctx: any): string {
  try {
    const snap =
      ctx?.locale && typeof ctx.locale.getSnapshot === "function"
        ? ctx.locale.getSnapshot()
        : ctx?.locale;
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
    const sub = ctx?.locale?.subscribe;
    if (typeof sub !== "function") return undefined;
    return sub.call(ctx.locale, () => {
      setLocale(resolveActiveLocale(ctx));
    });
  }, [ctx]);
  return (key: DeeplinkLocaleKey) => translateDeeplink(locale, key);
}
