#!/usr/bin/env python3
"""Build the Zippto Night Owl Markdown, printable HTML, and PDF report."""

from __future__ import annotations

import html
import json
import re
import sqlite3
import subprocess
import sys
from datetime import date, timedelta
from pathlib import Path

try:
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_LEFT
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import (
        HRFlowable,
        KeepTogether,
        PageBreak,
        Paragraph,
        SimpleDocTemplate,
        Spacer,
        Table,
        TableStyle,
    )
except ImportError as error:
    raise SystemExit(
        "ReportLab is required. Install it with "
        "`python -m pip install -r scripts/requirements-report.txt`."
    ) from error


ROOT = Path(__file__).resolve().parents[1]
DATA_PATH = ROOT / "src" / "data" / "zipptoData.json"
DOCS = ROOT / "docs"
MARKDOWN_PATH = DOCS / "Zippto_Night_Owl_Report.md"
HTML_PATH = DOCS / "Zippto_Night_Owl_Report.html"
PDF_PATH = DOCS / "Zippto_Night_Owl_Report.pdf"
NAVY = colors.HexColor("#14243A")
INK = colors.HexColor("#26364A")
SLATE = colors.HexColor("#64748B")
LINE = colors.HexColor("#D9E1EA")
PALE = colors.HexColor("#F3F6FA")
GREEN = colors.HexColor("#13795B")
RED = colors.HexColor("#C44F47")
AMBER = colors.HexColor("#A96A12")
BLUE = colors.HexColor("#4C63D2")

NODE_MODEL = r"""
import { readFileSync } from "node:fs";
import { buildDashboardModel } from "./src/data/analytics.js";
const data = JSON.parse(readFileSync("./src/data/zipptoData.json", "utf8"));
const filters = { city: "All cities", hour: "All hours", group: "All groups", weekMode: "all", dateFrom: "", dateTo: "" };
const all = buildDashboardModel(data.orders, filters, data);
const post = buildDashboardModel(data.orders, { ...filters, weekMode: "post" }, data);
console.log(JSON.stringify({
  metadata: data.metadata,
  auditIssues: data.auditIssues,
  questions: data.questions,
  aiJudgment: data.aiJudgment,
  sourceRowsInDataset: data.orders.length,
  all,
  post
}));
"""


def load_report_data() -> dict:
    completed = subprocess.run(
        ["node", "--input-type=module"],
        input=NODE_MODEL,
        text=True,
        capture_output=True,
        cwd=ROOT,
        check=False,
        encoding="utf-8",
    )
    if completed.returncode:
        raise RuntimeError(
            "Could not compute report metrics with src/data/analytics.js:\n"
            + completed.stderr.strip()
        )
    return json.loads(completed.stdout)


def indian_number(value: float, decimals: int = 0) -> str:
    fixed = f"{abs(value):.{decimals}f}"
    whole, dot, fraction = fixed.partition(".")
    if len(whole) > 3:
        tail = whole[-3:]
        head = whole[:-3]
        groups = []
        while head:
            groups.insert(0, head[-2:])
            head = head[:-2]
        whole = ",".join(groups + [tail])
    return whole + (dot + fraction if dot else "")


def rupees(value: float, decimals: int = 2, signed: bool = False) -> str:
    sign = "−" if value < 0 else ("+" if signed and value > 0 else "")
    return f"{sign}₹{indian_number(value, decimals)}"


def rupees_cr(value: float) -> str:
    return f"₹{value / 10_000_000:.2f} Cr"


def count(value: float) -> str:
    return indian_number(value)


def question_label(question: dict) -> str:
    return f"Q{int(question['id'])}"


def validate_questions(questions: list[dict]) -> None:
    expected_ids = list(range(1, 13))
    actual_ids = [question.get("id") for question in questions]
    if actual_ids != expected_ids:
        raise RuntimeError(f"Expected question IDs {expected_ids}, received {actual_ids}.")

    required_fragments = {
        2: ("sum(item_gmv",),
        6: ("delivered_at <= promised_at",),
        7: ("sum(refund_amount)", "sum(gross_gmv)"),
        12: ("select city, cm", "order by cm asc"),
    }
    connection = sqlite3.connect(":memory:")
    try:
        for statement in (
            "CREATE TABLE cleaned_orders (order_id TEXT, status TEXT, hour_ist INTEGER, item_gmv REAL, discount REAL, refund_amount REAL, net_gmv REAL)",
            "CREATE TABLE delivered_orders (order_id TEXT, hour_band TEXT, city TEXT, contribution_margin REAL, delivered_at TEXT, promised_at TEXT, refund_amount REAL, gross_gmv REAL)",
            "CREATE TABLE experiment_summary (experiment_group TEXT, converted_users REAL, assigned_users REAL, hour_band TEXT, day_orders REAL, prior_night_eligible INTEGER)",
            "CREATE TABLE experiment_orders (experiment_group TEXT, contribution_margin REAL, assigned_user_id TEXT)",
            "CREATE TABLE weekly_experiment_summary (post_launch_week TEXT, treatment_conversion REAL, control_conversion REAL)",
        ):
            connection.execute(statement)

        for question in questions:
            label = question_label(question)
            query = question["query"].strip()
            normalized = " ".join(query.lower().split())
            if not query.endswith(";"):
                raise RuntimeError(f"{label} SQL query is missing its terminating semicolon.")
            if any(fragment not in normalized for fragment in required_fragments.get(question["id"], ())):
                raise RuntimeError(f"{label} SQL query is missing a required expression.")
            try:
                connection.execute(f"EXPLAIN {query}")
            except sqlite3.Error as error:
                raise RuntimeError(f"{label} SQL query is invalid: {error}") from error
    finally:
        connection.close()


def percent(value: float, decimals: int = 1, signed: bool = False) -> str:
    scaled = value * 100
    if round(scaled, decimals) == 0:
        scaled = 0
    sign = "+" if signed and scaled > 0 else ""
    return f"{sign}{scaled:.{decimals}f}%"


def p_value(value: float) -> str:
    return "<0.001" if value < 0.001 else f"{value:.3f}"


def per_order(summary: dict, key: str) -> float:
    denominator = summary.get("deliveredOrders", 0)
    return summary.get(key, 0) / denominator if denominator else 0


def nice_week_range(metadata: dict, weeks: list[str]) -> str:
    labels = {item["start"]: item["label"] for item in metadata["weeks"]}
    if not weeks:
        return "No weeks selected"
    end_date = (date.fromisoformat(weeks[-1]) + timedelta(days=6)).isoformat()
    return f"{labels.get(weeks[0], weeks[0])} ({weeks[0]}) – {labels.get(weeks[-1], weeks[-1])} ({end_date})"


