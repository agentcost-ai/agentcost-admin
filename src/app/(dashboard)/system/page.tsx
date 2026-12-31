"use client";

import { useEffect, useState, useCallback } from "react";
import {
  getSystemHealth,
  getIngestionStats,
  type SystemHealth,
  type IngestionStat,
} from "@/lib/api";
import { formatNumber, formatDateTime, timeAgo } from "@/lib/utils";
import {
  PageHeader,
  StatCard,
  DataTable,
  Thead,
  Th,
  Td,
  Badge,
  LoadingState,
} from "@/components/ui/shared";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from "recharts";
import { RefreshCw } from "lucide-react";

export default function SystemPage() {
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [ingestion, setIngestion] = useState<IngestionStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [h, i] = await Promise.all([
        getSystemHealth(),
        getIngestionStats("7d"),
      ]);
      setHealth(h);
      setIngestion(i);
    } catch (err) {
      console.error("Failed to load system data:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function refresh() {
    setRefreshing(true);
    loadData();
  }

  if (loading)
    return (
      <div className="p-4 sm:p-6">
        <LoadingState />
      </div>
    );
  if (!health) return null;

  return (
    <div className="p-4 sm:p-6 max-w-350">
      <PageHeader
        title="System"
        description="Service health, database size and event ingestion"
        actions={
          <button
            onClick={refresh}
            disabled={refreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-zinc-400 border border-zinc-800 rounded-lg hover:text-zinc-200 hover:border-zinc-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        }
      />

      {/* Summary stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <StatCard
          label="Events, 24 hours"
          value={formatNumber(health.ingestion.events_24h)}
          sub={
            health.ingestion.last_event_at
              ? `Last received ${timeAgo(health.ingestion.last_event_at)}`
              : "None received yet"
          }
        />
        <StatCard
          label="Failed events, 24 hours"
          value={formatNumber(health.ingestion.errors_24h)}
          sub="Calls agents reported as failed"
          href="/incidents"
        />
        <StatCard
          label="Failure rate, 24 hours"
          value={`${health.ingestion.error_rate_24h.toFixed(2)}%`}
          sub={rateLabel(health.ingestion.error_rate_24h)}
        />
        <StatCard
          label="Models with prices"
          value={formatNumber(health.pricing.total_models)}
          href="/pricing"
        />
      </div>

      {/* Table counts & health signals */}
      <div className="grid md:grid-cols-2 gap-6 mb-6">
        <div className="min-w-0">
          <h3 className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium mb-3">
            Rows per table
          </h3>
          <DataTable tableClassName="min-w-0">
            <Thead>
              <tr>
                <Th>Table</Th>
                <Th className="text-right">Rows</Th>
              </tr>
            </Thead>
            <tbody>
              {Object.entries(health.database.tables)
                .sort(([, a], [, b]) => b - a)
                .map(([table, count]) => (
                <tr key={table} className="hover:bg-zinc-800/30">
                  <Td>
                    <span className="font-mono text-xs text-zinc-300">
                      {table}
                    </span>
                  </Td>
                  <Td className="text-right font-mono text-xs">
                    {formatNumber(count)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>

        <div className="min-w-0">
          <h3 className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium mb-3">
            Health
          </h3>
          <div className="space-y-2">
            <div className="flex items-center justify-between px-3 py-2.5 bg-zinc-900/30 border border-zinc-800/50 rounded-lg">
              <span className="text-xs text-zinc-400">Status</span>
              <Badge
                variant={
                  health.status === "operational" ? "success" : "warning"
                }
              >
                {health.status.charAt(0).toUpperCase() + health.status.slice(1)}
              </Badge>
            </div>
            <div className="flex items-center justify-between px-3 py-2.5 bg-zinc-900/30 border border-zinc-800/50 rounded-lg">
              <span className="text-xs text-zinc-400">Database</span>
              <Badge variant={health.database.connected ? "success" : "danger"}>
                {health.database.connected ? "Connected" : "Disconnected"}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-3 px-3 py-2.5 bg-zinc-900/30 border border-zinc-800/50 rounded-lg">
              <span className="text-xs text-zinc-400 shrink-0">
                Last event received
              </span>
              <span
                className="text-xs text-zinc-300 text-right"
                title={formatDateTime(health.ingestion.last_event_at)}
              >
                {health.ingestion.last_event_at
                  ? timeAgo(health.ingestion.last_event_at)
                  : "None yet"}
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2.5 bg-zinc-900/30 border border-zinc-800/50 rounded-lg">
              <span className="text-xs text-zinc-400">Failure rate, 24 hours</span>
              <Badge variant={rateVariant(health.ingestion.error_rate_24h)}>
                {health.ingestion.error_rate_24h.toFixed(2)}%
              </Badge>
            </div>
            <div className="flex items-center justify-between px-3 py-2.5 bg-zinc-900/30 border border-zinc-800/50 rounded-lg">
              <span className="text-xs text-zinc-400">Environment</span>
              <span className="text-xs text-zinc-300 font-mono">
                {health.environment}
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2.5 bg-zinc-900/30 border border-zinc-800/50 rounded-lg">
              <span className="text-xs text-zinc-400">Version</span>
              <span className="text-xs text-zinc-300 font-mono">
                {health.version}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Ingestion throughput chart */}
      {ingestion.length > 0 && (
        <div>
          <h3 className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium mb-3">
            Events per day
          </h3>
          <div className="min-w-0 bg-zinc-900/30 border border-zinc-800/50 rounded-xl p-4 sm:p-5">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={ingestion}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 11, color: "#a1a1aa" }} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v: string) => v.slice(5)}
                  tick={{ fill: "#71717a", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "#27272a" }}
                />
                <YAxis
                  tick={{ fill: "#71717a", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "#27272a" }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#18181b",
                    border: "1px solid #27272a",
                    borderRadius: "6px",
                    fontSize: "12px",
                  }}
                  labelStyle={{ color: "#a1a1aa" }}
                />
                <Bar
                  dataKey="total"
                  name="Received"
                  fill="#3b82f6"
                  radius={[2, 2, 0, 0]}
                />
                <Bar
                  dataKey="failed"
                  name="Failed"
                  fill="#ef4444"
                  radius={[2, 2, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

/** Agents report some failures themselves; above 1% is worth a look. */
function rateVariant(rate: number): "success" | "warning" | "danger" {
  return rate > 5 ? "danger" : rate > 1 ? "warning" : "success";
}

function rateLabel(rate: number): string {
  return rate > 5 ? "High, check Incidents" : rate > 1 ? "Above normal" : "Normal";
}
