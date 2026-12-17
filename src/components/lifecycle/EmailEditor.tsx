"use client";

import { useEffect, useRef, useState } from "react";
import { previewEmail, type ComposeKind } from "@/lib/api";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/*  Inputs                                                                     */
/* -------------------------------------------------------------------------- */

export const inputClass =
  "w-full px-3 py-2 text-sm bg-zinc-900/80 border border-zinc-800 rounded-lg text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/20";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-[11px] uppercase tracking-wider text-zinc-500 font-medium mb-1.5">
        {label}
      </span>
      {children}
      {hint && (
        <span className="block text-[11px] text-zinc-600 mt-1.5">{hint}</span>
      )}
    </label>
  );
}

/** Small on/off switch matching the admin palette. */
export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:opacity-40",
        checked
          ? "bg-blue-600 border-blue-500"
          : "bg-zinc-800 border-zinc-700",
      )}
    >
      <span
        className={cn(
          "inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform",
          checked ? "translate-x-4.5" : "translate-x-0.5",
        )}
      />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*  Subject / message / button fields with placeholder insertion               */
/* -------------------------------------------------------------------------- */

export interface Copy {
  subject: string;
  body: string;
  cta_label: string | null;
}

const DEADLINE_ONLY = new Set(["deadline", "days_left"]);

export function CopyFields({
  kind,
  value,
  onChange,
  hasButton,
  placeholders,
}: {
  kind: ComposeKind;
  value: Copy;
  onChange: (next: Copy) => void;
  hasButton: boolean;
  placeholders: { key: string; description: string }[];
}) {
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const available = placeholders.filter(
    (p) => kind === "verify_final" || !DEADLINE_ONLY.has(p.key),
  );

  function insert(key: string) {
    const token = `{${key}}`;
    const el = bodyRef.current;
    if (!el) {
      onChange({ ...value, body: value.body + token });
      return;
    }
    const start = el.selectionStart ?? value.body.length;
    const end = el.selectionEnd ?? start;
    const body = value.body.slice(0, start) + token + value.body.slice(end);
    onChange({ ...value, body });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <div className="space-y-4">
      <Field label="Subject">
        <input
          type="text"
          value={value.subject}
          maxLength={200}
          onChange={(e) => onChange({ ...value, subject: e.target.value })}
          className={inputClass}
        />
      </Field>
      <Field
        label="Message"
        hint="Plain text. Leave a blank line between paragraphs. Links are made clickable automatically. The sign-off is added for you."
      >
        <textarea
          ref={bodyRef}
          value={value.body}
          rows={11}
          maxLength={5000}
          onChange={(e) => onChange({ ...value, body: e.target.value })}
          className={cn(inputClass, "resize-y leading-relaxed")}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-zinc-600 mr-1">Insert</span>
        {available.map((p) => (
          <button
            key={p.key}
            type="button"
            title={p.description}
            onClick={() => insert(p.key)}
            className="px-2 py-0.5 text-[11px] font-mono text-zinc-400 border border-zinc-800 rounded-md hover:text-zinc-100 hover:border-zinc-700 transition-colors"
          >
            {`{${p.key}}`}
          </button>
        ))}
      </div>
      {hasButton && (
        <Field
          label="Button label"
          hint="The button's destination is set by the email type."
        >
          <input
            type="text"
            value={value.cta_label ?? ""}
            maxLength={60}
            onChange={(e) =>
              onChange({ ...value, cta_label: e.target.value || null })
            }
            className={inputClass}
          />
        </Field>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Live preview                                                               */
/* -------------------------------------------------------------------------- */

export function EmailPreview({
  kind,
  copy,
  userId,
}: {
  kind: ComposeKind;
  copy: Copy;
  userId?: string;
}) {
  const [html, setHtml] = useState<string>("");
  const [subject, setSubject] = useState<string>("");
  const [recipient, setRecipient] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const out = await previewEmail({
          kind,
          subject: copy.subject,
          body: copy.body,
          cta_label: copy.cta_label,
          user_id: userId,
        });
        setHtml(out.html);
        setSubject(out.subject);
        setRecipient(out.recipient);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Preview unavailable");
      }
    }, 350);
    return () => clearTimeout(t);
  }, [kind, copy.subject, copy.body, copy.cta_label, userId]);

  return (
    <div className="flex h-full min-h-130 flex-col overflow-hidden rounded-xl border border-zinc-800/60 bg-zinc-950">
      <div className="border-b border-zinc-800/60 px-4 py-3 space-y-1">
        <div className="flex gap-2 text-[11px]">
          <span className="w-12 shrink-0 text-zinc-600">To</span>
          <span className="truncate font-mono text-zinc-400">
            {recipient || "--"}
          </span>
        </div>
        <div className="flex gap-2 text-[11px]">
          <span className="w-12 shrink-0 text-zinc-600">Subject</span>
          <span className="truncate text-zinc-200">{subject || "--"}</span>
        </div>
      </div>
      {error ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-amber-400/90">
          {error}
        </div>
      ) : (
        <iframe
          title="Email preview"
          srcDoc={html}
          sandbox=""
          className="w-full flex-1 bg-[#0d0d0f]"
        />
      )}
    </div>
  );
}
