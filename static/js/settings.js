/* Settings page: renders the field spec from GET /api/settings as a sidebar
   section layout (grouped nav with live status dots) plus a sticky save bar.
   Saves go through POST /api/settings (live apply, no restart); Reset
   restores the .env defaults. Secret values are write-only: the server
   never returns them, so blank inputs mean "unchanged" and each secret has
   an explicit "clear" checkbox. */

const $ = (id) => document.getElementById(id);
const esc = window.BTA_UI.escapeHtml;
const showToast = window.BTA_UI.showToast;
const t = window.BTA_UI.t;

let spec = null;
let autopilot = null;
/* name -> the value the page loaded with, to detect real changes. */
let originals = {};
let activeTab = localStorage.getItem("bta_settings_tab") || "";


const SOURCE_TEXT = {
  keychain: t("trousseau du système", "system keychain"),
  db: t("base locale, non chiffrée", "local DB, unencrypted"),
  env: t("depuis .env / environnement", "from .env / env"),
  "not set": t("non défini", "not set"),
};

const ROLE_CARDS = {
  manager: t("Gérant", "Manager"),
  analysts: t("Analystes", "Analysts"),
  debate: t("Débat", "Debate"),
};

const ICONS = {
  llm: '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
  layers: '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
  globe: '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  search: '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  shield: '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  clock: '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  dollar: '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>',
  play: '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>',
  flask: '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 2h6M10 2v6L4.7 18.4A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.8-2.6L14 8V2"/><line x1="7.5" y1="14" x2="16.5" y2="14"/></svg>',
  ops: '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/></svg>',
};

/* A field's live value from the current spec payload (false before load). */
function fieldOn(name) {
  if (!spec) return false;
  for (const group of spec.groups) {
    for (const field of group.fields) if (field.name === name) return !!field.value;
  }
  return false;
}

/* The Experimentation tab exists only while its master toggle is on. */
function groupVisible(group) {
  return group.key !== "experimental" || fieldOn("experimental_features");
}

/* Sidebar grouping; keys match FIELD_GROUPS keys from the API. */
const NAV = [
  {
    caption: t("Connexions", "Connections"),
    items: [
      { key: "llm", label: "LLM" },
      { key: "llm_roles", label: t("Modèles par rôle", "Role models") },
      { key: "providers", label: t("Fournisseurs", "Providers") },
    ],
  },
  {
    caption: t("Recherche", "Research"),
    items: [
      { key: "analysis", label: t("Analyse", "Analysis") },
      { key: "risk", label: t("Risque", "Risk") },
      { key: "memory", label: t("Mémoire", "Memory") },
    ],
  },
  {
    caption: t("Trading simulé", "Paper trading"),
    items: [
      { key: "alpaca", label: t("Portefeuille", "Paper wallet") },
      { key: "autopilot", label: t("Pilote automatique", "Autopilot") },
    ],
  },
  {
    caption: t("Opérations", "Operations"),
    items: [
      { key: "ops", label: t("Opérations", "Operations") },
    ],
  },
  {
    caption: t("Expérimentation", "Experimentation"),
    items: [
      { key: "experimental", label: t("Expérimentation", "Experimentation") },
    ],
  },
];

