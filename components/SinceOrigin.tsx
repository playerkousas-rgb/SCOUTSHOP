"use client";

import { useMemo, useState } from "react";
import {
  fmtPrice,
  thumbUrl,
  type ChangeRecord,
  type DayRecord,
  type ProductRecord,
} from "@/lib/types";

/** 香港今日(YYYY-MM-DD) */
function hkTodayStr(): string {
  try {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Hong_Kong" });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** 重放事件:某件貨喺某一日嘅價錢(用最近一次 ≤ 該日嘅記錄;未有記錄就用第一次改價前值) */
function priceAt(
  evs: (ChangeRecord & { date: string })[] | undefined,
  date: string,
  catalogPrice: number | null | undefined,
): number | null {
  if (!evs || evs.length === 0) return catalogPrice ?? null;
  const withPrice = evs.filter((e) => e.date <= date && e.price != null);
  if (withPrice.length) return withPrice[withPrice.length - 1].price ?? null;
  return evs[0].old ?? catalogPrice ?? null;
}

interface NetRow {
  id: number;
  sku: string | null;
  name: string;
  originPrice: number | null;
  asOfPrice: number | null;
  netPct: number | null;
  changes: number;
  isNew: boolean; // 期間先出現嘅新貨
  changed: boolean;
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

  const latestRecord = useMemo(() => {
    let max = originDate;
    for (const d of days) if (d.date > max) max = d.date;
    return max;
  }, [days, originDate]);

  // 日期軸:所有有記錄嘅日子 + 今日(新到舊)
  const recordedDays = useMemo(() => {
    const s = new Set<string>(days.map((d) => d.date));
    s.add(today);
    return [...s].sort((a, b) => (a < b ? 1 : -1));
  }, [days, today]);

  const [selected, setSelected] = useState<string>(today);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [expanded, setExpanded] = useState(false);

  // 全歷史事件(時間正序,連日期)— 用嚟重放任何一日嘅價錢
  const allEventsById = useMemo(() => {
    const m = new Map<number, (ChangeRecord & { date: string })[]>();
    for (const d of [...days].sort((a, b) => (a.date < b.date ? -1 : 1))) {
      for (const c of d.changes ?? []) {
        if (!m.has(c.id)) m.set(c.id, []);
        m.get(c.id)!.push({ ...c, date: d.date });
      }
    }
    return m;
  }, [days]);

  const productsById = useMemo(() => {
    const m = new Map<number, ProductRecord>();
    for (const p of products) m.set(p.id, p);
    return m;
  }, [products]);

  const valid = selected >= originDate;
  // 揀咗冇記錄嘅日子(例如將來/漏咗嗰日):實際用到嗰日之前最近嘅記錄
  const effectiveEnd = useMemo(() => {
    let end = "";
    for (const d of days) if (d.date <= selected && d.date > end) end = d.date;
    return end || originDate;
  }, [days, selected, originDate]);
  const clamped = selected !== effectiveEnd;

  const periodDays = useMemo(
    () => days.filter((d) => d.date >= originDate && d.date <= effectiveEnd),
    [days, originDate, effectiveEnd],
  );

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

  // 淨變化 rows:原點價 → 揀選日價
  const rows = useMemo(() => {
    const changed: NetRow[] = [];
    const unchanged: NetRow[] = [];
    for (const p of products) {
      const evs = allEventsById.get(p.id);
      const firstEv = evs?.[0];
      const existedAtOrigin = !(
        firstEv && firstEv.type === "new" && firstEv.date > originDate
      );
      const isNew =
        !!firstEv &&
        firstEv.type === "new" &&
        firstEv.date > originDate &&
        firstEv.date <= effectiveEnd;
      if (!existedAtOrigin && !isNew) continue; // 揀選日嗰陣仲未出現

      const originPrice = existedAtOrigin
        ? priceAt(evs, originDate, p.price)
        : null;
      const asOfPrice = priceAt(evs, effectiveEnd, p.price);
      const changes =
        evs?.filter((e) => e.date > originDate && e.date <= effectiveEnd).length ?? 0;
      const netPct =
        originPrice != null && asOfPrice != null && originPrice !== 0
          ? Math.round((asOfPrice / originPrice - 1) * 10000) / 100
          : null;
      const row: NetRow = {
        id: p.id,
        sku: p.sku ?? firstEv?.sku ?? null,
        name: p.name ?? firstEv?.name ?? `#${p.id}`,
        originPrice,
        asOfPrice,
        netPct,
        changes,
        isNew,
        changed: isNew || originPrice !== asOfPrice,
      };
      (row.changed ? changed : unchanged).push(row);
    }
    changed.sort((a, b) => {
      if (a.netPct == null && b.netPct == null) return 0;
      if (a.netPct == null) return 1;
      if (b.netPct == null) return -1;
      return Math.abs(b.netPct) - Math.abs(a.netPct);
    });
    unchanged.sort((a, b) =>
      String(a.sku ?? "").localeCompare(String(b.sku ?? ""), undefined, { numeric: true }),
    );
    return { changed, unchanged };
  }, [products, allEventsById, originDate, effectiveEnd]);

  const allRows = showUnchanged ? [...rows.changed, ...rows.unchanged] : rows.changed;
  const shown = expanded ? allRows : allRows.slice(0, PREVIEW_COUNT);

  const chipLabel = (d: string) => {
    const [, mm, dd] = d.split("-");
    return `${Number(mm)}/${Number(dd)}`;
  };

  return (
    <div>
      {/* 日期軸 */}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <label className="text-sm text-slate-500">揀日子:</label>
        <input
          type="date"
          value={selected}
          min={originDate}
          onChange={(e) => {
            if (e.target.value) {
              setSelected(e.target.value);
              setExpanded(false);
            }
          }}
          className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-slate-500"
        />
        <span className="text-xs text-slate-400">有記錄嘅日子:</span>
        <div className="flex min-w-full gap-1.5 overflow-x-auto pb-1 sm:min-w-0 sm:flex-1">
          {recordedDays.map((d) => (
            <button
              key={d}
              title={d === today ? `${d}(今日)` : d}
              onClick={() => {
                setSelected(d);
                setExpanded(false);
              }}
              className={`shrink-0 rounded px-2.5 py-1 text-sm transition ${
                selected === d
                  ? "bg-slate-900 font-semibold text-white"
                  : "text-slate-600 ring-1 ring-slate-200 hover:text-slate-900"
              }`}
            >
              {chipLabel(d)}
              {d === today && " 今日"}
            </button>
          ))}
        </div>
      </div>

      {/* 期間說明 + 摘要 */}
      {valid ? (
        <div className="mb-4 rounded-lg border border-slate-200 px-4 py-3">
          <p className="text-sm text-slate-700">
            <span className="font-semibold">原點 {originDate}</span>
            <span className="text-slate-400">(第一次抓取)</span>
            <span className="mx-2 text-slate-300">→</span>
            <span className="font-semibold">{selected}</span>
            {selected === today && <span className="ml-1 text-xs text-slate-400">(今日)</span>}
          </p>
          {clamped && (
            <p className="mt-1 text-sm text-amber-700">
              揀選日子之前最近嘅記錄係 {effectiveEnd},以下用佢計。
            </p>
          )}
          <p className="mt-1 text-sm text-slate-600">
            期間記錄 {summary.total} 項:加價 {summary.up} · 減價 {summary.down} · 新貨{" "}
            {summary.news} · 有變化貨品 {rows.changed.length} 件
          </p>
        </div>
      ) : (
        <div className="mb-4 rounded-lg border border-slate-200 px-4 py-3 text-sm text-slate-600">
          揀選日子({selected})早過原點({originDate}),嗰陣仲未有記錄。請揀 {originDate}
          或之後嘅日子。
        </div>
      )}

      {valid && (
        <>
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
              由 {originDate} 到 {effectiveEnd} 冇任何價錢變化。
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
              {shown.map((r) => {
                const img = thumbUrl(r.sku);
                return (
                  <li
                    key={`${r.id}-${r.isNew ? "new" : "ch"}`}
                    className="flex items-center gap-3 px-3 py-2.5 sm:px-4"
                  >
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
                        <span className="font-semibold text-slate-900">
                          {fmtPrice(r.asOfPrice)}
                        </span>
                      ) : (
                        <>
                          <span className="text-slate-400">{fmtPrice(r.originPrice)}</span>
                          <span className="mx-1 text-slate-300">→</span>
                          <span className="font-semibold text-slate-900">
                            {fmtPrice(r.asOfPrice)}
                          </span>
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
            原點價 = 原點日嗰陣嘅價;右邊 = 揀選日嗰陣嘅價(用最近一次記錄重放計)。撳貨品名睇逐日明細。
          </p>
        </>
      )}
    </div>
  );
}