def memo_evidence(ctx: dict) -> list[str]:
    post = ctx["post"]
    night = post["night"]
    experiment = post["experiment"]
    worst = ctx["worstCity"]
    return [
        f"Since launch: {count(night['deliveredOrders'])} night deliveries generated {rupees_cr(night['netGmv'])} net GMV.",
        f"Night contribution is {rupees(night['contributionPerOrder'])} per order; free delivery conversion lift is {percent(experiment['results'][0]['lift'])}, while contribution per assigned user changed by {rupees(experiment['results'][3]['lift'])}.",
        f"{worst['city']} has the lowest night contribution at {rupees(worst['night']['contributionPerOrder'])} per order and {percent(worst['night']['onTimeRate'])} on-time delivery.",
    ]


def report_context(data: dict) -> dict:
    metadata = data["metadata"]
    all_model = data["all"]
    post_model = data["post"]
    full_quality = all_model["quality"]
    night = post_model["night"]
    worst_city = min(
        post_model["cityEconomics"],
        key=lambda item: item["night"]["contributionPerOrder"],
    )
    return {
        **data,
        "all": all_model,
        "post": post_model,
        "metadata": metadata,
        "quality": full_quality,
        "worstCity": worst_city,
        "periodAll": nice_week_range(metadata, all_model["selectedWeeks"]),
        "periodPost": nice_week_range(metadata, post_model["selectedWeeks"]),
        "launchDate": metadata["launchDate"],
        "night": night,
    }


def experiment_result_label(result: dict) -> tuple[str, str, str]:
    metric = result["metric"]
    if metric == "Contribution / assigned user":
        treatment = rupees(result["treatment"])
        control = rupees(result["control"])
        effect = rupees(result["lift"], signed=True)
        low, high = result["confidenceInterval"]
        interval = f"{rupees(low, signed=True)} to {rupees(high, signed=True)}"
    elif metric == "Night orders / assigned user":
        treatment = f"{result['treatment']:.3f}"
        control = f"{result['control']:.3f}"
        effect = percent(result["lift"], signed=True)
        low, high = result["confidenceInterval"]
        interval = f"{percent(low, signed=True)} to {percent(high, signed=True)}"
    elif metric == "Average order value":
        treatment = rupees(result["treatment"])
        control = rupees(result["control"])
        effect = percent(result["lift"], signed=True)
        low, high = result["confidenceInterval"]
        interval = f"{percent(low, signed=True)} to {percent(high, signed=True)}"
    else:
        treatment = percent(result["treatment"])
        control = percent(result["control"])
        effect = percent(result["lift"], signed=True)
        low, high = result["confidenceInterval"]
        interval = f"{percent(low, signed=True)} to {percent(high, signed=True)}"
    return treatment, control, f"{effect} | p={p_value(result['pValue'])} | 95% CI {interval}"


