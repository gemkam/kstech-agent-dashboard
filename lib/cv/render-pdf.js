import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// ATS-safe PDF: real selectable text, one column, standard Helvetica font,
// no images, no tables, simple bullets.

const SIZES = {
  A4: [595.28, 841.89],
  LETTER: [612, 792],
};

// Standard PDF fonts only support Latin characters. Replace or drop anything else.
const EXTRA = new Set(["–", "—", "‘", "’", "“", "”", "•", "…", "€", "™"]);
function safe(text) {
  return String(text || "")
    .replace(/[‐-‒]/g, "-")
    .replace(/ /g, " ")
    .split("")
    .filter((ch) => ch.charCodeAt(0) < 256 || EXTRA.has(ch))
    .join("")
    .replace(/[\t\n]+/g, " ");
}

function wrap(text, font, size, maxWidth) {
  const words = safe(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(test, size) <= maxWidth) line = test;
    else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function renderPdf(blocks, format, cv) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${cv.name || "Candidate"} ${format.title}`);
  pdf.setAuthor(cv.name || "Candidate");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const [W, H] = SIZES[format.paper] || SIZES.A4;
  const M = 50;
  const width = W - M * 2;
  let page = pdf.addPage([W, H]);
  let y = H - M;

  const ensure = (h) => {
    if (y - h < M) {
      page = pdf.addPage([W, H]);
      y = H - M;
    }
  };

  const draw = (text, { font = regular, size = 10, color = rgb(0, 0, 0), center = false, indent = 0, gap = 1.35 } = {}) => {
    const lines = wrap(text, font, size, width - indent);
    for (const ln of lines) {
      ensure(size * gap);
      const x = center ? (W - font.widthOfTextAtSize(ln, size)) / 2 : M + indent;
      page.drawText(ln, { x, y: y - size, size, font, color });
      y -= size * gap;
    }
  };

  for (const b of blocks) {
    switch (b.type) {
      case "name":
        draw(b.text, { font: bold, size: 18, center: true });
        y -= 2;
        break;
      case "headline":
        draw(b.text, { font: bold, size: 11, center: true, color: rgb(0.2, 0.2, 0.2) });
        break;
      case "contact":
        draw(b.text, { size: 9.5, center: true });
        y -= 4;
        break;
      case "heading":
        ensure(40);
        y -= 10;
        draw(b.text.toUpperCase(), { font: bold, size: 11 });
        page.drawLine({ start: { x: M, y: y + 2 }, end: { x: W - M, y: y + 2 }, thickness: 0.7, color: rgb(0.35, 0.35, 0.35) });
        y -= 5;
        break;
      case "para":
        draw(b.text);
        y -= 3;
        break;
      case "line": {
        const label = `${safe(b.label)}: `;
        const lw = bold.widthOfTextAtSize(label, 10);
        const lines = wrap(b.text, regular, 10, width - lw);
        ensure(13.5);
        page.drawText(label, { x: M, y: y - 10, size: 10, font: bold });
        lines.forEach((ln, i) => {
          if (i > 0) ensure(13.5);
          page.drawText(ln, { x: M + lw, y: y - 10, size: 10, font: regular });
          y -= 13.5;
        });
        if (!lines.length) y -= 13.5;
        break;
      }
      case "entryTitle":
        ensure(30);
        y -= 4;
        draw(b.text, { font: bold, size: 10.5 });
        break;
      case "entryMeta":
        draw(b.text, { size: 9.5, color: rgb(0.27, 0.27, 0.27) });
        y -= 1;
        break;
      case "bullet": {
        const lines = wrap(b.text, regular, 10, width - 14);
        lines.forEach((ln, i) => {
          ensure(13.5);
          if (i === 0) page.drawText("•", { x: M + 3, y: y - 10, size: 10, font: regular });
          page.drawText(ln, { x: M + 14, y: y - 10, size: 10, font: regular });
          y -= 13.5;
        });
        break;
      }
    }
  }

  return Buffer.from(await pdf.save());
}
