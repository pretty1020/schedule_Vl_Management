"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

export type NavItem = { href: string; label: string };
export type NavSection = { id: string; title: string; items: NavItem[] };

/** Bump when defaults change so stale localStorage does not keep groups open. */
const STORAGE_KEY = "wfm.nav.expanded.v2";

function sectionContainsPath(section: NavSection, pathname: string): boolean {
  return section.items.some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
}

function readStored(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStored(map: Record<string, boolean>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota / private mode
  }
}

export function SideNav({ sections }: { sections: NavSection[] }) {
  const pathname = usePathname();
  const sectionKey = useMemo(() => sections.map((s) => s.id).join("|"), [sections]);

  // Default: all collapsed for a clean sidebar. Expand only when the user opens a group.
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const section of sections) initial[section.id] = false;
    return initial;
  });
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const stored = readStored();
    const next: Record<string, boolean> = {};
    for (const section of sections) {
      next[section.id] = stored[section.id] === true;
    }
    setExpanded(next);
    setHydrated(true);
  }, [sectionKey, sections]);

  function toggle(id: string) {
    setExpanded((prev) => {
      const opening = !prev[id];
      const next: Record<string, boolean> = {};
      for (const section of sections) {
        // Accordion: only one group open at a time.
        next[section.id] = opening && section.id === id;
      }
      writeStored(next);
      return next;
    });
  }

  return (
    <nav aria-label="Primary" className="space-y-1.5">
      {sections.map((section) => {
        const open = hydrated ? (expanded[section.id] ?? false) : false;
        const hasActive = sectionContainsPath(section, pathname);
        const panelId = `nav-section-${section.id}`;
        return (
          <div
            key={section.id}
            className={`rounded-xl border transition ${
              hasActive
                ? "border-white/15 bg-white/[0.04]"
                : "border-white/5 bg-transparent"
            }`}
          >
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => toggle(section.id)}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition hover:bg-white/5"
            >
              <span className="flex items-center gap-2">
                <span className="text-[0.68rem] font-bold tracking-[0.16em] text-sidebar-muted uppercase">
                  {section.title}
                </span>
                {hasActive && !open ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-lime" aria-label="Current section" />
                ) : null}
              </span>
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/10 text-sidebar-muted transition ${
                  open ? "rotate-90 bg-white/5" : "rotate-0"
                }`}
                aria-hidden
              >
                <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M4.5 2.5 8 6l-3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </button>
            <ul id={panelId} className={`space-y-0.5 px-1.5 pb-2 ${open ? "block" : "hidden"}`}>
              {section.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={`flex items-center rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                        active
                          ? "bg-[color-mix(in_srgb,var(--sky)_22%,transparent)] text-white shadow-[inset_0_0_0_1px_rgb(0_174_239_/_0.35)]"
                          : "text-sidebar-text hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      <span
                        className={`mr-2 h-1.5 w-1.5 rounded-full ${active ? "bg-lime" : "bg-sidebar-muted"}`}
                        aria-hidden
                      />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
