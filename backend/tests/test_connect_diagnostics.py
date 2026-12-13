"""连接失败与重排降级的安全诊断（全离线）。

覆盖：
- 从异常链只按类型 / 数字 errno 细分连接失败，外层 ConnectError 保持 unknown；
- LLM 失败日志与重排结果日志使用同一 request_id，且不泄漏 dummy URL、Key、正文；
- 重排成功、空候选、降级三种状态可区分；
- 重排降级后 LLM 连接失败时，SSE 仍按原契约终止。
"""

from __future__ import annotations

import asyncio
import errno
import logging
import socket
import ssl
from collections.abc import Sequence
from dataclasses import replace

import httpx
import pytest

from app.chat.service import (
    ChatStreamRunner,
    ChatTurn,
    _log_llm_failure,
    _log_rerank_outcome,
    _rerank_status,
)
from app.core.errors import (
    LLM_PROVIDER_UNAVAILABLE,
    RERANK_PROVIDER_UNAVAILABLE,
    ApiError,
)
from app.core.http_errors import classify_connect_failure
from app.llm.base import LLMDescriptor, LLMProvider
from app.rerank.api import ApiReranker
from app.rerank.base import RerankDescriptor, RerankProvider
from app.search.types import (
    HybridResult,
    RerankDiagnostics,
    RerankedResult,
    RetrievalDiagnostics,
    RetrievalFilters,
    RetrievedChunk,
)
from tests.conftest import build_settings, parse_sse

_DUMMY_URL = "https://secret.invalid/v1?token=sk-dummy"
_DUMMY_KEY = "sk-dummy-key"
_DUMMY_BODY = "secret-body-and-question"


def _connect_error(cause: BaseException | None = None) -> httpx.ConnectError:
    try:
        raise httpx.ConnectError(
            f"{_DUMMY_URL} {_DUMMY_KEY} {_DUMMY_BODY}",
            request=httpx.Request("POST", _DUMMY_URL),
        ) from cause
    except httpx.ConnectError as error:
        return error


def _api_connect_error(cause: BaseException | None = None) -> ApiError:
    try:
        raise ApiError(
            LLM_PROVIDER_UNAVAILABLE,
            details={"reason": "api_llm_connect_error"},
        ) from _connect_error(cause)
    except ApiError as error:
        return error


@pytest.mark.parametrize(
    ("cause", "expected_cause", "expected_errno"),
    [
        (socket.gaierror(-2, "dummy dns"), "dns", -2),
        (ssl.SSLCertVerificationError(1, "dummy cert"), "certificate", None),
        (ssl.SSLError(1, "dummy tls"), "tls", None),
        (ConnectionRefusedError(errno.ECONNREFUSED, "dummy refused"), "refused", errno.ECONNREFUSED),
        (ConnectionResetError(errno.ECONNRESET, "dummy reset"), "reset", errno.ECONNRESET),
        (OSError(errno.ENETUNREACH, "dummy unreachable"), "unreachable", errno.ENETUNREACH),
    ],
)
def test_connect_failure_is_classified_by_type_and_errno(
    cause: BaseException, expected_cause: str, expected_errno: int | None
) -> None:
    assert classify_connect_failure(_connect_error(cause)) == (expected_cause, expected_errno)


def test_outer_connect_error_without_evidence_stays_unknown() -> None:
    assert classify_connect_failure(_connect_error()) == ("unknown", None)


def test_exception_group_accepts_consistent_evidence() -> None:
    group = ExceptionGroup(
        "dummy group",
        [socket.gaierror(-2, "dummy dns"), socket.gaierror(-2, "dummy dns")],
    )
    assert classify_connect_failure(group) == ("dns", -2)

    with_unknown = ExceptionGroup(
        "dummy group",
        [ssl.SSLCertVerificationError(1, "dummy cert"), _connect_error()],
    )
    assert classify_connect_failure(with_unknown) == ("certificate", None)


def test_exception_group_with_conflicting_evidence_is_unknown() -> None:
    conflicting = ExceptionGroup(
        "dummy group",
        [socket.gaierror(-2, "dummy dns"), ConnectionRefusedError(111, "dummy refused")],
    )
    assert classify_connect_failure(conflicting) == ("unknown", None)

    nested = ExceptionGroup(
        "outer",
        [
            ExceptionGroup("inner", [ssl.SSLCertVerificationError(1, "dummy cert")]),
            socket.gaierror(-2, "dummy dns"),
        ],
    )
    assert classify_connect_failure(nested) == ("unknown", None)


def test_exception_group_does_not_guess_from_messages() -> None:
    group = ExceptionGroup(
        "dns certificate TLS refused reset",
        [RuntimeError("dns certificate tls"), OSError("refused reset")],
    )
    assert classify_connect_failure(group) == ("unknown", None)


