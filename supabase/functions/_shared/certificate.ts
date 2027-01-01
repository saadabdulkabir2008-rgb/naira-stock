// The certificate itself: one landscape page, navy and gold, with only facts taken
// from the issued record. No accreditation claim, no signature name and no grade
// appears unless the database holds it.
import { buildPdf, estimateWidth, type Page } from "./pdf.ts";

export const NAVY = "0.031 0.102 0.259";
export const GOLD = "0.957 0.725 0.259";
const INK = "0.09 0.137 0.239";
const MUTED = "0.41 0.455 0.541";

export interface CertificateData {
  certificate_number: string;
  recipient_name: string;
  programme_title: string;
  cohort_name: string;
  /** ISO date, YYYY-MM-DD. */
  issue_date: string;
  final_score: number | string | null;
  certificate_design?: "heritage" | "executive" | "modern" | string | null;
}

export const formatLongDate = (isoDate: string) =>
  new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Shrinks a line until it fits the space available. */
const fit = (text: string, size: number, maxWidth: number, font: "serif" | "serif-bold" | "serif-italic" | "sans" = "serif") => {
  let current = size;
  while (current > 9 && estimateWidth(text, current, font) > maxWidth) current -= 0.5;
  return current;
};

const PAGE = { width: 842, height: 595 };
const centre = PAGE.width / 2;

export function certificatePage(data: CertificateData, academyName: string, verifyUrl: string): Page {
  const design = data.certificate_design ?? "heritage";
  const palette = design === "modern"
    ? { primary: "0.02 0.36 0.42", accent: "0.10 0.72 0.65", ink: "0.07 0.16 0.20", muted: "0.32 0.43 0.46" }
    : design === "executive"
      ? { primary: "0.09 0.09 0.12", accent: "0.80 0.58 0.20", ink: "0.12 0.12 0.16", muted: "0.38 0.38 0.43" }
      : { primary: NAVY, accent: GOLD, ink: INK, muted: MUTED };
  const score = data.final_score === null || data.final_score === undefined || data.final_score === "" ? null : Number(data.final_score);
  const achievement = ["Capstone portfolio project approved", Number.isFinite(score as number) ? `final score ${score}` : ""].filter(Boolean).join(", ");

  return {
    ...PAGE,
    rects: [
      { x: 24, y: 24, width: PAGE.width - 48, height: PAGE.height - 48, lineWidth: 2.4, colour: palette.accent },
      { x: 33, y: 33, width: PAGE.width - 66, height: PAGE.height - 66, lineWidth: 0.8, colour: palette.accent },
    ],
    lines: [
      { x1: centre - 50, y1: 500, x2: centre + 50, y2: 500, lineWidth: 1.2, colour: palette.accent },
      { x1: centre - 190, y1: 341, x2: centre + 190, y2: 341, lineWidth: 0.9, colour: palette.accent },
      { x1: 70, y1: 116, x2: 190, y2: 116, lineWidth: 0.8, colour: palette.muted },
      { x1: centre - 60, y1: 116, x2: centre + 60, y2: 116, lineWidth: 0.8, colour: palette.muted },
      { x1: PAGE.width - 190, y1: 116, x2: PAGE.width - 70, y2: 116, lineWidth: 0.8, colour: palette.muted },
    ],
    texts: [
      { text: academyName, x: centre, y: 516, size: 16, font: "serif-bold", align: "center", colour: palette.primary },
      { text: "CERTIFICATE OF COMPLETION", x: centre, y: 452, size: 30, align: "center", colour: palette.primary, spacing: 1.5 },
      { text: "This is to certify that", x: centre, y: 407, size: 15, font: "serif-italic", align: "center", colour: palette.ink },
      { text: data.recipient_name, x: centre, y: 358, size: fit(data.recipient_name, 36, 620, "serif-bold"), font: "serif-bold", align: "center", colour: palette.ink },
      { text: "has successfully completed", x: centre, y: 313, size: 14, align: "center", colour: palette.ink },
      { text: data.programme_title, x: centre, y: 285, size: fit(data.programme_title, 20, 660, "serif-bold"), font: "serif-bold", align: "center", colour: palette.primary },
      { text: data.cohort_name, x: centre, y: 263, size: fit(data.cohort_name, 15, 660), align: "center", colour: palette.ink },
      ...(achievement ? [{ text: achievement, x: centre, y: 240, size: 12.5, font: "serif-italic" as const, align: "center" as const, colour: palette.muted }] : []),
      { text: `Issued on ${formatLongDate(data.issue_date)}`, x: centre, y: 217, size: 12.5, align: "center", colour: palette.muted },

      { text: "Issued by", x: 130, y: 101, size: 10.5, align: "center", colour: palette.muted },
      { text: academyName, x: 130, y: 84, size: fit(academyName, 12.5, 190, "serif-bold"), font: "serif-bold", align: "center", colour: palette.primary },
      { text: "Verify this certificate at", x: centre, y: 101, size: 10.5, align: "center", colour: palette.muted },
      { text: verifyUrl.replace(/^https?:\/\//, ""), x: centre, y: 84, size: fit(verifyUrl.replace(/^https?:\/\//, ""), 11, 240, "sans"), font: "sans", align: "center", colour: palette.ink },
      { text: "Certificate number", x: PAGE.width - 130, y: 101, size: 10.5, align: "center", colour: palette.muted },
      { text: data.certificate_number, x: PAGE.width - 130, y: 84, size: 12.5, font: "serif-bold", align: "center", colour: palette.primary },
    ],
  };
}

export function buildCertificatePdf(data: CertificateData, academyName: string, verifyUrl: string): Uint8Array {
  return buildPdf({
    title: `Certificate ${data.certificate_number} — ${data.recipient_name}`,
    subject: data.programme_title,
    pages: [certificatePage(data, academyName, verifyUrl)],
  });
}
