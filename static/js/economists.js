import { CLIENT_ID_KEY } from "./constants.js";
import { state } from "./state.js";
import { $, escapeHtml, getClientId, showToast, t } from "./util.js";

const cache = new Map();

function renderOpinionText(text) {
  // Escape first, then allow only the limited **bold** convention.
  return escapeHtml(text || "")
    .replace(/\*\*(.+?)\*\*/gs, "<strong>$1</strong>")
    .replace(/\n/g, "<br>");
}

function renderDebate(debate) {
  const opinions = Array.isArray(debate?.opinions) ? debate.opinions : [];
  const cards = opinions.map((opinion) => `
    <article class="economist-card">
      <h4>${escapeHtml(opinion.label || opinion.school || t("Profil d’investisseur", "Investor profile"))}</h4>
      <p>${renderOpinionText(opinion.text)}</p>
    </article>`).join("");
  const synthesis = debate?.synthesis
    ? `<section class="economist-synthesis"><h4>${escapeHtml(t("Comment choisir selon votre profil", "How to choose for your profile"))}</h4><p>${renderOpinionText(debate.synthesis)}</p></section>`
    : "";
  return `${cards}${synthesis}` || `<p>${escapeHtml(t("Aucun avis n’a été renvoyé.", "No profile reading was returned."))}</p>`;
}

export async function toggleEconomists(ticker) {
  const panel = $(`economists-panel-${ticker}`);
  const button = $(`economists-toggle-${ticker}`);
  const body = $(`economists-body-${ticker}`);
  if (!panel || !button || !body) return;

  const isOpen = !panel.hidden;
  panel.hidden = isOpen;
  button.setAttribute("aria-expanded", String(!isOpen));
  if (isOpen || cache.has(ticker)) return;

  body.innerHTML = `<p class="teacher-loading">${escapeHtml(t("Comparaison des profils Prudent et Offensif…", "Comparing Cautious and Aggressive profiles…"))}</p>`;
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(state.runId)}/economists`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-ID": getClientId(CLIENT_ID_KEY),
      },
      body: JSON.stringify({ ticker }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.detail || response.statusText || `HTTP ${response.status}`);
    }
    const debate = await response.json();
    cache.set(ticker, debate);
    body.innerHTML = renderDebate(debate);
  } catch (error) {
    const message = error?.message || String(error);
    body.textContent = "";
    showToast(t(`Impossible d'obtenir la comparaison : ${message}`, `Could not get comparison: ${message}`));
  }
}
