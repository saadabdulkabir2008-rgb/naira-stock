// The portfolio page. Two separate things live here:
//   * a simulated account — virtual cash, clearly labelled, for practice;
//   * a record of real activity in the student's own brokerage account — notes only,
//     because the academy never holds or moves student money.
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownRight, ArrowUpRight, Wallet } from "lucide-react";
import { useData } from "../../lib/data";
import { friendlyError, supabase } from "../../lib/supabase";
import { money, percent } from "../../lib/format";
import { usePageTitle } from "../../lib/title";
import { AppShell } from "../../components/layout/AppShell";
import { CandleChart } from "../../components/CandleChart";
import { Badge, Button, Card, Field, Grid, Input, Loading, Notice, Select, Stat, Table, Textarea, type Column, useToast } from "../../components/ui";
import type { MarketDataset, PortfolioHolding, PortfolioTransaction, PricePoint } from "../../lib/types";
import { NotEnrolled, useStudent } from "./shared";

interface Value {
  cash_balance: number;
  base_currency: string;
  starting_cash: number;
  holdings: Array<PortfolioHolding & { last_close: number | null; market_value: number | null; unrealised: number | null; data_type: string; as_of: string | null; source_name: string; currency: string }>;
}

interface DatasetRow extends MarketDataset { prices: PricePoint[] }

export default function PortfolioPage() {
  usePageTitle("Portfolio");
  const toast = useToast();
  const student = useStudent();
  const s = student.data;
  const [currency,setCurrency]=useState("NGN");
  const [simulated, setSimulated] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const page = useData(() => (simulated ? loadData(simulated) : Promise.resolve(null)), [simulated], { enabled: Boolean(simulated) });

  // The simulated account is created by the database on first use, so the student
  // cannot point it at another person's portfolio.
  useEffect(() => {
    if (!s?.enrolment || simulated) return;let active=true;
    (async () => {
      const { data, error } = await supabase.rpc("ensure_simulated_portfolio", { p_currency: currency });
      if(!active)return;if (error) setFailure(friendlyError(error));
      else if (data) setSimulated((data as { id: string }).id);
    })();
  return ()=>{active=false};}, [s?.enrolment?.id, simulated,currency]); // eslint-disable-line react-hooks/exhaustive-deps

  const datasets = useData(async () => { const { data, error } = await supabase.from("market_datasets").select("id,market,symbol,company_name,currency,title,data_type,as_of,source_name,prices").eq("is_published", true).order("market").order("symbol"); if (error) throw error; return data as DatasetRow[]; }, []);

  return (
    <AppShell area="student" title="Portfolio" description="Practise in the simulated account, and keep the record of your real brokerage account next to it.">
      {student.initialLoading || datasets.initialLoading || page.initialLoading ? <Loading label="Loading your portfolio…" /> : null}
      {student.error || datasets.error ? <Notice tone="danger" title="Your portfolio could not be loaded">{student.error ?? datasets.error}</Notice> : null}
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      {s && !s.enrolment ? <NotEnrolled student={s} /> : null}
      {s?.enrolment&&<div className="studio"><div className="tools"><label>Practice currency<select value={currency} onChange={e=>{setSimulated(null);setFailure(null);setCurrency(e.target.value)}}><option>NGN</option><option>USD</option></select></label><a href="/app/workspaces">Submit a portfolio for review</a></div></div>}
      {page.data && page.data.value.base_currency===currency && datasets.data && simulated ? <PortfolioBody key={simulated} portfolioId={simulated} value={page.data.value} datasets={datasets.data} transactions={page.data.transactions} onToast={toast} reload={page.reload} /> : null}
    </AppShell>
  );
}

async function loadData(simulatedId: string) {
  const [value, holdings, transactions] = await Promise.all([
    supabase.rpc("portfolio_value", { p_portfolio_id: simulatedId }),
    supabase.from("portfolio_holdings").select("id,portfolio_id,market,symbol,company_name,asset_class,quantity,average_price,currency,target_allocation_percent,rationale").eq("portfolio_id", simulatedId).order("market").order("symbol"),
    supabase.from("portfolio_transactions").select("id,portfolio_id,market,symbol,side,quantity,price,fees,currency,traded_at,rationale,risk_note,source,broker_reference").eq("portfolio_id", simulatedId).order("traded_at", { ascending: false }).limit(50),
  ]);
  const failure = value.error ?? holdings.error ?? transactions.error;
  if (failure) throw failure;
  return { value: value.data as Value, holdings: (holdings.data ?? []) as PortfolioHolding[], transactions: (transactions.data ?? []) as PortfolioTransaction[] };
}

