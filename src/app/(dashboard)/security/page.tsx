"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  getSecurityOverview,
  listSecurityEvents,
  type SecurityEventEntry,
  type SecurityKind,
  type SecurityOverview,
} from "@/lib/api";
import { formatDateTime, formatNumber, timeAgo, cn } from "@/lib/utils";
import {
  PageHeader,
  StatCard,
  SectionCard,
  Segmented,
  LoadingState,
  EmptyState,
  DataTable,
  Thead,
  Th,
  Td,
  Pagination,
  SearchInput,
  FilterSelect,
  Badge,
} from "@/components/ui/shared";
import { AccountStatus } from "@/components/ui/user-status";
import { RefreshCw, CheckCircle2 } from "lucide-react";

type Days = "1" | "7" | "30";

const DAY_OPTIONS: { value: Days; label: string }[] = [
  { value: "1", label: "24 hours" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
];

const REFUSED: SecurityKind[] = ["signup_blocked_email", "signup_blocked_bot"];

export default function SecurityPage() {
  const [days, setDays] = useState<Days>("7");
  const [overview, setOverview] = useState<SecurityOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOverview(await getSecurityOverview(Number(days)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load security data");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !overview) {
    return (
      <div className="p-4 sm:p-6">
        <LoadingState />
      </div>
    );
  }
  if (!overview) {
    return (
      <div className="p-4 sm:p-6">
        <EmptyState message={error ?? "Could not load security data"} />
      </div>
    );
  }

  const { counts } = overview;
  const refused = REFUSED.reduce((n, k) => n + counts[k], 0);
  const period = DAY_OPTIONS.find((d) => d.value === days)!.label.toLowerCase();

  return (
    <div className="p-4 sm:p-6 max-w-350">
      <PageHeader
        title="Security"
        description="Sign-up abuse, failed sign-ins and account takeovers. Events are kept for 180 days."
        actions={
          <>
            <Segmented label="Period" options={DAY_OPTIONS} value={days} onChange={setDays} />
            <button
              onClick={load}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 border border-zinc-800 rounded-lg hover:border-zinc-700"
            >
              <RefreshCw className={cn("w-3 h-3", loading && "animate-spin")} />
              Refresh
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <StatCard
          label="Sign-ups refused"
          value={formatNumber(refused)}
          sub={`${counts.signup_blocked_bot} failed bot check · ${counts.signup_blocked_email} disposable email`}
        />
        <StatCard
          label="Sign-ups from busy IPs"
          value={formatNumber(overview.signup_clusters.length)}
          sub="IP addresses with 3+ new accounts"
        />
        <StatCard
          label="Failed sign-ins"
          value={formatNumber(counts.login_failed)}
          sub={`${counts.login_locked} blocked after repeated failures`}
        />
        <StatCard
          label="Existing-address attempts"
          value={formatNumber(counts.signup_existing_address)}
          sub={`${counts.signup_cancelled} sign-ups cancelled by the address owner`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 items-start gap-4 mb-6">
        <SectionCard
          title="Several sign-ups from one IP"
          description={`New accounts in the last ${period}, grouped by the IP they signed up from`}
          className="min-w-0"
        >
          {overview.signup_clusters.length === 0 ? (
            <AllClear text="No IP opened 3 or more accounts." />
          ) : (
            <div className="space-y-4">
              {overview.signup_clusters.map((c) => (
                <div key={c.ip_address}>
                  <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-mono text-sm text-zinc-200">{c.ip_address}</span>
                    <span className="text-xs text-zinc-500">
                      {c.accounts} accounts · last {timeAgo(c.last)}
                    </span>
                  </div>
                  <ul className="divide-y divide-zinc-800/40 rounded-lg border border-zinc-800/50">
                    {c.users.map((u) => (
                      <li key={u.id}>
                        <Link
                          href={`/users/${u.id}`}
                          className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-zinc-800/30"
                        >
                          <span className="truncate text-xs text-zinc-300">{u.email}</span>
                          <AccountStatus
                            isActive={u.is_active}
                            isDeleted={u.is_deleted}
                            emailVerified={u.email_verified}
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <div className="space-y-4 min-w-0">
          <SectionCard
            title="Repeated failed sign-ins"
            description={`Addresses with 3+ failures in the last ${period}`}
          >
            {overview.repeated_failures.length === 0 ? (
              <AllClear text="No address failed to sign in 3 or more times." />
            ) : (
              <ul className="-my-1.5 divide-y divide-zinc-800/40">
                {overview.repeated_failures.map((f) => (
                  <li key={f.email} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <span className="truncate text-zinc-300">{f.email}</span>
                    <span className="shrink-0 text-zinc-500 tabular-nums">
                      <span className="text-zinc-100">{f.attempts}</span> attempts ·{" "}
                      {f.ips} IP{f.ips === 1 ? "" : "s"} · {timeAgo(f.last)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard
            title="Google accounts with a password"
            description="Normal after a password reset. Worth a look if you don't recognise the account."
          >
            {overview.google_with_password.length === 0 ? (
              <AllClear text="None." />
            ) : (
              <ul className="-my-1.5 divide-y divide-zinc-800/40">
                {overview.google_with_password.map((u) => (
                  <li key={u.id}>
                    <Link
                      href={`/users/${u.id}`}
                      className="flex items-center justify-between gap-3 py-2 text-xs hover:text-zinc-100"
                    >
                      <span className="truncate text-zinc-300">{u.email}</span>
                      <span className="shrink-0 text-zinc-500">
                        Last sign-in {u.last_login_at ? timeAgo(u.last_login_at) : "never"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>

      <SecurityLog labels={overview.labels} />
    </div>
  );
}

function AllClear({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 text-sm text-zinc-500">
      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
      {text}
    </p>
  );
}

const KIND_TONE: Partial<Record<SecurityKind, "danger" | "warning" | "info" | "default">> = {
  login_locked: "danger",
  confirm_took_over: "warning",
  oauth_claimed_unconfirmed: "warning",
  signup_blocked_bot: "info",
  signup_blocked_email: "info",
};

function SecurityLog({ labels }: { labels: Record<SecurityKind, string> }) {
  const [kind, setKind] = useState<"all" | SecurityKind>("all");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<SecurityEventEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const limit = 25;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listSecurityEvents({
        kind: kind === "all" ? undefined : kind,
        search: search.trim() || undefined,
        limit,
        offset,
      });
      setItems(data.items);
      setTotal(data.total);
    } catch {
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [kind, search, offset]);

  useEffect(() => {
    const t = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-xs uppercase tracking-wider text-zinc-400 font-medium">Security log</h2>
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={search}
            onChange={(v) => {
              setSearch(v);
              setOffset(0);
            }}
            placeholder="Exact email, IP or user ID"
            className="w-full sm:w-64"
          />
          <FilterSelect
            label="Event type"
            value={kind}
            onChange={(v) => {
              setKind(v);
              setOffset(0);
            }}
            options={[
              { value: "all", label: "All events" },
              ...(Object.keys(labels) as SecurityKind[]).map((k) => ({ value: k, label: labels[k] })),
            ]}
          />
        </div>
      </div>
      {loading && !items.length ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState message="No security events match." />
      ) : (
        <DataTable>
          <Thead>
            <tr>
              <Th>When</Th>
              <Th>Event</Th>
              <Th>Email</Th>
              <Th>IP address</Th>
              <Th>Browser</Th>
            </tr>
          </Thead>
          <tbody>
            {items.map((e) => (
              <tr key={e.id} className="hover:bg-zinc-800/30">
                <Td className="whitespace-nowrap text-xs text-zinc-400">
                  <span title={formatDateTime(e.created_at)}>{timeAgo(e.created_at)}</span>
                </Td>
                <Td>
                  <Badge variant={KIND_TONE[e.kind] ?? "default"}>{e.label}</Badge>
                </Td>
                <Td className="max-w-64 truncate text-xs">
                  {e.user_id ? (
                    <Link href={`/users/${e.user_id}`} className="text-zinc-300 hover:text-blue-300">
                      {e.email ?? e.user_id}
                    </Link>
                  ) : (
                    e.email ?? <span className="text-zinc-600">--</span>
                  )}
                </Td>
                <Td className="font-mono text-xs text-zinc-400">{e.ip_address ?? "--"}</Td>
                <Td className="max-w-72 truncate text-xs text-zinc-500">
                  <span title={e.user_agent ?? undefined}>{e.user_agent ?? "--"}</span>
                </Td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5}>
                <Pagination total={total} limit={limit} offset={offset} onPageChange={setOffset} />
              </td>
            </tr>
          </tfoot>
        </DataTable>
      )}
    </div>
  );
}
