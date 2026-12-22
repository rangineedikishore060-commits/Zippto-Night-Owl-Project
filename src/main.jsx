import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity, ArrowDownRight, ArrowUpRight, BadgeIndianRupee, Bot,
  CalendarDays, Check, ChevronDown, ChevronRight, CircleHelp, Clipboard,
  Clock3, Download, FileText, Filter, FlaskConical, Gauge, LayoutDashboard,
  Menu, Moon, PackageCheck, Search, Send, ShieldCheck, Sparkles, Sun,
  TrendingUp, Upload, Wallet, X,
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart,
  Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import data from "./data/zipptoData.json";
import { buildDashboardModel, parseOrderFile } from "./data/analytics.js";
import LiveOrderMap from "./LiveOrderMap.jsx";
import "leaflet/dist/leaflet.css";
import "./styles.css";

const pages = [
  { id: "overview", label: "Executive Overview", sub: "Dashboard", icon: LayoutDashboard },
  { id: "economics", label: "Unit Economics", icon: BadgeIndianRupee },
  { id: "experiment", label: "Experiment Readout", icon: FlaskConical },
  { id: "quality", label: "Data Quality Log", icon: ShieldCheck },
  { id: "questions", label: "The 12 Questions", icon: CircleHelp },
  { id: "memo", label: "CFO Memo & AI Judgment", icon: FileText },
];

const currency = (value, fraction = 0) => `${value < 0 ? "−" : ""}₹${Math.abs(Number(value) || 0).toLocaleString("en-IN", {
  maximumFractionDigits: fraction,
  minimumFractionDigits: fraction,
})}`;
const shortCurrency = (value) => `${value < 0 ? "−" : ""}₹${(Math.abs(value || 0) / 10000000).toFixed(2)} Cr`;
const percentage = (value, fraction = 1) => `${((value || 0) * 100).toFixed(fraction)}%`;
const formatCount = (value) => Math.round(value || 0).toLocaleString("en-IN");
const formatP = (value) => value < 0.001 ? "<0.001" : value.toFixed(3);

function buildWaterfall(summary) {
  const orders = summary.deliveredOrders;
  const perOrder = (amount) => orders ? amount / orders : 0;
  const gross = perOrder(summary.grossGmv);
  const discounts = perOrder(summary.discounts);
  const refunds = perOrder(summary.refundAmount);
  const netRevenue = gross - discounts - refunds;
  const steps = [
    { name: "GMV", value: gross, kind: "total" },
    { name: "Discounts & promos", value: -discounts, kind: "cost" },
    { name: "Refunds", value: -refunds, kind: "cost" },
    { name: "Net revenue", value: netRevenue, kind: "total" },
    { name: "Rider cost", value: -perOrder(summary.riderCost), kind: "cost" },
    { name: "Packaging cost", value: -perOrder(summary.packagingCost), kind: "cost" },
    { name: "Night store cost", value: -perOrder(summary.storeCost), kind: "cost" },
    { name: "Delivery subsidy", value: -perOrder(summary.deliveryFeeSubsidy), kind: "cost" },
    { name: "Contribution margin", value: summary.contributionPerOrder, kind: "final" },
  ];
  let running = 0;
  return steps.map((step) => {
    if (step.kind === "total") {
      running = step.value;
      return { ...step, base: 0, top: step.value };
    }
    if (step.kind === "final") return { ...step, base: 0, top: step.value };
    const base = step.value < 0 ? running + step.value : running;
    running += step.value;
    return { ...step, base, top: Math.abs(step.value) };
  });
}

