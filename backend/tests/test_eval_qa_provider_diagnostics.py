"""Provider 旁路失败诊断的离线测试（无网络、无 .env、无真实 Provider）。"""

from __future__ import annotations

import asyncio
import inspect
import json

import httpx
import pytest

from app.core.errors import ApiError
from eval_tools.qa.executor import JudgeRequest
from eval_tools.qa.judge import JudgeContractError
from eval_tools.qa.metrics import (
    PROVIDER_VERIFICATION_FAILED,
    PROVIDER_VERIFIED,
)
from eval_tools.qa.provider_diagnostics import (
    CATEGORY_UNKNOWN,
    DIAGNOSTIC_CATEGORIES,
    PROVIDER_ROLES,
    RUNTIME_FILE_NAME,
    RUNTIME_ROLES,
    RUNTIME_SCHEMA,
    SCHEMA,
    ProviderFailureDiagnostics,
    classify_provider_failure,
    provider_prompt_version,
    runtime_path_for,
    upstream_status,
    write_provider_runtime,
)
from eval_tools.qa.providers import (
    AuditedEmbedding,
    AuditedLLM,
    AuditedReranker,
    JudgeAdapter,
    JudgeTransportError,
    ProviderMeter,
)

_SECRET_URL = "https://provider.invalid/v1/embeddings"
_SECRET_BODY = "upstream-body-must-not-leak"


def _status_error(status: int) -> httpx.HTTPStatusError:
    request = httpx.Request("POST", _SECRET_URL)
    response = httpx.Response(status, request=request, text=_SECRET_BODY)
    return httpx.HTTPStatusError("boom-" + _SECRET_BODY, request=request, response=response)


class _RaisingEmbedding:
    def __init__(self, error: BaseException):
        self._error = error
        self.calls = 0

    def embed_documents(self, texts):
        self.calls += 1
        raise self._error


class _RaisingReranker:
    def __init__(self, error: BaseException):
        self._error = error
        self.calls = 0

    def rerank(self, query, candidates):
        self.calls += 1
        raise self._error


class _RaisingLLM:
    def __init__(self, error: BaseException):
        self._error = error
        self.calls = 0

    async def complete(self, *, system, user):
        self.calls += 1
        raise self._error

    async def generate(self, *, system, user):
        self.calls += 1
        raise self._error


def _read(path) -> list[dict]:
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


@pytest.mark.parametrize(
    ("status", "category"),
    [
        (400, "http_error"),
        (401, "auth"),
        (402, "http_error"),
        (403, "auth"),
        (404, "http_error"),
        (429, "rate_limited"),
        (500, "server_error"),
        (503, "server_error"),
    ],
)
def test_classify_http_status_matrix(status: int, category: str) -> None:
    assert classify_provider_failure(_status_error(status)) == (category, status)


def test_classify_timeout_connect_protocol() -> None:
    assert classify_provider_failure(httpx.ReadTimeout("t")) == ("timeout", None)
    assert classify_provider_failure(httpx.ConnectError("c")) == ("connect", None)
    assert classify_provider_failure(httpx.RemoteProtocolError("p")) == ("protocol", None)


def test_classify_unknown_for_non_http_error() -> None:
    assert classify_provider_failure(RuntimeError(_SECRET_BODY)) == (CATEGORY_UNKNOWN, None)
    assert classify_provider_failure(ValueError("x")) == (CATEGORY_UNKNOWN, None)


def test_api_error_status_comes_from_cause_not_public_code() -> None:
    cause = _status_error(402)
    wrapped = ApiError("llm_provider_unavailable", details={"reason": "api_llm_unavailable"})
    wrapped.__cause__ = cause
    assert upstream_status(wrapped) == 402
    assert classify_provider_failure(wrapped) == ("http_error", 402)


