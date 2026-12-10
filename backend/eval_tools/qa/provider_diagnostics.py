"""Provider 失败的**旁路诊断**：白名单类别 + 上游 HTTP 状态码 + Provider 角色。

这份文件只服务评测运维，不参与指标、门槛或报告 schema：

- 只记录固定白名单类别（``auth`` / ``rate_limited`` / ``server_error`` /
  ``http_error`` / ``timeout`` / ``connect`` / ``protocol`` / ``unknown``）、
  **整数**或 ``null`` 的上游 HTTP 状态码、Provider 角色（``embedding`` /
  ``rerank`` / ``llm`` / ``judge``），以及**运行进程实际使用的** ``prompt_version``；
- HTTP 状态码**只**取自 :class:`httpx.HTTPStatusError` 的
  ``response.status_code``；绝不用 :class:`ApiError` 的对外状态码冒充上游状态，
  也不从异常原文里正则抠数字；
- 分类复用 :func:`app.core.http_errors.classify_http_error` 的既有判定顺序；
- 绝不记录 URL、请求/响应正文、异常原文、Header、配置值、密钥、用户问题、
  答案或完整提示词；写盘失败被吞掉，**绝不覆盖原请求错误**。

默认关闭：只有调用方显式传入路径时才创建实例。
"""

from __future__ import annotations

import json
import threading
from collections.abc import Callable, Mapping
from pathlib import Path

import httpx

from app.core.http_errors import (
    CATEGORY_AUTH_ERROR,
    CATEGORY_CONNECT_ERROR,
    CATEGORY_HTTP_ERROR,
    CATEGORY_PROTOCOL_ERROR,
    CATEGORY_RATE_LIMITED,
    CATEGORY_SERVER_ERROR,
    CATEGORY_TIMEOUT,
    classify_http_error,
)

SCHEMA = "eval-provider-diagnostics/1"

CATEGORY_AUTH = "auth"
CATEGORY_CONNECT = "connect"
CATEGORY_PROTOCOL = "protocol"
CATEGORY_UNKNOWN = "unknown"

# 白名单类别：固定集合，写入前再校验一次，杜绝自由文本落盘。
DIAGNOSTIC_CATEGORIES = (
    CATEGORY_AUTH,
    "rate_limited",
    "server_error",
    "http_error",
    "timeout",
    CATEGORY_CONNECT,
    CATEGORY_PROTOCOL,
    CATEGORY_UNKNOWN,
)

PROVIDER_ROLES = ("embedding", "rerank", "llm", "judge")

# --- 运行版本留痕（成功 run 也要能证明实际使用的提示词版本）--------------------

RUNTIME_SCHEMA = "eval-provider-runtime/1"
RUNTIME_ROLES = ("llm", "judge")
RUNTIME_FILE_NAME = "provider-runtime.json"

# 既有分类器类别 -> 本模块白名单类别（transport_error/unavailable 统一收敛为 unknown）
_CLASSIFIER_CATEGORIES = {
    CATEGORY_AUTH_ERROR: CATEGORY_AUTH,
    CATEGORY_RATE_LIMITED: "rate_limited",
    CATEGORY_SERVER_ERROR: "server_error",
    CATEGORY_HTTP_ERROR: "http_error",
    CATEGORY_TIMEOUT: "timeout",
    CATEGORY_CONNECT_ERROR: CATEGORY_CONNECT,
    CATEGORY_PROTOCOL_ERROR: CATEGORY_PROTOCOL,
}

_MAX_PROMPT_VERSION_CHARS = 64


def upstream_error(error: BaseException) -> httpx.HTTPError | None:
    """沿 ``__cause__`` / ``__context__`` 找到链上第一个 httpx 异常（只读类型）。"""
    seen: set[int] = set()
    node: BaseException | None = error
    while node is not None and id(node) not in seen:
        seen.add(id(node))
        if isinstance(node, httpx.HTTPError):
            return node
        node = node.__cause__ or node.__context__
    return None


def upstream_status(error: BaseException) -> int | None:
    """上游 HTTP 状态码；仅从 ``HTTPStatusError.response.status_code`` 取，否则 ``None``。"""
    node = upstream_error(error)
    if not isinstance(node, httpx.HTTPStatusError):
        return None
    status = getattr(getattr(node, "response", None), "status_code", None)
    return status if isinstance(status, int) and not isinstance(status, bool) else None


def classify_provider_failure(error: BaseException) -> tuple[str, int | None]:
    """返回 ``(白名单类别, 上游状态码或 None)``；未知一律 ``unknown``。"""
    node = upstream_error(error)
    if node is None:
        return CATEGORY_UNKNOWN, None
    category = _CLASSIFIER_CATEGORIES.get(classify_http_error(node), CATEGORY_UNKNOWN)
    return category, upstream_status(error)


