import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { monthName } from "@/lib/format";

/** Rounded black bars over a dotted grid. */
export function MonthlyBars({ data, name, format }: {
  data: { month: string; value: number }[];
  name: string;
  format?: (value: number) => string;
}) {
  return (
    <div className="h-56" role="img" aria-label={`${name} per month for the last ${data.length} months`}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#d9d9dc" strokeDasharray="2 4" />
          <XAxis dataKey="month" tickFormatter={monthName} axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={44} tick={{ fontSize: 11 }}
            tickFormatter={(v: number) => Intl.NumberFormat("en", { notation: "compact" }).format(v)} />
          <Tooltip
            cursor={{ fill: "#f5f5f6" }}
            labelFormatter={(label) => monthName(String(label))}
            formatter={(value) => [format ? format(Number(value)) : value, name]}
            contentStyle={{ border: 0, borderRadius: 12, background: "#0d0d0e", color: "#fff", fontSize: 12 }}
            itemStyle={{ color: "#fff" }}
          />
          <Bar dataKey="value" fill="#0d0d0e" radius={[8, 8, 8, 8]} maxBarSize={10} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Share of a whole, as labelled bars: readable without relying on colour. */
export function Distribution({ items }: { items: { label: string; value: number }[] }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  return (
    <ul className="space-y-3 text-sm">
      {items.map((item) => (
        <li key={item.label}>
          <div className="mb-1.5 flex justify-between">
            <span>{item.label}</span>
            <span className="font-semibold">{item.value}</span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full bg-primary" style={{ width: total ? `${(item.value / total) * 100}%` : 0 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
