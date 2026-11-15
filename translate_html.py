#!/usr/bin/env python3
"""Traduit le texte visible des pages HTML (anglais -> français)."""
import re, glob, sys

T = {
    # --- Titres / navigation ---
    "Accuracy": "Précision",
    "Accuracy · BetterTradingAgents": "Précision · BetterTradingAgents",
    "BetterTradingAgents - owner sign-in": "BetterTradingAgents - connexion propriétaire",
    "Compare": "Comparer",
    "Compare · BetterTradingAgents": "Comparer · BetterTradingAgents",
    "Portfolio": "Portefeuille",
    "Portfolio · BetterTradingAgents": "Portefeuille · BetterTradingAgents",
    "Run History": "Historique",
    "Run History · BetterTradingAgents": "Historique · BetterTradingAgents",
    "Settings": "Paramètres",
    "Settings · BetterTradingAgents": "Paramètres · BetterTradingAgents",
    "Watchlist": "Liste de suivi",
    "Watchlist · BetterTradingAgents": "Liste de suivi · BetterTradingAgents",
    "Skip to content": "Aller au contenu",
    "Research": "Recherche",
    "Stocks": "Actions",
    "Analyze Stocks": "Analyser des actions",
    "Fast multi-agent stock analysis": "Analyse boursière multi-agents rapide",
    "Not investment advice.": "Ne constitue pas un conseil en investissement.",
    "Sign in": "Se connecter",
    "Owner token": "Jeton propriétaire",
    "This deployment is owner-protected. Enter the owner token to continue.":
        "Ce déploiement est protégé. Saisissez le jeton propriétaire pour continuer.",

    # --- Décisions ---
    "BUY": "ACHETER", "SELL": "VENDRE", "HOLD": "CONSERVER",
    "BUY and SELL": "ACHETER et VENDRER".replace("VENDRER", "VENDRE"),
    "All decisions": "Toutes les décisions",
    "No decision": "Aucune décision",
    "Decision": "Décision",
    "Decisions": "Décisions",
    "Call": "Signal",
    "Verdict": "Verdict",

    # --- Actions / boutons ---
    "Add": "Ajouter",
    "Add a ticker": "Ajouter un ticker",
    "Add to compare": "Ajouter à la comparaison",
    "Actions": "Actions",
    "Analyze all": "Tout analyser",
    "Analyze another": "En analyser une autre",
    "Analyze selected": "Analyser la sélection",
    "Cancel run": "Annuler l'analyse",
    "Clear": "Effacer",
    "Clear all": "Tout effacer",
    "Clear filters": "Effacer les filtres",
    "Clear history": "Effacer l'historique",
    "Download CSV": "Télécharger en CSV",
    "Download report": "Télécharger le rapport",
    "Enable": "Activer",
    "Enable notifications": "Activer les notifications",
    "Notifications on": "Notifications activées",
    "Refresh": "Actualiser",
    "Run": "Lancer",
    "Run again": "Relancer",
    "Run session now": "Lancer une session maintenant",
    "Save changes": "Enregistrer les modifications",
    "Save to watchlist": "Enregistrer dans la liste de suivi",
    "Select all": "Tout sélectionner",
    "Start an analysis": "Démarrer une analyse",
    "Use": "Utiliser",
    "Watch": "Suivre",
    "Reset to .env defaults": "Rétablir les valeurs par défaut de .env",
    "Reset to equity": "Réinitialiser sur la valeur du compte",
    "Open run history": "Ouvrir l'historique",
    "I Am Feeling Lucky": "J'ai de la chance",
    "Quick add:": "Ajout rapide :",
    "Or use": "Ou utilisez",

    # --- Filtres / tri ---
    "Filters": "Filtres",
    "From": "Du",
    "All depths": "Toutes les profondeurs",
    "All outlooks": "Tous les horizons",
    "All statuses": "Tous les statuts",
    "Newest first": "Plus récent d'abord",
    "Oldest first": "Plus ancien d'abord",
    "Advanced options": "Options avancées",
    "Depth:": "Profondeur :",
    "Your outlook:": "Votre horizon :",

    # --- Profondeur / horizons ---
    "Fast": "Rapide",
    "Fast · 3 agents": "Rapide · 3 agents",
    "Medium": "Moyen",
    "Pro": "Pro",
    "Pro · 7 agents": "Pro · 7 agents",
    "Max": "Max",
    "Max · 10 agents": "Max · 10 agents",
    "Expert": "Expert",
    "Day trading": "Day trading",
    "Short term": "Court terme",
    "Short term · Medium": "Court terme · Moyen",
    "Long term": "Long terme",
    "Intraday to ~2 days": "De quelques heures à ~2 jours",
    "Days to a few weeks": "De quelques jours à quelques semaines",
    "6 months to years": "De 6 mois à plusieurs années",

    # --- Statuts ---
    "Cancelled": "Annulée",
    "Completed": "Terminée",
    "Interrupted": "Interrompue",
    "Running": "En cours",
    "Preparing analysis": "Préparation de l'analyse",
    "Live analysis": "Analyse en direct",
    "Status": "Statut",
    "Off": "Désactivé",
    "Now": "Maintenant",
    "Current": "Actuel",

    # --- Chargements ---
    "Loading comparison…": "Chargement de la comparaison…",
    "Loading run history…": "Chargement de l'historique…",
    "Loading settings…": "Chargement des paramètres…",
    "Loading the accuracy report…": "Chargement du rapport de précision…",
    "Loading watchlist…": "Chargement de la liste de suivi…",

    # --- Tableaux / colonnes ---
    "Alpha": "Alpha",
    "Avg entry": "Prix d'entrée moyen",
    "Cash (paper)": "Liquidités (simulation)",
    "Confidence": "Confiance",
    "Date": "Date",
    "Debate": "Débat",
    "Entry": "Entrée",
    "Equity": "Valeur du compte",
    "Fill price": "Prix d'exécution",
    "Filled avg price": "Prix moyen d'exécution",
    "Last P&L": "Dernier P&L",
    "Notional": "Montant",
    "Orders": "Ordres",
    "Placed": "Passé",
    "Positions value": "Valeur des positions",
    "Qty": "Qté",
    "Realized": "Réalisé",
    "Result": "Résultat",
    "Results": "Résultats",
    "Return": "Rendement",
    "Shares": "Actions",
    "Side": "Sens",
    "Started": "Démarré",
    "Ticker": "Ticker",
    "Unrealized P&L": "P&L latent",
    "Value": "Valeur",
    "What changed": "Ce qui a changé",
    "Analysis runs": "Analyses",
    "Actions": "Actions",
    "Drawdown baseline": "Référence du drawdown",
    "window": "fenêtre",

    # --- Messages d'état vide ---
    "No decisions selected": "Aucune décision sélectionnée",
    "No filled order has a measurable window yet.": "Aucun ordre exécuté n'a encore de fenêtre mesurable.",
    "No graded calls yet": "Aucun signal évalué pour l'instant",
    "No open paper positions yet. BUY decisions on the analysis page offer a paper order.":
        "Aucune position simulée ouverte. Les décisions ACHETER de la page d'analyse proposent un ordre simulé.",
    "No orders yet. Paper orders are placed from a finished decision's result card.":
        "Aucun ordre pour l'instant. Les ordres simulés se passent depuis la carte résultat d'une décision terminée.",
    "No runs match the current filters": "Aucune analyse ne correspond aux filtres",
    "No saved runs yet": "Aucune analyse enregistrée",
    "No sessions yet. Enable autopilot or run one now.":
        "Aucune session pour l'instant. Activez le pilote automatique ou lancez-en une.",
    "Nothing on the watchlist": "Rien dans la liste de suivi",
    "Calls appear here once their window closes and the outcome is graded.":
        "Les signaux apparaissent ici une fois leur fenêtre close et leur résultat évalué.",
    "Adjust or clear the filters above to see more runs.":
        "Ajustez ou effacez les filtres ci-dessus pour voir plus d'analyses.",
    "Your completed analyses will appear here automatically.":
        "Vos analyses terminées apparaîtront ici automatiquement.",
    "Save a result from an analysis, or add a ticker above.":
        "Enregistrez un résultat d'analyse, ou ajoutez un ticker ci-dessus.",
    "Save a result to track its next call. Reanalyze when you want; this page never runs on a schedule.":
        "Enregistrez un résultat pour suivre son prochain signal. Relancez l'analyse quand vous voulez ; cette page ne s'exécute jamais automatiquement.",
    "Compare up to three decisions.": "Comparez jusqu'à trois décisions.",
    "Up to three decisions, same rows": "Jusqu'à trois décisions, mêmes lignes",
    "Up to 5 tickers, or let “I Am Feeling Lucky” screen the market for candidates.":
        "Jusqu'à 5 tickers, ou laissez « J'ai de la chance » repérer des candidats sur le marché.",

    # --- Descriptions de pages ---
    "Bull and bear argue their cases; a neutral judge weighs the exchange before the call.":
        "Le haussier et le baissier défendent leur thèse ; un juge neutre pèse l'échange avant de trancher.",
    "Market regime, technical, fundamental, news, sentiment and forecast analysts run in parallel.":
        "Les analystes régime de marché, technique, fondamental, actualités, sentiment et prévisions travaillent en parallèle.",
    "The manager weighs debate + holdings; a risk layer sizes and gates the trade.":
        "Le gérant pèse le débat et les positions ; une couche de risque dimensionne et valide l'opération.",
    "Market-only test run: no portfolio access, nothing saved, no trading. Download the report or chat with the manager to keep digging.":
        "Analyse test sur le marché seul : aucun accès au portefeuille, rien d'enregistré, aucun trading. Téléchargez le rapport ou discutez avec le gérant pour creuser.",
    "Every run is saved here; open one to revisit its decisions and evidence.":
        "Chaque analyse est enregistrée ici ; ouvrez-en une pour revoir ses décisions et ses preuves.",
    "Revisit earlier research and decisions": "Revoir les recherches et décisions passées",
    "Past calls vs the market": "Signaux passés vs marché",
    "Past calls vs what the market did": "Signaux passés vs ce que le marché a fait",
    "Graded automatically": "Évalué automatiquement",
    "Saved automatically": "Enregistré automatiquement",
    "Manual refresh only": "Actualisation manuelle uniquement",
    "Shareable view": "Vue partageable",
    "How it works": "Fonctionnement",
    "How calls are graded": "Comment les signaux sont évalués",
    "Settings page": "Page des paramètres",
    "Configuration · applies live, no restart":
        "Configuration · appliquée en direct, sans redémarrage",
    "simulation, not live-trading proof":
        "simulation, pas une preuve de performance en conditions réelles",
    "(opens in a new tab)": "(s'ouvre dans un nouvel onglet)",

    # --- Portefeuille ---
    "Open paper positions": "Positions simulées ouvertes",
    "Open paper positions in the Alpaca paper account":
        "Positions simulées ouvertes dans le compte Alpaca simulé",
    "Orders placed here (Alpaca paper)": "Ordres passés ici (Alpaca simulé)",
    "Paper account equity by day": "Valeur du compte simulé par jour",
    "Paper equity, last month": "Valeur du compte simulé, dernier mois",
    "Performance since fill (paper orders vs SPY)":
        "Performance depuis l'exécution (ordres simulés vs SPY)",
    "Your holdings · paper trades": "Vos positions · ordres simulés",
    "This portfolio is your Alpaca paper account.":
        "Ce portefeuille est votre compte Alpaca simulé.",
    "Alpaca paper": "Alpaca simulé",
    "Automated trading sessions": "Sessions de trading automatisées",
    "Recent automated sessions": "Sessions automatisées récentes",
    "Equity values as text": "Valeurs du compte en texte",
    "Watched tickers": "Tickers suivis",
    "Saved tickers · decision-change tracking":
        "Tickers enregistrés · suivi des changements de décision",
    "Graded decisions, newest first": "Décisions évaluées, plus récentes d'abord",
}

