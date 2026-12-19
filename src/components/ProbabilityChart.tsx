"use client";

import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface ChartBucket {
  label: string;
  probabilityPct: number;
  /** Bugünkü hedef aralığa göre konum — renklendirme için. */
  position: "below" | "inside" | "above";
}

const COLORS: Record<ChartBucket["position"], string> = {
  below: "var(--dove)",
  inside: "var(--muted)",
  above: "var(--hawk)",
};

/** Metinler sunucudan gelir — istemci bileşeni dil seçimini bilmez. */
export interface ProbabilityChartLabels {
  probability: string;
  band: string;
  /** "%" başta mı sonda mı, ondalık ayırıcı ne. */
  lang: "tr" | "en";
}

export function ProbabilityChart({
  data,
  labels,
}: {
  data: ChartBucket[];
  labels: ProbabilityChartLabels;
}) {
  const pct = (v: number, digits: number) => {
    const s = v.toFixed(digits);
    return labels.lang === "en" ? `${s}%` : `%${s.replace(".", ",")}`;
  };
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 8, left: 0 }} accessibilityLayer={false}>
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--muted)" }}
            interval={0}
            angle={-35}
            textAnchor="end"
            height={56}
            stroke="var(--border)"
          />
          <YAxis
            tick={{ fontSize: 11, fill: "var(--muted)" }}
            stroke="var(--border)"
            width={44}
            tickFormatter={(v: number) => pct(v, 0)}
          />
          <Tooltip
            cursor={{ fill: "var(--accent-soft)" }}
            contentStyle={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              color: "var(--foreground)",
              fontSize: 13,
            }}
            formatter={(value) => [pct(Number(value), 1), labels.probability]}
            labelFormatter={(label) => `${labels.band}: ${String(label)}`}
          />
          <Bar dataKey="probabilityPct" radius={[3, 3, 0, 0]}>
            {data.map((d, i) => (
              <Cell key={i} fill={COLORS[d.position]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
