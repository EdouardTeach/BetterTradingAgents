"""User-editable settings: non-secrets in SQLite, secrets in the OS keychain.

FIELD_GROUPS is the single spec behind the settings API and the settings
page: names, labels, types, clamps, choices, and the secret flag. Values
apply live - every module reads settings.X at call time, and broker builds
a fresh Alpaca client per call, so no restart is needed after a save.

Secrets (API keys) never touch the database: they go to the OS credential
vault via keyring (Windows Credential Manager, macOS Keychain, Linux
Secret Service) under the service name below. If no usable keychain
exists, they fall back to the local DB unencrypted and the UI says so.
Precedence per configured field: .env > process environment > keychain/DB
> defaults. Empty values allow saved fallbacks. Reset drops saved values
and restores the file/environment baseline captured at import.
"""

import logging
import os
import time
from typing import Any

from app.config import safe_base_url, settings
from app.db import connect as _connect

logger = logging.getLogger("settings")

# The OS keychain is machine-global, so fresh-clone tests point this at a
# scratch service instead of contaminating the real install's entries
# (checks blank env vars, but nothing else neutralizes the keychain).
KEYRING_SERVICE = os.environ.get("BTA_KEYRING_SERVICE") or "BetterTradingAgents"
STR_LIMIT = 2048


def _field(
    name: str,
    env: str,
    label: str,
    type_: str = "str",
    secret: bool = False,
    choices: tuple[str, ...] | None = None,
    lo: float | None = None,
    hi: float | None = None,
    hint: str = "",
    section: str = "",
    example: str = "",
) -> dict[str, Any]:
    return {
        "name": name,
        "env": env,
        "label": label,
        "type": type_,
        "secret": secret,
        "choices": choices,
        "lo": lo,
        "hi": hi,
        "hint": hint,
        "section": section,
        "example": example,
    }


def _role(
    prefix: str,
    label: str,
    blurb: str,
    model_example: str,
    section: str = "",
    fallback: str = "the global",
) -> list[dict[str, Any]]:
    return [
        _field(f"llm_model_{prefix}", f"LLM_MODEL_{prefix.upper()}", f"{label} model", hint=blurb, example=model_example, section=section),
        _field(f"llm_base_url_{prefix}", f"LLM_BASE_URL_{prefix.upper()}", f"{label} base URL", hint=f"Empty = use {fallback} base URL", example="https://api.openai.com/v1", section=section),
        _field(f"llm_api_key_{prefix}", f"LLM_API_KEY_{prefix.upper()}", f"{label} API key", secret=True, hint=f"Empty = use {fallback} key", example="sk-...", section=section),
    ]