# Attributs (placeholder / title / aria-label)
A = {
    "Active filters: 0": "Filtres actifs : 0",
    "Aggregates by decision": "Agrégats par décision",
    "Compared decisions": "Décisions comparées",
    "Download the paper positions as CSV": "Télécharger les positions simulées en CSV",
    "Filter by decision": "Filtrer par décision",
    "Filter by depth": "Filtrer par profondeur",
    "Filter by outlook": "Filtrer par horizon",
    "Filter by status": "Filtrer par statut",
    "Go to BetterTradingAgents home": "Aller à l'accueil de BetterTradingAgents",
    "Graded decisions": "Décisions évaluées",
    "Optional note": "Note facultative",
    "Overall analysis progress": "Progression globale de l'analyse",
    "Per-signal outcomes and per-call dispersion": "Résultats par signal et dispersion par appel",
    "Runs from date": "Analyses à partir du",
    "Runs to date": "Analyses jusqu'au",
    "Saved analysis runs": "Analyses enregistrées",
    "Search runs by ticker or run id": "Rechercher par ticker ou identifiant",
    "Selected tickers": "Tickers sélectionnés",
    "Settings sections": "Sections des paramètres",
    "Sort runs": "Trier les analyses",
    "Ticker to watch": "Ticker à suivre",
    "Watched tickers": "Tickers suivis",
    "e.g. NVDA": "ex. NVDA",
    "Search ticker or run id": "Rechercher un ticker ou un identifiant",
    "Type a symbol, e.g. NVDA": "Saisissez un symbole, ex. NVDA",
    "Cash in the Alpaca paper account": "Liquidités du compte Alpaca simulé",
    "Cash + positions value": "Liquidités + valeur des positions",
    "Desktop notifications are on for finished sessions; click to turn them off":
        "Les notifications de bureau sont activées pour les sessions terminées ; cliquez pour les désactiver",
    "Equity change since the previous close": "Variation de la valeur du compte depuis la dernière clôture",
    "Get a desktop notification when a session finishes":
        "Recevoir une notification de bureau à la fin d'une session",
    "Open paper positions at live prices": "Positions simulées ouvertes aux prix en direct",
    "The local equity high-water mark the drawdown brake compares against; reset it after a deposit or withdrawal":
        "Le plus haut de valeur du compte auquel le frein de drawdown se compare ; réinitialisez-le après un dépôt ou un retrait",
}

