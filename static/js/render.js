/* Rendering: live progress cards, the summary table, and result cards
   with their trust metadata (P0.1), evidence, sources, and chat wiring. */

import {
  EVIDENCE_META, ICONS, OUTLOOK_LABELS, RESEARCH_KEYS, STAGE_LABELS,
} from "./constants.js";
import { activeAgents, depthProfile } from "./options.js";
import { state } from "./state.js";
import { saveToWatchlist } from "./watchlist-actions.js";
import { attachPaperOrder } from "./broker-actions.js";
import { loadPriceChart } from "./price-chart.js";
import { retryTicker } from "./tickers.js";
import { sendChatMessage, setChatOpen, toggleChat } from "./chat.js";
import { toggleTeacher } from "./teacher.js";
import { toggleEconomists } from "./economists.js";
import {
  $, decisionBadge, escapeAttr, escapeHtml, fmtCostUsd, fmtMoney, fmtUsd, formatDate, formatDateTime, safeUrl, t,
} from "./util.js";

export function labelFor(agent, signal, confidence) {
  if (agent === "bull" || agent === "bear" || agent.endsWith("_rebuttal")) return `${Math.round((confidence ?? 0) * 100)}%`;
  const map = {
    bullish: t("Haussier", "Bullish"),
    bearish: t("Baissier", "Bearish"),
    neutral: t("Neutre", "Neutral"),
    positive: t("Positif", "Positive"),
    negative: t("Négatif", "Negative"),
    unknown: t("n/d", "n/a"),
  };
  return map[signal] || signal || t("n/d", "n/a");
}

// Shared tone for verdict pills, icon tints, and evidence accents: green for
// bullish sides, red for bearish, amber for a HOLD decision, gray for no lean.
function verdictTone(signal) {
  const s = String(signal || "").toLowerCase();
  if (s === "bullish" || s === "positive" || s === "buy") return "up";
  if (s === "bearish" || s === "negative" || s === "sell") return "down";
  if (s === "hold") return "hold";
  return "flat";
}

export function convictionLabel(confidence) {
  const pct = Math.round((confidence || 0) * 100);
  if (pct >= 70) return t("Preuves solides", "Strong evidence");
  if (pct >= 50) return t("Preuves modérées", "Moderate evidence");
  return t("Preuves faibles", "Low evidence");
}

// Historical outcome rates for this decision + evidence bucket, or an honest
// "unavailable" while the mature sample is too small (P0.1 -> P1.1). Fetched
// after the card renders so grading data never delays the decision brief.
// Skipped on incognito runs: the saved track record is the user's history,
// and incognito must not read it either.
function fetchTrackRecord(analysis) {
  if (analysis.error || state.runIncognito) return;
  const params = new URLSearchParams({
    decision: analysis.decision || "HOLD",
    confidence: String(analysis.confidence ?? 0),
    outlook: state.outlook,
    depth: state.depth,
  });
  const pct = (value) => `${Math.round(Number(value) * 100)}%`;
  const signedPct = (value) => `${Number(value) >= 0 ? "+" : ""}${Number(value).toFixed(1)}%`;
  fetch(`/api/calibration?${params}`)
    .then((response) => (response.ok ? response.json() : null))
    .then((record) => {
      const cell = $(`track-record-${analysis.ticker}`);
      if (!cell || !record) return;
      if (!record.available) {
        cell.textContent = t(
          `Historique indisponible · ${record.n_mature} appel${record.n_mature === 1 ? "" : "s"} arrivé${record.n_mature === 1 ? "" : "s"} à échéance (${record.min_observations} requis)`,
          `Track record unavailable · ${record.n_mature} mature call${record.n_mature === 1 ? "" : "s"} (${record.min_observations} needed)`,
        );
        return;
      }
      cell.textContent = record.decision === "HOLD"
        ? t(
          `Historique : hausses manquées ${pct(record.missed_upside_rate)} · baisses évitées ${pct(record.avoided_downside_rate)} · n=${record.n_mature}`,
          `Track record: missed upside ${pct(record.missed_upside_rate)} · avoided downside ${pct(record.avoided_downside_rate)} · n=${record.n_mature}`,
        )
        : t(
          `Historique : ${pct(record.directional_hit_rate)} de réussite · alpha moyen ${signedPct(record.mean_alpha_pct)} · n=${record.n_mature}`,
          `Track record: ${pct(record.directional_hit_rate)} directional hit · mean alpha ${signedPct(record.mean_alpha_pct)} · n=${record.n_mature}`,
        );
    })
    .catch(() => {});
}

// Compact signal split from the analyst results themselves - no extra LLM call.
function signalSplit(analysis) {
  const counts = { bullish: 0, neutral: 0, bearish: 0 };
  let available = 0;
  for (const key of RESEARCH_KEYS) {
    const signal = analysis?.[key]?.signal;
    if (!signal) continue;
    available += 1;
    if (signal === "bullish" || signal === "positive") counts.bullish += 1;
    else if (signal === "bearish" || signal === "negative") counts.bearish += 1;
    else counts.neutral += 1;
  }
  return { counts, available };
}

function splitLabel(split) {
  return `${split.counts.bullish} ${t("haussier", "bullish")} / ${split.counts.neutral} ${t("neutre", "neutral")} / ${split.counts.bearish} ${t("baissier", "bearish")}`;
}

// Estimated model cost from the server's per-result estimate (app/cost.py):
// a floor ("at least") when a model has no known list price, hidden in mock
// mode where no tokens are recorded.
function runCostSummary(analyses) {
  const estimates = analyses
    .map((analysis) => analysis.cost_estimate)
    .filter((estimate) => estimate && Object.keys(estimate.by_role || {}).length);
  if (!estimates.length) return "";
  const total = estimates.reduce((sum, estimate) => sum + Number(estimate.total_usd || 0), 0);
  const unpriced = [...new Set(estimates.flatMap((estimate) => estimate.unpriced_models || []))];
  if (unpriced.length) {
    return t(
      ` Coût estimé des modèles pour cette analyse : au moins ${fmtCostUsd(total)} (tarif inconnu pour ${unpriced.map(escapeHtml).join(", ")}).`,
      ` Estimated model cost for this run: at least ${fmtCostUsd(total)} (no known price for ${unpriced.map(escapeHtml).join(", ")}).`,
    );
  }
  return t(
    ` Coût estimé des modèles pour cette analyse : ${fmtCostUsd(total)} (tarifs fournisseurs au ${escapeHtml(estimates[0].prices_as_of || "")}).`,
    ` Estimated model cost for this run: ${fmtCostUsd(total)} at provider list prices as of ${escapeHtml(estimates[0].prices_as_of || "")}.`,
  );
}