def test_api_error_without_http_cause_is_unknown() -> None:
    wrapped = ApiError("llm_provider_unavailable", details={"reason": "api_llm_unavailable"})
    wrapped.__cause__ = RuntimeError(_SECRET_BODY)
    assert classify_provider_failure(wrapped) == (CATEGORY_UNKNOWN, None)


def test_sink_writes_only_whitelisted_fields(tmp_path) -> None:
    sink = ProviderFailureDiagnostics(tmp_path / "diagnostics.jsonl")
    sink.record(role="embedding", error=_status_error(400))
    lines = _read(tmp_path / "diagnostics.jsonl")
    assert len(lines) == 1
    assert set(lines[0]) == {"schema", "provider", "category", "http_status", "prompt_version"}
    assert lines[0]["schema"] == SCHEMA
    assert lines[0]["provider"] == "embedding"
    assert lines[0]["category"] == "http_error"
    assert lines[0]["http_status"] == 400
    assert lines[0]["prompt_version"] is None
    raw = (tmp_path / "diagnostics.jsonl").read_text(encoding="utf-8")
    assert _SECRET_URL not in raw
    assert _SECRET_BODY not in raw


def test_sink_role_whitelist_and_prompt_version(tmp_path) -> None:
    sink = ProviderFailureDiagnostics(
        tmp_path / "d.jsonl", prompt_version=lambda: "grounded-answer-v7"
    )
    sink.record(role="llm", error=_status_error(500))
    sink.record(role="judge", error=httpx.ReadTimeout("t"))
    sink.record(role="embedding", error=_status_error(401))
    sink.record(role="drop table", error=RuntimeError("x"))
    lines = _read(tmp_path / "d.jsonl")
    assert [line["provider"] for line in lines] == ["llm", "judge", "embedding", "unknown"]
    assert lines[0]["prompt_version"] == "grounded-answer-v7"
    assert lines[1]["prompt_version"] == "grounded-answer-v7"
    assert lines[2]["prompt_version"] is None
    assert lines[3]["http_status"] is None
    for line in lines:
        assert line["category"] in DIAGNOSTIC_CATEGORIES
        assert line["provider"] in PROVIDER_ROLES or line["provider"] == "unknown"


def test_sink_prompt_version_failure_is_ignored(tmp_path) -> None:
    def _boom() -> str:
        raise RuntimeError(_SECRET_BODY)

    sink = ProviderFailureDiagnostics(tmp_path / "d.jsonl", prompt_version=_boom)
    sink.record(role="llm", error=_status_error(500))
    (line,) = _read(tmp_path / "d.jsonl")
    assert line["prompt_version"] is None


def test_sink_failure_never_raises(tmp_path) -> None:
    blocker = tmp_path / "blocker"
    blocker.write_text("x", encoding="utf-8")
    sink = ProviderFailureDiagnostics(blocker / "cannot" / "write.jsonl")
    assert sink.record(role="llm", error=_status_error(500)) is None


def test_embedding_wrapper_records_once_and_keeps_audit(tmp_path) -> None:
    path = tmp_path / "d.jsonl"
    provider = _RaisingEmbedding(_status_error(401))
    meter = ProviderMeter("embedding")
    wrapper = AuditedEmbedding(
        provider, meter, diagnostics=ProviderFailureDiagnostics(path)
    )
    with pytest.raises(httpx.HTTPStatusError):
        wrapper.embed_documents(["x"])
    assert provider.calls == 1
    assert (meter.calls, meter.ok, meter.failed) == (1, 0, 1)
    assert meter.state == PROVIDER_VERIFICATION_FAILED
    (line,) = _read(path)
    assert (line["provider"], line["category"], line["http_status"]) == (
        "embedding",
        "auth",
        401,
    )


def test_disabled_diagnostics_changes_nothing(tmp_path) -> None:
    provider = _RaisingEmbedding(_status_error(500))
    meter = ProviderMeter("embedding")
    wrapper = AuditedEmbedding(provider, meter)
    with pytest.raises(httpx.HTTPStatusError):
        wrapper.embed_documents(["x"])
    assert not (tmp_path / "d.jsonl").exists()
    assert (meter.calls, meter.failed, meter.state) == (1, 1, PROVIDER_VERIFICATION_FAILED)


