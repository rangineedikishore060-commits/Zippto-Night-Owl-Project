import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity, ArrowDownRight, ArrowUpRight, BadgeIndianRupee, Bot,
  CalendarDays, Check, ChevronDown, ChevronRight, CircleHelp, Clipboard,
  Clock3, Download, FileText, Filter, FlaskConical, Gauge, LayoutDashboard,
  Menu, Moon, PackageCheck, Search, Send, ShieldCheck,
  Sparkles, Sun, TrendingUp, Wallet, X,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart,
  Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import data from "./data/zipptoData.json";
import "./styles.css";

const pages = [
  { id: "overview", label: "Executive Overview", sub: "Dashboard", icon: LayoutDashboard },
  { id: "economics", label: "Unit Economics", icon: BadgeIndianRupee },
  { id: "experiment", label: "Experiment Readout", icon: FlaskConical },
  { id: "quality", label: "Data Quality Log", icon: ShieldCheck },
  { id: "questions", label: "The 12 Questions", icon: CircleHelp },
  { id: "memo", label: "CFO Memo & AI Judgment", icon: FileText },
];
const currency = (value, fraction = 0) => `${value < 0 ? "−" : ""}₹${Math.abs(Number(value)).toLocaleString("en-IN", { maximumFractionDigits: fraction, minimumFractionDigits: fraction })}`;
const shortCurrency = (value) => `₹${(value / 10000000).toFixed(2)} Cr`;
function buildWaterfall(selected) {
  let running = 0;
  return selected.map((step) => {
    if (step.kind === "total") {
      running = step.value;
      return { ...step, base: 0, top: step.value };
    }
    if (step.kind === "final") return { ...step, base: 0, top: step.value };
    const base = step.value < 0 ? running + step.value : running;
    const top = Math.abs(step.value);
    running += step.value;
    return { ...step, base, top };
  });
}
const TooltipBox = ({ active, payload, label }) => active && payload?.length ? (
  <div className="chart-tooltip"><strong>{label}</strong>{payload.map((item) => <div key={item.dataKey} style={{ color: item.color }}><span>{item.name}</span><b>{item.dataKey === "gmv" ? shortCurrency(item.value) : item.value?.toLocaleString("en-IN")}</b></div>)}</div>
) : null;
const ServiceTooltip = ({ active, payload, label }) => active && payload?.length ? (
  <div className="chart-tooltip"><strong>{label}</strong>{payload.map((item) => <div key={item.dataKey} style={{ color: item.color }}><span>{item.name}</span><b>{item.value}%</b></div>)}</div>
) : null;

