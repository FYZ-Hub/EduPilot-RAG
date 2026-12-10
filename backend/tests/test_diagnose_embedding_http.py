"""Embedding HTTP 探针的边界测试：零/单请求、拒绝非 API Provider、错误输出不泄漏。"""

from __future__ import annotations

import socket
import ssl
import sys
from pathlib import Path

import httpx
import pytest

from app.embedding.api import ApiEmbeddingProvider
from app.embedding.fake import FakeEmbeddingProvider
from tests.conftest import build_settings

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import diagnose_embedding_http as probe  # noqa: E402


def _api_settings(tmp_path: Path):
    return build_settings(
        tmp_path,
        embedding_provider="api",
        embedding_base_url="https://embedding.example.invalid/v1",
        embedding_model="probe-model",
        embedding_api_key="sk-probe-secret",
        embedding_batch_size=4,
    )


def _provider_with_transport(settings, handler) -> tuple[ApiEmbeddingProvider, list[httpx.Request]]:
    calls: list[httpx.Request] = []

    def _record(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return handler(request)

    provider = ApiEmbeddingProvider(settings)
    provider._client = httpx.Client(transport=httpx.MockTransport(_record))  # noqa: SLF001
    return provider, calls


def test_dry_run_reads_no_config(monkeypatch, capsys) -> None:
    """dry-run 必须在读取配置之前返回，绝不能构造 Provider 或访问网络。"""

    def _explode():
        raise AssertionError("dry-run 不应读取配置")

    monkeypatch.setattr(probe, "get_settings", _explode)

    assert probe.main([]) == 0

    out = capsys.readouterr().out
    assert "dry-run" in out
    assert "would issue 1 embedding request" in out


def test_execute_refuses_fake_provider_without_request(monkeypatch, capsys, tmp_path) -> None:
    """--execute 只接受 API Provider；fake 直接拒绝且不产生任何请求。"""
    settings = _api_settings(tmp_path)
    monkeypatch.setattr(probe, "get_settings", lambda: settings)
    monkeypatch.setattr(probe, "build_embedding_provider", lambda _s: FakeEmbeddingProvider())

    assert probe.main(["--execute"]) == 2

    out = capsys.readouterr().out
    assert "provider=fake refused" in out
    assert "status=" not in out


def test_execute_sends_one_request_and_reports_http_status(monkeypatch, capsys, tmp_path) -> None:
    settings = _api_settings(tmp_path)
    provider, calls = _provider_with_transport(
        settings, lambda _request: httpx.Response(400, json={"error": "bad"})
    )
    monkeypatch.setattr(probe, "get_settings", lambda: settings)
    monkeypatch.setattr(probe, "build_embedding_provider", lambda _s: provider)

    assert probe.main(["--execute"]) == 0

    assert len(calls) == 1
    out = capsys.readouterr().out
    assert "status=400" in out
    assert "reason=http_error" in out
    assert "label=api_embedding_http_error" in out


def test_error_output_never_leaks_url_or_body(monkeypatch, capsys, tmp_path) -> None:
    settings = _api_settings(tmp_path)
    provider, _calls = _provider_with_transport(
        settings,
        lambda _request: httpx.Response(400, text="sk-probe-secret https://embedding.example.invalid"),
    )
    monkeypatch.setattr(probe, "get_settings", lambda: settings)
    monkeypatch.setattr(probe, "build_embedding_provider", lambda _s: provider)

    probe.main(["--execute"])

    out = capsys.readouterr().out
    assert "sk-probe-secret" not in out
    assert "embedding.example.invalid" not in out
    assert "probe-model" not in out


def test_client_is_closed_after_probe(monkeypatch, tmp_path) -> None:
    settings = _api_settings(tmp_path)
    provider, _calls = _provider_with_transport(
        settings, lambda _request: httpx.Response(200, json={"data": [{"embedding": [0.1, 0.2]}]})
    )
    monkeypatch.setattr(probe, "get_settings", lambda: settings)
    monkeypatch.setattr(probe, "build_embedding_provider", lambda _s: provider)

    assert probe.main(["--execute"]) == 0
    assert provider._client is None  # noqa: SLF001 - close() 必须释放客户端


def test_success_reports_vector_shape_without_values(monkeypatch, capsys, tmp_path) -> None:
    settings = _api_settings(tmp_path)
    vector = [0.5] * 1024
    provider, calls = _provider_with_transport(
        settings, lambda _request: httpx.Response(200, json={"data": [{"embedding": vector}]})
    )
    monkeypatch.setattr(probe, "get_settings", lambda: settings)
    monkeypatch.setattr(probe, "build_embedding_provider", lambda _s: provider)

    assert probe.main(["--execute"]) == 0

    assert len(calls) == 1
    out = capsys.readouterr().out
    assert "status=200" in out
    assert "reason=ok" in out
    assert "vectors=1" in out
    assert "dim=1024" in out
    assert "expected=1024" in out
    assert "numeric=true" in out
    assert "finite=true" in out
    assert "match=true" in out
    assert "0.5" not in out  # 绝不输出分量取值


def test_dimension_mismatch_is_reported(monkeypatch, capsys, tmp_path) -> None:
    settings = _api_settings(tmp_path)
    provider, _calls = _provider_with_transport(
        settings, lambda _request: httpx.Response(200, json={"data": [{"embedding": [0.1, 0.2]}]})
    )
    monkeypatch.setattr(probe, "get_settings", lambda: settings)
    monkeypatch.setattr(probe, "build_embedding_provider", lambda _s: provider)

    assert probe.main(["--execute"]) == 0

    out = capsys.readouterr().out
    assert "status=200" in out
    assert "reason=dimension_mismatch" in out
    assert "expected=1024" in out
    assert "actual=2" in out


def test_connect_detail_classifies_dns_without_message() -> None:
    error = httpx.ConnectError("secret-host.example")
    error.__cause__ = socket.gaierror(-2, "nope")

    kind, errno_text, type_name = probe._connect_detail(error)

    assert (kind, errno_text, type_name) == ("dns", "-2", "ConnectError")


def test_connect_detail_classifies_refused_as_tcp() -> None:
    error = httpx.ConnectError("x")
    error.__cause__ = ConnectionRefusedError(111, "refused")

    kind, errno_text, _type_name = probe._connect_detail(error)

    assert (kind, errno_text) == ("tcp", "111")


def test_connect_detail_classifies_tls() -> None:
    error = httpx.ConnectError("x")
    error.__cause__ = ssl.SSLError(1, "bad")

    assert probe._connect_detail(error)[0] == "tls"


def test_connect_failure_line_reports_detail_without_raw_text(monkeypatch, capsys, tmp_path) -> None:
    settings = _api_settings(tmp_path)

    def _raise(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("secret-host.example refused")

    provider, _calls = _provider_with_transport(settings, _raise)
    monkeypatch.setattr(probe, "get_settings", lambda: settings)
    monkeypatch.setattr(probe, "build_embedding_provider", lambda _s: provider)

    assert probe.main(["--execute"]) == 0

    out = capsys.readouterr().out
    assert "reason=connect_error" in out
    assert "detail=" in out
    assert "errno=" in out
    assert "secret-host.example" not in out


def test_config_failure_is_reported_safely(monkeypatch, capsys) -> None:
    def _explode():
        raise RuntimeError("sk-probe-secret")

    monkeypatch.setattr(probe, "get_settings", _explode)

    assert probe.main(["--execute"]) == 0

    out = capsys.readouterr().out
    assert "label=probe_error" in out
    assert "sk-probe-secret" not in out
    assert "Traceback" not in out
