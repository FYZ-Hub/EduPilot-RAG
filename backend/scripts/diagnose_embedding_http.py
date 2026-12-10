"""Embedding HTTP 探针：单次调用，只输出状态码与稳定分类。

安全边界
--------
* 默认 **dry-run**：只打印将要执行的动作，**不读取配置、不构造 Provider、
  不发送任何网络请求**；必须显式传 ``--execute`` 才会发出**一次**
  ``embed_documents(["probe"])``。
* ``--execute`` 只接受 **API Provider**（``ApiEmbeddingProvider``）；fake/local
  等本地实现一律拒绝，避免把本地推理误报成 HTTP 故障。
* 只打印 ``status``（HTTP 状态码整数）、``reason``（``classify_http_error`` 的
  稳定类别）与 ``label``（Provider 收敛后的稳定 reason，如
  ``api_embedding_http_error``）。
* 配置读取、Provider 构造与调用全部纳入异常处理；任何失败都只输出稳定标签，
  绝不打印 URL、请求/响应正文、异常原文、``.env``、密钥或解析后的配置。
* 无论成功失败都在 ``finally`` 中关闭 Provider 客户端。

用法（隔离容器内；凭据由 ``--env-file`` 注入，不落盘、不回显）::

    docker run --rm --env-file .env \\
        -v "<repo>/backend:/app" -w /app <backend-image> \\
        python scripts/diagnose_embedding_http.py --execute

预期输出仅一行，例如::

    status=404 reason=http_error label=api_embedding_http_error

成功时同一行附带向量结构校验（不含任何分量取值）::

    status=200 reason=ok label=- vectors=1 dim=1024 expected=1024 numeric=true finite=true match=true
"""

from __future__ import annotations

import argparse
import math
import socket
import ssl
import sys
from pathlib import Path

# 允许在容器内以 ``python scripts/diagnose_embedding_http.py`` 直接运行。
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings
from app.core.errors import EMBEDDING_DIMENSION_MISMATCH, ApiError
from app.core.http_errors import classify_http_error
from app.embedding.api import ApiEmbeddingProvider
from app.embedding.factory import build_embedding_provider


def _safe_status(cause: BaseException | None) -> str:
    """只取 HTTP 状态码整数；拿不到就返回 ``n/a``。"""
    response = getattr(cause, "response", None)
    status = getattr(response, "status_code", None)
    return str(status) if isinstance(status, int) else "n/a"


def _provider_kind(provider: object) -> str:
    """Provider 的粗略类别（fake/local/api/…），不含地址或配置。"""
    name = type(provider).__name__
    return name[: -len("EmbeddingProvider")].lower() if name.endswith("EmbeddingProvider") else "other"


def _vector_report(vectors: object, expected: int) -> str:
    """只统计结构与数值性质，不输出任何分量取值。"""
    rows = list(vectors) if isinstance(vectors, list) else []
    lengths = {len(row) for row in rows if isinstance(row, list)}
    dim = next(iter(lengths)) if len(lengths) == 1 else -1
    numeric = all(
        isinstance(value, (int, float)) and not isinstance(value, bool)
        for row in rows
        if isinstance(row, list)
        for value in row
    )
    finite = numeric and all(
        math.isfinite(float(value)) for row in rows if isinstance(row, list) for value in row
    )
    dim_text = str(dim) if dim >= 0 else "mixed"
    match = "true" if dim == expected else "false"
    return (
        f"vectors={len(rows)} dim={dim_text} expected={expected} "
        f"numeric={str(numeric).lower()} finite={str(finite).lower()} match={match}"
    )


_CONNECT_TYPES = frozenset(
    {
        "ConnectError",
        "ConnectTimeout",
        "ReadTimeout",
        "WriteTimeout",
        "PoolTimeout",
        "ProxyError",
        "SSLError",
        "ReadError",
        "WriteError",
        "NetworkError",
        "TransportError",
    }
)


def _connect_detail(cause: BaseException | None) -> tuple[str, str, str]:
    """从异常链提取白名单类型、整数 errno，并粗分 DNS/TCP/TLS。

    只返回类别与数字，绝不返回异常消息、主机名或地址。
    """
    chain: list[BaseException] = []
    node: BaseException | None = cause
    while node is not None and len(chain) < 8:
        chain.append(node)
        node = node.__cause__ or node.__context__

    kind = "unknown"
    if any(isinstance(item, ssl.SSLError) for item in chain):
        kind = "tls"
    elif any(isinstance(item, socket.gaierror) for item in chain):
        kind = "dns"
    elif any(isinstance(item, ConnectionRefusedError) for item in chain):
        kind = "tcp"
    else:
        for item in chain:
            if getattr(item, "errno", None) in (101, 110, 111, 113):
                kind = "tcp"
                break

    errno_text = "n/a"
    for item in chain:
        code = getattr(item, "errno", None)
        if isinstance(code, int):
            errno_text = str(code)
            break

    type_name = next(
        (type(item).__name__ for item in chain if type(item).__name__ in _CONNECT_TYPES),
        "other",
    )
    return kind, errno_text, type_name


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="单次 Embedding HTTP 探针（默认 dry-run）")
    parser.add_argument(
        "--execute",
        action="store_true",
        help="真正发出一次请求；缺省只做 dry-run，不读配置、不访问网络",
    )
    args = parser.parse_args(argv)

    # dry-run 必须最先返回：不读 .env、不构造 Provider，避免任何副作用或泄漏面。
    if not args.execute:
        print("dry-run: would issue 1 embedding request (pass --execute to run)")
        return 0

    provider: object | None = None
    vectors: object = []
    expected = 0
    try:
        settings = get_settings()
        expected = settings.embedding_dimension
        provider = build_embedding_provider(settings)
        if not isinstance(provider, ApiEmbeddingProvider):
            print(
                f"provider={_provider_kind(provider)} refused: "
                "--execute only supports API providers"
            )
            return 2
        vectors = provider.embed_documents(["probe"])
    except ApiError as error:
        details = error.details or {}
        cause = error.__cause__
        if error.code == EMBEDDING_DIMENSION_MISMATCH:
            # 响应已到达并被解析，只是维度与配置不符；数值均来自 details，安全可打印。
            print(
                "status=200 reason=dimension_mismatch label="
                f"{error.code} expected={details.get('expected', 'n/a')} "
                f"actual={details.get('actual', 'n/a')}"
            )
        elif cause is not None:
            reason = classify_http_error(cause)
            line = f"status={_safe_status(cause)} reason={reason} label={details.get('reason', '-')}"
            if reason == "connect_error":
                kind, errno_text, type_name = _connect_detail(cause)
                line += f" detail={kind} errno={errno_text} type={type_name}"
            print(line)
        else:
            print(f"status=n/a reason={details.get('reason', error.code)} label={error.code}")
    except Exception:  # noqa: BLE001 - 配置/构造/调用失败也不得泄漏正文、URL 或配置
        print("status=n/a reason=unavailable label=probe_error")
    else:
        print(f"status=200 reason=ok label=- {_vector_report(vectors, expected)}")
    finally:
        close = getattr(provider, "close", None)
        if callable(close):
            try:
                close()
            except Exception:  # noqa: BLE001 - 关闭失败不改变探针结论
                pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