def markdown_report(ctx: dict) -> str:
    all_model = ctx["all"]
    post = ctx["post"]
    overall = all_model["total"]
    launched = post["total"]
    night = post["night"]
    experiment = post["experiment"]
    worst = ctx["worstCity"]
    quality = ctx["quality"]
    lines = [
        "# Zippto Night Owl — Late-Night Delivery Profitability & Experiment Readout",
        "",
        f"**Report source:** `{ctx['metadata']['dataSource']}` | **Decision window:** {ctx['periodPost']} (8 post-launch weeks) | **Historical window:** {ctx['periodAll']} (16 weeks)",
        f"**Cohort:** cleaned, delivered orders; all timestamps classified in IST. Night is 00:00–03:59 IST.",
        "",
        "> **Date rule:** Since launch means order week-start on or after 2026-09-28, the 00:00 IST launch boundary. Timezone-bearing timestamps are converted to Asia/Kolkata before hour-band assignment.",
        "",
        "## 1. CFO Memo (M6) — Page 1",
        "",
        f"### Decision: **{post['memo']['decision']}** — {post['memo']['headline']}",
        "",
        "**To:** CFO & Growth Leadership · **From:** Zippto Analytics",
        f"**Subject:** Midnight–4 AM delivery economics · {ctx['periodPost']}",
        "",
        f"> **Recommendation:** Keep the night window, but target the city and operating levers that can close the contribution gap. Since launch, Zippto recorded **{count(launched['deliveredOrders'])} delivered orders**, including **{count(night['deliveredOrders'])} night orders**. Night contribution is **{rupees(night['contributionPerOrder'])} per delivered order**.",
        "",
        "#### Three data-backed evidence points",
        "",
    ]
    evidence = memo_evidence(ctx)
    for index, item in enumerate(evidence, 1):
        lines.append(f"{index}. {item}")
    lines.extend(["", "#### Key risks", ""])
    lines.extend(f"- {item}" for item in post["memo"]["risks"])
    lines.extend(["", "#### Immediate next steps", ""])
    lines.extend(f"- {item}" for item in post["memo"]["nextSteps"])
    lines.extend([
        "",
        f"**Experiment guardrail:** treatment increased night conversion by {percent(experiment['results'][0]['lift'])}, but changed contribution per assigned user by {rupees(experiment['results'][3]['lift'])}; do not treat conversion lift alone as proof of incremental profit.",
        "",
        f"**Source note:** the 16-week dashboard view contains {count(overall['deliveredOrders'])} delivered orders and {rupees_cr(overall['netGmv'])} net GMV. Pre-launch weeks are shown as historical context, not included in the post-launch decision cohort.",
        "",
        '<div class="page-break"></div>',
        "",
        "## 2. Data Quality Log (M1)",
        "",
        "| Cleaning stage | Rows | Definition |",
        "|---|---:|---|",
        f"| Raw source rows | {count(quality['rawRows'])} | Source-row volume before the delivered-order analysis cohort |",
        f"| Cleaned delivered orders | {count(quality['cleanedRows'])} | Analysis-ready delivered orders after exclusions |",
        f"| Raw-to-analysis difference | {count(quality['removedRows'])} | Arithmetic difference only; issue categories can overlap and are not additive |",
        "",
        "| Issue | Rows affected / flags | Fix applied | Business impact |",
        "|---|---:|---|---|",
    ])
    for issue in quality["issues"]:
        lines.append(
            f"| {issue['name']} | {count(issue['rowsAffected'])} | {issue['fix']} | {issue['impact']} |"
        )
    lines.extend([
        "",
        "**Important interpretation:** issue counts are summed from the source audit flags and may overlap; do not add them to explain the raw-to-cleaned difference. Raw source rows and delivered orders are different units.",
        "",
        "**Timezone rule:** UTC timestamps must be converted to IST before the hour is assigned. UTC midnight is 05:30 IST; classifying in UTC shifts orders across the 00:00–04:00 night boundary.",
        "",
        '<div class="page-break"></div>',
        "",
        "## 3. Unit Economics (M2)",
        "",
        f"### Are post-launch night orders margin-positive? **{'Yes' if night['contributionPerOrder'] >= 0 else 'No'} — {rupees(night['contributionPerOrder'])} per delivered order.**",
        "",
        f"Post-launch night cohort: {count(night['deliveredOrders'])} delivered orders; net GMV {rupees_cr(night['netGmv'])}; contribution {rupees(night['contribution'])}. Store-cost allocation includes scheduled store-nights with zero orders.",
        "",
        "#### Contribution margin waterfall — per delivered order",
        "",
        "| Build-up | Night | Day |",
        "|---|---:|---:|",
    ])
    for title, field, sign in [
        ("Gross GMV", "grossGmv", 1),
        ("Discounts / promotions", "discounts", -1),
        ("Refunds", "refundAmount", -1),
        ("Net revenue", "netGmv", 1),
        ("Rider cost", "riderCost", -1),
        ("Packaging cost", "packagingCost", -1),
        ("Night store cost (incl. zero-order store-nights)", "storeCost", -1),
        ("Delivery-fee subsidy", "deliveryFeeSubsidy", -1),
        ("Contribution margin / order", "contributionPerOrder", 1),
    ]:
        n_value = night[field] if field == "contributionPerOrder" else per_order(night, field)
        d_value = post["day"][field] if field == "contributionPerOrder" else per_order(post["day"], field)
        n_value *= sign
        d_value *= sign
        if field in ("netGmv", "contributionPerOrder"):
            n_value = night[field] if field == "contributionPerOrder" else per_order(night, field)
            d_value = post["day"][field] if field == "contributionPerOrder" else per_order(post["day"], field)
        lines.append(f"| {title} | {rupees(n_value)} | {rupees(d_value)} |")
    lines.extend([
        "",
        "#### City × hour-band economics — post-launch",
        "",
        "All financial columns are rupees per delivered order. Cost components are shown as deductions.",
        "",
        "| City | Band | Delivered | GMV | Discounts | Refunds | Net revenue | Rider | Packaging | Store | Fee subsidy | CM / order |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ])
    for city_item in post["cityEconomics"]:
        for band in ("night", "day"):
            summary = city_item[band]
            if not summary["deliveredOrders"]:
                continue
            lines.append(
                f"| {city_item['city']} | {band.title()} | {count(summary['deliveredOrders'])} "
                f"| {rupees(per_order(summary, 'grossGmv'))} | {rupees(-per_order(summary, 'discounts'))} "
                f"| {rupees(-per_order(summary, 'refundAmount'))} | {rupees(per_order(summary, 'netGmv'))} "
                f"| {rupees(-per_order(summary, 'riderCost'))} | {rupees(-per_order(summary, 'packagingCost'))} "
                f"| {rupees(-per_order(summary, 'storeCost'))} | {rupees(-per_order(summary, 'deliveryFeeSubsidy'))} "
                f"| **{rupees(summary['contributionPerOrder'])}** |"
            )
    lines.extend([
        "",
        f"**Lowest-margin night cell:** {worst['city']} at {rupees(worst['night']['contributionPerOrder'])} per order; on-time delivery {percent(worst['night']['onTimeRate'])}, refunded-order incidence {percent(worst['night']['refundRate'])}.",
        "",
        '<div class="page-break"></div>',
        "",
        "## 4. The 12 Business Questions (M3)",
        "",
        f"Answers below use the post-launch window ({ctx['periodPost']}) and cleaned, delivered orders. Q8–Q11 use the randomized post-launch assigned-user cohort. Query text is copied from `questions[].query` in [`src/data/zipptoData.json`](../src/data/zipptoData.json); calculation and filter definitions are in [`src/data/analytics.js`](../src/data/analytics.js).",
        "",
        "| Q# | Business question | Exact answer | Query reference |",
        "|---:|---|---|---|",
    ])
    for question, answer in zip(ctx["questions"], post["questions"]):
        lines.append(
            f"| {question_label(question)} | {question['question']} | {answer['answer']} "
            f"| `src/data/zipptoData.json` → `questions[{question['id'] - 1}].query` |"
        )
    lines.extend([
        "",
        "### Repository SQL queries",
        "",
    ])
    for question in ctx["questions"]:
        lines.extend([
            f"**{question_label(question)}. {question['question']}**",
            "",
            "```sql",
            question["query"],
            "```",
            "",
        ])
    lines.extend([
        "**Query interpretation note (Q7):** the dashboard answer is refunded-order incidence (`refundedOrders / deliveredOrders`). The stored SQL shown above computes refund amount divided by gross GMV instead. These are different refund metrics; use the displayed answer for the dashboard definition, and reconcile the SQL if the intended KPI is refund-value rate.",
        "",
        "**Query interpretation note (Q12):** the stored SQL ranks city night contribution. The final `TARGETED` recommendation also applies the dashboard decision rule, including the night-versus-day on-time comparison.",
        "",
        '<div class="page-break"></div>',
        "",
        "## 5. Experiment Readout (M4)",
        "",
        f"**Randomization:** {count(experiment['assignedUsers'])} post-launch assigned users; Treatment {count(experiment['treatmentUsers'])} ({percent(experiment['treatmentShare'], 2)}) and Control {count(experiment['controlUsers'])} ({percent(1 - experiment['treatmentShare'], 2)}). SRM p-value **{p_value(experiment['srmPValue'])}**.",
        "",
        "| Pre-launch balance metric | Treatment | Control | p-value | Dashboard balance check |",
        "|---|---:|---:|---:|---|",
    ])
    for row in experiment["baseline"]:
        if row["metric"] == "New users":
            t_value, c_value = percent(row["treatment"]), percent(row["control"])
        else:
            t_value, c_value = f"{row['treatment']:.2f}", f"{row['control']:.2f}"
        lines.append(
            f"| {row['metric']} | {t_value} | {c_value} | {p_value(row['pValue'])} "
            f"| {'Balanced' if row['pValue'] >= 0.05 else 'Imbalanced'} |"
        )
    lines.extend([
        "",
        "#### Treatment versus Control — intent-to-treat",
        "",
        "| Outcome | Treatment | Control | Effect / lift | p-value | 95% CI (dashboard scale) | Significant at 0.05? |",
        "|---|---:|---:|---:|---:|---|---|",
    ])
    for result in experiment["results"]:
        treatment, control, effect = experiment_result_label(result)
        effect_only, _, _ = effect.partition(" | ")
        low, high = result["confidenceInterval"]
        if result["metric"] == "Contribution / assigned user":
            interval = f"{rupees(low, signed=True)} to {rupees(high, signed=True)}"
        else:
            interval = f"{percent(low, signed=True)} to {percent(high, signed=True)}"
        lines.append(
            f"| {result['metric']} | {treatment} | {control} | {effect_only} "
            f"| {p_value(result['pValue'])} | {interval} | {'Yes' if result['significant'] else 'No'} |"
        )
    lines.extend([
        "",
        "#### Novelty-effect check — weekly relative conversion lift",
        "",
        "| Post-launch week | Lift | 95% CI |",
        "|---|---:|---:|",
    ])
    for week in experiment["weeklyLift"]:
        lines.append(
            f"| {week['week']} | {week['lift']:.1f}% | {week['low']:.1f}% to {week['high']:.1f}% |"
        )
    halo = experiment["halo"]
    halo_lift = halo["difference"] / halo["secondRate"] if halo["secondRate"] else 0
    lines.extend([
        "",
        f"**Novelty read:** relative lift moved from {experiment['weeklyLift'][0]['lift']:.1f}% to {experiment['weeklyLift'][-1]['lift']:.1f}% across the eight post-launch weeks; the lift eased but remained positive.",
        "",
        f"**Daytime halo:** treatment {halo['firstRate']:.3f} versus control {halo['secondRate']:.3f} day orders per assigned user; relative lift {percent(halo_lift, signed=True)}, p={p_value(halo['pValue'])}. {'Statistically significant' if halo['pValue'] < 0.05 else 'Not statistically significant'} at α = 0.05.",
        "",
        "**Statistical note:** p-values and 95% intervals reproduce the dashboard’s normal-approximation tests using the available bucket aggregates and variance inputs. Treat them as model-based estimates; validate against user-level randomized data before making causal or financial commitments.",
        "",
        '<div class="page-break"></div>',
        "",
        "## 6. AI Judgment (M7)",
        "",
        "| Where AI helped | How it was verified | One place AI was wrong — and correction |",
        "|---|---|---|",
    ])
    ai = ctx["aiJudgment"]
    lines.append(f"| {ai[0]['text']} | {ai[1]['text']} | {ai[2]['text']} |")
    lines.extend([
        "",
        "### Reproducibility and source references",
        "",
        "- Dataset and definitions: [`src/data/zipptoData.json`](../src/data/zipptoData.json)",
        "- Normalization, IST conversion, aggregation, margin, experiment, data quality, and question calculations: [`src/data/analytics.js`](../src/data/analytics.js)",
        "- Regression coverage: [`src/data/analytics.test.js`](../src/data/analytics.test.js)",
        "- Dashboard and filters: [`src/main.jsx`](../src/main.jsx)",
        "- PDF / HTML / Markdown generator: [`scripts/build_report_pdf.py`](../scripts/build_report_pdf.py)",
        "",
        f"*Generated from `{ctx['metadata']['dataSource']}`. All currency is INR. This report is decision support, not a substitute for validating production order-level and randomized experiment data.*",
        "",
    ])
    return "\n".join(lines)


def inline_html(text: str) -> str:
    text = html.escape(text, quote=False)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"\*([^*]+)\*", r"<em>\1</em>", text)
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', text)
    return text


def markdown_to_html(markdown: str) -> str:
    lines = markdown.splitlines()
    rendered = []
    index = 0
    while index < len(lines):
        line = lines[index]
        if line.strip() == '<div class="page-break"></div>':
            rendered.append('<div class="page-break"></div>')
            index += 1
            continue
        if line.startswith("```"):
            code = []
            index += 1
            while index < len(lines) and not lines[index].startswith("```"):
                code.append(lines[index])
                index += 1
            rendered.append(f"<pre><code>{html.escape(chr(10).join(code))}</code></pre>")
            index += 1
            continue
        if line.startswith("|") and index + 1 < len(lines) and re.match(r"^\|\s*:?-+", lines[index + 1]):
            rows = []
            while index < len(lines) and lines[index].startswith("|"):
                cells = [cell.strip() for cell in lines[index].strip("|").split("|")]
                if not all(re.fullmatch(r":?-{3,}:?", cell) for cell in cells):
                    rows.append(cells)
                index += 1
            if rows:
                body = []
                body.append("<thead><tr>" + "".join(f"<th>{inline_html(cell)}</th>" for cell in rows[0]) + "</tr></thead>")
                body.append("<tbody>")
                for row in rows[1:]:
                    body.append("<tr>" + "".join(f"<td>{inline_html(cell)}</td>" for cell in row) + "</tr>")
                body.append("</tbody>")
                rendered.append("<div class=\"table-wrap\"><table>" + "".join(body) + "</table></div>")
            continue
        if line.startswith("#"):
            level = len(line) - len(line.lstrip("#"))
            rendered.append(f"<h{level}>{inline_html(line[level:].strip())}</h{level}>")
        elif line.startswith("> "):
            rendered.append(f"<blockquote>{inline_html(line[2:])}</blockquote>")
        elif line.strip() == "---":
            rendered.append("<hr>")
        elif line.startswith("- "):
            rendered.append(f"<ul><li>{inline_html(line[2:])}</li></ul>")
        elif re.match(r"^\d+\. ", line):
            rendered.append(f"<ol><li>{inline_html(re.sub(r'^\\d+\\. ', '', line))}</li></ol>")
        elif line.strip():
            rendered.append(f"<p>{inline_html(line)}</p>")
        index += 1
    return """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Zippto Night Owl — Round 2 Report</title>
<style>
@page{size:A4 landscape;margin:15mm}
*{box-sizing:border-box}body{max-width:1100px;margin:32px auto;padding:0 24px;color:#26364a;font:15px/1.55 "Segoe UI",Arial,sans-serif}
h1,h2,h3,h4{color:#14243a;line-height:1.2}h1{font-size:30px;border-bottom:3px solid #4c63d2;padding-bottom:14px}h2{font-size:23px;margin-top:32px;border-bottom:1px solid #d9e1ea;padding-bottom:9px}h3{font-size:17px;margin-top:22px}
p,li{max-width:1000px}blockquote{margin:18px 0;padding:16px 20px;background:#f3f6fa;border-left:4px solid #4c63d2}
.table-wrap{overflow-x:auto;margin:14px 0 22px}table{width:100%;border-collapse:collapse;font-size:12px}th{background:#14243a;color:white;text-align:left}th,td{padding:7px 8px;border:1px solid #d9e1ea;vertical-align:top}tr:nth-child(even){background:#f7f9fc}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f3f6fa;padding:12px;border:1px solid #d9e1ea;border-radius:4px;font-size:12px}code{font-family:Consolas,monospace;background:#f3f6fa;padding:1px 3px}a{color:#354bb0}.page-break{break-before:page;page-break-before:always;height:1px}
@media print{body{max-width:none;margin:0;padding:0;font-size:11pt}h2{break-before:page}h1{font-size:24pt}table{font-size:8pt}tr{break-inside:avoid}a{color:inherit;text-decoration:none}.page-break{height:0}}
</style></head><body>""" + "".join(rendered) + "</body></html>"


def register_report_fonts() -> tuple[str, str]:
    candidates = [
        (Path("C:/Windows/Fonts/segoeui.ttf"), Path("C:/Windows/Fonts/segoeuib.ttf")),
        (Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"), Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")),
    ]
    for regular, bold in candidates:
        if regular.exists() and bold.exists():
            pdfmetrics.registerFont(TTFont("ZipptoSans", str(regular)))
            pdfmetrics.registerFont(TTFont("ZipptoSans-Bold", str(bold)))
            return "ZipptoSans", "ZipptoSans-Bold"
    return "Helvetica", "Helvetica-Bold"


