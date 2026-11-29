/* Shared UI helpers, loaded before every page script (classic script, so both
   classic pages and ES modules can read window.BTA_UI). One implementation of
   the pieces every page needs: escaping, toasts, decision badges, client id,
   and the depth/outlook label maps. Pages must not define local copies again;
   scripts/check_ui.py fails when one grows back. */

(() => {
  "use strict";

  // Canonical depth labels, including the legacy aliases normalize_depth
  // accepts server-side (app/depth.py), so old saved runs never print raw
  // "medium"/"expert" keys.
  const LANG = document.documentElement.dataset.lang === "en" ? "en" : "fr";
  const t = (fr, en) => (LANG === "en" ? en : fr);
  const DEPTH_LABELS = { fast: t("Rapide", "Fast"), pro: "Pro", max: "Max", medium: "Pro", expert: "Max" };
  const OUTLOOK_LABELS = {
    day_trade: "Day trading",
    short_term: t("Court terme", "Short term"),
    long_term: t("Long terme", "Long term"),
  };
  const TICKER_PATTERN = /^[A-Z0-9.\-]{1,10}$/;
  const DECISION_META = {
    BUY: { className: "buy", icon: "\u25B2" },
    HOLD: { className: "hold", icon: "\u25A0" },
    SELL: { className: "sell", icon: "\u25BC" },
  };

  function escapeHtml(text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[ch]));
  }
  // Same rule as HTML text escaping; quotes are covered, so attribute
  // interpolation with double quotes is safe.
  const escapeAttr = escapeHtml;

  function getClientId(storageKey) {
    try {
      const existing = localStorage.getItem(storageKey);
      if (existing) return existing;
      const created = globalThis.crypto?.randomUUID
        ? globalThis.crypto.randomUUID()
        : `device_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(storageKey, created);
      return created;
    } catch (_) {
      return `device_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    }
  }

  function showToast(message, isError = false) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.className = `toast${isError ? " error" : ""}`;
    toast.setAttribute("role", isError ? "alert" : "status");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.add("hidden"), 4200);
  }

  function decisionBadge(decision) {
    if (!decision) return '<span class="muted">n/a</span>';
    const meta = DECISION_META[decision] || DECISION_META.HOLD;
    return `<span class="decision ${meta.className}"><span class="d-icon" aria-hidden="true">${meta.icon}</span>${escapeHtml(decision)}</span>`;
  }

  function evidenceLabel(confidence) {
    if (confidence == null) return t("n/d", "n/a");
    const pct = Math.round(confidence * 100);
    if (pct >= 70) return t("Preuves solides", "Strong evidence");
    if (pct >= 50) return t("Preuves modérées", "Moderate evidence");
    return t("Preuves faibles", "Low evidence");
  }

  function wireLanguageSwitch() {
    document.querySelectorAll(".lang-btn[data-lang]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextLang = btn.dataset.lang;
        if (!nextLang || nextLang === LANG) return;
        const buttons = [...document.querySelectorAll(".lang-btn")];
        buttons.forEach((b) => { b.disabled = true; });
        try {
          const response = await fetch("/api/settings", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ values: { app_language: nextLang }, clear_secrets: [] }),
          });
          const body = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(body.detail || `HTTP ${response.status}`);
          window.location.reload();
        } catch (err) {
          showToast(t("Impossible de changer la langue : ", "Could not switch language: ") + (err?.message || err), true);
          buttons.forEach((b) => { b.disabled = false; });
        }
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wireLanguageSwitch);
  } else {
    wireLanguageSwitch();
  }

  const CURRENCY_SYMBOLS = {
    USD: "$", EUR: "€", GBP: "£", GBp: "p", GBX: "p",
    CHF: "CHF ", JPY: "¥", CNY: "¥", HKD: "HK$", CAD: "CA$",
    AUD: "A$", SEK: "kr ", NOK: "kr ", DKK: "kr ", KRW: "₩",
    INR: "₹", BRL: "R$",
  };

  function currencySymbol(currency) {
    const code = String(currency || "USD").trim();
    return CURRENCY_SYMBOLS[code] || CURRENCY_SYMBOLS[code.toUpperCase()] || `${code.toUpperCase()} `;
  }

  function fmtMoney(value, currency = "USD", digits = 2) {
    if (value == null || !Number.isFinite(Number(value))) return t("n/d", "n/a");
    const n = Number(value);
    const code = String(currency || "USD").trim();
    const sym = currencySymbol(code);
    const num = n.toLocaleString(undefined, {
      minimumFractionDigits: code === "JPY" || code === "KRW" ? 0 : digits,
      maximumFractionDigits: code === "JPY" || code === "KRW" ? 0 : digits,
    });
    if (code === "EUR") return `${num} €`;
    if (code === "GBp" || code === "GBX") return `${num} p`;
    return `${sym}${num}`;
  }

  function fmtMoney0(value, currency = "USD") {
    return fmtMoney(value, currency, 0);
  }

  // Estimated model cost: single run totals are cents, so keep more decimals
  // until whole dollars make them noise.
  function fmtCostUsd(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return "$0";
    if (n < 1) return `$${n.toFixed(4)}`;
    if (n < 1000) return `$${n.toFixed(2)}`;
    return `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  }

  window.BTA_UI = {
    DECISION_META,
    DEPTH_LABELS,
    LANG,
    OUTLOOK_LABELS,
    TICKER_PATTERN,
    currencySymbol,
    decisionBadge,
    escapeAttr,
    escapeHtml,
    evidenceLabel,
    fmtCostUsd,
    fmtMoney,
    fmtMoney0,
    getClientId,
    showToast,
    t,
  };
})();
