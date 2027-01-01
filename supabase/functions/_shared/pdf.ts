// A minimal PDF writer, enough for a one-page certificate. Text uses the fourteen fonts
// every PDF reader already has, so nothing is embedded and the file stays a few kilobytes.

export type Font = "serif" | "serif-bold" | "serif-italic" | "sans";

const FONT_NAME: Record<Font, string> = {
  "serif": "F1",
  "serif-bold": "F2",
  "serif-italic": "F3",
  "sans": "F4",
};

const BASE_FONTS = ["Times-Roman", "Times-Bold", "Times-Italic", "Helvetica"];

export interface TextItem {
  text: string;
  x: number;
  y: number;
  size: number;
  font?: Font;
  align?: "left" | "center" | "right";
  /** Letter spacing in points. */
  spacing?: number;
  /** Fill colour as three numbers from 0 to 1, for example `"0.957 0.725 0.259"`. */
  colour?: string;
}

export interface RectItem {
  x: number;
  y: number;
  width: number;
  height: number;
  lineWidth: number;
  colour?: string;
}

export interface LineItem {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lineWidth?: number;
  colour?: string;
}

export interface Page {
  width: number;
  height: number;
  texts: TextItem[];
  rects?: RectItem[];
  lines?: LineItem[];
}

export interface Document {
  title: string;
  subject?: string;
  pages: Page[];
}

// Approximate character widths as a fraction of the font size, for centring only.
// Readers lay the text out with the real font; this just decides where each line starts.
const NARROW = new Set("iljt.,;:'!|I()[]/`\"");
const WIDE = new Set("mwMW@");
const MEDIUM = new Set("abcdefgknopqrsuvxyzABCDEFGHKNPQRSTUVWXYZ0123456789&?$%");

const characterWidth = (character: string) => {
  if (character === " ") return 0.25;
  if (NARROW.has(character)) return 0.3;
  if (WIDE.has(character)) return 0.82;
  if (MEDIUM.has(character)) return 0.56;
  return 0.48;
};

export function estimateWidth(text: string, size: number, font: Font = "serif", spacing = 0): number {
  const factor = font === "serif-bold" ? 1.06 : font === "sans" ? 1.04 : 1;
  let width = 0;
  for (const character of text) width += characterWidth(character);
  return width * size * factor + Math.max(0, text.length - 1) * spacing;
}

// Characters the standard PDF fonts cannot encode, each replaced by the closest
// equivalent. Accented Latin letters (é, ñ, ö…) are kept: the standard encoding covers them.
const SPECIAL: Record<string, string> = {
  "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2013": "-", "\u2014": "-", "\u2212": "-",
  "\u2018": "'", "\u2019": "'", "\u201a": ",", "\u201b": "'",
  "\u201c": '"', "\u201d": '"', "\u201e": '"', "\u201f": '"',
  "\u2026": "...", "\u20a6": "NGN", "\u2022": "-", "\u00a0": " ",
  // Yoruba letters with a dot below, which the standard encoding does not contain.
  "\u1ecd": "o", "\u1ecc": "O", "\u1eb9": "e", "\u1eb8": "E", "\u1e63": "s", "\u1e62": "S", "\u1f44": "n", "\u1f43": "N",
};

/** Reduces text to what the standard PDF encoding can represent, and escapes it for PDF. */
export function escapePdfText(text: string): string {
  let result = "";
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code >= 0x20 && code <= 0xff) result += character;
    else if (SPECIAL[character]) result += SPECIAL[character];
    // Anything else (combining marks, emoji, other scripts) is left out rather than corrupting the file.
  }
  return result.replace(/[()\\]/g, (character) => `\\${character}`);
}

/** The document is Latin-1: one byte per character, exactly as the standard fonts expect. */
const latin1Bytes = (text: string): Uint8Array => {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index) & 0xff;
  return bytes;
};

const number = (value: number) => String(Math.round(value * 10_000) / 10_000);

function contentStream(page: Page): string {
  const parts: string[] = ["q"];
  for (const rect of page.rects ?? []) {
    parts.push(`${rect.colour ?? "0 0 0"} RG ${number(rect.lineWidth)} w`, `${number(rect.x)} ${number(rect.y)} ${number(rect.width)} ${number(rect.height)} re S`);
  }
  for (const line of page.lines ?? []) {
    parts.push(`${line.colour ?? "0 0 0"} RG ${number(line.lineWidth ?? 1)} w`, `${number(line.x1)} ${number(line.y1)} m ${number(line.x2)} ${number(line.y2)} l S`);
  }
  for (const item of page.texts) {
    const font = item.font ?? "serif";
    const spacing = item.spacing ?? 0;
    const width = estimateWidth(item.text, item.size, font, spacing);
    const x = item.align === "center" ? item.x - width / 2 : item.align === "right" ? item.x - width : item.x;
    parts.push(
      `${item.colour ?? "0 0 0"} rg`, "BT",
      `/${FONT_NAME[font]} ${number(item.size)} Tf`, `${number(spacing)} Tc`,
      `1 0 0 1 ${number(x)} ${number(item.y)} Tm`,
      `(${escapePdfText(item.text)}) Tj`, "ET",
    );
  }
  parts.push("Q");
  return parts.join("\n");
}

/** Builds a complete PDF document and returns its bytes. */
export function buildPdf(document: Document): Uint8Array {
  const objects: string[] = [];
  const pageCount = document.pages.length;
  const firstPage = 4;
  const firstContents = firstPage + pageCount;
  const firstFont = firstContents + pageCount;

  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${document.pages.map((_, index) => `${firstPage + index} 0 R`).join(" ")}] /Count ${pageCount} >>`;
  const created = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  objects[2] = `<< /Title (${escapePdfText(document.title)}) /Subject (${escapePdfText(document.subject ?? "")}) /Producer (NairaStock Academy) /CreationDate (D:${created}Z) >>`;

  document.pages.forEach((page, index) => {
    const stream = contentStream(page);
    objects[firstPage + index - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(page.width)} ${number(page.height)}] /Resources << /Font << ${BASE_FONTS.map((_, font) => `/F${font + 1} ${firstFont + font} 0 R`).join(" ")} >> >> /Contents ${firstContents + index} 0 R >>`;
    objects[firstContents + index - 1] = `<< /Length ${latin1Bytes(stream).length} >>\nstream\n${stream}\nendstream`;
  });
  BASE_FONTS.forEach((baseFont, index) => {
    objects[firstFont + index - 1] = `<< /Type /Font /Subtype /Type1 /BaseFont /${baseFont} /Encoding /WinAnsiEncoding >>`;
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length); // Latin-1: one byte per character
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const startxref = pdf.length;
  const entry = (offset: number) => `${offset.toString().padStart(10, "0")} 00000 n \n`;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(entry).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${startxref}\n%%EOF\n`;
  return latin1Bytes(pdf);
}

/** Wraps a sentence to a maximum width, one array item per line. */
export function wrap(text: string, size: number, maxWidth: number, font: Font = "serif"): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && estimateWidth(candidate, size, font) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}
