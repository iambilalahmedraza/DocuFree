"use client";

import Link from "next/link";
import Image from "next/image";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Command,
  FilePen,
  Files,
  Scissors,
  Minimize2,
  RotateCw,
  ListOrdered,
  PenLine,
  Images,
  ImagePlus,
  FileText,
  FileType,
  TextSearch,
  FilePenLine,
  Table2,
  ImageDown,
  ScanText,
  Menu,
  Search,
  ShieldCheck,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  House,
  LockKeyhole,
  LockKeyholeOpen,
  Stamp,
  ClipboardPen,
  Crop,
  FileUser,
} from "lucide-react";
import { tools, toolGroups, type ToolId } from "@/lib/catalog";

const iconMap = {
  "edit-pdf": FilePen,
  "merge-pdf": Files,
  "split-pdf": Scissors,
  "compress-pdf": Minimize2,
  "rotate-pdf": RotateCw,
  "organize-pdf": ListOrdered,
  "sign-pdf": PenLine,
  "pdf-to-image": Images,
  "image-to-pdf": ImagePlus,
  "pdf-to-word": FileText,
  "word-to-pdf": FileType,
  "extract-text": TextSearch,
  "edit-word": FilePenLine,
  "edit-excel": Table2,
  "compress-image": ImageDown,
  "image-to-text": ScanText,
  "protect-pdf": LockKeyhole,
  "unlock-pdf": LockKeyholeOpen,
  "watermark-pdf": Stamp,
  "fill-pdf": ClipboardPen,
  "ocr-pdf": ScanText,
  "resize-image": Crop,
  "bulk-convert": Files,
  "resume-builder": FileUser,
} satisfies Record<ToolId, typeof FilePen>;

export function ToolIcon({ id, size = 19 }: { id: ToolId; size?: number }) {
  const Icon = iconMap[id];
  return <Icon size={size} strokeWidth={1.8} />;
}

