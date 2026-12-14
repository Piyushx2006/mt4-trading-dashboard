"""FastAPI application entrypoint with lifecycle background watchers."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .database import init_db
from .routes import router
from .watchers import (
    connection_watchdog_loop,
    file_bridge_watcher_loop,
    mt4_log_watcher_loop,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    stop_event = asyncio.Event()
    tasks = [asyncio.create_task(connection_watchdog_loop(stop_event))]
    if settings.enable_file_watcher:
        tasks.append(asyncio.create_task(file_bridge_watcher_loop(stop_event)))
    if settings.enable_log_watcher:
        tasks.append(asyncio.create_task(mt4_log_watcher_loop(stop_event)))
    try:
        yield
    finally:
        stop_event.set()
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
