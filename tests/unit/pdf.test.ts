import { describe, it, expect } from "vitest";
import { buildPdf, escapePdfText, estimateWidth, wrap, type Document } from "../../supabase/functions/_shared/pdf.ts";
import { buildCertificatePdf } from "../../supabase/functions/_shared/certificate.ts";

const latin1 = new TextDecoder("latin1");

const sample = (): Document => ({
  title: "Certificate NSA-2026-000001",
  subject: "Stock Market & Investment Bootcamp",
  pages: [
    {
      width: 842,
      height: 595,
      rects: [{ x: 24, y: 24, width: 794, height: 547, lineWidth: 2.4, colour: "0.957 0.725 0.259" }],
      lines: [{ x1: 100, y1: 200, x2: 300, y2: 200, lineWidth: 0.8 }],
      texts: [
        { text: "Ada Standard", x: 421, y: 358, size: 36, font: "serif-bold", align: "center" },
        { text: "CERTIFICATE OF COMPLETION", x: 421, y: 452, size: 30, align: "center", spacing: 1.5 },
        { text: "right aligned", x: 700, y: 100, size: 12, align: "right" },
      ],
    },
    { width: 595, height: 842, texts: [{ text: "Second page", x: 50, y: 800, size: 12 }] },
  ],
});

describe("PDF writer", () => {
  it("writes a structurally valid file whose cross-reference entries point at the right objects", () => {
    const text = latin1.decode(buildPdf(sample()));
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("/Count 2"); // two pages

    // The cross-reference table must begin exactly where startxref says.
    const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(text)![1]);
    expect(text.slice(startxref, startxref + 4)).toBe("xref");
    // Every entry must be the true position of its object.
    const entries = [...text.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
    const objectCount = Number(/\/Size (\d+)/.exec(text)![1]) - 1;
    expect(entries).toHaveLength(objectCount);
    entries.forEach((offset, index) => expect(text.slice(offset, offset + `${index + 1} 0 obj`.length), `object ${index + 1}`).toBe(`${index + 1} 0 obj`));
    // Each content stream declares its true length.
    for (const match of text.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) {
      expect(match[2].length, "stream length").toBe(Number(match[1]));
    }
    // Fonts are the standard fourteen: nothing to download, nothing to embed.
    for (const font of ["Times-Roman", "Times-Bold", "Times-Italic", "Helvetica"]) expect(text).toContain(`/BaseFont /${font}`);
  });

  it("escapes text so names with brackets or backslashes cannot break the file", () => {
    expect(escapePdfText("Ada (Ada) Obi")).toBe("Ada \\(Ada\\) Obi");
    expect(escapePdfText("back\\slash")).toBe("back\\\\slash");
    expect(escapePdfText("line\nbreak\ttab")).toBe("linebreaktab"); // control characters are dropped
  });

  it("keeps accented names readable, including Yoruba letters", () => {
    expect(escapePdfText("Adébáyọ̀ Adéṣínà")).toBe("Adébáyo Adésínà"); // dot-below letters fall back; accents stay
    expect(escapePdfText("José Müller-Ndiaye")).toBe("José Müller-Ndiaye");
    expect(escapePdfText("“quoted” – ₦5,000 …")).toBe('"quoted" - NGN5,000 ...');
    expect(escapePdfText("emoji 🎓 and 中文")).toBe("emoji  and ");
  });

  it("centres text using its estimated width", () => {
    const page = sample().pages[0];
    const text = latin1.decode(buildPdf(sample()));
    const name = /1 0 0 1 ([\d.]+) 358 Tm\s*\(Ada Standard\)/.exec(text)![1];
    expect(Number(name)).toBeCloseTo(421 - estimateWidth("Ada Standard", 36, "serif-bold") / 2, 1);
    expect(estimateWidth("MMMM", 10)).toBeGreaterThan(estimateWidth("iiii", 10));
  });

  it("wraps sentences to a width", () => {
    const lines = wrap("Students learn to analyse Nigerian and US stocks and build a first portfolio.", 12, 220);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" ")).toBe("Students learn to analyse Nigerian and US stocks and build a first portfolio.");
    for (const line of lines) expect(estimateWidth(line, 12)).toBeLessThanOrEqual(220);
  });
});

describe("certificate", () => {
  const data = {
    certificate_number: "NSA-2026-000123",
    recipient_name: "Ada (Ada) Obi-García",
    programme_title: "Stock Market & Investment Bootcamp",
    cohort_name: "Cohort 2",
    issue_date: "2026-12-25",
    final_score: "92.50",
  };

  it("contains only what the issued record says", () => {
    const bytes = buildCertificatePdf(data, "NairaStock Academy", "https://nairastock.pages.dev/verify");
    const text = latin1.decode(bytes);
    expect(text).toContain("NSA-2026-000123");
    expect(text).toContain("Ada \\(Ada\\) Obi-García");
    expect(text).toContain("Stock Market & Investment Bootcamp");
    expect(text).toContain("Cohort 2");
    expect(text).toContain("Issued on 25 December 2026");
    expect(text).toContain("nairastock.pages.dev/verify");
    expect(text).toContain("Capstone portfolio project approved, final score 92.5");
    expect(text).toContain("NairaStock Academy");
    // One landscape A4 page, small enough to email.
    expect(text).toContain("/MediaBox [0 0 842 595]");
    expect(text).toContain("/Count 1");
    expect(bytes.length).toBeLessThan(20_000);
  });

  it("makes no claim the academy has not documented", () => {
    const text = latin1.decode(buildCertificatePdf(data, "NairaStock Academy", "https://nairastock.pages.dev/verify"));
    expect(text.toLowerCase()).not.toMatch(/accredit|licen[cs]ed|guarantee|affiliat|partner|recogni[sz]ed by/);
    // No person's signature or CEO name is invented: the issuer is the academy itself.
    expect(text).toContain("(Issued by) Tj");
    expect(text).not.toContain("CEO");
  });

  it("leaves out a score that was never recorded, and shrinks long names to fit", () => {
    const long = buildCertificatePdf({ ...data, recipient_name: "Oluwaseun Temitope Abiodun-Adeyemi-Okonkwo", final_score: null }, "NairaStock Academy", "https://nairastock.pages.dev/verify");
    const text = latin1.decode(long);
    expect(text).toContain("Capstone portfolio project approved");
    expect(text).not.toContain("final score");
    // The name is set smaller than the standard 36 points so that it stays inside the border.
    const size = Number(/\/F2 ([\d.]+) Tf\s*[\d.]+ Tc\s*1 0 0 1 [\d.]+ [\d.]+ Tm\s*\(Oluwaseun/.exec(text)![1]);
    expect(size).toBeLessThan(36);
  });
});
