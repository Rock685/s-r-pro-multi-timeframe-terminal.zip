from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Dict, List

from .mock_data import (
    Candle,
    generate_ohlcv_bars,
    generate_synchronized_mtf_data,
    parse_timeframe_seconds,
)

# API ticker routing tables for Crypto, Forex Majors, Metals, Indices & Volatility
YFINANCE_TICKER_MAP: Dict[str, str] = {
    # Crypto
    "BTC/USDT": "BTC-USD",
    "ETH/USDT": "ETH-USD",
    "SOL/USDT": "SOL-USD",
    # Forex Majors
    "EURUSD": "EURUSD=X",
    "GBPUSD": "GBPUSD=X",
    "USDJPY": "USDJPY=X",
    "USDCHF": "USDCHF=X",
    "AUDUSD": "AUDUSD=X",
    "USDCAD": "USDCAD=X",
    "NZDUSD": "NZDUSD=X",
    # Commodities (Metals)
    "XAUUSD": "GC=F",
    "XAGUSD": "SI=F",
    # Volatility & Indices
    "US30": "^DJI",
    "NAS100": "^NDX",
    "SPX500": "^GSPC",
    "GER40": "^GDAXI",
    "VIX": "^VIX",
    # Equities
    "AAPL": "AAPL",
    "SPY": "SPY",
    "NVDA": "NVDA",
}

CCXT_CRYPTO_SYMBOLS: Dict[str, str] = {
    "BTC/USDT": "BTC/USDT",
    "ETH/USDT": "ETH/USDT",
    "SOL/USDT": "SOL/USDT",
    "BTCUSDT": "BTC/USDT",
    "ETHUSDT": "ETH/USDT",
    "SOLUSDT": "SOL/USDT",
}


def resolve_yfinance_ticker(symbol: str) -> str:
    """Resolve UI symbol to its Yahoo Finance ticker (Forex, Futures, Indices, Crypto, Equities)."""
    if symbol in YFINANCE_TICKER_MAP:
        return YFINANCE_TICKER_MAP[symbol]
    upper = symbol.upper()
    if upper in YFINANCE_TICKER_MAP:
        return YFINANCE_TICKER_MAP[upper]
    if "/" in upper:
        base, quote = upper.split("/", 1)
        if quote in ("USDT", "USD"):
            return f"{base}-USD"
    return upper


def resolve_ccxt_symbol(symbol: str) -> str | None:
    """Resolve UI symbol to a CCXT spot/perp pair if it is a crypto asset."""
    upper = symbol.upper()
    if upper in CCXT_CRYPTO_SYMBOLS:
        return CCXT_CRYPTO_SYMBOLS[upper]
    if "/" in upper:
        return upper
    return None


class DataAdapter(ABC):
    """Unified OHLCV market data adapter interface."""

    @abstractmethod
    def fetch_mtf(
        self,
        symbol: str,
        base_ltf_tf: str,
        bias_multiplier: int,
        htf_multiplier: int,
        bars_per_pane: int = 260,
    ) -> Dict[str, List[Candle]]:
        """Fetch synchronized HTF, Bias, and LTF candle arrays."""


class MockDataAdapter(DataAdapter):
    """Offline deterministic generator requiring zero API keys."""

    def fetch_mtf(
        self,
        symbol: str,
        base_ltf_tf: str,
        bias_multiplier: int,
        htf_multiplier: int,
        bars_per_pane: int = 260,
    ) -> Dict[str, List[Candle]]:
        return generate_synchronized_mtf_data(
            symbol=symbol,
            base_ltf_tf=base_ltf_tf,
            bias_multiplier=bias_multiplier,
            htf_multiplier=htf_multiplier,
            bars_per_pane=bars_per_pane,
        )