const BLURBS = {
  llm: t("Le point d'accès compatible OpenAI appelé par chaque agent.", "The OpenAI-compatible endpoint every agent calls."),
  llm_roles: t("Les réglages par rôle fixent un modèle pour tout un rôle ; les sections par agent ci-dessous en ciblent un seul. Tout vide = le LLM global pour tous.", "Role overrides set a model for an entire role; the per-agent sections below target one agent. Leave blank for the global LLM."),
  providers: t("Sources de données de marché optionnelles ; chacune bascule sur une alternative sans clé.", "Optional market data providers; each falls back to a keyless alternative."),
  analysis: t("Quantité de recherche effectuée par une analyse.", "How much research an analysis runs, and active language."),
  risk: t("Garde-fous appliqués à chaque ACHAT, en part du capital.", "Guardrails applied to every BUY, as fractions of equity."),
  memory: t("Comment les décisions passées sont évaluées et réutilisées.", "How past calls are graded and reused."),
  alpaca: t("Portefeuille simulé local (actions Monde) ou compte Alpaca Paper (US) ; simulation uniquement.", "Local worldwide paper wallet or Alpaca US paper account; simulation only."),
  autopilot: t("Sessions programmées de recherche et de trading sur votre compte simulé.", "Scheduled research and paper-trading sessions."),
  ops: t("Sauvegardes programmées de la base du portefeuille ; un instantané est aussi pris au démarrage.", "Scheduled backups of the portfolio DB; a snapshot is also taken on startup."),
  experimental: t("Anciennes interfaces derrière une option ; désactivé par défaut.", "Retired UIs behind an opt-in; off by default."),
};

function allFields(payload) {
  const map = {};
  for (const group of payload.groups) {
    for (const field of group.fields) map[field.name] = field;
  }
  return map;
}

function inputId(name) {
  return `f-${name}`;
}

/* ---- controls ---------------------------------------------------------------- */

function fieldInput(field) {
  const id = inputId(field.name);
  const disabled = field.locked ? " disabled" : "";
  if (field.type === "bool") {
    return `<input type="checkbox" id="${id}"${disabled} data-name="${esc(field.name)}"${field.value ? " checked" : ""} aria-label="${esc(field.label)}">`;
  }
  if (field.choices.length) {
    const options = field.choices
      .map((choice) => `<option value="${esc(choice)}"${choice === field.value ? " selected" : ""}>${esc(choice)}</option>`)
      .join("");
    return `<select id="${id}"${disabled} data-name="${esc(field.name)}">${options}</select>`;
  }
  if (field.secret) {
    return `<input type="password" id="${id}"${disabled} data-name="${esc(field.name)}" autocomplete="off" ` +
      `placeholder="${field.configured ? t("inchangé", "unchanged") : t("non défini", "not set")}" aria-label="${esc(field.label)}">` +
      `<button type="button" class="reveal-btn" data-reveal="${esc(field.name)}" aria-label="${esc(t(`Afficher ou masquer ${field.label}`, `Show or hide ${field.label}`))}">${t("Afficher", "Show")}</button>`;
  }
  const type = field.type === "int" || field.type === "float" ? "number" : "text";
  const changedClass = String(field.value) !== String(field.default) ? ` class="changed"` : "";
  const step = field.type === "float" ? "any" : "1";
  const list = field.name === "llm_reasoning_effort" ? ` list="dl-reasoning"` : "";
  const placeholder = field.example ? ` placeholder="${esc(field.example)}"` : "";
  return `<input type="${type}" step="${step}"${list}${placeholder} id="${id}"${disabled} data-name="${esc(field.name)}"${changedClass} ` +
    `value="${esc(field.value == null ? "" : field.value)}" aria-label="${esc(field.label)}">`;
}

