"use client";

import { useMemo, useState } from "react";
import type { CatalogData, ChangeType, DayRecord, HistoryData, ProductRecord } from "@/lib/types";
import { fmtDateHk } from "@/lib/types";
import Timeline from "./Timeline";
import Catalog from "./Catalog";
import ProductDetail from "./ProductDetail";
import SinceOrigin from "./SinceOrigin";

type Tab = "timeline" | "catalog" | "period";

/** 貨品改價事件(有日期,俾 ProductDetail 用) */
export interface ProductEvent {
  date: string;
  type: ChangeType;
  old: number | null;
  price: number | null;
  pct: number | null;
  originalPrice?: number | null;
}

export default function TrackerApp({
  catalog,
  history,
  isExample,
}: {
  catalog: CatalogData;
  history: HistoryData;
  isExample: boolean;
}) {
  const [tab, setTab] = useState<Tab>("timeline");
  const [openProductId, setOpenProductId] = useState<number | null>(null);
  const [showSnapshot, setShowSnapshot] = useState(false);

  const days = useMemo(() => history.days ?? [], [history]);
  const products = useMemo(() => catalog.products ?? [], [catalog]);

  const stats = useMemo(() => {
    let up = 0;
    let down = 0;
    let newItems = 0;
    for (const d of days) {
      for (const c of d.changes ?? []) {
        if (c.type === "up") up++;
        else if (c.type === "down") down++;
        else if (c.type === "new") newItems++;
      }
    }
    return { up, down, newItems };
  }, [days]);

  // 每件貨嘅改價事件(時間正序),Timeline/Catalog/詳情都用得
  const eventsById = useMemo(() => {
    const m = new Map<number, ProductEvent[]>();
    for (const d of [...days].sort((a, b) => (a.date < b.date ? -1 : 1))) {
      for (const c of d.changes ?? []) {
        if (!m.has(c.id)) m.set(c.id, []);
        m.get(c.id)!.push({
          date: d.date,
          type: c.type,
          old: c.old ?? null,
          price: c.price,
          pct: c.pct ?? null,
          originalPrice: c.originalPrice ?? null,
        });
      }
    }
    return m;
  }, [days]);

  const productsById = useMemo(() => {
    const m = new Map<number, ProductRecord>();
    for (const p of products) m.set(p.id, p);
    return m;
  }, [products]);

  const openProduct = openProductId != null ? productsById.get(openProductId) ?? null : null;

  // 今日(最新一日記錄)嘅變化摘要
  const latestDay = useMemo(
    () => [...days].sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null,
    [days],
  );
  const todayChanges = latestDay?.changes ?? [];
  const todayUp = todayChanges.filter((c) => c.type === "up").length;
  const todayDown = todayChanges.filter((c) => c.type === "down").length;
  const todayNew = todayChanges.filter((c) => c.type === "new").length;
  const discountedCount = useMemo(
    () =>
      products.filter(
        (p) => p.originalPrice != null && p.price != null && p.price < p.originalPrice,
      ).length,
    [products],
  );

  function downloadPricesCsv() {
    const rows = [["貨號", "物品名稱", "分類", "規格", "現價", "原價", "狀態"]];
    for (const p of products) {
      const discounted =
        p.originalPrice != null && p.price != null && p.price < p.originalPrice;
      rows.push([
        p.sku ?? "",
        p.name ?? "",
        (p.categories ?? []).join(" / "),
        p.label ?? "",
        p.price != null ? String(p.price) : "",
        p.originalPrice != null ? String(p.originalPrice) : "",
        discounted ? "減價中" : p.lastSeen && catalog.updatedAt && p.lastSeen < catalog.updatedAt.slice(0, 10) ? "今日冇見到" : "",
      ]);
    }
    const csv =
      "\uFEFF" +
      rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `今日價格表_${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Hong_Kong" })}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadChangesCsv() {
    const rows = [["日期", "貨號", "物品名稱", "類型", "舊價", "新價", "變幅%"]];
    for (const d of [...days].sort((a, b) => (a.date < b.date ? -1 : 1))) {
      for (const c of d.changes ?? []) {
        rows.push([
          d.date,
          c.sku ?? "",
          c.name ?? "",
          c.type === "up" ? "加價" : c.type === "down" ? "減價" : "新貨",
          c.old != null ? String(c.old) : "",
          c.price != null ? String(c.price) : "",
          c.pct != null ? String(c.pct) : "",
        ]);
      }
    }
    const csv =
      "\uFEFF" +
      rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "改價記錄.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 pb-10 pt-5 sm:px-6">
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          童軍價錢追蹤
        </h1>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowSnapshot(!showSnapshot)}
            className="rounded border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:border-slate-500 hover:text-slate-900"
          >
            今日價格
          </button>
          <a
            href="https://store.scout.org.hk/"
            target="_blank"
            rel="noreferrer"
            className="text-sm text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
          >
            store.scout.org.hk
          </a>
        </div>
      </header>

      {showSnapshot && (
        <section className="mb-5 rounded-lg border border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-base font-bold text-slate-900">今日快照</h2>
            <button
              onClick={downloadPricesCsv}
              className="text-sm font-medium text-slate-700 underline underline-offset-2 hover:text-slate-900"
            >
              下載今日全站價格表 CSV
            </button>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            共 {products.length} 件貨
            {catalog.updatedAt && (
              <span className="text-slate-400">
                {" "}· 基準線更新 {fmtDateHk(catalog.updatedAt)}
              </span>
            )}
            {todayChanges.length > 0 ? (
              <span>
                {" "}· 今日 <b className="text-rose-700">{todayChanges.length} 項變化</b>(加價 {todayUp} · 減價 {todayDown} · 新貨 {todayNew})
              </span>
            ) : (
              <span className="text-slate-400"> · 今日冇改價記錄</span>
            )}
            {discountedCount > 0 && (
              <span> · 減價中 {discountedCount} 件</span>
            )}
          </p>
        </section>
      )}

      <p className="mb-4 text-sm text-slate-600">
        貨品 {products.length} · 追蹤 {days.length} 日 · 加價 {stats.up} · 減價 {stats.down} · 新貨 {stats.newItems}
        {catalog.updatedAt && (
          <span className="text-slate-400"> · 資料更新 {fmtDateHk(catalog.updatedAt)}</span>
        )}
      </p>
      {isExample && (
        <p className="-mt-3 mb-4 text-sm text-amber-700">
          目前顯示示範資料;第一次抓取完成後會自動改為真實資料。
        </p>
      )}

      <div className="mb-4 flex gap-6 border-b border-slate-200">
        <TabButton active={tab === "timeline"} onClick={() => setTab("timeline")}>
          每日變化
        </TabButton>
        <TabButton active={tab === "catalog"} onClick={() => setTab("catalog")}>
          全部貨品
        </TabButton>
        <TabButton active={tab === "period"} onClick={() => setTab("period")}>
          原點至今
        </TabButton>
      </div>

      {tab === "timeline" ? (
        <Timeline days={days} onOpenProduct={setOpenProductId} />
      ) : tab === "catalog" ? (
        <Catalog products={products} onOpenProduct={setOpenProductId} />
      ) : (
        <SinceOrigin days={days} products={products} onOpenProduct={setOpenProductId} />
      )}

      <footer className="mt-10 border-t border-slate-200 pt-3 text-xs text-slate-400">
        <p>© SCOUT SYSTEM · COPYRIGHT SCOUT SYSTEM · 童軍價錢追蹤 v1.6</p>
        <p className="mt-1">
          下載基準線資料(只讀,用嚟自己對比):
          <button
            onClick={downloadChangesCsv}
            className="ml-1 underline underline-offset-2 hover:text-slate-600"
          >
            改價記錄 CSV
          </button>
          {" · "}
          <a className="underline underline-offset-2 hover:text-slate-600" href="/data/catalog.json" download>
            目錄 JSON
          </a>
          {" · "}
          <a className="underline underline-offset-2 hover:text-slate-600" href="/data/history.json" download>
            每日記錄 JSON
          </a>
        </p>
        <p className="mt-1">
          資料來源:
          <a
            className="ml-1 underline underline-offset-2 hover:text-slate-600"
            href="https://store.scout.org.hk/"
            target="_blank"
            rel="noreferrer"
          >
            store.scout.org.hk
          </a>
          · 由站長本機定期更新 · 價錢以商店網站為準
        </p>
      </footer>

      {openProduct && (
        <ProductDetail
          product={openProduct}
          events={eventsById.get(openProduct.id) ?? []}
          onClose={() => setOpenProductId(null)}
        />
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`-mb-px border-b-2 pb-2 text-sm font-semibold transition ${
        active
          ? "border-slate-900 text-slate-900"
          : "border-transparent text-slate-500 hover:text-slate-800"
      }`}
    >
      {children}
    </button>
  );
}
