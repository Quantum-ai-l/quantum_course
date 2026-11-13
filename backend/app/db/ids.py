import os
import time
import uuid


def uuid7() -> uuid.UUID:
    """UUID версии 7 (RFC 9562): 48 бит времени в мс + случайные биты.

    Упорядочены по времени создания — удобно для индексов B-tree.
    """
    ms = time.time_ns() // 1_000_000
    rand = int.from_bytes(os.urandom(10), "big")  # 80 случайных бит
    value = (ms & ((1 << 48) - 1)) << 80
    value |= 0x7 << 76  # версия
    value |= ((rand >> 68) & 0xFFF) << 64  # rand_a, 12 бит
    value |= 0b10 << 62  # вариант RFC
    value |= rand & ((1 << 62) - 1)  # rand_b, 62 бита
    return uuid.UUID(int=value)