function fieldRow(field) {
  originals[field.name] = field.secret ? "" : field.value;
  let extra = "";
  if (field.secret) {
    const chipClass = field.source === "db" ? "db" : field.source === "keychain" ? "keychain" : "env";
    extra =
      `<span class="source-chip ${chipClass}" data-source="${esc(field.name)}">${SOURCE_TEXT[field.source] || field.source}</span>` +
      (field.configured && !field.locked
        ? `<label class="clear-secret"><input type="checkbox" data-clear="${esc(field.name)}">${t("effacer", "clear")}</label>`
        : "");
  } else if (field.locked) {
    extra = `<span class="source-chip env">${SOURCE_TEXT.env}</span>`;
  } else if (String(originals[field.name]) !== String(field.default)) {
    extra = `<span class="source-chip env">${t("modifié", "modified")}</span>`;
  }
  const hintText = field.locked ? `${field.hint || ""} ${t(`Modifiez ${field.env} dans .env ou l'environnement puis redémarrez pour changer cette valeur.`, `Edit ${field.env} in .env or the environment and restart to change this value.`)}` : field.hint;
  const hint = hintText ? `<span class="field-hint">${esc(hintText)}</span>` : "";
  /* The env var moves into the tooltip; the visible line shows a concrete
     example value so users know what the field expects. */
  const codeLine = field.example
    ? `<code title="${esc(t(`Variable d'env : ${field.env}`, `Env var: ${field.env}`))}">${t("ex.", "e.g.")} ${esc(field.example)}</code>`
    : `<code title="${esc(t(`Variable d'env : ${field.env}`, `Env var: ${field.env}`))}">${esc(field.env)}</code>`;
  return `
    <div class="field-row">
      <div class="field-label">
        <label for="${inputId(field.name)}">${esc(field.label)}</label>
        ${hint}
        ${codeLine}
      </div>
      <div class="field-input">
        ${fieldInput(field)}
        ${extra}
      </div>
    </div>`;
}

function sectionedFields(fields) {
  let html = "";
  let lastSection = "";
  for (const field of fields) {
    if (field.section && field.section !== lastSection) {
      html += `<h3 class="section-heading">${esc(field.section)}</h3>`;
    }
    lastSection = field.section;
    html += fieldRow(field);
  }
  return html;
}

/* The per-role overrides render as three side-by-side cards. */
function roleCards(fields) {
  const cards = Object.keys(ROLE_CARDS).map((role) => {
    const roleFields = fields.filter((field) => field.name.endsWith(`_${role}`));
    return `
      <div class="role-card">
        <h3>${esc(ROLE_CARDS[role])}</h3>
        ${roleFields.map(fieldRow).join("")}
      </div>`;
  });
  return `<div class="role-grid">${cards.join("")}</div>`;
}

function autopilotRow() {
  if (!autopilot) return "";
  return `
    <div class="field-row">
      <div class="field-label">
        <label for="f-autopilot-enabled">${t("Pilote automatique activé", "Autopilot enabled")}</label>
        <span class="field-hint">${t("Même interrupteur que la page portefeuille ; il est dans la base, donc la réinitialisation n'y touche pas.", "Same switch as the portfolio page; stored in the DB so reset leaves it untouched.")}</span>
        <code>automation_state (DB)</code>
      </div>
      <div class="field-input">
        <input type="checkbox" id="f-autopilot-enabled"${autopilot.enabled ? " checked" : ""} aria-label="${esc(t("Pilote automatique activé", "Autopilot enabled"))}">
        <span class="bool-label">${t("Les sessions nécessitent aussi le compte Alpaca et les garde-fous ci-dessous.", "Sessions also require the Alpaca account and guardrails below.")}</span>
      </div>
    </div>`;
}

/* ---- sidebar nav ---------------------------------------------------------------- */

function renderNav() {
  $("settings-nav").innerHTML = NAV.map((section) => {
    const items = section.items.filter((item) => {
      const group = spec && spec.groups.find((candidate) => candidate.key === item.key);
      return !group || groupVisible(group);
    });
    if (!items.length) return "";
    return `<span class="nav-caption">${esc(section.caption)}</span>` +
      items.map((item) =>
        `<button type="button" class="nav-item" id="tab-${esc(item.key)}" data-tab="${esc(item.key)}" ` +
        `aria-controls="panel-${esc(item.key)}" title="${esc(BLURBS[item.key] || "")}">` +
        `${ICONS[iconFor(item.key)]}` +
        `<span>${esc(item.label)}</span>` +
        `<span class="nav-dot" data-dot="${esc(item.key)}" hidden></span>` +
        `</button>`
      ).join("");
  }).join("");
}

function iconFor(key) {
  return { llm: "llm", llm_roles: "layers", providers: "globe", analysis: "search", risk: "shield", memory: "clock", alpaca: "dollar", autopilot: "play", ops: "ops", experimental: "flask" }[key];
}

