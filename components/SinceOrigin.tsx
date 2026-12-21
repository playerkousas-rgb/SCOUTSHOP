"use client";

import { useMemo, useState } from "react";
import { fmtPrice, thumbUrl, type ChangeRecord, type DayRecord, type ProductRecord } from "@/lib/types";

/** 香港今日(YYYY-MM-DD) */
function hkTodayStr(): string {
  try {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Hong_Kong" });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function lastDayOfMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

interface NetRow {
  id: number;
  sku: string | null;
  name: string;
  originPrice: number | null; // null = 期間先出現嘅新貨
  currentPrice: number | null;
  netPct: number | null;
  changes: number; // 期間內改價次數(新貨都計 1 件事件)
  isNew: boolean;
  lastDate: string;
}

const PREVIEW_COUNT = 20;

export default function SinceOrigin({
  days,
  products,
  onOpenProduct,
}: {
  days: DayRecord[];
  products: ProductRecord[];
  onOpenProduct: (id: number) => void;
}) {
  const today = hkTodayStr();

  const originDate = useMemo(() => {
    let min = today;
    for (const d of days) if (d.date < min) min = d.date;
    return min;
  }, [days, today]);

  const months = useMemo(() => {
    const list: string[] = [];
    let [y, m] = originDate.split("-").map(Number);
    const [ty, tm] = today.split("-").map(Number);
    while (y < ty || (y === ty && m <= tm)) {
      list.push(`${y}-${String(m).padStart(2, "0")}`);
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
    return list;
  }, [originDate, today]);

  const currentYm = today.slice(0, 7);
  const [selectedYm, setSelectedYm] = useState<string>(currentYm);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [expanded, setExpanded] = useState(false);

  // 揀中月份嘅期間:原點 → 月尾(揀緊今月 = 原點 → 今日)
  const periodEnd =
    selectedYm === currentYm ? today : selectedYm < currentYm ? lastDayOfMonth(selectedYm) : today;

  const periodDays = useMemo(
    () => days.filter((d) => d.date >= originDate && d.date <= periodEnd),
    [days, originDate, periodEnd],
  );

  // 期間內每件貨嘅事件(時間正序,連日期)
  const eventsById = useMemo(() => {
    const m = new Map<number, (ChangeRecord & { date: string })[]>();
    for (const d of [...periodDays].sort((a, b) => (a.date < b.date ? -1 : 1))) {
      for (const c of d.changes ?? []) {
        if (!m.has(c.id)) m.set(c.id, []);
        m.get(c.id)!.push({ ...c, date: d.date });
      }
    }
    return m;
  }, [periodDays]);

  const productsById = useMemo(() => {
    const m = new Map<number, ProductRecord>();
    for (const p of products) m.set(p.id, p);
    return m;
  }, [products]);

  // 淨變化 rows(有變化嘅貨)
  const changedRows = useMemo(() => {
    const rows: NetRow[] = [];
    for (const [id, evs] of eventsById) {
      const p = productsById.get(id);
      const first = evs[0];
      const originPrice = first.type === "new" ? null : first.old ?? null;
      const lastWithPrice = [...evs].reverse().find((e) => e.price != null);
      const currentPrice = p?.price ?? lastWithPrice?.price ?? null;
      const netPct =
        originPrice != null && currentPrice != null && originPrice !== 0
          ? Math.round((currentPrice / originPrice - 1) * 10000) / 100
          : null;
      rows.push({
        id,
        sku: p?.sku ?? first.sku ?? null,
        name: p?.name ?? first.name ?? `#${id}`,
        originPrice,
        currentPrice,
        netPct,
        changes: evs.length,
        isNew: first.type === "new",
        lastDate: evs[evs.length - 1]?.date ?? "",
      });
    }
    rows.sort((a, b) => {
      if (a.netPct == null && b.netPct == null) return 0;
      if (a.netPct == null) return 1;
      if (b.netPct == null) return -1;
      return Math.abs(b.netPct) - Math.abs(a.netPct);
    });
    return rows;
  }, [eventsById, productsById]);

  // 冇變化嘅原點貨品(只喺開關開咗嗰陣顯示)
  const unchangedRows = useMemo(() => {
    if (!showUnchanged) return [];
    const rows: NetRow[] = [];
    for (const p of products) {
      if (eventsById.has(p.id)) continue;
      if (p.price == null) continue;
      // 原點前已存在(added 冇記錄當係)
      if (p.added && p.added > originDate) continue;
      rows.push({
        id: p.id,
        sku: p.sku,
        name: p.name,
        originPrice: p.price,
        currentPrice: p.price,
        netPct: 0,
        changes: 0,
        isNew: false,
        lastDate: p.lastSeen ?? "",
      });
    }
    rows.sort((a, b) => String(a.sku ?? "").localeCompare(String(b.sku ?? ""), undefined, { numeric: true }));
    return rows;
  }, [showUnchanged, products, eventsById, originDate]);

  const summary = useMemo(() => {
    let up = 0;
    let down = 0;
    let news = 0;
    for (const d of periodDays) {
      for (const c of d.changes ?? []) {
        if (c.type === "up") up++;
        else if (c.type === "down") down++;
        else if (c.type === "new") news++;
      }
    }
    return { up, down, news, total: up + down + news };
  }, [periodDays]);

  const allRows = [...changedRows, ...unchangedRows];
  const shown = expanded ? allRows : allRows.slice(0, PREVIEW_COUNT);

  const monthLabel = (ym: string) => {
    const [y, m] = ym.split("-").map(Number);
    const oy = originDate.slice(0, 4);
    return `${y === Number(oy) ? "" : y + "年"}${m}月`;
  };

  return (
    <div>
      {/* 月份揀選 */}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {months.map((ym) => (
          <button
            key={ym}
            onClick={() => {
              setSelectedYm(ym);
              setExpanded(false);
            }}
            className={`rounded px-3 py-1.5 text-sm transition ${
              selectedYm === ym
                ? "bg-slate-900 font-semibold text-white"
                : "text-slate-600 ring-1 ring-slate-200 hover:text-slate-900"
            }`}
          >
            至{monthLabel(ym)}
            {ym === currentYm && " (今月)"}
          </button>
        ))}
      </div>

      {/* 期間說明 + 摘要 */}
      <div className="mb-4 rounded-lg border border-slate-200 px-4 py-3">
        <p className="text-sm text-slate-700">
          <span className="font-semibold">原點 {originDate}</span>
          <span className="text-slate-400">(第一次抓取)</span>
          <span className="mx-2 text-slate-300">→</span>
          <span className="font-semibold">{periodEnd}</span>
          {selectedYm === currentYm && <span className="ml-1 text-xs text-slate-400">(今日)</span>}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          期間記錄 {summary.total} 項:加價 {summary.up} · 減價 {summary.down} · 新貨 {summary.news} ·
          有變化貨品 {changedRows.length} 件
        </p>
      </div>

      <div className="mb-3">
        <label className="flex cursor-pointer items-center gap-1.5 text-sm text-slate-500">
          <input
            type="checkbox"
            checked={showUnchanged}
            onChange={(e) => setShowUnchanged(e.target.checked)}
            className="h-4 w-4 rounded accent-slate-700"
          />
          顯示冇變化貨品
        </label>
      </div>

      {allRows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-400">
          呢段期間內冇任何價錢變化。
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
          {shown.map((r) => {
            const img = thumbUrl(r.sku);
            return (
              <li key={`${r.id}-${r.isNew ? "new" : "ch"}`} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                {img ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={img}
                    alt=""
                    className="h-9 w-9 shrink-0 rounded border border-slate-200 bg-white object-contain"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-xs text-slate-300">
                    —
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <button
                    onClick={() => onOpenProduct(r.id)}
                    className="block max-w-full truncate text-left text-sm font-medium text-slate-800 underline-offset-2 hover:underline"
                    title={r.name}
                  >
                    {r.name}
                  </button>
                  <div className="text-xs text-slate-400">
                    貨號 {r.sku ?? "—"}
                    {r.isNew && <span className="ml-2 text-sky-700">期間新貨</span>}
                    {!r.isNew && r.changes > 0 && (
                      <span className="ml-2">改價 {r.changes} 次</span>
                    )}
                    {!r.isNew && r.changes === 0 && <span className="ml-2">冇變化</span>}
                  </div>
                </div>
                <div className="shrink-0 text-right text-sm">
                  {r.isNew ? (
                    <span className="font-semibold text-slate-900">{fmtPrice(r.currentPrice)}</span>
                  ) : (
                    <>
                      <span className="text-slate-400">{fmtPrice(r.originPrice)}</span>
                      <span className="mx-1 text-slate-300">→</span>
                      <span className="font-semibold text-slate-900">{fmtPrice(r.currentPrice)}</span>
                    </>
                  )}
                  <div
                    className={`text-xs font-semibold ${
                      (r.netPct ?? 0) > 0
                        ? "text-rose-600"
                        : (r.netPct ?? 0) < 0
                          ? "text-emerald-600"
                          : "text-slate-400"
                    }`}
                  >
                    {r.netPct != null
                      ? `${r.netPct > 0 ? "+" : ""}${r.netPct.toFixed(2)}%`
                      : r.isNew
                        ? "新貨"
                        : ""}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {allRows.length > PREVIEW_COUNT && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-2 w-full rounded-lg border border-slate-200 py-2 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900"
        >
          {expanded ? "收起" : `顯示全部 ${allRows.length} 件`}
        </button>
      )}

      <p className="mt-2 text-xs text-slate-400">
        原點價 = 原點日之後第一次有記錄嘅價錢前值;總變幅 = 現價對原點價。撳貨品名睇逐日明細。
      </p>
    </div>
  );
}
