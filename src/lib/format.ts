import { TIME_ZONE } from "./config";

/** Reads a number whether it arrived as a number or as text. */
export const asNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const CURRENCY_SYMBOL: Record<string, string> = { NGN: "₦", USD: "$" };

/** ₦10,000 — no kobo, as prices are quoted on the flyer. */
export const money = (value: unknown, currency = "NGN") =>
  `${CURRENCY_SYMBOL[currency] ?? `${currency} `}${(asNumber(value) ?? 0).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;

export const moneyExact = (value: unknown, currency = "NGN") =>
  `${CURRENCY_SYMBOL[currency] ?? `${currency} `}${(asNumber(value) ?? 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const at = (iso: string | null | undefined) => {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
};

const format = (iso: string | null | undefined, options: Intl.DateTimeFormatOptions) => {
  const date = at(iso);
  return date ? new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, ...options }).format(date) : "—";
};

/** 25 December 2026 */
export const dateLong = (iso: string | null | undefined) => format(iso, { day: "numeric", month: "long", year: "numeric" });
/** Thu, 25 Dec 2026 */
export const dateShort = (iso: string | null | undefined) => format(iso, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
/** Thu 25 Dec, 7:00 pm */
export const dateTime = (iso: string | null | undefined) => format(iso, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
/** 7:00 pm */
export const time = (iso: string | null | undefined) => format(iso, { hour: "numeric", minute: "2-digit" });

/** "in 3 days", "2 hours ago", "now". */
export function relative(iso: string | null | undefined): string {
  const date = at(iso);
  if (!date) return "—";
  const seconds = Math.round((date.getTime() - Date.now()) / 1_000);
  const future = seconds > 0;
  const magnitude = Math.abs(seconds);
  const [amount, unit] =
    magnitude < 60 ? [magnitude, "second"] : magnitude < 3_600 ? [Math.round(magnitude / 60), "minute"] : magnitude < 86_400 ? [Math.round(magnitude / 3_600), "hour"] : [Math.round(magnitude / 86_400), "day"];
  if (amount === 0) return "now";
  return `${future ? "in" : ""} ${amount} ${unit}${amount === 1 ? "" : "s"}${future ? "" : " ago"}`.trim();
}

/** How long a session is, in words. */
export const duration = (minutes: number | null | undefined) => {
  const value = asNumber(minutes);
  if (!value) return "—";
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return [hours ? `${hours} hr` : "", rest ? `${rest} min` : ""].filter(Boolean).join(" ");
};

/** 1 hr 42 min */
export const playbackTime = (seconds: number | null | undefined) => {
  const value = Math.max(0, Math.floor(asNumber(seconds) ?? 0));
  const hours = Math.floor(value / 3_600);
  const minutes = Math.floor((value % 3_600) / 60);
  const rest = value % 60;
  return [hours ? String(hours) : "", minutes.toString().padStart(hours ? 2 : 1, "0"), rest.toString().padStart(2, "0")].filter((_, index) => index > 0 || hours > 0).join(":");
};

export const fileSize = (bytes: number | null | undefined) => {
  const value = asNumber(bytes) ?? 0;
  if (value < 1_048_576) return `${Math.round(value / 1_024)} KB`;
  if (value < 1_073_741_824) return `${(value / 1_048_576).toFixed(value < 10_485_760 ? 1 : 0)} MB`;
  return `${(value / 1_073_741_824).toFixed(2)} GB`;
};

export const percent = (value: number | null | undefined, digits = 0) => `${(asNumber(value) ?? 0).toFixed(digits)}%`;

export const score = (value: number | null | undefined) => {
  const number = asNumber(value);
  return number === null ? "—" : Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/\.?0+$/, "");
};

/** "Ada O." from "Ada Okonkwo". */
export const shortName = (fullName: string | null | undefined) => {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "Member";
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
};

export const initials = (fullName: string | null | undefined) =>
  (fullName ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "N";

export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-NG")} ${count === 1 ? one : many}`;

export const titleCase = (value: string) => value.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

/** Whether a moment has passed. */
export const isPast = (iso: string | null | undefined) => {
  const date = at(iso);
  return date ? date.getTime() <= Date.now() : false;
};

/** Minutes until a moment starts (negative if it has started). */
export const minutesUntil = (iso: string) => Math.round(((at(iso)?.getTime() ?? 0) - Date.now()) / 60_000);

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The first few lines of a longer text. */
export const excerpt = (text: string | null | undefined, length = 160) => {
  const value = (text ?? "").replace(/\s+/g, " ").trim();
  return value.length > length ? `${value.slice(0, length).trimEnd()}…` : value;
};
