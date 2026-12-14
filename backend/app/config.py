"""Application configuration and MT4 data directory discovery."""

from __future__ import annotations

import os
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


def discover_mt4_terminal_dirs() -> List[Path]:
    """Discover installed MetaTrader 4 / Exness MT4 data directories on Windows."""
    dirs: List[Path] = []
    appdata = os.environ.get("APPDATA")
    if appdata:
        metaquotes_root = Path(appdata) / "MetaQuotes" / "Terminal"
        if metaquotes_root.exists():
            for child in metaquotes_root.iterdir():
                if child.is_dir() and (child / "MQL4").exists():
                    dirs.append(child)
    custom = os.environ.get("MT4_DATA_DIR", "").strip()
    if custom:
        for p in custom.split(";"):
            candidate = Path(p.strip())
            if candidate.exists() and candidate not in dirs:
                dirs.append(candidate)
    return dirs


def discover_common_files_dir() -> Path | None:
    """Return MetaQuotes Terminal Common/Files directory if present."""
    appdata = os.environ.get("APPDATA")
    if not appdata:
        return None
    common = Path(appdata) / "MetaQuotes" / "Terminal" / "Common" / "Files"
    return common if common.exists() else None


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables or defaults."""

    model_config = SettingsConfigDict(
        env_prefix="MT4_DASH_",
        env_file=".env",
        extra="ignore",
    )

    app_name: str = "MT4 Institutional Trading Dashboard"
    database_url: str = "sqlite+aiosqlite:///./mt4_dashboard.db"
    bridge_token: str = os.environ.get("MT4_BRIDGE_TOKEN", "mt4-local-bridge-secret-2026")
    dashboard_api_key: str = os.environ.get("MT4_DASH_API_KEY", "")
    connection_timeout_sec: int = 8
    snapshot_interval_sec: int = 10
    cors_origins: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://piyushx2006.github.io",
    ]
    enable_file_watcher: bool = True
    enable_log_watcher: bool = True


settings = Settings()