def test_certificate_and_tls_are_distinguished() -> None:
    cert = classify_connect_failure(_connect_error(ssl.SSLCertVerificationError(1, "x")))
    tls = classify_connect_failure(_connect_error(ssl.SSLError(1, "x")))
    assert cert[0] == "certificate"
    assert tls[0] == "tls"


def test_cycle_in_exception_chain_does_not_loop() -> None:
    first = RuntimeError("first")
    second = RuntimeError("second")
    first.__cause__ = second
    second.__cause__ = first
    assert classify_connect_failure(first) == ("unknown", None)


def test_dns_llm_log_is_correlatable_and_safe(caplog) -> None:
    caplog.set_level(logging.WARNING, logger="app.chat")
    _log_llm_failure("req-dns", _api_connect_error(socket.gaierror(-2, "dummy dns")))

    message = caplog.text
    assert "request_id=req-dns" in message
    assert "connect_cause=dns" in message
    assert "errno=-2" in message
    for leaked in (_DUMMY_URL, _DUMMY_KEY, _DUMMY_BODY, "sk-dummy"):
        assert leaked not in message


def test_non_connect_llm_failure_does_not_invent_connect_cause(caplog) -> None:
    caplog.set_level(logging.WARNING, logger="app.chat")
    error = ApiError(
        LLM_PROVIDER_UNAVAILABLE,
        details={"reason": "api_llm_auth_error"},
    )
    _log_llm_failure("req-auth", error)
    assert "connect_cause=none" in caplog.text
    assert "errno=none" in caplog.text


def test_rerank_status_distinguishes_applied_skipped_degraded() -> None:
    assert _rerank_status(RerankDiagnostics(rerank_input_candidates=3, rerank_applied=True)) == "applied"
    assert _rerank_status(RerankDiagnostics(rerank_input_candidates=0)) == "skipped"
    assert _rerank_status(RerankDiagnostics(rerank_input_candidates=3)) == "skipped"
    assert (
        _rerank_status(
            RerankDiagnostics(
                rerank_input_candidates=3,
                degraded_reason="api_rerank_connect_error",
            )
        )
        == "degraded"
    )


def test_rerank_logs_empty_candidates_as_skipped_not_degraded(caplog) -> None:
    caplog.set_level(logging.INFO, logger="app.chat")
    _log_rerank_outcome("req-empty", RerankDiagnostics(rerank_input_candidates=0))
    message = caplog.text
    assert "status=skipped" in message
    assert "candidates=0" in message
    assert "degraded_reason=none" in message


def test_rerank_degraded_log_carries_connect_cause(caplog) -> None:
    caplog.set_level(logging.INFO, logger="app.chat")
    error = ApiError(
        RERANK_PROVIDER_UNAVAILABLE,
        details={"reason": "api_rerank_connect_error"},
    )
    error.__cause__ = _connect_error(socket.gaierror(-2, "dummy dns"))
    _log_rerank_outcome(
        "req-rerank",
        RerankDiagnostics(
            rerank_input_candidates=20,
            degraded_reason="api_rerank_connect_error",
        ),
        error,
    )
    message = caplog.text
    assert "request_id=req-rerank" in message
    assert "candidates=20" in message
    assert "status=degraded" in message
    assert "degraded_reason=api_rerank_connect_error" in message
    assert "connect_cause=dns" in message
    for leaked in (_DUMMY_URL, _DUMMY_KEY, _DUMMY_BODY):
        assert leaked not in message


class _FailingLLM(LLMProvider):
    descriptor = LLMDescriptor(
        provider="fake",
        model="failing-llm",
        revision="1",
        implementation_version="1",
        prompt_version="test",
        response_schema_version="test",
    )

    @property
    def loaded(self) -> bool:
        return False

    async def complete(self, *, system: str, user: str) -> str:
        raise _api_connect_error(socket.gaierror(-2, "dummy dns"))


class _FailingReranker(RerankProvider):
    """真实 ``RerankingRetriever.search`` 会调用它；只替换 Provider，不替换检索器。"""

    descriptor = RerankDescriptor(
        provider="api",
        model="dummy-rerank",
        revision="api",
        implementation_version="test",
        score_kind="api-relevance-score",
        max_length=1024,
    )
    calls = 0

    def rerank(self, query: str, candidates: Sequence[str]) -> list[float]:
        type(self).calls += 1
        error = ApiError(
            RERANK_PROVIDER_UNAVAILABLE,
            details={"reason": "api_rerank_connect_error"},
        )
        error.__cause__ = _connect_error(ssl.SSLCertVerificationError(1, "dummy cert"))
        raise error