# Phrases longues contenant des balises internes : remplacement brut du fragment
RAW = {
    "A call is graded once its": "Un signal est évalué une fois que sa",
    "are right or wrong by alpha vs SPY beyond ±1%; inside that band they are neutral.":
        "sont justes ou faux selon l'alpha face au SPY au-delà de ±1 % ; dans cette plage, ils sont neutres.",
    "and": "et",
    "closes: entry is the first close on/after the call date, exit the last close inside the window, and SPY is graded over the same days. The window follows the run's outlook: the next session for day trades, five trading days for short term, about a month for long term.":
        "clôt : l'entrée est la première clôture à partir de la date du signal, la sortie la dernière clôture dans la fenêtre, et le SPY est évalué sur les mêmes jours. La fenêtre suit l'horizon de l'analyse : la séance suivante en day trading, cinq séances en court terme, environ un mois en long terme.",
    "Cancelling stops this analysis from advancing. It cannot revoke a request an external provider has already accepted, and finished tickers are kept below.":
        "L'annulation arrête la progression de cette analyse. Elle ne peut pas révoquer une requête déjà acceptée par un fournisseur externe, et les tickers terminés sont conservés ci-dessous.",
    "Every call is graded after its window closes: what the stock returned, what SPY returned over the same days, and the verdict by the app's own rule. Right and wrong are decided by the same edges the reflections use, and small samples stay labeled: read n=3 as a curiosity, not a statistic.":
        "Chaque signal est évalué à la clôture de sa fenêtre : le rendement de l'action, celui du SPY sur les mêmes jours, et le verdict selon la règle de l'application. Juste et faux sont décidés avec les mêmes seuils que ceux des réflexions, et les petits échantillons restent signalés : lisez n=3 comme une curiosité, pas comme une statistique.",
    "Hit rate counts decisive calls only; neutrals stay visible as their own count. A repeated analysis of the same call on the same day counts once, so re-runs cannot multiply one outcome.":
        "Le taux de réussite ne compte que les signaux tranchés ; les neutres restent visibles à part. Une analyse répétée du même signal le même jour ne compte qu'une fois, pour qu'une relance ne multiplie pas un résultat.",
    "is right when the stock slides more than 2% (standing aside saved money), wrong when it gains more than 2% (a missed gain), neutral in between.":
        "est juste quand l'action recule de plus de 2 % (rester à l'écart a fait économiser), faux quand elle gagne plus de 2 % (un gain manqué), neutre entre les deux.",
    "on a finished result or run, or add one above.":
        "sur un résultat ou une analyse terminée, ou ajoutez-en un ci-dessus.",
    "on any finished result card.": "sur n'importe quelle carte de résultat terminée.",
    ") on the": ") sur la",
    "The selection lives in the page address: refresh or share the link and the same columns come back. Every chart fact and call value is also listed as text.":
        "La sélection est stockée dans l'adresse de la page : actualisez ou partagez le lien et les mêmes colonnes reviennent. Chaque donnée du graphique et chaque valeur de signal est aussi listée en texte.",
}

