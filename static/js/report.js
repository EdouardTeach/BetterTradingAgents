/* Incognito report download: a self-contained HTML file built in the browser
   from the in-memory run. The server kept nothing, so this file (or Print
   brief) is the only way to keep the report. */

import { EVIDENCE_META, OUTLOOK_LABELS } from "./constants.js";
import { depthProfile } from "./options.js";
import { state } from "./state.js";
import { escapeAttr, escapeHtml, LANG, safeUrl, showToast, t } from "./util.js";

const REPORT_CSS = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 40px 20px 64px; font: 14px/1.55 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #17202e; background: #f6f8fb; }
  main { max-width: 860px; margin: 0 auto; }
  header { border-bottom: 2px solid #17202e; padding-bottom: 14px; margin-bottom: 24px; }
  header h1 { margin: 0 0 6px; font-size: 20px; }
  header p { margin: 2px 0; color: #55607a; font-size: 12px; }
  h2 { font-size: 15px; margin: 28px 0 10px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  th, td { text-align: left; padding: 7px 9px; border-bottom: 1px solid #dde3ee; }
  th { color: #55607a; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
  .badge { font-weight: 700; padding: 2px 9px; border-radius: 6px; border: 1px solid; }
  .badge.BUY { color: #0d7a3d; border-color: #9fdcb8; background: #eafaf1; }
  .badge.HOLD { color: #96660a; border-color: #f2d493; background: #fdf6e6; }
  .badge.SELL { color: #b02a44; border-color: #f3b3c1; background: #fdeef1; }
  section.card { background: #fff; border: 1px solid #dde3ee; border-radius: 10px; padding: 16px 18px; margin-bottom: 14px; }
  .head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
  .head h3 { margin: 0; font-size: 16px; }
  .head .co { color: #55607a; font-size: 12px; }
  .facts { display: flex; flex-wrap: wrap; gap: 8px 26px; margin: 10px 0 4px; font-size: 13px; }
  .facts span { color: #55607a; font-size: 11px; display: block; }
  .thesis { margin: 10px 0 0; }
  .cases { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 10px; }
  .cases div { flex: 1 1 240px; border-left: 3px solid #9fdcb8; padding: 2px 0 2px 10px; }
  .cases div + div { border-left-color: #f3b3c1; }
  .cases strong { font-size: 12px; }
  .cases p { margin: 4px 0 0; font-size: 13px; }
  ul { margin: 8px 0; padding-left: 20px; }
  li { margin: 3px 0; }
  .sources li { font-size: 12px; }
  footer { margin-top: 30px; color: #55607a; font-size: 11px; }
  @media print { body { padding: 0; background: #fff; } section.card { break-inside: avoid; } }
`;

function forecastHorizonLabel(analysis) {
  const horizon = Number(analysis.forecast_horizon_days) || 5;
  if (horizon === 1) return t("Prévision séance suivante", "Next-session forecast");
  if (horizon >= 42) return t("Prévision 3 mois", "3-month forecast");
  if (horizon >= 10) return t("Prévision 1 mois", "1-month forecast");
  return t(`Prévision ${horizon} j`, `${horizon}-day forecast`);
}

function decisionBadge(decision) {
  return `<span class="badge ${escapeAttr(decision || "HOLD")}">${escapeHtml(decision || "HOLD")}</span>`;
}

function pct(value) {
  return value == null ? t("n/d", "n/a") : `${Math.round(Number(value) * 100)}%`;
}

function money(value) {
  return value == null ? t("n/d", "n/a") : `$${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function tickerSection(a) {
  const facts = [
    [t("Prix", "Price"), a.price != null ? `$${Number(a.price).toFixed(2)}` : t("n/d", "n/a")],
    [forecastHorizonLabel(a), a.forecast_price_5d != null
      ? `$${Number(a.forecast_price_5d).toFixed(2)} (${Number(a.forecast_change_5d_pct) >= 0 ? "+" : ""}${Number(a.forecast_change_5d_pct).toFixed(2)}%)`
      : t("n/d", "n/a")],
    [t("Solidité des preuves", "Evidence strength"), `${pct(a.confidence)} (${a.confidence >= 0.7 ? t("solide", "strong") : a.confidence >= 0.5 ? t("modérée", "moderate") : t("faible", "low")})`],
    [t("Taille suggérée", "Suggested size"), a.suggested_size_usd != null ? `${money(a.suggested_size_usd)} (${t("parité de volatilité ; aucun portefeuille consulté", "vol-parity; no portfolio was consulted")})` : t("Aucune position", "No position")],
    [t("Données au", "Data as of"), a.as_of || t("n/d", "n/a")],
  ];
  const evidence = Object.entries(EVIDENCE_META)
    .filter(([key]) => a[key])
    .map(([key, meta]) => {
      const result = a[key];
      return `<li><strong>${escapeHtml(meta.title)} :</strong> ${escapeHtml(String(result.signal || t("inconnu", "unknown")))} ${t("à", "at")} ${pct(result.confidence)} — ${escapeHtml(result.summary || "")}</li>`;
    })
    .join("");
  const debate = `
    <div class="cases">
      <div><strong>▲ ${t("Thèse haussière", "Bull case")}</strong><p>${escapeHtml(a.bull?.summary || a.bull_case || t("Aucune thèse haussière renvoyée.", "No bull case was returned."))}</p></div>
      <div><strong>▼ ${t("Thèse baissière", "Bear case")}</strong><p>${escapeHtml(a.bear?.summary || a.bear_case || t("Aucune thèse baissière renvoyée.", "No bear case was returned."))}</p></div>
    </div>`;
  const judge = a.judge?.summary ? `<p style="margin:10px 0 0"><strong>${t("Juge", "Judge")} :</strong> ${escapeHtml(a.judge.summary)}</p>` : "";
  const conditions = a.would_upgrade_if || a.would_downgrade_if
    ? `<ul>${a.would_upgrade_if ? `<li><strong>${t("Plus favorable si :", "Stronger call if:")}</strong> ${escapeHtml(a.would_upgrade_if)}</li>` : ""}${a.would_downgrade_if ? `<li><strong>${t("Moins favorable si :", "Weaker call if:")}</strong> ${escapeHtml(a.would_downgrade_if)}</li>` : ""}</ul>`
    : "";
  const flags = (a.risk_flags || []).length
    ? `<ul>${a.risk_flags.map((flag) => `<li>⚠ ${escapeHtml(flag)}</li>`).join("")}</ul>`
    : `<p style='margin:8px 0 0'>${escapeHtml(t("Aucune règle de risque déclenchée.", "No risk rules were triggered."))}</p>`;
  const sources = (a.source_references || []).length
    ? `<ul class="sources">${a.source_references.map((source) => {
        const url = safeUrl(source.url);
        return `<li>${url ? `<a href="${escapeAttr(url)}">${escapeHtml(source.title)}</a>` : escapeHtml(source.title)} - ${escapeHtml(source.provider || t("inconnu", "unknown"))}</li>`;
      }).join("")}</ul>`
    : "";
  return `
  <section class="card">
    <div class="head"><h3>${escapeHtml(a.ticker)}</h3><span class="co">${escapeHtml(a.company_name || "")}</span>${decisionBadge(a.decision)}${a.manager_decision && a.manager_decision !== a.decision ? `<span class="co">${escapeHtml(t(`le gérant a proposé ${a.manager_decision} ; la couche de risque l'a ajusté`, `manager called ${a.manager_decision}; the risk gate adjusted it`))}</span>` : ""}</div>
    <div class="facts">${facts.map(([label, value]) => `<div><span>${escapeHtml(label)}</span>${escapeHtml(value)}</div>`).join("")}</div>
    <p class="thesis"><strong>${t("Conclusion du gérant :", "Manager conclusion:")}</strong> ${escapeHtml(a.summary || a.error || t("Aucun résumé du gérant renvoyé.", "No manager summary was returned."))}</p>
    ${debate}${judge}${conditions}
    <h2>${t("Alertes de risque", "Risk flags")}</h2>${flags}
    ${evidence ? `<h2>${t("Éléments des analystes", "Analyst evidence")}</h2><ul>${evidence}</ul>` : ""}
    ${sources ? `<h2>Sources</h2>${sources}` : ""}
  </section>`;
}

export function downloadReport() {
  const analyses = [...state.tickers.values()].map((entry) => entry.analysis).filter(Boolean);
  if (!analyses.length) {
    showToast(t("Rien à télécharger pour le moment ; lancez d'abord une analyse.", "Nothing to download yet; run an analysis first."));
    return;
  }
  const generated = new Date().toLocaleString();
  const summaryRows = analyses.map((a) => `<tr>
      <td><strong>${escapeHtml(a.ticker)}</strong></td>
      <td>${decisionBadge(a.decision)}</td>
      <td>${pct(a.confidence)}</td>
      <td>${a.price != null ? `$${Number(a.price).toFixed(2)}` : t("n/d", "n/a")}</td>
      <td>${a.forecast_price_5d != null ? `$${Number(a.forecast_price_5d).toFixed(2)}` : t("n/d", "n/a")}</td>
      <td>${a.suggested_size_usd != null ? money(a.suggested_size_usd) : t("Aucune position", "No position")}</td>
    </tr>`).join("");
  const html = `<!DOCTYPE html>
<html lang="${LANG}"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(t("BetterTradingAgents rapport incognito", "BetterTradingAgents incognito report"))} - ${escapeHtml(analyses.map((a) => a.ticker).join(", "))}</title>
<style>${REPORT_CSS}</style></head>
<body><main>
<header>
  <h1>${escapeHtml(t("BetterTradingAgents · rapport incognito", "BetterTradingAgents incognito report"))}</h1>
  <p>${escapeHtml(analyses.map((a) => a.ticker).join(", "))} · ${escapeHtml(t("horizon", "outlook"))} ${escapeHtml(OUTLOOK_LABELS[state.outlook] || state.outlook)} · ${escapeHtml(t("profondeur", "depth"))} ${escapeHtml(depthProfile().label)}</p>
  <p>${escapeHtml(t(`Généré le ${generated} · Mode incognito : données de marché seules, aucun portefeuille consulté, rien d'enregistré sur le serveur. Simulation pédagogique, pas un conseil d'investissement.`, `Generated ${generated} · Incognito run: market data only, no portfolio was consulted, nothing was saved on the server. Educational simulation, not investment advice.`))}</p>
</header>
<h2>${t("Synthèse", "Summary")}</h2>
<table><thead><tr><th>Ticker</th><th>${t("Décision", "Call")}</th><th>${t("Preuves", "Evidence")}</th><th>${t("Prix", "Price")}</th><th>${t("Prévision 5 j", "5-day forecast")}</th><th>${t("Taille suggérée", "Suggested size")}</th></tr></thead>
<tbody>${summaryRows}</tbody></table>
<h2>${t("Synthèses de décision", "Decision briefs")}</h2>
${analyses.map(tickerSection).join("")}
<footer>${escapeHtml(t("Confiance = solidité des preuves, pas probabilité de gain. Ce rapport a été généré localement dans votre navigateur lors du téléchargement.", "Confidence = evidence strength, not profit odds. This report was generated locally in your browser at download time."))}</footer>
</main></body></html>`;
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${t("bta-rapport-incognito", "bta-incognito-report")}-${new Date().toISOString().slice(0, 16).replace("T", "-")}.html`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast(t("Rapport téléchargé ; rien n'a été conservé sur le serveur.", "Report downloaded; the server kept nothing."));
}