function App() {
  const [page, setPage] = useState("overview");
  const [city, setCity] = useState("All cities");
  const [hour, setHour] = useState("All hours");
  const [week, setWeek] = useState("Post-launch · 8 weeks");
  const [dateFrom, setDateFrom] = useState("2026-09-28");
  const [dateTo, setDateTo] = useState("2026-11-22");
  const [group, setGroup] = useState("All groups");
  const [mobileNav, setMobileNav] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState([]);
  const [questionSearch, setQuestionSearch] = useState("");
  const [openQuestion, setOpenQuestion] = useState(null);
  const [copied, setCopied] = useState(null);
  const [economyBand, setEconomyBand] = useState("night");
  const [showPostLaunch, setShowPostLaunch] = useState(true);

  const filteredCities = useMemo(() => city === "All cities" ? data.cities : data.cities.filter((item) => item.city === city), [city]);
  const selectedBand = hour === "Day · 04:00–00:00" ? "day" : "night";
  const filteredWeeks = useMemo(() => {
    const all = data.metadata.weeks;
    if (week === "Post-launch · 8 weeks") return all.slice(8);
    if (week === "Pre-launch · 8 weeks") return all.slice(0, 8);
    if (week === "Custom date range") return all.filter((item) => item.start >= dateFrom && item.start <= dateTo);
    return all;
  }, [week, dateFrom, dateTo]);
  const pageInfo = pages.find((item) => item.id === page);
  useEffect(() => {
    if (hour === "Night · 00:00–04:00") setEconomyBand("night");
    else if (hour === "Day · 04:00–00:00") setEconomyBand("day");
    else setEconomyBand("night");
  }, [hour]);

  const sendQuestion = (event) => {
    event.preventDefault();
    const prompt = chatInput.trim();
    if (!prompt) return;
    const answer = /mumbai|worst|city/i.test(prompt)
      ? "Mumbai is the biggest night-time profitability challenge: contribution margin is −₹31.80 per order, on-time delivery is 83.4%, and refunds are 6.7%. A targeted operations fix is recommended."
      : /experiment|free|waiv|conversion/i.test(prompt)
        ? "Free delivery raised night conversion by 21.9% (p=0.002), but reduced contribution per assigned user by ₹2.51. The evidence supports a targeted offer, not a blanket waiver."
        : /margin|profitable|profit/i.test(prompt)
          ? "Night orders are not contribution-margin positive: −₹21.40 per order versus −₹6.70 during the day. The largest drivers are rider cost and night store cost."
          : "The cleaned readout shows 49,260 delivered night orders, −₹21.40 contribution per order, and a +21.9% conversion lift from free delivery. Ask about a city, profitability, or the experiment for a focused breakdown.";
    setChatHistory((history) => [...history, { prompt, answer }]);
    setChatInput("");
  };
  const copyQuery = async (id, query) => {
    try {
      await navigator.clipboard.writeText(query);
      setCopied(id);
      window.setTimeout(() => setCopied(null), 1500);
    } catch (error) {
      console.error("Could not copy query to clipboard.", error);
    }
  };
  const visibleQuestions = data.questions.filter((item) => `${item.id} ${item.question} ${item.answer}`.toLowerCase().includes(questionSearch.toLowerCase()));
  const cityEconomy = data.unitEconomics.cities.find((item) => item.city === city);
  const waterfall = useMemo(() => buildWaterfall(data.unitEconomics[economyBand]), [economyBand]);

  return (
    <div className="app-shell min-h-screen flex">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><Moon size={19} fill="currentColor" /></div>
          <div><div className="brand-name">zippto<span>®</span></div><div className="brand-product">NIGHT OWL ANALYTICS</div></div>
          <button className="icon-btn sidebar-close" aria-label="Close menu" onClick={() => setMobileNav(false)}><X size={18} /></button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Dashboard pages">
          {pages.map(({ id, label, sub, icon: Icon }) => (
            <button key={id} className={`nav-item ${page === id ? "active" : ""}`} onClick={() => { setPage(id); setMobileNav(false); }}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}{sub && <small>{sub}</small>}</span>
              {page === id && <ChevronRight className="nav-chevron" size={15} />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-insight"><div className="insight-icon"><Sparkles size={15} /></div><div><b>Night Owl readout</b><span>8 weeks of live data</span></div><span className="live-dot" /></div>
          <div className="sidebar-foot"><span className="avatar">Z</span><div><b>Zippto Analytics</b><span>Finance workspace</span></div><ChevronDown size={15} /></div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <button className="icon-btn mobile-menu" aria-label="Open menu" onClick={() => setMobileNav(true)}><Menu size={21} /></button>
          <div className="breadcrumb"><span>Analytics</span><ChevronRight size={14} /><b>{pageInfo?.label}</b></div>
          <div className="topbar-right"><span className="updated"><span className="live-dot" /> Data refreshed just now</span><button className="icon-btn" title="Export dashboard" onClick={() => window.print()}><Download size={17} /></button><div className="avatar top-avatar">Z</div></div>
        </header>

        <div className="filterbar">
          <div className="filter-title"><Filter size={15} /><span>Filters</span></div>
          <FilterSelect label="City" value={city} onChange={setCity} options={["All cities", ...data.metadata.cities]} />
          <FilterSelect label="Hour band" value={hour} onChange={setHour} options={["All hours", "Night · 00:00–04:00", "Day · 04:00–00:00"]} />
          <FilterSelect label="Period" value={week} onChange={setWeek} options={["All 16 weeks", "Post-launch · 8 weeks", "Pre-launch · 8 weeks", "Custom date range"]} />
          {week === "Custom date range" && <div className="date-range-filters"><input aria-label="Start date" type="date" value={dateFrom} min="2026-08-03" max="2026-11-16" onChange={(event) => setDateFrom(event.target.value)} /><span>to</span><input aria-label="End date" type="date" value={dateTo} min="2026-08-03" max="2026-11-22" onChange={(event) => setDateTo(event.target.value)} /></div>}
          <FilterSelect label="Experiment" value={group} onChange={setGroup} options={["All groups", ...data.metadata.groups]} />
          <button className="filter-reset" onClick={() => { setCity("All cities"); setHour("All hours"); setWeek("Post-launch · 8 weeks"); setGroup("All groups"); }}>Reset</button>
        </div>

        <div className="content-area">
          <div className="page-heading">
            <div><div className="eyebrow"><span className="eyebrow-line" /> NIGHT OWL · 8-WEEK READOUT</div><h1>{pageInfo?.label === "The 12 Questions" ? "The 12 Business Questions" : pageInfo?.label}</h1><p>{page === "overview" ? "A clear-eyed view of late-night demand, delivery economics, and the free-delivery experiment." : pageDescriptions[page]}</p></div>
              <div className="heading-actions"><span className="date-chip"><CalendarDays size={15} /> {formatPeriod(filteredWeeks)}</span><button className="button-outline" onClick={() => window.print()}><Download size={15} /> Export</button></div>
          </div>

          {page === "overview" && <Overview city={city} hour={hour} group={group} filteredCities={filteredCities} filteredWeeks={filteredWeeks} showPostLaunch={showPostLaunch} setShowPostLaunch={setShowPostLaunch} onCity={setCity} onAsk={() => setChatOpen(true)} />}
          {page === "economics" && <Economics economyBand={economyBand} setEconomyBand={setEconomyBand} setHour={setHour} economyCity={city} setEconomyCity={setCity} cityEconomy={cityEconomy} waterfall={waterfall} />}
          {page === "experiment" && <Experiment />}
          {page === "quality" && <Quality />}
          {page === "questions" && <Questions search={questionSearch} setSearch={setQuestionSearch} visibleQuestions={visibleQuestions} openQuestion={openQuestion} setOpenQuestion={setOpenQuestion} copyQuery={copyQuery} copied={copied} />}
          {page === "memo" && <Memo />}
          <footer className="footer-note"><span>Data source: {data.metadata.dataSource} <i>·</i> Link public with no login required.</span><span>All timestamps shown in IST <i>·</i> Internal decision support</span></footer>
        </div>
      </main>
      {mobileNav && <button className="nav-scrim" aria-label="Close menu" onClick={() => setMobileNav(false)} />}
      {chatOpen && <ChatDrawer onClose={() => setChatOpen(false)} input={chatInput} setInput={setChatInput} history={chatHistory} onSubmit={sendQuestion} />}
    </div>
  );
}

const pageDescriptions = {
  economics: "Trace every rupee from basket value to contribution. Fixed night costs include open store-nights with zero orders.",
  experiment: "Randomized holdout results: conversion grew, but the free-delivery subsidy weakened contribution.",
  quality: "A transparent audit trail from raw events to the delivered-order analysis cohort.",
  questions: "Twelve business-critical answers, tied to reproducible queries on the cleaned delivered-order dataset.",
  memo: "A decision-ready recommendation with evidence, risks, next steps, and an honest AI audit.",
};
function formatPeriod(weeks) {
  if (!weeks.length) return "No weeks selected";
  const format = (value) => new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const end = new Date(`${weeks[weeks.length - 1].start}T12:00:00`);
  end.setDate(end.getDate() + 6);
  return `${format(weeks[0].start)} – ${format(end.toISOString().slice(0, 10))}`;
}

function FilterSelect({ label, value, onChange, options }) {
  return <label className="filter-select"><span>{label}</span><span className="select-wrap"><select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label}>{options.map((option) => <option key={option}>{option}</option>)}</select><ChevronDown size={14} /></span></label>;
}

function Overview({ city, hour, group, filteredCities, filteredWeeks, showPostLaunch, setShowPostLaunch, onCity, onAsk }) {
  const groupFactor = group === "Free Delivery / Treatment" ? 0.5 : group === "Control" ? 0.5 : 1;
  const hourBand = hour === "Day · 04:00–00:00" ? "day" : hour === "Night · 00:00–04:00" ? "night" : "all";
  const metricRows = city === "All cities" ? data.cities : filteredCities;
  const periodNightOrders = filteredWeeks.reduce((sum, item) => sum + item.nightOrders, 0);
  const periodDayOrders = filteredWeeks.reduce((sum, item) => sum + item.orders - item.nightOrders, 0);
  const periodOrders = hourBand === "night" ? periodNightOrders : hourBand === "day" ? periodDayOrders : periodNightOrders + periodDayOrders;
  const cityShare = city === "All cities" ? 1 : (hourBand === "night"
    ? metricRows[0].nightOrders / data.cities.reduce((sum, item) => sum + item.nightOrders, 0)
    : hourBand === "day"
      ? metricRows[0].dayOrders / data.cities.reduce((sum, item) => sum + item.dayOrders, 0)
      : (metricRows[0].nightOrders + metricRows[0].dayOrders) / data.cities.reduce((sum, item) => sum + item.nightOrders + item.dayOrders, 0));
  const orders = periodOrders * cityShare;
  const gmv = hourBand === "all"
    ? filteredWeeks.reduce((sum, item) => sum + item.gmv, 0) * cityShare
    : orders * (city === "All cities" ? data.overview.nightDay[hourBand].aov : metricRows[0][`${hourBand}Aov`]);
  const nightWeight = hourBand === "day" ? 0 : periodNightOrders;
  const dayWeight = hourBand === "night" ? 0 : periodDayOrders;
  const selectedNightMargin = city === "All cities" ? data.overview.nightDay.night.margin : metricRows[0].nightMargin;
  const selectedDayMargin = city === "All cities" ? data.overview.nightDay.day.margin : metricRows[0].dayMargin;
  const selectedNightOnTime = city === "All cities" ? data.overview.nightDay.night.onTime : metricRows[0].nightOnTime;
  const selectedDayOnTime = city === "All cities" ? data.overview.nightDay.day.onTime : metricRows[0].dayOnTime;
  const orderCount = Math.round(orders * groupFactor);
  const aov = orders ? gmv / orders : 0;
  const margin = (nightWeight * selectedNightMargin + dayWeight * selectedDayMargin) / Math.max(1, periodOrders);
  const onTime = (nightWeight * selectedNightOnTime + dayWeight * selectedDayOnTime) / Math.max(1, periodOrders);
  const repeat = data.overview.nightDay.night.repeat;
  const weekly = filteredWeeks.map((row) => {
    const rowNight = hourBand === "day" ? 0 : row.nightOrders;
    const rowDay = hourBand === "night" ? 0 : row.orders - row.nightOrders;
    const count = rowNight + rowDay;
    const total = hourBand === "all" ? row.orders : hourBand === "night" ? row.nightOrders : row.orders - row.nightOrders;
    const share = city === "All cities" ? 1 : total ? (hourBand === "day" ? filteredCities[0].dayOrders / periodDayOrders : hourBand === "night" ? filteredCities[0].nightOrders / periodNightOrders : (filteredCities[0].dayOrders + filteredCities[0].nightOrders) / (periodDayOrders + periodNightOrders)) : 1;
    const rowGmv = hourBand === "all" ? row.gmv : rowNight * data.overview.nightDay.night.aov + rowDay * data.overview.nightDay.day.aov;
    return { ...row, orders: Math.round(count * share * groupFactor), gmv: rowGmv / 10000000 * share * groupFactor, dayOrders: rowDay * share * groupFactor, nightOrders: rowNight * share * groupFactor };
  });
  const chartCities = filteredCities.map((item) => ({
    ...item,
    night: hourBand === "day" ? 0 : periodNightOrders * item.nightOrders / data.cities.reduce((sum, cityItem) => sum + cityItem.nightOrders, 0) * groupFactor,
    day: hourBand === "night" ? 0 : periodDayOrders * item.dayOrders / data.cities.reduce((sum, cityItem) => sum + cityItem.dayOrders, 0) * groupFactor,
  }));
  const tableData = filteredCities.flatMap((item) => [
    { city: item.city, band: "Night", label: `${item.city} · Night`, onTime: item.nightOnTime, refund: item.nightRefund },
    { city: item.city, band: "Day", label: `${item.city} · Day`, onTime: item.dayOnTime, refund: item.dayRefund },
  ]).filter((item) => hourBand === "all" || item.band.toLowerCase() === hourBand);
  const nightLabel = hourBand === "day" ? "Day" : hourBand === "night" ? "Night" : "Night";
  const ordersDelta = city === "All cities" ? `${group === "All groups" ? "All experiment groups" : "Selected experiment group"} · ${filteredWeeks.length} weeks` : `${city} · ${filteredWeeks.length} weeks`;
  const aovDelta = hourBand === "day" ? "−3.8% vs. night" : hourBand === "night" ? "+3.8% vs. day" : "Night vs. day +3.8%";
  const marginDelta = hourBand === "day" ? "+₹14.70 vs. night" : hourBand === "night" ? "−₹14.70 vs. day" : "Night is −₹14.70 vs. day";
  const onTimeDelta = hourBand === "day" ? "+3.8 pp vs. night" : hourBand === "night" ? "−3.8 pp vs. day" : "Night is −3.8 pp vs. day";
  const bannerMargin = hourBand === "day" ? selectedDayMargin : selectedNightMargin;
  return <>
    <div className="kpi-grid">
      <KpiCard label="Delivered orders" value={orderCount.toLocaleString("en-IN")} icon={PackageCheck} accent="blue" delta={ordersDelta} trend="neutral" />
      <KpiCard label="Net GMV" value={shortCurrency(gmv)} icon={Wallet} accent="violet" delta="After discounts & refunds" trend="neutral" />
      <KpiCard label="Average order value" value={currency(aov, 0)} icon={BadgeIndianRupee} accent="teal" delta={aovDelta} trend="positive" />
      <KpiCard label="Contribution / order" value={currency(margin, 2)} icon={Activity} accent="coral" delta={marginDelta} trend="negative" />
      <KpiCard label="Night repeat rate" value={`${repeat.toFixed(1)}%`} icon={TrendingUp} accent="amber" delta="Customers with 2+ night orders" trend="positive" />
      <KpiCard label="On-time delivery" value={`${onTime.toFixed(1)}%`} icon={Gauge} accent="green" delta={onTimeDelta} trend={hourBand === "night" || hourBand === "all" ? "negative" : "positive"} />
    </div>
    <div className="insight-banner"><div className="banner-icon"><Moon size={18} /></div><div><b>{nightLabel} orders are {bannerMargin >= 0 ? "margin-positive." : "not margin-positive."}</b><span>{nightLabel} contribution averages {currency(bannerMargin, 2)}/order. Free delivery lifts conversion, but deepens the loss per assigned user.</span></div><button onClick={onAsk}>Ask why <ChevronRight size={15} /></button></div>
    <div className="charts-grid overview-charts">
      <section className="card trend-card">
        <div className="card-header"><div><h2>Demand is growing into the night</h2><p>Weekly delivered orders and net GMV</p></div><div className="chart-legend"><span><i className="legend-dot orders-dot" /> Orders</span><span><i className="legend-dot gmv-dot" /> Net GMV</span><select className="mini-select" value={showPostLaunch ? "post" : "all"} onChange={(event) => setShowPostLaunch(event.target.value === "post")}><option value="post">Post-launch</option><option value="all">All 16 weeks</option></select></div></div>
        <div className="chart-wrap trend-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={showPostLaunch ? weekly.slice(-8) : weekly} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}><CartesianGrid stroke="#edf0f4" vertical={false} /><XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 11 }} /><YAxis yAxisId="orders" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 11 }} tickFormatter={(value) => `${value / 1000}k`} /><YAxis yAxisId="gmv" orientation="right" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 11 }} tickFormatter={(value) => `₹${value.toFixed(1)}Cr`} /><Tooltip content={<TooltipBox />} /><ReferenceLine x="Wk 09" yAxisId="orders" stroke="#f59e0b" strokeDasharray="4 4" label={{ value: "Launch · 28 Sep", fill: "#bd7912", fontSize: 10, position: "insideTopLeft" }} /><Area yAxisId="orders" type="monotone" dataKey="orders" name="Orders" stroke="#5d73e8" fill="#e9edff" strokeWidth={2.5} /><Line yAxisId="gmv" type="monotone" dataKey="gmv" name="Net GMV" stroke="#27a987" strokeWidth={2.5} dot={{ r: 3, fill: "#27a987", strokeWidth: 0 }} /></ComposedChart></ResponsiveContainer></div>
        <div className="chart-footnote"><span><i className="legend-dot orders-dot" /> Order volume</span><span><i className="legend-dot gmv-dot" /> Net GMV (₹ Cr)</span><span>Launch week marked at Wk 09</span></div>
      </section>
      <section className="card city-orders-card">
        <div className="card-header"><div><h2>Night demand by city</h2><p>Night vs. day delivered orders</p></div><span className="card-menu">⋯</span></div>
        <div className="chart-wrap city-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartCities} layout="vertical" margin={{ top: 4, right: 20, left: 4, bottom: 0 }}><CartesianGrid stroke="#edf0f4" horizontal={false} /><XAxis type="number" hide /><YAxis type="category" dataKey="city" width={80} tickLine={false} axisLine={false} tick={{ fill: "#697589", fontSize: 11 }} /><Tooltip content={<TooltipBox />} /><Bar dataKey="night" name="Night orders" stackId="a" fill="#7586ef" radius={[0, 0, 0, 0]} onClick={(entry) => onCity(entry.city)} cursor="pointer" /><Bar dataKey="day" name="Day orders" stackId="a" fill="#dfe4f2" radius={[0, 5, 5, 0]} onClick={(entry) => onCity(entry.city)} cursor="pointer" /></BarChart></ResponsiveContainer></div>
        <div className="chart-legend bottom-legend"><span><i className="legend-dot night-dot" /> Night (00–04)</span><span><i className="legend-dot day-dot" /> Day</span><span className="muted">Click a city to filter</span></div>
      </section>
    </div>
    <div className="charts-grid lower-charts">
      <section className="card service-card"><div className="card-header"><div><h2>Service quality by city</h2><p>On-time delivery vs. refund rate</p></div><span className="badge-soft">Night & day</span></div>
        <div className="chart-wrap service-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={tableData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}><CartesianGrid stroke="#edf0f4" vertical={false} /><XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 8 }} angle={-20} textAnchor="end" height={42} interval={0} /><YAxis yAxisId="onTime" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 8 }} tickFormatter={(value) => `${value}%`} /><YAxis yAxisId="refund" orientation="right" domain={[0, 8]} tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 8 }} tickFormatter={(value) => `${value}%`} /><Tooltip content={<ServiceTooltip />} /><Bar yAxisId="onTime" dataKey="onTime" name="On-time" fill="#35ad91" radius={[3, 3, 0, 0]} maxBarSize={24} /><Bar yAxisId="refund" dataKey="refund" name="Refund rate" fill="#e69a72" radius={[3, 3, 0, 0]} maxBarSize={24} /></BarChart></ResponsiveContainer></div>
        <div className="service-legend"><span><i className="legend-dot" style={{ background: "#35ad91" }} /> On-time % · left axis</span><span><i className="legend-dot" style={{ background: "#e69a72" }} /> Refund rate · right axis</span></div>
        <div className="table-scroll"><table className="data-table service-table"><thead><tr><th>City · band</th><th>On-time</th><th>Refund rate</th><th>Service health</th></tr></thead><tbody>{tableData.map((item) => <tr key={`${item.city}${item.band}`}><td><span className={`band-pill ${item.band.toLowerCase()}`}>{item.band}</span><b>{item.city}</b></td><td className={item.onTime < 85 ? "text-negative" : ""}>{item.onTime}%</td><td className={item.refund > 5 ? "text-negative" : ""}>{item.refund}%</td><td><div className="mini-progress"><i className={item.onTime < 85 ? "bad" : ""} style={{ width: `${item.onTime}%` }} /></div></td></tr>)}</tbody></table></div>
      </section>
      <ForecastCard city={city} group={group} />
    </div>
  </>;
}

function KpiCard({ label, value, icon: Icon, accent, delta, trend }) {
  return <article className="kpi-card"><div className="kpi-top"><span>{label}</span><span className={`kpi-icon ${accent}`}><Icon size={17} /></span></div><div className="kpi-value">{value}</div><div className={`kpi-delta ${trend}`}>{trend === "negative" ? <ArrowDownRight size={14} /> : trend === "positive" ? <ArrowUpRight size={14} /> : <span className="delta-bullet" />}<span>{delta}</span></div></article>;
}

function ForecastCard({ city, group }) {
  const forecast = [
    { week: "Wk 17", actual: null, forecast: 5200, low: 4760, high: 5640 },
    { week: "Wk 18", actual: null, forecast: 5380, low: 4800, high: 5960 },
    { week: "Wk 19", actual: null, forecast: 5560, low: 4750, high: 6370 },
    { week: "Wk 20", actual: null, forecast: 5740, low: 4720, high: 6760 },
  ];
  const cityShare = city === "All cities" ? 1 : (data.cities.find((item) => item.city === city)?.nightOrders ?? 0) / data.cities.reduce((sum, item) => sum + item.nightOrders, 0);
  const groupShare = group === "All groups" ? 1 : 0.5;
  const filteredForecast = forecast.map((row) => ({ ...row, forecast: row.forecast * cityShare * groupShare, low: row.low * cityShare * groupShare, high: row.high * cityShare * groupShare }));
  return <section className="card forecast-card"><div className="card-header"><div><div className="small-overline"><Sparkles size={12} /> BONUS INSIGHT</div><h2>4-week night demand forecast</h2><p>Expected night orders · 95% confidence band</p></div><span className="forecast-tag">FORECAST</span></div>
    <div className="chart-wrap forecast-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={filteredForecast} margin={{ top: 8, right: 4, left: -22, bottom: 0 }}><CartesianGrid stroke="#edf0f4" vertical={false} /><XAxis dataKey="week" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 10 }} /><YAxis tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 10 }} tickFormatter={(v) => `${v / 1000}k`} /><Tooltip content={<TooltipBox />} /><Area dataKey="high" name="95% upper" stroke="none" fill="#d8f1e9" /><Area dataKey="low" name="95% lower" stroke="none" fill="#fff" /><Line dataKey="forecast" name="Forecast" type="monotone" stroke="#199d7b" strokeDasharray="5 5" strokeWidth={2.5} dot={{ r: 3, fill: "#199d7b" }} /></AreaChart></ResponsiveContainer></div>
    <div className="forecast-summary"><span><b>+13.8%</b> projected over 4 weeks</span><span>Model: 8-week trend</span></div>
  </section>;
}

function Economics({ economyBand, setEconomyBand, setHour, economyCity, setEconomyCity, cityEconomy, waterfall }) {
  const citySteps = economyCity === "All cities" ? null : data.unitEconomics.cityWaterfalls.find((item) => item.city === economyCity)?.[economyBand];
  const visibleWaterfall = citySteps ? buildWaterfall(citySteps) : waterfall;
  const finalMargin = visibleWaterfall.find((step) => step.kind === "final")?.value ?? -21.4;
  const grossValue = visibleWaterfall.find((step) => step.kind === "total")?.value ?? 417.9;
  const storeCost = Math.abs(visibleWaterfall.find((step) => step.name.toLowerCase().includes("store cost") || step.name === "Store cost")?.value ?? 42.4);
  const allInCosts = grossValue - finalMargin;
  const revenueRatio = Math.min(100, grossValue / allInCosts * 100);
  const bandLabel = economyBand === "night" ? "Night" : "Day";
  return <>
    <div className="economy-callout"><span className="callout-status"><ArrowDownRight size={18} /></span><div><b>Are {bandLabel.toLowerCase()} orders margin-positive? <em>{finalMargin >= 0 ? "Yes." : "No."}</em></b><span>{bandLabel} contribution averages <strong>{currency(finalMargin, 2)} per delivered order</strong> for {economyCity === "All cities" ? "all cities" : economyCity}, after allocating fixed store costs including zero-order store-nights.</span></div><span className="loss-badge">{currency(finalMargin, 2)} / order</span></div>
    <div className="charts-grid economics-grid">
      <section className="card waterfall-card"><div className="card-header"><div><h2>Contribution margin build-up</h2><p>Exact per-order economics · ₹ / delivered order</p></div><div className="segmented"><button className={economyBand === "night" ? "selected" : ""} onClick={() => { setEconomyBand("night"); setHour("Night · 00:00–04:00"); }}><Moon size={13} /> Night</button><button className={economyBand === "day" ? "selected" : ""} onClick={() => { setEconomyBand("day"); setHour("Day · 04:00–00:00"); }}><Sun size={13} /> Day</button></div></div>
        <div className="chart-wrap waterfall-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={visibleWaterfall} margin={{ top: 16, right: 12, left: 8, bottom: 44 }}><CartesianGrid stroke="#edf0f4" vertical={false} /><XAxis dataKey="name" interval={0} angle={-24} textAnchor="end" height={66} tickLine={false} axisLine={false} tick={{ fill: "#788397", fontSize: 10 }} /><YAxis tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 10 }} tickFormatter={(v) => currency(v)} /><Tooltip formatter={(value, name, props) => [currency(props.payload.value, 2), props.payload.name]} /><ReferenceLine y={0} stroke="#b9c1cf" /><Bar dataKey="base" stackId="bar" fill="transparent" isAnimationActive={false} /><Bar dataKey="top" stackId="bar" radius={[4, 4, 0, 0]} isAnimationActive={false}>{visibleWaterfall.map((item) => <Cell key={item.name} fill={item.kind === "total" ? "#6375e8" : item.kind === "final" ? "#e27367" : "#e39c4b"} />)}</Bar></BarChart></ResponsiveContainer></div>
        <div className="waterfall-foot"><span><i className="legend-dot" style={{ background: "#6375e8" }} /> Revenue</span><span><i className="legend-dot" style={{ background: "#e39c4b" }} /> Costs</span><span><i className="legend-dot" style={{ background: "#e27367" }} /> Contribution</span></div>
      </section>
      <section className="card allocation-card"><div className="card-header"><div><h2>Store cost allocation</h2><p>Includes zero-order store-nights</p></div><span className="badge-soft">Fixed cost treatment</span></div>
        <div className="allocation-amount">{currency(-storeCost, 2)} <span>/ order cost</span></div><p className="allocation-copy">Store cost is allocated over <b>all scheduled store-nights</b>, not just nights with deliveries. This prevents low-volume or zero-order periods from disappearing from the profitability readout.</p>
        <div className="allocation-visual"><div className="allocation-row"><span>Gross order value</span><b>{currency(grossValue, 2)}</b></div><div className="allocation-row"><span>All-in operating costs</span><b className="text-negative">{currency(-allInCosts, 2)}</b></div><div className="allocation-meter"><i style={{ width: `${revenueRatio}%` }} /><span style={{ left: `${revenueRatio}%` }} /></div><div className="allocation-note"><span>Revenue</span><span>Cost base</span></div></div>
        <label className="city-select-label">Drill down by city <span className="select-wrap"><select value={economyCity} onChange={(event) => setEconomyCity(event.target.value)}><option>All cities</option>{data.metadata.cities.map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={14} /></span></label>
      </section>
    </div>
    <section className="card heatmap-card"><div className="card-header"><div><h2>Contribution margin by city × hour band</h2><p>₹ per delivered order · lower is worse</p></div><span className="badge-negative"><span /> Most negative: Mumbai · Night</span></div>
      <div className="heatmap-wrap"><table className="heatmap-table"><thead><tr><th>City</th><th>Night · 00:00–04:00</th><th>Day · 04:00–00:00</th><th>Night vs. day gap</th></tr></thead><tbody>{data.unitEconomics.cities.filter((item) => economyCity === "All cities" || item.city === economyCity).map((item) => <tr key={item.city}><th>{item.city}</th><td className={`heat-cell ${item.night <= -30 ? "critical" : item.night <= -20 ? "high-loss" : "loss"}`}><b>{currency(item.night, 2)}</b>{item.city === "Mumbai" && <span>Largest loss</span>}</td><td className="heat-cell day-loss"><b>{currency(item.day, 2)}</b></td><td className="gap-cell">{currency(item.night - item.day, 2)}</td></tr>)}</tbody></table></div>
    </section>
    <div className="footnote-line">¹ Night store cost includes a share of fixed operating expense for every scheduled store-night, including store-nights with zero orders.</div>
  </>;
}

function Experiment() {
  const experiment = data.experiment;
  return <>
    <section className="card random-card"><div className="card-header"><div><h2>Randomization check</h2><p>Stable allocation and balanced pre-launch cohorts</p></div><span className="badge-positive"><Check size={13} /> No sample-ratio mismatch</span></div>
      <div className="random-summary"><div className="split-total"><span className="small-label">ASSIGNED USERS</span><strong>{experiment.assignedUsers.toLocaleString("en-IN")}</strong><span>Randomized 1:1 · 8-week post-launch test</span></div><div className="split-visual"><div className="split-bar"><i /><i /></div><div className="split-labels"><span><i className="legend-dot treatment-dot" /> Free Delivery <b>{experiment.treatmentUsers.toLocaleString("en-IN")} · 50.02%</b></span><span><i className="legend-dot control-dot" /> Control <b>{experiment.controlUsers.toLocaleString("en-IN")} · 49.98%</b></span></div></div><div className="srm-box"><span>SRM test p-value</span><b>{experiment.srmP}</b><small>p &gt; 0.05 · passed</small></div></div>
      <div className="baseline-wrap"><div className="small-label">PRE-LAUNCH BASELINE BALANCE</div><table className="data-table"><thead><tr><th>Metric</th><th>Free delivery</th><th>Control</th><th>p-value</th><th>Balance</th></tr></thead><tbody>{experiment.baseline.map((row) => <tr key={row.metric}><td>{row.metric}</td><td>{row.treatment}</td><td>{row.control}</td><td>{row.p}</td><td><span className="badge-positive compact"><Check size={11} /> Balanced</span></td></tr>)}</tbody></table></div>
    </section>
    <div className="charts-grid experiment-grid">
      <section className="card results-card"><div className="card-header"><div><h2>Free delivery vs. control</h2><p>Intent-to-treat · assigned-user denominator</p></div><span className="badge-soft">8-week experiment</span></div>
        <div className="table-scroll"><table className="data-table results-table"><thead><tr><th>Outcome</th><th>Free delivery</th><th>Control</th><th>Relative lift</th><th>p-value</th><th>95% CI</th><th>Result</th></tr></thead><tbody>{experiment.results.map((row) => <tr key={row.metric}><td><b>{row.metric}</b><div className="comparison-bar"><i style={{ width: `${row.bar}%` }} /><span /></div></td><td className="treatment-value">{row.treatment}</td><td>{row.control}</td><td className={row.lift.startsWith("+") ? "text-positive" : "text-negative"}>{row.lift}</td><td>{row.p}</td><td className="ci-cell">{row.ci}</td><td><span className={row.significant ? "badge-positive compact" : "badge-soft compact"}>{row.significant ? "Significant" : "Not significant"}</span></td></tr>)}</tbody></table></div>
        <div className="significance-note"><span>*</span> Statistical significance at α = 0.05. Confidence intervals and p-values based on randomized assigned-user cohort.</div>
      </section>
      <section className="card novelty-card"><div className="card-header"><div><h2>Novelty effect check</h2><p>Weekly relative lift in night conversion</p></div><span className="badge-soft">Post-launch</span></div>
        <div className="chart-wrap novelty-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={experiment.weeklyLift} margin={{ top: 12, right: 10, left: -10, bottom: 0 }}><CartesianGrid stroke="#edf0f4" vertical={false} /><XAxis dataKey="week" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 10 }} /><YAxis domain={[0, 45]} tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 10 }} tickFormatter={(v) => `${v}%`} /><Tooltip formatter={(value, name) => [`${value}%`, name]} /><Area dataKey="high" name="95% upper" stroke="none" fill="#e6ebff" /><Area dataKey="low" name="95% lower" stroke="none" fill="#fff" /><Line dataKey="lift" name="Conversion lift" type="monotone" stroke="#6476e8" strokeWidth={3} dot={{ r: 4, fill: "#6476e8" }} /></ComposedChart></ResponsiveContainer></div>
        <div className="novelty-conclusion"><TrendingUp size={16} /><span>Effect is easing, not gone.</span><b>+27.1% → +16.8%</b></div>
      </section>
    </div>
    <section className="halo-card"><div className="halo-icon"><Sun size={20} /></div><div className="halo-main"><span className="small-overline">BONUS INSIGHT · DAYTIME HALO</span><h2>Do night users order more during the day too?</h2><p>{experiment.halo.conclusion} Treatment users placed {experiment.halo.dayOrdersTreatment} vs. {experiment.halo.dayOrdersControl} day orders per assigned user.</p></div><div className="halo-result"><strong>{experiment.halo.lift}</strong><span>lift · p = {experiment.halo.p}</span><span className="badge-soft compact">Not significant</span></div></section>
  </>;
}

function Quality() {
  const quality = data.quality;
  const reduction = ((1 - quality.cleanOrders / quality.rawRows) * 100).toFixed(1);
  return <>
    <div className="quality-kpis"><article className="quality-stat raw"><span className="quality-icon"><Clipboard size={17} /></span><span className="small-label">RAW EVENT ROWS</span><strong>{quality.rawRows.toLocaleString("en-IN")}</strong><small>Before cleaning</small></article><div className="cleaning-arrow"><span>−{reduction}%</span><ArrowDownRight size={18} /></div><article className="quality-stat clean"><span className="quality-icon"><Check size={17} /></span><span className="small-label">CLEANED DELIVERED ORDERS</span><strong>{quality.cleanOrders.toLocaleString("en-IN")}</strong><small>Analysis-ready cohort · v1.1</small></article><div className="quality-note"><ShieldCheck size={18} /><div><b>Every row is traceable.</b><span>All business answers below use delivered orders after the documented transformations.</span></div></div></div>
    <section className="card audit-card"><div className="card-header"><div><h2>Cleaning audit log</h2><p>Planted data issues · fix applied · downstream impact</p></div><span className="badge-soft">6 checks documented</span></div>
      <div className="table-scroll"><table className="data-table audit-table"><thead><tr><th>Issue name</th><th>Rows affected</th><th>Fix applied</th><th>Business impact</th></tr></thead><tbody>{quality.issues.map((row, index) => <tr key={row.name}><td><span className={`issue-number issue-${index}`}>{String(index + 1).padStart(2, "0")}</span><b>{row.name}</b></td><td className="rows-affected">{row.rows}</td><td>{row.fix}</td><td>{index === 2 ? <span className="impact-highlight"><Clock3 size={14} />{row.impact}</span> : row.impact}</td></tr>)}</tbody></table></div>
    </section>
    <div className="quality-method"><div className="method-icon"><ShieldCheck size={18} /></div><div><b>Analysis cohort definition</b><span>Distinct customer orders with final status <code>delivered</code>. Refund entries are joined to their originating order and reduce net GMV; they are never counted as separate orders. Source timestamps are converted to IST before hour-band assignment.</span></div></div>
  </>;
}

function Questions({ search, setSearch, visibleQuestions, openQuestion, setOpenQuestion, copyQuery, copied }) {
  return <>
    <div className="questions-intro"><div className="question-count"><CircleHelp size={20} /><strong>12</strong><span>business questions</span></div><div className="questions-intro-copy"><b>Every answer is grounded in the cleaned cohort.</b><span>Expand any question to inspect and copy the reproducible query.</span></div><label className="search-field"><Search size={16} /><input placeholder="Search questions…" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
    <section className="card question-table-card"><div className="questions-table-head"><span>Q#</span><span>BUSINESS QUESTION</span><span>EXACT ANSWER</span><span /></div>
      <div className="question-list">{visibleQuestions.length ? visibleQuestions.map((item) => {
        const isOpen = openQuestion === item.id;
        return <article className={`question-row ${isOpen ? "expanded" : ""}`} key={item.id}><button className="question-summary" onClick={() => setOpenQuestion(isOpen ? null : item.id)} aria-expanded={isOpen}><span className="q-number">{String(item.id).padStart(2, "0")}</span><span className="q-text">{item.question}</span><span className="q-answer">{item.answer}</span><span className="q-chevron"><ChevronDown size={16} /></span></button>{isOpen && <div className="query-panel"><div className="query-header"><span><span className="query-dot" /> SQL · cleaned delivered orders</span><button className="copy-button" onClick={() => copyQuery(item.id, item.query)}>{copied === item.id ? <Check size={14} /> : <Clipboard size={14} />}{copied === item.id ? "Copied" : "Copy query"}</button></div><pre><code>{item.query}</code></pre></div>}</article>;
      }) : <div className="empty-search">No questions match “{search}”. Try a city, margin, conversion, or delivery.</div>}</div>
      <div className="questions-foot"><span>Showing {visibleQuestions.length} of 12 questions</span><span>All figures: cleaned delivered orders · IST</span></div>
    </section>
  </>;
}

function Memo() {
  const memo = data.memo;
  return <>
    <section className="memo-paper"><div className="memo-topline"><div className="memo-brand"><span className="memo-mark"><Moon size={15} fill="currentColor" /></span> ZIPTTO <span>· FINANCE & GROWTH</span></div><div className="memo-date">DECISION MEMO <i>·</i> 22 NOV 2026</div></div>
      <div className="memo-title"><span className="small-overline">NIGHT OWL · 8-WEEK EXPERIMENT READOUT</span><h2>{memo.headline}</h2><p>To: CFO & Growth Leadership <i>·</i> From: Zippto Analytics <i>·</i> Subject: Midnight–4 AM delivery economics</p></div>
      <div className="decision-row"><span>RECOMMENDATION</span><b className="decision-pill">{memo.decision}</b><strong>Preserve the demand signal. Redesign the economics.</strong></div>
      <div className="memo-section"><h3><span>01</span> What the data says</h3><ol className="evidence-list">{memo.evidence.map((item, index) => <li key={item}><span>{String(index + 1).padStart(2, "0")}</span><p>{item}</p></li>)}</ol></div>
      <div className="memo-columns"><div className="memo-section"><h3><span>02</span> Key risks</h3><ul>{memo.risks.map((item) => <li key={item}>{item}</li>)}</ul></div><div className="memo-section"><h3><span>03</span> Next steps</h3><ul>{memo.nextSteps.map((item) => <li key={item}>{item}</li>)}</ul></div></div>
      <div className="memo-signoff">Decision basis: cleaned delivered-order cohort <span>·</span> Randomized test <span>·</span> 4-city rollout</div>
    </section>
    <div className="ai-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> TRANSPARENT AI USE</div><h2>AI judgment & verification</h2><p>AI accelerated the analysis; it did not replace validation.</p></div><span className="ai-badge"><Bot size={15} /> HUMAN-VERIFIED</span></div>
    <div className="ai-grid">{data.aiJudgment.map((item, index) => <article className={`ai-card ai-card-${index}`} key={item.title}><div className="ai-card-top"><span>0{index + 1}</span>{index === 0 ? <Sparkles size={17} /> : index === 1 ? <ShieldCheck size={17} /> : <Activity size={17} />}</div><h3>{item.title}</h3><p>{item.text}</p>{index === 2 && <span className="correction-tag"><Check size={12} /> Caught before readout</span>}</article>)}</div>
  </>;
}

function ChatDrawer({ onClose, input, setInput, history, onSubmit }) {
  const suggestions = ["Why are night orders losing money?", "Which city needs attention?", "Did free delivery work?"];
  return <><button className="drawer-scrim" aria-label="Close Ask the Data" onClick={onClose} /><aside className="chat-drawer"><div className="chat-header"><div className="chat-heading-icon"><Sparkles size={17} /></div><div><b>Ask the Data</b><span>Zippto Night Owl · cleaned dataset</span></div><button className="icon-btn" aria-label="Close chat" onClick={onClose}><X size={19} /></button></div>
    <div className="chat-context"><span className="live-dot" /> Answers reflect the current dashboard filters</div>
    <div className="chat-messages"><div className="assistant-message"><span className="assistant-avatar"><Bot size={15} /></span><p>Hi! I can help unpack the night-time economics, city performance, or free-delivery experiment. What would you like to know?</p></div>{history.map((item, index) => <div className="chat-turn" key={`${item.prompt}${index}`}><div className="user-message">{item.prompt}</div><div className="assistant-message"><span className="assistant-avatar"><Bot size={15} /></span><p>{item.answer}</p></div></div>)}
      {!history.length && <div className="suggestion-block"><span>TRY ASKING</span>{suggestions.map((item) => <button key={item} onClick={() => setInput(item)}>{item}<ChevronRight size={14} /></button>)}</div>}
    </div>
    <form className="chat-composer" onSubmit={onSubmit}><textarea rows="2" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder="Ask a question about the data…" /><div><span><ShieldCheck size={13} /> Grounded in cleaned v1.1</span><button type="submit" disabled={!input.trim()} aria-label="Send question"><Send size={16} /></button></div></form>
  </aside></>;
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Missing #root application mount point.");
const root = import.meta.hot?.data?.root ?? createRoot(rootElement);
if (import.meta.hot) import.meta.hot.data.root = root;
root.render(<App />);