def _patch_hybrid_search(monkeypatch, results: list[RerankedResult]) -> None:
    """只替换 Hybrid 检索的候选来源，保留生产 ``RerankingRetriever.search``。"""
    candidates = [
        HybridResult(chunk=item.chunk, fused_score=item.fused_score or 0.5)
        for item in results
    ]

    def fake_search(self, query, filters=None, top_k=None):
        return candidates, RetrievalDiagnostics()

    monkeypatch.setattr("app.search.reranking.HybridRetriever.search", fake_search)


def _runner(chat_runtime, request_id: str = "req-retrieve") -> ChatStreamRunner:
    return ChatStreamRunner(
        chat_runtime,
        ChatTurn(
            request_id=request_id,
            question="毕业总学分是多少？",
            history=(),
            filters=RetrievalFilters(),
        ),
    )


def test_retrieve_logs_applied_without_new_provider_calls(
    caplog, monkeypatch, chat_runtime
) -> None:
    results = _results()
    _patch_hybrid_search(monkeypatch, results)
    caplog.set_level(logging.INFO, logger="app.chat")
    _runner(chat_runtime)._retrieve("毕业总学分是多少？")
    assert "status=applied" in caplog.text
    assert "candidates=1" in caplog.text
    assert "degraded_reason=none" in caplog.text


def test_retrieve_logs_empty_candidates_as_skipped(
    caplog, monkeypatch, chat_runtime
) -> None:
    _patch_hybrid_search(monkeypatch, [])
    caplog.set_level(logging.INFO, logger="app.chat")
    _runner(chat_runtime)._retrieve("毕业总学分是多少？")
    assert "status=skipped" in caplog.text
    assert "candidates=0" in caplog.text
    assert "degraded_reason=none" in caplog.text


def _results() -> list[RerankedResult]:
    chunk = RetrievedChunk(
        chunk_id="chunk-1",
        doc_id="doc-1",
        text="毕业总学分是 160.0 学分。",
        file_name="outline.pdf",
        file_type="pdf",
        doc_category="培养方案",
        source_type="demo",
        source_key="demo:outline",
        document_version="2025.1",
    )
    return [
        RerankedResult(
            chunk=chunk,
            fused_score=0.9,
            rerank_score=None,
            rerank_rank=None,
            rerank_applied=False,
            degraded_reason="api_rerank_connect_error",
        )
    ]


def test_chat_logs_rerank_and_llm_with_same_request_id(
    caplog, monkeypatch, chat_runtime
) -> None:
    results = _results()
    _patch_hybrid_search(monkeypatch, results)
    failing_reranker = _FailingReranker()
    runtime = replace(
        chat_runtime,
        reranker=failing_reranker,
        llm=_FailingLLM(),
    )
    turn = ChatTurn(
        request_id="req-same",
        question="毕业总学分是多少？",
        history=(),
        filters=RetrievalFilters(),
    )

    caplog.set_level(logging.INFO, logger="app.chat")
    frames = asyncio.run(_collect(ChatStreamRunner(runtime, turn)))
    events = parse_sse(b"".join(frames))

    assert [name for name, _ in events] == ["error"]
    assert failing_reranker.calls == 1
    payload = events[0][1]
    assert payload["code"] == LLM_PROVIDER_UNAVAILABLE
    for leaked in (_DUMMY_URL, _DUMMY_KEY, _DUMMY_BODY, "sk-dummy"):
        assert leaked not in caplog.text
        assert leaked not in repr(payload)

    assert "rerank_outcome request_id=req-same" in caplog.text
    assert "status=degraded" in caplog.text
    assert "connect_cause=certificate" in caplog.text
    assert "llm_call_failed request_id=req-same" in caplog.text
    assert "connect_cause=dns" in caplog.text
    assert "errno=-2" in caplog.text


def test_rerank_missing_config_logs_without_http(
    caplog, monkeypatch, chat_runtime, tmp_path
) -> None:
    settings = build_settings(
        tmp_path,
        rerank_provider="api",
        rerank_base_url="",
        rerank_api_key="",
        rerank_model="dummy-rerank",
    )
    reranker = ApiReranker(settings)
    monkeypatch.setattr(
        ApiReranker,
        "_get_client",
        lambda self: (_ for _ in ()).throw(AssertionError("missing config must not create HTTP client")),
    )
    _patch_hybrid_search(monkeypatch, _results())
    runtime = replace(chat_runtime, settings=settings, reranker=reranker)

    caplog.set_level(logging.INFO, logger="app.chat")
    _runner(runtime, request_id="req-missing-rerank")._retrieve("毕业总学分是多少？")

    assert reranker.loaded is False
    assert "rerank_outcome request_id=req-missing-rerank" in caplog.text
    assert "status=degraded" in caplog.text
    assert "degraded_reason=api_rerank_not_configured" in caplog.text
    assert "connect_cause=none" in caplog.text


async def _collect(runner: ChatStreamRunner) -> list[bytes]:
    return [frame async for frame in runner.stream()]
