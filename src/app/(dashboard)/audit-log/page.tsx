"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { getAdminAuditLog, type AdminAuditEntry } from "@/lib/api";
import { formatDateTime, timeAgo } from "@/lib/utils";
import {
  PageHeader,
  Badge,
  DataTable,
  Thead,
  Th,
  Td,
  LoadingState,
  EmptyState,
  Pagination,
  FilterSelect,
} from "@/components/ui/shared";

const ACTION_LABELS: Record<string, string> = {
  user_updated: "Account updated",
  user_disabled: "Account disabled",
  user_soft_deleted: "Account scheduled for deletion",
  user_deleted: "Account deleted",
  sessions_revoked: "Signed out everywhere",
  session_revoked: "Signed out of one session",
  admin_notes_updated: "Internal notes updated",
  email_sent: "Direct email sent",
  email_verified_by_admin: "Email confirmed by admin",
  verification_deadline_extended: "Confirmation deadline extended",
  outreach_sent: "Lifecycle email sent",
  outreach_settings_updated: "Lifecycle settings changed",
  outreach_campaign_updated: "Lifecycle email edited",
  outreach_campaign_reset: "Lifecycle email reset",
  project_key_rotated: "API key replaced",
  project_key_revoked: "API key revoked",
  feedback_updated: "Feedback updated",
  model_pricing_updated: "Model price edited",
  model_pricing_bulk_updated: "Model prices edited",
  pricing_sync: "Prices synced",
};

const TARGET_LABELS: Record<string, string> = {
  user: "User",
  project: "Project",
  feedback: "Feedback",
  pricing: "Pricing",
  outreach: "Lifecycle emails",
  system: "System",
};

const TARGET_LINKS: Record<string, (id: string) => string> = {
  user: (id) => `/users/${id}`,
  project: (id) => `/projects/${id}`,
};

function actionLabel(type: string): string {
  const label = ACTION_LABELS[type];
  if (label) return label;
  const text = type.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

type Target = "" | keyof typeof TARGET_LABELS;

export default function AuditLogPage() {
  const [items, setItems] = useState<AdminAuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [actionFilter, setActionFilter] = useState("");
  const [targetFilter, setTargetFilter] = useState<Target>("");
  const limit = 50;

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAdminAuditLog({
        action_type: actionFilter || undefined,
        target_type: targetFilter || undefined,
        limit,
        offset,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch {
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [actionFilter, targetFilter, offset]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <div className="p-4 sm:p-6 max-w-350">
      <PageHeader
        title="Audit log"
        description="Every admin action and automatic account change, newest first. Entries can't be edited or removed."
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <FilterSelect
          label="Target"
          value={targetFilter}
          onChange={(v) => {
            setTargetFilter(v);
            setOffset(0);
          }}
          options={[
            { value: "" as Target, label: "Anything" },
            ...Object.entries(TARGET_LABELS).map(([value, label]) => ({ value: value as Target, label })),
          ]}
        />
        <FilterSelect
          label="Action"
          value={actionFilter}
          onChange={(v) => {
            setActionFilter(v);
            setOffset(0);
          }}
          options={[
            { value: "", label: "All actions" },
            ...Object.entries(ACTION_LABELS)
              .sort(([, a], [, b]) => a.localeCompare(b))
              .map(([value, label]) => ({ value, label })),
          ]}
        />
      </div>

      {loading && !items.length ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState message="No entries match these filters." />
      ) : (
        <DataTable>
          <Thead>
            <tr>
              <Th>When</Th>
              <Th>Action</Th>
              <Th>Target</Th>
              <Th>By</Th>
              <Th>Details</Th>
            </tr>
          </Thead>
          <tbody>
            {items.map((entry) => (
              <tr key={entry.id} className="align-top hover:bg-zinc-800/20 transition-colors">
                <Td className="whitespace-nowrap text-xs text-zinc-400">
                  <span title={formatDateTime(entry.created_at)}>{timeAgo(entry.created_at)}</span>
                </Td>
                <Td className="text-sm text-zinc-200">{actionLabel(entry.action_type)}</Td>
                <Td className="max-w-64">
                  <TargetCell entry={entry} />
                </Td>
                <Td className="whitespace-nowrap text-xs">
                  {entry.admin_email ? (
                    <span className="text-zinc-300">{entry.admin_email}</span>
                  ) : (
                    <Badge>Automatic</Badge>
                  )}
                  {entry.ip_address && (
                    <div className="mt-0.5 font-mono text-[11px] text-zinc-600">{entry.ip_address}</div>
                  )}
                </Td>
                <Td className="max-w-96">
                  <DetailsCell details={entry.details} />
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

function TargetCell({ entry }: { entry: AdminAuditEntry }) {
  if (!entry.target_type) return <span className="text-xs text-zinc-600">--</span>;
  const kind = TARGET_LABELS[entry.target_type] ?? entry.target_type;
  const email = typeof entry.details?.email === "string" ? (entry.details.email as string) : null;
  const text = email ?? (entry.target_id ? `${entry.target_id.slice(0, 8)}…` : null);
  const link = entry.target_id ? TARGET_LINKS[entry.target_type]?.(entry.target_id) : undefined;
  // Deleted accounts no longer have a page to open.
  const gone = entry.action_type === "user_deleted";
  return (
    <div className="min-w-0 text-xs">
      <div className="text-[11px] uppercase tracking-wider text-zinc-500">{kind}</div>
      {text &&
        (link && !gone ? (
          <Link href={link} className="block truncate text-zinc-300 hover:text-blue-300">
            {text}
          </Link>
        ) : (
          <span className="block truncate text-zinc-400">{text}</span>
        ))}
    </div>
  );
}

/** Values in plain words: {old, new} becomes "old → new", booleans become yes/no. */
function show(value: unknown): string {
  if (value === null || value === undefined) return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if ("old" in v && "new" in v) return `${show(v.old)} → ${show(v.new)}`;
    return JSON.stringify(value);
  }
  return String(value);
}

const HIDDEN_DETAILS = new Set(["email", "actor"]);

function DetailsCell({ details }: { details: Record<string, unknown> | null }) {
  const [expanded, setExpanded] = useState(false);
  const entries = Object.entries(details ?? {}).filter(([k]) => !HIDDEN_DETAILS.has(k));
  if (entries.length === 0) return <span className="text-xs text-zinc-600">--</span>;
  const visible = expanded ? entries : entries.slice(0, 3);
  return (
    <div className="space-y-0.5 text-xs">
      {visible.map(([key, value]) => (
        <div key={key} className="flex gap-1.5 min-w-0">
          <span className="shrink-0 text-zinc-500">{key.replace(/_/g, " ")}:</span>
          <span className="truncate text-zinc-300" title={show(value)}>
            {show(value)}
          </span>
        </div>
      ))}
      {entries.length > 3 && (
        <button onClick={() => setExpanded(!expanded)} className="text-blue-400 hover:text-blue-300">
          {expanded ? "Show less" : `Show ${entries.length - 3} more`}
        </button>
      )}
    </div>
  );
}