def test_reranker_wrapper_records_timeout(tmp_path) -> None:
    path = tmp_path / "d.jsonl"
    wrapper = AuditedReranker(
        _RaisingReranker(httpx.ConnectError("c")),
        ProviderMeter("rerank"),
        diagnostics=ProviderFailureDiagnostics(path),
    )
    with pytest.raises(httpx.ConnectError):
        wrapper.rerank("q", ["a", "b"])
    (line,) = _read(path)
    assert (line["provider"], line["category"], line["http_status"]) == (
        "rerank",
        "connect",
        None,
    )


def test_llm_wrapper_records_and_propagates(tmp_path) -> None:
    path = tmp_path / "d.jsonl"
    provider = _RaisingLLM(httpx.ReadTimeout("t"))
    meter = ProviderMeter("llm")
    wrapper = AuditedLLM(
        provider, meter, diagnostics=ProviderFailureDiagnostics(path)
    )
    with pytest.raises(httpx.ReadTimeout):
        asyncio.run(wrapper.complete(system="s", user="u"))
    assert provider.calls == 1
    assert (meter.calls, meter.ok, meter.failed) == (1, 0, 1)
    (line,) = _read(path)
    assert (line["provider"], line["category"]) == ("llm", "timeout")


def test_llm_success_writes_no_diagnostics(tmp_path) -> None:
    class _Ok:
        async def complete(self, *, system, user):
            return "ok"

    path = tmp_path / "d.jsonl"
    meter = ProviderMeter("llm")
    wrapper = AuditedLLM(_Ok(), meter, diagnostics=ProviderFailureDiagnostics(path))
    assert asyncio.run(wrapper.complete(system="s", user="u")) == "ok"
    assert meter.state == PROVIDER_VERIFIED
    assert not path.exists()


def _judge_request() -> JudgeRequest:
    return JudgeRequest(
        case_id="gt-synth-001",
        question="合成问题：某虚构课程的学分为多少？",
        facts=("某虚构课程的学分为 3 学分。",),
        answer="依据资料：[1] 学分为 3 学分。",
        evidence=((1, "合成引用原文", {"page_number": 1}),),
    )


def test_judge_transport_error_recorded_once_without_retry(tmp_path) -> None:
    path = tmp_path / "d.jsonl"
    provider = _RaisingLLM(_status_error(500))
    meter = ProviderMeter("judge")
    adapter = JudgeAdapter(
        provider, meter=meter, diagnostics=ProviderFailureDiagnostics(path)
    )
    with pytest.raises(JudgeTransportError):
        asyncio.run(adapter.ajudge(_judge_request()))
    assert provider.calls == 1
    assert (meter.calls, meter.ok, meter.failed) == (1, 0, 1)
    (line,) = _read(path)
    assert (line["provider"], line["category"], line["http_status"]) == (
        "judge",
        "server_error",
        500,
    )


def test_judge_contract_error_is_not_transport_diagnosis(tmp_path) -> None:
    class _ContractLLM:
        def __init__(self):
            self.calls = 0

        async def generate(self, *, system, user):
            self.calls += 1
            raise JudgeContractError("bad json")

    path = tmp_path / "d.jsonl"
    meter = ProviderMeter("judge")
    adapter = JudgeAdapter(
        _ContractLLM(), meter=meter, diagnostics=ProviderFailureDiagnostics(path)
    )
    with pytest.raises(JudgeContractError):
        asyncio.run(adapter.ajudge(_judge_request()))
    assert not path.exists()
    assert (meter.calls, meter.failed) == (1, 1)


