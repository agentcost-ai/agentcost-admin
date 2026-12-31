"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, User as UserIcon, FolderKey, CornerDownLeft, Loader2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { adminSearch, type SearchResults } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface PaletteLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

interface Item {
  key: string;
  href: string;
  title: string;
  detail?: string;
  icon: LucideIcon;
  group: "Pages" | "Users" | "Projects";
}

const EMPTY: SearchResults = { users: [], projects: [] };

/**
 * One box to reach any page, user or project. Opens with Ctrl+K (Cmd+K on a
 * Mac) from anywhere in the admin.
 */
export function CommandPalette({
  open,
  onClose,
  pages,
}: {
  open: boolean;
  onClose: () => void;
  pages: PaletteLink[];
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults>(EMPTY);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);

  // Start fresh each time it opens.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResults(EMPTY);
    setActive(0);
    setFailed(false);
    const t = setTimeout(() => input.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [open]);

  const term = query.trim();

  useEffect(() => {
    if (!open || term.length < 2) {
      setResults(EMPTY);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        setResults(await adminSearch(term, controller.signal));
        setFailed(false);
      } catch (err) {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 200);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [open, term]);

  const items = useMemo<Item[]>(() => {
    const lower = term.toLowerCase();
    const pageItems: Item[] = pages
      .filter((p) => !lower || p.label.toLowerCase().includes(lower))
      .map((p) => ({ key: `page:${p.href}`, href: p.href, title: p.label, icon: p.icon, group: "Pages" }));
    const userItems: Item[] = results.users.map((u) => ({
      key: `user:${u.id}`,
      href: `/users/${u.id}`,
      title: u.name || u.email,
      detail: [
        u.name ? u.email : null,
        u.is_deleted ? "Deleted" : !u.is_active ? "Disabled" : !u.email_verified ? "Unconfirmed" : null,
      ]
        .filter(Boolean)
        .join(" · "),
      icon: UserIcon,
      group: "Users",
    }));
    const projectItems: Item[] = results.projects.map((p) => ({
      key: `project:${p.id}`,
      href: `/projects/${p.id}`,
      title: p.name,
      detail: [p.owner_email, p.is_active ? null : "Inactive"].filter(Boolean).join(" · "),
      icon: FolderKey,
      group: "Projects",
    }));
    return [...userItems, ...projectItems, ...pageItems];
  }, [pages, results, term]);

  useEffect(() => {
    setActive(0);
  }, [items.length]);

  if (!open) return null;

  function go(item: Item | undefined) {
    if (!item) return;
    onClose();
    router.push(item.href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(items[active]);
    } else if (e.key === "Escape") {
      onClose();
    }
  }

  let lastGroup: Item["group"] | null = null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="relative w-full max-w-xl overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-zinc-800 px-4">
          <Search className="h-4 w-4 shrink-0 text-zinc-500" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search users, projects or pages"
            aria-label="Search users, projects or pages"
            className="h-12 w-full bg-transparent text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none"
          />
          {searching && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-zinc-500" />}
          <kbd className="hidden sm:block rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-500">
            Esc
          </kbd>
        </div>

        <ul role="listbox" className="max-h-[55vh] overflow-y-auto py-1.5">
          {items.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-zinc-500">
              {failed
                ? "Search failed. Try again."
                : term.length < 2
                  ? "Type at least two characters."
                  : searching
                    ? "Searching…"
                    : "No matches."}
            </li>
          )}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            const Icon = item.icon;
            return (
              <li key={item.key} role="option" aria-selected={i === active}>
                {header && (
                  <div className="px-4 pb-1 pt-2.5 text-[10px] uppercase tracking-[0.15em] text-zinc-600">
                    {header}
                  </div>
                )}
                <button
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(item)}
                  className={cn(
                    "mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-3 rounded-lg px-3 py-2 text-left",
                    i === active ? "bg-zinc-800 text-zinc-100" : "text-zinc-300",
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{item.title}</span>
                    {item.detail && (
                      <span className="block truncate text-xs text-zinc-500">{item.detail}</span>
                    )}
                  </span>
                  {i === active && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-zinc-500" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