function PortfolioBody({ portfolioId, value, datasets, transactions, reload }: { portfolioId: string; value: Value; datasets: DatasetRow[]; transactions: PortfolioTransaction[]; onToast: (message: string) => void; reload: () => void }) {
  const holdingsValue = value.holdings.reduce((total, holding) => total + (holding.market_value ?? 0), 0);
  const total = value.cash_balance + holdingsValue;
  const gain = value.starting_cash > 0 ? total - value.starting_cash : 0;
  const gainPercent = value.starting_cash > 0 ? (gain / value.starting_cash) * 100 : 0;
  return (
    <div className="stack stack--lg">
      <Notice tone="info" title="Two separate accounts">
        The <strong>simulated account</strong> below uses virtual cash and clearly labelled practice data — it never involves real money. Your <strong>real brokerage account</strong> is opened by you, at a broker of your choice, and its records live on the Brokerage tab: the academy never holds, moves or manages student funds.
      </Notice>
      <Grid columns={4}>
        <Stat label="Simulated total value" value={money(total, value.base_currency)} hint={`${money(value.cash_balance, value.base_currency)} cash + ${money(holdingsValue, value.base_currency)} holdings`} />
        <Stat label="Starting cash" value={money(value.starting_cash, value.base_currency)} />
        <Stat label="Unrealised gain" value={`${gain >= 0 ? "+" : ""}${money(gain, value.base_currency)}`} hint={percent(gainPercent)} tone={gain > 0 ? "good" : gain < 0 ? "bad" : "default"} />
        <Stat label="Holdings" value={value.holdings.length} hint="instruments held" />
      </Grid>
      <TradeForm portfolioId={portfolioId} datasets={datasets} cash={value.cash_balance} currency={value.base_currency} holdings={value.holdings} reload={reload} />
      {value.holdings.length > 0 ? (
        <Card title="Holdings" description="Each row shows the price used, where it came from, and how it is labelled." flush>
          <Table
            rows={value.holdings}
            rowKey={(holding) => `${holding.market}-${holding.symbol}`}
            columns={[
              { key: "symbol", label: "Instrument", render: (holding) => <span><strong>{holding.symbol}</strong><span className="muted small" style={{ display: "block" }}>{holding.company_name} · {holding.market}</span></span> },
              { key: "quantity", label: "Units", align: "right", render: (holding) => holding.quantity.toLocaleString("en-NG") },
              { key: "average_price", label: "Avg price", align: "right", render: (holding) => money(holding.average_price, holding.currency) },
              { key: "last_close", label: "Last close", align: "right", secondary: true, render: (holding) => holding.last_close === null ? "—" : `${money(holding.last_close, holding.currency)}${holding.data_type === "simulated" ? " (practice)" : ""}` },
              { key:"weight",label:"Allocation",render:(holding:any)=>holding.market_value===null||!total?"—":(100*holding.market_value/total).toFixed(1)+"%" },
              { key: "market_value", label: "Value", align: "right", render: (holding) => holding.market_value === null ? "—" : money(holding.market_value, holding.currency) },
              { key: "unrealised", label: "P/L", align: "right", render: (holding) => holding.unrealised === null ? "—" : <span style={{ color: holding.unrealised >= 0 ? "var(--green)" : "var(--red)" }}>{money(holding.unrealised, holding.currency)}</span> },
              { key: "rationale", label: "Your rationale", secondary: true, render: (holding) => holding.rationale || "—" },
            ] satisfies Column<(typeof value.holdings)[number]>[]}
            empty={<p className="muted">No holdings yet. Make your first simulated trade above.</p>}
          />
        </Card>
      ) : null}
      <TransactionsCard transactions={transactions} />
    </div>
  );
}