export default function WorkspaceShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
      if (event.key === "Escape") setSearchOpen(false);
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  useEffect(() => {
    if (!searchOpen) return;
    const timer = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [searchOpen]);
  const active = tools.find(
    (tool) => pathname === `/${tool.id}/` || pathname === `/${tool.id}`,
  );
  const documentRoute = Boolean(
    active &&
    ["edit-pdf", "pdf-to-word", "edit-word", "word-to-pdf"].includes(active.id),
  );
  const filtered = tools.filter((tool) =>
    `${tool.title} ${tool.description} ${tool.category}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <div className={`app-shell ${documentRoute ? "editor-shell" : ""}`}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {mobileOpen && (
        <button
          className="fixed inset-0 z-30 bg-black/70 lg:hidden"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`sidebar ${collapsed ? "sidebar-collapsed" : ""} ${mobileOpen ? "sidebar-mobile-open" : ""}`}
        aria-label="Tool navigation"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-5">
          <Link
            href="/"
            aria-label="DocuFree home"
            onClick={() => setMobileOpen(false)}
            className="inline-flex min-w-0 items-center gap-3 font-semibold tracking-tight"
          >
            <span className="brand-logo">
              <Image
                src="/docufree-logo.png"
                width={36}
                height={36}
                alt=""
                priority
              />
            </span>
            {!collapsed && (
              <span className="text-lg">
                Docu<span className="text-emerald-300">Free</span>
              </span>
            )}
          </Link>
          <button
            className="icon-button hidden lg:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
          </button>
          <button
            className="icon-button lg:hidden"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
          >
            <X size={19} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-5">
          <Link
            className={`nav-item ${pathname === "/" ? "nav-active" : ""}`}
            title="Overview"
            href="/"
            onClick={() => setMobileOpen(false)}
          >
            <House size={19} />
            {!collapsed && <span>Overview</span>}
          </Link>
          {!collapsed && (
            <button
              className="mt-4 mb-5 flex w-full items-center gap-2 rounded-lg border border-white/10 bg-white/[.04] px-3 py-2.5 text-left text-sm text-zinc-400 hover:border-emerald-400/40"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={17} />
              <span className="flex-1">Find a tool...</span>
              <kbd className="rounded border border-white/10 px-1.5 text-[10px]">
                Ctrl K
              </kbd>
            </button>
          )}
          {toolGroups.map((group) => (
            <section key={group} className="mb-5">
              {!collapsed && <h2 className="nav-heading">{group}</h2>}
              {tools
                .filter((tool) => tool.category === group)
                .map((tool) => (
                  <Link
                    key={tool.id}
                    title={tool.title}
                    aria-current={active?.id === tool.id ? "page" : undefined}
                    href={`/${tool.id}/`}
                    onClick={() => setMobileOpen(false)}
                    className={`nav-item ${active?.id === tool.id ? "nav-active" : ""}`}
                  >
                    <ToolIcon id={tool.id} />
                    {!collapsed && (
                      <span className="truncate">{tool.title}</span>
                    )}
                  </Link>
                ))}
            </section>
          ))}
        </div>
        <div className="border-t border-white/10 px-4 py-4">
          {!collapsed && (
            <>
              <div className="mb-3 flex items-center gap-2 text-xs text-emerald-300">
                <ShieldCheck size={15} /> Your files stay yours
              </div>
              <div className="flex items-center gap-4 text-xs text-zinc-500">
                <Link href="/privacy/" className="hover:text-white">
                  Privacy
                </Link>
                <Link href="/about/" className="hover:text-white">
                  About
                </Link>
              </div>
            </>
          )}
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="flex min-w-0 items-center gap-3">
            {documentRoute && (
              <Link href="/" className="doc-brand" title="All tools">
                <span className="brand-logo">
                  <Image
                    src="/docufree-logo.png"
                    width={36}
                    height={36}
                    alt=""
                    priority
                  />
                </span>
                <span>
                  Docu<span className="text-emerald-300">Free</span>
                </span>
              </Link>
            )}
            <button
              className="icon-button lg:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={21} />
            </button>
            <span className="text-zinc-500">
              {documentRoute ? "Editor" : "Workspace"}
            </span>
            <span className="text-zinc-700">/</span>
            <span className="truncate font-medium text-zinc-200">
              {active?.title ||
                (pathname.includes("privacy")
                  ? "Privacy"
                  : pathname.includes("about")
                    ? "About"
                    : "Overview")}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <ThemeSwitcher />
            <button className="top-search" onClick={() => setSearchOpen(true)}>
              <Search size={16} />
              <span className="hidden sm:inline">Search tools</span>
              <kbd className="ml-4 hidden rounded border border-white/10 px-1.5 py-0.5 text-[10px] sm:inline">
                Ctrl K
              </kbd>
            </button>
          </div>
        </header>
        <div className="page-wrap" id="main-content" tabIndex={-1}>
          {children}
        </div>
        <footer className="border-t border-white/10 px-6 py-5 text-center text-xs text-zinc-600">
          DocuFree · Free forever · Local-first tools ·{" "}
          <a
            className="underline"
            href="https://github.com/iambilalahmedraza/DocuFree/issues/new"
            target="_blank"
            rel="noopener noreferrer"
          >
            Report an issue (no private files)
          </a>
        </footer>
      </div>
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-center bg-black/75 px-4 pt-[12vh]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSearchOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Search document tools"
            onKeyDown={(e) => {
              if (e.key === "Tab") {
                const list = Array.from(
                  e.currentTarget.querySelectorAll<HTMLElement>(
                    "input,button,a[href]",
                  ),
                );
                const first = list[0],
                  last = list.at(-1);
                if (e.shiftKey && document.activeElement === first) {
                  e.preventDefault();
                  last?.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                  e.preventDefault();
                  first?.focus();
                }
              }
            }}
            className="h-fit w-full max-w-lg overflow-hidden rounded-xl border border-white/15 bg-[#202024] shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-white/10 p-4">
              <Search size={20} className="text-zinc-400" />
              <input
                ref={searchRef}
                className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-zinc-500"
                placeholder="Search PDF, Word, images..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button
                className="icon-button"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
              >
                <X size={17} />
              </button>
            </div>
            <div className="max-h-[55vh] overflow-y-auto p-2">
              {filtered.length ? (
                filtered.map((tool) => (
                  <Link
                    key={tool.id}
                    href={`/${tool.id}/`}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center gap-3 rounded-lg p-3 text-sm hover:bg-white/10"
                  >
                    <span className="text-emerald-300">
                      <ToolIcon id={tool.id} />
                    </span>
                    <div className="flex-1">
                      <span className="block text-zinc-100">{tool.title}</span>
                      <span className="text-xs text-zinc-500">
                        {tool.description}
                      </span>
                    </div>
                    <ArrowUpRight size={15} className="text-zinc-600" />
                  </Link>
                ))
              ) : (
                <p className="p-6 text-center text-sm text-zinc-500">
                  No matching tools
                </p>
              )}
            </div>
            <div className="border-t border-white/10 px-4 py-2 text-xs text-zinc-500">
              <Command size={13} className="mr-1 inline" /> Press Esc to close
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
