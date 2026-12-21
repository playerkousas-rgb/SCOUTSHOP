"use client";

import { useEffect } from "react";
import { fmtPct, fmtPrice, thumbUrl } from "@/lib/types";
import type { ProductEvent } from "./TrackerApp";
import type { ProductRecord } from "@/lib/types";

export default function ProductDetail({
  product,
  events,
  onClose,
}: {
  product: ProductRecord;
  events: ProductEvent[];
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const img = thumbUrl(product.sku);
  const discounted =
    product.originalPrice != null &&
    product.price != null &&
    product.price < product.originalPrice;
  // 新嘅喺上
  const shown = [...events].reverse();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
    >
      <div
        className="max-h-[88vh] w-full overflow-y-auto rounded-t-xl border border-slate-200 bg-white sm:max-w-lg sm:rounded-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-start gap-3 border-b border-slate-200 bg-white px-4 py-3">
          {img && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={img}
              alt=""
              className="h-12 w-12 shrink-0 rounded border border-slate-200 object-contain"
            />
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold leading-snug text-slate-900">{product.name}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              貨號 {product.sku ?? "—"}
              {product.label && <span> · {product.label}</span>}
            </p>
          </div>
          <button
            onClick={onClose}
            className="shrink-0 rounded px-2 py-1 text-sm text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="關閉"
          >
            ✕
          </button>
        </div>

        <div className="px-4 py-3">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="text-2xl font-bold text-slate-900">{fmtPrice(product.price)}</span>
            {discounted && (
              <span className="text-sm text-slate-400 line-through">
                {fmtPrice(product.originalPrice)}
              </span>
            )}
            <span className="text-sm text-slate-500">
              改價 {events.filter((e) => e.type !== "new").length} 次
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            追蹤開始 {product.added ?? "—"} · 最近出現 {product.lastSeen ?? "—"}
          </p>

          <a
            href={`https://store.scout.org.hk/products/${product.id}`}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-sm text-slate-600 underline underline-offset-2 hover:text-slate-900"
          >
            喺商店開啟
          </a>

          <h3 className="mb-2 mt-5 text-sm font-bold text-slate-900">改價記錄</h3>
          {shown.length === 0 ? (
            <p className="text-sm text-slate-500">
              追蹤以來({product.added ?? "—"} 起)冇改過價。
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {shown.map((e, i) => (
                <li key={i} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="w-24 shrink-0 text-sm text-slate-500">{e.date}</span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold ${
                      e.type === "up"
                        ? "bg-rose-50 text-rose-700"
                        : e.type === "down"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-sky-50 text-sky-700"
                    }`}
                  >
                    {e.type === "up" ? "加價" : e.type === "down" ? "減價" : "新貨"}
                  </span>
                  <span className="min-w-0 flex-1 text-right text-sm">
                    {e.type !== "new" && e.old != null && (
                      <span className="text-slate-400 line-through">{fmtPrice(e.old)}</span>
                    )}
                    {e.type !== "new" && <span className="mx-1 text-slate-300">→</span>}
                    <span className="font-semibold text-slate-900">{fmtPrice(e.price)}</span>
                    {e.type !== "new" && e.pct != null && (
                      <span
                        className={`ml-1 text-xs font-semibold ${
                          e.type === "up" ? "text-rose-600" : "text-emerald-600"
                        }`}
                      >
                        {fmtPct(e.pct)}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-slate-400">
            舊價係嗰件貨最近一次有記錄嘅價錢。
          </p>
        </div>
      </div>
    </div>
  );
}
