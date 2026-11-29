"""Lightweight stock discovery for the "I Am Feeling Lucky" action.

Ranking follows the published cross-sectional momentum literature:

- 3-6 month formation returns predict continuation (Jegadeesh & Titman 1993,
  Journal of Finance), so the score weighs 63- and 126-day returns.
- The most recent month reverses instead of continuing (Jegadeesh 1990,
  Journal of Finance; Lehmann 1990, QJE) - the reason academics use 12-1
  momentum - so formation windows skip the last 21 sessions and a positive
  last-month return is penalized rather than rewarded.
- Smooth, continuous price paths carry more persistent momentum than jumpy
  spikes ("frog in the pan", Da, Gurun & Warachka 2014, RFS), scored as the
  share of up days minus down days over the formation window.
- Nearness to the 52-week high predicts returns better than raw momentum and
  does not revert long-term (George & Hwang 2004, Journal of Finance).
- The momentum term is volatility-scaled, which halves momentum-crash risk
  (Barroso & Santa-Clara 2015, JFE; Moreira & Muir 2017, JPE).
"""

import asyncio
import logging
from collections.abc import Collection
from math import sqrt
from statistics import mean, pstdev
from threading import Lock
from time import monotonic

from app.markets import DISCOVERY_MARKETS
from app.outlook import Outlook


def _yf():
    """Import yfinance lazily (P2.10): the screener path is the only
    user, so ordinary runs never pay the pandas import at startup."""
    import yfinance

    return yfinance

logger = logging.getLogger("discovery")
MIN_MARKET_CAP_USD = 1_000_000_000
MAX_MARKET_CAP_USD = 50_000_000_000
MIN_REVENUE_GROWTH_PCT = 10
MIN_TRAILING_REVENUE_USD = 100_000_000
MIN_AVG_DAILY_VOLUME = 500_000
SCREEN_SIZE = 60
CACHE_TTL_SECONDS = 60 * 60
MIN_BARS = 150  # enough history for the 6-month skip-month formation window
REVERSAL_WEIGHT = 0.25  # penalty on the 21-day return (short-term reversal)
SMOOTHNESS_POINTS = 3.0  # frog-in-the-pan weight (Da et al. 2014)
HIGH_POINTS = 2.0  # 52-week-high proximity weight (George & Hwang 2004)

_candidate_cache: tuple[
    float, tuple[dict[str, list[float]], dict[str, float]]
] | None = None
_market_caches: dict[
    str, tuple[float, tuple[dict[str, list[float]], dict[str, float]]]
] = {}
_candidate_cache_lock = Lock()

# Market screen configurations. "us" keeps the exact legacy $1B-$50B USD caps;
# international zones widen/omit the nominal cap where local currencies differ.
_MARKET_SCREEN_SPECS: dict[str, dict] = {
    "us": {
        "regions": ("us",),
        "exchanges": ("NMS", "NYQ", "ASE"),
        "min_cap": MIN_MARKET_CAP_USD,
        "max_cap": MAX_MARKET_CAP_USD,
        "min_vol": MIN_AVG_DAILY_VOLUME,
        "min_rev": MIN_TRAILING_REVENUE_USD,
        "size": SCREEN_SIZE,
    },
    "eu": {
        "regions": ("fr", "de", "nl", "it", "es", "ch", "be"),
        "exchanges": ("PAR", "GER", "AMS", "MIL", "MCE", "EBS", "BRU"),
        "min_cap": 500_000_000,
        "max_cap": 150_000_000_000,
        "min_vol": 100_000,
        "min_rev": 50_000_000,
        "size": SCREEN_SIZE,
    },
    "uk": {
        "regions": ("gb",),
        "exchanges": ("LSE",),
        "min_cap": 400_000_000,
        "max_cap": 150_000_000_000,
        "min_vol": 100_000,
        "min_rev": 50_000_000,
        "size": SCREEN_SIZE,
    },
    "asia": {
        "regions": ("jp", "hk", "au", "sg"),
        "exchanges": ("JPX", "HKG", "ASX", "SES"),
        "min_cap": 500_000_000,
        "max_cap": None,  # JPY/HKD/KRW nominal values can exceed 50B
        "min_vol": 150_000,
        "min_rev": 50_000_000,
        "size": SCREEN_SIZE,
    },
}

# (63-day, 126-day) continuation weights by horizon; the day-trade horizon
# still leans on the 3-month window because 1-month momentum is a reversal,
# not a continuation, signal (Jegadeesh 1990).
CONTINUATION_WEIGHTS = {
    "day_trade": (0.50, 0.25),
    "short_term": (0.40, 0.35),
    "long_term": (0.20, 0.55),
}


