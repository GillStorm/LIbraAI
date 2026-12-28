"""
Pluggable Document Storage Adapter (Local filesystem & Cloudflare R2).

Supports:
  - local filesystem (default for development)
  - Cloudflare R2 / S3-compatible object storage (when STORAGE_BACKEND=r2 and
    R2_ENDPOINT_URL, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY are set)

Does not activate R2 automatically and does not require boto3 for local dev.
"""

from pathlib import Path
from typing import Optional, Tuple
import os

BACKEND_DIR = Path(__file__).resolve().parent
DEFAULT_LOCAL_UPLOAD_DIR = BACKEND_DIR / "uploads"


def get_storage_backend() -> str:
    return os.getenv("STORAGE_BACKEND", "local").strip().lower()


def is_r2_configured() -> bool:
    required = ("R2_ENDPOINT_URL", "R2_BUCKET_NAME", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")
    return all(bool(os.getenv(k)) for k in required)


def _get_r2_client():
    if not is_r2_configured():
        raise RuntimeError(
            "R2 credentials missing. Set R2_ENDPOINT_URL, R2_BUCKET_NAME, "
            "R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY."
        )
    import boto3  # optional dependency for production R2 deployments

    return boto3.client(
        "s3",
        endpoint_url=os.environ["R2_ENDPOINT_URL"],
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name=os.getenv("R2_REGION", "auto"),
    )


def parse_r2_uri(storage_url: Optional[str]) -> Optional[Tuple[str, str]]:
    """Parse 'r2://<bucket>/<key>' into (bucket, key), or return None."""
    if not storage_url or not storage_url.startswith("r2://"):
        return None
    remainder = storage_url[len("r2://"):]
    if "/" not in remainder:
        return None
    bucket, key = remainder.split("/", 1)
    if not bucket or not key:
        return None
    return bucket, key


def resolve_local_pdf(storage_url: Optional[str]) -> Optional[Path]:
    """Resolve a local PDF path safely across repo-root or backend/ CWDs."""
    if not storage_url or storage_url.startswith("http") or storage_url.startswith("r2://"):
        return None
    candidate = Path(storage_url)
    if candidate.exists():
        return candidate
    alt = BACKEND_DIR / storage_url
    if alt.exists():
        return alt
    return None


def save_pdf(filename: str, content: bytes) -> str:
    """Persist PDF bytes and return storage URI / relative local path."""
    if get_storage_backend() == "r2":
        s3 = _get_r2_client()
        bucket = os.environ["R2_BUCKET_NAME"]
        key = f"papers/{filename}"
        s3.put_object(
            Bucket=bucket,
            Key=key,
            Body=content,
            ContentType="application/pdf",
        )
        return f"r2://{bucket}/{key}"

    DEFAULT_LOCAL_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    target = DEFAULT_LOCAL_UPLOAD_DIR / filename
    target.write_bytes(content)
    return f"uploads/{filename}"


def get_pdf_bytes(storage_url: Optional[str]) -> Optional[bytes]:
    """Load PDF bytes from either local disk or Cloudflare R2."""
    r2_parts = parse_r2_uri(storage_url)
    if r2_parts:
        bucket, key = r2_parts
        s3 = _get_r2_client()
        obj = s3.get_object(Bucket=bucket, Key=key)
        return obj["Body"].read()

    local_path = resolve_local_pdf(storage_url)
    if local_path:
        return local_path.read_bytes()
    return None


def generate_presigned_url(storage_url: str, expires_in: int = 300) -> Optional[str]:
    """Generate a temporary HTTPS download URL for an r2:// object."""
    r2_parts = parse_r2_uri(storage_url)
    if not r2_parts:
        return None
    bucket, key = r2_parts
    s3 = _get_r2_client()
    return s3.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": key, "ResponseContentType": "application/pdf"},
        ExpiresIn=expires_in,
    )
