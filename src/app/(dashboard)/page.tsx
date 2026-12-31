"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  getInsightsSummary,
  getPlatformStats,
  getPlatformTimeseries,
  type InsightsSummary,
  type PlatformStats,
  type TimeseriesPoint,
} from "@/lib/api";
import { formatNumber, formatCost, timeAgo, cn } from "@/lib/utils";
import {
  StatCard,
  PageHeader,
  LoadingState,
  SectionCard,
  Segmented,
  EmptyState,
} from "@/components/ui/shared";
import { AccountStatus, methodLabel } from "@/components/ui/user-status";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import {
  RefreshCw,
  MessageSquare,
  AlertTriangle,
  MailWarning,
  ShieldAlert,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";

type Range = "7d" | "30d" | "90d";

const RANGES: { value: Range; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

const TOOLTIP_STYLE = {
  background: "#18181b",
  border: "1px solid #27272a",
  borderRadius: 8,
  fontSize: 12,
};

const AXIS_TICK = { fontSize: 10, fill: "#71717a" };

const METHOD_COLORS = { email: "#3b82f6", google: "#22c55e", github: "#a1a1aa" };

function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

function share(part: number, whole: number): string {
  if (whole === 0) return "0%";
  return `${Math.round((part / whole) * 100)}%`;
}

export default function OverviewPage() {
  const [range, setRange] = useState<Range>("30d");
  const [summary, setSummary] = useState<InsightsSummary | null>(null);
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [usage, setUsage] = useState<TimeseriesPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, p, ts] = await Promise.all([
        getInsightsSummary(range),
        getPlatformStats(),
        getPlatformTimeseries(range),
      ]);
      setSummary(s);
      setStats(p);
      setUsage(ts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the overview");
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !summary) {
    return (
      <div className="p-4 sm:p-6">
        <LoadingState />
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="p-4 sm:p-6">
        <EmptyState message={error ?? "Could not load the overview"} />
      </div>
    );
  }

  const { signups, funnel, activity, attention } = summary;
  const signupTrend = percentChange(signups.last_7d, signups.prev_7d);

  return (
    <div className="p-4 sm:p-6 max-w-350">
      <PageHeader
        title="Overview"
        description="Who is signing up, who is getting value, and what needs a response."
        actions={
          <>
            <Segmented label="Date range" options={RANGES} value={range} onChange={setRange} />
            <button
              onClick={load}
              aria-label="Refresh"
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 border border-zinc-800 rounded-lg hover:border-zinc-700 transition-colors"
            >
              <RefreshCw className={cn("w-3 h-3", loading && "animate-spin")} />
              Refresh
            </button>
          </>
        }
      />

      {error && (
        <p className="mb-4 text-xs text-red-400">Refresh failed: {error}</p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <StatCard
          label="New sign-ups, 7 days"
          value={formatNumber(signups.last_7d)}
          trend={signupTrend === null ? undefined : { value: signupTrend, label: "vs prior week" }}
          sub={`${signups.today} today`}
          href="/users"
        />
        <StatCard
          label="Sending data, 7 days"
          value={formatNumber(activity.sending_data_7d)}
          sub={`${formatNumber(activity.sending_data_30d)} in the last 30 days`}
          href="/users?usage=has_data"
        />
        <StatCard
          label="Signed in, 7 days"
          value={formatNumber(activity.signed_in_7d)}
          sub="Used the dashboard"
        />
        <StatCard
          label="Customers"
          value={formatNumber(signups.total)}
          sub={`${formatNumber(signups.last_30d)} joined in 30 days`}
          href="/users"
        />
      </div>

      <NeedsAttention attention={attention} />

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-6">
        <SectionCard
          title="Sign-ups per day"
          description="By sign-up method"
          className="lg:col-span-3 min-w-0"
        >
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={summary.signup_series} barCategoryGap={summary.range_days > 30 ? 1 : 4}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
              <XAxis dataKey="date" tick={AXIS_TICK} tickFormatter={(v) => v.slice(5)} minTickGap={16} />
              <YAxis tick={AXIS_TICK} allowDecimals={false} width={28} />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "#27272a55" }} />
              <Legend
                iconType="circle"
                iconSize={7}
                wrapperStyle={{ fontSize: 11, color: "#a1a1aa" }}
                formatter={(v: string) => methodLabel(v as "email")}
              />
              {(["email", "google", "github"] as const).map((m, i, all) => (
                <Bar
                  key={m}
                  dataKey={m}
                  name={m}
                  stackId="signups"
                  fill={METHOD_COLORS[m]}
                  radius={i === all.length - 1 ? [3, 3, 0, 0] : 0}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </SectionCard>

        <SectionCard
          title="Activation"
          description={`People who signed up in the last ${summary.range_days} days`}
          className="lg:col-span-2 min-w-0"
        >
          <Funnel funnel={funnel} />
        </SectionCard>
      </div>

      <SectionCard
        title="Latest sign-ups"
        actions={
          <Link href="/users" className="flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">
            All users <ArrowRight className="w-3 h-3" />
          </Link>
        }
        className="mb-6"
      >
        {summary.recent_signups.length === 0 ? (
          <p className="text-sm text-zinc-500">No sign-ups yet.</p>
        ) : (
          <ul className="-my-2 divide-y divide-zinc-800/40">
            {summary.recent_signups.map((u) => (
              <li key={u.id}>
                <Link
                  href={`/users/${u.id}`}
                  className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:gap-4 rounded-md hover:bg-zinc-800/20 -mx-2 px-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-zinc-200">{u.name || u.email}</div>
                    {u.name && <div className="truncate text-xs text-zinc-500">{u.email}</div>}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-zinc-500">
                    <span className="w-14">{methodLabel(u.method)}</span>
                    <AccountStatus
                      isActive={u.is_active}
                      emailVerified={u.email_verified}
                      hasData={u.has_data}
                    />
                    <span className="w-16 text-right tabular-nums">{timeAgo(u.created_at)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      {stats && (
        <SectionCard
          title="Platform usage"
          description="Everything AgentCost recorded across all projects"
        >
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
            <MiniStat label="Events" value={formatNumber(stats.total_events)} />
            <MiniStat label="Tokens" value={formatNumber(stats.total_tokens)} />
            <MiniStat label="Spend tracked" value={formatCost(stats.total_cost)} />
            <MiniStat
              label="Projects sending, 7 days"
              value={formatNumber(stats.active_sdk_installations)}
              sub={`of ${formatNumber(stats.total_projects)}`}
            />
          </div>
          {usage.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <UsageChart data={usage} dataKey="events" color="#3b82f6" label="Events per day" />
              <UsageChart data={usage} dataKey="cost" color="#22c55e" label="Spend per day" money />
            </div>
          ) : (
            <p className="text-sm text-zinc-500">No events in this period.</p>
          )}
        </SectionCard>
      )}
    </div>
  );
}

function NeedsAttention({ attention }: { attention: InsightsSummary["attention"] }) {
  const items = [
    {
      count: attention.open_feedback,
      label: "Feedback waiting for a reply",
      href: "/feedback",
      icon: MessageSquare,
    },
    {
      count: attention.failed_events_24h,
      label: "Failed events in the last 24 hours",
      href: "/incidents",
      icon: AlertTriangle,
    },
    {
      count: attention.failed_emails_7d,
      label: "Lifecycle emails that failed this week",
      href: "/lifecycle",
      icon: MailWarning,
    },
    {
      count: attention.suspicious_ips_7d,
      label: "IP addresses with 3+ sign-ups this week",
      href: "/security",
      icon: ShieldAlert,
    },
  ].filter((i) => i.count > 0);

  if (items.length === 0) {
    return (
      <div className="flex items-center gap-2 mb-6 rounded-xl border border-zinc-800/50 bg-zinc-900/30 px-4 py-3 text-sm text-zinc-400">
        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
        Nothing needs attention right now.
      </div>
    );
  }

  return (
    <div className="mb-6">
      <h2 className="mb-2 text-xs uppercase tracking-wider text-zinc-400 font-medium">
        Needs attention
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map(({ count, label, href, icon: Icon }) => (
          <Link
            key={label}
            href={href}
            className="group flex items-center gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 transition-colors hover:border-amber-500/40"
          >
            <Icon className="w-4 h-4 shrink-0 text-amber-400" />
            <div className="min-w-0 flex-1">
              <div className="text-lg font-semibold text-zinc-100 font-mono leading-tight">
                {formatNumber(count)}
              </div>
              <div className="text-xs text-zinc-400">{label}</div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300" />
          </Link>
        ))}
      </div>
    </div>
  );
}

function Funnel({ funnel }: { funnel: InsightsSummary["funnel"] }) {
  const steps = [
    { label: "Signed up", value: funnel.signed_up },
    { label: "Confirmed email", value: funnel.confirmed },
    { label: "Sent data", value: funnel.sent_data },
    { label: "Active last 7 days", value: funnel.active_7d },
  ];
  if (funnel.signed_up === 0) {
    return <p className="text-sm text-zinc-500">No sign-ups in this period.</p>;
  }
  return (
    <ol className="space-y-4">
      {steps.map((step, i) => {
        const width = Math.max(2, (step.value / funnel.signed_up) * 100);
        const previous = i > 0 ? steps[i - 1].value : null;
        return (
          <li key={step.label}>
            <div className="mb-1.5 flex items-baseline justify-between text-xs">
              <span className="text-zinc-300">{step.label}</span>
              <span className="text-zinc-500 tabular-nums">
                <span className="text-zinc-100 font-medium">{formatNumber(step.value)}</span>
                {" · "}
                {share(step.value, funnel.signed_up)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-zinc-800/60">
              <div className="h-2 rounded-full bg-blue-500/70" style={{ width: `${width}%` }} />
            </div>
            {previous !== null && previous > 0 && (
              <div className="mt-1 text-[11px] text-zinc-600">
                {share(step.value, previous)} of the step before
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function MiniStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">{label}</div>
      <div className="mt-1 text-lg font-semibold text-zinc-100 font-mono">
        {value}
        {sub && <span className="ml-1.5 text-xs font-normal text-zinc-500">{sub}</span>}
      </div>
    </div>
  );
}

function UsageChart({
  data,
  dataKey,
  color,
  label,
  money,
}: {
  data: TimeseriesPoint[];
  dataKey: "events" | "cost";
  color: string;
  label: string;
  money?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-2 text-xs text-zinc-400">{label}</div>
      <ResponsiveContainer width="100%" height={180}>
        <AreaChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
          <XAxis dataKey="date" tick={AXIS_TICK} tickFormatter={(v) => v.slice(5)} minTickGap={16} />
          <YAxis
            tick={AXIS_TICK}
            width={money ? 44 : 36}
            tickFormatter={(v: number) => (money ? `$${v}` : formatNumber(v))}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(v: number | undefined) => [
              money ? formatCost(v ?? 0) : formatNumber(v ?? 0),
              money ? "Spend" : "Events",
            ]}
          />
          <Area type="monotone" dataKey={dataKey} stroke={color} fill={`${color}15`} strokeWidth={1.5} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