def pdf_styles() -> dict:
    regular, bold = register_report_fonts()
    base = getSampleStyleSheet()
    return {
        "regular": regular,
        "bold": bold,
        "title": ParagraphStyle("ZipptoTitle", parent=base["Title"], fontName=bold, fontSize=25, leading=29, textColor=NAVY, alignment=TA_LEFT, spaceAfter=7),
        "subtitle": ParagraphStyle("ZipptoSubtitle", parent=base["Normal"], fontName=regular, fontSize=10, leading=14, textColor=SLATE, spaceAfter=12),
        "h1": ParagraphStyle("ZipptoH1", parent=base["Heading1"], fontName=bold, fontSize=18, leading=22, textColor=NAVY, spaceBefore=1, spaceAfter=8),
        "h2": ParagraphStyle("ZipptoH2", parent=base["Heading2"], fontName=bold, fontSize=11, leading=14, textColor=NAVY, spaceBefore=8, spaceAfter=4),
        "body": ParagraphStyle("ZipptoBody", parent=base["BodyText"], fontName=regular, fontSize=8.5, leading=12, textColor=INK, spaceAfter=4),
        "small": ParagraphStyle("ZipptoSmall", parent=base["BodyText"], fontName=regular, fontSize=7.1, leading=9.5, textColor=INK, spaceAfter=2),
        "tiny": ParagraphStyle("ZipptoTiny", parent=base["BodyText"], fontName=regular, fontSize=6.2, leading=7.7, textColor=INK, spaceAfter=0),
        "bullet": ParagraphStyle("ZipptoBullet", parent=base["BodyText"], fontName=regular, fontSize=8, leading=10.4, textColor=INK, leftIndent=11, firstLineIndent=-8, spaceAfter=3),
        "callout": ParagraphStyle("ZipptoCallout", parent=base["BodyText"], fontName=regular, fontSize=9, leading=13, textColor=NAVY, spaceAfter=0),
        "center": ParagraphStyle("ZipptoCenter", parent=base["BodyText"], fontName=regular, fontSize=7, leading=9, textColor=SLATE, alignment=TA_CENTER),
        "code": ParagraphStyle("ZipptoCode", parent=base["Code"], fontName="Courier", fontSize=6.4, leading=8.3, textColor=INK, leftIndent=4, rightIndent=4, spaceAfter=0),
    }


