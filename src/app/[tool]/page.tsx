import { siteOrigin } from "@/lib/site";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, LockKeyhole } from "lucide-react";
import ToolWorkbench from "@/components/ToolWorkbench";
import { toolById, tools } from "@/lib/catalog";
import { ToolIcon } from "@/components/WorkspaceShell";

export function generateStaticParams() {
  return tools.map((tool) => ({ tool: tool.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tool: string }>;
}): Promise<Metadata> {
  const { tool: id } = await params;
  const tool = toolById(id);
  return {
    title: tool ? `${tool.title} — Free, no signup` : "Tool not found",
    description: tool?.description,
    ...(tool && siteOrigin()
      ? { alternates: { canonical: siteOrigin() + "/" + tool.id + "/" } }
      : {}),
  };
}

export default async function ToolPage({
  params,
}: {
  params: Promise<{ tool: string }>;
}) {
  const { tool: id } = await params;
  const tool = toolById(id);
  if (!tool) notFound();
  if (["edit-pdf", "pdf-to-word", "edit-word", "word-to-pdf"].includes(tool.id))
    return (
      <main className="document-tool-page">
        <h1 className="sr-only">{tool.title}</h1>
        <ToolWorkbench tool={tool} />
      </main>
    );
  return (
    <main>
      <Link
        className="mb-6 inline-flex items-center gap-2 text-sm text-zinc-500 transition hover:text-emerald-300"
        href="/"
      >
        <ChevronLeft size={16} /> All tools
      </Link>
      <div className="mb-7 flex flex-wrap items-start justify-between gap-5">
        <div className="flex items-start gap-4">
          <span className="tool-title-icon">
            <ToolIcon id={tool.id} size={27} />
          </span>
          <div>
            <p className="eyebrow">{tool.category.toUpperCase()}</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">
              {tool.title}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-400">
              {tool.description}
            </p>
          </div>
        </div>
        <span className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-xs text-zinc-400">
          <LockKeyhole size={14} className="text-emerald-300" /> Private · No
          uploads
        </span>
      </div>
      <ToolWorkbench tool={tool} />
    </main>
  );
}
