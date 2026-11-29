/* Professeur d'économie : explication ELI5 de la décision d'un ticker. */

import { CLIENT_ID_KEY } from "./constants.js";
import { state } from "./state.js";
import { $, escapeHtml, getClientId, showToast, t } from "./util.js";

const cache = new Map();

function formatExplanation(text) {
  // Échapper d'abord, puis seulement transformer **gras** et sauts de ligne.
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export async function toggleTeacher(ticker) {
  const panel = $(`teacher-panel-${ticker}`);
  const button = $(`teacher-toggle-${ticker}`);
  const body = $(`teacher-body-${ticker}`);
  if (!panel || !button || !body) return;

  const willOpen = panel.hidden;
  panel.hidden = !willOpen;
  button.setAttribute("aria-expanded", String(willOpen));
  if (!willOpen) return;

  const key = `${state.runId}:${ticker}`;
  if (cache.has(key)) {
    body.innerHTML = formatExplanation(cache.get(key));
    return;
  }
  if (!state.runId) return;

  button.disabled = true;
  body.innerHTML = `<p class="teacher-loading" role="status">${escapeHtml(t("Le professeur prépare son explication…", "Preparing plain-English explanation…"))}</p>`;
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(state.runId)}/explain`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-ID": getClientId(CLIENT_ID_KEY),
      },
      body: JSON.stringify({ ticker }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || `${t("échec", "failed")} (${response.status})`);
    cache.set(key, payload.explanation);
    body.innerHTML = formatExplanation(payload.explanation);
  } catch (error) {
    body.innerHTML = "";
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
    showToast(t(`Impossible d'obtenir l'explication : ${error.message}`, `Could not get explanation: ${error.message}`));
  } finally {
    button.disabled = false;
  }
}