def para(text: str, style: ParagraphStyle) -> Paragraph:
    return Paragraph(text, style)


def table_style(header: bool = True, font_size: float = 7) -> TableStyle:
    commands = [
        ("FONTNAME", (0, 0), (-1, -1), "ZipptoSans"),
        ("FONTSIZE", (0, 0), (-1, -1), font_size),
        ("TEXTCOLOR", (0, 0), (-1, -1), INK),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), 0.35, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("ROWBACKGROUNDS", (0, 1 if header else 0), (-1, -1), [colors.white, PALE]),
    ]
    if header:
        commands.extend([
            ("BACKGROUND", (0, 0), (-1, 0), NAVY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "ZipptoSans-Bold"),
        ])
    return TableStyle(commands)


def make_table(rows: list[list], widths: list[float], header: bool = True, font_size: float = 7) -> Table:
    table = Table(rows, colWidths=widths, repeatRows=1 if header else 0, hAlign="LEFT", splitByRow=1)
    table.setStyle(table_style(header, font_size))
    return table


def page_footer(canvas, doc) -> None:
    canvas.saveState()
    page_width, _ = landscape(A4)
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 11 * mm, page_width - 18 * mm, 11 * mm)
    canvas.setFont("ZipptoSans", 7)
    canvas.setFillColor(SLATE)
    canvas.drawString(18 * mm, 7 * mm, "ZIPTTO NIGHT OWL  ·  CLEANED DELIVERED-ORDER READOUT")
    canvas.drawRightString(page_width - 18 * mm, 7 * mm, f"Page {doc.page}")
    canvas.restoreState()


def add_bullet_list(story: list, items: list[str], style: ParagraphStyle) -> None:
    story.extend(para(f"• {html.escape(item)}", style) for item in items)