def _clean_prompt_version(value: object) -> str | None:
    """只接受 1..64 字符的字符串版本号；其余一律 ``None``。"""
    if isinstance(value, str) and 0 < len(value) <= _MAX_PROMPT_VERSION_CHARS:
        return value
    return None


def provider_prompt_version(provider: object) -> str | None:
    """从**实际运行的 Provider 实例**读取 ``descriptor.prompt_version``。

    同时兼容 dataclass 描述符与测试里的 mapping 描述符；读取失败返回 ``None``，
    绝不回退到宿主机源码常量。
    """
    try:
        descriptor = getattr(provider, "descriptor", None)
        if isinstance(descriptor, Mapping):
            return _clean_prompt_version(descriptor.get("prompt_version"))
        return _clean_prompt_version(getattr(descriptor, "prompt_version", None))
    except Exception:  # noqa: BLE001 - 运行期读取失败不得影响评测
        return None


def runtime_path_for(diagnostics_path: str | Path) -> Path:
    """失败 JSONL 同目录下的 ``provider-runtime.json``。"""
    return Path(diagnostics_path).with_name(RUNTIME_FILE_NAME)


def write_provider_runtime(
    path: str | Path | None,
    *,
    versions: Mapping[str, Callable[[], object]],
) -> None:
    """写一次运行版本留痕；**绝不抛出**，也不改变评测结论。

    只记录固定 schema、Provider 角色与提示词版本；不含配置值、URL、Header、
    密钥、请求/响应正文、问题、答案或完整提示词。
    """
    if path is None:
        return
    try:
        providers: list[dict[str, object]] = []
        for role in RUNTIME_ROLES:
            getter = versions.get(role)
            value: object = None
            if getter is not None:
                try:
                    value = getter()
                except Exception:  # noqa: BLE001 - 单个角色读取失败记 null
                    value = None
            providers.append(
                {"provider": role, "prompt_version": _clean_prompt_version(value)}
            )
        payload = {"schema": RUNTIME_SCHEMA, "providers": providers}
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(
            json.dumps(payload, ensure_ascii=False, sort_keys=True) + "\n",
            encoding="utf-8",
        )
    except Exception:  # noqa: BLE001 - 留痕失败不得影响评测
        return


class ProviderFailureDiagnostics:
    """把 Provider 失败追加写入独立 JSONL；任何内部异常都被吞掉。"""

    def __init__(
        self,
        path: str | Path,
        *,
        prompt_version: Callable[[], object] | None = None,
    ) -> None:
        self._path = Path(path)
        self._prompt_version = prompt_version
        self._lock = threading.Lock()

    @property
    def path(self) -> Path:
        return self._path

    def _runtime_prompt_version(self) -> str | None:
        getter = self._prompt_version
        if getter is None:
            return None
        try:
            value = getter()
        except Exception:  # noqa: BLE001 - 运行期读取失败不得影响请求
            return None
        return _clean_prompt_version(value)

    def record(self, *, role: str, error: BaseException) -> None:
        """记录一次失败；**绝不抛出**。"""
        try:
            category, status = classify_provider_failure(error)
            if category not in DIAGNOSTIC_CATEGORIES:  # pragma: no cover - 防御性
                category = CATEGORY_UNKNOWN
            provider = role if role in PROVIDER_ROLES else CATEGORY_UNKNOWN
            payload = {
                "schema": SCHEMA,
                "provider": provider,
                "category": category,
                "http_status": status,
                "prompt_version": self._runtime_prompt_version()
                if provider in ("llm", "judge")
                else None,
            }
            line = json.dumps(payload, ensure_ascii=False, sort_keys=True)
            with self._lock:
                self._path.parent.mkdir(parents=True, exist_ok=True)
                with self._path.open("a", encoding="utf-8") as handle:
                    handle.write(line + "\n")
        except Exception:  # noqa: BLE001 - 诊断失败不得覆盖原错误
            return


__all__ = [
    "CATEGORY_AUTH",
    "CATEGORY_CONNECT",
    "CATEGORY_PROTOCOL",
    "CATEGORY_UNKNOWN",
    "DIAGNOSTIC_CATEGORIES",
    "PROVIDER_ROLES",
    "ProviderFailureDiagnostics",
    "RUNTIME_FILE_NAME",
    "RUNTIME_ROLES",
    "RUNTIME_SCHEMA",
    "SCHEMA",
    "classify_provider_failure",
    "provider_prompt_version",
    "runtime_path_for",
    "upstream_error",
    "upstream_status",
    "write_provider_runtime",
]