FIELD_GROUPS: list[dict[str, Any]] = [
    {
        "key": "llm",
        "tab": "LLM",
        "label": "Point d'accès LLM",
        "fields": [
            _field("llm_base_url", "LLM_BASE_URL", "URL de base", hint="Tout point d'accès compatible OpenAI : OpenAI, Z.AI, DeepSeek, Qwen, OpenRouter, vLLM...", example="https://api.openai.com/v1"),
            _field("llm_api_key", "LLM_API_KEY", "Clé API", secret=True, hint="Active les agents ; sans elle, l'app tourne en mode simulé", example="sk-..."),
            _field("llm_model", "LLM_MODEL", "Modèle", hint="Utilisé par chaque rôle sans réglage personnalisé", example="zai-org/GLM-5.3-Flash"),
            _field("llm_temperature", "LLM_TEMPERATURE", "Température", "float", lo=0.0, hi=2.0, hint="0 = stable, 1 = créatif", example="0.2"),
            _field("llm_timeout_seconds", "LLM_TIMEOUT_SECONDS", "Délai d'expiration (secondes)", "float", lo=5, hi=600, hint="Limite par requête", example="90"),
            _field("llm_max_tokens", "MAX_TOKENS", "Tokens max", "int", lo=0, hi=1000000, hint="Plafonne une réponse qui part en boucle ; 0 = valeur par défaut du fournisseur", example="4000"),
            _field("llm_max_retries", "LLM_MAX_RETRIES", "Nouvelles tentatives", "int", lo=0, hi=10, hint="Attend et réessaie en cas de limite de débit, d'erreur serveur ou de sortie mal formée ; 0 = échec immédiat", example="2"),
            _field("llm_concurrency", "LLM_CONCURRENCY", "Appels LLM parallèles max", "int", lo=0, hi=64, hint="Plafonne les appels d'agents simultanés pour rester sous les limites d'un point d'accès partagé (ex. 16 par espace chez Modal) ; 0 = illimité", example="12"),
            _field("llm_reasoning_effort", "LLM_REASONING_EFFORT", "Effort de raisonnement", hint="Dépend du fournisseur : none, low, medium, high (GLM utilise none/low)", example="none"),
            _field("llm_price_in", "LLM_PRICE_IN", "Prix entrée ($/1M tokens)", "float", lo=0, hi=10000, hint="0 = utiliser la grille de prix intégrée", example="1.5"),
            _field("llm_price_out", "LLM_PRICE_OUT", "Prix sortie ($/1M tokens)", "float", lo=0, hi=10000, hint="0 = utiliser la grille de prix intégrée", example="6"),
        ],
    },
    {
        "key": "llm_roles",
        "tab": "Modèles par rôle",
        "label": "Modèles personnalisés par rôle et par agent",
        "fields": _role("manager", "Gérant", "La décision finale BUY/HOLD/SELL : mérite un modèle plus puissant", "zai-org/GLM-5.3")
        + [_field("llm_reasoning_effort_manager", "LLM_REASONING_EFFORT_MANAGER", "Effort de raisonnement du gérant", hint="Vide = effort global ; high demande un raisonnement plus poussé sur les modèles compatibles", example="high")]
        + _role("analysts", "Analystes", "Les 5 chercheurs : un modèle rapide et économique suffit", "zai-org/GLM-5.3-Flash")
        + _role("debate", "Débat", "Le haussier et le baissier plaident leur cause", "zai-org/GLM-5.3-Flash")
        # Per-agent overrides sit below the roles: agent -> role -> global.
        + _role("market", "Analyste marché", "Lecture du régime de marché global", "zai-org/GLM-5.3-Flash", section="Analyste marché", fallback="celui du rôle, puis le global")
        + _role("technical", "Analyste technique", "Lecture de l'évolution des prix", "zai-org/GLM-5.3-Flash", section="Analyste technique", fallback="celui du rôle, puis le global")
        + _role("fundamental", "Analyste fondamental", "Qualité de l'entreprise et valorisation", "zai-org/GLM-5.3-Flash", section="Analyste fondamental", fallback="celui du rôle, puis le global")
        + _role("news", "Analyste actualités", "Catalyseurs dans les titres de presse", "zai-org/GLM-5.3-Flash", section="Analyste actualités", fallback="celui du rôle, puis le global")
        + _role("sentiment", "Analyste sentiment", "Humeur des discussions d'investisseurs particuliers", "zai-org/GLM-5.3-Flash", section="Analyste sentiment", fallback="celui du rôle, puis le global")
        + _role("forecast", "Analyste prévisions", "Lecture des projections statistiques", "zai-org/GLM-5.3-Flash", section="Analyste prévisions", fallback="celui du rôle, puis le global")
        + _role("judge", "Juge du débat", "Tranche entre haussier et baissier", "zai-org/GLM-5.3", section="Juge du débat", fallback="celui du rôle débat, puis le global"),
    },
    {
        "key": "providers",
        "tab": "Fournisseurs",
        "label": "Fournisseurs de données de marché",
        "fields": [
            _field("finnhub_api_key", "FINNHUB_API_KEY", "Clé API Finnhub", secret=True, hint="Profils, fondamentaux, actualités des sociétés ; bascule sur yfinance sinon"),
            _field("olostep_api_key", "OLOSTEP_API_KEY", "Clé API Olostep", secret=True, hint="Recherche d'actualités et sentiment Reddit/StockTwits"),
            _field("tavily_api_key", "TAVILY_API_KEY", "Clé API Tavily", secret=True, hint="Recherche web d'actualités, premier secours derrière Olostep"),
            _field("firecrawl_api_key", "FIRECRAWL_API_KEY", "Clé API Firecrawl", secret=True, hint="Recherche web d'actualités, second secours derrière Olostep"),
            _field("bako_api_key", "BAKO_API_KEY", "Clé API Bako", secret=True, hint="Prévisions de prix TimesFM via Bako, prévision hébergée pour l'horizon de la perspective choisie ; bascule sur le modèle de tendance local sinon"),
        ],
    },
    {
        "key": "analysis",
        "tab": "Analyse",
        "label": "Limites d'analyse",
        "fields": [
            _field("app_language", "APP_LANGUAGE", "Langue (FR / EN)", choices=("fr", "en"), hint="Langue de l'interface et des analyses IA (fr ou en)"),
            _field("max_tickers", "MAX_TICKERS", "Tickers max", "int", lo=1, hi=20, hint="Tickers acceptés dans une même analyse", example="5"),
            _field("debate_rounds", "DEBATE_ROUNDS", "Tours de débat", "int", lo=1, hi=3, hint="2 ou plus ajoute le juge du débat", example="2"),
            _field("stream_reasoning", "STREAM_REASONING", "Afficher les tokens des agents en direct", "bool", hint="Tokens des agents en direct dans la vue de l'analyse"),
            _field("experimental_features", "EXPERIMENTAL_FEATURES", "Activer l'expérimentation", "bool", hint="Affiche l'onglet Expérimentation avec les interrupteurs des anciennes interfaces"),
        ],
    },
    {
        "key": "risk",
        "tab": "Risque",
        "label": "Risque et dimensionnement",
        "fields": [
            _field("default_position_size", "DEFAULT_POSITION_SIZE", "Taille de position par défaut ($)", "float", lo=1, hi=100000000, hint="Montant d'un BUY quand l'analyse n'en suggère aucun", example="10000"),
            _field("max_position_pct", "MAX_POSITION_PCT", "Position max", "float", lo=0.01, hi=1, hint="Plus grosse position unique, en part du capital", example="0.1 (= 10%)"),
            _field("max_invested_pct", "MAX_INVESTED_PCT", "Investi max", "float", lo=0.01, hi=1, hint="Plus gros total investi, en part du capital", example="0.6 (= 60%)"),
            _field("min_cash_pct", "MIN_CASH_PCT", "Cash min", "float", lo=0, hi=1, hint="Réserve de cash conservée par le filtre de risque, en part du capital", example="0.1 (= 10%)"),
            _field("max_drawdown_pct", "MAX_DRAWDOWN_PCT", "Frein de drawdown", "float", lo=0.01, hi=1, hint="Les BUY s'arrêtent quand la perte latente des positions ouvertes dépasse cette part", example="0.15 (= 15%)"),
            _field("max_positions", "MAX_POSITIONS", "Positions ouvertes max", "int", lo=1, hi=50, hint="Un BUY sur un nouveau ticker est bloqué à ce nombre de positions ouvertes", example="10"),
            _field("max_correlated_pct", "MAX_CORRELATED_PCT", "Plafond de groupe corrélé", "float", lo=0, hi=1, hint="Plafond d'avertissement seulement pour les positions corrélées", example="0.25 (= 25%)"),
        ],
    },
    {
        "key": "memory",
        "tab": "Mémoire",
        "label": "Mémoire des décisions",
        "fields": [
            _field("memory_horizon_days", "MEMORY_HORIZON_DAYS", "Horizon d'évaluation (jours)", "int", lo=1, hi=365, hint="Fenêtre d'évaluation de secours, en jours, pour les analyses antérieures aux horizons par perspective", example="21"),
            _field("memory_reflect_with_llm", "MEMORY_REFLECT_WITH_LLM", "Réflexions par LLM", "bool", hint="Désactivé : écrit des leçons déterministes"),
            _field("calibration_min_observations", "CALIBRATION_MIN_OBSERVATIONS", "Décisions évaluées min", "int", lo=1, hi=1000, hint="Les historiques de performance exigent ce nombre de décisions évaluées", example="30"),
        ],
    },
    {
        "key": "alpaca",
        "tab": "Portefeuille simulé",
        "label": "Trading simulé (Monde & Alpaca)",
        "fields": [
            _field("paper_broker_mode", "PAPER_BROKER_MODE", "Mode de portefeuille simulé", choices=("alpaca", "local"), section="Mode", hint="local = portefeuille simulé SQLite sans compte externe (actions Monde : .PA, .DE, .L, .T, US…) ; alpaca = compte Alpaca Paper (US)"),
            _field("local_paper_currency", "LOCAL_PAPER_CURRENCY", "Devise du portefeuille local", choices=("EUR", "USD", "GBP", "CHF", "JPY", "CAD"), section="Mode", hint="Devise de base utilisée en mode local"),
            _field("local_paper_starting_cash", "LOCAL_PAPER_STARTING_CASH", "Capital de départ local", "float", lo=100, hi=100000000, section="Mode", hint="Solde initial pour un nouveau compte simulé local", example="100000"),
            _field("alpaca_api_key_id", "ALPACA_API_KEY_ID", "ID de clé API Alpaca", secret=True, section="Compte Alpaca", hint="Clé simulée du tableau de bord Alpaca", example="PK..."),
            _field("alpaca_api_secret_key", "ALPACA_API_SECRET_KEY", "Clé secrète Alpaca", secret=True, section="Compte Alpaca", hint="Stockée dans le trousseau du système, jamais réaffichée"),
            _field("alpaca_trading_enabled", "ALPACA_TRADING_ENABLED", "Autoriser l'envoi d'ordres", "bool", section="Garde-fous", hint="Interrupteur d'urgence (Alpaca et mode local) : désactivé = lecture seule"),
            _field("alpaca_max_order_usd", "ALPACA_MAX_ORDER_USD", "Ordre max", "float", lo=1, hi=100000000, section="Garde-fous", example="10000"),
            _field("alpaca_max_orders_per_day", "ALPACA_MAX_ORDERS_PER_DAY", "Ordres max par jour", "int", lo=1, hi=1000, section="Garde-fous", hint="Envois non rejetés par jour UTC", example="20"),
            _field("alpaca_max_decision_age_hours", "ALPACA_MAX_DECISION_AGE_HOURS", "Âge max de la décision (heures)", "float", lo=1, hi=720, section="Garde-fous", hint="Une recherche plus ancienne ne peut pas être tradée", example="72"),
        ],
    },
    {
        "key": "autopilot",
        "tab": "Pilote automatique",
        "label": "Sessions du pilote automatique",
        "fields": [
            _field("automation_interval_minutes", "AUTOMATION_INTERVAL_MINUTES", "Minutes entre les sessions", "int", lo=15, hi=10080, section="Planification", hint="Minimum 15", example="240"),
            _field("automation_candidates", "AUTOMATION_CANDIDATES", "Candidats par session", "int", lo=1, hi=10, section="Planification", hint="Taille de la présélection issue du scan du marché", example="3"),
            _field("automation_candidate_cooldown_days", "AUTOMATION_CANDIDATE_COOLDOWN_DAYS", "Pause des candidats (jours)", "int", lo=0, hi=30, section="Planification", hint="Les valeurs analysées ces N derniers jours se reposent, pour faire tourner les choix ; 0 désactive", example="3"),
            _field("automation_session_timeout_minutes", "AUTOMATION_SESSION_TIMEOUT_MINUTES", "Délai d'expiration de session (minutes)", "int", lo=5, hi=240, section="Planification", hint="Les sessions plus longues sont annulées et enregistrées comme échouées", example="40"),
            _field("automation_max_deployed_pct", "AUTOMATION_MAX_DEPLOYED_PCT", "Budget (part du capital)", "float", lo=0.01, hi=1, section="Règles de trading", hint="Les BUY s'arrêtent quand le notionnel net déployé par le pilote dépasse cette part du capital", example="0.5 (= 50%)"),
            _field("automation_cash_floor_pct", "AUTOMATION_CASH_FLOOR_PCT", "Plancher de cash (part du capital)", "float", lo=0, hi=1, section="Règles de trading", hint="Les BUY du pilote ne font jamais descendre le cash sous cette part du capital", example="0.2 (= 20%)"),
            _field("webhook_url", "WEBHOOK_URL", "URL du webhook", secret=True, section="Notifications", hint="Un POST en texte brut par session terminée ; vide = désactivé", example="https://hooks.example.com/abc123"),
            _field("automation_min_confidence", "AUTOMATION_MIN_CONFIDENCE", "Seuil de confiance pour BUY", "float", lo=0, hi=1, section="Règles de trading", hint="Les BUY en dessous sont ignorés ; les SELL s'exécutent toujours", example="0.65 (= 65%)"),
            _field("automation_outlook", "AUTOMATION_OUTLOOK", "Perspective", section="Règles de trading", choices=("day_trade", "short_term", "long_term")),
            _field("automation_depth", "AUTOMATION_DEPTH", "Profondeur", section="Règles de trading", choices=("fast", "pro", "max")),
            _field("automation_market", "AUTOMATION_MARKET", "Marché scanné", section="Planification", choices=("us", "eu", "uk", "asia", "global"), hint="Zone boursière pour la découverte automatique des candidats"),
            _field("automation_allow_sells", "AUTOMATION_ALLOW_SELLS", "Autoriser les SELL", "bool", section="Règles de trading", hint="Une décision SELL liquide la position détenue"),
            _field("automation_exit_enabled", "AUTOMATION_EXIT_ENABLED", "Règles de sortie automatique", "bool", section="Règles de trading", hint="Sorties basées sur le prix entre les sessions : stop-loss, take-profit, durée max ; sans LLM"),
            _field("automation_exit_stop_loss_pct", "AUTOMATION_EXIT_STOP_LOSS_PCT", "Stop-loss (part du coût)", "float", lo=0, hi=1, section="Règles de trading", hint="Sortie quand une position perd cette part de son coût ; 0 = désactivé", example="0.2 (= -20%)"),
            _field("automation_exit_take_profit_pct", "AUTOMATION_EXIT_TAKE_PROFIT_PCT", "Take-profit (part du coût)", "float", lo=0, hi=1, section="Règles de trading", hint="Sortie quand une position gagne cette part de son coût ; 0 = désactivé", example="0.5 (= +50%)"),
            _field("automation_exit_max_hold_days", "AUTOMATION_EXIT_MAX_HOLD_DAYS", "Durée de détention max (jours)", "int", lo=0, hi=3650, section="Règles de trading", hint="Sortie d'une position détenue plus longtemps que ce nombre de jours ; 0 = désactivé", example="30"),
        ],
    },
    {
        "key": "ops",
        "tab": "Opérations",
        "label": "Opérations",
        "fields": [
            _field("backup_interval_hours", "BACKUP_INTERVAL_HOURS", "Intervalle de sauvegarde (heures)", "int", lo=0, hi=168, section="Sauvegardes", hint="Un instantané cohérent par intervalle ; 0 = seulement au démarrage et à la demande", example="24"),
            _field("backup_keep", "BACKUP_KEEP", "Sauvegardes conservées", "int", lo=1, hi=100, section="Sauvegardes", hint="Les fichiers portfolio-*.db les plus récents sont gardés ; les plus anciens sont supprimés", example="7"),
            _field("backup_dir", "BACKUP_DIR", "Dossier de sauvegarde", section="Sauvegardes", hint="Vide = un dossier backups à côté de la base", example="D:\\bta-backups"),
        ],
    },
    {
        "key": "experimental",
        "tab": "Expérimentation",
        "label": "Fonctionnalités expérimentales",
        # Hidden until the master toggle (in the Analysis group) is on.
        "visible_when": "experimental_features",
        "fields": [
            _field("feature_accuracy", "FEATURE_ACCURACY", "Page Précision", "bool", hint="Le rapport des décisions évaluées sous forme de page de l'app (aussi scripts/accuracy.py)"),
            _field("feature_compare", "FEATURE_COMPARE", "Comparer les décisions", "bool", hint="Comparaison côte à côte des analyses enregistrées"),
            _field("feature_watchlist", "FEATURE_WATCHLIST", "Liste de suivi", "bool", hint="Suit les tickers et les changements de leurs décisions"),
        ],
    },
]

