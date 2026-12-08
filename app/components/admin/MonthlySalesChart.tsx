"use client";

import { useState } from "react";

export interface MonthlyChartPoint {
  key: string;
  label: string;
  fullLabel: string;
  revenue: number;
  orderCount: number;
}

function formatShortRupiah(value: number) {
  if (value === 0) return "Rp0";
  if (value >= 1_000_000) return `Rp${(value / 1_000_000).toFixed(1)}jt`;
  if (value >= 1_000) return `Rp${Math.round(value / 1_000)}k`;
  return `Rp${value}`;
}

function formatRupiah(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function MonthlySalesChart({ data }: { data: MonthlyChartPoint[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(data.length - 1);

  const width = 640;
  const height = 220;
  const padLeft = 58;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 34;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const rawMax = Math.max(...data.map((d) => d.revenue), 100_000);
  const maxVal = Math.ceil(rawMax / 200_000) * 200_000;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));

  const points = data.map((d, i) => {
    const x = padLeft + (data.length > 1 ? (i / (data.length - 1)) * chartW : chartW / 2);
    const y = padTop + chartH - (d.revenue / maxVal) * chartH;
    return { ...d, x, y };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
    .join(" ");

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${padTop + chartH} L ${points[0].x} ${padTop + chartH} Z`
      : "";

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Penjualan Bulanan</h2>
          <p className="text-xs text-slate-500">
            Pergerakan pendapatan bersih dalam 6 bulan terakhir (siap rapat bulanan)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activePoint && (
            <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-1 text-right">
              <p className="text-[11px] font-medium text-blue-700">{activePoint.fullLabel}</p>
              <p className="text-xs font-bold text-slate-900">
                {formatRupiah(activePoint.revenue)}{" "}
                <span className="font-normal text-slate-500">
                  ({activePoint.orderCount} lunas)
                </span>
              </p>
            </div>
          )}
          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">
            6 bulan
          </span>
        </div>
      </div>

      <div className="mt-4 w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full min-w-[460px]">
          <defs>
            <linearGradient id="monthlyRevenueGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Grid horizontal & label sumbu Y */}
          {yTicks.map((tick) => {
            const y = padTop + chartH - (tick / maxVal) * chartH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#f1f5f9"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px]"
                >
                  {formatShortRupiah(tick)}
                </text>
              </g>
            );
          })}

          {/* Area & garis */}
          {areaPath && <path d={areaPath} fill="url(#monthlyRevenueGrad)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#2563eb"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Titik per bulan & label sumbu X */}
          {points.map((p, idx) => {
            const isHovered = hoveredIdx === idx;
            return (
              <g
                key={p.key}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
              >
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isHovered ? 6 : 4}
                  fill="#ffffff"
                  stroke="#2563eb"
                  strokeWidth={isHovered ? 3 : 2}
                />
                <text
                  x={p.x}
                  y={height - 10}
                  textAnchor="middle"
                  className={`text-[11px] ${
                    isHovered ? "fill-blue-600 font-semibold" : "fill-slate-500"
                  }`}
                >
                  {p.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}