function renderPanels() {
  $("panels").innerHTML = spec.groups
    .filter(groupVisible)
    .map((group) => {
      const body = group.key === "llm_roles"
        ? roleCards(group.fields.filter((field) => !field.section))
          + sectionedFields(group.fields.filter((field) => field.section))
        : `${group.key === "autopilot" ? autopilotRow() : ""}${sectionedFields(group.fields)}`;
      const blurb = BLURBS[group.key] ? `<span class="muted">${esc(BLURBS[group.key])}</span>` : "";
      return `<section class="card panel hidden" id="panel-${esc(group.key)}" aria-labelledby="tab-${esc(group.key)}">
        <div class="group-heading"><h2>${esc(group.label)}</h2>${blurb}</div>
        <div class="fields">${body}</div>
      </section>`;
    })
    .join("");
}

function switchTab(key) {
  const tabIds = spec.groups.filter(groupVisible).map((group) => group.key);
  if (!tabIds.includes(key)) key = tabIds[0];
  activeTab = key;
  localStorage.setItem("bta_settings_tab", key);
  for (const id of tabIds) {
    const selected = id === key;
    $(`tab-${id}`).setAttribute("aria-current", String(selected));
    $(`panel-${id}`).classList.toggle("hidden", !selected);
  }
}

/* ---- sidebar dots: one ready-state dot per section ------------------------------- */

function setDot(key, state, title) {
  const dot = document.querySelector(`[data-dot="${key}"]`);
  if (!dot) return;
  dot.hidden = !state;
  dot.className = `nav-dot ${state || ""}`;
  dot.title = title || "";
}

function updateNavDots() {
  const fields = allFields(spec);
  const llmOn = fields.llm_api_key.configured;
  setDot("llm", llmOn ? "ok" : "bad",
    llmOn ? t(`Agents actifs sur ${fields.llm_model.value}`, `Agents active on ${fields.llm_model.value}`) : t("Aucune clé LLM : l'app tourne en mode simulé", "No LLM key: app runs in mock mode"));

  const roleNames = ["llm_model_manager", "llm_model_analysts", "llm_model_debate",
    "llm_base_url_manager", "llm_base_url_analysts", "llm_base_url_debate",
    "llm_api_key_manager", "llm_api_key_analysts", "llm_api_key_debate"];
  const roleCount = roleNames.filter((name) => fields[name].secret
    ? fields[name].configured
    : String(fields[name].value || "").trim() !== "").length;
  setDot("llm_roles", roleCount ? "ok" : "off",
    roleCount ? t(`${roleCount} réglage${roleCount === 1 ? "" : "s"} par rôle défini${roleCount === 1 ? "" : "s"}`, `${roleCount} role override${roleCount === 1 ? "" : "s"} set`) : t("Chaque rôle utilise le LLM global", "Each role uses the global LLM"));

  const finnhubOn = fields.finnhub_api_key.configured;
  const newsSearchName = fields.olostep_api_key.configured
    ? "Olostep"
    : fields.tavily_api_key.configured
      ? "Tavily"
      : fields.firecrawl_api_key.configured
        ? "Firecrawl"
        : "";
  const bakoOn = fields.bako_api_key.configured;
  const anyProvider = finnhubOn || Boolean(newsSearchName) || bakoOn;
  if (!anyProvider) {
    setDot("providers", "off", t("Aucun fournisseur optionnel ; alternatives intégrées utilisées", "No optional providers; built-in fallbacks active"));
  } else if (finnhubOn && newsSearchName) {
    setDot("providers", "ok", bakoOn
      ? t(`Fournisseurs actifs : Finnhub, ${newsSearchName}, Bako`, `Active providers: Finnhub, ${newsSearchName}, Bako`)
      : t(`Fournisseurs actifs : Finnhub, ${newsSearchName} (prévisions locales actives)`, `Active providers: Finnhub, ${newsSearchName} (local forecast active)`));
  } else {
    const missing = [];
    if (!finnhubOn) missing.push("Finnhub");
    if (!newsSearchName) missing.push(t("Recherche actualités (Olostep/Tavily/Firecrawl)", "News search (Olostep/Tavily/Firecrawl)"));
    setDot("providers", "warn", `${t("Non défini", "Not set")}: ${missing.join(", ")}`);
  }

  const isLocal = fields.paper_broker_mode && fields.paper_broker_mode.value === "local";
  const alpacaOn = fields.alpaca_api_key_id.configured && fields.alpaca_api_secret_key.configured;
  if (isLocal) {
    const ccy = fields.local_paper_currency ? fields.local_paper_currency.value : "EUR";
    if (!fields.alpaca_trading_enabled.value) setDot("alpaca", "warn", t(`Mode local (${ccy}), lecture seule (interrupteur coupé)`, `Local mode (${ccy}), read-only (kill switch off)`));
    else setDot("alpaca", "ok", t(`Portefeuille local Monde actif (${ccy})`, `Local worldwide wallet active (${ccy})`));
  } else if (!alpacaOn) setDot("alpaca", "bad", t("Non connecté : le trading simulé reste inactif", "Not connected: paper trading is dormant"));
  else if (!fields.alpaca_trading_enabled.value) setDot("alpaca", "warn", t("Connecté, mais en lecture seule (interrupteur coupé)", "Connected, read-only (kill switch off)"));
  else setDot("alpaca", "ok", t("Compte simulé connecté, ordres autorisés", "Paper account connected, orders enabled"));

  setDot("autopilot", autopilot && autopilot.enabled ? "ok" : "off",
    autopilot && autopilot.enabled ? t("Les sessions du pilote automatique sont actives", "Autopilot sessions are active") : t("Les sessions du pilote automatique sont désactivées", "Autopilot sessions are disabled"));
}

