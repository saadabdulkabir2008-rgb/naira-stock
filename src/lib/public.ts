// Shared data loaders for the public website: only what everyone may see.
import { supabase } from "../lib/supabase";
import type { AcademyContact, Cohort, OutlineRow, PackagePricing, Programme, Promotion, WebsiteContent } from "../lib/types";

const order = <T extends { order_index?: number; sort_order?: number }>(rows: T[]): T[] => rows.sort((a, b) => (a.order_index ?? a.sort_order ?? 0) - (b.order_index ?? b.sort_order ?? 0));

export async function loadProgrammes(): Promise<Programme[]> {
  const { data, error } = await supabase.from("public_programmes").select("*");
  if (error) throw error;
  return order(data as Programme[]);
}

export async function loadCohorts(): Promise<Cohort[]> {
  const { data, error } = await supabase.from("public_cohorts").select("*");
  if (error) throw error;
  // Cohorts still open for applications come first, then those under way, earliest first within each group.
  const rank = { recruiting: 0, in_progress: 1 } as const;
  return (data as Cohort[])
    .filter((cohort) => cohort.status in rank)
    .sort((a, b) => rank[a.status as keyof typeof rank] - rank[b.status as keyof typeof rank] || String(a.start_date ?? "").localeCompare(String(b.start_date ?? "")));
}

export async function loadPricing(): Promise<PackagePricing[]> {
  const { data, error } = await supabase.from("public_package_pricing").select("*");
  if (error) throw error;
  return order(data as PackagePricing[]);
}

/** The live promotion, or null when no campaign is running. */
export async function loadPromotion(): Promise<Promotion | null> {
  const { data, error } = await supabase.from("public_active_promotion").select("*").limit(1).maybeSingle();
  if (error) throw error;
  return data as Promotion | null;
}

export async function loadContact(): Promise<AcademyContact | null> {
  const { data, error } = await supabase.from("public_academy_contact").select("*").limit(1).maybeSingle();
  if (error) throw error;
  return data as AcademyContact | null;
}

export async function loadOutline(): Promise<OutlineRow[]> {
  const { data, error } = await supabase.from("curriculum_outline").select("*");
  if (error) throw error;
  return (data as OutlineRow[]).sort((a, b) => a.course_order - b.course_order || a.module_order - b.module_order || a.lesson_order - b.lesson_order);
}

export async function loadWebsiteContent(kind: WebsiteContent["kind"]): Promise<WebsiteContent[]> {
  const { data, error } = await supabase.from("website_content").select("id,kind,title,category,summary,body,sort_order,status,published_at,updated_at").eq("kind", kind).eq("status", "published");
  if (error) throw error;
  return order(data as WebsiteContent[]);
}

/** Everything the home page needs, fetched together. */
export async function loadPublicSite() {
  const [programmes, cohorts, pricing, promotion, contact, themes, faqs, articles, capstoneInfo, aboutNotes] = await Promise.all([
    loadProgrammes(), loadCohorts(), loadPricing(), loadPromotion(), loadContact(),
    loadWebsiteContent("curriculum_theme"), loadWebsiteContent("faq"), loadWebsiteContent("article"), loadWebsiteContent("capstone_info"), loadWebsiteContent("about_note"),
  ]);
  const programme = programmes[0] ?? null;
  const recruiting = cohorts.filter((cohort) => cohort.status === "recruiting");
  return { programmes, cohorts, recruiting, pricing, promotion, contact, themes, faqs, articles, capstoneInfo, aboutNotes, programme };
}
