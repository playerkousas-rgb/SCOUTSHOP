// 共用資料類型同格式化工具(scraper 產生嘅 JSON 就係呢個形狀)

export type ChangeType = "new" | "up" | "down";

/** history.json 入面一項改變記錄 */
export interface ChangeRecord {
  id: number; // 網站產品 id(https://store.scout.org.hk/products/<id>)
  sku: string | null; // 貨號(產品編號)
  name: string;
  type: ChangeType;
  old?: number | null; // 舊價(new 就冇)
  price: number | null; // 新價
  pct?: number | null; // 變幅 %,四捨五入到兩位
  originalPrice?: number | null; // 原價(減價中嗰陣先有)
}

/** history.json 入面一日嘅記錄 */
export interface DayRecord {
  date: string; // YYYY-MM-DD(香港日期)
  scrapedAt?: string; // ISO 時間
  totalScraped?: number; // 嗰日抄到幾多件
  apiTotal?: number | null; // 網站 API 報嘅總數(如有)
  changes: ChangeRecord[];
}

/** catalog.json 入面一件貨 */
export interface ProductRecord {
  id: number;
  sku: string | null;
  name: string;
  label?: string | null; // 規格/分類文字
  categories?: string[];
  price?: number | null;
  originalPrice?: number | null;
  image?: string | null;
  url?: string;
  added?: string; // 第一次見到嘅日期
  lastSeen?: string; // 最近一次喺目錄出現嘅日期
}

export interface CatalogData {
  updatedAt?: string;
  stats?: {
    scraped?: number;
    known?: number;
    missingToday?: number;
    apiTotal?: number | null;
  };
  products: ProductRecord[];
}

export interface HistoryData {
  days: DayRecord[];
}

export function fmtPrice(n: number | null | undefined): string {
  if (n == null) return "—";
  return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function fmtPct(p: number | null | undefined): string {
  if (p == null) return "";
  const s = p > 0 ? "+" : "";
  return s + p.toFixed(2) + "%";
}

export function storeUrl(id: number): string {
  return `https://store.scout.org.hk/products/${id}`;
}

export function thumbUrl(sku: string | null | undefined): string | null {
  if (!sku) return null;
  return `https://store.scout.org.hk/images/${sku}/01_thumb.webp`;
}

export function weekdayZh(date: string): string {
  try {
    return new Date(date + "T00:00:00+08:00").toLocaleDateString("zh-HK", {
      weekday: "long",
      timeZone: "Asia/Hong_Kong",
    });
  } catch {
    return "";
  }
}

export function fmtDateHk(iso: string | undefined): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("zh-HK", {
      timeZone: "Asia/Hong_Kong",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
