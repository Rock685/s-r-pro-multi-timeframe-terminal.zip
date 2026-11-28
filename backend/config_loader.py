from __future__ import annotations

from pathlib import Path
from typing import Literal
import yaml
from pydantic import BaseModel, Field


DetectionMethod = Literal["Pivots", "Donchian", "CSID", "ZigZag"]
DisplayStyle = Literal["Levels", "Zones"]
OverlapMode = Literal[
    "None",
    "Merge Overlapping",
    "Hide Overlapping (Oldest Precedence)",
    "Hide Overlapping (Youngest Precedence)",
]
DashboardPosition = Literal["Top Right", "Bottom Right", "Bottom Left"]
DashboardSize = Literal["Tiny", "Small", "Normal", "Large", "Huge"]
DataSourceType = Literal["mock", "ccxt", "yfinance"]


class MarketConfig(BaseModel):
    symbol: str = "BTC/USDT"
    dataSource: DataSourceType = "mock"
    baseLtfTimeframe: str = "5m"
    biasMultiplier: int = Field(default=8, ge=1, le=24)
    htfMultiplier: int = Field(default=8, ge=1, le=24)
    barsPerPane: int = Field(default=260, ge=60, le=1000)


class DetectionConfig(BaseModel):
    method: DetectionMethod = "Donchian"
    sensitivity: float = Field(default=10.0, ge=0.1)


class SizingConfig(BaseModel):
    displayStyle: DisplayStyle = "Zones"
    atrPeriod: int = Field(default=200, ge=1)
    atrMult: float = Field(default=0.5, ge=0.0)
    securityMult: float = Field(default=0.0, ge=0.0)


class FilteringConfig(BaseModel):
    overlapMode: OverlapMode = "Hide Overlapping (Oldest Precedence)"
    maxLevels: int = Field(default=5, ge=1, le=50)
    showBrokenSR: bool = True
    extendUnmitigated: bool = True


class MinimumRequirementsConfig(BaseModel):
    minEntries: int = Field(default=0, ge=0)
    minStrength: int = Field(default=0, ge=0)
    minSweeps: int = Field(default=0, ge=0)
    minVolume: float = Field(default=0.0, ge=0.0)
    minDuration: int = Field(default=0, ge=0)


class VisualsConfig(BaseModel):
    supColor: str = "#089981"
    resColor: str = "#f23645"
    noneColor: str = "#00000000"
    dataColor: str = "#DBDBDB"
    headersColor: str = "#808080"
    backgroundColor: str = "#161616"
    bordersColor: str = "#2E2E2E"
    sweepHighlight: bool = True
    breakHighlight: bool = True


class DashboardConfig(BaseModel):
    enabled: bool = True
    position: DashboardPosition = "Top Right"
    size: DashboardSize = "Small"


class AppConfig(BaseModel):
    market: MarketConfig = Field(default_factory=MarketConfig)
    detection: DetectionConfig = Field(default_factory=DetectionConfig)
    sizing: SizingConfig = Field(default_factory=SizingConfig)
    filtering: FilteringConfig = Field(default_factory=FilteringConfig)
    minimumRequirements: MinimumRequirementsConfig = Field(
        default_factory=MinimumRequirementsConfig
    )
    visuals: VisualsConfig = Field(default_factory=VisualsConfig)
    dashboard: DashboardConfig = Field(default_factory=DashboardConfig)


DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent.parent / "config.yaml"


def load_config(path: Path | str | None = None) -> AppConfig:
    """Load configuration from config.yaml with Pine Script defaults."""
    target = Path(path) if path else DEFAULT_CONFIG_PATH
    if not target.exists():
        return AppConfig()
    with target.open("r", encoding="utf-8") as fh:
        raw = yaml.safe_load(fh) or {}
    return AppConfig(**raw)