def cover_page(ctx: dict, styles: dict) -> list:
    post = ctx["post"]
    experiment = post["experiment"]
    night = post["night"]
    worst = ctx["worstCity"]
    story = [
        para("ZIPTTO  /  FINANCE & GROWTH", styles["small"]),
        Spacer(1, 3 * mm),
        para("Zippto Night Owl", styles["title"]),
        para("Late-Night Delivery Profitability &amp; Experiment Readout", styles["subtitle"]),
        HRFlowable(width="100%", thickness=1.2, color=LINE, spaceBefore=1, spaceAfter=9),
        para("ROUND 2 · CFO DECISION MEMO (M6)", styles["h2"]),
    ]
    decision_text = (
        f"<b>{post['memo']['decision']} — {html.escape(post['memo']['headline'])}</b><br/>"
        f"Post-launch night contribution is <b>{rupees(night['contributionPerOrder'])} per delivered order</b>. "
        f"Keep the night window, but focus the fix on {html.escape(worst['city'])} and on contribution-aware offers."
    )
    decision = Table([[para(decision_text, styles["callout"])]], colWidths=[landscape(A4)[0] - 36 * mm])
    decision.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#EEF2FF")),
        ("BOX", (0, 0), (-1, -1), 0.8, BLUE),
        ("LEFTPADDING", (0, 0), (-1, -1), 11),
        ("RIGHTPADDING", (0, 0), (-1, -1), 11),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    story.extend([decision, Spacer(1, 4 * mm)])

    metric_width = (landscape(A4)[0] - 36 * mm) / 4
    metric_rows = [
        ["POST-LAUNCH DELIVERIES", "NIGHT DELIVERIES", "NIGHT NET GMV", "NIGHT CM / ORDER"],
        [
            count(post["total"]["deliveredOrders"]),
            count(night["deliveredOrders"]),
            rupees_cr(night["netGmv"]),
            rupees(night["contributionPerOrder"]),
        ],
        ["NIGHT AOV", "NIGHT REPEAT RATE", "NIGHT ON-TIME", "NIGHT REFUND INCIDENCE"],
        [
            rupees(night["aov"]),
            percent(night["repeatRate"]),
            percent(night["onTimeRate"]),
            percent(night["refundRate"]),
        ],
    ]
    metric_table = Table(metric_rows, colWidths=[metric_width] * 4)
    metric_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("BACKGROUND", (0, 2), (-1, 2), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("TEXTCOLOR", (0, 2), (-1, 2), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), styles["bold"]),
        ("FONTNAME", (0, 2), (-1, 2), styles["bold"]),
        ("FONTNAME", (0, 1), (-1, 1), styles["bold"]),
        ("FONTNAME", (0, 3), (-1, 3), styles["bold"]),
        ("FONTSIZE", (0, 0), (-1, 0), 6.5),
        ("FONTSIZE", (0, 2), (-1, 2), 6.5),
        ("FONTSIZE", (0, 1), (-1, 1), 14),
        ("FONTSIZE", (0, 3), (-1, 3), 12),
        ("TEXTCOLOR", (0, 1), (-1, 1), INK),
        ("TEXTCOLOR", (0, 3), (-1, 3), INK),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("GRID", (0, 0), (-1, -1), 0.4, LINE),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.extend([metric_table, Spacer(1, 3 * mm), para("Three data-backed evidence points", styles["h2"])])
    evidence_rows = []
    for index, evidence in enumerate(memo_evidence(ctx), 1):
        evidence_rows.append([
            para(f"<b>{index:02d}</b>", styles["body"]),
            para(html.escape(evidence), styles["body"]),
        ])
    evidence_table = Table(evidence_rows, colWidths=[13 * mm, landscape(A4)[0] - 49 * mm])
    evidence_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), PALE),
        ("GRID", (0, 0), (-1, -1), 0.4, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.extend([evidence_table, Spacer(1, 2 * mm)])
    risk_actions = Table([
        [
            [para("KEY RISKS", styles["h2"])] + [para(f"• {html.escape(item)}", styles["small"]) for item in post["memo"]["risks"]],
            [para("IMMEDIATE NEXT STEPS", styles["h2"])] + [para(f"• {html.escape(item)}", styles["small"]) for item in post["memo"]["nextSteps"]],
        ],
    ], colWidths=[(landscape(A4)[0] - 36 * mm) / 2] * 2)
    risk_actions.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), PALE),
        ("BOX", (0, 0), (-1, -1), 0.5, LINE),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    story.extend([
        risk_actions,
        Spacer(1, 3 * mm),
        para(
            f"<b>Experiment guardrail:</b> free delivery increased night conversion by "
            f"{percent(experiment['results'][0]['lift'])}, while contribution per assigned user changed by "
            f"{rupees(experiment['results'][3]['lift'])}. Conversion lift alone is not proof of incremental profit.",
            styles["small"],
        ),
        para(
            f"Decision window: {html.escape(ctx['periodPost'])}, on/after 2026-09-28 00:00 IST. "
            f"Historical dashboard view ({html.escape(ctx['periodAll'])}): "
            f"{count(ctx['all']['total']['deliveredOrders'])} delivered orders.",
            styles["tiny"],
        ),
    ])
    return story


def quality_page(ctx: dict, styles: dict) -> list:
    quality = ctx["quality"]
    story = [
        para("Data Quality Log (M1)", styles["h1"]),
        para(
            "Source-row counts and audit flags from the bundled snapshot. The final analysis cohort includes cleaned delivered orders; non-delivered records do not enter delivered-order KPIs.",
            styles["body"],
        ),
        make_table([
            ["Stage", "Rows", "Meaning"],
            ["Raw source rows", count(quality["rawRows"]), "Before the delivered-order analysis cohort"],
            ["Cleaned delivered orders", count(quality["cleanedRows"]), "Analysis-ready completed deliveries"],
            ["Raw-to-analysis difference", count(quality["removedRows"]), "Arithmetic difference; not a sum of distinct issue rows"],
        ], [43 * mm, 28 * mm, 190 * mm], font_size=7.4),
        Spacer(1, 3 * mm),
        make_table(
            [[para(item, styles["tiny"]) for item in ["Issue", "Affected flags", "Fix applied", "Business impact"]]]
            + [[
                para(html.escape(issue["name"]), styles["tiny"]),
                para(count(issue["rowsAffected"]), styles["tiny"]),
                para(html.escape(issue["fix"]), styles["tiny"]),
                para(html.escape(issue["impact"]), styles["tiny"]),
            ] for issue in quality["issues"]],
            [43 * mm, 25 * mm, 100 * mm, 93 * mm],
            font_size=6.5,
        ),
        Spacer(1, 3 * mm),
        para(
            "<b>Do not add issue counts.</b> Audit categories may overlap, and raw source rows and delivered orders are different units. UTC midnight is 05:30 IST; convert source timestamps to Asia/Kolkata before assigning the 00:00–04:00 night band.",
            styles["callout"],
        ),
    ]
    return story


