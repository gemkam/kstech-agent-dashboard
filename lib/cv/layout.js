import { PERSONAL_LABELS } from "./formats.js";

// Turns structured CV data + a format into a simple list of blocks.
// Both the DOCX and the PDF renderer draw from the same blocks,
// so both downloads always match.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDate(value, style) {
  const v = String(value || "").trim();
  if (!v) return "";
  if (/^(present|current|now|to date|ongoing)$/i.test(v)) return "Present";
  const m = v.match(/^(\d{4})(?:[-/.](\d{1,2}))?/);
  if (!m) return v;
  const year = m[1];
  const month = m[2] ? Number(m[2]) : null;
  if (style === "YYYY" || !month || month < 1 || month > 12) return year;
  if (style === "MM/YYYY") return `${String(month).padStart(2, "0")}/${year}`;
  return `${MONTHS[month - 1]} ${year}`;
}

function range(start, end, style) {
  const s = formatDate(start, style);
  const e = formatDate(end, style);
  if (s && e && s !== e) return `${s} – ${e}`;
  return s || e;
}

function joinParts(parts, sep = " | ") {
  return parts.map((p) => (p || "").trim()).filter(Boolean).join(sep);
}

export function buildBlocks(cv, format) {
  const b = [];
  const ds = format.dateStyle;

  // Header
  b.push({ type: "name", text: cv.name || "Your Name" });
  if (cv.headline) b.push({ type: "headline", text: cv.headline });
  const c = cv.contact;
  const contact = joinParts([c.location, c.phone, c.email, c.linkedin, c.website]);
  if (contact) b.push({ type: "contact", text: contact });

  // Personal details (only the ones this country expects, and only if given)
  const personal = format.personal
    .map((key) => [PERSONAL_LABELS[key], cv.personal[key]])
    .filter(([, v]) => v);
  if (personal.length) {
    b.push({ type: "heading", text: "Personal Details" });
    personal.forEach(([label, value]) => b.push({ type: "line", label, text: value }));
  }

  for (const [key, heading] of format.sections) {
    const before = b.length;
    b.push({ type: "heading", text: heading });

    switch (key) {
      case "summary":
        if (cv.summary) b.push({ type: "para", text: cv.summary });
        break;

      case "skills":
        cv.skills.forEach((s) => {
          if (s.category) b.push({ type: "line", label: s.category, text: s.items.join(", ") });
          else b.push({ type: "para", text: s.items.join(", ") });
        });
        break;

      case "experience":
      case "volunteering":
        cv[key].forEach((r) => {
          b.push({ type: "entryTitle", text: joinParts([r.title, r.company], ", ") });
          const meta = joinParts([r.location, range(r.start, r.end, ds)]);
          if (meta) b.push({ type: "entryMeta", text: meta });
          r.bullets.forEach((t) => b.push({ type: "bullet", text: t }));
        });
        break;

      case "education":
        cv.education.forEach((e) => {
          b.push({ type: "entryTitle", text: joinParts([e.degree, e.institution], ", ") });
          const meta = joinParts([e.location, range(e.start, e.end, ds)]);
          if (meta) b.push({ type: "entryMeta", text: meta });
          e.details.forEach((t) => b.push({ type: "bullet", text: t }));
        });
        break;

      case "certifications":
        cv.certifications.forEach((x) =>
          b.push({ type: "bullet", text: joinParts([x.name, x.issuer, formatDate(x.date, ds)], ", ") })
        );
        break;

      case "projects":
        cv.projects.forEach((p) => {
          b.push({ type: "entryTitle", text: p.name });
          if (p.description) b.push({ type: "para", text: p.description });
          p.bullets.forEach((t) => b.push({ type: "bullet", text: t }));
        });
        break;

      case "languages":
        if (cv.languages.length)
          b.push({
            type: "para",
            text: cv.languages.map((l) => (l.level ? `${l.language} (${l.level})` : l.language)).join(", "),
          });
        break;

      case "achievements":
      case "publications":
        cv[key].forEach((t) => b.push({ type: "bullet", text: t }));
        break;

      case "interests":
        if (cv.interests.length) b.push({ type: "para", text: cv.interests.join(", ") });
        break;
    }

    // Drop the heading if the section ended up empty
    if (b.length === before + 1) b.pop();
  }

  if (format.closing) {
    if (format.id === "india") b.push({ type: "heading", text: "Declaration" });
    else b.push({ type: "heading", text: "References" });
    b.push({ type: "para", text: format.closing });
  }

  return b;
}
