"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatMoney } from "@/lib/utils";

/** sales trend data points for the last N days */
export interface SalesTrendPoint {
  date: string;
  orders: number;
  revenue: number;
}

export interface SalesTrendChartProps {
  data: SalesTrendPoint[];
  className?: string;
}

/** Sales trend chart: area chart (revenue + order count, dual metric) */
export function SalesTrendChart({ data, className }: SalesTrendChartProps) {
  return (
    <div className={className} style={{ width: "100%", height: 300 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#17191D" stopOpacity={0.18} />
              <stop offset="95%" stopColor="#17191D" stopOpacity={0.015} />
            </linearGradient>
            <linearGradient id="ordersFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#9AA3AD" stopOpacity={0.2} />
              <stop offset="95%" stopColor="#9AA3AD" stopOpacity={0.015} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E8EC" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 12, fill: "#636B76" }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: string) => v.slice(5)}
          />
          <YAxis
            yAxisId="revenue"
            tick={{ fontSize: 12, fill: "#636B76" }}
            tickLine={false}
            axisLine={false}
            width={64}
            tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))}
          />
          <YAxis yAxisId="orders" orientation="right" hide />
          <Tooltip
            formatter={(value, name) => {
              if (name === "营收") return [formatMoney(Number(value), "CNY"), name];
              return [value, name];
            }}
            labelFormatter={(label) => `日期：${String(label)}`}
            contentStyle={{ borderRadius: 8, border: "1px solid #E5E8EC", fontSize: 13 }}
          />
          <Area
            yAxisId="revenue"
            type="monotone"
            dataKey="revenue"
            name="营收"
            stroke="#17191D"
            strokeWidth={2}
            fill="url(#revenueFill)"
          />
          <Area
            yAxisId="orders"
            type="monotone"
            dataKey="orders"
            name="订单数"
            stroke="#9AA3AD"
            strokeWidth={2}
            fill="url(#ordersFill)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
