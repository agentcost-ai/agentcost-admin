"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RotateCcw, X } from "lucide-react";
import {
  getOutreach,
  listLifecycleSends,
  resetCampaign,
  sendTestEmail,
  updateCampaign,
  updateOutreachSettings,
  type LifecycleCampaign,
  type LifecycleSend,
  type OutreachOverview,
} from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/utils";
import {
  Badge,
  ConfirmModal,
  DataTable,
  EmptyState,
  LoadingState,
  PageHeader,
  Pagination,
  SectionCard,
  StatCard,
  Td,
  Th,
  Thead,
} from "@/components/ui/shared";
import {
  CopyFields,
  EmailPreview,
  Field,
  Switch,
  inputClass,
  type Copy,
} from "@/components/lifecycle/EmailEditor";

const SENDS_PAGE = 20;

export default function LifecyclePage() {
  const [data, setData] = useState<OutreachOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<LifecycleCampaign | null>(null);
  const [rowError, setRowError] = useState<{ kind: string; message: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getOutreach());
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loadError)
    return <div className="p-4 sm:p-6 text-sm text-red-400">{loadError}</div>;
  if (!data)
    return (
      <div className="p-4 sm:p-6">
        <LoadingState />
      </div>
    );

  const { settings, stats } = data;

  async function toggleCampaign(c: LifecycleCampaign, enabled: boolean) {
    setRowError(null);
    try {
      await updateCampaign(c.kind, { enabled });
      await load();
    } catch (err) {
      setRowError({
        kind: c.kind,
        message: err instanceof Error ? err.message : "Could not update",
      });
    }
  }

  return (
    <div className="p-4 sm:p-6 max-w-350">
      <PageHeader
        title="Lifecycle Emails"
        description="Email confirmation policy, and the emails AgentCost sends to account holders automatically or on request."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <StatCard label="Unconfirmed accounts" value={stats.unverified_accounts} />
        <StatCard
          label="Confirmation due in 7 days"
          value={settings.verification_required ? stats.restricting_within_7_days : "--"}
          sub={settings.verification_required ? undefined : "Policy is off"}
        />
        <StatCard
          label="Asked to confirm now"
          value={settings.verification_required ? stats.restricted_now : "--"}
          sub={settings.verification_required ? "Past their deadline" : "Policy is off"}
        />
        <StatCard label="Unsubscribed" value={stats.opted_out} sub="From product emails" />
      </div>

      <div className="space-y-5">
        <VerificationPolicy overview={data} onSaved={load} />

        <SectionCard
          title="Automatic emails"
          description="Each email is sent once per person when its moment arrives. Turning one on only affects accounts that reach that moment from now on; use Users to reach existing accounts."
        >
          <ul className="-my-2 divide-y divide-zinc-800/50">
            {data.campaigns.map((c) => (
              <li key={c.kind} className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-zinc-100">{c.name}</span>
                    <Badge variant={c.category === "account" ? "info" : "default"}>
                      {c.category === "account" ? "Account" : "Product"}
                    </Badge>
                    {!c.is_default_copy && <Badge>Edited</Badge>}
                  </div>
                  <p className="text-xs text-zinc-500 mt-1">{c.description}</p>
                  <p className="text-xs text-zinc-400 mt-1">
                    {c.trigger.replace("{n}", String(c.delay_days))}
                    <span className="text-zinc-600">
                      {" · "}
                      {data.stats.sent_last_30_days[c.kind] ?? 0} sent in the last 30 days
                      {c.enabled && c.enabled_at ? ` · on since ${formatDate(c.enabled_at)}` : ""}
                    </span>
                  </p>
                  {rowError?.kind === c.kind && (
                    <p className="text-xs text-amber-400 mt-1.5">{rowError.message}</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setEditing(c)}
                    className="px-2.5 py-1 text-xs text-zinc-400 border border-zinc-800 rounded-lg hover:text-zinc-200"
                  >
                    Edit
                  </button>
                  <Switch
                    checked={c.enabled}
                    onChange={(next) => toggleCampaign(c, next)}
                    label={`Send ${c.name} automatically`}
                  />
                </div>
              </li>
            ))}
          </ul>
        </SectionCard>

        <SendingRules overview={data} onSaved={load} />

        <RecentEmails campaigns={data.campaigns} />
      </div>

      {editing && (
        <CampaignEditor
          campaign={editing}
          overview={data}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Verification policy                                                        */
/* -------------------------------------------------------------------------- */

function VerificationPolicy({
  overview,
  onSaved,
}: {
  overview: OutreachOverview;
  onSaved: () => Promise<void>;
}) {
  const { settings, stats } = overview;
  const [required, setRequired] = useState(settings.verification_required);
  const [days, setDays] = useState(settings.verification_grace_days);
  const [cleanupDays, setCleanupDays] = useState(settings.unconfirmed_cleanup_days);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRequired(settings.verification_required);
    setDays(settings.verification_grace_days);
    setCleanupDays(settings.unconfirmed_cleanup_days);
  }, [settings.verification_required, settings.verification_grace_days, settings.unconfirmed_cleanup_days]);

  const dirty =
    required !== settings.verification_required ||
    days !== settings.verification_grace_days ||
    cleanupDays !== settings.unconfirmed_cleanup_days;
  const turningOn = required && !settings.verification_required;
  const firstDeadline = new Date(Date.now() + days * 86_400_000);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await updateOutreachSettings({
        verification_required: required,
        verification_grace_days: days,
        unconfirmed_cleanup_days: cleanupDays,
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
      setConfirming(false);
    }
  }

  return (
    <SectionCard
      title="Email confirmation"
      description="New accounts can use AgentCost straight away. This decides how long they may stay unconfirmed."
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-sm text-zinc-100">Require confirmation</div>
              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                After the grace period, an unconfirmed account is asked to
                confirm before it can continue to the dashboard.
              </p>
            </div>
            <Switch checked={required} onChange={setRequired} label="Require confirmation" />
          </div>
          <Field label="Grace period" hint="Days an account may stay unconfirmed, counted from signup (or from when this policy was switched on, whichever is later).">
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={90}
                value={days}
                onChange={(e) => setDays(Math.max(1, Math.min(90, Number(e.target.value) || 1)))}
                className={`${inputClass} w-24`}
              />
              <span className="text-sm text-zinc-500">days</span>
            </div>
          </Field>
          <Field
            label="Remove unused unconfirmed accounts"
            hint="Deletes accounts that never confirmed, never sent any usage and belong to no team, so an address someone else signed up with is freed. Accounts with an extended deadline are kept. Set 0 to turn off."
          >
            <div className="flex items-center gap-2">
              <span className="text-sm text-zinc-500">after</span>
              <input
                type="number"
                min={0}
                max={365}
                value={cleanupDays}
                onChange={(e) => setCleanupDays(Math.max(0, Math.min(365, Number(e.target.value) || 0)))}
                className={`${inputClass} w-24`}
              />
              <span className="text-sm text-zinc-500">days</span>
            </div>
            <p className="mt-1.5 text-xs text-zinc-500">
              {settings.unconfirmed_cleanup_days > 0
                ? `${stats.cleanup_candidates} account(s) match now. Removal runs hourly.`
                : "Off."}
            </p>
          </Field>
          <div className="flex items-center gap-3">
            <button
              onClick={() => (turningOn ? setConfirming(true) : save())}
              disabled={!dirty || saving}
              className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg disabled:opacity-40"
            >
              {saving ? "Saving…" : "Save policy"}
            </button>
            {error && <span className="text-xs text-red-400">{error}</span>}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800/60 bg-zinc-950/40 p-4 text-xs leading-relaxed text-zinc-400 space-y-2.5">
          <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">
            What people experience
          </div>
          <p>
            <span className="text-zinc-200">During the grace period</span>, the
            dashboard shows a notice with the date confirmation is due.
            Everything works as normal.
          </p>
          <p>
            <span className="text-zinc-200">After it</span>, signing in shows a
            confirmation screen with a button to resend the link. Their
            projects, API keys and history are untouched.
          </p>
          <p>
            <span className="text-zinc-200">Always</span>: data sent by the SDK
            keeps being recorded, so nobody&apos;s agents stop reporting.
            Accounts that sign in with Google or GitHub are confirmed
            automatically.
          </p>
          {settings.verification_enforced_since && (
            <p className="text-zinc-500">
              On since {formatDateTime(settings.verification_enforced_since)}.
            </p>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirming}
        title="Require email confirmation?"
        message={`${stats.unverified_accounts} unconfirmed account(s) will have until ${formatDate(firstDeadline.toISOString())} to confirm. New accounts get ${days} days from signup. You can extend the deadline for anyone from their user page.`}
        confirmLabel="Turn on"
        confirmVariant="primary"
        onConfirm={save}
        onCancel={() => setConfirming(false)}
        loading={saving}
      />
    </SectionCard>
  );
}

/* -------------------------------------------------------------------------- */
/*  Sending rules                                                              */
/* -------------------------------------------------------------------------- */

function SendingRules({
  overview,
  onSaved,
}: {
  overview: OutreachOverview;
  onSaved: () => Promise<void>;
}) {
  const { settings } = overview;
  const [fromName, setFromName] = useState(settings.from_name ?? "");
  const [fromEmail, setFromEmail] = useState(settings.from_email ?? "");
  const [replyTo, setReplyTo] = useState(settings.reply_to_email ?? "");
  const [limit, setLimit] = useState(settings.daily_send_limit);
  const [spacing, setSpacing] = useState(settings.min_hours_between_emails);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setState("saving");
    setError(null);
    try {
      const trimmed = replyTo.trim();
      const sender = fromEmail.trim();
      await updateOutreachSettings({
        ...(sender
          ? { from_email: sender, from_name: fromName.trim() }
          : { clear_from: true }),
        ...(trimmed ? { reply_to_email: trimmed } : { clear_reply_to: true }),
        daily_send_limit: limit,
        min_hours_between_emails: spacing,
      });
      await onSaved();
      setState("saved");
      setTimeout(() => setState("idle"), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
      setState("idle");
    }
  }

  return (
    <SectionCard
      title="Sending rules"
      description="Apply to every lifecycle email. Keeping volume steady protects the domain's sending reputation."
    >
      <div className="grid gap-4 md:grid-cols-2 mb-4">
        <Field
          label="Sender name"
          hint="Shown as the sender in the inbox."
        >
          <input
            type="text"
            value={fromName}
            maxLength={100}
            placeholder="AgentCost"
            onChange={(e) => setFromName(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field
          label="Sender address"
          hint={`Must be on ${settings.sending_domain}. No mailbox is needed. Leave empty to use ${settings.default_from}. Account emails such as password resets always use that address.`}
        >
          <input
            type="email"
            value={fromEmail}
            placeholder={`team@${settings.sending_domain}`}
            onChange={(e) => setFromEmail(e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field
          label="Reply-to address"
          hint="Where replies go. Required for the emails that invite replies: Getting started, Check-in and Welcome back. Use a mailbox your team reads."
        >
          <input
            type="email"
            value={replyTo}
            placeholder="support@agentcost.tech"
            onChange={(e) => setReplyTo(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Daily limit" hint="Most automatic emails sent in any 24 hours.">
          <input
            type="number"
            min={1}
            max={5000}
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value) || 1)}
            className={inputClass}
          />
        </Field>
        <Field label="Minimum spacing (hours)" hint="No one receives two lifecycle emails closer together than this.">
          <input
            type="number"
            min={1}
            max={720}
            value={spacing}
            onChange={(e) => setSpacing(Number(e.target.value) || 1)}
            className={inputClass}
          />
        </Field>
      </div>
      <div className="flex items-center gap-3 mt-4">
        <button
          onClick={save}
          disabled={state === "saving"}
          className="px-3 py-1.5 text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-lg disabled:opacity-40"
        >
          {state === "saving" ? "Saving…" : "Save rules"}
        </button>
        {state === "saved" && <span className="text-xs text-emerald-400">Saved</span>}
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>
    </SectionCard>
  );
}

/* -------------------------------------------------------------------------- */
/*  Recent emails                                                              */
/* -------------------------------------------------------------------------- */

function RecentEmails({ campaigns }: { campaigns: LifecycleCampaign[] }) {
  const [items, setItems] = useState<LifecycleSend[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [kind, setKind] = useState("");
  const [loading, setLoading] = useState(true);
  const names = Object.fromEntries(campaigns.map((c) => [c.kind, c.name]));

  useEffect(() => {
    setLoading(true);
    listLifecycleSends({ kind: kind || undefined, limit: SENDS_PAGE, offset })
      .then((r) => {
        setItems(r.items);
        setTotal(r.total);
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [kind, offset]);

  return (
    <SectionCard
      title="Recent emails"
      actions={
        <select
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setOffset(0);
          }}
          className="px-2 py-1 text-xs bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-300"
        >
          <option value="">All emails</option>
          {campaigns.map((c) => (
            <option key={c.kind} value={c.kind}>
              {c.name}
            </option>
          ))}
          <option value="custom">Custom messages</option>
        </select>
      }
    >
      {loading && !items.length ? (
        <LoadingState className="py-8" />
      ) : items.length === 0 ? (
        <EmptyState message="No lifecycle emails sent yet" className="py-8" />
      ) : (
        <DataTable className="-m-1">
          <Thead>
            <tr>
              <Th>Recipient</Th>
              <Th>Email</Th>
              <Th>Subject</Th>
              <Th>Sent by</Th>
              <Th>Status</Th>
              <Th>When</Th>
            </tr>
          </Thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id} className="hover:bg-zinc-800/30 transition-colors">
                <Td>
                  <Link href={`/users/${s.user_id}`} className="font-mono text-xs hover:text-zinc-100">
                    {s.email}
                  </Link>
                </Td>
                <Td className="text-xs">{names[s.kind] ?? "Custom message"}</Td>
                <Td className="text-xs text-zinc-400 max-w-80 truncate">{s.subject}</Td>
                <Td className="text-xs">{s.trigger === "auto" ? "Automatic" : "Admin"}</Td>
                <Td>
                  <Badge variant={s.status === "sent" ? "success" : s.status === "failed" ? "danger" : "default"}>
                    {s.status === "sent" ? "Sent" : s.status === "failed" ? "Failed" : "Sending"}
                  </Badge>
                </Td>
                <Td className="text-xs text-zinc-500">{formatDateTime(s.created_at)}</Td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={6}>
                <Pagination total={total} limit={SENDS_PAGE} offset={offset} onPageChange={setOffset} />
              </td>
            </tr>
          </tfoot>
        </DataTable>
      )}
    </SectionCard>
  );
}

/* -------------------------------------------------------------------------- */
/*  Campaign editor                                                            */
/* -------------------------------------------------------------------------- */

function CampaignEditor({
  campaign,
  overview,
  onClose,
  onSaved,
}: {
  campaign: LifecycleCampaign;
  overview: OutreachOverview;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [copy, setCopy] = useState<Copy>({
    subject: campaign.subject,
    body: campaign.body,
    cta_label: campaign.cta_label,
  });
  const [delay, setDelay] = useState(campaign.delay_days);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await updateCampaign(campaign.kind, { ...copy, delay_days: delay });
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
      setBusy(false);
    }
  }

  async function reset() {
    setBusy(true);
    setError(null);
    try {
      const fresh = await resetCampaign(campaign.kind);
      setCopy({ subject: fresh.subject, body: fresh.body, cta_label: fresh.cta_label });
      setNote("Restored the default wording.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setError(null);
    setNote(null);
    try {
      const out = await sendTestEmail({ kind: campaign.kind, ...copy });
      setNote(`Test sent to ${out.recipient}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test failed");
    }
  }

  const [before, after] = campaign.trigger.split("{n}");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={busy ? undefined : onClose} />
      <div className="relative flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800/60 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">{campaign.name}</h3>
            <p className="text-xs text-zinc-500 mt-0.5">{campaign.description}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1 text-zinc-500 hover:text-zinc-200">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-2">
          <div className="space-y-5">
            <Field label="When">
              <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-400">
                {before}
                <input
                  type="number"
                  min={1}
                  max={campaign.max_delay_days}
                  value={delay}
                  onChange={(e) => setDelay(Math.max(1, Number(e.target.value) || 1))}
                  className={`${inputClass} w-20`}
                />
                {after.trim()}
              </div>
            </Field>
            <CopyFields
              kind={campaign.kind}
              value={copy}
              onChange={setCopy}
              hasButton={campaign.has_button}
              placeholders={overview.placeholders}
            />
          </div>
          <EmailPreview kind={campaign.kind} copy={copy} />
        </div>

        <div className="flex flex-col gap-3 border-t border-zinc-800/60 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 text-xs">
            <button
              onClick={reset}
              disabled={busy}
              className="flex items-center gap-1.5 text-zinc-500 hover:text-zinc-200 disabled:opacity-40"
            >
              <RotateCcw className="w-3 h-3" /> Restore default wording
            </button>
            {error ? (
              <span className="text-red-400">{error}</span>
            ) : note ? (
              <span className="text-emerald-400">{note}</span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={test}
              disabled={busy}
              className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 border border-zinc-800 rounded-lg disabled:opacity-40"
            >
              Send me a test
            </button>
            <button
              onClick={save}
              disabled={busy}
              className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg disabled:opacity-40"
            >
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