function TransactionsCard({ transactions }: { transactions: PortfolioTransaction[] }) {
  return (
    <Card title="Simulated transactions" flush>
      <Table
        rows={transactions}
        rowKey={(row) => row.id}
        columns={[
          { key: "traded_at", label: "When", render: (row) => new Date(row.traded_at).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" }) },
          { key: "side", label: "Side", render: (row) => row.side === "buy" ? <Badge tone="green"><ArrowUpRight size={11} aria-hidden /> Buy</Badge> : <Badge tone="red"><ArrowDownRight size={11} aria-hidden /> Sell</Badge> },
          { key: "symbol", label: "Instrument", render: (row) => <span>{row.symbol} <span className="muted small">({row.market})</span></span> },
          { key: "quantity", label: "Units", align: "right", render: (row) => Number(row.quantity).toLocaleString("en-NG") },
          { key: "price", label: "Price", align: "right", render: (row) => money(row.price, row.currency) },
          { key: "rationale", label: "Rationale", secondary: true, render: (row) => row.rationale || "—" },
        ] satisfies Column<PortfolioTransaction>[]}
        empty={<p className="muted">No simulated trades yet.</p>}
      />
    </Card>
  );
}

function TradeForm({ portfolioId, datasets, cash, currency, holdings, reload }: { portfolioId: string; datasets: DatasetRow[]; cash: number; currency: string; holdings: Value["holdings"]; reload: () => void }) {
  const toast = useToast();
  const [datasetId, setDatasetId] = useState("");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [quantity, setQuantity] = useState("");
  const [rationale, setRationale] = useState("");
  const [riskNote, setRiskNote] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const chosen = datasets.find((dataset) => dataset.id === datasetId) ?? null;
  const lastClose = useMemo(() => {
    if (!chosen || chosen.prices.length === 0) return null;
    return chosen.prices[chosen.prices.length - 1].close;
  }, [chosen]);
  const held = holdings.find((holding) => chosen && holding.market === chosen.market && holding.symbol === chosen.symbol)?.quantity ?? 0;
  const affordable = lastClose !== null ? Math.floor(cash / lastClose) : 0;
  const cost = lastClose !== null && Number(quantity) > 0 ? Number(quantity) * lastClose : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    if (!chosen) return setFailure("Choose an instrument to trade.");
    const units = Number(quantity);
    if (!Number.isFinite(units) || units <= 0) return setFailure("Enter how many units you want to trade.");
    if (rationale.trim().length < 10) return setFailure("Write your reason: what makes this a good trade?");
    if (side === "sell" && units > Number(held)) return setFailure(`You only hold ${held} unit${held === 1 ? "" : "s"} of ${chosen.symbol} to sell.`);
    if (side === "buy" && cost !== null && cost > cash) return setFailure("That order costs more simulated cash than you have.");
    setBusy(true);
    try {
      // The database re-checks the price, the currency, the cash and the holdings.
      const { error } = await supabase.rpc("simulated_trade", { p_portfolio_id: portfolioId, p_dataset_id: chosen.id, p_side: side, p_quantity: units, p_rationale: rationale.trim(), p_risk_note: riskNote.trim() });
      if (error) throw error;
      toast(`${side === "buy" ? "Bought" : "Sold"} ${units} ${chosen.symbol} in the simulated account.`);
      setQuantity(""); setRationale(""); setRiskNote("");
      reload();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid--2" style={{ alignItems: "start" }}>
      <Card title="Simulated trade" description="Practice only: virtual cash against clearly labelled data." flush>
        <form className="card__body stack" onSubmit={submit} noValidate>
          {failure ? <Notice tone="danger">{failure}</Notice> : null}
          <Field label="Instrument" required hint={datasets.length === 0 ? "No datasets have been published for practice yet." : "Only priced instruments in "+currency+" are available in this account."}>
            <Select value={datasetId} onChange={(event) => setDatasetId(event.target.value)}>
              <option value="">Choose…</option>
              {datasets.map((dataset) => <option disabled={dataset.currency!==currency||!dataset.prices.length} key={dataset.id} value={dataset.id}>{dataset.symbol} · {dataset.company_name || dataset.title} ({dataset.market}, {dataset.currency})</option>)}
            </Select>
          </Field>
          {chosen && chosen.prices.length > 0 ? (
            <div className="card card--pad-sm">
              <div className="card__body" style={{ padding: "var(--space-3)" }}>
                <CandleChart prices={chosen.prices} points={60} height={220} label={`${chosen.symbol} practice prices`} />
                <p className="muted small" style={{ marginTop: 8 }}>
                  {chosen.data_type === "simulated" ? "Simulated practice data" : `${chosen.data_type} data`} as of {chosen.as_of ?? "unknown"} · source: {chosen.source_name || "not stated"} · last close {money(lastClose ?? 0, chosen.currency)}
                </p>
              </div>
            </div>
          ) : null}
          <div className="grid grid--2">
            <Field label="Buy or sell" required>
              <Select value={side} onChange={(event) => setSide(event.target.value as "buy" | "sell")}>
                <option value="buy">Buy</option>
                <option value="sell">Sell</option>
              </Select>
            </Field>
            <Field label="Units" required hint={side === "buy" ? `Up to ${affordable.toLocaleString("en-NG")} at the last close` : `You hold ${Number(held).toLocaleString("en-NG")}`}>
              <Input type="number" min={0} step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} inputMode="decimal" />
            </Field>
          </div>
          <Field label="Your rationale" required hint="Why this instrument, at this time? This journal is part of the capstone.">
            <Textarea value={rationale} onChange={(event) => setRationale(event.target.value)} rows={3} maxLength={2000} />
          </Field>
          <Field label="Risk note" hint="Optional. What could go wrong, and how you would react?">
            <Input value={riskNote} onChange={(event) => setRiskNote(event.target.value)} maxLength={500} />
          </Field>
          <div className="cluster cluster--between">
            <span className="muted small">{cost !== null ? `Estimated cost ${money(cost, chosen?.currency ?? currency)}` : `Cash available ${money(cash, currency)}`}</span>
            <Button type="submit" loading={busy} disabled={!chosen}>Place simulated order</Button>
          </div>
        </form>
      </Card>
      <BrokerageCard />
    </div>
  );
}