// Data age is recomputed at view time from as_of, so a restored or cached run
// never looks fresher than it is. Staleness reuses the outlook-specific
// threshold the server recorded in data_quality.
function dataAgeHours(analysis) {
  if (!analysis.as_of) return null;
  const stamp = new Date(analysis.as_of);
  if (Number.isNaN(stamp.getTime())) return null;
  return Math.max(0, (Date.now() - stamp.getTime()) / 3600000);
}

function ageLabel(hours) {
  if (hours == null) return t("Inconnu", "Unknown");
  if (hours < 1) return t(`il y a ${Math.max(1, Math.round(hours * 60))} min`, `${Math.max(1, Math.round(hours * 60))}m old`);
  if (hours < 48) return t(`il y a ${hours.toFixed(1)} h`, `${hours.toFixed(1)}h old`);
  return t(`il y a ${Math.round(hours / 24)} j`, `${Math.round(hours / 24)}d old`);
}

function staleInfo(analysis) {
  const threshold = analysis.data_quality?.stale_after_hours;
  const hours = dataAgeHours(analysis);
  return { hours, stale: threshold != null && hours != null && hours > threshold };
}

// Falls back to the live depth profile for runs persisted before data_quality.
function coverageInfo(analysis) {
  const dq = analysis.data_quality;
  const split = signalSplit(analysis);
  const serverRecorded = Array.isArray(dq?.expected_analysts) && dq.expected_analysts.length > 0;
  return {
    expected: serverRecorded ? dq.expected_analysts.length : depthProfile().research.length,
    available: serverRecorded ? (dq.available_analysts || []).length : split.available,
    split,
  };
}

// The deterministic risk gate can override the manager; show both calls.
function gateChanged(analysis) {
  return Boolean(analysis.manager_decision && analysis.manager_decision !== analysis.decision);
}

function gateLine(analysis) {
  if (!gateChanged(analysis)) return "";
  return `${t("Gérant", "Manager")} : ${analysis.manager_decision} -> Final : ${analysis.decision}`;
}

function downgradeFlag(analysis) {
  return (analysis.risk_flags || []).find((flag) => String(flag).startsWith("downgraded")) || "";
}

// Correlated-exposure warning (roadmap P1.3): warning-only, so it renders as
// context next to the risk flags; "ok" and un-checked runs show nothing.
function concentrationBlock(analysis) {
  const c = analysis.concentration;
  if (!c || c.status === "ok") return "";
  const title = c.status === "high" ? t("Alerte de concentration", "Concentration warning") : t("Concentration inconnue", "Concentration unknown");
  return `<div class="risk-flags concentration"><strong>${title}</strong><span>⚠ ${escapeHtml(c.detail || "")}</span></div>`;
}

function forecastHorizonLabel(analysis) {
  const horizon = Number(analysis.forecast_horizon_days) || 5;
  if (horizon === 1) return t("Prévision séance suivante", "Next-session forecast");
  if (horizon >= 42) return t("Prévision 3 mois", "3-month forecast");
  if (horizon >= 10) return t("Prévision 1 mois", "1-month forecast");
  return t(`Prévision ${horizon} j`, `${horizon}-day forecast`);
}

function forecastMethodLabel(analysis) {
  if (analysis.forecast_method === "timegpt-1") return "TimeGPT";
  if (String(analysis.forecast_method || "").startsWith("bako-")) return "TimesFM via Bako";
  if (analysis.forecast_trend_r2 != null) return `${t("Ajustement local R²", "Local fit R²")} ${Number(analysis.forecast_trend_r2).toFixed(2)}`;
  return "Local";
}

function forecastBandNote(analysis) {
  // Noise-band context so a red -2% forecast next to a BUY stops looking
  // contradictory: inside +/-1 sigma it is statistical noise, not a signal.
  if (analysis.forecast_band_pct == null) return "";
  const z = analysis.forecast_z;
  const beyond = z != null && Math.abs(z) >= 1;
  return ` · ${t("bruit", "noise")} ±${Number(analysis.forecast_band_pct).toFixed(1)}%${z == null ? "" : ` (z ${z >= 0 ? "+" : ""}${Number(z).toFixed(2)})`}${beyond ? t(" · hors bande", " · beyond band") : ""}`;
}