async def discover_stocks(
    outlook: Outlook,
    limit: int = 5,
    exclude: Collection[str] = (),
    market: str = "us",
) -> dict:
    """Return the strongest risk-adjusted momentum candidates right now.

    `market` selects the regional universe ("us", "eu", "uk", "asia", "global").
    """
    norm_market = (market or "us").strip().lower()
    if norm_market not in DISCOVERY_MARKETS:
        raise ValueError(f"unsupported discovery market: {market}")

    if norm_market == "us":
        (histories, market_caps), cache_hit = await asyncio.to_thread(_cached_candidates)
        min_cap, max_cap = MIN_MARKET_CAP_USD, MAX_MARKET_CAP_USD
    else:
        (histories, market_caps), cache_hit = await asyncio.to_thread(
            _cached_candidates_for, norm_market
        )
        spec = _MARKET_SCREEN_SPECS.get(norm_market, {})
        min_cap = spec.get("min_cap", 0)
        max_cap = spec.get("max_cap")
    ranked = rank_candidates(
        histories,
        market_caps,
        outlook,
        len(histories),
        min_cap=min_cap,
        max_cap=max_cap,
    )
    excluded = {ticker.upper() for ticker in exclude}
    fresh = [item for item in ranked if item["ticker"] not in excluded]
    backfill = [item for item in ranked if item["ticker"] in excluded]
    chosen = (fresh + backfill)[:limit]
    if len(chosen) < limit:
        raise ValueError(
            f"not enough current market data to select {limit} candidates"
        )
    return {
        "tickers": [item["ticker"] for item in chosen],
        "market": norm_market,
        "universe_size": len(histories),
        "excluded_tickers": sorted(excluded),
        "minimum_market_cap_usd": MIN_MARKET_CAP_USD,
        "maximum_market_cap_usd": MAX_MARKET_CAP_USD,
        "minimum_revenue_growth_pct": MIN_REVENUE_GROWTH_PCT,
        "cached": cache_hit,
        "cache_ttl_seconds": CACHE_TTL_SECONDS,
        "method": (
            "growth eligibility plus momentum research: 3-6 month continuation "
            "minus last-month reversal (Jegadeesh & Titman 1993; Jegadeesh 1990), "
            "path smoothness (Da et al. 2014), 52-week-high proximity "
            "(George & Hwang 2004), volatility-scaled (Barroso & Santa-Clara 2015)"
        ),
        "disclaimer": "Candidates are not guaranteed to be profitable or investment advice.",
    }


def rank_candidates(
    histories: dict[str, list[float]],
    market_caps: dict[str, float],
    outlook: Outlook,
    limit: int = 5,
    min_cap: float = MIN_MARKET_CAP_USD,
    max_cap: float | None = MAX_MARKET_CAP_USD,
) -> list[dict]:
    """Rank histories with a small, explainable, research-grounded score."""
    w63, w126 = CONTINUATION_WEIGHTS[outlook]
    ranked = []
    for ticker, closes in histories.items():
        market_cap = market_caps.get(ticker, 0)
        if (
            market_cap <= min_cap
            or (max_cap is not None and market_cap >= max_cap)
            or len(closes) < MIN_BARS
            or any(price <= 0 for price in closes[-MIN_BARS:])
        ):
            continue
        ret21 = _pct_change(closes, 21)
        # Formation returns skip the most recent month, the standard 12-1
        # construction (Jegadeesh 1990; Jegadeesh & Titman 1993): the last
        # month reverses, so a fresh +35% blow-off drops out of the signal.
        ret63 = _skip_month_change(closes, 63)
        ret126 = _skip_month_change(closes, 126)
        daily = [cur / prev - 1 for prev, cur in zip(closes[-64:-1], closes[-63:])]
        volatility = pstdev(daily) * sqrt(252) * 100
        # Penalize only a positive last-month return (late-stage blow-off).
        # Rewarding a negative one would turn this into a bottom-fishing
        # reversal screen, which feeds the manager crashed bouncers instead
        # of intact trends.
        momentum = w63 * ret63 + w126 * ret126 - REVERSAL_WEIGHT * max(ret21, 0.0)
        # Frog in the pan (Da et al. 2014): continuous upward drift persists,
        # discrete jumps fade. Up-day dominance is not re-signed for losers
        # because this is a long-only candidate list.
        up_days = sum(1 for prev, cur in zip(closes[-64:-1], closes[-63:]) if cur > prev)
        smoothness = 2 * up_days / 63 - 1
        # 52-week-high proximity (George & Hwang 2004), from the 1-year window.
        high_proximity = closes[-1] / max(closes)
        sma20, sma50 = mean(closes[-20:]), mean(closes[-50:])
        trend = (1 if closes[-1] > sma20 else -1) + (1.5 if sma20 > sma50 else -1.5)
        score = (
            momentum / max(volatility / 20, 0.75)
            + SMOOTHNESS_POINTS * smoothness
            + HIGH_POINTS * high_proximity
            + trend
        )
        ranked.append(
            {"ticker": ticker, "score": round(score, 4), "market_cap_usd": market_cap}
        )
    return sorted(ranked, key=lambda item: (-item["score"], item["ticker"]))[:limit]


def _pct_change(closes: list[float], days: int) -> float:
    return (closes[-1] / closes[-days - 1] - 1) * 100