/* ---- dirty tracking ---------------------------------------------------------------- */

function collectChanges() {
  const values = {};
  const clears = [];
  const names = [];
  for (const group of spec.groups) {
    for (const field of group.fields) {
      const input = $(inputId(field.name));
      if (!input || field.locked) continue;
      if (field.secret) {
        if (input.value.trim() !== "") {
          values[field.name] = input.value.trim();
          names.push(field.name);
        }
        continue;
      }
      const current = field.type === "bool" ? input.checked : input.value.trim();
      if (String(current) !== String(originals[field.name])) {
        values[field.name] = current;
        names.push(field.name);
      }
      input.classList.toggle("changed", String(current) !== String(field.default));
    }
  }
  document.querySelectorAll("[data-clear]").forEach((box) => {
    if (box.checked) {
      clears.push(box.dataset.clear);
      names.push(box.dataset.clear);
    }
  });
  return { values, clears, names, changed: names.length > 0 };
}

function updateDirty() {
  const { names } = collectChanges();
  $("dirty-note").textContent = names.length
    ? t(`${names.length} modification${names.length === 1 ? "" : "s"} non enregistrée${names.length === 1 ? "" : "s"}`, `${names.length} unsaved change${names.length === 1 ? "" : "s"}`)
    : t("Aucune modification", "No unsaved changes");
  $("save-btn").disabled = names.length === 0;
}

/* ---- save, reset, autopilot ---------------------------------------------------------- */

