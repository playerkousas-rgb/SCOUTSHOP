"use client";

import { useMemo, useState } from "react";
import {
  fmtPct,
  fmtPrice,
  thumbUrl,
  weekdayZh,
  type ChangeRecord,
  type ChangeType,
  type DayRecord,
} from "@/lib/types";

type Filter = "all" | "up" | "down" | "new";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "up", label: "加價" },
  { key: "down", label: "減價" },
  { key: "new", label: "新貨" },
];

const PREVIEW_COUNT = 8;

export default function Timeline({
  days,
  onOpenProduct,
}: {
  days: DayRecord[];
  onOpenProduct: (id: number) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [showNoChange, setShowNoChange] = useState(true);

  const sorted = useMemo(
    () => [...days].sort((a, b) => (a.date < b.date ? 1 : -1)),
    [days],
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded px-3 py-1.5 text-sm transition ${
              filter === f.key
                ? "bg-slate-900 font-semibold text-white"
                : "text-slate-600 ring-1 ring-slate-200 hover:text-slate-900"
            }`}
          >
            {f.label}
          </button>
        ))}
        <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-sm text-slate-500">
          <input
            type="checkbox"
            checked={showNoChange}
            onChange={(e) => setShowNoChange(e.target.checked)}
            className="h-4 w-4 rounded accent-slate-700"
          />
          顯示冇變化日子
        </label>
      </div>

      {sorted.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-400">
          未有任何記錄,第一次抓取之後就會有資料。
        </div>
      )}

      <div className="space-y-4">
        {sorted.map((day) => (
          <DayCard
            key={day.date}
            day={day}
            filter={filter}
            showNoChange={showNoChange}
            onOpenProduct={onOpenProduct}
          />
        ))}
      </div>
    </div>
  );
}

function DayCard({
  day,
  filter,
  showNoChange,
  onOpenProduct,
}: {
  day: DayRecord;
  filter: Filter;
  showNoChange: boolean;
  onOpenProduct: (id: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const changes: ChangeRecord[] = day.changes ?? [];
  const filtered = changes.filter((c) => filter === "all" || c.type === filter);
  const shown = expanded ? filtered : filtered.slice(0, PREVIEW_COUNT);

  if (changes.length === 0 && !showNoChange) return null;
  if (changes.length > 0 && filtered.length === 0) return null;

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 px-4 py-2.5">
        <h3 className="text-sm font-bold text-slate-900">
          {day.date}
          <span className="ml-1.5 text-xs font-normal text-slate-400">
            {weekdayZh(day.date)}
          </span>
        </h3>
        {changes.length === 0 ? (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-500">
            冇變化
          </span>
        ) : (
          <span className="rounded bg-rose-50 px-1.5 py-0.5 text-xs font-semibold text-rose-700">
            {changes.length} 項變化
          </span>
        )}
        {typeof day.totalScraped === "number" && (
          <span className="ml-auto text-xs text-slate-400">
            抄到 {day.totalScraped} 件
            {day.apiTotal != null && day.apiTotal !== day.totalScraped && (
              <span className="ml-1 text-amber-600">(網站報 {day.apiTotal})</span>
            )}
          </span>
        )}
      </header>

      {changes.length === 0 ? (
        <p className="px-4 py-3 text-sm text-slate-400">呢日所有貨品價錢都冇變。</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map((c) => (
            <ChangeRow key={`${c.id}-${c.type}-${c.price}`} change={c} onOpenProduct={onOpenProduct} />
          ))}
        </ul>
      )}

      {filtered.length > PREVIEW_COUNT && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full border-t border-slate-100 py-2 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900"
        >
          {expanded ? "收起" : `顯示全部 ${filtered.length} 項`}
        </button>
      )}
    </section>
  );
}

function ChangeRow({
  change: c,
  onOpenProduct,
}: {
  change: ChangeRecord;
  onOpenProduct: (id: number) => void;
}) {
  const img = thumbUrl(c.sku);
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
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
          onClick={() => onOpenProduct(c.id)}
          className="block max-w-full truncate text-left text-sm font-medium text-slate-800 hover:text-slate-900 hover:underline underline-offset-2"
          title={c.name}
        >
          {c.name}
        </button>
        <div className="text-xs text-slate-400">
          貨號 {c.sku ?? "—"}
          {c.type === "new" && c.originalPrice != null && (
            <span className="ml-2">原價 {fmtPrice(c.originalPrice)}</span>
          )}
        </div>
      </div>

      <div className="shrink-0 text-right">
        <div className="text-sm">
          {c.type !== "new" && c.old != null && (
            <span className="text-slate-400 line-through">{fmtPrice(c.old)}</span>
          )}
          {c.type !== "new" && <span className="mx-1 text-slate-300">→</span>}
          <span
            className={`font-bold ${
              c.type === "up"
                ? "text-rose-700"
                : c.type === "down"
                  ? "text-emerald-700"
                  : "text-slate-900"
            }`}
          >
            {fmtPrice(c.price)}
          </span>
        </div>
        {c.type !== "new" && c.pct != null && (
          <div
            className={`text-xs font-semibold ${
              c.type === "up" ? "text-rose-600" : "text-emerald-600"
            }`}
          >
            {fmtPct(c.pct)}
          </div>
        )}
      </div>
    </li>
  );
}

function TypeBadge({ type }: { type: ChangeType }) {
  if (type === "new")
    return (
      <span className="rounded bg-sky-50 px-1.5 py-0.5 text-xs font-semibold text-sky-700">
        新貨
      </span>
    );
  if (type === "up")
    return (
      <span className="rounded bg-rose-50 px-1.5 py-0.5 text-xs font-semibold text-rose-700">
        加價
      </span>
    );
  return (
    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-semibold text-emerald-700">
      減價
    </span>
  );
}