function formatPeriod(weekStarts) {
  if (!weekStarts.length) return "No weeks selected";
  const sorted = [...weekStarts].sort();
  const format = (value) => new Date(`${value}T12:00:00Z`).toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
  });
  const end = new Date(`${sorted[sorted.length - 1]}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 6);
  return `${format(sorted[0])} – ${format(end.toISOString().slice(0, 10))}`;
}

function compareText(value, baseline, unit = "%") {
  if (!baseline && unit === "%") return "No day comparison";
  if (unit === "₹") {
    const difference = value - baseline;
    return `${difference >= 0 ? "+" : "−"}${currency(Math.abs(difference), 2)} vs. day`;
  }
  const difference = value - baseline;
  if (unit === "pp") return `${difference >= 0 ? "+" : "−"}${Math.abs(difference * 100).toFixed(1)} pp vs. day`;
  const lift = difference / Math.abs(baseline) * 100;
  return `${lift >= 0 ? "+" : "−"}${Math.abs(lift).toFixed(1)}% vs. day`;
}

function TooltipBox({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <strong>{label}</strong>
      {payload.map((item) => (
        <div key={item.dataKey} style={{ color: item.color }}>
          <span>{item.name}</span>
          <b>{item.dataKey === "netGmvCr" ? `₹${Number(item.value).toFixed(2)} Cr` : Number(item.value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</b>
        </div>
      ))}
    </div>
  );
}

function App() {
  const [page, setPage] = useState("overview");
  const [city, setCity] = useState("All cities");
  const [hour, setHour] = useState("All hours");
  const [weekMode, setWeekMode] = useState("all");
  const [dateFrom, setDateFrom] = useState(data.metadata.launchDate);
  const [dateTo, setDateTo] = useState(data.metadata.weeks[data.metadata.weeks.length - 1].start);
  const [group, setGroup] = useState("All groups");
  const [orderRows, setOrderRows] = useState(data.orders);
  const [uploadMessage, setUploadMessage] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState([]);
  const [questionSearch, setQuestionSearch] = useState("");
  const [openQuestion, setOpenQuestion] = useState(null);
  const [copied, setCopied] = useState(null);
  const [economyBand, setEconomyBand] = useState("Night");
  const [mapMode, setMapMode] = useState("markers");
  const fileInput = useRef(null);

  useEffect(() => {
    if (hour === "Night" || hour === "Day") setEconomyBand(hour);
  }, [hour]);

  const filters = useMemo(() => ({
    city,
    hour,
    group,
    weekMode,
    dateFrom,
    dateTo,
  }), [city, hour, group, weekMode, dateFrom, dateTo]);
  const model = useMemo(() => buildDashboardModel(orderRows, filters, data), [orderRows, filters]);
  const pageInfo = pages.find((item) => item.id === page);
  const periodOptions = [
    { value: "all", label: `All ${model.weeks.length} weeks` },
    { value: "post", label: `Post-launch · ${model.weeks.filter((item) => item >= data.metadata.launchDate).length} weeks` },
    { value: "pre", label: `Pre-launch · ${model.weeks.filter((item) => item < data.metadata.launchDate).length} weeks` },
    { value: "custom", label: "Custom date range" },
  ];

  const handleFile = (event) => {
    const [file] = event.target.files || [];
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => setUploadMessage(`Could not read ${file.name}.`);
    reader.onload = () => {
      try {
        const additions = parseOrderFile(String(reader.result || ""), file.name, data);
        setOrderRows((current) => [...current, ...additions]);
        setUploadMessage(`Appended ${formatCount(additions.length)} rows from ${file.name}.`);
      } catch (error) {
        setUploadMessage(error.message || "The selected file could not be imported.");
      } finally {
        event.target.value = "";
      }
    };
    reader.readAsText(file);
  };

  const resetFilters = () => {
    setCity("All cities");
    setHour("All hours");
    setWeekMode("all");
    setDateFrom(data.metadata.launchDate);
    setDateTo(data.metadata.weeks[data.metadata.weeks.length - 1].start);
    setGroup("All groups");
  };

  const copyQuery = async (id, query) => {
    try {
      await navigator.clipboard.writeText(query);
      setCopied(id);
      window.setTimeout(() => setCopied(null), 1500);
    } catch (error) {
      setUploadMessage(`Could not copy query: ${error.message}`);
    }
  };

  const visibleQuestions = model.questions.filter((item) => (
    `${item.id} ${item.question} ${item.answer}`.toLowerCase().includes(questionSearch.toLowerCase())
  ));

  const answerQuestion = (prompt) => {
    const lower = prompt.toLowerCase();
    if (/experiment|free|waiv|conversion/.test(lower)) {
      const conversion = model.experiment.results[0];
      const contribution = model.experiment.results[3];
      return `Free delivery changed night conversion by ${(conversion.lift * 100).toFixed(1)}% (p=${formatP(conversion.pValue)}). Contribution per assigned user changed by ${currency(contribution.lift, 2)} versus control for the selected cohort.`;
    }
    if (/mumbai|worst|city/.test(lower)) {
      const cityResult = model.worstCity;
      return cityResult
        ? `${cityResult.city} is the lowest-margin city in this view at ${currency(cityResult.night.contributionPerOrder, 2)} per night order, with ${percentage(cityResult.night.onTimeRate)} on-time delivery.`
        : "There are no delivered orders in the current filter selection.";
    }
    if (/margin|profit|profitable/.test(lower)) {
      return `Night contribution is ${currency(model.night.contributionPerOrder, 2)} per order across ${formatCount(model.night.deliveredOrders)} deliveries. Day contribution is ${currency(model.day.contributionPerOrder, 2)} per order.`;
    }
    return `The current view contains ${formatCount(model.total.deliveredOrders)} delivered orders and ${shortCurrency(model.total.netGmv)} in net GMV. Night contribution is ${currency(model.night.contributionPerOrder, 2)} per order.`;
  };

  const sendQuestion = (event) => {
    event.preventDefault();
    const prompt = chatInput.trim();
    if (!prompt) return;
    setChatHistory((history) => [...history, { prompt, answer: answerQuestion(prompt) }]);
    setChatInput("");
  };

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
          <div className="sidebar-insight"><div className="insight-icon"><Sparkles size={15} /></div><div><b>Night Owl readout</b><span>{formatCount(model.night.deliveredOrders)} night deliveries</span></div><span className="live-dot" /></div>
          <div className="sidebar-foot"><span className="avatar">Z</span><div><b>Zippto Analytics</b><span>Finance workspace</span></div><ChevronDown size={15} /></div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <button className="icon-btn mobile-menu" aria-label="Open menu" onClick={() => setMobileNav(true)}><Menu size={21} /></button>
          <div className="breadcrumb"><span>Analytics</span><ChevronRight size={14} /><b>{pageInfo?.label}</b></div>
          <div className="topbar-right">
            <span className="updated"><span className="live-dot" /> Data refreshed just now</span>
            <input ref={fileInput} className="visually-hidden" type="file" accept=".csv,.json" onChange={handleFile} />
            <button className="button-outline upload-trigger" onClick={() => fileInput.current?.click()}><Upload size={14} /> Upload / Append</button>
            <button className="icon-btn" title="Print or export dashboard" onClick={() => window.print()}><Download size={17} /></button>
            <div className="avatar top-avatar">Z</div>
          </div>
        </header>

        <div className="filterbar">
          <div className="filter-title"><Filter size={15} /><span>Filters</span></div>
          <FilterSelect label="City" value={city} onChange={setCity} options={["All cities", ...model.cities]} />
          <FilterSelect
            label="Hour band"
            value={hour}
            onChange={setHour}
            options={[
              { value: "All hours", label: "All hours" },
              { value: "Night", label: "Night · 00:00–04:00" },
              { value: "Day", label: "Day · 04:00–00:00" },
            ]}
          />
          <FilterSelect label="Period" value={weekMode} onChange={setWeekMode} options={periodOptions} />
          {weekMode === "custom" && (
            <div className="date-range-filters">
              <input aria-label="Start date" type="date" value={dateFrom} min={model.weeks[0]} max={model.weeks[model.weeks.length - 1]} onChange={(event) => setDateFrom(event.target.value)} />
              <span>to</span>
              <input aria-label="End date" type="date" value={dateTo} min={model.weeks[0]} max={model.weeks[model.weeks.length - 1]} onChange={(event) => setDateTo(event.target.value)} />
            </div>
          )}
          <FilterSelect
            label="Experiment"
            value={group}
            onChange={setGroup}
            options={[
              { value: "All groups", label: "All groups" },
              { value: "Treatment", label: "Free Delivery / Treatment" },
              { value: "Control", label: "Control" },
            ]}
          />
          <button className="filter-reset" onClick={resetFilters}>Reset</button>
        </div>
        {uploadMessage && <div className={`upload-status ${uploadMessage.startsWith("Appended") ? "success" : "error"}`} role="status">{uploadMessage}<button onClick={() => setUploadMessage("")} aria-label="Dismiss upload message"><X size={14} /></button></div>}

        <div className="content-area">
          <div className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> NIGHT OWL · LIVE ANALYTICS</div>
              <h1>{pageInfo?.label === "The 12 Questions" ? "The 12 Business Questions" : pageInfo?.label}</h1>
              <p>{page === "overview" ? "A clear-eyed view of late-night demand, delivery economics, and the free-delivery experiment." : pageDescriptions[page]}</p>
            </div>
            <div className="heading-actions"><span className="date-chip"><CalendarDays size={15} /> {formatPeriod(model.selectedWeeks)}</span><button className="button-outline" onClick={() => window.print()}><Download size={15} /> Export</button></div>
          </div>

          {page === "overview" && <Overview model={model} hour={hour} onCity={setCity} onAsk={() => setChatOpen(true)} mapMode={mapMode} setMapMode={setMapMode} />}
          {page === "economics" && <Economics model={model} economyBand={economyBand} setEconomyBand={setEconomyBand} setHour={setHour} cities={model.cities} city={city} setCity={setCity} />}
          {page === "experiment" && <Experiment experiment={model.experiment} />}
          {page === "quality" && <Quality quality={model.quality} />}
          {page === "questions" && <Questions search={questionSearch} setSearch={setQuestionSearch} visibleQuestions={visibleQuestions} totalQuestions={model.questions.length} openQuestion={openQuestion} setOpenQuestion={setOpenQuestion} copyQuery={copyQuery} copied={copied} />}
          {page === "memo" && <Memo memo={model.memo} judgment={data.aiJudgment} />}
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
  experiment: "Randomized holdout results from the current dataset and filter selection.",
  quality: "A transparent audit trail from raw events to the delivered-order analysis cohort.",
  questions: "Twelve business-critical answers, tied to reproducible queries on the cleaned delivered-order dataset.",
  memo: "A decision-ready recommendation with evidence, risks, next steps, and an honest AI audit.",
};

function FilterSelect({ label, value, onChange, options }) {
  return (
    <label className="filter-select">
      <span>{label}</span>
      <span className="select-wrap">
        <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label}>
          {options.map((option) => typeof option === "string"
            ? <option key={option} value={option}>{option}</option>
            : <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <ChevronDown size={14} />
      </span>
    </label>
  );
}

function Overview({ model, hour, onCity, onAsk, mapMode, setMapMode }) {
  const selectedSummary = model.total;
  const comparisonRows = [
    { label: "Delivered orders", value: formatCount(selectedSummary.deliveredOrders), delta: compareText(model.night.deliveredOrders, model.day.deliveredOrders), icon: PackageCheck, accent: "blue", trend: model.night.deliveredOrders >= model.day.deliveredOrders },
    { label: "Net GMV", value: shortCurrency(selectedSummary.netGmv), delta: "After discounts & refunds", icon: Wallet, accent: "violet", trend: true },
    { label: "Average order value", value: currency(selectedSummary.aov), delta: compareText(model.night.aov, model.day.aov), icon: BadgeIndianRupee, accent: "teal", trend: model.night.aov >= model.day.aov },
    { label: "Contribution / order", value: currency(selectedSummary.contributionPerOrder, 2), delta: compareText(model.night.contributionPerOrder, model.day.contributionPerOrder, "₹"), icon: Activity, accent: "coral", trend: model.night.contributionPerOrder >= model.day.contributionPerOrder },
    { label: "Night repeat rate", value: percentage(model.night.repeatRate), delta: `${formatCount(model.night.repeatCustomers)} repeat customers`, icon: TrendingUp, accent: "amber", trend: model.night.repeatRate > 0 },
    { label: "On-time delivery", value: percentage(selectedSummary.onTimeRate), delta: compareText(model.night.onTimeRate, model.day.onTimeRate, "pp"), icon: Gauge, accent: "green", trend: model.night.onTimeRate >= model.day.onTimeRate },
  ];
  const visibleCities = [...new Set(model.cityHours.map((item) => item.city))];
  const cityData = visibleCities.map((cityName) => {
    const night = model.cityHours.find((item) => item.city === cityName && item.hourBand === "Night");
    const day = model.cityHours.find((item) => item.city === cityName && item.hourBand === "Day");
    return { city: cityName, night: night?.deliveredOrders || 0, day: day?.deliveredOrders || 0 };
  });
  const serviceData = model.cityHours.map((item) => ({
    city: item.city,
    band: item.hourBand,
    label: `${item.city} · ${item.hourBand}`,
    onTime: item.onTimeRate * 100,
    refund: item.refundRate * 100,
  }));
  const launchLabel = data.metadata.weeks.find((week) => week.start === data.metadata.launchDate)?.label;
  const launchDateLabel = new Date(`${data.metadata.launchDate}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
  });
  const refundAxisMax = Math.ceil(Math.max(1, ...serviceData.map((item) => item.refund)) * 1.15);
  const forecast = model.forecast;
  const projectedChange = forecast.length > 1 && forecast[0].forecast
    ? (forecast[forecast.length - 1].forecast / forecast[0].forecast - 1) * 100
    : 0;

  return (
    <>
      <div className="kpi-grid">
        {comparisonRows.map((item) => (
          <KpiCard key={item.label} {...item} />
        ))}
      </div>
      <div className={`insight-banner ${model.night.contributionPerOrder >= 0 ? "positive-banner" : ""}`}>
        <div className="banner-icon"><Moon size={18} /></div>
        <div>
          <b>Are night orders margin-positive? {model.night.contributionPerOrder >= 0 ? "Yes." : "No."}</b>
          <span>Night contribution averages {currency(model.night.contributionPerOrder, 2)} per order. Free delivery conversion lift is {(model.experiment.results[0].lift * 100).toFixed(1)}%.</span>
        </div>
        <button onClick={onAsk}>Ask the data <ChevronRight size={15} /></button>
      </div>

      <div className="charts-grid overview-charts">
        <section className="card trend-card">
          <div className="card-header">
            <div><h2>Weekly demand & net GMV</h2><p>Delivered orders and net GMV across the selected period</p></div>
            <div className="chart-legend"><span><i className="legend-dot orders-dot" /> Orders</span><span><i className="legend-dot gmv-dot" /> Net GMV</span></div>
          </div>
          <div className="chart-wrap trend-chart">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={model.weekly.map((item) => ({ ...item, netGmvCr: item.netGmv / 10000000 }))} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#edf0f4" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 11 }} />
                <YAxis yAxisId="orders" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 11 }} tickFormatter={(value) => `${(value / 1000).toFixed(1)}k`} />
                <YAxis yAxisId="gmv" orientation="right" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 11 }} tickFormatter={(value) => `₹${value.toFixed(1)}Cr`} />
                <Tooltip content={<TooltipBox />} />
                {launchLabel && model.weekly.some((item) => item.label === launchLabel) && <ReferenceLine x={launchLabel} yAxisId="orders" stroke="#f59e0b" strokeDasharray="4 4" label={{ value: `Launch · ${launchDateLabel}`, fill: "#bd7912", fontSize: 9, position: "insideTopLeft" }} />}
                <Area yAxisId="orders" type="monotone" dataKey="deliveredOrders" name="Orders" stroke="#5d73e8" fill="#e9edff" strokeWidth={2.5} />
                <Line yAxisId="gmv" type="monotone" dataKey="netGmvCr" name="Net GMV" stroke="#27a987" strokeWidth={2.5} dot={{ r: 3, fill: "#27a987", strokeWidth: 0 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-footnote"><span><i className="legend-dot orders-dot" /> Order volume</span><span><i className="legend-dot gmv-dot" /> Net GMV (₹ Cr)</span><span>{model.weekly.length} selected weeks</span></div>
        </section>

        <section className="card city-orders-card">
          <div className="card-header"><div><h2>Orders by city</h2><p>Night vs. day delivered orders</p></div><span className="badge-soft">Click a city to filter</span></div>
          <div className="chart-wrap city-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cityData} layout="vertical" margin={{ top: 4, right: 20, left: 4, bottom: 0 }}>
                <CartesianGrid stroke="#edf0f4" horizontal={false} />
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="city" width={80} tickLine={false} axisLine={false} tick={{ fill: "#697589", fontSize: 11 }} />
                <Tooltip content={<TooltipBox />} />
                <Bar dataKey="night" name="Night orders" stackId="a" fill="#7586ef" onClick={(entry) => onCity(entry.city)} cursor="pointer" />
                <Bar dataKey="day" name="Day orders" stackId="a" fill="#dfe4f2" radius={[0, 5, 5, 0]} onClick={(entry) => onCity(entry.city)} cursor="pointer" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-legend bottom-legend"><span><i className="legend-dot night-dot" /> Night (00–04)</span><span><i className="legend-dot day-dot" /> Day</span></div>
        </section>
      </div>

      <div className="charts-grid lower-charts">
        <section className="card service-card">
          <div className="card-header"><div><h2>Service quality by city & hour</h2><p>On-time delivery vs. refund rate</p></div><span className="badge-soft">{hour === "All hours" ? "Night & day" : hour}</span></div>
          <div className="chart-wrap service-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={serviceData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#edf0f4" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 8 }} angle={-20} textAnchor="end" height={42} interval={0} />
                <YAxis yAxisId="onTime" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 8 }} tickFormatter={(value) => `${value}%`} />
                <YAxis yAxisId="refund" orientation="right" domain={[0, refundAxisMax]} tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 8 }} tickFormatter={(value) => `${value.toFixed(0)}%`} />
                <Tooltip formatter={(value, name) => [`${Number(value).toFixed(1)}%`, name]} />
                <Bar yAxisId="onTime" dataKey="onTime" name="On-time" fill="#35ad91" radius={[3, 3, 0, 0]} maxBarSize={24} />
                <Bar yAxisId="refund" dataKey="refund" name="Refund rate" fill="#e69a72" radius={[3, 3, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="service-legend"><span><i className="legend-dot" style={{ background: "#35ad91" }} /> On-time %</span><span><i className="legend-dot" style={{ background: "#e69a72" }} /> Refund rate</span></div>
          <div className="table-scroll"><table className="data-table service-table"><thead><tr><th>City · band</th><th>On-time</th><th>Refund rate</th><th>Service health</th></tr></thead><tbody>{serviceData.map((item) => {
            const belowSelectedAverage = item.onTime / 100 < selectedSummary.onTimeRate;
            const aboveSelectedRefund = item.refund / 100 > selectedSummary.refundRate;
            return <tr key={`${item.city}${item.band}`}><td><span className={`band-pill ${item.band.toLowerCase()}`}>{item.band}</span><b>{item.city}</b></td><td className={belowSelectedAverage ? "text-negative" : ""}>{item.onTime.toFixed(1)}%</td><td className={aboveSelectedRefund ? "text-negative" : ""}>{item.refund.toFixed(1)}%</td><td><div className="mini-progress"><i className={belowSelectedAverage ? "bad" : ""} style={{ width: `${item.onTime}%` }} /></div></td></tr>;
          })}</tbody></table></div>
        </section>
        <ForecastCard forecast={model.forecast} projectedChange={projectedChange} />
      </div>
      <LiveOrderMap markers={model.mapMarkers} mode={mapMode} onModeChange={setMapMode} />
    </>
  );
}