FIELDS: dict[str, dict[str, Any]] = {
    field["name"]: {**field, "group": group["key"]}
    for group in FIELD_GROUPS
    for field in group["fields"]
}
SECRET_NAMES = [f["name"] for f in FIELDS.values() if f["secret"]]

# The .env baseline, captured once at import before any override is applied.
ENV_DEFAULTS: dict[str, Any] = {name: getattr(settings, name) for name in FIELDS}
# Config has already loaded .env over the shell. Only explicit, nonempty
# values take priority; defaults and blank credentials allow saved settings.
ENV_FIELDS = {
    name for name, field in FIELDS.items() if os.environ.get(field["env"], "").strip()
}
# Accept the same Alpaca aliases as config when deciding source precedence.
for _name, _alias in (
    ("alpaca_api_key_id", "ALPACA_API_KEY"),
    ("alpaca_api_secret_key", "ALPACA_SECRET_KEY"),
):
    if os.environ.get(_alias, "").strip():
        ENV_FIELDS.add(_name)


# ---- keychain ---------------------------------------------------------------


_keyring_mod: Any = None
_keyring_error: str = ""


def _keyring() -> Any:
    """The keyring module, or None when no OS credential vault is usable."""
    global _keyring_mod, _keyring_error
    if _keyring_mod is None and not _keyring_error:
        try:
            import keyring
            from keyring.backends.fail import Keyring as FailKeyring

            if isinstance(keyring.get_keyring(), FailKeyring):
                raise RuntimeError("no OS keychain backend")
            _keyring_mod = keyring
        except Exception as exc:  # noqa: BLE001 - any keyring failure means fallback
            _keyring_error = str(exc)
            logger.warning(
                "[settings] no OS keychain (%s); secrets are stored "
                "unencrypted in the local database",
                exc,
            )
    return _keyring_mod


