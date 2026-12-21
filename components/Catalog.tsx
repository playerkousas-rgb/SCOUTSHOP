"use client";

import { useMemo, useState } from "react";
import {
  fmtPrice,
  storeUrl,
  thumbUrl,
  type DayRecord,
  type ProductRecord,
} from "@/lib/types";

type SortKey = "sku" | "name" | "price-asc" | "price-desc" | "lastSeen";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "sku", label: "貨號" },
  { key: "name", label: "名稱" },
  { key: "price-asc", label: "價錢 低→高" },
  { key: "price-desc", label: "價錢 高→低" },
  { key: "lastSeen", label: "最近出現" },
];

export default function Catalog({
  products,
  historyDays,
}: {
  products: ProductRecord[];
  historyDays: DayRecord[];
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("sku");
  const [openId, setOpenId] = useState<number | null>(null);

  // 每件貨嘅改價歷史(由 history 抽出)
  const historyById = useMemo(() => {
    const m = new Map<number, { date: string; type: string; old: number | null; price: number | null; pct: number | null }[]>();
    for (const d of [...historyDays].sort((a, b) => (a.date < b.date ? -1 : 1))) {
      for (const c of d.changes ?? []) {
        if (!m.has(c.id)) m.set(c.id, []);
        m.get(c.id)!.push({
          date: d.date,
          type: c.type,
          old: c.old ?? null,
          price: c.price,
          pct: c.pct ?? null,
        });
      }
    }
    return m;
  }, [historyDays]);

  const lastSeenMax = useMemo(() => {
    let max = "";
    for (const p of products) if ((p.lastSeen ?? "") > max) max = p.lastSeen ?? "";
    return max;
  }, [products]);

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    let list = products;
    if (kw) {
      list = list.filter(
        (p) =>
          p.name?.toLowerCase().includes(kw) ||
          p.sku?.toLowerCase().includes(kw) ||
          p.label?.toLowerCase().includes(kw) ||
          p.categories?.some((c) => c.toLowerCase().includes(kw)) ||
          String(p.id).includes(kw),
      );
    }
    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sort) {
        case "name":
          return (a.name ?? "").localeCompare(b.name ?? "", "zh-Hant");
        case "price-asc":
          return (a.price ?? Infinity) - (b.price ?? Infinity);
        case "price-desc":
          return (b.price ?? -Infinity) - (a.price ?? -Infinity);
        case "lastSeen":
          return (b.lastSeen ?? "").localeCompare(a.lastSeen ?? "");
        default:
          return String(a.sku ?? "").localeCompare(String(b.sku ?? ""), undefined, { numeric: true });
      }
    });
    return sorted;
  }, [products, q, sort]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜尋名稱 / 貨號 / 分類…"
          className="w-full flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 sm:w-auto sm:min-w-[240px]"
        />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500"
        >
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              排序:{s.label}
            </option>
          ))}
        </select>
        <span className="text-sm text-slate-400">{filtered.length} 件</span>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
            <tr>
              <th className="px-3 py-2.5 font-semibold">貨號</th>
              <th className="px-3 py-2.5 font-semibold">物品名稱</th>
              <th className="hidden px-3 py-2.5 font-semibold sm:table-cell">分類/規格</th>
              <th className="px-3 py-2.5 text-right font-semibold">現價</th>
              <th className="hidden px-3 py-2.5 text-right font-semibold md:table-cell">
                最近出現
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((p) => {
              const open = openId === p.id;
              const discounted =
                p.originalPrice != null && p.price != null && p.price < p.originalPrice;
              const stale =
                !!p.lastSeen && !!lastSeenMax && p.lastSeen < lastSeenMax;
              const hist = historyById.get(p.id) ?? [];
              return (
                <FragmentRow
                  key={p.id}
                  product={p}
                  open={open}
                  discounted={discounted}
                  stale={stale}
                  history={hist}
                  onToggle={() => setOpenId(open ? null : p.id)}
                />
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-slate-400">
            {products.length === 0
              ? "未有任何貨品記錄。"
              : "搵唔到符合嘅貨品。"}
          </p>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-400">
        撳一下任何一行可以睇嗰件貨嘅改價歷史。
      </p>
    </div>
  );
}

function FragmentRow({
  product: p,
  open,
  discounted,
  stale,
  history,
  onToggle,
}: {
  product: ProductRecord;
  open: boolean;
  discounted: boolean;
  stale: boolean;
  history: { date: string; type: string; old: number | null; price: number | null; pct: number | null }[];
  onToggle: () => void;
}) {
  const img = thumbUrl(p.sku);
  return (
    <>
      <tr
        onClick={onToggle}
        className={`cursor-pointer transition hover:bg-sky-50/60 ${open ? "bg-sky-50/60" : ""}`}
      >
        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-slate-500">
          {p.sku ?? p.id}
        </td>
        <td className="px-3 py-2.5">
          <div className="flex items-center gap-2">
            {img && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={img}
                alt=""
                className="hidden h-8 w-8 rounded border border-slate-100 object-contain sm:block"
                loading="lazy"
              />
            )}
            <a
              href={storeUrl(p.id)}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-slate-800 hover:text-sky-700 hover:underline"
            >
              {p.name}
            </a>
            {discounted && (
              <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                減價中
              </span>
            )}
            {stale && (
              <span
                className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-400"
                title="最近一次抓取冇見到呢件貨(可能下架咗)"
              >
                今日冇見到
              </span>
            )}
          </div>
        </td>
        <td className="hidden max-w-[180px] truncate px-3 py-2.5 text-xs text-slate-400 sm:table-cell">
          {[...(p.categories ?? []), p.label].filter(Boolean).join(" · ")}
        </td>
        <td className="whitespace-nowrap px-3 py-2.5 text-right">
          <span className="font-semibold text-slate-800">{fmtPrice(p.price)}</span>
          {discounted && (
            <span className="ml-1.5 text-xs text-slate-400 line-through">
              {fmtPrice(p.originalPrice)}
            </span>
          )}
        </td>
        <td className="hidden whitespace-nowrap px-3 py-2.5 text-right text-xs text-slate-400 md:table-cell">
          {p.lastSeen ?? "—"}
        </td>
      </tr>
      {open && (
        <tr className="bg-sky-50/40">
          <td colSpan={5} className="px-6 py-3">
            {history.length === 0 ? (
              <p className="text-xs text-slate-400">
                呢件貨由 {p.added ?? "—"} 開始追蹤,一直冇改過價。
              </p>
            ) : (
              <ul className="space-y-1.5">
                {history.map((h, i) => (
                  <li key={i} className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-slate-500">{h.date}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        h.type === "up"
                          ? "bg-rose-100 text-rose-700"
                          : h.type === "down"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-sky-100 text-sky-700"
                      }`}
                    >
                      {h.type === "up" ? "加價" : h.type === "down" ? "減價" : "新貨"}
                    </span>
                    <span className="text-slate-600">
                      {h.old != null && (
                        <>
                          <span className="line-through">{fmtPrice(h.old)}</span> →{" "}
                        </>
                      )}
                      <b>{fmtPrice(h.price)}</b>
                      {h.pct != null && (
                        <span className={h.type === "up" ? "text-rose-500" : "text-emerald-500"}>
                          {" "}
                          ({h.pct > 0 ? "+" : ""}
                          {h.pct.toFixed(2)}%)
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
