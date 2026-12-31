"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  listProjects,
  updateProject,
  rotateProjectKey,
  revokeProjectKey,
  type AdminProject,
} from "@/lib/api";
import { formatDate, formatNumber, timeAgo } from "@/lib/utils";
import {
  PageHeader,
  DataTable,
  Thead,
  Th,
  Td,
  Badge,
  Pagination,
  SearchInput,
  LoadingState,
  EmptyState,
  ConfirmModal,
  FilterSelect,
} from "@/components/ui/shared";

type Status = "all" | "active" | "paused";

type ModalState = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  action: () => Promise<void>;
  variant?: "danger" | "primary";
};

const CLOSED: ModalState = { open: false, title: "", message: "", action: async () => {} };

export default function ProjectsPage() {
  const [projects, setProjects] = useState<AdminProject[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // A replacement key, shown once so it can be passed to the owner.
  const [newKey, setNewKey] = useState<{ project: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [modal, setModal] = useState<ModalState>(CLOSED);
  const [modalLoading, setModalLoading] = useState(false);
  const limit = 50;

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listProjects({
        search: search.trim() || undefined,
        is_active: status === "all" ? undefined : status === "active",
        limit,
        offset,
      });
      setProjects(data.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load projects");
    } finally {
      setLoading(false);
    }
  }, [search, status, offset]);

  useEffect(() => {
    const t = setTimeout(() => loadProjects(), search ? 300 : 0);
    return () => clearTimeout(t);
  }, [loadProjects, search]);

  async function executeModal() {
    setModalLoading(true);
    try {
      await modal.action();
      await loadProjects();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "The action failed");
    } finally {
      setModalLoading(false);
      setModal(CLOSED);
    }
  }

  function confirmPause(p: AdminProject) {
    setModal({
      open: true,
      title: p.is_active ? "Pause ingestion" : "Resume ingestion",
      message: p.is_active
        ? `"${p.name}" stops accepting events. Its agents keep running, but their calls are refused by AgentCost and not recorded until you resume.`
        : `"${p.name}" starts accepting events again.`,
      confirmLabel: p.is_active ? "Pause" : "Resume",
      variant: p.is_active ? "danger" : "primary",
      action: async () => {
        await updateProject(p.id, { is_active: !p.is_active });
        setNotice(`${p.name} ${p.is_active ? "paused" : "resumed"}.`);
      },
    });
  }

  function confirmRotate(p: AdminProject) {
    setModal({
      open: true,
      title: "Replace API key",
      message: `The current key for "${p.name}" stops working immediately. The new key is shown once, for you to pass to the owner securely. The owner can also create a new key in their dashboard.`,
      confirmLabel: "Replace key",
      variant: "danger",
      action: async () => {
        const result = await rotateProjectKey(p.id);
        setCopied(false);
        setNewKey({ project: p.name, key: result.new_api_key });
      },
    });
  }

  function confirmRevoke(p: AdminProject) {
    setModal({
      open: true,
      title: "Revoke key and pause project",
      message: `For a leaked key or abuse. The key for "${p.name}" stops working permanently and the project is paused. To start again, resume the project and have the owner create a new key in their dashboard.`,
      confirmLabel: "Revoke",
      variant: "danger",
      action: async () => {
        await revokeProjectKey(p.id);
        setNotice(`The key for ${p.name} was revoked.`);
      },
    });
  }

  const filtered = !!search.trim() || status !== "all";

  return (
    <div className="p-4 sm:p-6 max-w-350">
      <PageHeader
        title="Projects"
        description={`${formatNumber(total)} ${filtered ? "matching" : "projects"}. Each project has one API key its agents send events with.`}
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setOffset(0);
          }}
          placeholder="Search project name or owner email"
          className="w-full sm:w-72 min-w-0"
        />
        <FilterSelect
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setOffset(0);
          }}
          options={[
            { value: "all", label: "Any status" },
            { value: "active", label: "Accepting events" },
            { value: "paused", label: "Paused" },
          ]}
        />
      </div>

      {notice && (
        <div className="flex items-center justify-between mb-3 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs text-zinc-300">
          {notice}
          <button onClick={() => setNotice(null)} className="text-zinc-500 hover:text-zinc-200">
            Dismiss
          </button>
        </div>
      )}

      {newKey && (
        <div className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-xs">
          <div className="mb-2 text-zinc-200">
            New API key for {newKey.project}. It is shown only once; share it with the owner securely.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-zinc-900 px-2 py-1 font-mono text-zinc-100 break-all">{newKey.key}</code>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(newKey.key);
                setCopied(true);
              }}
              className="rounded-md border border-zinc-700 px-2 py-1 text-zinc-300 hover:text-zinc-100"
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <button onClick={() => setNewKey(null)} className="px-2 py-1 text-zinc-500 hover:text-zinc-200">
              Done
            </button>
          </div>
        </div>
      )}

      {loading && !projects.length ? (
        <LoadingState />
      ) : error && !projects.length ? (
        <EmptyState message={error} />
      ) : projects.length === 0 ? (
        <EmptyState message={filtered ? "No projects match" : "No projects yet"} />
      ) : (
        <DataTable>
          <Thead>
            <tr>
              <Th>Project</Th>
              <Th>Events</Th>
              <Th>Last event</Th>
              <Th>Created</Th>
              <Th>Status</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </Thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id} className="hover:bg-zinc-800/30 transition-colors">
                <Td className="max-w-80">
                  <Link href={`/projects/${p.id}`} className="block truncate text-zinc-100 hover:text-blue-300">
                    {p.name}
                  </Link>
                  {p.owner_id ? (
                    <Link
                      href={`/users/${p.owner_id}`}
                      className="block truncate text-xs text-zinc-500 hover:text-zinc-300"
                    >
                      {p.owner_email}
                    </Link>
                  ) : (
                    <span className="text-xs text-zinc-600">No owner</span>
                  )}
                </Td>
                <Td className="text-xs tabular-nums">
                  {p.event_count ? formatNumber(p.event_count) : <span className="text-zinc-600">None</span>}
                </Td>
                <Td className="whitespace-nowrap text-xs text-zinc-400">
                  {p.last_event_at ? timeAgo(p.last_event_at) : <span className="text-zinc-600">Never</span>}
                </Td>
                <Td className="whitespace-nowrap text-xs text-zinc-400">{formatDate(p.created_at)}</Td>
                <Td>
                  <Badge variant={p.is_active ? "success" : "warning"}>
                    {p.is_active ? "Accepting events" : "Paused"}
                  </Badge>
                </Td>
                <Td>
                  <div className="flex items-center justify-end gap-0.5 text-xs">
                    <ActionButton onClick={() => confirmPause(p)}>
                      {p.is_active ? "Pause" : "Resume"}
                    </ActionButton>
                    <ActionButton onClick={() => confirmRotate(p)}>Replace key</ActionButton>
                    <ActionButton onClick={() => confirmRevoke(p)} danger>
                      Revoke
                    </ActionButton>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={6}>
                <Pagination total={total} limit={limit} offset={offset} onPageChange={setOffset} />
              </td>
            </tr>
          </tfoot>
        </DataTable>
      )}

      <ConfirmModal
        open={modal.open}
        title={modal.title}
        message={modal.message}
        confirmLabel={modal.confirmLabel}
        confirmVariant={modal.variant}
        onConfirm={executeModal}
        onCancel={() => setModal(CLOSED)}
        loading={modalLoading}
      />
    </div>
  );
}

function ActionButton({
  onClick,
  children,
  danger,
}: {
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={
        danger
          ? "rounded-md px-2 py-1 text-red-400/80 hover:bg-red-500/10 hover:text-red-300"
          : "rounded-md px-2 py-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
      }
    >
      {children}
    </button>
  );
}
