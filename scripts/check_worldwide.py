"""Offline checks for the Worldwide edition: regional markets, benchmarks,
multi-region discovery, currency handling, and the local SQLite paper wallet.

Run: PYTHONPATH=. uv run python scripts/check_worldwide.py
"""

import asyncio
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path

_TMP = Path(tempfile.mkdtemp()) / "worldwide_test.db"
os.environ["DB_PATH"] = str(_TMP)
os.environ["LLM_API_KEY"] = ""
os.environ["ALPACA_API_KEY_ID"] = ""
os.environ["ALPACA_API_SECRET_KEY"] = ""
os.environ["ALPACA_TRADING_ENABLED"] = "0"
os.environ["PAPER_BROKER_MODE"] = "alpaca"

import httpx  # noqa: E402

from app import broker, discovery, markets, run_history  # noqa: E402
from app.agents import market as market_agent  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402
from app.models import RunStatus, StockAnalysis  # noqa: E402
from app.tools import market_data  # noqa: E402


async def checks() -> None:
    # ---- 1. Market classification, currency & benchmarks --------------------
    assert markets.is_us_ticker("NVDA") and markets.is_us_ticker("BRK.B")
    assert markets.benchmark_for_ticker("NVDA") == "SPY"
    assert markets.benchmark_for_ticker("MC.PA") == "^FCHI"
    assert markets.benchmark_for_ticker("SAP.DE") == "^GDAXI"
    assert markets.benchmark_for_ticker("SHEL.L") == "^FTSE"
    assert markets.benchmark_for_ticker("7203.T") == "^N225"
    assert markets.default_currency_for_ticker("MC.PA") == "EUR"
    assert markets.default_currency_for_ticker("7203.T") == "JPY"
    assert markets.currency_symbol("EUR") == "€"
    assert markets.currency_symbol("GBP") == "£"
    print("market metadata OK: suffixes, currencies, benchmarks")

    # ---- 2. Regional market context + agent mock ----------------------------
    real_index_stats = market_data._index_stats
    market_data._market_context_cache = None
    market_data._regional_market_caches.clear()
    seen_symbols: list[str] = []

    def fake_index_stats(symbol: str) -> dict:
        seen_symbols.append(symbol)
        return {
            "last": 7800.0 if symbol == "^FCHI" else 5200.0,
            "change_5d_pct": 1.5,
            "change_21d_pct": 3.1,
            "above_sma20": True,
        }

    market_data._index_stats = fake_index_stats
    try:
        fr_ctx = await market_data.get_market_context("MC.PA")
        assert "local_index" in fr_ctx and "broad_index" in fr_ctx
        assert fr_ctx["market_region"] == "France (Euronext Paris)"
        assert "^FCHI" in seen_symbols and "^STOXX50E" in seen_symbols

        us_ctx = await market_data.get_market_context("NVDA")
        assert "spx" in us_ctx and "nasdaq" in us_ctx
        assert "^GSPC" in seen_symbols
    finally:
        market_data._index_stats = real_index_stats
        market_data._market_context_cache = None
        market_data._regional_market_caches.clear()

    fr_mock = market_agent.mock("MC.PA", fr_ctx)
    assert fr_mock["signal"] == "bullish"
    assert "CAC 40" in fr_mock["summary"]
    us_mock = market_agent.mock("NVDA", us_ctx)
    assert us_mock["summary"].startswith("[mock] S&P 5d")
    print("regional macro context & mock OK")

    # ---- 3. FX rate handling (same currency + GBp pence -> GBP) -------------
    assert await market_data.get_fx_rate("EUR", "EUR") == 1.0
    assert await market_data.get_fx_rate("GBp", "GBP") == 0.01
    print("fx unit conversion OK (EUR=EUR, GBp->GBP=0.01)")

    # ---- 4. Multi-region discovery ("eu") -----------------------------------
    real_cached_for = discovery._cached_candidates_for
    eu_closes = [100.0 + i * 0.4 for i in range(160)]
    eu_snapshot = (
        {
            "MC.PA": list(eu_closes),
            "AIR.PA": list(eu_closes),
            "SAP.DE": list(eu_closes),
            "ASML.AS": list(eu_closes),
            "OR.PA": list(eu_closes),
        },
        {
            "MC.PA": 30_000_000_000.0,
            "AIR.PA": 25_000_000_000.0,
            "SAP.DE": 40_000_000_000.0,
            "ASML.AS": 45_000_000_000.0,
            "OR.PA": 35_000_000_000.0,
        },
    )
    discovery._cached_candidates_for = lambda market: (eu_snapshot, False)
    try:
        eu_pick = await discovery.discover_stocks("short_term", 3, market="eu")
        assert eu_pick["market"] == "eu" and len(eu_pick["tickers"]) == 3
    finally:
        discovery._cached_candidates_for = real_cached_for
    print("multi-region discovery OK:", eu_pick["tickers"])

    # ---- 5. Local Worldwide paper wallet (SQLite) ---------------------------
    await run_history.init()
    await broker.init()
    real_get_price = market_data.get_current_price

    async def fake_price(ticker: str):
        return {"MC.PA": 620.0, "NVDA": 130.0}.get(ticker)

    market_data.get_current_price = fake_price
    orig_mode = settings.paper_broker_mode
    orig_ccy = settings.local_paper_currency
    orig_cash = settings.local_paper_starting_cash
    orig_enabled = settings.alpaca_trading_enabled
    try:
        settings.paper_broker_mode = "local"
        settings.local_paper_currency = "EUR"
        settings.local_paper_starting_cash = 100_000.0
        settings.alpaca_trading_enabled = True

        st = await broker.status()
        assert st.configured is True and st.mode == "local" and st.currency == "EUR"

        acct0 = await broker.account()
        assert acct0.account_number == "LOCAL-WORLDWIDE"
        assert acct0.equity == 100_000.0 and acct0.cash == 100_000.0

        run_id = "ww-run-1"
        analysis = StockAnalysis(
            ticker="MC.PA",
            company_name="LVMH",
            currency="EUR",
            price=600.0,
            decision="BUY",
            confidence=0.72,
            as_of=datetime.now(timezone.utc).isoformat(),
        )
        run = RunStatus(
            run_id=run_id,
            tickers=["MC.PA"],
            status="completed",
            results={"MC.PA": analysis},
            started_at=1000.0,
            finished_at=1001.0,
        )
        await run_history.save(run)

        sell_run_id = "ww-run-sell"
        sell_analysis = StockAnalysis(
            ticker="MC.PA",
            company_name="LVMH",
            currency="EUR",
            price=640.0,
            decision="SELL",
            confidence=0.70,
            as_of=datetime.now(timezone.utc).isoformat(),
        )
        sell_run = RunStatus(
            run_id=sell_run_id,
            tickers=["MC.PA"],
            status="completed",
            results={"MC.PA": sell_analysis},
            started_at=1002.0,
            finished_at=1003.0,
        )
        await run_history.save(sell_run)

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1") as client:
            resp = await client.post(
                "/api/broker/orders",
                json={"run_id": run_id, "ticker": "MC.PA", "side": "buy", "qty": 5, "confirm": True},
            )
            assert resp.status_code == 200, resp.text
            order = resp.json()
            assert order["status"] == "filled" and order["filled_avg_price"] == 620.0

            acct1 = (await client.get("/api/broker/account")).json()
            assert acct1["cash"] == 96_900.0 and acct1["equity"] == 100_000.0

            pos = (await client.get("/api/broker/positions")).json()
            assert len(pos) == 1 and pos[0]["symbol"] == "MC.PA" and pos[0]["currency"] == "EUR"

            eq = (await client.get("/api/broker/equity?period=1M")).json()
            assert eq["equity"][-1] == 100_000.0

            sell_resp = await client.post(
                "/api/broker/orders",
                json={"run_id": sell_run_id, "ticker": "MC.PA", "side": "sell", "qty": 2, "confirm": True},
            )
            assert sell_resp.status_code == 200, sell_resp.text
            assert sell_resp.json()["status"] == "filled"
            acct2 = (await client.get("/api/broker/account")).json()
            assert acct2["cash"] == 98_140.0 and acct2["equity"] == 100_000.0
            pos2 = (await client.get("/api/broker/positions")).json()
            assert len(pos2) == 1 and pos2[0]["quantity"] == 3.0

        reset = await broker.reset_local_account()
        assert reset.cash == 100_000.0 and reset.equity == 100_000.0
        assert await broker.positions() == []
    finally:
        market_data.get_current_price = real_get_price
        settings.paper_broker_mode = orig_mode
        settings.local_paper_currency = orig_ccy
        settings.local_paper_starting_cash = orig_cash
        settings.alpaca_trading_enabled = orig_enabled
    print("local worldwide paper wallet OK: buy, mark-to-market, positions, equity, reset")


if __name__ == "__main__":
    asyncio.run(checks())
