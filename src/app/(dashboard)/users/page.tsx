"use client";

import { Suspense, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  listUsers,
  updateUser,
  revokeUserSessions,
  bulkUpdateUsers,
  exportUsersCsv,
  type AdminUser,
  type SignupMethod,
  type UserFilters,
} from "@/lib/api";
import { formatCost, formatDate, formatNumber, timeAgo } from "@/lib/utils";
import {
  PageHeader,
  DataTable,
  Thead,
  Th,
  Td,
  Pagination,
  SearchInput,
  LoadingState,
  EmptyState,
  ConfirmModal,
  FilterSelect,
} from "@/components/ui/shared";
import { AccountStatus, methodLabel } from "@/components/ui/user-status";
import { UserX, UserCheck, KeyRound, Mail, Download, X } from "lucide-react";
import {
  EmailComposer,
  type Recipient,
} from "@/components/lifecycle/EmailComposer";

type Confirmation = "all" | "confirmed" | "unconfirmed";
type Method = "all" | SignupMethod;
type Usage = "all" | "has_data" | "no_data";
type Status = "all" | "active" | "disabled";
type Sort = "newest" | "oldest" | "signed_in" | "active" | "email";

const SORTS: Record<Sort, { sort: string; order: "asc" | "desc"; label: string }> = {
  newest: { sort: "created_at", order: "desc", label: "Newest first" },
  oldest: { sort: "created_at", order: "asc", label: "Oldest first" },
  signed_in: { sort: "last_login_at", order: "desc", label: "Recently signed in" },
  active: { sort: "last_active_at", order: "desc", label: "Recently active" },
  email: { sort: "email", order: "asc", label: "Email A–Z" },
};

function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

type ModalState = {
  open: boolean;
  title: string;
  message: string;
  action: () => Promise<void>;
  variant?: "danger" | "primary";
  confirmLabel?: string;
};

const CLOSED_MODAL: ModalState = { open: false, title: "", message: "", action: async () => {} };

export default function UsersPage() {
  return (
    <Suspense fallback={<div className="p-4 sm:p-6"><LoadingState /></div>}>
      <UsersView />
    </Suspense>
  );
}