async function setAutopilot(enabled) {
  try {
    const response = await fetch("/api/automation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
    if (!response.ok) throw new Error(`${t("échec", "failed")} (${response.status})`);
    autopilot = await response.json();
    $("f-autopilot-enabled").checked = autopilot.enabled;
    updateNavDots();
    showToast(autopilot.enabled ? t("Pilote automatique activé", "Autopilot enabled") : t("Pilote automatique désactivé", "Autopilot disabled"));
  } catch (error) {
    $("f-autopilot-enabled").checked = !enabled;
    showToast(t(`Impossible de mettre à jour le pilote automatique : ${error.message}`, `Could not update autopilot: ${error.message}`), true);
  }
}

async function save() {
  const { values, clears, changed } = collectChanges();
  if (!changed) return;
  try {
    const response = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ values, clear_secrets: clears }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.detail || `${t("échec", "failed")} (${response.status})`);
    const cleared = clears.length ? t(`; ${clears.length} effacé(s)`, `; ${clears.length} cleared`) : "";
    showToast(`${t("Paramètres enregistrés et appliqués", "Settings saved and applied")}${cleared}`);
    if ("app_language" in values && values.app_language !== window.BTA_UI?.LANG) {
      window.location.reload();
      return;
    }
    render(body);
  } catch (error) {
    showToast(t(`Impossible d'enregistrer les paramètres : ${error.message}`, `Could not save settings: ${error.message}`), true);
  }
}

async function resetToDefaults() {
  if (!window.confirm(t("Rétablir tous les paramètres aux valeurs par défaut de .env ? Les clés enregistrées seront retirées du trousseau du système.", "Reset all settings to .env defaults? Saved keys will be removed from the system keychain."))) return;
  try {
    const response = await fetch("/api/settings/reset", { method: "POST" });
    if (!response.ok) throw new Error(`${t("échec", "failed")} (${response.status})`);
    showToast(t("Paramètres rétablis aux valeurs par défaut de .env", "Settings reset to .env defaults"));
    const body = await response.json();
    if (body?.groups) {
      const langField = allFields(body).app_language;
      if (langField && langField.value !== window.BTA_UI?.LANG) {
        window.location.reload();
        return;
      }
    }
    render(body);
  } catch (error) {
    showToast(t(`Impossible de rétablir les paramètres : ${error.message}`, `Could not reset settings: ${error.message}`), true);
  }
}

/* ---- render and wiring ------------------------------------------------------------------ */

function render(payload) {
  spec = payload;
  originals = {};
  $("insecure-note").classList.toggle("hidden", payload.keychain_available);
  renderNav();
  renderPanels();
  switchTab(activeTab);
  updateNavDots();
  $("save-btn").disabled = false;
  $("reset-btn").disabled = false;
  updateDirty();
}

/* One delegated listener set on the persistent containers covers every re-render. */
function wireEvents() {
  $("panels").addEventListener("input", updateDirty);
  $("panels").addEventListener("change", (event) => {
    if (event.target.id === "f-autopilot-enabled") setAutopilot(event.target.checked);
  });
  $("panels").addEventListener("click", (event) => {
    const reveal = event.target.closest("[data-reveal]");
    if (!reveal) return;
    const input = $(inputId(reveal.dataset.reveal));
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    reveal.textContent = show ? t("Masquer", "Hide") : t("Afficher", "Show");
  });
  $("settings-nav").addEventListener("click", (event) => {
    const item = event.target.closest("[data-tab]");
    if (item && item.dataset.tab) switchTab(item.dataset.tab);
  });
  $("settings-nav").addEventListener("keydown", (event) => {
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    const items = [...document.querySelectorAll("#settings-nav .nav-item")];
    const index = items.findIndex((item) => item.getAttribute("aria-current") === "true");
    const next = event.key === "ArrowDown" ? index + 1 : index - 1;
    const target = items[(next + items.length) % items.length];
    switchTab(target.dataset.tab);
    target.focus();
    event.preventDefault();
  });
  $("save-btn").addEventListener("click", save);
  $("reset-btn").addEventListener("click", resetToDefaults);
}

async function load() {
  try {
    const [payload, automationStatus] = await Promise.all([
      fetch("/api/settings").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`failed (${r.status})`)))),
      fetch("/api/automation").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    autopilot = automationStatus;
    render(payload);
  } catch (error) {
    $("dirty-note").textContent = t(`Impossible de charger les paramètres : ${error.message}`, `Could not load settings: ${error.message}`);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  wireEvents();
  load();
});
