<div align="center">

<img src="static/logo-full.png" width="700" alt="BetterTradingAgents — analyse boursière multi-agents"/>

**Recherche boursière par IA et simulation de portefeuille (*paper trading*), propulsées par l'OpenAI Agents SDK — interface bilingue Français / Anglais.**

[![Python 3.12+](https://img.shields.io/badge/python-3.12%2B-3776ab?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
![OpenAI Agents SDK](https://custom-icon-badges.demolab.com/badge/OpenAI_Agents_SDK-412991?logo=openai&logoColor=white)
[![uv](https://img.shields.io/badge/uv-managed-de5fe9?logo=uv&logoColor=white)](https://docs.astral.sh/uv/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](#avertissement)

[Démarrage rapide](#démarrage-rapide) · [Points forts](#points-forts) · [Comparatif](#comparatif-avec-tradingagents) · [Utilisation](#utilisation-de-lapplication) · [Configuration](#configuration) · [API](#api) · [Backtesting](#backtesting) · [Wiki](https://github.com/kingabzpro/BetterTradingAgents/wiki)

</div>

---

BetterTradingAgents analyse des actions à l'aide d'une équipe d'agents IA et produit une recommandation **BUY / HOLD / SELL** (*Achat / Conserver / Vente*) accompagnée de son raisonnement et de contrôles de risque. Vous choisissez la profondeur d'analyse, posez des questions complémentaires au gestionnaire, explorez l'avis d'un **Professeur d'économie** ou d'un débat **Prudent vs Offensif**, et passez des ordres simulés via un compte **Alpaca Paper**. Les décisions passées peuvent ensuite être évaluées face à l'évolution réelle du marché.

L'application fonctionne en local et prend en charge tout fournisseur compatible OpenAI. Elle est strictement dédiée à la recherche et au *paper trading* (aucun ordre réel). Cette édition francophone (avec bascule instantanée **FR / EN**) est basée sur [kingabzpro/BetterTradingAgents](https://github.com/kingabzpro/BetterTradingAgents), lui-même inspiré du framework [TradingAgents](https://arxiv.org/abs/2412.20138).

![Écran d'accueil de BetterTradingAgents](static/screenshots/home.png?v=99340e7)

## Démarrage rapide

### Applications portables et bureau (Python inclus)

Téléchargez l'application adaptée à votre système depuis les [Releases](https://github.com/EdouardTeach/BetterTradingAgents/releases/latest) :

- **Windows x64 :** `bettertradingagents-desktop-windows-x64.zip` — extrayez l'archive puis double-cliquez sur `bettertradingagents.exe` (gardez le dossier `_internal` à côté).
- **macOS (Apple Silicon) :** `BetterTradingAgents-macos-arm64.dmg` — glissez `BetterTradingAgents.app` dans *Applications*.
- **Linux x64 :** `BetterTradingAgents-x86_64.AppImage` (`chmod +x` puis exécution directe) ou `bettertradingagents-desktop-linux-x64.tar.gz` (`./bettertradingagents`).

Python et toutes les dépendances sont inclus. Renseignez votre URL de fournisseur, modèle et clé API dans **Paramètres** ; sans clé LLM, l'application démarre en **mode simulation** (*mock*).

### Lancer depuis les sources

Prérequis : [Python 3.12+](https://www.python.org/) et [uv](https://docs.astral.sh/uv/).

```bash
git clone https://github.com/EdouardTeach/BetterTradingAgents.git
cd BetterTradingAgents
uv sync        # installe les dépendances
uv run setup   # assistant interactif : teste le LLM et Alpaca Paper, vérifie le format des autres clés
uv run app     # démarre l'application sur http://127.0.0.1:8000
```

> [!TIP]
> Pas encore de clé LLM ? Laissez `LLM_API_KEY` vide : l'application tourne gratuitement en mode simulation clairement identifié, sur des données de marché réelles (`yfinance`). L'inverse fonctionne aussi : avec une seule clé LLM, chaque agent reçoit de vraies données (`yfinance` + calculs Python déterministes). Les variables définies dans `.env` ou l'environnement système restent verrouillées dans **Paramètres** et nécessitent un redémarrage après modification.

## Points forts

| Fonctionnalité | Ce qu'elle fait |
|---|---|
| Interface bilingue FR / EN | Bascule en un clic (`FR \| EN`) dans l'en-tête pour l'interface, la navigation et la langue de réponse des agents. |
| Marchés mondiaux (*Worldwide*) | Support natif des tickers Europe (`.PA`, `.DE`, `.AS`, `.SW`…), UK (`.L`), Asie (`.T`, `.HK`, `.AX`…) et US avec indices macro, benchmarks et devises dédiés (`€`, `£`, `¥`, `$`…). |
| Découverte multi-zones | Filtre les candidats prometteurs sur **US**, **Europe**, **UK**, **Asie** ou **Monde**. |
| Portefeuille simulé local (Monde) | Simulateur SQLite intégré multi-devises pour tester des ordres sur toutes les places mondiales sans compte Alpaca (ou Alpaca Paper pour les US). |
| Recherche en parallèle | Analystes, appels de données et tickers sont exécutés simultanément. |
| Régime de marché | Un analyste évalue S&P 500, Nasdaq, VIX et le rendement obligataire US à 10 ans. |
| Débat haussier / baissier | Les agents Bull et Bear confrontent leurs thèses ; au niveau *Max*, un juge tranche entre les deux camps. |
| Pédagogie intégrée | **Professeur d'économie** (vulgarisation claire pour débutants) et débat d'investisseurs **Prudent vs Offensif**. |
| Sentiment social | Exploite Reddit et StockTwits lorsqu'ils sont disponibles, en écartant les signaux trop faibles. |
| Contrôles de risque | Dimensionnement ajusté à la volatilité et plafonds par ticker, capital investi et liquidités. |
| Mémoire décisionnelle | Note les décisions passées (rendement et alpha vs SPY) et réinjecte ces leçons dans les analyses suivantes. |
| Discussion avec le gestionnaire | Répond à vos questions de suivi à partir des recherches de l'analyse. |
| Mode Incognito | Analyse uniquement le marché sans accès au portefeuille ni sauvegarde d'historique (export JSON/impression disponible). |
| Backtests walk-forward | Rejoue des dates passées avec des données d'époque et compare les performances à SPY après frais. |
| Données & prévisions | Finnhub, Olostep, Tavily, Firecrawl et `yfinance` ; prévisions Bako (TimesFM) ou modèle *ridge* local en repli. |
| Fournisseurs de modèles | Compatible OpenAI (OpenAI, DeepSeek, OpenRouter, Z.AI, vLLM, Ollama…) globalement ou par rôle, avec diagnostic d'erreur détaillé. |
| Autopilote | Planifie des sessions *paper trading* avec les mêmes garde-fous, budget de déploiement, frein baissier et webhook. |
| Frontend léger | HTML, CSS et JavaScript vanilla servis par FastAPI sans étape de build frontend. |

## Comparatif avec TradingAgents

Six décisions communes sur NVDA / AMD / MSFT, même modèle, même endpoint, même grille d'évaluation (mesuré le 2026-10-28).

| | BetterTradingAgents (Pro) | TradingAgents |
|---|---|---|
| Coût par décision | ~0,011 $ | ~0,069 $ |
| Temps par décision | ~9 s | ~3 min |
| Appels LLM par décision | 7 | ~16 |
| P&L net (10 k$ par BUY) | Identique (-633 $) | -633 $ |
| Ordres paper + garde-fous | Oui | Non ¹ |
| Backtest A/B, holdout, baselines | Oui | Score sur grille |
| Interface web + autopilote | Oui | - |
| Garde-fou local, trousseau OS | Oui | - |
| Fournisseurs LLM | Compatibles OpenAI | Plus large (Anthropic, Google, Azure, Bedrock natifs) |
| Reprise après crash | Non | Oui |

Rapport complet : `backtests/report-vs-upstream-benchmark.md`.

¹ La documentation du projet d'origine précise qu'il ne s'agit pas d'un simulateur de portefeuille et qu'il n'exécute pas d'ordres.

## Fonctionnement

```mermaid
flowchart LR
    T["📈 Tickers<br/>jusqu'à cinq"] --> D["📡 Données de marché<br/>yfinance · Finnhub / Olostep / Tavily / Firecrawl / Bako"]
    D --> S["🔬 Analystes en parallèle<br/>marché · technique · fondamental · actualités<br/>sentiment · prévision (hébergée → ridge local)"]
    S --> B["⚔️ Débat Bull vs Bear<br/>+ juge en Max · ignoré en Fast"]
    B --> PM["👔 Gestionnaire de portefeuille"]
    TR["📜 Décisions notées vs SPY"] -.-> PM
    PA["🏦 Compte Paper"] -.-> PM
    PM --> RG["🛡️ Contrôle de risque<br/>taille · plafonds vs capital · prévision"]
    PA -.-> RG
    RG --> OUT["✅ BUY · HOLD · SELL"]
    OUT --> C["💬 Discussion & Professeur / Prudent vs Offensif"]
    OUT --> O["🧾 Ordre Paper"]
```

## Utilisation de l'application

| Écran | Rôle |
|---|---|
| **Accueil** | Lancez l'analyse de 1 à 5 tickers (horizon et profondeur au choix) ou utilisez la sélection automatique (**Découverte**). **Incognito** n'enregistre rien. |
| **Historique** | Retrouvez vos analyses enregistrées via `?run=<id>`, relancez ou interrompez un run en direct. |
| **Trades** | Suivez votre compte *paper* : courbe d'équité, positions, cycle des ordres, rendement vs SPY, réconciliation et carte **Autopilote**. |
| **Paramètres** | Configurez vos clés API, la langue (`FR / EN`) et le comportement de l'application. Les champs non verrouillés s'appliquent en direct. |

> [!TIP]
> Lors du benchmark enregistré avec DeepSeek V4.1 Flash, un ticker coûtait environ **0,02 $ en Fast (3 agents), 0,04 $ en Pro (7 agents) et 0,07 $ en Max (10 agents)** (médiane mesurée sur 88 exécutions Max réelles ; tarif réduit de moitié en heures creuses DeepSeek). Le mode simulation est gratuit et chaque fournisseur de données dispose d'une offre gratuite (`yfinance` ne nécessite aucune clé).

## Configuration

Ordre de priorité par paramètre : `.env` → variables d'environnement → Paramètres enregistrés (trousseau système pour les secrets si disponible) → valeurs par défaut.

| Variable | Défaut | Rôle |
|---|---|---|
| `APP_LANGUAGE` | `fr` | Langue par défaut (`fr` ou `en`) pour l'interface et les prompts agents |
| `PAPER_BROKER_MODE` | `alpaca` | Moteur de simulation (`local` pour le portefeuille mondial SQLite, `alpaca` pour Alpaca Paper US) |
| `LOCAL_PAPER_CURRENCY` | `EUR` | Devise de base du portefeuille simulé local (`EUR`, `USD`, `GBP`, `CHF`, `JPY`, `CAD`) |
| `LOCAL_PAPER_STARTING_CASH` | `100000` | Capital initial du portefeuille simulé local |
| `LLM_BASE_URL` | `https://api.openai.com/v1` | Endpoint compatible OpenAI (OpenAI, DeepSeek, OpenRouter, Z.AI, vLLM, Ollama…) |
| `LLM_API_KEY` | Non défini | Active les agents LLM ; sans clé, bascule en mode simulation |
| `LLM_MODEL` | `gpt-6-luna` | Modèle utilisé par défaut pour tous les rôles sans surcharge |
| `FINNHUB_API_KEY` | Non défini | Données fondamentales et actualités (repli `yfinance`) |
| `OLOSTEP_API_KEY` | Non défini | Recherche web, scraping d'actualités et sentiment social |
| `TAVILY_API_KEY` | Non défini | Fournisseur de recherche web alternatif pour l'agent Actualités |
| `FIRECRAWL_API_KEY` | Non défini | Fournisseur de recherche/scraping web alternatif |
| `BAKO_API_KEY` | Non défini | Prévisions TimesFM via Bako (sinon modèle *ridge* local sur `yfinance`) |
| `ALPACA_API_KEY_ID` | Non défini | Clé **paper** Alpaca ; active le *paper trading* |
| `ALPACA_TRADING_ENABLED` | `0` | Coupe-circuit pour l'envoi d'ordres simulés |
| `TERMINAL_LOGGING` | `0` | `1` affiche les logs `INFO` détaillés et les requêtes `uvicorn` dans le terminal |
| `APP_PORT` | `8000` | Port de `uv run app` (passe automatiquement au port libre suivant s'il est occupé) |
| `AUTOMATION_*` | voir `.env.example` | Planification de l'autopilote, candidats, seuil de confiance, budget, webhook |
| `WEBHOOK_URL` | Non défini | Requête POST texte envoyée à la fin de chaque session d'autopilote |

## Sécurité

- Les clés saisies dans **Paramètres** utilisent le trousseau du système ([keyring](https://pypi.org/project/keyring/)) lorsqu'il est disponible (avec avertissement explicite si le trousseau est absent).
- Écoute restreinte à `127.0.0.1` uniquement ; rejette les en-têtes `Host` non locaux et les requêtes `Origin` cross-site.
- *Paper trading* uniquement : le client Alpaca impose `paper=True`, aucun chemin d'exécution réelle n'existe.
- Pour signaler une faille de sécurité : utilisez les [GitHub security advisories](https://github.com/EdouardTeach/BetterTradingAgents/security/advisories/new) (voir [SECURITY.md](SECURITY.md)).

## API

| Méthode | Route | Rôle |
|:---:|---|---|
| `POST` | `/api/analyze` | Démarre une analyse |
| `GET` | `/api/runs/{run_id}` | Statut et résultats d'une analyse |
| `GET` | `/api/runs/{run_id}/events` | Progression temps réel en SSE |
| `POST` | `/api/runs/{run_id}/chat` | Question complémentaire au gestionnaire |
| `GET/POST` | `/api/settings` | Lecture et sauvegarde des paramètres (secrets masqués) |
| `GET` | `/api/broker/account` | État du compte *paper* |
| `POST` | `/api/broker/orders` | Soumet un ordre *paper* (`confirm` explicite requis) |
| `GET` | `/api/broker/sync` | Réconciliation et dérive |
| `POST` | `/api/automation/run` | Déclenche une session d'autopilote |
| `GET` | `/api/health` | État de la configuration et des fournisseurs |

## Backtesting

Rejouez des décisions passées et comparez-les au SPY après frais. Le mode simulation est gratuit et déterministe ; ajoutez `--llm` pour utiliser de vrais agents (avec confirmation de coût).

```bash
uv run python -m app.backtest --tickers NVDA,AMD --start 2026-03-01 --end 2026-06-30
```

**Instantané de backtest** (simulation reproductible sur 6 tickers, de 2025-06 à 2026-09, pondération égale) : le profil *Fast* a obtenu **+60,73 %** contre **+19,46 %** pour une référence momentum sur les mêmes dates et coûts ; alpha moyen *holdout* de **+3,45 % par décision** (IC 95 % +0,7 à +6,6). Les rapports sont enregistrés dans `backtests/`.

## Développement

```bash
uv run test         # suite de tests hors-ligne rapide
uv run test all     # tous les tests, incluant le test navigateur
uv run ruff check app scripts
```

## Feuille de route

L'avancement et les références de recherche sont détaillés dans le wiki d'origine : [Roadmap](https://github.com/kingabzpro/BetterTradingAgents/wiki/Roadmap).

## Avertissement

> [!WARNING]
> BetterTradingAgents est un projet éducatif, pas un conseil en investissement. Le portefeuille est simulé ; aucune fonctionnalité de ce projet n'exécute de transactions réelles.

Implémentation inspirée de [TradingAgents](https://github.com/TauricResearch/TradingAgents) et basée sur [kingabzpro/BetterTradingAgents](https://github.com/kingabzpro/BetterTradingAgents). Licence [MIT](LICENSE).
