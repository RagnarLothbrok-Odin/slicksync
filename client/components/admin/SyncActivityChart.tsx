"use client";

import { memo } from "react";
import {
    Area,
    AreaChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { CHART_TOOLTIP_LABEL_STYLE, CHART_TOOLTIP_STYLE } from "@/lib/chartTooltip";

// The dashboard's sync-activity chart, in its own module so the charting
// library loads only when this actually renders. recharts is a 400KB
// script, and the dashboard is the page the app opens on: shipping it in
// the first-load bundle meant every cold start on a phone parsed and
// compiled a charting library before it could respond to a tap. Loaded
// through next/dynamic from the page instead - the frame appears with the
// rest of the dashboard and the chart fills in a beat later.

export interface SyncStatusData {
    syncs: number;
    time: string;
}

const CHART_LABEL_STYLE = CHART_TOOLTIP_LABEL_STYLE;

export const SyncActivityChart = memo(function SyncActivityChartLocal({
    data,
}: {
    data: SyncStatusData[];
}) {
    return (
        <ResponsiveContainer height="100%" width="100%">
            <AreaChart data={data}>
                <defs>
                    <linearGradient id="colorSyncs" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0} />
                    </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--color-surface-border)" strokeDasharray="3 3" />
                <XAxis dataKey="time" fontSize={11} stroke="var(--color-text-subtle)" />
                <YAxis fontSize={11} stroke="var(--color-text-subtle)" />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} labelStyle={CHART_LABEL_STYLE} />
                <Area
                    dataKey="syncs"
                    fill="url(#colorSyncs)"
                    fillOpacity={1}
                    stroke="var(--color-primary)"
                    strokeWidth={2}
                    type="monotone"
                />
            </AreaChart>
        </ResponsiveContainer>
    );
});