def economics_page(ctx: dict, styles: dict) -> list:
    post = ctx["post"]
    night, day = post["night"], post["day"]
    story = [
        para("Unit Economics (M2)", styles["h1"]),
        para(
            f"<b>Are post-launch night orders margin-positive? "
            f"{'Yes' if night['contributionPerOrder'] >= 0 else 'No'} — "
            f"{rupees(night['contributionPerOrder'])} per delivered order.</b> "
            f"Night cohort: {count(night['deliveredOrders'])} delivered orders, "
            f"{rupees_cr(night['netGmv'])} net GMV, {rupees(night['contribution'])} contribution.",
            styles["callout"],
        ),
        Spacer(1, 2 * mm),
        para("Contribution build-up · rupees per delivered order", styles["h2"]),
    ]
    waterfall = [["Waterfall step", "Night · post-launch", "Day · post-launch"]]
    steps = [
        ("Gross GMV", "grossGmv", 1),
        ("Discounts / promotions", "discounts", -1),
        ("Refunds", "refundAmount", -1),
        ("Net revenue", "netGmv", 1),
        ("Rider cost", "riderCost", -1),
        ("Packaging cost", "packagingCost", -1),
        ("Store cost (incl. zero-order nights)", "storeCost", -1),
        ("Delivery-fee subsidy", "deliveryFeeSubsidy", -1),
        ("Contribution margin / order", "contributionPerOrder", 1),
    ]
    for label, field, sign in steps:
        first = per_order(night, field) * sign
        second = per_order(day, field) * sign
        if field in ("netGmv", "contributionPerOrder"):
            first, second = per_order(night, field), per_order(day, field)
        waterfall.append([label, rupees(first), rupees(second)])
    story.extend([
        make_table(
            [[para(str(cell), styles["small"]) for cell in row] for row in waterfall],
            [106 * mm, 76 * mm, 76 * mm],
            font_size=7,
        ),
        Spacer(1, 3 * mm),
        para("City × hour-band waterfall · per delivered order · post-launch", styles["h2"]),
    ])
    headers = ["City", "Band", "Orders", "GMV", "Discounts", "Refunds", "Net revenue", "Rider", "Packaging", "Store", "Fee subsidy", "CM/order"]
    rows = [[para(header, styles["tiny"]) for header in headers]]
    for city_item in post["cityEconomics"]:
        for band in ("night", "day"):
            summary = city_item[band]
            if not summary["deliveredOrders"]:
                continue
            values = [
                city_item["city"], band.title(), count(summary["deliveredOrders"]),
                rupees(per_order(summary, "grossGmv")),
                rupees(-per_order(summary, "discounts")),
                rupees(-per_order(summary, "refundAmount")),
                rupees(per_order(summary, "netGmv")),
                rupees(-per_order(summary, "riderCost")),
                rupees(-per_order(summary, "packagingCost")),
                rupees(-per_order(summary, "storeCost")),
                rupees(-per_order(summary, "deliveryFeeSubsidy")),
                rupees(summary["contributionPerOrder"]),
            ]
            rows.append([para(html.escape(str(value)), styles["tiny"]) for value in values])
    story.extend([
        make_table(rows, [34 * mm, 17 * mm, 20 * mm, 20 * mm, 22 * mm, 19 * mm, 21 * mm, 18 * mm, 19 * mm, 19 * mm, 21 * mm, 23 * mm], font_size=6),
        Spacer(1, 2 * mm),
        para(
            f"<b>Most negative night cell:</b> {html.escape(ctx['worstCity']['city'])}, "
            f"{rupees(ctx['worstCity']['night']['contributionPerOrder'])}/order; "
            f"on-time {percent(ctx['worstCity']['night']['onTimeRate'])}. "
            "Allocated store costs include scheduled store-nights with zero orders. The full waterfall deducts delivery-fee subsidy after operating costs.",
            styles["small"],
        ),
    ])
    return story


def questions_page(ctx: dict, styles: dict) -> list:
    rows = [[
        para("Q#", styles["tiny"]),
        para("Business question", styles["tiny"]),
        para("Exact answer · post-launch cohort", styles["tiny"]),
        para("Repo query reference", styles["tiny"]),
    ]]
    for question, answer in zip(ctx["questions"], ctx["post"]["questions"]):
        rows.append([
            para(question_label(question), styles["tiny"]),
            para(html.escape(question["question"]), styles["tiny"]),
            para(html.escape(answer["answer"]), styles["tiny"]),
            para(f"zipptoData.json<br/>questions[{question['id'] - 1}].query", styles["tiny"]),
        ])
    story = [
        para("The 12 Business Questions (M3)", styles["h1"]),
        para(
            "Answers below use cleaned, delivered orders in the eight post-launch weeks; experiment questions use assigned-user denominators. Each SQL statement is reproduced from the dataset’s stored question definition.",
            styles["body"],
        ),
        make_table(rows, [12 * mm, 77 * mm, 132 * mm, 39 * mm], font_size=6.2),
        PageBreak(),
        para("Repository SQL Query Appendix", styles["h1"]),
        para(
            "Source: src/data/zipptoData.json → questions[].query. The expressions below are preserved exactly as committed.",
            styles["small"],
        ),
        Spacer(1, 2 * mm),
    ]
    for question in ctx["questions"]:
        block = [
            para(f"<b>{question_label(question)}. {html.escape(question['question'])}</b>", styles["small"]),
            para(html.escape(question["query"]), styles["code"]),
            Spacer(1, 2 * mm),
        ]
        story.append(KeepTogether(block))
    story.extend([
        Spacer(1, 1 * mm),
        para(
            "<b>Q7 metric distinction:</b> the dashboard answer is refund-order incidence (refunded orders ÷ delivered orders), while the stored SQL computes refunded amount ÷ gross GMV. They are distinct metrics. "
            "<b>Q12:</b> the stored SQL ranks city contribution; the final recommendation also applies the dashboard decision rule.",
            styles["small"],
        ),
    ])
    return story


