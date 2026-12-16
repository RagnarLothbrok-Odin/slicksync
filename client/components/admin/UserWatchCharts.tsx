"use client";

// The per-person Watch Time and Content Breakdown charts, loaded apart from the page
// so recharts is not part of its first load. The page keeps the fixed-height box.

import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import {
    CHART_TOOLTIP_LABEL_STYLE as TOOLTIP_LABEL_STYLE,
    CHART_TOOLTIP_STYLE as TOOLTIP_STYLE,
} from "@/lib/chartTooltip";

export function WatchTimeChartBody({
    data,
    ticks,
    formatMinutes,
}: {
    data: Array<{ date: string; minutes: number }>;
    ticks: number[];
    formatMinutes: (minutes: number) => string;
}) {
    return (
        <ResponsiveContainer height="100%" width="100%">
            <AreaChart data={data}>
                <defs>
                    <linearGradient id="colorMinutes" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="5%" stopColor="var(--color-chart-1)" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="var(--color-chart-1)" stopOpacity={0} />
                    </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.1)" strokeDasharray="3 3" />
                <XAxis dataKey="date" fontSize={12} stroke="#64748b" />
                <YAxis
                    fontSize={12}
                    stroke="#64748b"
                    tickFormatter={(value) => {
                        if (value === 0) {
                            return "0m";
                        }
                        const h = Math.floor(value / 60);
                        const m = value % 60;
                        if (h === 0) {
                            return `${m}m`;
                        }
                        return m === 0 ? `${h}h` : `${h}h${m}m`;
                    }}
                    ticks={ticks}
                />
                <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value) => [formatMinutes(Number(value)), "Watch Time"]}
                    labelStyle={TOOLTIP_LABEL_STYLE}
                />
                <Area
                    dataKey="minutes"
                    fill="url(#colorMinutes)"
                    fillOpacity={1}
                    isAnimationActive={false}
                    stroke="var(--color-chart-1)"
                    strokeWidth={2}
                    type="monotone"
                />
            </AreaChart>
        </ResponsiveContainer>
    );
}

export function ContentBreakdownChartBody({
    data,
}: {
    data: Array<{ date: string; movies: number; series: number }>;
}) {
    return (
        <ResponsiveContainer height="100%" width="100%">
            <BarChart data={data}>
                <CartesianGrid stroke="rgba(255,255,255,0.1)" strokeDasharray="3 3" />
                <XAxis dataKey="date" fontSize={12} stroke="#64748b" />
                <YAxis fontSize={12} stroke="#64748b" />
                <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
                <Bar dataKey="movies" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="series" fill="var(--color-chart-2)" radius={[4, 4, 0, 0]} />
            </BarChart>
        </ResponsiveContainer>
    );
}
