"""共享的纯 HTTP / 连接异常分类器（Rerank / Embedding / Chat 复用）。

只依据异常类型与 HTTP 状态码把请求异常归为有限稳定**类别**；纯函数、无 I/O，
绝不读取或返回 URL、响应正文、请求正文、密钥或异常原文。
调用方再把类别映射为各自稳定的 ``reason`` 标签（如 ``api_rerank_*`` / ``api_embedding_*``），
因此同一份判定顺序在多个 Provider 之间保持一致，标签前缀却互不干扰。

判定顺序（由具体到宽泛）：

1. :class:`httpx.TimeoutException` → ``timeout``；
2. :class:`httpx.HTTPStatusError` 按状态码：429 → ``rate_limited``，
   5xx → ``server_error``，401/403 → ``auth_error``，其余 → ``http_error``；
3. :class:`httpx.ConnectError` → ``connect_error``；
4. :class:`httpx.RemoteProtocolError` → ``protocol_error``；
5. 其它 :class:`httpx.RequestError` → ``transport_error``；
6. 其它任何异常 → ``unavailable``。

另有 :func:`classify_connect_failure`：在连接失败内部按异常类型和数字 errno
进一步区分 DNS、证书、TLS、拒绝、重置与网络不可达；它不参与上述 HTTP 类别判定。
"""

from __future__ import annotations

import errno as errno_module
import socket
import ssl

import httpx

CATEGORY_TIMEOUT = "timeout"
CATEGORY_RATE_LIMITED = "rate_limited"
CATEGORY_SERVER_ERROR = "server_error"
CATEGORY_AUTH_ERROR = "auth_error"
CATEGORY_HTTP_ERROR = "http_error"
CATEGORY_CONNECT_ERROR = "connect_error"
CATEGORY_PROTOCOL_ERROR = "protocol_error"
CATEGORY_TRANSPORT_ERROR = "transport_error"
CATEGORY_UNAVAILABLE = "unavailable"

# 连接失败的安全细分原因。只由异常类型和数字 errno 推断，绝不解析异常消息。
CONNECT_CAUSE_DNS = "dns"
CONNECT_CAUSE_CERTIFICATE = "certificate"
CONNECT_CAUSE_TLS = "tls"
CONNECT_CAUSE_REFUSED = "refused"
CONNECT_CAUSE_RESET = "reset"
CONNECT_CAUSE_UNREACHABLE = "unreachable"
CONNECT_CAUSE_UNKNOWN = "unknown"

CONNECT_CAUSES = (
    CONNECT_CAUSE_DNS,
    CONNECT_CAUSE_CERTIFICATE,
    CONNECT_CAUSE_TLS,
    CONNECT_CAUSE_REFUSED,
    CONNECT_CAUSE_RESET,
    CONNECT_CAUSE_UNREACHABLE,
    CONNECT_CAUSE_UNKNOWN,
)

# 异常链可能被框架多层包装；限制深度、节点数并记录已访问对象，避免病态/循环链。
MAX_CONNECT_CAUSE_DEPTH = 8
MAX_CONNECT_CAUSE_NODES = 32

_ERRNO_CAUSES = {
    errno_module.ECONNREFUSED: CONNECT_CAUSE_REFUSED,
    errno_module.ECONNRESET: CONNECT_CAUSE_RESET,
    errno_module.ENETUNREACH: CONNECT_CAUSE_UNREACHABLE,
    errno_module.EHOSTUNREACH: CONNECT_CAUSE_UNREACHABLE,
}

# 固定顺序，供前缀标签映射与测试遍历；分类结果只可能是其中之一。
HTTP_ERROR_CATEGORIES = (
    CATEGORY_TIMEOUT,
    CATEGORY_RATE_LIMITED,
    CATEGORY_SERVER_ERROR,
    CATEGORY_AUTH_ERROR,
    CATEGORY_HTTP_ERROR,
    CATEGORY_CONNECT_ERROR,
    CATEGORY_PROTOCOL_ERROR,
    CATEGORY_TRANSPORT_ERROR,
    CATEGORY_UNAVAILABLE,
)


def _safe_errno(error: BaseException) -> int | None:
    """只接受异常对象上的整数 errno；布尔值不算数字。"""
    value = getattr(error, "errno", None)
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value


def _classify_single_connect_error(error: BaseException) -> tuple[str, int | None] | None:
    """只按**单个**异常的类型和数字 errno 分类；无线索时返回 ``None``。"""
    value = _safe_errno(error)
    if isinstance(error, ssl.SSLCertVerificationError):
        return CONNECT_CAUSE_CERTIFICATE, None
    if isinstance(error, ssl.SSLError):
        return CONNECT_CAUSE_TLS, None
    if isinstance(error, socket.gaierror):
        return CONNECT_CAUSE_DNS, value
    if isinstance(error, ConnectionRefusedError):
        return CONNECT_CAUSE_REFUSED, value
    if isinstance(error, ConnectionResetError):
        return CONNECT_CAUSE_RESET, value
    if value is not None:
        mapped = _ERRNO_CAUSES.get(value)
        if mapped is not None:
            return mapped, value
    return None


