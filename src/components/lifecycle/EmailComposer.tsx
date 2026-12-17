"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import {
  getOutreach,
  sendLifecycleEmail,
  sendTestEmail,
  type ComposeKind,
  type LifecycleCampaign,
  type OutreachOverview,
  type SendResult,
} from "@/lib/api";
import { Badge } from "@/components/ui/shared";
import { cn } from "@/lib/utils";
import { CopyFields, EmailPreview, type Copy } from "./EmailEditor";

export interface Recipient {
  id: string;
  email: string;
}

const CUSTOM_COPY: Copy = {
  subject: "",
  body: "Hi {first_name},\n\n",
  cta_label: null,
};

/**
 * Send a lifecycle email, or a custom message, to chosen users right now.
 * Starts from the saved copy of the chosen email; edits here apply to this
 * send only and never change the automatic email.
 */
export function EmailComposer({
  open,
  recipients,
  initialKind = "check_in",
  onClose,
  onSent,
}: {
  open: boolean;
  recipients: Recipient[];
  initialKind?: ComposeKind;
  onClose: () => void;
  onSent?: (result: SendResult) => void;
}) {
  const [overview, setOverview] = useState<OutreachOverview | null>(null);
  const [kind, setKind] = useState<ComposeKind>(initialKind);
  const [copy, setCopy] = useState<Copy>(CUSTOM_COPY);
  const [stage, setStage] = useState<"edit" | "confirm" | "sending" | "done">(
    "edit",
  );
  const [result, setResult] = useState<SendResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testNote, setTestNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStage("edit");
    setResult(null);
    setError(null);
    setTestNote(null);
    setKind(initialKind);
    getOutreach()
      .then((o) => {
        setOverview(o);
        setCopy(copyFor(initialKind, o.campaigns));
      })
      .catch((err) => setError(err.message));
  }, [open, initialKind]);

  const campaign = useMemo(
    () => overview?.campaigns.find((c) => c.kind === kind) ?? null,
    [overview, kind],
  );

  if (!open) return null;

  const single = recipients.length === 1;
  const audience = single
    ? recipients[0].email
    : `${recipients.length} people`;
  const category = kind === "custom" ? "product" : campaign?.category;
  const canSend =
    copy.subject.trim().length > 0 &&
    copy.body.trim().length > 0 &&
    recipients.length > 0;

  function choose(next: ComposeKind) {
    setKind(next);
    setError(null);
    if (overview) setCopy(copyFor(next, overview.campaigns));
  }

  async function handleTest() {
    setTestNote(null);
    setError(null);
    try {
      const out = await sendTestEmail({ kind, ...copy });
      setTestNote(`Test sent to ${out.recipient}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test failed");
    }
  }

  async function handleSend() {
    setStage("sending");
    setError(null);
    try {
      const out = await sendLifecycleEmail({
        kind,
        ...copy,
        user_ids: recipients.map((r) => r.id),
      });
      setResult(out);
      setStage("done");
      onSent?.(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sending failed");
      setStage("edit");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={stage === "sending" ? undefined : onClose}
      />
      <div className="relative flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800/60 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-zinc-100">
              Email {audience}
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Changes here apply to this send only. Automatic emails are edited
              under Lifecycle Emails.
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={stage === "sending"}
            aria-label="Close"
            className="p-1 text-zinc-500 hover:text-zinc-200 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {stage === "done" && result ? (
          <SendSummary result={result} onClose={onClose} />
        ) : (
          <>
            <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-2">
              <div className="space-y-5">
                {/* Template picker */}
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium mb-2">
                    Start from
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(overview?.campaigns ?? []).map((c) => (
                      <KindButton
                        key={c.kind}
                        active={kind === c.kind}
                        onClick={() => choose(c.kind)}
                      >
                        {c.name}
                      </KindButton>
                    ))}
                    <KindButton
                      active={kind === "custom"}
                      onClick={() => choose("custom")}
                    >
                      Custom message
                    </KindButton>
                  </div>
                  {category && (
                    <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-zinc-500">
                      <Badge variant={category === "account" ? "info" : "default"}>
                        {category === "account" ? "Account email" : "Product email"}
                      </Badge>
                      <span>
                        {category === "account"
                          ? "Sent only to people it applies to, such as accounts that haven't confirmed. Includes a fresh confirmation link."
                          : "Includes an unsubscribe link. People who unsubscribed from product emails are skipped."}
                      </span>
                    </p>
                  )}
                </div>

                <CopyFields
                  kind={kind}
                  value={copy}
                  onChange={setCopy}
                  hasButton={kind !== "custom" && !!campaign?.has_button}
                  placeholders={overview?.placeholders ?? []}
                />
              </div>

              <EmailPreview
                kind={kind}
                copy={copy}
                userId={recipients[0]?.id}
              />
            </div>

            {/* Footer */}
            <div className="flex flex-col gap-3 border-t border-zinc-800/60 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-h-5 text-xs">
                {error ? (
                  <span className="text-red-400">{error}</span>
                ) : testNote ? (
                  <span className="text-emerald-400">{testNote}</span>
                ) : stage === "confirm" ? (
                  <span className="text-zinc-300">
                    Send this email to {audience} now? People it doesn&apos;t
                    apply to are skipped and listed afterwards.
                  </span>
                ) : (
                  <span className="text-zinc-600">
                    Preview shows the email as{" "}
                    {single ? "this person" : "the first person"} will see it.
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {stage === "confirm" ? (
                  <>
                    <button
                      onClick={() => setStage("edit")}
                      className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 border border-zinc-800 rounded-lg"
                    >
                      Back
                    </button>
                    <button
                      onClick={handleSend}
                      className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg"
                    >
                      Send now
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={handleTest}
                      disabled={!canSend || stage === "sending"}
                      className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 border border-zinc-800 rounded-lg disabled:opacity-40"
                    >
                      Send me a test
                    </button>
                    <button
                      onClick={() => setStage("confirm")}
                      disabled={!canSend || stage === "sending"}
                      className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg disabled:opacity-40"
                    >
                      {stage === "sending"
                        ? "Sending…"
                        : `Send to ${single ? "1 person" : audience}`}
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function copyFor(kind: ComposeKind, campaigns: LifecycleCampaign[]): Copy {
  if (kind === "custom") return CUSTOM_COPY;
  const c = campaigns.find((x) => x.kind === kind);
  return c
    ? { subject: c.subject, body: c.body, cta_label: c.cta_label }
    : CUSTOM_COPY;
}

function KindButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "px-2.5 py-1 text-xs rounded-lg border transition-colors",
        active
          ? "border-blue-500/50 bg-blue-500/10 text-blue-300"
          : "border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700",
      )}
    >
      {children}
    </button>
  );
}

function SendSummary({
  result,
  onClose,
}: {
  result: SendResult;
  onClose: () => void;
}) {
  return (
    <div className="flex-1 overflow-y-auto p-5">
      <div className="grid grid-cols-3 gap-3 mb-5">
        <Tally label="Sent" value={result.sent.length} tone="text-emerald-400" />
        <Tally label="Skipped" value={result.skipped.length} tone="text-zinc-300" />
        <Tally label="Failed" value={result.failed.length} tone={result.failed.length ? "text-red-400" : "text-zinc-300"} />
      </div>
      {result.skipped.length > 0 && (
        <div className="mb-4">
          <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium mb-2">
            Skipped
          </div>
          <ul className="divide-y divide-zinc-800/60 rounded-lg border border-zinc-800/60">
            {result.skipped.map((s) => (
              <li key={s.user_id} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-xs">
                <span className="font-mono text-zinc-300 break-all">{s.email}</span>
                <span className="text-zinc-500">{s.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {result.failed.length > 0 && (
        <p className="mb-4 text-xs text-red-400">
          {result.failed.length} email(s) could not be delivered to the mail
          provider. They are listed as failed under Recent emails.
        </p>
      )}
      <div className="flex justify-end">
        <button
          onClick={onClose}
          className="px-3 py-1.5 text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-lg"
        >
          Done
        </button>
      </div>
    </div>
  );
}

function Tally({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl border border-zinc-800/50 bg-zinc-900/40 px-4 py-3">
      <div className="text-[11px] uppercase tracking-wider text-zinc-500 mb-1">{label}</div>
      <div className={cn("text-xl font-semibold font-mono", tone)}>{value}</div>
    </div>
  );
}