interface GuideStep { id: string; guide_id: string; step_order: number; title: string; description: string }
interface Guide { id: string; market: string; broker_name: string; summary: string; body: string; website_url: string | null; steps: GuideStep[] }
interface Account { id: string; market: string; broker_name: string; account_opened: boolean; opened_on: string | null; notes: string }

/** Brokerage onboarding: the academy's guides and the student's own checklist. */
function BrokerageCard() {
  const guides = useData(async () => {
    const [guides, steps] = await Promise.all([
      supabase.from("brokerage_guides").select("id,market,broker_name,summary,body,website_url,status").eq("status", "approved"),
      supabase.from("brokerage_steps").select("id,guide_id,step_order,title,description"),
    ]);
    const failure = guides.error ?? steps.error;
    if (failure) throw failure;
    const guideRows = (guides.data ?? []) as Omit<Guide, "steps">[];
    const stepRows = (steps.data ?? []) as GuideStep[];
    return guideRows.map((guide) => ({
      ...guide,
      steps: stepRows.filter((step) => step.guide_id === guide.id).sort((a, b) => a.step_order - b.step_order),
    }));
  }, []);
  const accounts = useData(async () => { const { data, error } = await supabase.from("student_brokerage_accounts").select("id,market,broker_name,account_opened,opened_on,notes"); if (error) throw error; return (data ?? []) as Account[]; }, []);
  const done = useData(async () => { const { data, error } = await supabase.from("student_brokerage_checklist").select("step_id,completed_at"); if (error) throw error; return new Set(((data ?? []) as Array<{ step_id: string }>).map((row) => row.step_id)); }, []);

  return (
    <Card title={<span><Wallet size={18} aria-hidden /> Your real brokerage account</span>} description="Open it yourself at any regulated broker. These guides and your checklist only track progress." flush>
      <div className="card__body stack">
        {guides.error || accounts.error || done.error ? <Notice tone="danger">{guides.error ?? accounts.error ?? done.error}</Notice> : null}
        {guides.data && guides.data.length === 0 ? <p className="muted small">The academy's brokerage guides have not been published yet.</p> : null}
        {(guides.data ?? []).map((guide) => (
          <details key={guide.id} className="block">
            <summary>
              <span className="block__title">{guide.broker_name} <Badge tone="blue">{guide.market}</Badge></span>
              <span className="block__meta">{guide.steps.length} steps</span>
            </summary>
            <div className="block__body">
              {guide.summary ? <p className="block__intro">{guide.summary}</p> : null}
              {guide.website_url ? <p className="small"><a href={guide.website_url} target="_blank" rel="noreferrer noopener">{guide.website_url}</a></p> : null}
              {guide.body ? <p className="small" style={{ whiteSpace: "pre-line" }}>{guide.body}</p> : null}
              <ol style={{ marginTop: 8, paddingLeft: 20 }}>
                {guide.steps.map((step) => {
                  const complete = done.data?.has(step.id);
                  return (
                    <li key={step.id} style={{ margin: "6px 0" }}>
                      <span style={{ fontWeight: complete ? 400 : 600, textDecoration: complete ? "line-through" : "none" }}>{step.title}</span>
                      {step.description ? <span className="muted small" style={{ display: "block" }}>{step.description}</span> : null}
                      <CheckStep stepId={step.id} complete={complete} reload={done.reload} />
                    </li>
                  );
                })}
              </ol>
            </div>
          </details>
        ))}
        {accounts.data && accounts.data.length > 0 ? (
          <div>
            <h3 style={{ fontSize: "var(--text-base)", marginBottom: 8 }}>Accounts you have told us about</h3>
            <ul className="muted small" style={{ paddingLeft: 18 }}>
              {accounts.data.map((account) => <li key={account.id}>{account.broker_name} ({account.market}) — {account.account_opened ? `opened ${account.opened_on ?? "yes"}` : "opening in progress"}</li>)}
            </ul>
          </div>
        ) : null}
        <RecordAccountForm reload={() => accounts.reload()} />
      </div>
    </Card>
  );
}

function CheckStep({ stepId, complete, reload }: { stepId: string; complete: boolean | undefined; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const toastCheck=useToast();const toggle = async () => {
    setBusy(true);
    try {
      const result=complete?await supabase.from("student_brokerage_checklist").delete().eq("step_id",stepId):await supabase.from("student_brokerage_checklist").insert({step_id:stepId});
 if(result.error)throw result.error;
 reload();
 }catch{
 toastCheck("Your checklist change could not be saved. Please retry.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <label className="small" style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 4, cursor: "pointer" }}>
      <input type="checkbox" checked={Boolean(complete)} disabled={busy} onChange={toggle} /> done
    </label>
  );
}

function RecordAccountForm({ reload }: { reload: () => void }) {
  const toast = useToast();
  const [values, setValues] = useState({ broker_name: "", market: "NGX", account_opened: false, opened_on: "", notes: "" });
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (field: keyof typeof values) => (event: { target: { value: string; checked?: boolean; type?: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.type === "checkbox" ? Boolean(event.target.checked) : event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (values.broker_name.trim().length < 2) return setFailure("Name the broker.");
    setBusy(true);
    setFailure(null);
    try {
      const { error } = await supabase.from("student_brokerage_accounts").insert({
        broker_name: values.broker_name.trim(),
        market: values.market,
        account_opened: values.account_opened,
        opened_on: values.opened_on || null,
        notes: values.notes.trim(),
      });
      if (error) throw error;
      toast("Saved to your brokerage record.");
      setValues({ broker_name: "", market: "NGX", account_opened: false, opened_on: "", notes: "" });
      reload();
    } catch (cause) {
      setFailure(friendlyError(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack stack--sm" onSubmit={submit} noValidate>
      <h3 style={{ fontSize: "var(--text-base)" }}>Record your brokerage account</h3>
      {failure ? <Notice tone="danger">{failure}</Notice> : null}
      <Notice tone="warning">Never enter a brokerage password, PIN or one-time code anywhere in this application. Only the broker's name and how far you have got.</Notice>
      <div className="grid grid--2">
        <Field label="Broker name" required><Input value={values.broker_name} onChange={set("broker_name")} maxLength={120} /></Field>
        <Field label="Market"><Select value={values.market} onChange={set("market")}><option value="NGX">Nigeria (NGX)</option><option value="US">United States</option></Select></Field>
      </div>
      <label className="small" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <input type="checkbox" checked={values.account_opened} onChange={set("account_opened")} /> The account is open
      </label>
      {values.account_opened ? <Field label="Opened on" hint="Optional."><Input type="date" value={values.opened_on} onChange={set("opened_on")} /></Field> : null}
      <Field label="Notes" hint="Optional, for yourself."><Textarea value={values.notes} onChange={set("notes")} rows={2} maxLength={1000} /></Field>
      <div><Button type="submit" size="sm" loading={busy}>Save to my record</Button></div>
          </form>
  );
}