def classify_connect_failure(error: BaseException) -> tuple[str, int | None]:
    """沿异常链 / :class:`BaseExceptionGroup` 给出 ``(connect_cause, errno)``。

    纯函数、无 I/O、不读异常文本。只依据异常类型和数字 errno 判断，按从具体
    到宽泛的顺序：

    1. :class:`ssl.SSLCertVerificationError` → ``certificate``；
    2. :class:`ssl.SSLError` → ``tls``；
    3. :class:`socket.gaierror` → ``dns``；
    4. :class:`ConnectionRefusedError` → ``refused``；
    5. :class:`ConnectionResetError` → ``reset``；
    6. 数字 errno 为 ECONNREFUSED / ECONNRESET / ENETUNREACH / EHOSTUNREACH；
    7. 其余 → ``unknown``。

    对 ``BaseExceptionGroup`` 递归遍历子异常：所有可确定证据一致时返回该类别；
    出现两个不同类别时保守返回 ``unknown``；只有未知子异常时继续沿外层链查找。
    遍历最多 :data:`MAX_CONNECT_CAUSE_DEPTH` 层、最多
    :data:`MAX_CONNECT_CAUSE_NODES` 个异常，并用对象 id 防止循环链。
    外层只有 :class:`httpx.ConnectError`、内层无类型或 errno 证据时返回
    ``("unknown", None)``，**不推断**为 DNS 或 TLS。
    """
    categories: dict[str, int | None] = {}
    seen: set[int] = set()
    visited = 0

    def remember(category: str, errno: int | None) -> None:
        if category not in categories or (categories[category] is None and errno is not None):
            categories[category] = errno

    def walk(node: BaseException | None, depth: int) -> None:
        nonlocal visited
        if node is None or depth >= MAX_CONNECT_CAUSE_DEPTH:
            return
        if visited >= MAX_CONNECT_CAUSE_NODES or id(node) in seen:
            return
        seen.add(id(node))
        visited += 1

        if isinstance(node, BaseExceptionGroup):
            for child in node.exceptions:
                walk(child, depth + 1)
        else:
            single = _classify_single_connect_error(node)
            if single is not None:
                remember(*single)

        # 只沿一条隐式/显式异常链前进，避免把两个独立上下文混在一起。
        walk(node.__cause__ if node.__cause__ is not None else node.__context__, depth + 1)

    walk(error, 0)
    if len(categories) == 1:
        category, errno = next(iter(categories.items()))
        return category, errno
    # 两个及以上不同类别 = 冲突证据；零个 = 无证据。
    return CONNECT_CAUSE_UNKNOWN, None


def classify_http_error(error: BaseException) -> str:
    """把请求异常归类为**有限稳定类别**（纯函数，无 I/O）。

    只依据异常类型与 HTTP 状态码判断；**绝不读取或返回** URL、响应正文、请求正文、
    密钥或异常原文。返回值必属于 :data:`HTTP_ERROR_CATEGORIES`。
    """
    if isinstance(error, httpx.TimeoutException):
        return CATEGORY_TIMEOUT
    if isinstance(error, httpx.HTTPStatusError):
        status = getattr(getattr(error, "response", None), "status_code", None)
        if status == 429:
            return CATEGORY_RATE_LIMITED
        if isinstance(status, int) and 500 <= status <= 599:
            return CATEGORY_SERVER_ERROR
        if status in (401, 403):
            return CATEGORY_AUTH_ERROR
        return CATEGORY_HTTP_ERROR
    if isinstance(error, httpx.ConnectError):
        return CATEGORY_CONNECT_ERROR
    if isinstance(error, httpx.RemoteProtocolError):
        return CATEGORY_PROTOCOL_ERROR
    if isinstance(error, httpx.RequestError):
        return CATEGORY_TRANSPORT_ERROR
    return CATEGORY_UNAVAILABLE


def prefixed_labels(prefix: str) -> dict[str, str]:
    """把每个类别映射为 ``{prefix}_{category}`` 形式的稳定标签。

    Rerank 用 ``prefix="api_rerank"``、Embedding 用 ``prefix="api_embedding"``，
    从而复用同一分类口径而各自保持稳定标签。
    """
    return {category: f"{prefix}_{category}" for category in HTTP_ERROR_CATEGORIES}


__all__ = [
    "CONNECT_CAUSES",
    "CONNECT_CAUSE_CERTIFICATE",
    "CONNECT_CAUSE_DNS",
    "CONNECT_CAUSE_REFUSED",
    "CONNECT_CAUSE_RESET",
    "CONNECT_CAUSE_TLS",
    "CONNECT_CAUSE_UNKNOWN",
    "CONNECT_CAUSE_UNREACHABLE",
    "CATEGORY_AUTH_ERROR",
    "CATEGORY_CONNECT_ERROR",
    "CATEGORY_HTTP_ERROR",
    "CATEGORY_PROTOCOL_ERROR",
    "CATEGORY_RATE_LIMITED",
    "CATEGORY_SERVER_ERROR",
    "CATEGORY_TIMEOUT",
    "CATEGORY_TRANSPORT_ERROR",
    "CATEGORY_UNAVAILABLE",
    "HTTP_ERROR_CATEGORIES",
    "MAX_CONNECT_CAUSE_DEPTH",
    "MAX_CONNECT_CAUSE_NODES",
    "classify_connect_failure",
    "classify_http_error",
    "prefixed_labels",
]
