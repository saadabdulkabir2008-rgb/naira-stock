// The single place the application gets market figures.
//
// There is no live price feed. This function returns the datasets the academy has
// published, each carrying what kind of data it is, where it came from and when it
// was current. It never fills a gap: if nothing has been published for a share,
// it says so. A licensed data provider can be added behind this same shape later.
import { HttpError, json, text } from "../_shared/http.ts";
import { getActor, requireSignIn } from "../_shared/auth.ts";
import { context, type Env } from "../_shared/env.ts";
import { serve } from "../_shared/serve.ts";

const TYPES = ["historical", "delayed", "live", "simulated", "instructor_provided"];
const NOTICE = "These figures come from datasets published by your instructors. Each one states its type, source and as-of date. None of it is an automatic live price feed.";

export interface DatasetView {
  id: string;
  market: string;
  symbol: string;
  company_name: string;
  currency: string;
  title: string;
  description: string;
  data_type: string;
  source_name: string;
  source_url: string | null;
  as_of: string | null;
  interval: string;
  prices: unknown[];
  fundamentals: Record<string, unknown>;
}

/** The labels that must travel with any figure shown to a student. */
export function describe(dataset: Pick<DatasetView, "data_type" | "source_name" | "as_of" | "currency" | "market" | "symbol" | "prices">) {
  const last = Array.isArray(dataset.prices) && dataset.prices.length ? (dataset.prices[dataset.prices.length - 1] as Record<string, unknown>) : null;
  const simulated = dataset.data_type === "simulated";
  return {
    label: simulated ? "Simulated data — not real prices" : `${dataset.data_type === "instructor_provided" ? "Instructor-provided" : dataset.data_type[0].toUpperCase() + dataset.data_type.slice(1)} data`,
    is_simulated: simulated,
    // Always false: the academy has no feed that updates itself.
    is_live_feed: false,
    data_type: dataset.data_type,
    source_name: dataset.source_name || null,
    as_of: dataset.as_of ?? (typeof last?.date === "string" ? last.date : null),
    currency: dataset.currency,
    market: dataset.market,
    symbol: dataset.symbol,
  };
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const ctx = context(env);
  const actor = await getActor(env, request);
  requireSignIn(actor);
  const url = new URL(request.url);
  const market = text(url.searchParams.get("market"), "Market", { max: 8, optional: true });
  const symbol = text(url.searchParams.get("symbol"), "Symbol", { max: 16, optional: true })?.toUpperCase() ?? null;
  const type = text(url.searchParams.get("type"), "Type", { max: 24, optional: true });
  if (market && !["NGX", "US"].includes(market)) throw new HttpError(400, "invalid_request", "Market must be NGX or US.");
  if (type && !TYPES.includes(type)) throw new HttpError(400, "invalid_request", "Unknown data type.");

  // Read as the signed-in user, so only published datasets are ever returned.
  const filters = ["is_published=eq.true", "order=as_of.desc.nullslast,title.asc"];
  if (market) filters.push(`market=eq.${market}`);
  if (symbol) filters.push(`symbol=eq.${symbol}`);
  if (type) filters.push(`data_type=eq.${type}`);
  const datasets = (await ctx.asUser(actor.token!).select(
    "market_datasets",
    `select=id,market,symbol,company_name,currency,title,description,data_type,source_name,source_url,as_of,interval,prices,fundamentals&${filters.join("&")}`,
  )) as DatasetView[];

  return json({
    notice: NOTICE,
    generated_at: new Date().toISOString(),
    datasets: datasets.map((dataset) => ({ ...dataset, labels: describe(dataset) })),
    ...(symbol && datasets.length === 0
      ? { message: `No market data has been published for ${symbol}${market ? ` on ${market}` : ""} yet. Your instructor publishes what the class uses.` }
      : {}),
  });
}

serve(handleRequest);
