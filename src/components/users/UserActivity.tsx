"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getUserActivity,
  revokeUserSession,
  type UserActivity as Activity,
} from "@/lib/api";
import { formatCost, formatDateTime, formatNumber, timeAgo, cn } from "@/lib/utils";
import { SectionCard, Badge, DataTable, Thead, Th, Td, ConfirmModal } from "@/components/ui/shared";
import { methodLabel } from "@/components/ui/user-status";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import {
  UserPlus,
  Activity as ActivityIcon,
  LogIn,
  Mail,
  ShieldCheck,
  ShieldAlert,
  MessageSquare,
} from "lucide-react";

const KIND_ICONS = {
  account: UserPlus,
  usage: ActivityIcon,
  session: LogIn,
  email: Mail,
  admin: ShieldCheck,
  security: ShieldAlert,
  feedback: MessageSquare,
} as const;

const KIND_COLORS = {
  account: "text-blue-400",
  usage: "text-emerald-400",
  session: "text-zinc-400",
  email: "text-sky-400",
  admin: "text-amber-400",
  security: "text-red-400",
  feedback: "text-violet-400",
} as const;

/** Sign-up details, usage, sessions and a timeline for one account. */
export function UserActivity({ userId, refreshKey }: { userId: string; refreshKey?: number }) {
  const [activity, setActivity] = useState<Activity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setActivity(await getUserActivity(userId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load activity");
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  if (error) return <p className="mb-6 text-sm text-red-400">{error}</p>;
  if (!activity) return null;

  const total = activity.usage_series.reduce(
    (acc, d) => ({ events: acc.events + d.events, cost: acc.cost + d.cost }),
    { events: 0, cost: 0 },
  );
  const activeSessions = activity.sessions.filter((s) => s.active);

  async function revoke() {
    if (!revoking) return;
    setBusy(true);
    try {
      await revokeUserSession(userId, revoking);
      await load();
    } finally {
      setBusy(false);
      setRevoking(null);
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-3 items-start gap-4 mb-6">
        <SectionCard
          title="Usage, last 30 days"
          description={
            total.events
              ? `${formatNumber(total.events)} events · ${formatCost(total.cost)}`
              : activity.first_event_at
                ? `No events in 30 days. First event ${formatDateTime(activity.first_event_at)}`
                : "This account has never sent data"
          }
          className="lg:col-span-2 min-w-0"
        >
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={activity.usage_series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#71717a" }} tickFormatter={(v) => v.slice(5)} minTickGap={16} />
              <YAxis tick={{ fontSize: 10, fill: "#71717a" }} allowDecimals={false} width={32} />
              <Tooltip
                contentStyle={{ background: "#18181b", border: "1px solid #27272a", borderRadius: 8, fontSize: 12 }}
                cursor={{ fill: "#27272a55" }}
                formatter={(v: number | undefined) => [formatNumber(v ?? 0), "Events"]}
              />
              <Bar dataKey="events" fill="#3b82f6" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </SectionCard>

        <SectionCard title="Sign-up" className="min-w-0">
          <dl className="space-y-2 text-sm">
            <Row label="Method">{methodLabel(activity.signup.method)}</Row>
            <Row label="When">{formatDateTime(activity.signup.at)}</Row>
            <Row label="IP address">
              <span className="font-mono text-xs">{activity.signup.ip_address ?? "Not recorded"}</span>
            </Row>
            <Row label="Browser">
              <span className="text-xs" title={activity.signup.user_agent ?? undefined}>
                {shortAgent(activity.signup.user_agent)}
              </span>
            </Row>
          </dl>
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 items-start gap-4 mb-6">
        <SectionCard
          title="Sessions"
          description={`${activeSessions.length} signed in now`}
          className="lg:col-span-2 min-w-0"
        >
          {activity.sessions.length === 0 ? (
            <p className="text-sm text-zinc-500">No sign-ins recorded.</p>
          ) : (
            <div className="-m-4 sm:-m-5">
              <DataTable className="border-0 rounded-none bg-transparent">
                <Thead>
                  <tr>
                    <Th>Device</Th>
                    <Th>IP address</Th>
                    <Th>Signed in</Th>
                    <Th>Last used</Th>
                    <Th className="text-right">Status</Th>
                  </tr>
                </Thead>
                <tbody>
                  {activity.sessions.map((s) => (
                    <tr key={s.id}>
                      <Td className="max-w-56 truncate text-xs">{s.device ?? "Unknown device"}</Td>
                      <Td className="font-mono text-xs text-zinc-400">{s.ip_address ?? "--"}</Td>
                      <Td className="whitespace-nowrap text-xs text-zinc-400">{timeAgo(s.created_at)}</Td>
                      <Td className="whitespace-nowrap text-xs text-zinc-400">{timeAgo(s.last_used_at)}</Td>
                      <Td className="text-right">
                        {s.active ? (
                          <button
                            onClick={() => setRevoking(s.id)}
                            className="text-xs text-red-400 hover:text-red-300"
                          >
                            Sign out
                          </button>
                        ) : (
                          <Badge>Ended</Badge>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </div>
          )}
        </SectionCard>

        <SectionCard title="Timeline" description="Newest first" className="min-w-0">
          {activity.timeline.length === 0 ? (
            <p className="text-sm text-zinc-500">Nothing recorded yet.</p>
          ) : (
            <ol className="max-h-96 space-y-3 overflow-y-auto pr-1">
              {activity.timeline.map((item, i) => {
                const Icon = KIND_ICONS[item.kind] ?? ActivityIcon;
                return (
                  <li key={`${item.at}-${i}`} className="flex gap-3">
                    <Icon className={cn("mt-0.5 w-3.5 h-3.5 shrink-0", KIND_COLORS[item.kind])} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs text-zinc-200">{item.title}</span>
                        <span className="shrink-0 text-[11px] text-zinc-600" title={formatDateTime(item.at)}>
                          {timeAgo(item.at)}
                        </span>
                      </div>
                      {item.detail && <div className="truncate text-[11px] text-zinc-500">{item.detail}</div>}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </SectionCard>
      </div>

      <ConfirmModal
        open={revoking !== null}
        title="Sign out of this session"
        message="This browser is signed out and must sign in again. Other sessions are not affected."
        confirmLabel="Sign out"
        onConfirm={revoke}
        onCancel={() => setRevoking(null)}
        loading={busy}
      />
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="min-w-0 truncate text-right text-zinc-300">{children}</dd>
    </div>
  );
}

/** "Chrome on Windows" from a user-agent string; the full string is in the tooltip. */
function shortAgent(agent: string | null): string {
  if (!agent) return "Not recorded";
  const browser =
    /Edg\//.test(agent) ? "Edge" :
    /Chrome\//.test(agent) ? "Chrome" :
    /Firefox\//.test(agent) ? "Firefox" :
    /Safari\//.test(agent) ? "Safari" :
    /python|curl|wget|httpx|node-fetch|axios|go-http/i.test(agent) ? "Script" : null;
  const os =
    /Windows/.test(agent) ? "Windows" :
    /Mac OS X|Macintosh/.test(agent) ? "Mac" :
    /Android/.test(agent) ? "Android" :
    /iPhone|iPad/.test(agent) ? "iOS" :
    /Linux/.test(agent) ? "Linux" : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? agent.slice(0, 40);
}