function KpiCard({ label, value, icon: Icon, accent, delta, trend }) {
  const positive = trend === true;
  const negative = trend === false;
  return (
    <article className="kpi-card">
      <div className="kpi-top"><span>{label}</span><span className={`kpi-icon ${accent}`}><Icon size={17} /></span></div>
      <div className="kpi-value">{value}</div>
      <div className={`kpi-delta ${positive ? "positive" : negative ? "negative" : "neutral"}`}>
        {positive ? <ArrowUpRight size={14} /> : negative ? <ArrowDownRight size={14} /> : <span className="delta-bullet" />}
        <span>{delta}</span>
      </div>
    </article>
  );
}

function ForecastCard({ forecast, projectedChange }) {
  return (
    <section className="card forecast-card">
      <div className="card-header"><div><div className="small-overline"><Sparkles size={12} /> BONUS INSIGHT</div><h2>4-week night demand forecast</h2><p>Trend-based estimate · 95% prediction band</p></div><span className="forecast-tag">FORECAST</span></div>
      <div className="chart-wrap forecast-chart">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={forecast} margin={{ top: 8, right: 4, left: -22, bottom: 0 }}>
            <CartesianGrid stroke="#edf0f4" vertical={false} />
            <XAxis dataKey="week" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 10 }} />
            <YAxis tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 10 }} tickFormatter={(value) => `${(value / 1000).toFixed(1)}k`} />
            <Tooltip content={<TooltipBox />} />
            <Area dataKey="high" name="95% upper" stroke="none" fill="#d8f1e9" />
            <Area dataKey="low" name="95% lower" stroke="none" fill="#fff" />
            <Line dataKey="forecast" name="Forecast" type="monotone" stroke="#199d7b" strokeDasharray="5 5" strokeWidth={2.5} dot={{ r: 3, fill: "#199d7b" }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="forecast-summary"><span><b>{projectedChange >= 0 ? "+" : ""}{projectedChange.toFixed(1)}%</b> from first to fourth forecast week</span><span>Recent night-order trend</span></div>
    </section>
  );
}

