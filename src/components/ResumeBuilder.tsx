"use client";
import { useState } from "react";
import {
  Download,
  Printer,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  FileUser,
} from "lucide-react";
import {
  emptyResume,
  contacts,
  details,
  resumeChecks,
  keywordComparison,
  resumeDocx,
  type Resume,
  type ResumeEntry,
} from "@/lib/resume";
import { saveBlob, safeName } from "@/lib/download";
import { useRecovery } from "@/hooks/useRecovery";
import RecoveryControls from "./RecoveryControls";

export default function ResumeBuilder() {
  const [resume, setResume] = useState<Resume>(emptyResume),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");
  const recovery = useRecovery("resume-builder", resume, setResume);
  const set = <K extends keyof Resume>(key: K, value: Resume[K]) =>
    setResume((r) => ({ ...r, [key]: value }));
  const checks = resumeChecks(resume),
    keywords = keywordComparison(resume),
    passed = checks.filter((c) => c.pass).length;
  const field = (
    label: string,
    key: keyof Pick<
      Resume,
      "name" | "title" | "email" | "phone" | "location" | "link"
    >,
    placeholder = "",
  ) => (
    <label className="field-label">
      {label}
      <input
        className="form-control mt-1"
        value={resume[key]}
        placeholder={placeholder}
        onChange={(e) => set(key, e.target.value)}
      />
    </label>
  );
  function entries(key: "experience" | "education", label: string) {
    const list = resume[key];
    function update(index: number, prop: keyof ResumeEntry, value: string) {
      set(
        key,
        list.map((e, i) => (i === index ? { ...e, [prop]: value } : e)),
      );
    }
    return (
      <div className="resume-section">
        <div className="flex items-center justify-between gap-3">
          <h2>{label}</h2>
          <button
            className="editor-tool"
            disabled={list.length >= 12}
            onClick={() =>
              set(key, [
                ...list,
                { role: "", organization: "", dates: "", details: "" },
              ])
            }
          >
            <Plus size={15} /> Add
          </button>
        </div>
        {list.map((e, i) => (
          <div className="resume-entry" key={i}>
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-500">
                {label} {i + 1}
              </span>
              <button
                aria-label={`Remove ${label} ${i + 1}`}
                className="editor-tool"
                onClick={() =>
                  set(
                    key,
                    list.filter((_, n) => n !== i),
                  )
                }
              >
                <Trash2 size={15} />
              </button>
            </div>
            <label className="field-label">
              {key === "experience" ? "Job title" : "Degree"}
              <input
                className="form-control mt-1"
                value={e.role}
                onChange={(v) => update(i, "role", v.target.value)}
              />
            </label>
            <label className="field-label">
              {key === "experience" ? "Company" : "Institution"}
              <input
                className="form-control mt-1"
                value={e.organization}
                onChange={(v) => update(i, "organization", v.target.value)}
              />
            </label>
            <label className="field-label">
              Dates
              <input
                className="form-control mt-1"
                value={e.dates}
                onChange={(v) => update(i, "dates", v.target.value)}
                placeholder="2023 – Present"
              />
            </label>
            <label className="field-label">
              Details (one bullet per line)
              <textarea
                className="form-control mt-1"
                rows={3}
                value={e.details}
                onChange={(v) => update(i, "details", v.target.value)}
              />
            </label>
          </div>
        ))}
      </div>
    );
  }
  async function exportWord() {
    setBusy(true);
    try {
      saveBlob(
        await resumeDocx(resume),
        safeName(resume.name || "resume") + ".docx",
      );
      setStatus("DOCX downloaded.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }
  function print() {
    const original = document.title;
    document.title = safeName(resume.name || "resume");
    window.print();
    document.title = original;
  }
  return (
    <div className="resume-builder">
      <div className="workspace-panel resume-controls p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Your resume</h2>
          <div className="flex gap-2">
            <button
              className="button-secondary"
              disabled={busy || !resume.name.trim()}
              onClick={() => void exportWord()}
            >
              <Download size={15} /> DOCX
            </button>
            <button
              className="button-primary"
              disabled={!resume.name.trim()}
              onClick={print}
            >
              <Printer size={15} /> Save PDF
            </button>
          </div>
        </div>
        <RecoveryControls control={recovery} />
        <div className="resume-section">
          <h2>Personal details</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("Full name", "name", "Alex Morgan")}
            {field("Professional title", "title", "Software Engineer")}
            {field("Email", "email")}
            {field("Phone", "phone")}
            {field("Location", "location")}
            {field("Portfolio or LinkedIn", "link")}
          </div>
        </div>
        <div className="resume-section">
          <label className="field-label">
            Professional summary
            <textarea
              className="form-control mt-1"
              rows={4}
              value={resume.summary}
              onChange={(e) => set("summary", e.target.value)}
              placeholder="Summarize your experience and impact."
            />
          </label>
          <label className="field-label">
            Skills (comma separated)
            <textarea
              className="form-control mt-1"
              rows={2}
              value={resume.skills}
              onChange={(e) => set("skills", e.target.value)}
            />
          </label>
        </div>
        {entries("experience", "Experience")}
        {entries("education", "Education")}
        <div className="resume-section">
          <h2>Job description matching</h2>
          <textarea
            aria-label="Job description"
            className="form-control"
            rows={5}
            value={resume.job}
            onChange={(e) => set("job", e.target.value)}
            placeholder="Paste the job description here. No external AI service."
          />
          {keywords.coverage !== null && (
            <div className="text-sm">
              <p className="font-medium">
                {keywords.coverage}% keyword coverage
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                Matched: {keywords.matched.join(", ") || "None"}
              </p>
              <p className="mt-2 text-xs text-zinc-400">
                Missing: {keywords.missing.join(", ") || "None"}
              </p>
              <p className="field-hint mt-2">
                Exact token matches among up to 30 frequent terms; only add
                skills you actually possess.
              </p>
            </div>
          )}
        </div>
        {status && <p role="status">{status}</p>}
      </div>
      <div className="min-w-0 space-y-4">
        <div className="workspace-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold flex items-center gap-2">
              <FileUser size={17} /> Live preview
            </h2>
            <label className="field-label inline-flex items-center gap-2">
              Template
              <select
                aria-label="Resume template"
                className="form-control"
                value={resume.template}
                onChange={(e) =>
                  set("template", e.target.value as Resume["template"])
                }
              >
                <option value="classic">Classic</option>
                <option value="modern">Modern</option>
              </select>
            </label>
          </div>
          <div className="resume-preview-wrap mt-3">
            <article
              className={`resume-paper resume-${resume.template}`}
              aria-label="Resume preview"
            >
              <div className="resume-name" role="heading" aria-level={2}>
                {resume.name || "Your Name"}
              </div>
              <p className="resume-title">
                {resume.title || "Professional title"}
              </p>
              {contacts(resume) && (
                <p className="resume-contacts">{contacts(resume)}</p>
              )}
              {resume.summary && (
                <section>
                  <h2>Professional summary</h2>
                  <p>{resume.summary}</p>
                </section>
              )}
              {resume.skills && (
                <section>
                  <h2>Skills</h2>
                  <p>{resume.skills}</p>
                </section>
              )}
              {(
                [
                  ["Experience", resume.experience],
                  ["Education", resume.education],
                ] as const
              ).map(
                ([label, list]) =>
                  list.some((e) => e.role || e.organization || e.details) && (
                    <section key={label}>
                      <h2>{label}</h2>
                      {list
                        .filter((e) => e.role || e.organization || e.details)
                        .map((e, i) => (
                          <div className="resume-job" key={i}>
                            <h3>
                              {[e.role, e.organization]
                                .filter(Boolean)
                                .join(" — ")}
                            </h3>
                            {e.dates && (
                              <p className="resume-dates">{e.dates}</p>
                            )}
                            {details(e.details).length > 0 && (
                              <ul>
                                {details(e.details).map((line, n) => (
                                  <li key={n}>{line}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                    </section>
                  ),
              )}
            </article>
          </div>
        </div>
        <div className="workspace-panel p-5">
          <h2 className="font-semibold">
            ATS readiness · {passed}/{checks.length} checks
          </h2>
          <div className="resume-progress">
            <span style={{ width: `${(passed / checks.length) * 100}%` }} />
          </div>
          <ul className="space-y-3 mt-3">
            {checks.map((c) => (
              <li key={c.label} className="flex gap-2 items-center text-sm">
                {c.pass ? (
                  <CheckCircle2 size={16} className="text-emerald-400" />
                ) : (
                  <Circle size={16} className="text-zinc-500" />
                )}
                {c.label}
              </li>
            ))}
          </ul>
          <p className="field-hint mt-4">
            Transparent formatting and content checks, not a real employer ATS
            ranking or hiring prediction.
          </p>
        </div>
      </div>
    </div>
  );
}