export function renderSummaryTable() {
  const analyses = [...state.tickers.values()].map((entry) => entry.analysis).filter(Boolean);
  const panel = $("summary-panel");
  panel.innerHTML = "";
  if (!analyses.length) return;
  const table = document.createElement("table");
  table.id = "summary-table";
  table.className = "stack";
  table.innerHTML = `
    <caption>${t("Synthèse des décisions", "Decision summary")} · ${t("horizon", "outlook")} ${OUTLOOK_LABELS[state.outlook] || state.outlook} · ${t("profondeur", "depth")} ${depthProfile().label}</caption>
    <thead><tr><th scope="col">Ticker</th><th scope="col">${t("Décision", "Call")}</th><th scope="col" class="num">${t("Prix", "Price")}</th><th scope="col">${t("Âge données", "Data age")}</th><th scope="col">${t("Couverture", "Coverage")}</th><th scope="col">${t("Risque", "Risk")}</th><th scope="col"><span class="sr-only">Action</span></th></tr></thead>
    <tbody>${analyses.map((analysis) => {
      const flags = analysis.risk_flags || [];
      const entry = state.tickers.get(analysis.ticker);
      const age = staleInfo(analysis);
      const cov = coverageInfo(analysis);
      const gated = gateChanged(analysis);
      const gateFlag = downgradeFlag(analysis);
      const riskCell = analysis.error
        ? `<span class="flag-warn">${t("⚠ Indisponible", "⚠ Unavailable")}</span>`
        : gated
          ? `<span class="flag-warn" title="${escapeAttr(gateFlag)}">⚠ ${escapeHtml(gateFlag)}</span>`
          : flags.length
            ? `<span class="flag-warn">⚠ ${flags.length} ${t(`alerte${flags.length > 1 ? "s" : ""}`, `flag${flags.length > 1 ? "s" : ""}`)}</span>`
            : `<span class="flag-ok">${t("✓ Aucun", "✓ Clear")}</span>`;
      return `<tr>
        <td data-label="Ticker"><strong>${escapeHtml(analysis.ticker)}</strong></td>
        <td data-label="${escapeAttr(t("Décision", "Call"))}">${decisionBadge(analysis.decision)}${gated ? `<span class="gate-chip">${t("ajusté risque", "risk-adjusted")}</span>` : ""}<small>${convictionLabel(analysis.confidence)} · ${Math.round((analysis.confidence || 0) * 100)}%</small></td>
        <td data-label="${escapeAttr(t("Prix", "Price"))}" class="num">${analysis.price != null ? `$${Number(analysis.price).toFixed(2)}` : t("Non disponible", "Not available")}</td>
        <td data-label="${escapeAttr(t("Âge données", "Data age"))}">${age.stale ? '<span class="flag-warn">' : ""}${ageLabel(age.hours)}${age.stale ? ` · ${t("obsolète", "stale")}</span>` : ""}<small>${analysis.as_of ? escapeHtml(formatDateTime(analysis.as_of)) : t("aucun horodatage", "no timestamp")}${entry?.cached ? ` · ${t("en cache", "cached")}` : ""}</small></td>
        <td data-label="${escapeAttr(t("Couverture", "Coverage"))}" class="cov">${analysis.error ? t("n/d", "n/a") : `${cov.available}/${cov.expected} ${t("analystes", "analysts")}`}${!analysis.error && cov.split.available ? `<small>${splitLabel(cov.split)}</small>` : ""}</td>
        <td data-label="${escapeAttr(t("Risque", "Risk"))}">${riskCell}</td>
        <td data-label="Action"><button class="table-open-btn" type="button" data-open-ticker="${escapeAttr(analysis.ticker)}">${t("Voir le détail", "View evidence")}</button></td>
      </tr>`;
    }).join("")}</tbody>`;
  $("summary-panel").appendChild(table);
  $("summary-panel").insertAdjacentHTML("beforeend", `<p class="results-help"><strong>${t("Confiance = solidité des preuves, pas probabilité de gain.", "Confidence = evidence strength, not profit odds.")}</strong> ${t("Simulation pédagogique, pas un conseil d'investissement.", "Educational simulation, not advice.")}${state.runIncognito ? t(" Analyse incognito : rien n'a été enregistré — téléchargez le rapport avant de fermer cette page.", " Incognito run: nothing was saved - download the report before closing this page.") : ""}${runCostSummary(analyses)}</p>`);
  $("summary-panel").querySelectorAll("[data-open-ticker]").forEach((button) => button.addEventListener("click", () => openResult(button.dataset.openTicker)));
}

