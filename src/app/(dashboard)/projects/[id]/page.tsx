"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  getProjectDetail,
  updateProject,
  rotateProjectKey,
  revokeProjectKey,
  type ProjectDetail,
} from "@/lib/api";
import { formatDate, formatNumber, formatCost, timeAgo } from "@/lib/utils";
import {
  PageHeader,
  StatCard,
  Badge,
  DataTable,
  Thead,
  Th,
  Td,
  LoadingState,
  ConfirmModal,
} from "@/components/ui/shared";
import { ArrowLeft, RotateCw, Ban, Pause, Play } from "lucide-react";

export default function ProjectDetailPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.id as string;
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{
    open: boolean;
    title: string;
    message: string;
    action: () => Promise<void>;
    variant?: "danger" | "primary";
    confirmLabel?: string;
  }>({ open: false, title: "", message: "", action: async () => {} });
  const [modalLoading, setModalLoading] = useState(false);
  // A replacement key, shown once so it can be passed to the owner.
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadProject = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getProjectDetail(projectId);
      setProject(data);
    } catch (err) {
      console.error("Failed to load project:", err);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  async function executeModal() {
    setModalLoading(true);
    try {
      await modal.action();
      loadProject();
    } catch (err) {
      console.error("Action failed:", err);
    } finally {
      setModalLoading(false);
      setModal((m) => ({ ...m, open: false }));
    }
  }

  if (loading)
    return (
      <div className="p-4 sm:p-6">
        <LoadingState />
      </div>
    );
  if (!project)
    return (
      <div className="p-4 sm:p-6 text-sm text-zinc-500">Project not found</div>
    );

  return (
    // [&_h1]:wrap-break-word -- the PageHeader title is the raw project name,
    // which may be a long unbreakable token that would overflow on mobile.
    <div className="p-4 sm:p-6 max-w-350 [&_h1]:wrap-break-word">
      <button
        onClick={() => router.back()}
        className="flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 mb-4 transition-colors"
      >
        <ArrowLeft className="w-3 h-3" /> Back
      </button>

      <PageHeader
        title={project.name}
        description={project.description || "No description"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() =>
                setModal({
                  open: true,
                  title: project.is_active
                    ? "Pause ingestion"
                    : "Resume ingestion",
                  message: project.is_active
                    ? "This project stops accepting events. Its agents keep running, but AgentCost refuses their events and records nothing until you resume."
                    : "This project starts accepting events again.",
                  variant: project.is_active ? "danger" : "primary",
                  confirmLabel: project.is_active ? "Pause" : "Resume",
                  action: async () => {
                    await updateProject(projectId, {
                      is_active: !project.is_active,
                    });
                  },
                })
              }
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border transition-colors ${
                project.is_active
                  ? "text-amber-400 border-amber-500/30 hover:bg-amber-500/10"
                  : "text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10"
              }`}
            >
              {project.is_active ? (
                <>
                  <Pause className="w-3 h-3" /> Pause
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" /> Resume
                </>
              )}
            </button>
            <button
              onClick={() =>
                setModal({
                  open: true,
                  title: "Replace API key",
                  message:
                    "The current key stops working immediately. The new key is shown once, for you to pass to the owner securely. The owner can also create a new key in their dashboard.",
                  variant: "danger",
                  confirmLabel: "Replace key",
                  action: async () => {
                    const result = await rotateProjectKey(projectId);
                    setCopied(false);
                    setNewKey(result.new_api_key);
                  },
                })
              }
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-400 border border-zinc-800 rounded hover:text-zinc-200 transition-colors"
            >
              <RotateCw className="w-3 h-3" /> Replace key
            </button>
            <button
              onClick={() =>
                setModal({
                  open: true,
                  title: "Revoke key and pause project",
                  message:
                    "For a leaked key or abuse. The key stops working permanently and the project is paused. To start again, resume the project and have the owner create a new key in their dashboard.",
                  variant: "danger",
                  confirmLabel: "Revoke",
                  action: async () => {
                    await revokeProjectKey(projectId);
                  },
                })
              }
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-red-400 border border-red-500/30 rounded hover:bg-red-500/10 transition-colors"
            >
              <Ban className="w-3 h-3" /> Revoke
            </button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-6">
        <Badge variant={project.is_active ? "success" : "warning"}>
          {project.is_active ? "Accepting events" : "Paused"}
        </Badge>
      </div>

      {newKey && (
        <div className="mb-6 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-xs">
          <div className="mb-2 text-zinc-200">
            New API key. It is shown only once; share it with the owner securely.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-zinc-900 px-2 py-1 font-mono text-zinc-100 break-all">{newKey}</code>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(newKey);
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

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <StatCard
          label="Events"
          value={formatNumber(project.usage.total_events)}
        />
        <StatCard
          label="Tokens"
          value={formatNumber(project.usage.total_tokens)}
        />
        <StatCard
          label="Spend tracked"
          value={formatCost(project.usage.total_cost)}
        />
        <StatCard label="Members" value={project.members.length} />
      </div>

      {/* Metadata */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6">
        <div className="border border-zinc-800/50 rounded-xl p-4 sm:p-5 bg-zinc-900/30">
          <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium mb-3">
            Project details
          </div>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-zinc-500">ID</span>
              <span className="font-mono text-xs text-zinc-400 break-all text-right">
                {project.id}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-zinc-500">Owner</span>
              <span className="text-zinc-300 min-w-0 text-right wrap-break-word">
                {project.owner ? (
                  <Link href={`/users/${project.owner.id}`} className="hover:text-blue-300">
                    {project.owner.email}
                    {project.owner.name ? ` (${project.owner.name})` : ""}
                  </Link>
                ) : (
                  "No owner"
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Created</span>
              <span className="text-zinc-300">
                {formatDate(project.key_created_at)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">First event</span>
              <span className="text-zinc-300">
                {formatDate(project.usage.first_event_at)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Last event</span>
              <span className="text-zinc-300">
                {project.usage.last_event_at ? timeAgo(project.usage.last_event_at) : "Never"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Members */}
      {project.members.length > 0 && (
        <div>
          <h3 className="text-xs uppercase tracking-wider text-zinc-500 mb-3">
            Members
          </h3>
          <DataTable>
            <Thead>
              <tr>
                <Th>Email</Th>
                <Th>Name</Th>
                <Th>Role</Th>
              </tr>
            </Thead>
            <tbody>
              {project.members.map((m) => (
                <tr
                  key={m.user_id}
                  className="hover:bg-zinc-800/30 cursor-pointer transition-colors"
                  onClick={() => router.push(`/users/${m.user_id}`)}
                >
                  <Td className="font-mono text-xs">{m.email}</Td>
                  <Td>{m.name || "--"}</Td>
                  <Td>
                    <Badge
                      variant={
                        m.role === "admin"
                          ? "warning"
                          : m.role === "member"
                            ? "info"
                            : "default"
                      }
                    >
                      {m.role.charAt(0).toUpperCase() + m.role.slice(1)}
                    </Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}

      <ConfirmModal
        open={modal.open}
        title={modal.title}
        message={modal.message}
        confirmLabel={modal.confirmLabel}
        confirmVariant={modal.variant}
        onConfirm={executeModal}
        onCancel={() => setModal((m) => ({ ...m, open: false }))}
        loading={modalLoading}
      />
    </div>
  );
}
