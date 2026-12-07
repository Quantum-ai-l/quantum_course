"""S3-хранилище (SeaweedFS): запись и чтение объектов.

boto3 синхронный, поэтому вызовы уходят в поток (asyncio.to_thread), чтобы не держать цикл событий.
"""

import asyncio
from functools import lru_cache
from typing import Any

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError

from app.core.config import get_settings


@lru_cache
def _client() -> Any:
    s = get_settings()
    return boto3.client(
        "s3",
        endpoint_url=s.s3_endpoint,
        aws_access_key_id=s.s3_access_key,
        aws_secret_access_key=s.s3_secret_key,
        region_name="us-east-1",
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


_bucket_ready: set[str] = set()


def _ensure_bucket(bucket: str) -> None:
    if bucket in _bucket_ready:
        return
    client = _client()
    try:
        client.head_bucket(Bucket=bucket)
    except ClientError:
        client.create_bucket(Bucket=bucket)
    _bucket_ready.add(bucket)


def _put(bucket: str, key: str, data: bytes, mime: str) -> None:
    _ensure_bucket(bucket)
    _client().put_object(Bucket=bucket, Key=key, Body=data, ContentType=mime)


def _get(bucket: str, key: str) -> bytes:
    obj = _client().get_object(Bucket=bucket, Key=key)
    body: bytes = obj["Body"].read()
    return body


async def put_object(bucket: str, key: str, data: bytes, mime: str) -> None:
    await asyncio.to_thread(_put, bucket, key, data, mime)


async def get_object(bucket: str, key: str) -> bytes:
    return await asyncio.to_thread(_get, bucket, key)