def test_sink_failure_does_not_mask_original_error(tmp_path) -> None:
    class _BrokenSink:
        def record(self, *, role, error):
            raise RuntimeError("sink exploded")

    provider = _RaisingEmbedding(_status_error(429))
    meter = ProviderMeter("embedding")
    wrapper = AuditedEmbedding(provider, meter, diagnostics=_BrokenSink())
    with pytest.raises(httpx.HTTPStatusError) as excinfo:
        wrapper.embed_documents(["x"])
    assert excinfo.value.response.status_code == 429
    assert (meter.calls, meter.failed) == (1, 1)


def test_semantic_environment_accepts_diagnostics_path() -> None:
    from eval_tools.pipeline import open_semantic_eval_environment

    signature = inspect.signature(open_semantic_eval_environment)
    assert "provider_diagnostics_path" in signature.parameters
    assert signature.parameters["provider_diagnostics_path"].default is None


# --- 运行版本留痕（provider-runtime.json）------------------------------------


class _Descriptor:
    def __init__(self, prompt_version):
        self.prompt_version = prompt_version


class _InstanceProvider:
    def __init__(self, descriptor):
        self.descriptor = descriptor


def _read_runtime(path):
    payload = json.loads(path.read_text(encoding="utf-8"))
    assert payload["schema"] == RUNTIME_SCHEMA
    assert [entry["provider"] for entry in payload["providers"]] == list(RUNTIME_ROLES)
    return payload


def test_runtime_path_sits_next_to_failure_jsonl(tmp_path) -> None:
    path = runtime_path_for(tmp_path / "provider-diagnostics.jsonl")
    assert path.name == RUNTIME_FILE_NAME
    assert path.parent == tmp_path


def test_runtime_record_version_comes_from_running_instance(tmp_path) -> None:
    llm = _InstanceProvider(_Descriptor("grounded-answer-v7"))
    judge = _InstanceProvider({"prompt_version": "judge-runtime-v1"})
    target = tmp_path / "provider-runtime.json"

    write_provider_runtime(
        target,
        versions={
            "llm": lambda: provider_prompt_version(llm),
            "judge": lambda: provider_prompt_version(judge),
        },
    )

    payload = _read_runtime(target)
    versions = {entry["provider"]: entry["prompt_version"] for entry in payload["providers"]}
    assert versions == {"llm": "grounded-answer-v7", "judge": "judge-runtime-v1"}


def test_runtime_record_unknown_version_is_null(tmp_path) -> None:
    target = tmp_path / "provider-runtime.json"

    def boom():
        raise RuntimeError("descriptor exploded")

    write_provider_runtime(
        target,
        versions={"llm": boom, "judge": lambda: provider_prompt_version(object())},
    )

    payload = _read_runtime(target)
    assert [entry["prompt_version"] for entry in payload["providers"]] == [None, None]


def test_runtime_record_write_failure_never_raises(tmp_path) -> None:
    blocker = tmp_path / "blocker"
    blocker.write_text("not a directory", encoding="utf-8")

    write_provider_runtime(
        blocker / "provider-runtime.json",
        versions={"llm": lambda: "v7", "judge": lambda: "v7"},
    )
    assert blocker.is_file()


def test_runtime_record_disabled_writes_nothing(tmp_path) -> None:
    write_provider_runtime(None, versions={"llm": lambda: "v7"})
    assert list(tmp_path.iterdir()) == []
    runtime_path_for(tmp_path / "d.jsonl").parent  # 纯计算，不建目录


def test_runtime_record_contains_only_whitelisted_fields(tmp_path) -> None:
    target = tmp_path / "provider-runtime.json"
    write_provider_runtime(target, versions={"llm": lambda: "v7", "judge": lambda: "v7"})

    payload = _read_runtime(target)
    assert set(payload) == {"schema", "providers"}
    for entry in payload["providers"]:
        assert set(entry) == {"provider", "prompt_version"}
    assert "http" not in target.read_text(encoding="utf-8")