export function renderProgressCard(ticker) {
  const card = document.createElement("article");
  card.className = "ticker-card";
  card.id = `live-${ticker}`;
  card.setAttribute("aria-labelledby", `live-title-${ticker}`);
  const agents = activeAgents();
  // Stage headers group the roster into Research / Debate / Decision, so the
  // progress card reads as a narrative instead of a flat list of ten rows.
  const agentCells = agents.map((agent, index) => {
    const stageHeader = !index || agents[index - 1].stage !== agent.stage
      ? `<div class="stage-row">${escapeHtml(STAGE_LABELS[agent.stage] || agent.stage)}</div>`
      : "";
    return `${stageHeader}
      <div class="agent-cell" id="cell-${ticker}-${agent.key}">
        <div class="agent-row" data-agent="${agent.key}">
          <span class="agent-left"><span class="agent-icon">${ICONS[agent.key]}</span><span class="agent-name">${agent.label}</span></span>
          <span class="stream-hint" hidden>▶</span>
          <span class="status" id="status-${ticker}-${agent.key}"><span class="icon" aria-hidden="true"></span>${t("En attente", "Waiting")}</span>
        </div>
        <div class="stream-pane" id="stream-${ticker}-${agent.key}" hidden><pre id="stream-pre-${ticker}-${agent.key}"></pre></div>
      </div>`;
  }).join("");
  card.innerHTML = `
    <div class="ticker-head"><span class="tk" id="live-title-${ticker}">${escapeHtml(ticker)} <span class="px" id="px-${ticker}">${t("récupération des données…", "fetching data…")}</span></span><span class="src" id="src-${ticker}"></span><span class="muted prog-count" id="progc-${ticker}">0/${agents.length}</span></div>
    <div class="run-progress" id="progress-${ticker}" role="progressbar" aria-label="${escapeAttr(t(`Progression de l'analyse pour ${ticker}`, `${ticker} analysis progress`))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">${agents.map((agent) => `<span class="seg" data-agent="${escapeAttr(agent.key)}"></span>`).join("")}</div>
    ${agentCells}`;
  $("live-grid").appendChild(card);
  // Once an agent streams tokens, its row becomes a toggle for the pane.
  card.querySelectorAll(".agent-row[data-agent]").forEach((row) => {
    const toggle = () => toggleStreamPane(ticker, row.dataset.agent);
    row.addEventListener("click", toggle);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggle();
      }
    });
  });
}

export function toggleStreamPane(ticker, agentKey) {
  const cell = $(`cell-${ticker}-${agentKey}`);
  const pane = $(`stream-${ticker}-${agentKey}`);
  // A row is clickable once it streams tokens or holds a finished summary.
  if (!cell || !pane || (!cell.classList.contains("has-stream") && !cell.classList.contains("has-peek"))) return;
  const open = pane.hidden;
  pane.hidden = !open;
  cell.classList.toggle("open", open);
  const row = cell.querySelector(".agent-row");
  row.setAttribute("aria-expanded", String(open));
  const hint = row.querySelector(".stream-hint");
  if (hint) hint.textContent = open ? "▼" : "▶";
  if (open) pane.scrollTop = pane.scrollHeight;
}

export function setHeader(ticker, price, name, sources) {
  const priceElement = $(`px-${ticker}`);
  const sourceElement = $(`src-${ticker}`);
  if (priceElement && price != null) priceElement.textContent = `$${Number(price).toFixed(2)}`;
  else if (priceElement && name) priceElement.textContent = name;
  if (sourceElement && sources) {
    const forecastSource = sources.forecast === "bako" ? "Bako TimesFM" : sources.forecast === "timegpt" ? "Nixtla TimeGPT" : sources.forecast === "local" ? t("prévision locale", "local forecast") : null;
    const socialSource = sources.social === "olostep" ? "reddit/stocktwits" : sources.social === "proxy" ? t("proxy foule", "crowd proxy") : null;
    const unique = [...new Set([sources.prices, sources.fundamentals, sources.news, socialSource, forecastSource].filter((source) => source && source !== "none"))];
    const label = unique.length ? `via ${unique.join(" + ")}` : "";
    sourceElement.textContent = label;
    // The line is clamped to one row; the full list stays on hover.
    sourceElement.title = label;
  }
}

export function setAgentStatus(ticker, agent, statusClass, text, duration, signal, title = "") {
  const element = $(`status-${ticker}-${agent}`);
  if (!element) return;
  element.className = `status ${statusClass}`;
  element.title = title || "";
  const durationText = duration ? `${Number(duration).toFixed(1)}s` : "";
  const tone = statusClass === "done" && signal ? verdictTone(signal) : "";
  const cell = $(`cell-${ticker}-${agent}`);
  if (cell) {
    cell.classList.remove("tone-up", "tone-down", "tone-hold", "tone-flat");
    if (tone) cell.classList.add(`tone-${tone}`);
  }
  // Completed agents show their verdict as a tinted pill; the state dot drops
  // out there because the pill's color already carries it. Other states keep
  // the plain label. Visual progress only: the overall status live region
  // announces ticker results, so per-agent starts/completions are not
  // spoken (P0.3).
  const durationMarkup = durationText ? `<span class="status-duration">${durationText}</span>` : "";
  element.innerHTML = tone
    ? `<span class="verdict ${tone}">${escapeHtml(text)}</span>${durationMarkup}`
    : `<span class="icon" aria-hidden="true"></span><span class="status-label">${escapeHtml(text)}</span>${durationMarkup}`;
}

function signalClass(signal) { return `sig-${String(signal || "unknown").toLowerCase()}`; }

function evidenceCard(title, result, agent) {
  const signal = result?.signal || "unknown";
  const confidence = Math.round((result?.confidence || 0) * 100);
  return `<article class="evidence-card tone-${verdictTone(signal)}"><div class="mc-title">${escapeHtml(title)}</div><div class="mc-sig ${signalClass(signal)}">${escapeHtml(labelFor(agent, signal, result?.confidence))}</div><div class="conf-bar" role="img" aria-label="${escapeAttr(t(`Confiance ${confidence}%`, `Confidence ${confidence}%`))}"><span style="width:${confidence}%"></span></div><p class="mc-sum">${escapeHtml(result?.summary || t("Aucun élément renvoyé.", "No evidence returned."))}</p></article>`;
}

function providerText(providers) {
  const values = Object.entries(providers || {}).filter(([, value]) => value && value !== "none");
  return values.length ? values.map(([kind, provider]) => `${kind}: ${provider}`).join(" · ") : t("Métadonnées des fournisseurs indisponibles", "Provider metadata unavailable");
}

function renderSources(references) {
  const sources = (references || []).filter((source) => source && source.title);
  if (!sources.length) return `<p class="empty-sources">${escapeHtml(t("Aucune source liée pour cette analyse.", "No linked sources for this run."))}</p>`;
  return `<ul class="source-list">${sources.map((source) => {
    const url = safeUrl(source.url);
    const title = escapeHtml(source.title);
    const titleMarkup = url ? `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${title}<span aria-hidden="true"> ↗</span><span class="sr-only"> (${t("ouvre dans un nouvel onglet", "opens in a new tab")})</span></a>` : `<span>${title}</span>`;
    return `<li>${titleMarkup}<div>${escapeHtml(source.provider || t("Éditeur inconnu", "Unknown publisher"))}${source.published_at ? ` · ${escapeHtml(formatDate(source.published_at))}` : ""}</div></li>`;
  }).join("")}</ul>`;
}

function renderTrackRecord(analysis, ticker) {
  const decisions = analysis.past_decisions || [];
  if (!decisions.length) return "";
  const pct = (value) => `${Number(value) >= 0 ? "+" : ""}${Number(value).toFixed(1)}%`;
  const rows = decisions.map((d) => {
    const graded = d.realized_return_pct != null;
    const outcome = graded
      ? `<strong>${pct(d.realized_return_pct)}</strong> ${t("sur", "over")} ${Number(d.window_days)}${t(" j", "d")}${d.alpha_vs_spy_pct != null ? ` · SPY ${pct(d.spy_return_pct)} · alpha <strong>${pct(d.alpha_vs_spy_pct)}</strong>` : ""}${d.mature ? "" : ` · ${t("fenêtre partielle", "partial window")}`}`
      : t("résultat en attente", "outcome pending");
    return `<li><div class="memory-line"><span>${escapeHtml(d.date)} ${decisionBadge(d.decision)} ${t("à", "at")} $${Number(d.price_at_decision).toFixed(2)}</span><span class="memory-outcome">${outcome}</span></div><small>${escapeHtml(d.reflection || "")}</small></li>`;
  }).join("");
  return `<section class="result-block" aria-labelledby="memory-title-${ticker}"><div class="block-heading"><h3 id="memory-title-${ticker}">${t("Décisions passées", "Past calls")}</h3></div><ul class="memory-list">${rows}</ul></section>`;
}

// Risk flags carry two weights: "action" flags changed the call or its size
// (downgrade, halving, caps, brake); "note" flags only report context (an
// analyst skipped, a provider unavailable). The UI marks them differently.
function flagKind(flag) {
  if (/skip|unavailable|not available/i.test(flag)) return "note";
  if (/downgrad|halv|cap|brake|block/i.test(flag)) return "action";
  return "note";
}

export function renderResultCard(analysis) {
  $("results-section").classList.remove("hidden");
  const ticker = analysis.ticker;
  const card = document.createElement("article");
  card.className = `result-card${analysis.error ? " result-error" : ""}`;
  card.id = `result-${ticker}`;
  const detailId = `result-detail-${ticker}`;
  const confidencePct = Math.round((analysis.confidence || 0) * 100);
  const flags = analysis.risk_flags || [];
  const forecastResult = analysis.forecast
    || (analysis.forecast_method
      ? null
      : { signal: "unknown", confidence: 0, summary: t("Cette analyse est antérieure à l'analyste Prévisions, aucune projection n'a été enregistrée.", "This run predates the Forecast analyst, so no projection was recorded.") });
  // Runs saved before the Sentiment analyst shipped have no "social" provider key.
  const sentimentResult = analysis.sentiment
    || (analysis.providers && !("social" in analysis.providers)
      ? { signal: "unknown", confidence: 0, summary: t("Cette analyse est antérieure à l'analyste Sentiment, aucune lecture sociale n'a été enregistrée.", "This run predates the Sentiment analyst, so no social reading was recorded.") }
      : null);
  const positionSize = analysis.suggested_size_usd || 10000;
  const asOf = analysis.as_of ? formatDateTime(analysis.as_of) : t("Horodatage indisponible", "Timestamp unavailable");
  const age = staleInfo(analysis);
  const cov = coverageInfo(analysis);
  const gated = gateChanged(analysis);
  const cachedRun = Boolean(state.tickers.get(ticker)?.cached);
  const fallbacks = analysis.data_quality?.provider_fallbacks || [];
  const tokens = analysis.token_usage || {};
  const costEst = analysis.cost_estimate || {};
  const costRoles = Object.keys(costEst.by_role || {});
  // Run metadata (tokens, model cost) becomes one muted footer line so the
  // investment facts lead the brief.
  const metaBits = [];
  if (tokens.total_tokens) {
    metaBits.push(t(
      `Tokens LLM ${Number(tokens.total_tokens).toLocaleString()} (${Number(tokens.prompt_tokens || 0).toLocaleString()} entrée + ${Number(tokens.completion_tokens || 0).toLocaleString()} sortie${tokens.reasoning_tokens ? ` + ${Number(tokens.reasoning_tokens).toLocaleString()} raisonnement` : ""})`,
      `LLM tokens ${Number(tokens.total_tokens).toLocaleString()} (${Number(tokens.prompt_tokens || 0).toLocaleString()} prompt + ${Number(tokens.completion_tokens || 0).toLocaleString()} completion${tokens.reasoning_tokens ? ` + ${Number(tokens.reasoning_tokens).toLocaleString()} reasoning` : ""})`,
    ));
  }
  if (costRoles.length) {
    metaBits.push(t(
      `coût modèle ${costEst.priced ? "~" : "au moins "}${fmtCostUsd(costEst.total_usd)} (${(costEst.unpriced_models || []).length ? `tarif inconnu pour ${costEst.unpriced_models.map(escapeHtml).join(", ")}` : `tarifs fournisseurs au ${escapeHtml(costEst.prices_as_of || "")}`})`,
      `model cost ${costEst.priced ? "~" : "at least "}${fmtCostUsd(costEst.total_usd)} (${(costEst.unpriced_models || []).length ? `no known price for ${costEst.unpriced_models.map(escapeHtml).join(", ")}` : `provider list prices as of ${escapeHtml(costEst.prices_as_of || "")}`})`,
    ));
  }
  // Per-stage wall times (P2.14): researchers overlap, so they can sum to
  // more than the run's duration.
  const stageBits = Object.entries(analysis.stage_timings_s || {}).map(
    ([stage, secs]) => `${stage === "data_fetch" ? t("données", "data") : stage} ${Number(secs).toFixed(1)}s`
  );
  if (stageBits.length) metaBits.push(`${t("temps par étape", "stage times")} : ${stageBits.join(", ")}`);
  const runMeta = metaBits.length ? `<p class="run-meta">${metaBits.join(" · ")}</p>` : "";
  const profile = depthProfile();
  // One bar shows which side of the debate is stronger. When a judge ran,
  // the strengths are its cross-examined calibration; otherwise they fall
  // back to the sides' own argued confidence. Widths are shares of the sum.
  const judged = analysis.judge != null;
  const bullConf = Math.round((analysis.judge?.bull_strength ?? analysis.bull?.confidence ?? 0) * 100);
  const bearConf = Math.round((analysis.judge?.bear_strength ?? analysis.bear?.confidence ?? 0) * 100);
  const bullShare = bullConf + bearConf > 0 ? Math.round((bullConf / (bullConf + bearConf)) * 100) : 50;
  const judgeVerdict = judged && analysis.judge.summary
    ? `<p class="judge-verdict"><strong>${t("Juge :", "Judge:")}</strong> ${escapeHtml(analysis.judge.summary)}</p>`
    : "";
  const skippedResearch = Object.keys(EVIDENCE_META).filter((key) => !profile.research.includes(key));
  const evidenceHtml = profile.research.map((key) => evidenceCard(
    EVIDENCE_META[key].title,
    key === "forecast" ? forecastResult : analysis[key],
    key,
  )).join("");
  const conditions = analysis.would_upgrade_if || analysis.would_downgrade_if
    ? `<div class="manager-conditions"><span class="eyebrow eyebrow-flat">${t("Ce qui ferait évoluer cette décision (ni alertes ni objectifs de prix)", "What would change this call - not alerts or price targets")}</span><div class="condition-cols">${analysis.would_upgrade_if ? `<p><strong>${t("Plus favorable si :", "Stronger call if:")}</strong> ${escapeHtml(analysis.would_upgrade_if)}</p>` : ""}${analysis.would_downgrade_if ? `<p><strong>${t("Moins favorable si :", "Weaker call if:")}</strong> ${escapeHtml(analysis.would_downgrade_if)}</p>` : ""}</div></div>`
    : "";
  // Repeat analyses lead with a deterministic `What changed` summary (P1.5).
  const changed = analysis.what_changed?.length
    ? `<div class="what-changed"><span class="eyebrow eyebrow-flat">${t("Ce qui a changé", "What changed")}</span><ul>${analysis.what_changed.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>${analysis.previous?.analyzed_at ? `<small class="muted">${t("par rapport à l'analyse du", "vs the call on")} ${escapeHtml(formatDateTime(analysis.previous.analyzed_at * 1000))}${analysis.previous.run_id ? ` · ${t("analyse", "run")} ${escapeHtml(analysis.previous.run_id)}` : ""}</small>` : ""}</div>`
    : "";
  // Experimental actions (settings: Experimentation tab); BTA_FEATURES is
  // filled by features.js, and the fetch resolves long before a card renders.
  // Incognito runs skip them: saving a run that the server never kept (and
  // must never keep) would only break, and trading is off by design.
  const compareLink = window.BTA_FEATURES?.compare && state.runId && !analysis.error && !state.runIncognito
    ? `<a class="secondary-btn compare-btn" href="/compare?items=${encodeURIComponent(`${state.runId}:${ticker}`)}">${t("Comparer", "Compare")}</a>`
    : "";
  const watchControls = window.BTA_FEATURES?.watchlist && !state.runIncognito
    ? (analysis.error
      ? `<span class="muted">${t("L'ajout à la liste de suivi nécessite une analyse terminée.", "Watchlist saves need a finished call.")}</span>`
      : `<button class="secondary-btn watch-btn" id="watch-${ticker}" type="button">${t("Enregistrer dans la liste de suivi", "Save to watchlist")}</button><span class="added-note hidden" id="watched-${ticker}" role="status"></span>`)
    : "";
  const tradeNote = state.runIncognito
    ? `<span class="muted">${t("Analyse incognito : ordres, sauvegarde et historique désactivés.", "Incognito run: trading, saving, and history are off.")}</span>`
    : (analysis.decision === "BUY" && analysis.price ? "" : `<span class="muted">${t("Les ordres simulés sont proposés sur les décisions BUY et sur les SELL de positions détenues.", "Paper orders are offered on BUY calls and on SELLs of held positions.")}</span>`);
  const printBtn = `<button class="secondary-btn print-btn" type="button">${t("Imprimer la synthèse", "Print brief")}</button>`;

  const ccy = analysis.currency || "USD";
  const priceText = analysis.price != null ? fmtMoney(analysis.price, ccy) : t("Indisponible", "Unavailable");
  const forecastText = analysis.forecast_price_5d != null
    ? `${fmtMoney(analysis.forecast_price_5d, ccy)} (${Number(analysis.forecast_change_5d_pct) >= 0 ? "+" : ""}${Number(analysis.forecast_change_5d_pct).toFixed(2)}%)`
    : t("Indisponible", "Unavailable");
  card.innerHTML = `
    <button class="result-summary" type="button" aria-expanded="false" aria-controls="${detailId}"><span class="result-identity"><span class="tk">${escapeHtml(ticker)}</span><span class="company">${escapeHtml(analysis.company_name || t("Nom de société indisponible", "Company name unavailable"))}</span></span><span class="summary-verdict">${decisionBadge(analysis.decision)}<span class="summary-strength" title="${escapeAttr(convictionLabel(analysis.confidence))}">${confidencePct}%</span>${gated ? `<span class="gate-chip">${t("ajusté risque", "risk-adjusted")}</span>` : !analysis.error && flags.length ? `<span class="summary-flags" title="${escapeAttr(flags.join(" · "))}">⚠ ${flags.length} ${t(`alerte${flags.length > 1 ? "s" : ""}`, `flag${flags.length > 1 ? "s" : ""}`)}</span>` : ""}</span><span class="summary-action">${t("Preuves et sources", "Evidence &amp; sources")} <span class="caret" aria-hidden="true">▶</span></span></button>
    <div class="decision-brief">
      ${changed}
      ${gated ? `<div class="gate-banner"><span class="gate-chip">${t("ajusté risque", "risk-adjusted")}</span><span class="gate-line">${escapeHtml(gateLine(analysis))}</span>${downgradeFlag(analysis) ? `<small>⚠ ${escapeHtml(downgradeFlag(analysis))}</small>` : ""}</div>` : ""}
      <div class="decision-facts"><div><span>${t("Prix actuel", "Current price")}</span><strong>${escapeHtml(priceText)}</strong></div><div><span>${forecastHorizonLabel(analysis)}</span><strong>${escapeHtml(forecastText)}</strong><small>${forecastMethodLabel(analysis)}${forecastBandNote(analysis)}</small></div><div><span>${t("Âge des données", "Data age")}</span><strong>${age.stale ? '<span class="flag-warn">' : ""}${ageLabel(age.hours)}${cachedRun ? ` · ${t("en cache", "cached")}` : ""}${age.stale ? ` · ${t("obsolète", "stale")}</span>` : ""}</strong><small>${escapeHtml(asOf)}</small></div><div><span>${t("Solidité des preuves", "Evidence strength")}</span><strong>${convictionLabel(analysis.confidence)} · ${confidencePct}%</strong><small id="track-record-${ticker}" class="track-record"></small></div><div><span>Horizon</span><strong>${OUTLOOK_LABELS[state.outlook] || state.outlook}</strong><small>${t(`Profondeur ${profile.label}`, `${profile.label} depth`)}</small></div><div><span>${t("Couverture analystes", "Analyst coverage")}</span><strong>${analysis.error ? t("n/d", "n/a") : `${cov.available}/${cov.expected} ${t("analystes", "analysts")}`}</strong>${!analysis.error && cov.split.available ? `<small>${splitLabel(cov.split)}</small>` : ""}${fallbacks.length ? `<small class="flag-warn">${fallbacks.map(escapeHtml).join(" · ")}</small>` : ""}</div><div><span>${t("Taille suggérée", "Suggested size")}</span><strong>${analysis.suggested_size_usd ? fmtUsd(analysis.suggested_size_usd) : t("Aucune position", "No position")}</strong></div></div>
      <div class="call-read">
        <div class="manager-conclusion"><span class="eyebrow">${t("Pourquoi cette décision", "Why this call")}</span><p class="thesis">${escapeHtml(analysis.summary || analysis.error || t("Aucun résumé du gérant renvoyé.", "No manager summary was returned."))}</p></div>
        ${conditions}
      </div>
      ${analysis.error ? `<div class="risk-flags"><strong>${t("Analyse indisponible", "Analysis unavailable")}</strong><span class="flag-action">⚠ ${escapeHtml(analysis.error)}</span></div>` : flags.length ? `<div class="risk-flags"><strong>${t("Alertes de risque", "Risk flags")}</strong>${flags.map((flag) => `<span class="flag-${flagKind(flag)}">${flagKind(flag) === "action" ? "⚠" : "ℹ"} ${escapeHtml(flag)}</span>`).join("")}</div>` : `<div class="risk-clear"><span aria-hidden="true">✓</span> ${t("Aucune règle de risque déclenchée.", "No risk rules were triggered.")}</div>`}
      ${concentrationBlock(analysis)}
      ${runMeta}
    </div>
    ${analysis.error ? "" : `
    <div class="teacher">
      <button class="chat-toggle teacher-toggle" id="teacher-toggle-${ticker}" type="button" aria-expanded="false" aria-controls="teacher-panel-${ticker}"><span class="chat-toggle-icon" aria-hidden="true">🎓</span>${t("Expliquer simplement", "Explain simply")}</button>
      <div class="teacher-panel" id="teacher-panel-${ticker}" hidden>
        <div class="teacher-body" id="teacher-body-${ticker}" aria-live="polite"></div>
      </div>
    </div>
<div class="teacher economists">
  <button class="chat-toggle teacher-toggle" id="economists-toggle-${ticker}" type="button" aria-expanded="false" aria-controls="economists-panel-${ticker}"><span class="chat-toggle-icon" aria-hidden="true">⚖️</span>${t("Prudent vs Offensif", "Cautious vs Aggressive")}</button>
  <div class="teacher-panel" id="economists-panel-${ticker}" hidden>
    <div class="teacher-body" id="economists-body-${ticker}" aria-live="polite"></div>
  </div>
</div>
    <div class="chat-block">
      <button class="chat-toggle" id="chat-toggle-${ticker}" type="button" aria-expanded="false" aria-controls="chat-panel-${ticker}">
        <span class="chat-toggle-icon" aria-hidden="true">${ICONS.manager}</span>${t("Discuter avec le gérant", "Chat with Portfolio Manager")}
      </button>
      <div class="chat-panel" id="chat-panel-${ticker}" hidden>
        <div class="chat-messages" id="chat-msgs-${ticker}" role="log" aria-label="${escapeAttr(t(`Conversation avec le gérant de portefeuille au sujet de ${ticker}`, `Conversation with the portfolio manager about ${ticker}`))}"></div>
        <form class="chat-form" id="chat-form-${ticker}">
          <input id="chat-input-${ticker}" type="text" maxlength="2000" autocomplete="off"
                 placeholder="${escapeAttr(t("Posez une question, ex. devrais-je investir en dehors de mon portefeuille ?", "Ask anything, e.g. should I invest in this outside my portfolio?"))}"
                 aria-label="${escapeAttr(t(`Question pour le gérant au sujet de ${ticker}`, `Question for the portfolio manager about ${ticker}`))}">
          <button class="chat-send" id="chat-send-${ticker}" type="submit">${t("Envoyer", "Send")}</button>
        </form>
        <p class="chat-hint">${t("Appuyé sur les recherches de cette analyse · simulation pédagogique, pas un conseil", "Grounded in this run's research · educational simulation, not advice")}</p>
      </div>
    </div>`}
    <div class="result-detail" id="${detailId}" hidden>
      <section class="result-block price-context" aria-labelledby="price-title-${ticker}"><div class="block-heading"><h3 id="price-title-${ticker}">${t("Contexte des prix", "Price context")}</h3></div><div class="chart-holder" id="price-chart-${ticker}"><p class="hint">${t("Le graphique sur 6 mois se charge à l'ouverture de ce panneau.", "The six-month price chart loads when this panel opens.")}</p></div></section>
      <section class="result-block" aria-labelledby="debate-title-${ticker}"><div class="block-heading"><h3 id="debate-title-${ticker}">${t("Haussier vs baissier", "Bull vs bear")}</h3></div><div class="tug" role="img" aria-label="${escapeAttr(t(`Force du scénario haussier ${bullConf}% contre scénario baissier ${bearConf}%${judged ? ", calibré par le juge" : ""}`, `Bull case strength ${bullConf}% versus bear case strength ${bearConf}%${judged ? ", judge-calibrated" : ""}`))}"><span class="tug-bull" style="width:${bullShare}%"></span><span class="tug-bear" style="width:${100 - bullShare}%"></span></div><div class="tug-labels"><span class="tug-bull-label">▲ ${t("Haussier", "Bull")} ${bullConf}%</span><span class="tug-bear-label">${bearConf}% ${t("Baissier", "Bear")} ▼</span></div>${judgeVerdict}<div class="debate"><article class="debate-side bull-side"><div class="mc-title">▲ ${t("Thèse haussière", "Bull case")}</div><p class="mc-sum">${escapeHtml(analysis.bull?.summary || analysis.bull_case || t("Aucune thèse haussière renvoyée.", "No bull case was returned."))}</p></article><article class="debate-side bear-side"><div class="mc-title">▼ ${t("Thèse baissière", "Bear case")}</div><p class="mc-sum">${escapeHtml(analysis.bear?.summary || analysis.bear_case || t("Aucune thèse baissière renvoyée.", "No bear case was returned."))}</p></article></div></section>
      <section class="result-block" aria-labelledby="evidence-title-${ticker}"><div class="block-heading"><h3 id="evidence-title-${ticker}">${t("Éléments des analystes", "Analyst evidence")}</h3></div><div class="grid-3">${evidenceHtml}</div>${skippedResearch.length ? `<p class="hint">${t("Ignorés pour la rapidité :", "Skipped for speed:")} ${skippedResearch.map((key) => EVIDENCE_META[key].title).join(" · ")}</p>` : ""}</section>
      <section class="result-block sources-block" aria-labelledby="sources-title-${ticker}"><div class="block-heading"><h3 id="sources-title-${ticker}">Sources</h3><p>${escapeHtml(providerText(analysis.providers))}</p></div>${renderSources(analysis.source_references)}</section>
      ${renderTrackRecord(analysis, ticker)}
      <div class="result-actions">${tradeNote}<div class="add-row${window.BTA_FEATURES?.watchlist && !state.runIncognito ? " watch-row" : ""}">${watchControls}${compareLink}${printBtn}<button class="secondary-btn retry-btn" type="button">${t("Relancer", "Retry")} ${escapeHtml(ticker)}</button></div></div>
    </div>`;

  const existing = $(`result-${ticker}`);
  if (existing) existing.replaceWith(card); else $("results-list").appendChild(card);
  card.querySelector(".result-summary").addEventListener("click", () => toggleResult(card));
  // Escape closes the innermost open panel and returns focus to the control
  // that opened it (P0.3).
  card.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const chatPanel = $(`chat-panel-${ticker}`);
    if (chatPanel && !chatPanel.hidden) {
      setChatOpen(ticker, false);
      return;
    }
    const summary = card.querySelector(".result-summary");
    if (summary.getAttribute("aria-expanded") === "true") {
      toggleResult(card, false);
      summary.focus();
    }
  });
  card.querySelector(".retry-btn").addEventListener("click", () => retryTicker(ticker));
  card.querySelector(".print-btn").addEventListener("click", () => printBrief(card));
  // Paper order review step (P2.1): offered on non-error BUY calls, and on
  // SELL when the paper account holds the ticker. Appends itself only then.
  // Never on incognito runs: they cannot trade.
  if (!analysis.error && !state.runIncognito) {
    attachPaperOrder(card.querySelector(".result-actions"), analysis, state.runId || "");
  }
  if (!analysis.error && window.BTA_FEATURES?.watchlist && $(`watch-${ticker}`)) {
    $(`watch-${ticker}`).addEventListener("click", () => {
      const runId = state.runId || "";
      saveToWatchlist(ticker, runId);
    });
  }
  if (!analysis.error) {
    $(`chat-toggle-${ticker}`).addEventListener("click", () => toggleChat(ticker));
    $(`teacher-toggle-${ticker}`).addEventListener("click", () => toggleTeacher(ticker));
    $(`economists-toggle-${ticker}`).addEventListener("click", () => toggleEconomists(ticker));
    $(`chat-form-${ticker}`).addEventListener("submit", (event) => {
      event.preventDefault();
      sendChatMessage(ticker);
    });
    // A re-render (hydration, ticker_completed replay) must not lose the chat.
    if (state.chats.get(ticker)?.open) setChatOpen(ticker, true);
  }
  const entry = state.tickers.get(ticker);
  if (entry) entry.analysis = analysis;
  card._analysis = analysis;
  fetchTrackRecord(analysis);
}

export function toggleResult(card, forceOpen = null) {
  const summary = card.querySelector(".result-summary");
  const detail = card.querySelector(".result-detail");
  const open = forceOpen == null ? summary.getAttribute("aria-expanded") !== "true" : forceOpen;
  summary.setAttribute("aria-expanded", String(open));
  detail.hidden = !open;
  card.classList.toggle("open", open);
  // Price context fetches once, the first time the panel opens (P1.5).
  if (open && card._analysis && !card._analysis.error) {
    loadPriceChart(`price-chart-${card._analysis.ticker}`, card._analysis);
  }
}

// Print-friendly decision brief (P1.6): open the full detail so evidence,
// conditions, and sources are included, scope printing to this one card via
// body.printing-brief, and stamp run context plus the advice disclaimer onto
// the page. Navigation and interactive controls are stripped by print CSS.
function printBrief(card) {
  const analysis = card._analysis || {};
  toggleResult(card, true);
  const stamp = document.createElement("p");
  stamp.className = "print-stamp";
  stamp.textContent = [
    t("BetterTradingAgents — synthèse d'analyse", "BetterTradingAgents decision brief"),
    analysis.ticker || "",
    `${t("analysé", "analyzed")} ${analysis.as_of ? formatDateTime(analysis.as_of) : t("à une date inconnue", "at an unknown time")}`,
    `${t("imprimé le", "printed")} ${new Date().toLocaleString()}`,
    t("Simulation pédagogique de recherche, pas un conseil d'investissement.", "Educational research simulation, not investment advice."),
  ].filter(Boolean).join(" · ");
  card.appendChild(stamp);
  card.classList.add("print-target");
  document.body.classList.add("printing-brief");
  const cleanup = () => {
    card.classList.remove("print-target");
    document.body.classList.remove("printing-brief");
    stamp.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
  cleanup();
}

export function openResult(ticker) {
  const card = $(`result-${ticker}`);
  if (!card) return;
  toggleResult(card, true);
  card.querySelector(".result-summary").focus();
  card.scrollIntoView({ behavior: "smooth", block: "start" });
}
