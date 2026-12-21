"use client";

import { useMemo, useState } from "react";
import type { CatalogData, HistoryData } from "@/lib/types";
import Timeline from "./Timeline";
import Catalog from "./Catalog";

type Tab = "timeline" | "catalog";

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

  const stats = useMemo(() => {
    const days = history.days ?? [];
    const totalChanges = days.reduce((s, d) => s + (d.changes?.length ?? 0), 0);
    const up = days.reduce(
      (s, d) => s + d.changes.filter((c) => c.type === "up").length,
      0,
    );
    const down = days.reduce(
      (s, d) => s + d.changes.filter((c) => c.type === "down").length,
      0,
    );
    const newItems = days.reduce(
      (s, d) => s + d.changes.filter((c) => c.type === "new").length,
      0,
    );
    return {
      products: catalog.products?.length ?? 0,
      daysTracked: days.length,
      totalChanges,
      up,
      down,
      newItems,
    };
  }, [catalog, history]);

  const lastUpdated = catalog.updatedAt ?? history.days?.at(-1)?.scrapedAt;

  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 pb-16 pt-6 sm:px-6">
      {/* 頁首 */}
      <header className="mb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            🧭 童軍價錢追蹤
          </h1>
          <a
            href="https://store.scout.org.hk/"
            target="_blank"
            rel="noreferrer"
            className="text-sm text-sky-600 hover:text-sky-800 hover:underline"
          >
            香港童軍物品供應社 ↗
          </a>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          逐件貨、逐日記錄價錢 — 邊件加價,一目了然。每日朝早 9
          點自動更新(GitHub Actions)。
        </p>
        {isExample && (
          <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            ⚠️ 而家顯示緊<b>示範資料</b>。第一次抓取成功之後(GitHub Action
            手動觸發一次)就會變成真實資料。
          </div>
        )}
      </header>

      {/* 統計 */}
      <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="追蹤貨品" value={stats.products} accent="text-slate-900" />
        <StatCard label="追蹤日子" value={stats.daysTracked} accent="text-slate-900" />
        <StatCard label="累計改價" value={stats.up + stats.down} accent="text-rose-600" />
        <StatCard label="累計新貨" value={stats.newItems} accent="text-sky-600" />
      </section>
      {lastUpdated && (
        <p className="-mt-4 mb-6 text-xs text-slate-400">
          資料更新時間:{new Date(lastUpdated).toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" })}
        </p>
      )}

      {/* 分頁 */}
      <div className="mb-5 flex gap-2 rounded-xl bg-slate-200/70 p-1">
        <TabButton active={tab === "timeline"} onClick={() => setTab("timeline")}>
          📅 每日變化
        </TabButton>
        <TabButton active={tab === "catalog"} onClick={() => setTab("catalog")}>
          📦 全部貨品
        </TabButton>
      </div>

      {tab === "timeline" ? (
        <Timeline days={history.days ?? []} />
      ) : (
        <Catalog products={catalog.products ?? []} historyDays={history.days ?? []} />
      )}

      <footer className="mt-12 border-t border-slate-200 pt-4 text-xs text-slate-400">
        資料來源:
        <a
          className="ml-1 text-slate-500 hover:underline"
          href="https://store.scout.org.hk/"
          target="_blank"
          rel="noreferrer"
        >
          store.scout.org.hk
        </a>
        ・每日自動抓取一次 ・價錢以商店網站為準
      </footer>
    </div>
  );
}

function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: number;
  accent: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-2xl font-bold ${accent}`}>{value}</div>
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
      className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition ${
        active
          ? "bg-white text-slate-900 shadow"
          : "text-slate-500 hover:text-slate-700"
      }`}
    >
      {children}
    </button>
  );
}
