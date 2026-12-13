"""LLM Provider 的有限错误分类与安全日志契约（全离线）。

只验证真实 ``OpenAiCompatibleLLMProvider`` 实现：
- 复用共享 HTTP 分类器，不新增平行分类规则；
- 对外错误码稳定为 ``LLM_PROVIDER_UNAVAILABLE``；
- 超时、缺配置、非法响应保持既有错误码；
- 失败日志只含白名单字段，不泄漏地址、Key、正文或异常文本。
"""

from __future__ import annotations

import asyncio
import logging

import httpx
import pytest

from app.chat.service import _log_llm_failure
from app.core.errors import (
    LLM_PROVIDER_UNAVAILABLE,
    MODEL_RESPONSE_INVALID,
    MODEL_TIMEOUT,
    ApiError,
)
from app.llm.api import OpenAiCompatibleLLMProvider
from tests.conftest import build_settings

_REAL_ASYNC_CLIENT = httpx.AsyncClient


def _settings(tmp_path, **overrides):
    values = {
        "llm_provider": "openai_compatible",
        "llm_base_url": "https://llm.invalid/v1",
        "llm_api_key": "test-key-not-real",
        "llm_model": "demo-model",
    }
    values.update(overrides)
    return build_settings(tmp_path, **values)


def _run_with_transport(monkeypatch, tmp_path, handler, **overrides):
    provider = OpenAiCompatibleLLMProvider(_settings(tmp_path, **overrides))

    def factory(**kwargs):
        return _REAL_ASYNC_CLIENT(
            transport=httpx.MockTransport(handler), timeout=kwargs.get("timeout")
        )

    monkeypatch.setattr("app.llm.api.httpx.AsyncClient", factory)
    return provider


def _status_handler(code: int):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(code, json={"error": "dummy"}, request=request)

    return handler


@pytest.mark.parametrize(
    ("code", "reason"),
    [
        (401, "api_llm_auth_error"),
        (403, "api_llm_auth_error"),
        (404, "api_llm_http_error"),
        (429, "api_llm_rate_limited"),
        (500, "api_llm_server_error"),
        (503, "api_llm_server_error"),
    ],
)
def test_http_status_reasons_are_stable(monkeypatch, tmp_path, code, reason) -> None:
    provider = _run_with_transport(monkeypatch, tmp_path, _status_handler(code))
    with pytest.raises(ApiError) as failure:
        asyncio.run(provider.complete(system="s", user="u"))

    assert failure.value.code == LLM_PROVIDER_UNAVAILABLE
    assert failure.value.details == {"reason": reason}


def test_connect_protocol_and_transport_are_distinguished(monkeypatch, tmp_path) -> None:
    def connect(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("secret detail", request=request)

    provider = _run_with_transport(monkeypatch, tmp_path, connect)
    with pytest.raises(ApiError) as failure:
        asyncio.run(provider.complete(system="s", user="u"))
    assert failure.value.details == {"reason": "api_llm_connect_error"}
    assert "secret detail" not in repr(failure.value.details)

    def protocol(request: httpx.Request) -> httpx.Response:
        raise httpx.RemoteProtocolError("secret detail", request=request)

    provider = _run_with_transport(monkeypatch, tmp_path, protocol)
    with pytest.raises(ApiError) as failure:
        asyncio.run(provider.complete(system="s", user="u"))
    assert failure.value.details == {"reason": "api_llm_protocol_error"}

    def transport(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadError("secret detail", request=request)

    provider = _run_with_transport(monkeypatch, tmp_path, transport)
    with pytest.raises(ApiError) as failure:
        asyncio.run(provider.complete(system="s", user="u"))
    assert failure.value.details == {"reason": "api_llm_transport_error"}


def test_timeout_keeps_model_timeout_code(monkeypatch, tmp_path) -> None:
    def timeout(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    provider = _run_with_transport(monkeypatch, tmp_path, timeout)
    with pytest.raises(ApiError) as failure:
        asyncio.run(provider.complete(system="s", user="u"))

    assert failure.value.code == MODEL_TIMEOUT
    assert failure.value.details == {}


def test_missing_config_makes_no_request_and_keeps_reason(monkeypatch, tmp_path) -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})

    provider = _run_with_transport(
        monkeypatch, tmp_path, handler, llm_base_url="", llm_api_key=""
    )
    with pytest.raises(ApiError) as failure:
        asyncio.run(provider.complete(system="s", user="u"))

    assert failure.value.details == {"reason": "api_llm_not_configured"}
    assert calls == []


def test_invalid_response_keeps_model_response_invalid(monkeypatch, tmp_path) -> None:
    def invalid(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"not-json", request=request)

    provider = _run_with_transport(monkeypatch, tmp_path, invalid)
    with pytest.raises(ApiError) as failure:
        asyncio.run(provider.complete(system="s", user="u"))

    assert failure.value.code == MODEL_RESPONSE_INVALID


def test_failure_never_retries(monkeypatch, tmp_path) -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(500, json={"error": "dummy"}, request=request)

    provider = _run_with_transport(monkeypatch, tmp_path, handler)
    with pytest.raises(ApiError):
        asyncio.run(provider.complete(system="s", user="u"))

    assert len(calls) == 1
    assert provider.loaded is False


def test_llm_failure_log_is_safe_and_correlatable(caplog) -> None:
    caplog.set_level(logging.WARNING, logger="app.chat")
    error = ApiError(
        LLM_PROVIDER_UNAVAILABLE,
        details={
            "reason": "api_llm_auth_error",
            "url": "https://secret.invalid/v1",
            "body": "secret-body",
        },
    )
    _log_llm_failure("req-123", error)

    message = caplog.text
    assert "request_id=req-123" in message
    assert "code=LLM_PROVIDER_UNAVAILABLE" in message
    assert "reason=api_llm_auth_error" in message
    assert "secret.invalid" not in message
    assert "secret-body" not in message
    assert "ApiError" not in message


def test_unknown_llm_failure_reason_is_collapsed_to_other(caplog) -> None:
    caplog.set_level(logging.WARNING, logger="app.chat")
    error = ApiError(
        LLM_PROVIDER_UNAVAILABLE,
        details={"reason": "Unexpected secret detail https://secret.invalid"},
    )
    _log_llm_failure("req-456", error)

    assert "reason=other" in caplog.text
    assert "secret.invalid" not in caplog.text