class CCXTDataAdapter(DataAdapter):
    """Crypto OHLCV adapter using CCXT public endpoints; routes non-crypto to yfinance/mock."""

    def __init__(self, exchange_id: str = "binance") -> None:
        self.exchange_id = exchange_id
        self._fallback = MockDataAdapter()

    def _map_tf(self, seconds: int) -> str:
        mapping = {
            60: "1m",
            180: "3m",
            300: "5m",
            900: "15m",
            1800: "30m",
            3600: "1h",
            7200: "2h",
            14400: "4h",
            21600: "6h",
            43200: "12h",
            86400: "1d",
        }
        closest = min(mapping.keys(), key=lambda k: abs(k - seconds))
        return mapping[closest]

    def fetch_mtf(
        self,
        symbol: str,
        base_ltf_tf: str,
        bias_multiplier: int,
        htf_multiplier: int,
        bars_per_pane: int = 260,
    ) -> Dict[str, List[Candle]]:
        ccxt_pair = resolve_ccxt_symbol(symbol)
        if ccxt_pair is None:
            # Non-crypto asset (Forex/Metals/Indices) routed to YFinanceDataAdapter with mock fallback
            return YFinanceDataAdapter().fetch_mtf(
                symbol, base_ltf_tf, bias_multiplier, htf_multiplier, bars_per_pane
            )

        try:
            import ccxt  # type: ignore

            exchange_cls = getattr(ccxt, self.exchange_id)
            exchange = exchange_cls({"enableRateLimit": True})
            ltf_sec = parse_timeframe_seconds(base_ltf_tf)
            bias_sec = ltf_sec * max(1, bias_multiplier)
            htf_sec = bias_sec * max(1, htf_multiplier)

            def _fetch(tf_sec: int) -> List[Candle]:
                tf_str = self._map_tf(tf_sec)
                raw = exchange.fetch_ohlcv(ccxt_pair, timeframe=tf_str, limit=bars_per_pane)
                return [
                    Candle(
                        time=int(row[0] // 1000),
                        open=float(row[1]),
                        high=float(row[2]),
                        low=float(row[3]),
                        close=float(row[4]),
                        volume=float(row[5]),
                    )
                    for row in raw
                ]

            return {
                "htf": _fetch(htf_sec),
                "bias": _fetch(bias_sec),
                "ltf": _fetch(ltf_sec),
            }
        except Exception:
            return self._fallback.fetch_mtf(
                symbol, base_ltf_tf, bias_multiplier, htf_multiplier, bars_per_pane
            )


class YFinanceDataAdapter(DataAdapter):
    """Multi-asset OHLCV adapter (Forex, Metals, Indices, Equities, Crypto) via yfinance."""

    def __init__(self) -> None:
        self._fallback = MockDataAdapter()

    def _map_tf(self, seconds: int) -> tuple[str, str]:
        if seconds <= 300:
            return "5m", "5d"
        if seconds <= 900:
            return "15m", "30d"
        if seconds <= 3600:
            return "1h", "60d"
        return "1d", "2y"

    def fetch_mtf(
        self,
        symbol: str,
        base_ltf_tf: str,
        bias_multiplier: int,
        htf_multiplier: int,
        bars_per_pane: int = 260,
    ) -> Dict[str, List[Candle]]:
        try:
            import yfinance as yf  # type: ignore

            ticker_sym = resolve_yfinance_ticker(symbol)
            ltf_sec = parse_timeframe_seconds(base_ltf_tf)
            bias_sec = ltf_sec * max(1, bias_multiplier)
            htf_sec = bias_sec * max(1, htf_multiplier)

            def _fetch(tf_sec: int) -> List[Candle]:
                interval, period = self._map_tf(tf_sec)
                df = yf.download(
                    ticker_sym,
                    interval=interval,
                    period=period,
                    progress=False,
                    auto_adjust=True,
                )
                if df is None or df.empty:
                    return generate_ohlcv_bars(symbol, tf_sec, bars_per_pane)
                df = df.tail(bars_per_pane)
                candles: List[Candle] = []
                for idx, row in df.iterrows():
                    ts = int(idx.timestamp())
                    candles.append(
                        Candle(
                            time=ts,
                            open=float(row["Open"].iloc[0] if hasattr(row["Open"], "iloc") else row["Open"]),
                            high=float(row["High"].iloc[0] if hasattr(row["High"], "iloc") else row["High"]),
                            low=float(row["Low"].iloc[0] if hasattr(row["Low"], "iloc") else row["Low"]),
                            close=float(row["Close"].iloc[0] if hasattr(row["Close"], "iloc") else row["Close"]),
                            volume=float(row["Volume"].iloc[0] if hasattr(row["Volume"], "iloc") else row["Volume"]),
                        )
                    )
                return candles

            return {
                "htf": _fetch(htf_sec),
                "bias": _fetch(bias_sec),
                "ltf": _fetch(ltf_sec),
            }
        except Exception:
            return self._fallback.fetch_mtf(
                symbol, base_ltf_tf, bias_multiplier, htf_multiplier, bars_per_pane
            )


def get_adapter(data_source: str) -> DataAdapter:
    if data_source == "ccxt":
        return CCXTDataAdapter()
    if data_source == "yfinance":
        return YFinanceDataAdapter()
    return MockDataAdapter()
