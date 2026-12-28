export type ResumeEntry = {
  role: string;
  organization: string;
  dates: string;
  details: string;
};
export type Resume = {
  name: string;
  title: string;
  email: string;
  phone: string;
  location: string;
  link: string;
  summary: string;
  skills: string;
  experience: ResumeEntry[];
  education: ResumeEntry[];
  template: "classic" | "modern";
  job: string;
};
export const emptyResume: Resume = {
  name: "",
  title: "",
  email: "",
  phone: "",
  location: "",
  link: "",
  summary: "",
  skills: "",
  experience: [{ role: "", organization: "", dates: "", details: "" }],
  education: [{ role: "", organization: "", dates: "", details: "" }],
  template: "classic",
  job: "",
};
export const contacts = (r: Resume) =>
  [r.email, r.phone, r.location, r.link].filter(Boolean).join(" | ");
export const details = (value: string) =>
  value
    .split(/\n/)
    .map((x) => x.trim().replace(/^[•–-]\s*/, ""))
    .filter(Boolean);
export function resumeText(r: Resume) {
  return [
    r.name,
    r.title,
    contacts(r),
    r.summary,
    r.skills,
    ...r.experience.flatMap((e) => [
      e.role,
      e.organization,
      e.dates,
      e.details,
    ]),
    ...r.education.flatMap((e) => [e.role, e.organization, e.dates, e.details]),
  ]
    .filter(Boolean)
    .join("\n");
}
const stop = new Set(
  "a an and as at be by for from has have in is it of on or that the their this to was will with you your our are can must should role work working team ability required preferred years experience skills job company using use looking strong including good support".split(
    " ",
  ),
);
const tokenize = (s: string) =>
  s
    .toLowerCase()
    .match(/[a-z0-9][a-z0-9+#.\-]{1,}/g)
    ?.map((t) => t.replace(/[.-]+$/, ""))
    .filter((t) => t.length > 1 && !stop.has(t) && !/^\d+$/.test(t)) || [];
export function keywordComparison(r: Resume) {
  const counts = new Map<string, number>();
  for (const token of tokenize(r.job))
    counts.set(token, (counts.get(token) || 0) + 1);
  const all = [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 30)
    .map(([t]) => t);
  const current = new Set(tokenize(resumeText(r)));
  const matched = all.filter((t) => current.has(t)),
    missing = all.filter((t) => !current.has(t));
  return {
    matched,
    missing,
    coverage: all.length
      ? Math.round((matched.length / all.length) * 100)
      : null,
  };
}
export function resumeChecks(r: Resume) {
  const words = resumeText(r).trim().split(/\s+/).filter(Boolean).length;
  return [
    {
      label: "Name and target title",
      pass: !!(r.name.trim() && r.title.trim()),
    },
    {
      label: "Contact information (email and phone)",
      pass:
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email) &&
        r.phone.trim().length >= 7,
    },
    {
      label: "Professional summary",
      pass: r.summary.trim().split(/\s+/).length >= 10,
    },
    {
      label: "Skills section",
      pass: r.skills.split(/[,\n]/).filter((s) => s.trim()).length >= 4,
    },
    {
      label: "Experience with date ranges and bullets",
      pass: r.experience.some(
        (e) =>
          e.role && e.organization && e.dates && details(e.details).length >= 2,
      ),
    },
    {
      label: "Education section",
      pass: r.education.some((e) => e.role && e.organization),
    },
    {
      label: "Readable amount of content (100–900 words)",
      pass: words >= 100 && words <= 900,
    },
    { label: "Single-column, selectable text template", pass: true },
  ];
}
export async function resumeDocx(r: Resume) {
  const { Document, Packer, Paragraph, TextRun, AlignmentType } =
    await import("docx");
  const accent = r.template === "modern" ? "065F46" : "111827";
  const children: InstanceType<typeof Paragraph>[] = [];
  const p = (text: string, size = 22, bold = false, spacing = 80) =>
    new Paragraph({
      spacing: { after: spacing },
      children: [
        new TextRun({ text, font: "Arial", size, bold, color: "111827" }),
      ],
    });
  const section = (title: string) =>
    new Paragraph({
      spacing: { before: 160, after: 70 },
      children: [
        new TextRun({
          text: title.toUpperCase(),
          font: "Arial",
          size: 22,
          bold: true,
          color: accent,
        }),
      ],
    });
  children.push(
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 45 },
      children: [
        new TextRun({
          text: r.name,
          font: "Arial",
          size: 44,
          bold: true,
          color: accent,
        }),
      ],
    }),
  );
  if (r.title) children.push(p(r.title, 26, true));
  if (contacts(r)) children.push(p(contacts(r), 20));
  if (r.summary.trim())
    children.push(section("Professional summary"), p(r.summary));
  if (r.skills.trim())
    children.push(section("Skills"), p(r.skills.replace(/\n/g, ", ")));
  for (const [label, entries] of [
    ["Experience", r.experience],
    ["Education", r.education],
  ] as const) {
    const valid = entries.filter((e) => e.role || e.organization || e.details);
    if (!valid.length) continue;
    children.push(section(label));
    for (const e of valid) {
      children.push(
        p([e.role, e.organization].filter(Boolean).join(" — "), 22, true, 25),
      );
      if (e.dates) children.push(p(e.dates, 20, false, 35));
      for (const line of details(e.details))
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 35 },
            children: [new TextRun({ text: line, font: "Arial", size: 22 })],
          }),
        );
    }
  }
  return Packer.toBlob(
    new Document({
      sections: [
        {
          properties: {
            page: {
              size: { width: 11906, height: 16838 },
              margin: { top: 900, bottom: 900, left: 900, right: 900 },
            },
          },
          children,
        },
      ],
    }),
  );
}