def experiment_page(ctx: dict, styles: dict) -> list:
    experiment = ctx["post"]["experiment"]
    story = [
        para("Experiment Readout (M4)", styles["h1"]),
        para(
            f"Post-launch randomized cohort: {count(experiment['assignedUsers'])} assigned users; "
            f"Treatment {count(experiment['treatmentUsers'])} ({percent(experiment['treatmentShare'], 2)}), "
            f"Control {count(experiment['controlUsers'])} ({percent(1 - experiment['treatmentShare'], 2)}). "
            f"Sample-ratio mismatch test p={p_value(experiment['srmPValue'])}.",
            styles["body"],
        ),
        para("Pre-launch balance", styles["h2"]),
    ]
    balance = [["Metric", "Treatment", "Control", "p-value", "Readout"]]
    for row in experiment["baseline"]:
        treatment = percent(row["treatment"]) if row["metric"] == "New users" else f"{row['treatment']:.2f}"
        control = percent(row["control"]) if row["metric"] == "New users" else f"{row['control']:.2f}"
        balance.append([row["metric"], treatment, control, p_value(row["pValue"]), "Balanced" if row["pValue"] >= 0.05 else "Imbalanced"])
    story.extend([
        make_table(balance, [75 * mm, 38 * mm, 38 * mm, 30 * mm, 48 * mm], font_size=7),
        para("Treatment vs Control · intent-to-treat", styles["h2"]),
    ])
    results = [["Outcome", "Treatment", "Control", "Effect", "p-value", "95% CI", "Significant?"]]
    for result in experiment["results"]:
        treatment, control, effect = experiment_result_label(result)
        effect_only, _, _ = effect.partition(" | ")
        low, high = result["confidenceInterval"]
        if result["metric"] == "Contribution / assigned user":
            interval = f"{rupees(low, signed=True)} to {rupees(high, signed=True)}"
        else:
            interval = f"{percent(low, signed=True)} to {percent(high, signed=True)}"
        results.append([
            result["metric"], treatment, control, effect_only, p_value(result["pValue"]),
            interval, "Yes" if result["significant"] else "No",
        ])
    story.extend([
        make_table(results, [56 * mm, 33 * mm, 33 * mm, 27 * mm, 22 * mm, 46 * mm, 28 * mm], font_size=6.5),
        para("Novelty-effect check · weekly relative conversion lift", styles["h2"]),
    ])
    novelty = [["Week", "Lift", "95% CI"]]
    for week in experiment["weeklyLift"]:
        novelty.append([week["week"], f"{week['lift']:.1f}%", f"{week['low']:.1f}% to {week['high']:.1f}%"])
    halo = experiment["halo"]
    halo_lift = halo["difference"] / halo["secondRate"] if halo["secondRate"] else 0
    story.extend([
        make_table(novelty, [34 * mm, 34 * mm, 76 * mm], font_size=7),
        Spacer(1, 2 * mm),
        para(
            f"<b>Novelty:</b> weekly lift eased from {experiment['weeklyLift'][0]['lift']:.1f}% "
            f"to {experiment['weeklyLift'][-1]['lift']:.1f}% but remained positive. "
            f"<b>Daytime halo:</b> treatment {halo['firstRate']:.3f} vs "
            f"control {halo['secondRate']:.3f} day orders per assigned user, lift {percent(halo_lift, signed=True)}, p={p_value(halo['pValue'])}; "
            f"{'significant' if halo['pValue'] < 0.05 else 'not significant'} at α = 0.05.",
            styles["small"],
        ),
        Spacer(1, 2 * mm),
        para(
            "Method caveat: significance and confidence intervals reproduce the dashboard’s normal-approximation tests using available aggregate variance inputs. Validate with user-level randomized data before making causal or financial commitments.",
            styles["small"],
        ),
    ])
    return story


def ai_page(ctx: dict, styles: dict) -> list:
    ai = ctx["aiJudgment"]
    story = [
        para("AI Judgment (M7)", styles["h1"]),
        para("AI supported the analysis; the figures and interpretation were independently checked against the project’s calculation pipeline.", styles["body"]),
        make_table(
            [[para(item, styles["small"]) for item in ["Where AI helped", "How it was verified", "One place AI was wrong and the fix"]]]
            + [[para(html.escape(entry["text"]), styles["body"]) for entry in ai]],
            [84 * mm, 84 * mm, 84 * mm],
            font_size=7,
        ),
        Spacer(1, 5 * mm),
        para("Reproducibility references", styles["h2"]),
        make_table([
            ["Artifact", "What it defines"],
            ["src/data/zipptoData.json", "Seed records, source metadata, audit issue explanations, 12 business questions and stored SQL, AI judgment notes."],
            ["src/data/analytics.js", "IST normalization, cohort filters, order summaries, contribution, experiment tests, quality counts, answers, and memo."],
            ["src/data/analytics.test.js", "Regression checks for totals, margin arithmetic, filters, experiment allocations, uploads, launch boundary, and invalid input."],
            ["src/main.jsx", "Dashboard pages, filter wiring, chart/table rendering, map integration, and data-question drawer."],
            ["scripts/build_report_pdf.py", "Rebuilds this report from the analytics model and source dataset."],
        ], [64 * mm, 188 * mm], font_size=7),
        Spacer(1, 4 * mm),
        para(
            f"Scope: {html.escape(ctx['metadata']['dataSource'])}. Launch boundary: 2026-09-28 00:00 IST; night is 00:00–03:59 IST. Financial calculations are INR and are derived from the bundled data, not manually typed report totals.",
            styles["small"],
        ),
    ]
    return story


def build_pdf(ctx: dict) -> None:
    styles = pdf_styles()
    page_width, page_height = landscape(A4)
    doc = SimpleDocTemplate(
        str(PDF_PATH),
        pagesize=(page_width, page_height),
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=13 * mm,
        bottomMargin=16 * mm,
        title="Zippto Night Owl — Round 2 Report",
        author="Zippto Analytics",
        subject="Late-night delivery profitability and experiment readout",
    )
    story = []
    story.extend(cover_page(ctx, styles))
    story.append(PageBreak())
    story.extend(quality_page(ctx, styles))
    story.append(PageBreak())
    story.extend(economics_page(ctx, styles))
    story.append(PageBreak())
    story.extend(questions_page(ctx, styles))
    story.append(PageBreak())
    story.extend(experiment_page(ctx, styles))
    story.append(PageBreak())
    story.extend(ai_page(ctx, styles))
    doc.build(story, onFirstPage=page_footer, onLaterPages=page_footer)


def main() -> int:
    try:
        DOCS.mkdir(parents=True, exist_ok=True)
        data = load_report_data()
        validate_questions(data["questions"])
        ctx = report_context(data)
        markdown = markdown_report(ctx)
        MARKDOWN_PATH.write_text(markdown, encoding="utf-8")
        HTML_PATH.write_text(markdown_to_html(markdown), encoding="utf-8")
        build_pdf(ctx)
    except (OSError, RuntimeError, subprocess.SubprocessError, json.JSONDecodeError) as error:
        print(f"Report generation failed: {error}", file=sys.stderr)
        return 1

    print(f"Generated {MARKDOWN_PATH.relative_to(ROOT)}")
    print(f"Generated {HTML_PATH.relative_to(ROOT)}")
    print(f"Generated {PDF_PATH.relative_to(ROOT)}")
    print(
        f"Decision cohort: {count(ctx['post']['total']['deliveredOrders'])} delivered orders; "
        f"{count(ctx['post']['night']['deliveredOrders'])} post-launch night orders."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
