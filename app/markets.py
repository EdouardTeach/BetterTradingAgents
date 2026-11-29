"""Market metadata, ticker suffix classification, benchmarks, and currency helpers.

One source of truth so international tickers (.PA, .DE, .L, .T, .HK, .TO, ...)
get regional macro context, an appropriate benchmark index instead of SPY, and
their native currency across agents, memory grading, discovery, and paper trading.
"""

from __future__ import annotations

US_INDEXES = {
    "spx": "^GSPC",
    "nasdaq": "^IXIC",
    "vix": "^VIX",
    "rates_10y": "^TNX",
}

CURRENCY_SYMBOLS: dict[str, str] = {
    "USD": "$",
    "EUR": "€",
    "GBP": "£",
    "GBp": "p",
    "GBX": "p",
    "CHF": "CHF ",
    "JPY": "¥",
    "CNY": "¥",
    "RMB": "¥",
    "HKD": "HK$",
    "CAD": "CA$",
    "AUD": "A$",
    "SEK": "kr ",
    "NOK": "kr ",
    "DKK": "kr ",
    "KRW": "₩",
    "INR": "₹",
    "BRL": "R$",
}

DISCOVERY_MARKETS: tuple[str, ...] = ("us", "eu", "uk", "asia", "global")

# Yahoo Finance ticker suffix -> regional market spec.
# US stocks have no suffix (or .US) and keep the exact legacy US index keys
# ("spx", "nasdaq", "vix", "rates_10y") plus "SPY" benchmark.
_SUFFIX_MAP: dict[str, dict] = {
    "PA": {
        "region": "eu",
        "label": "France (Euronext Paris)",
        "currency": "EUR",
        "benchmark": "^FCHI",
        "benchmark_name": "CAC 40",
        "indexes": {
            "local_index": "^FCHI",
            "broad_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "CAC 40 (^FCHI)",
            "broad_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    },
    "DE": {
        "region": "eu",
        "label": "Germany (Xetra)",
        "currency": "EUR",
        "benchmark": "^GDAXI",
        "benchmark_name": "DAX",
        "indexes": {
            "local_index": "^GDAXI",
            "broad_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "DAX (^GDAXI)",
            "broad_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    },
    "F": {
        "region": "eu",
        "label": "Germany (Frankfurt)",
        "currency": "EUR",
        "benchmark": "^GDAXI",
        "benchmark_name": "DAX",
        "indexes": {
            "local_index": "^GDAXI",
            "broad_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "DAX (^GDAXI)",
            "broad_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    },
    "AS": {
        "region": "eu",
        "label": "Netherlands (Euronext Amsterdam)",
        "currency": "EUR",
        "benchmark": "^AEX",
        "benchmark_name": "AEX",
        "indexes": {
            "local_index": "^AEX",
            "broad_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "AEX (^AEX)",
            "broad_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    },
    "BR": {
        "region": "eu",
        "label": "Belgium (Euronext Brussels)",
        "currency": "EUR",
        "benchmark": "^STOXX50E",
        "benchmark_name": "Euro Stoxx 50",
        "indexes": {
            "local_index": "^BFX",
            "broad_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "BEL 20 (^BFX)",
            "broad_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    },
    "MI": {
        "region": "eu",
        "label": "Italy (Borsa Italiana)",
        "currency": "EUR",
        "benchmark": "FTSEMIB.MI",
        "benchmark_name": "FTSE MIB",
        "indexes": {
            "local_index": "FTSEMIB.MI",
            "broad_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "FTSE MIB",
            "broad_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    },
    "MC": {
        "region": "eu",
        "label": "Spain (BME Madrid)",
        "currency": "EUR",
        "benchmark": "^IBEX",
        "benchmark_name": "IBEX 35",
        "indexes": {
            "local_index": "^IBEX",
            "broad_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "IBEX 35 (^IBEX)",
            "broad_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    },
    "SW": {
        "region": "ch",
        "label": "Switzerland (SIX)",
        "currency": "CHF",
        "benchmark": "^SSMI",
        "benchmark_name": "SMI",
        "indexes": {
            "local_index": "^SSMI",
            "broad_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "SMI (^SSMI)",
            "broad_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    },
    "L": {
        "region": "uk",
        "label": "United Kingdom (LSE)",
        "currency": "GBP",
        "benchmark": "^FTSE",
        "benchmark_name": "FTSE 100",
        "indexes": {
            "local_index": "^FTSE",
            "broad_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "FTSE 100 (^FTSE)",
            "broad_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    },
    "T": {
        "region": "jp",
        "label": "Japan (Tokyo)",
        "currency": "JPY",
        "benchmark": "^N225",
        "benchmark_name": "Nikkei 225",
        "indexes": {
            "local_index": "^N225",
            "broad_index": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "Nikkei 225 (^N225)",
            "broad_index": "S&P 500 (^GSPC)",
        },
    },
    "HK": {
        "region": "hk",
        "label": "Hong Kong (HKEX)",
        "currency": "HKD",
        "benchmark": "^HSI",
        "benchmark_name": "Hang Seng",
        "indexes": {
            "local_index": "^HSI",
            "broad_index": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "Hang Seng (^HSI)",
            "broad_index": "S&P 500 (^GSPC)",
        },
    },
    "TO": {
        "region": "ca",
        "label": "Canada (TSX)",
        "currency": "CAD",
        "benchmark": "^GSPTSE",
        "benchmark_name": "S&P/TSX",
        "indexes": {
            "local_index": "^GSPTSE",
            "broad_index": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "S&P/TSX (^GSPTSE)",
            "broad_index": "S&P 500 (^GSPC)",
        },
    },
    "V": {
        "region": "ca",
        "label": "Canada (TSX Venture)",
        "currency": "CAD",
        "benchmark": "^GSPTSE",
        "benchmark_name": "S&P/TSX",
        "indexes": {
            "local_index": "^GSPTSE",
            "broad_index": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "S&P/TSX (^GSPTSE)",
            "broad_index": "S&P 500 (^GSPC)",
        },
    },
    "AX": {
        "region": "au",
        "label": "Australia (ASX)",
        "currency": "AUD",
        "benchmark": "^AXJO",
        "benchmark_name": "ASX 200",
        "indexes": {
            "local_index": "^AXJO",
            "broad_index": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "ASX 200 (^AXJO)",
            "broad_index": "S&P 500 (^GSPC)",
        },
    },
    "KS": {
        "region": "kr",
        "label": "South Korea (KRX)",
        "currency": "KRW",
        "benchmark": "^KS11",
        "benchmark_name": "KOSPI",
        "indexes": {
            "local_index": "^KS11",
            "broad_index": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "KOSPI (^KS11)",
            "broad_index": "S&P 500 (^GSPC)",
        },
    },
    "SS": {
        "region": "cn",
        "label": "China (Shanghai)",
        "currency": "CNY",
        "benchmark": "000001.SS",
        "benchmark_name": "SSE Composite",
        "indexes": {
            "local_index": "000001.SS",
            "broad_index": "^HSI",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "SSE Composite (000001.SS)",
            "broad_index": "Hang Seng (^HSI)",
        },
    },
    "SZ": {
        "region": "cn",
        "label": "China (Shenzhen)",
        "currency": "CNY",
        "benchmark": "000001.SS",
        "benchmark_name": "SSE Composite",
        "indexes": {
            "local_index": "000001.SS",
            "broad_index": "^HSI",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "SSE Composite (000001.SS)",
            "broad_index": "Hang Seng (^HSI)",
        },
    },
    "NS": {
        "region": "in",
        "label": "India (NSE)",
        "currency": "INR",
        "benchmark": "^NSEI",
        "benchmark_name": "Nifty 50",
        "indexes": {
            "local_index": "^NSEI",
            "broad_index": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "Nifty 50 (^NSEI)",
            "broad_index": "S&P 500 (^GSPC)",
        },
    },
    "SA": {
        "region": "br",
        "label": "Brazil (B3)",
        "currency": "BRL",
        "benchmark": "^BVSP",
        "benchmark_name": "Ibovespa",
        "indexes": {
            "local_index": "^BVSP",
            "broad_index": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "Ibovespa (^BVSP)",
            "broad_index": "S&P 500 (^GSPC)",
        },
    },
}

# Fallback European exchanges sharing EUR + Euro Stoxx 50 macro context.
for _eu_suffix, _eu_label in (
    ("LS", "Portugal (Euronext Lisbon)"),
    ("VI", "Austria (Vienna)"),
    ("HE", "Finland (Nasdaq Helsinki)"),
    ("IR", "Ireland (Euronext Dublin)"),
):
    _SUFFIX_MAP[_eu_suffix] = {
        "region": "eu",
        "label": _eu_label,
        "currency": "EUR",
        "benchmark": "^STOXX50E",
        "benchmark_name": "Euro Stoxx 50",
        "indexes": {
            "local_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    }

for _nordic_suffix, _nordic_ccy, _nordic_label in (
    ("ST", "SEK", "Sweden (Nasdaq Stockholm)"),
    ("CO", "DKK", "Denmark (Nasdaq Copenhagen)"),
    ("OL", "NOK", "Norway (Oslo Bors)"),
):
    _SUFFIX_MAP[_nordic_suffix] = {
        "region": "eu",
        "label": _nordic_label,
        "currency": _nordic_ccy,
        "benchmark": "^STOXX50E",
        "benchmark_name": "Euro Stoxx 50",
        "indexes": {
            "local_index": "^STOXX50E",
            "us_sp500": "^GSPC",
            "vix": "^VIX",
            "rates_10y": "^TNX",
        },
        "index_labels": {
            "local_index": "Euro Stoxx 50 (^STOXX50E)",
            "us_sp500": "S&P 500 (^GSPC)",
        },
    }

_US_MARKET: dict = {
    "suffix": "",
    "region": "us",
    "label": "United States",
    "currency": "USD",
    "benchmark": "SPY",
    "benchmark_name": "SPY (S&P 500)",
    "indexes": dict(US_INDEXES),
    "index_labels": {
        "spx": "S&P 500 (^GSPC)",
        "nasdaq": "Nasdaq (^IXIC)",
    },
}


def ticker_suffix(ticker: str) -> str:
    """Exchange suffix after '.' (uppercased), or '' for plain US tickers.

    Special-cases US share-class dots like BRK.B / BF.B (single-letter suffix
    for NYSE share classes) so they still classify as US unless matched by a
    known 1-letter non-US exchange (.F Frankfurt, .L London, .T Tokyo, .V TSX-V).
    """
    clean = (ticker or "").strip().upper()
    if "." not in clean:
        return ""
    suffix = clean.rsplit(".", 1)[1]
    if suffix in _SUFFIX_MAP:
        return suffix
    if suffix == "US":
        return ""
    return ""


def market_for_ticker(ticker: str) -> dict:
    """Regional market specification for `ticker` (defaults to US)."""
    suffix = ticker_suffix(ticker)
    if not suffix:
        return dict(_US_MARKET)
    spec = _SUFFIX_MAP[suffix]
    return {"suffix": suffix, **spec}


def is_us_ticker(ticker: str) -> bool:
    return market_for_ticker(ticker)["region"] == "us"


def benchmark_for_ticker(ticker: str) -> str:
    return market_for_ticker(ticker)["benchmark"]


def default_currency_for_ticker(ticker: str) -> str:
    return market_for_ticker(ticker)["currency"]


def currency_symbol(currency: str | None) -> str:
    code = (currency or "USD").strip()
    if code in CURRENCY_SYMBOLS:
        return CURRENCY_SYMBOLS[code]
    upper = code.upper()
    return CURRENCY_SYMBOLS.get(upper, f"{upper} ")
