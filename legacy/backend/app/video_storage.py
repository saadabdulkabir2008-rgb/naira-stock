import os
import re
import secrets
from pathlib import Path


MEDIA_PROVIDER = os.getenv("NAIRASTOCK_MEDIA_PROVIDER", "local").lower()
MEDIA_ROOT = Path(os.getenv("NAIRASTOCK_MEDIA_DIR", str(Path(__file__).resolve().parents[1] / "media"))).resolve()


def _check_provider():
    if MEDIA_PROVIDER != "local":
        raise RuntimeError(
            f"Unsupported media provider '{MEDIA_PROVIDER}'. Configure 'local' or implement an approved storage adapter."
        )


def new_storage_key(folder: str, extension: str) -> str:
    _check_provider()
    if folder not in {"videos", "thumbnails", "captions", "materials"}:
        raise ValueError("Unsupported media folder")
    extension = extension.lower().lstrip(".")
    if not re.fullmatch(r"[a-z0-9]{1,8}", extension):
        raise ValueError("Invalid media extension")
    return f"{folder}/{secrets.token_hex(16)}.{extension}"


def storage_path(storage_key: str) -> Path:
    _check_provider()
    if not re.fullmatch(r"(videos|thumbnails|captions|materials)/[a-f0-9]{32}\.[a-z0-9]{1,8}", storage_key):
        raise ValueError("Invalid storage key")
    target = (MEDIA_ROOT / storage_key).resolve()
    if not target.is_relative_to(MEDIA_ROOT):
        raise ValueError("Invalid storage path")
    return target


def storage_usage() -> int:
    _check_provider()
    if not MEDIA_ROOT.exists():
        return 0
    return sum(path.stat().st_size for path in MEDIA_ROOT.rglob("*") if path.is_file())
