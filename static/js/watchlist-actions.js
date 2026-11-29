/* Save a finished analysis to the SQLite watchlist (ROADMAP P1.4). */

import { $, getClientId, showToast } from "./util.js";
import { CLIENT_ID_KEY } from "./constants.js";

export async function saveToWatchlist(ticker, runId, note = "") {
  const button = $(`watch-${ticker}`);
  const noteEl = $(`watched-${ticker}`);
  if (button) button.disabled = true;
  try {
    const response = await fetch("/api/watchlist", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-ID": getClientId(CLIENT_ID_KEY),
      },
      body: JSON.stringify({ ticker, note, run_id: runId || null }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        (typeof body.detail === "string" && body.detail) || `échec (${response.status})`
      );
    }
    if (noteEl) {
      noteEl.textContent = body.already_watched
        ? "✓ Déjà suivi (référence conservée)"
        : "✓ Enregistré dans la liste de suivi";
      noteEl.classList.remove("hidden");
    }
    showToast(
      body.already_watched
        ? `${ticker} est déjà dans la liste de suivi`
        : `${ticker} enregistré dans la liste de suivi`
    );
    if (button) {
      button.textContent = "Suivi";
      button.disabled = true;
    }
  } catch (error) {
    showToast(`Impossible d'enregistrer ${ticker} : ${error.message}`, true);
    if (button) button.disabled = false;
  }
}