def _skip_month_change(closes: list[float], days: int) -> float:
    """Percent change over a `days` window that skips the last 21 sessions."""
    return (closes[-22] / closes[-days - 22] - 1) * 100


def _cached_candidates_for(market: str) -> tuple[
    tuple[dict[str, list[float]], dict[str, float]], bool
]:
    """Regional variant of `_cached_candidates` with per-market 1-hour cache."""
    if market == "us":
        return _cached_candidates()
    with _candidate_cache_lock:
        now = monotonic()
        hit = _market_caches.get(market)
        if hit and now - hit[0] < CACHE_TTL_SECONDS:
            return hit[1], True
        if market == "global":
            histories: dict[str, list[float]] = {}
            caps: dict[str, float] = {}
            for sub in ("us", "eu", "uk", "asia"):
                sub_h, sub_c = _download_candidates(sub, per_region_limit=15)
                histories.update(sub_h)
                caps.update(sub_c)
            candidates = (histories, caps)
        else:
            candidates = _download_candidates(market)
        if len(candidates[0]) >= 5:
            _market_caches[market] = (monotonic(), candidates)
        return candidates, False


def _cached_candidates() -> tuple[
    tuple[dict[str, list[float]], dict[str, float]], bool
]:
    """Reuse one provider snapshot for an hour and prevent duplicate refreshes."""
    global _candidate_cache
    with _candidate_cache_lock:
        now = monotonic()
        if _candidate_cache and now - _candidate_cache[0] < CACHE_TTL_SECONDS:
            return _candidate_cache[1], True
        candidates = _download_candidates()
        if len(candidates[0]) >= 5:
            _candidate_cache = (monotonic(), candidates)
        return candidates, False


def _download_candidates(
    market: str = "us", per_region_limit: int | None = None
) -> tuple[dict[str, list[float]], dict[str, float]]:
    market_caps = _screen_growth_candidates(market)
    eligible = list(market_caps)[:per_region_limit] if per_region_limit else list(market_caps)
    if not eligible:
        return {}, {}
    try:
        data = _yf().download(
            " ".join(eligible),
            period="1y",
            interval="1d",
            auto_adjust=True,
            progress=False,
            threads=True,
            group_by="ticker",
            timeout=15,
        )
    except Exception as exc:  # noqa: BLE001 - provider failures become a useful API error
        logger.warning("stock discovery download failed (%s): %s", market, exc)
        return {}, market_caps

    histories = {}
    for ticker in eligible:
        try:
            closes = data[ticker]["Close"].dropna().tolist()
        except (KeyError, TypeError):
            continue
        values = [float(value) for value in closes]
        if values:
            histories[ticker] = values
    return histories, market_caps


def _screen_growth_candidates(market: str = "us") -> dict[str, float]:
    """Find liquid, growing companies in `market` with room to break out."""
    spec = _MARKET_SCREEN_SPECS.get(market, _MARKET_SCREEN_SPECS["us"])
    filters = []
    regions = spec["regions"]
    if len(regions) == 1:
        filters.append(_yf().EquityQuery("eq", ["region", regions[0]]))
    else:
        filters.append(_yf().EquityQuery("is-in", ["region", *regions]))
    if spec["exchanges"]:
        filters.append(_yf().EquityQuery("is-in", ["exchange", *spec["exchanges"]]))
    if spec["min_cap"]:
        filters.append(_yf().EquityQuery("gt", ["intradaymarketcap", spec["min_cap"]]))
    if spec["max_cap"] is not None:
        filters.append(_yf().EquityQuery("lt", ["intradaymarketcap", spec["max_cap"]]))
    if spec["min_rev"]:
        filters.append(
            _yf().EquityQuery("gt", ["totalrevenues.lasttwelvemonths", spec["min_rev"]])
        )
    filters.append(
        _yf().EquityQuery(
            "gt", ["totalrevenues1yrgrowth.lasttwelvemonths", MIN_REVENUE_GROWTH_PCT]
        )
    )
    filters.append(_yf().EquityQuery("gt", ["avgdailyvol3m", spec["min_vol"]]))

    try:
        query = _yf().EquityQuery("and", filters)
        quotes = _yf().screen(
            query,
            size=spec["size"],
            sortField="totalrevenues1yrgrowth.lasttwelvemonths",
            sortAsc=False,
        ).get("quotes", [])
    except Exception as exc:  # noqa: BLE001 - provider failures become a useful API error
        logger.warning("market-cap screen failed (%s): %s", market, exc)
        return {}
    max_cap = spec["max_cap"]
    min_cap = spec["min_cap"]
    return {
        quote["symbol"]: float(quote.get("marketCap") or quote.get("intradaymarketcap"))
        for quote in quotes
        if quote.get("symbol")
        and isinstance(
            quote.get("marketCap") or quote.get("intradaymarketcap"), (int, float)
        )
        and (quote.get("marketCap") or quote.get("intradaymarketcap")) > min_cap
        and (
            max_cap is None
            or (quote.get("marketCap") or quote.get("intradaymarketcap")) < max_cap
        )
    }
