"""US equity regular-session clock guard and opt-in archive rotation."""

import shutil
from datetime import datetime, time
from pathlib import Path
from zoneinfo import ZoneInfo

NEW_YORK = ZoneInfo("America/New_York")
REGULAR_OPEN = time(9, 30)
REGULAR_CLOSE = time(16, 0)


def is_us_equity_regular_session(
    now: datetime,
    *,
    calendar_open: datetime | None = None,
    calendar_close: datetime | None = None,
) -> bool:
    """Return True only during regular US equity session hours (aware timestamps required)."""
    if now.tzinfo is None:
        raise ValueError("Aware timestamp required")
    if calendar_open is not None and calendar_close is not None:
        if calendar_open.tzinfo is None or calendar_close.tzinfo is None:
            raise ValueError("Aware calendar window required")
        return calendar_open <= now < calendar_close
    local = now.astimezone(NEW_YORK)
    if local.weekday() >= 5:
        return False
    return REGULAR_OPEN <= local.time() < REGULAR_CLOSE


def _dir_size(path: Path) -> int:
    return sum(p.stat().st_size for p in path.rglob("*") if p.is_file())


def prune_old_archives(
    archive: Path,
    *,
    max_bytes: int = 512 * 1024 * 1024,
    keep_latest: int = 20,
) -> int:
    """Delete oldest timestamped poll directories when archive exceeds max_bytes.

    Preserves worker.lock, latest.json, and at least keep_latest subdirectories.
    """
    if max_bytes <= 0 or keep_latest < 1 or not archive.exists():
        return 0
    total = _dir_size(archive)
    if total < max_bytes:
        return 0
    candidates = sorted(
        (p for p in archive.iterdir() if p.is_dir() and not p.name.startswith(".")),
        key=lambda p: p.name,
    )
    removed = 0
    while total >= max_bytes and len(candidates) > keep_latest:
        oldest = candidates.pop(0)
        size = _dir_size(oldest)
        shutil.rmtree(oldest)
        total -= size
        removed += 1
    return removed