def tr_text(m):
    s = m.group(2)
    core = s.strip()
    if core in T:
        return m.group(1) + s.replace(core, T[core]) + m.group(3)
    if core in RAW:
        return m.group(1) + s.replace(core, RAW[core]) + m.group(3)
    return m.group(0)

def tr_attr(m):
    name, val = m.group(1), m.group(2)
    return f'{name}="{A.get(val, T.get(val, val))}"'

def main():
    files = glob.glob("static/*.html")
    for f in files:
        src = open(f, encoding="utf-8").read()
        out = re.sub(r"(>)([^<>{}]+)(<)", tr_text, src)
        out = re.sub(r'\b(placeholder|title|aria-label|alt)="([^"]+)"', tr_attr, out)
        out = out.replace('<html lang="en"', '<html lang="fr"')
        if out != src:
            open(f, "w", encoding="utf-8").write(out)
            print("traduit :", f)

    # Rapport des chaînes non couvertes
    import subprocess
    print("\nChaînes restantes en anglais probable :")
    subprocess.run(
        r"""grep -rhoE ">[^<>{}]*[A-Za-z]{3,}[^<>{}]*<" static/*.html | sed 's/^>//;s/<$//;s/^ *//;s/ *$//' | sort -u | grep -E '^[A-Z][a-z]+ [a-z]+' | head -40""",
        shell=True)

if __name__ == "__main__":
    main()