function UsersView() {
  const params = useSearchParams();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation>(
    pick<Confirmation>(params.get("confirmation"), ["all", "confirmed", "unconfirmed"], "all"),
  );
  const [method, setMethod] = useState<Method>(
    pick<Method>(params.get("method"), ["all", "email", "google", "github"], "all"),
  );
  const [usage, setUsage] = useState<Usage>(
    pick<Usage>(params.get("usage"), ["all", "has_data", "no_data"], "all"),
  );
  const [status, setStatus] = useState<Status>(
    pick<Status>(params.get("status"), ["all", "active", "disabled"], "all"),
  );
  const [sort, setSort] = useState<Sort>("newest");
  // Selection survives paging and filtering, so a list can be built up
  // across pages; keyed by id with the email kept for the composer.
  const [selected, setSelected] = useState<Map<string, string>>(new Map());
  const [composing, setComposing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(CLOSED_MODAL);
  const [modalLoading, setModalLoading] = useState(false);
  const limit = 50;

  const filters: UserFilters = {
    search: search.trim() || undefined,
    email_verified: confirmation === "all" ? undefined : confirmation === "confirmed",
    method: method === "all" ? undefined : method,
    has_data: usage === "all" ? undefined : usage === "has_data",
    is_active: status === "all" ? undefined : status === "active",
  };
  const filterKey = JSON.stringify(filters);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listUsers({
        ...(JSON.parse(filterKey) as UserFilters),
        limit,
        offset,
        sort: SORTS[sort].sort,
        order: SORTS[sort].order,
      });
      setUsers(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users");
    } finally {
      setLoading(false);
    }
  }, [filterKey, offset, sort]);

  useEffect(() => {
    const t = setTimeout(() => loadUsers(), search ? 300 : 0);
    return () => clearTimeout(t);
  }, [loadUsers, search]);

  function resetPage<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v);
      setOffset(0);
    };
  }

  const filtersActive =
    !!filters.search || confirmation !== "all" || method !== "all" || usage !== "all" || status !== "all";

  function clearFilters() {
    setSearch("");
    setConfirmation("all");
    setMethod("all");
    setUsage("all");
    setStatus("all");
    setOffset(0);
  }

  function handleToggleActive(user: AdminUser) {
    const enable = !user.is_active;
    setModal({
      open: true,
      title: enable ? "Enable account" : "Disable account",
      message: enable
        ? `${user.email} will be able to sign in again.`
        : `${user.email} will be signed out everywhere and can't sign in until enabled. Their data and projects stay as they are.`,
      variant: enable ? "primary" : "danger",
      confirmLabel: enable ? "Enable" : "Disable",
      action: async () => {
        await updateUser(user.id, { is_active: enable });
        await loadUsers();
      },
    });
  }

  function handleRevokeSessions(user: AdminUser) {
    setModal({
      open: true,
      title: "Sign out everywhere",
      message: `${user.email} will be signed out of every browser and must sign in again.`,
      variant: "danger",
      confirmLabel: "Sign out",
      action: async () => {
        await revokeUserSessions(user.id);
      },
    });
  }

  function handleBulk(action: "disable" | "enable") {
    const ids = Array.from(selected.keys());
    setModal({
      open: true,
      title: action === "disable" ? `Disable ${ids.length} accounts` : `Enable ${ids.length} accounts`,
      message:
        action === "disable"
          ? "They will be signed out everywhere and can't sign in until enabled. Admin accounts and your own are skipped. Data is kept."
          : "They will be able to sign in again.",
      variant: action === "disable" ? "danger" : "primary",
      confirmLabel: action === "disable" ? "Disable" : "Enable",
      action: async () => {
        const result = await bulkUpdateUsers(ids, action);
        setNotice(
          `${result.changed} account${result.changed === 1 ? "" : "s"} ${action === "disable" ? "disabled" : "enabled"}` +
            (result.skipped ? `, ${result.skipped} skipped` : "") +
            ".",
        );
        setSelected(new Map());
        await loadUsers();
      },
    });
  }

  async function handleExport() {
    setExporting(true);
    try {
      await exportUsersCsv(filters);
    } catch (err) {
      setNotice(err instanceof Error ? `Export failed: ${err.message}` : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  const pageIds = users.map((u) => u.id);
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.has(id));

  function toggleOne(u: AdminUser) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(u.id)) next.delete(u.id);
      else next.set(u.id, u.email);
      return next;
    });
  }

  function togglePage() {
    setSelected((prev) => {
      const next = new Map(prev);
      if (allOnPage) users.forEach((u) => next.delete(u.id));
      else users.forEach((u) => next.set(u.id, u.email));
      return next;
    });
  }

  const recipients: Recipient[] = Array.from(selected, ([id, email]) => ({ id, email }));

  async function executeModal() {
    setModalLoading(true);
    try {
      await modal.action();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "The action failed");
    } finally {
      setModalLoading(false);
      setModal(CLOSED_MODAL);
    }
  }

  return (
    <div className="p-4 sm:p-6 max-w-350">
      <PageHeader
        title="Users"
        description={`${formatNumber(total)} ${filtersActive ? "matching" : "accounts"}`}
        actions={
          <button
            onClick={handleExport}
            disabled={exporting || total === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-zinc-300 border border-zinc-800 rounded-lg hover:border-zinc-700 disabled:opacity-40"
          >
            <Download className="w-3 h-3" />
            {exporting ? "Exporting…" : "Export CSV"}
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SearchInput
          value={search}
          onChange={resetPage(setSearch)}
          placeholder="Search email, name or user ID"
          className="w-full sm:w-72 min-w-0"
        />
        <FilterSelect
          label="Email confirmation"
          value={confirmation}
          onChange={resetPage(setConfirmation)}
          options={[
            { value: "all", label: "Any confirmation" },
            { value: "confirmed", label: "Confirmed email" },
            { value: "unconfirmed", label: "Unconfirmed email" },
          ]}
        />
        <FilterSelect
          label="Usage"
          value={usage}
          onChange={resetPage(setUsage)}
          options={[
            { value: "all", label: "Any usage" },
            { value: "has_data", label: "Sending data" },
            { value: "no_data", label: "No data yet" },
          ]}
        />
        <FilterSelect
          label="Sign-up method"
          value={method}
          onChange={resetPage(setMethod)}
          options={[
            { value: "all", label: "Any method" },
            { value: "email", label: "Email" },
            { value: "google", label: "Google" },
            { value: "github", label: "GitHub" },
          ]}
        />
        <FilterSelect
          label="Account status"
          value={status}
          onChange={resetPage(setStatus)}
          options={[
            { value: "all", label: "Any status" },
            { value: "active", label: "Active" },
            { value: "disabled", label: "Disabled" },
          ]}
        />
        <FilterSelect
          label="Sort"
          value={sort}
          onChange={resetPage(setSort)}
          options={(Object.keys(SORTS) as Sort[]).map((k) => ({ value: k, label: SORTS[k].label }))}
        />
        {filtersActive && (
          <button
            onClick={clearFilters}
            className="flex items-center gap-1 px-2 py-2 text-xs text-zinc-500 hover:text-zinc-200"
          >
            <X className="w-3 h-3" /> Clear filters
          </button>
        )}
      </div>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-1 mb-3 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs">
          <span className="mr-2 text-zinc-300">{selected.size} selected</span>
          <BulkButton onClick={() => setComposing(true)} icon={Mail}>Email</BulkButton>
          <BulkButton onClick={() => handleBulk("disable")} icon={UserX}>Disable</BulkButton>
          <BulkButton onClick={() => handleBulk("enable")} icon={UserCheck}>Enable</BulkButton>
          <button
            onClick={() => setSelected(new Map())}
            className="ml-auto px-1 text-zinc-500 hover:text-zinc-200"
          >
            Clear selection
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between mb-3 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs text-zinc-300">
          {notice}
          <button onClick={() => setNotice(null)} aria-label="Dismiss" className="text-zinc-500 hover:text-zinc-200">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {loading && !users.length ? (
        <LoadingState />
      ) : error && !users.length ? (
        <EmptyState message={error} />
      ) : users.length === 0 ? (
        <EmptyState message={filtersActive ? "No users match these filters" : "No users yet"} />
      ) : (
        <DataTable>
          <Thead>
            <tr>
              <Th className="w-8">
                <input
                  type="checkbox"
                  checked={allOnPage}
                  onChange={togglePage}
                  aria-label="Select all on this page"
                  className="accent-blue-500"
                />
              </Th>
              <Th>User</Th>
              <Th>Signed up</Th>
              <Th>Usage</Th>
              <Th>Last seen</Th>
              <Th>Status</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </Thead>
          <tbody>
            {users.map((u) => {
              const lastSeen = latest(u.last_active_at, u.last_login_at);
              return (
                <tr key={u.id} className="hover:bg-zinc-800/30 transition-colors">
                  <Td>
                    <input
                      type="checkbox"
                      checked={selected.has(u.id)}
                      onChange={() => toggleOne(u)}
                      aria-label={`Select ${u.email}`}
                      className="accent-blue-500"
                    />
                  </Td>
                  <Td className="max-w-72">
                    <Link href={`/users/${u.id}`} className="group block min-w-0">
                      <div className="truncate text-zinc-100 group-hover:text-blue-300">
                        {u.name || u.email}
                      </div>
                      {u.name && <div className="truncate text-xs text-zinc-500">{u.email}</div>}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap">
                    <div className="text-xs text-zinc-300">{formatDate(u.created_at)}</div>
                    <div className="text-[11px] text-zinc-500">{methodLabel(u.method)}</div>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {u.usage && u.usage.events > 0 ? (
                      <>
                        <div className="text-xs text-zinc-300 tabular-nums">
                          {formatNumber(u.usage.events)} events · {formatCost(u.usage.cost)}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          Last event {timeAgo(u.usage.last_event_at)}
                        </div>
                      </>
                    ) : (
                      <span className="text-xs text-zinc-600">No data yet</span>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap text-xs text-zinc-400">
                    {lastSeen ? timeAgo(lastSeen) : <span className="text-zinc-600">Never</span>}
                  </Td>
                  <Td>
                    <AccountStatus
                      isActive={u.is_active}
                      isDeleted={u.is_deleted}
                      emailVerified={u.email_verified}
                      isAdmin={u.is_superuser}
                    />
                  </Td>
                  <Td>
                    <div className="flex items-center justify-end gap-1">
                      <IconButton
                        onClick={() => handleToggleActive(u)}
                        title={u.is_active ? "Disable account" : "Enable account"}
                        icon={u.is_active ? UserX : UserCheck}
                        disabled={u.is_superuser}
                      />
                      <IconButton
                        onClick={() => handleRevokeSessions(u)}
                        title="Sign out everywhere"
                        icon={KeyRound}
                      />
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={7}>
                <Pagination total={total} limit={limit} offset={offset} onPageChange={setOffset} />
              </td>
            </tr>
          </tfoot>
        </DataTable>
      )}

      <EmailComposer
        open={composing}
        recipients={recipients}
        initialKind={confirmation === "unconfirmed" ? "verify_reminder" : "check_in"}
        onClose={() => setComposing(false)}
        onSent={() => setSelected(new Map())}
      />

      <ConfirmModal
        open={modal.open}
        title={modal.title}
        message={modal.message}
        confirmLabel={modal.confirmLabel}
        confirmVariant={modal.variant}
        onConfirm={executeModal}
        onCancel={() => setModal(CLOSED_MODAL)}
        loading={modalLoading}
      />
    </div>
  );
}

function latest(a?: string | null, b?: string | null): string | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return new Date(a) > new Date(b) ? a : b;
}

function BulkButton({
  onClick,
  icon: Icon,
  children,
}: {
  onClick: () => void;
  icon: typeof Mail;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
    >
      <Icon className="w-3 h-3" /> {children}
    </button>
  );
}

function IconButton({
  onClick,
  title,
  icon: Icon,
  disabled,
}: {
  onClick: () => void;
  title: string;
  icon: typeof Mail;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      disabled={disabled}
      className="p-1.5 rounded-md text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
    >
      <Icon className="w-3.5 h-3.5" />
    </button>
  );
}
