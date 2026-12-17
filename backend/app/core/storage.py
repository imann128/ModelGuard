"""
Local filesystem storage for uploaded documents (FR5). Good enough for a
prototype/demo; swapping this for S3 or similar later only touches this one
module, since routes only ever call save_upload() and never touch the
filesystem directly.
"""
import re
import uuid
from pathlib import Path

STORAGE_ROOT = Path(__file__).resolve().parents[2] / "storage" / "documents"


def safe_filename(filename: str) -> str:
    """Upload names are user input. Keep only the final path component and a
    conservative character set, so a name like "../../app/main.py" can never
    point outside the model's storage folder."""
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(filename.replace("\\", "/")).name).strip("._")
    return name[:120] or "upload.bin"


def save_upload(model_id: uuid.UUID, filename: str, content: bytes) -> str:
    model_dir = STORAGE_ROOT / str(model_id)
    model_dir.mkdir(parents=True, exist_ok=True)
    unique_name = f"{uuid.uuid4()}_{safe_filename(filename)}"
    dest = model_dir / unique_name
    dest.write_bytes(content)
    # Return a relative reference, not an absolute host path.
    return str(dest.relative_to(STORAGE_ROOT.parents[0]))