def keychain_available() -> bool:
    return _keyring() is not None


def keychain_get(name: str) -> str | None:
    keyring = _keyring()
    if keyring is None:
        return None
    try:
        return keyring.get_password(KEYRING_SERVICE, name) or None
    except Exception as exc:  # noqa: BLE001 - a locked/failed vault reads as unset
        logger.warning("[settings] keychain read for %s failed: %s", name, exc)
        return None


def keychain_set(name: str, value: str) -> None:
    keyring = _keyring()
    if keyring is None:
        raise RuntimeError(_keyring_error or "no OS keychain")
    keyring.set_password(KEYRING_SERVICE, name, value)


def keychain_delete(name: str) -> None:
    keyring = _keyring()
    if keyring is None:
        return
    try:
        keyring.delete_password(KEYRING_SERVICE, name)
    except Exception:  # noqa: BLE001 - deleting a missing entry is fine
        pass


# ---- local tables -----------------------------------------------------------




def _init_db() -> None:
    with _connect() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS user_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at REAL NOT NULL
            )
            """
        )


def _db_overrides() -> dict[str, str]:
    with _connect() as connection:
        rows = connection.execute(
            "SELECT key, value FROM user_settings WHERE key NOT LIKE 'secret:%'"
        ).fetchall()
    return {row["key"]: row["value"] for row in rows}


def _db_secrets() -> dict[str, str]:
    """Keychain fallback rows (only written when no OS keychain exists)."""
    with _connect() as connection:
        rows = connection.execute(
            "SELECT key, value FROM user_settings WHERE key LIKE 'secret:%'"
        ).fetchall()
    return {row["key"].removeprefix("secret:"): row["value"] for row in rows}


def _db_set(key: str, value: str) -> None:
    with _connect() as connection:
        connection.execute(
            "INSERT INTO user_settings (key, value, updated_at) VALUES (?, ?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value, "
            "updated_at = excluded.updated_at",
            (key, value, time.time()),
        )


def _db_delete(key: str) -> None:
    with _connect() as connection:
        connection.execute("DELETE FROM user_settings WHERE key = ?", (key,))


# ---- coercion and validation ------------------------------------------------


def _coerce(field: dict[str, Any], value: Any) -> Any:
    """Coerce one incoming value to the field type; raise ValueError on junk."""
    name = field["name"]
    if field["type"] == "bool":
        if isinstance(value, bool):
            return value
        if str(value).strip().lower() in ("1", "true", "yes", "on"):
            return True
        if str(value).strip().lower() in ("0", "false", "no", "off", ""):
            return False
        raise ValueError(f"{name}: expected true or false")
    if field["type"] == "int":
        try:
            number = int(str(value).strip())
        except ValueError as exc:
            raise ValueError(f"{name}: expected a whole number") from exc
        return _clamp(field, number, name)
    if field["type"] == "float":
        try:
            number = float(str(value).strip())
        except ValueError as exc:
            raise ValueError(f"{name}: expected a number") from exc
        return _clamp(field, number, name)
    text = str(value).strip()[:STR_LIMIT]
    if field["choices"] and text:
        choice_map = {choice.lower(): choice for choice in field["choices"]}
        key = text.lower()
        if key not in choice_map:
            raise ValueError(f"{name}: must be one of {', '.join(field['choices'])}")
        return choice_map[key]
    return text


def _clamp(field: dict[str, Any], number: float, name: str) -> float:
    lo, hi = field["lo"], field["hi"]
    if lo is not None and number < lo or hi is not None and number > hi:
        raise ValueError(f"{name}: must be between {lo} and {hi}")
    return number


# ---- persistence and live apply --------------------------------------------


def _secret_source(name: str, db_secrets: dict[str, str]) -> str:
    if name in ENV_FIELDS:
        return "env"
    if keychain_get(name):
        return "keychain"
    if name in db_secrets:
        return "db"
    return "env" if getattr(settings, name) else "not set"


def _secret_set(name: str, value: str) -> None:
    if _keyring() is not None:
        keychain_set(name, value)
        _db_delete(f"secret:{name}")
    else:
        _db_set(f"secret:{name}", value)


def _secret_delete(name: str) -> None:
    keychain_delete(name)
    _db_delete(f"secret:{name}")


def apply_overrides() -> None:
    """Push stored overrides onto the settings object (call once at startup,
    after the DB exists and before anything consumes the values)."""
    _init_db()
    db_secrets = _db_secrets()
    for name in SECRET_NAMES:
        if name in ENV_FIELDS:
            continue
        stored = keychain_get(name) or db_secrets.get(name)
        if stored:
            setattr(settings, name, stored)
    overrides = _db_overrides()
    for name, raw in overrides.items():
        field = FIELDS.get(name)
        if field is not None and name not in ENV_FIELDS:
            setattr(settings, name, _coerce(field, raw))
    logger.info(
        "[settings] overrides applied (%d keys, keychain=%s)",
        len(overrides) + sum(1 for name in SECRET_NAMES if keychain_get(name) or name in db_secrets),
        keychain_available(),
    )


def save(values: dict[str, Any], clear_secrets: list[str]) -> None:
    """Validate, persist, and live-apply one settings update. Blank secrets
    mean unchanged; clear_secrets wipes keychain/DB entries for that secret."""
    errors: list[str] = []
    clean: dict[str, Any] = {}
    secret_values: dict[str, str] = {}
    for name, value in values.items():
        field = FIELDS.get(name)
        if field is None:
            errors.append(f"unknown setting: {name}")
            continue
        if field["secret"] and (value is None or str(value).strip() == ""):
            continue  # blank = unchanged
        if name in ENV_FIELDS:
            errors.append(f"{name} is controlled by .env or the process environment; edit it there and restart")
            continue
        try:
            coerced = _coerce(field, value)
        except ValueError as exc:
            errors.append(str(exc))
            continue
        if field["secret"]:
            secret_values[name] = str(coerced)
        else:
            # P2.11: base URLs are validated where they enter; the API key
            # would follow a plain-http remote URL straight off the machine.
            if name.startswith("llm_base_url") and str(coerced).strip():
                if not safe_base_url(str(coerced)):
                    errors.append(
                        f"{name} must be https (or http to a loopback host); "
                        f"the LLM API key would follow it in cleartext"
                    )
                    continue
            clean[name] = coerced
    for name in clear_secrets:
        if FIELDS.get(name, {}).get("secret") is not True:
            errors.append(f"{name} is not a secret setting")
        elif name in ENV_FIELDS:
            errors.append(f"{name} is controlled by .env or the process environment; remove it there and restart")
    if errors:
        raise ValueError("; ".join(errors))

    for name, value in clean.items():
        _db_set(name, str(value))
        setattr(settings, name, value)
    for name in clear_secrets:
        _secret_delete(name)
        setattr(settings, name, ENV_DEFAULTS[name])
    for name, value in secret_values.items():
        _secret_set(name, value)
        setattr(settings, name, value)


def reset() -> None:
    """Drop every override and restore the .env values."""
    _init_db()
    with _connect() as connection:
        connection.execute("DELETE FROM user_settings")
    for name in SECRET_NAMES:
        keychain_delete(name)
    for name, value in ENV_DEFAULTS.items():
        setattr(settings, name, value)


def snapshot() -> dict[str, Any]:
    """The settings page payload: full values for non-secrets, source chips
    and a configured flag for secrets (values are never sent back)."""
    db_secrets = _db_secrets()
    groups = []
    for group in FIELD_GROUPS:
        fields = []
        for field in group["fields"]:
            name = field["name"]
            item = {
                "name": name,
                "env": field["env"],
                "label": field["label"],
                "type": field["type"],
                "secret": field["secret"],
                "locked": name in ENV_FIELDS,
                "choices": list(field["choices"] or []),
                "hint": field.get("hint", ""),
                "section": field.get("section", ""),
                "example": field.get("example", ""),
            }
            if field["secret"]:
                item["configured"] = bool(getattr(settings, name))
                item["source"] = _secret_source(name, db_secrets)
            else:
                item["value"] = getattr(settings, name)
                item["default"] = ENV_DEFAULTS[name]
            fields.append(item)
        groups.append({"key": group["key"], "tab": group["tab"], "label": group["label"], "fields": fields})
    return {
        "groups": groups,
        "keychain_available": keychain_available(),
    }