function Economics({ model, economyBand, setEconomyBand, setHour, cities, city, setCity }) {
  const bandSummary = economyBand === "Night" ? model.night : model.day;
  const citySummary = city === "All cities" ? bandSummary : model.cityEconomics.find((item) => item.city === city)?.[economyBand.toLowerCase()] || bandSummary;
  const waterfall = buildWaterfall(citySummary);
  const worstCell = model.cityEconomics.flatMap((item) => ["night", "day"].map((band) => ({
    city: item.city,
    band,
    margin: item[band].contributionPerOrder,
  }))).sort((a, b) => a.margin - b.margin)[0];
  const revenuePerOrder = citySummary.deliveredOrders ? (citySummary.grossGmv - citySummary.discounts - citySummary.refundAmount) / citySummary.deliveredOrders : 0;
  const costPerOrder = revenuePerOrder - citySummary.contributionPerOrder;
  const storeCostPerOrder = citySummary.deliveredOrders ? citySummary.storeCost / citySummary.deliveredOrders : 0;
  const revenueRatio = costPerOrder > 0 ? Math.max(0, Math.min(100, revenuePerOrder / costPerOrder * 100)) : 100;

  return (
    <>
      <div className={`economy-callout ${citySummary.contributionPerOrder >= 0 ? "economy-positive" : ""}`}>
        <span className="callout-status"><ArrowDownRight size={18} /></span>
        <div><b>Are {economyBand.toLowerCase()} orders margin-positive? <em>{citySummary.contributionPerOrder >= 0 ? "Yes." : "No."}</em></b><span>{economyBand} contribution averages <strong>{currency(citySummary.contributionPerOrder, 2)} per delivered order</strong> for {city}, including fixed store cost.</span></div>
        <span className="loss-badge">{currency(citySummary.contributionPerOrder, 2)} / order</span>
      </div>
      <div className="charts-grid economics-grid">
        <section className="card waterfall-card">
          <div className="card-header"><div><h2>Contribution margin build-up</h2><p>Exact per-order economics · ₹ / delivered order</p></div><div className="segmented"><button className={economyBand === "Night" ? "selected" : ""} onClick={() => { setEconomyBand("Night"); setHour("Night"); }}><Moon size={13} /> Night</button><button className={economyBand === "Day" ? "selected" : ""} onClick={() => { setEconomyBand("Day"); setHour("Day"); }}><Sun size={13} /> Day</button></div></div>
          <div className="chart-wrap waterfall-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={waterfall} margin={{ top: 16, right: 12, left: 8, bottom: 48 }}>
                <CartesianGrid stroke="#edf0f4" vertical={false} />
                <XAxis dataKey="name" interval={0} angle={-24} textAnchor="end" height={70} tickLine={false} axisLine={false} tick={{ fill: "#788397", fontSize: 9 }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 10 }} tickFormatter={(value) => currency(value)} />
                <Tooltip formatter={(value, name, props) => [currency(props.payload.value, 2), props.payload.name]} />
                <ReferenceLine y={0} stroke="#b9c1cf" />
                <Bar dataKey="base" stackId="bar" fill="transparent" isAnimationActive={false} />
                <Bar dataKey="top" stackId="bar" radius={[4, 4, 0, 0]} isAnimationActive={false}>{waterfall.map((item) => <Cell key={item.name} fill={item.kind === "total" ? "#6375e8" : item.kind === "final" ? "#e27367" : "#e39c4b"} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="waterfall-foot"><span><i className="legend-dot" style={{ background: "#6375e8" }} /> Revenue</span><span><i className="legend-dot" style={{ background: "#e39c4b" }} /> Costs</span><span><i className="legend-dot" style={{ background: "#e27367" }} /> Contribution</span></div>
        </section>
        <section className="card allocation-card">
          <div className="card-header"><div><h2>Operating cost allocation</h2><p>Fixed costs remain visible when volume is low</p></div><span className="badge-soft">Selected period</span></div>
          <div className="allocation-amount">{currency(-storeCostPerOrder, 2)} <span>/ order store cost</span></div>
          <p className="allocation-copy">Store cost is allocated over <b>all scheduled store-nights</b>, including store-nights with zero orders. The full waterfall also includes discounts, refunds, packaging, rider cost, and delivery subsidy.</p>
          <div className="allocation-visual"><div className="allocation-row"><span>Net revenue</span><b>{currency(revenuePerOrder, 2)}</b></div><div className="allocation-row"><span>All-in operating costs</span><b className="text-negative">{currency(-costPerOrder, 2)}</b></div><div className="allocation-meter"><i style={{ width: `${revenueRatio}%` }} /><span style={{ left: `${revenueRatio}%` }} /></div><div className="allocation-note"><span>Revenue</span><span>Cost base</span></div></div>
          <label className="city-select-label">Drill down by city <span className="select-wrap"><select value={city} onChange={(event) => setCity(event.target.value)}><option>All cities</option>{cities.map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={14} /></span></label>
        </section>
      </div>
      <section className="card heatmap-card">
        <div className="card-header"><div><h2>Contribution margin by city × hour band</h2><p>₹ per delivered order · lower is worse</p></div>{worstCell && <span className="badge-negative"><span /> Most negative: {worstCell.city} · {worstCell.band}</span>}</div>
        <div className="heatmap-wrap"><table className="heatmap-table"><thead><tr><th>City</th><th>Night · 00:00–04:00</th><th>Day · 04:00–00:00</th><th>Night vs. day gap</th></tr></thead><tbody>{model.cityEconomics.map((item) => {
          const nightMargin = item.night.contributionPerOrder;
          const dayMargin = item.day.contributionPerOrder;
          return <tr key={item.city}><th>{item.city}</th><td className={`heat-cell ${worstCell?.city === item.city && worstCell.band === "night" ? "critical" : nightMargin < 0 ? "loss" : "day-loss"}`}><b>{currency(nightMargin, 2)}</b>{worstCell?.city === item.city && worstCell.band === "night" && <span>Lowest margin</span>}</td><td className={`heat-cell ${worstCell?.city === item.city && worstCell.band === "day" ? "critical" : dayMargin < 0 ? "day-loss" : "loss"}`}><b>{currency(dayMargin, 2)}</b>{worstCell?.city === item.city && worstCell.band === "day" && <span>Lowest margin</span>}</td><td className="gap-cell">{currency(nightMargin - dayMargin, 2)}</td></tr>;
        })}</tbody></table></div>
      </section>
      <div className="footnote-line">Store-cost allocations include scheduled store-nights with zero orders; amounts are recalculated from the filtered order data.</div>
    </>
  );
}

function Experiment({ experiment }) {
  const treatmentShare = experiment.treatmentShare;
  const treatmentWidth = `${treatmentShare * 100}%`;
  const baselineBalanced = experiment.baseline.every((row) => row.pValue >= 0.05);
  const firstLift = experiment.weeklyLift[0]?.lift || 0;
  const lastLift = experiment.weeklyLift[experiment.weeklyLift.length - 1]?.lift || 0;
  const maxLift = Math.max(1, ...experiment.weeklyLift.flatMap((item) => [item.high, item.low, Math.abs(item.lift)]));
  const dayLift = experiment.halo.controlRate ? experiment.halo.difference / experiment.halo.controlRate : 0;

  return (
    <>
      <section className="card random-card">
        <div className="card-header"><div><h2>Randomization check</h2><p>Assigned users, sample-ratio mismatch, and pre-launch balance</p></div><span className={experiment.srmPValue >= 0.05 ? "badge-positive" : "badge-negative"}>{experiment.srmPValue >= 0.05 ? <Check size={13} /> : <Clock3 size={13} />}{experiment.srmPValue >= 0.05 ? " No sample-ratio mismatch" : " Review allocation"}</span></div>
        <div className="random-summary">
          <div className="split-total"><span className="small-label">ASSIGNED USERS</span><strong>{formatCount(experiment.assignedUsers)}</strong><span>Post-launch randomized cohort</span></div>
          <div className="split-visual"><div className="split-bar"><i style={{ width: treatmentWidth }} /><i /></div><div className="split-labels"><span><i className="legend-dot treatment-dot" /> Free Delivery <b>{formatCount(experiment.treatmentUsers)} · {percentage(treatmentShare, 2)}</b></span><span><i className="legend-dot control-dot" /> Control <b>{formatCount(experiment.controlUsers)} · {percentage(1 - treatmentShare, 2)}</b></span></div></div>
          <div className="srm-box"><span>SRM test p-value</span><b>{formatP(experiment.srmPValue)}</b><small>{experiment.srmPValue >= 0.05 ? "Allocation within expected range" : "Potential sample-ratio mismatch"}</small></div>
        </div>
        <div className="baseline-wrap"><div className="small-label">PRE-LAUNCH BASELINE BALANCE</div><table className="data-table"><thead><tr><th>Metric</th><th>Free delivery</th><th>Control</th><th>p-value</th><th>Balance</th></tr></thead><tbody>{experiment.baseline.map((row) => <tr key={row.metric}><td>{row.metric}</td><td>{row.metric.includes("New users") ? percentage(row.treatment) : row.treatment.toFixed(2)}</td><td>{row.metric.includes("New users") ? percentage(row.control) : row.control.toFixed(2)}</td><td>{formatP(row.pValue)}</td><td><span className={row.pValue >= 0.05 ? "badge-positive compact" : "badge-negative"}>{row.pValue >= 0.05 ? "Balanced" : "Imbalanced"}</span></td></tr>)}</tbody></table><span className="badge-soft compact">{baselineBalanced ? "Baseline measures balanced" : "Baseline imbalance detected"}</span></div>
      </section>
      <div className="footnote-line">The randomized readout always compares both groups on night outcomes. City and period filters apply; hour-band and experiment-group filters do not remove either test arm.</div>
      <div className="charts-grid experiment-grid">
        <section className="card results-card">
          <div className="card-header"><div><h2>Free delivery vs. control</h2><p>Intent-to-treat · assigned-user denominator</p></div><span className="badge-soft">Selected post-launch weeks</span></div>
          <div className="table-scroll"><table className="data-table results-table"><thead><tr><th>Outcome</th><th>Free delivery</th><th>Control</th><th>Lift / difference</th><th>p-value</th><th>95% CI</th><th>Result</th></tr></thead><tbody>{experiment.results.map((row) => {
            const isRate = row.metric.includes("conversion");
            const isFrequency = row.metric.includes("orders /");
            const display = (value) => isRate ? percentage(value) : isFrequency ? value.toFixed(3) : currency(value, 2);
            const liftLabel = row.metric.includes("Contribution")
              ? currency(row.lift, 2)
              : `${row.lift >= 0 ? "+" : "−"}${Math.abs(row.lift * 100).toFixed(1)}%`;
            const ciLabel = row.confidenceInterval.map((value) => row.metric.includes("Contribution")
              ? currency(value, 2)
              : `${(value * 100).toFixed(1)}%`).join(" to ");
            const maxMagnitude = Math.max(1, Math.abs(row.treatment), Math.abs(row.control));
            const barWidth = `${Math.max(4, Math.abs(row.treatment) / maxMagnitude * 100)}%`;
            return <tr key={row.metric}><td><b>{row.metric}</b><div className="comparison-bar"><i style={{ width: barWidth }} /><span /></div></td><td className="treatment-value">{display(row.treatment)}</td><td>{display(row.control)}</td><td className={row.lift >= 0 ? "text-positive" : "text-negative"}>{liftLabel}</td><td>{formatP(row.pValue)}</td><td className="ci-cell">{ciLabel}</td><td><span className={row.significant ? "badge-positive compact" : "badge-soft compact"}>{row.significant ? "Significant" : "Not significant"}</span></td></tr>;
          })}</tbody></table></div>
          <div className="significance-note"><span>*</span> Statistical significance is calculated from the selected cohort at α = 0.05; confidence intervals update with the data.</div>
        </section>
        <section className="card novelty-card">
          <div className="card-header"><div><h2>Novelty effect check</h2><p>Weekly relative lift in night conversion</p></div><span className="badge-soft">Post-launch</span></div>
          <div className="chart-wrap novelty-chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={experiment.weeklyLift} margin={{ top: 12, right: 10, left: -10, bottom: 0 }}><CartesianGrid stroke="#edf0f4" vertical={false} /><XAxis dataKey="week" tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 10 }} /><YAxis domain={[-maxLift, maxLift]} tickLine={false} axisLine={false} tick={{ fill: "#8791a3", fontSize: 10 }} tickFormatter={(value) => `${value.toFixed(0)}%`} /><Tooltip formatter={(value, name) => [`${Number(value).toFixed(1)}%`, name]} /><Area dataKey="high" name="95% upper" stroke="none" fill="#e6ebff" /><Area dataKey="low" name="95% lower" stroke="none" fill="#fff" /><Line dataKey="lift" name="Conversion lift" type="monotone" stroke="#6476e8" strokeWidth={3} dot={{ r: 4, fill: "#6476e8" }} /></ComposedChart></ResponsiveContainer></div>
          <div className="novelty-conclusion"><TrendingUp size={16} /><span>{lastLift < firstLift ? "Lift eased" : "Lift held or improved"} over the selected weeks.</span><b>{firstLift.toFixed(1)}% → {lastLift.toFixed(1)}%</b></div>
        </section>
      </div>
      <section className="halo-card"><div className="halo-icon"><Sun size={20} /></div><div className="halo-main"><span className="small-overline">BONUS INSIGHT · DAYTIME HALO</span><h2>Do night users order more during the day too?</h2><p>Treatment users placed {experiment.halo.treatmentDayOrdersPerUser.toFixed(3)} vs. {experiment.halo.controlDayOrdersPerUser.toFixed(3)} day orders per assigned user.</p></div><div className="halo-result"><strong>{dayLift >= 0 ? "+" : "−"}{Math.abs(dayLift * 100).toFixed(1)}%</strong><span>lift · p = {formatP(experiment.halo.pValue)}</span><span className="badge-soft compact">{experiment.halo.pValue < 0.05 ? "Significant" : "Not significant"}</span></div></section>
    </>
  );
}

function Quality({ quality }) {
  const reduction = quality.rawRows ? quality.removedRows / quality.rawRows * 100 : 0;
  return (
    <>
      <div className="quality-kpis">
        <article className="quality-stat raw"><span className="quality-icon"><Clipboard size={17} /></span><span className="small-label">RAW EVENT ROWS</span><strong>{formatCount(quality.rawRows)}</strong><small>Before cleaning</small></article>
        <div className="cleaning-arrow"><span>−{reduction.toFixed(1)}%</span><ArrowDownRight size={18} /></div>
        <article className="quality-stat clean"><span className="quality-icon"><Check size={17} /></span><span className="small-label">CLEANED DELIVERED ORDERS</span><strong>{formatCount(quality.cleanedRows)}</strong><small>Analysis-ready cohort</small></article>
        <div className="quality-note"><ShieldCheck size={18} /><div><b>Every row is traceable.</b><span>All analysis metrics recalculate from the imported order data.</span></div></div>
      </div>
      <section className="card audit-card"><div className="card-header"><div><h2>Cleaning audit log</h2><p>Issue counts are recalculated from the current data</p></div><span className="badge-soft">{quality.issues.length} checks documented</span></div>
        <div className="table-scroll"><table className="data-table audit-table"><thead><tr><th>Issue name</th><th>Rows affected</th><th>Fix applied</th><th>Business impact</th></tr></thead><tbody>{quality.issues.map((row, index) => <tr key={row.name}><td><span className={`issue-number issue-${index}`}>{String(index + 1).padStart(2, "0")}</span><b>{row.name}</b></td><td className="rows-affected">{formatCount(row.rowsAffected)}</td><td>{row.fix}</td><td>{index === 2 ? <span className="impact-highlight"><Clock3 size={14} />{row.impact}</span> : row.impact}</td></tr>)}</tbody></table></div>
      </section>
      <div className="quality-method"><div className="method-icon"><ShieldCheck size={18} /></div><div><b>Analysis cohort definition</b><span>Delivered orders are the primary cohort. Refunds reduce net GMV without becoming additional delivered orders; timestamps are converted to IST before assigning the 00:00–04:00 night window.</span></div></div>
    </>
  );
}

function Questions({ search, setSearch, visibleQuestions, totalQuestions, openQuestion, setOpenQuestion, copyQuery, copied }) {
  return (
    <>
      <div className="questions-intro"><div className="question-count"><CircleHelp size={20} /><strong>{totalQuestions}</strong><span>business questions</span></div><div className="questions-intro-copy"><b>Every answer is grounded in the cleaned cohort.</b><span>Expand any question to inspect and copy the reproducible query.</span></div><label className="search-field"><Search size={16} /><input placeholder="Search questions…" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
      <section className="card question-table-card"><div className="questions-table-head"><span>Q#</span><span>BUSINESS QUESTION</span><span>EXACT ANSWER</span><span /></div>
        <div className="question-list">{visibleQuestions.length ? visibleQuestions.map((item) => {
          const isOpen = openQuestion === item.id;
          return <article className={`question-row ${isOpen ? "expanded" : ""}`} key={item.id}><button className="question-summary" onClick={() => setOpenQuestion(isOpen ? null : item.id)} aria-expanded={isOpen}><span className="q-number">{String(item.id).padStart(2, "0")}</span><span className="q-text">{item.question}</span><span className="q-answer">{item.answer}</span><span className="q-chevron"><ChevronDown size={16} /></span></button>{isOpen && <div className="query-panel"><div className="query-header"><span><span className="query-dot" /> SQL · cleaned delivered orders</span><button className="copy-button" onClick={() => copyQuery(item.id, item.query)}>{copied === item.id ? <Check size={14} /> : <Clipboard size={14} />}{copied === item.id ? "Copied" : "Copy query"}</button></div><pre><code>{item.query}</code></pre></div>}</article>;
        }) : <div className="empty-search">No questions match “{search}”. Try a city, margin, conversion, or delivery.</div>}</div>
        <div className="questions-foot"><span>Showing {visibleQuestions.length} of {totalQuestions} questions</span><span>All figures: cleaned delivered orders · IST</span></div>
      </section>
    </>
  );
}

function Memo({ memo, judgment }) {
  return (
    <>
      <section className="memo-paper"><div className="memo-topline"><div className="memo-brand"><span className="memo-mark"><Moon size={15} fill="currentColor" /></span> ZIPTTO <span>· FINANCE & GROWTH</span></div><div className="memo-date">DECISION MEMO <i>·</i> {new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase()}</div></div>
        <div className="memo-title"><span className="small-overline">NIGHT OWL · LIVE DATA READOUT</span><h2>{memo.headline}</h2><p>To: CFO & Growth Leadership <i>·</i> From: Zippto Analytics <i>·</i> Subject: Midnight–4 AM delivery economics</p></div>
        <div className="decision-row"><span>RECOMMENDATION</span><b className="decision-pill">{memo.decision}</b><strong>Preserve the demand signal. Redesign the economics.</strong></div>
        <div className="memo-section"><h3><span>01</span> What the data says</h3><ol className="evidence-list">{memo.evidence.map((item, index) => <li key={item}><span>{String(index + 1).padStart(2, "0")}</span><p>{item}</p></li>)}</ol></div>
        <div className="memo-columns"><div className="memo-section"><h3><span>02</span> Key risks</h3><ul>{memo.risks.map((item) => <li key={item}>{item}</li>)}</ul></div><div className="memo-section"><h3><span>03</span> Next steps</h3><ul>{memo.nextSteps.map((item) => <li key={item}>{item}</li>)}</ul></div></div>
        <div className="memo-signoff">Decision basis: cleaned delivered-order cohort <span>·</span> Randomized test <span>·</span> {memo.evidence.length} evidence points</div>
      </section>
      <div className="ai-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> TRANSPARENT AI USE</div><h2>AI judgment & verification</h2><p>AI accelerated the analysis; it did not replace validation.</p></div><span className="ai-badge"><Bot size={15} /> HUMAN-VERIFIED</span></div>
      <div className="ai-grid">{judgment.map((item, index) => <article className={`ai-card ai-card-${index}`} key={item.title}><div className="ai-card-top"><span>{String(index + 1).padStart(2, "0")}</span>{index === 0 ? <Sparkles size={17} /> : index === 1 ? <ShieldCheck size={17} /> : <Activity size={17} />}</div><h3>{item.title}</h3><p>{item.text}</p>{index === 2 && <span className="correction-tag"><Check size={12} /> Caught before readout</span>}</article>)}</div>
    </>
  );
}

function ChatDrawer({ onClose, input, setInput, history, onSubmit }) {
  const suggestions = ["Why are night orders losing money?", "Which city needs attention?", "Did free delivery work?"];
  return <><button className="drawer-scrim" aria-label="Close Ask the Data" onClick={onClose} /><aside className="chat-drawer"><div className="chat-header"><div className="chat-heading-icon"><Sparkles size={17} /></div><div><b>Ask the Data</b><span>Answers from the current filtered dataset</span></div><button className="icon-btn" aria-label="Close chat" onClick={onClose}><X size={19} /></button></div>
    <div className="chat-context"><span className="live-dot" /> Answers recalculate with dashboard filters</div>
    <div className="chat-messages"><div className="assistant-message"><span className="assistant-avatar"><Bot size={15} /></span><p>Ask about profitability, city performance, or the randomized free-delivery experiment.</p></div>{history.map((item, index) => <div className="chat-turn" key={`${item.prompt}${index}`}><div className="user-message">{item.prompt}</div><div className="assistant-message"><span className="assistant-avatar"><Bot size={15} /></span><p>{item.answer}</p></div></div>)}
      {!history.length && <div className="suggestion-block"><span>TRY ASKING</span>{suggestions.map((item) => <button key={item} onClick={() => setInput(item)}>{item}<ChevronRight size={14} /></button>)}</div>}
    </div>
    <form className="chat-composer" onSubmit={onSubmit}><textarea rows="2" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder="Ask a question about the data…" /><div><span><ShieldCheck size={13} /> Grounded in current data</span><button type="submit" disabled={!input.trim()} aria-label="Send question"><Send size={16} /></button></div></form>
  </aside></>;
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Missing #root application mount point.");
const root = import.meta.hot?.data?.root ?? createRoot(rootElement);
if (import.meta.hot) import.meta.hot.data.root = root;
root.render(<App />);
