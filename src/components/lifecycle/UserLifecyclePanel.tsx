"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, MailCheck, Send, ShieldCheck } from "lucide-react";
import {
  extendVerificationDeadline,
  getUserVerification,
  listLifecycleSends,
  verifyUserEmail,
  type ComposeKind,
  type LifecycleSend,
  type UserVerificationState,
} from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/utils";
import { Badge, ConfirmModal } from "@/components/ui/shared";
import { EmailComposer } from "./EmailComposer";

const KIND_NAMES: Record<string, string> = {
  verify_final: "Final confirmation notice",
  verify_reminder: "Confirmation reminder",
  activation: "Getting started",
  check_in: "Check-in",
  reengagement: "Welcome back",
  custom: "Custom message",
};

/**
 * Email confirmation state and lifecycle email history for one user, with
 * the actions an admin needs: remind, extend the deadline, confirm by hand,
 * or send any lifecycle email.
 */
export function UserLifecyclePanel({
  userId,
  email,
  onChanged,
}: {
  userId: string;
  email: string;
  onChanged?: () => void;
}) {
  const [state, setState] = useState<UserVerificationState | null>(null);
  const [sends, setSends] = useState<LifecycleSend[]>([]);
  const [composeKind, setComposeKind] = useState<ComposeKind | null>(null);
  const [confirmVerify, setConfirmVerify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, h] = await Promise.all([
        getUserVerification(userId),
        listLifecycleSends({ user_id: userId, limit: 10 }),
      ]);
      setState(s);
      setSends(h.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  async function extend() {
    setBusy(true);
    setError(null);
    try {
      setState(await extendVerificationDeadline(userId, 7));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not extend");
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      setState(await verifyUserEmail(userId));
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm");
    } finally {
      setBusy(false);
      setConfirmVerify(false);
    }
  }

  if (!state) {
    return error ? (
      <p className="mb-6 text-xs text-red-400">{error}</p>
    ) : null;
  }

  const pending = !state.email_verified;

  return (
    <div className="mb-6 border border-zinc-800/50 rounded-xl bg-zinc-900/30">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-zinc-800/40">
        <h3 className="text-xs uppercase tracking-wider text-zinc-400 font-medium">
          Email confirmation &amp; lifecycle emails
        </h3>
        <button
          onClick={() => setComposeKind(pending ? "verify_reminder" : "check_in")}
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-zinc-400 border border-zinc-800 rounded hover:text-zinc-200"
        >
          <Send className="w-3 h-3" /> Send lifecycle email
        </button>
      </div>

      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-2">
        {/* State */}
        <div className="space-y-2 text-sm">
          <Row label="Email">
            {state.email_verified ? (
              <Badge variant="success">Confirmed</Badge>
            ) : state.verification_required ? (
              <Badge variant="warning">Confirmation required</Badge>
            ) : (
              <Badge>Not confirmed</Badge>
            )}
          </Row>
          {pending && (
            <Row label="Deadline">
              <span className="text-zinc-300">
                {state.verification_deadline
                  ? formatDate(state.verification_deadline)
                  : state.policy_enabled
                    ? "--"
                    : "None (policy is off)"}
                {state.deadline_overridden && (
                  <span className="text-zinc-500"> · extended by an admin</span>
                )}
              </span>
            </Row>
          )}
          {pending && (
            <Row label="Last link sent">
              <span className="text-zinc-300">
                {formatDateTime(state.verification_sent_at)}
              </span>
            </Row>
          )}
          <Row label="Product emails">
            {state.product_emails_opted_out_at ? (
              <span className="text-zinc-300">
                Unsubscribed {formatDate(state.product_emails_opted_out_at)}
              </span>
            ) : (
              <span className="text-zinc-300">Subscribed</span>
            )}
          </Row>

          {pending && (
            <div className="flex flex-wrap gap-2 pt-2">
              <ActionButton onClick={() => setComposeKind("verify_reminder")} disabled={busy}>
                <MailCheck className="w-3 h-3" /> Send reminder
              </ActionButton>
              {state.policy_enabled && (
                <ActionButton onClick={extend} disabled={busy}>
                  <CalendarPlus className="w-3 h-3" /> Give 7 more days
                </ActionButton>
              )}
              <ActionButton onClick={() => setConfirmVerify(true)} disabled={busy}>
                <ShieldCheck className="w-3 h-3" /> Mark as confirmed
              </ActionButton>
            </div>
          )}
          {error && <p className="text-xs text-red-400 pt-1">{error}</p>}
        </div>

        {/* History */}
        <div>
          <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium mb-2">
            Recent lifecycle emails
          </div>
          {sends.length === 0 ? (
            <p className="text-xs text-zinc-600">None sent yet.</p>
          ) : (
            <ul className="divide-y divide-zinc-800/50 rounded-lg border border-zinc-800/50">
              {sends.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="text-zinc-300">{KIND_NAMES[s.kind] ?? s.kind}</div>
                    <div className="truncate text-zinc-600">{s.subject}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className={s.status === "failed" ? "text-red-400" : "text-zinc-400"}>
                      {s.status === "failed" ? "Failed" : s.trigger === "auto" ? "Automatic" : "Admin"}
                    </div>
                    <div className="text-zinc-600">{formatDate(s.created_at)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <EmailComposer
        open={composeKind !== null}
        recipients={[{ id: userId, email }]}
        initialKind={composeKind ?? "check_in"}
        onClose={() => setComposeKind(null)}
        onSent={() => load()}
      />

      <ConfirmModal
        open={confirmVerify}
        title="Mark email as confirmed?"
        message={`Only do this if you know ${email} belongs to this person, for example from a support conversation. It lets them accept project invitations sent to this address. The action is recorded in the audit log.`}
        confirmLabel="Mark as confirmed"
        confirmVariant="primary"
        onConfirm={verify}
        onCancel={() => setConfirmVerify(false)}
        loading={busy}
      />
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-zinc-500">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}

function ActionButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-300 border border-zinc-800 rounded hover:text-zinc-100 hover:border-zinc-700 disabled:opacity-40"
    >
      {children}
    </button>
  );
}
