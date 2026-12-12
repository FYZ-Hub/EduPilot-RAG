"""聊天页「计算学分缺口」入口：契约、确定性、事务与引用一致性。

覆盖（对应本轮验收项）：

- LLM 未配置时规划分支仍可用，普通问答仍返回 503；
- 普通问答（未点击按钮）对个人学分问题保持 ``planning_unavailable`` 拒答；
- 规划数字与 ``POST /api/academic/plan`` 完全一致；
- 上传资料证据回填在成功后提交、失败时回滚；
- 引用与答案正文逐项对应，且每条引用的 chunk 真实存在；
- 预算不足时降级为"毕业要求 + 学业规划页"，不输出无证据的数字。
"""

from __future__ import annotations

import re
from decimal import Decimal
from pathlib import Path

import openpyxl
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.academic.planning import RuleEvidenceIndex
from app.academic.types import (
    WARN_CATEGORY_MISMATCH,
    WARN_COURSE_NOT_IN_RULE,
    WARN_RECORD_CONTRADICTION,
    WARN_REQUIRED_COURSE_UNKNOWN,
    WARN_TIME_CONFLICT,
    WARN_VERSION_CONFLICT,
    CategoryGap,
    ConflictWarning,
    MissingRequiredCourse,
    PlanningResult,
    credit_text,
)
from app.chat import planning as planning_module
from app.chat.planning import planning_frames
from app.chat.planning_answer import MAX_PLANNING_CITATIONS, build_planning_answer
from app.chat.sse import CITATION_FIELDS
from app.core.errors import (
    ACADEMIC_EVIDENCE_UNAVAILABLE,
    LLM_PROVIDER_UNAVAILABLE,
    ApiError,
)
from app.main import create_app
from app.models import DocumentChunk
from tests.conftest import build_settings, parse_sse

CHAT_URL = "/api/chat/stream"
PLAN_URL = "/api/academic/plan"
OPTIONS_URL = "/api/academic/options"
RECORDS_URL = "/api/academic/records/import"
RULES_URL = "/api/academic/rules/import"

# 按钮发送的固定问题：与前端 ``PLANNING_QUESTION`` 保持一致（不在这里断言文案）。
PLANNING_QUESTION = "请根据我选择的课程记录和培养方案，计算学分缺口，并给出每一条结论的依据。"


# ---------------------------------------------------------------------------
# 夹具与辅助
# ---------------------------------------------------------------------------


def _write_records_xlsx(tmp_path: Path) -> Path:
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "课程记录"
    sheet.append(["序号", "课程代码", "课程名称", "学分", "课程类别", "状态", "学期"])
    sheet.append(["1", "QM-CS101", "程序设计基础", 4, "专业必修", "passed", "2025-2026-1"])
    sheet.append(["2", "QM-CS102", "高等数学（一）", 6, "公共必修", "in_progress", "2025-2026-2"])
    path = tmp_path / "records.xlsx"
    workbook.save(str(path))
    return path


def _write_plan_xlsx(tmp_path: Path) -> Path:
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "培养方案"
    sheet.append(["专业名称", "招生年份", "文档版本", "生效日期", "毕业总学分"])
    sheet.append(["计算机科学与技术", 2026, "2026.9", "2026-09-01", "20.0 学分"])

    minimum_sheet = workbook.create_sheet("类别最低学分")
    minimum_sheet.append(["课程类别", "最低学分"])
    minimum_sheet.append(["专业必修", 16])
    minimum_sheet.append(["公共必修", 4])

    catalog_sheet = workbook.create_sheet("课程目录")
    catalog_sheet.append(["课程代码", "课程名称", "学分", "课程类别"])
    catalog_sheet.append(["QM-CS101", "程序设计基础", 4, "专业必修"])
    catalog_sheet.append(["QM-CS102", "高等数学（一）", 6, "公共必修"])
    catalog_sheet.append(["QM-CS103", "操作系统", 4, "专业必修"])

    path = tmp_path / "plan.xlsx"
    workbook.save(str(path))
    return path


def _import(client: TestClient, endpoint: str, path: Path) -> str:
    with open(path, "rb") as handle:
        files = {"file": (path.name, handle, "application/octet-stream")}
        response = client.post(endpoint, files=files)
    assert response.status_code == 200, response.text
    return response.json()["id"]


def _planning_body(record_set_id: str, rule_set_id: str) -> dict:
    return {
        "messages": [{"role": "user", "content": PLANNING_QUESTION}],
        "mode": "planning",
        "academic": {"record_set_id": record_set_id, "rule_set_id": rule_set_id},
    }


def _assert_error(response, code: str) -> dict:
    assert response.status_code >= 400, response.text
    payload = response.json()
    assert payload["code"] == code, payload
    assert payload["request_id"]
    assert set(payload) == {"code", "message", "details", "request_id"}
    return payload


@pytest.fixture
def upload_selection(tmp_path, client) -> tuple[str, str]:
    """上传一份课程记录与一份培养方案，返回 (record_set_id, rule_set_id)。"""

    record_set_id = _import(client, RECORDS_URL, _write_records_xlsx(tmp_path))
    rule_set_id = _import(client, RULES_URL, _write_plan_xlsx(tmp_path))
    return record_set_id, rule_set_id


# ---------------------------------------------------------------------------
# 1. 普通问答路径不受影响
# ---------------------------------------------------------------------------


def test_personal_credit_question_still_refused_without_the_button(client) -> None:
    expected = (
        "该问题需要依据个人课程记录进行确定性计算。"
        "请在聊天页点击「选择课程记录与培养方案」，完成选择后点击「计算学分缺口」；"
        "也可前往「学业规划」页面操作。"
    )
    response = client.post(
        CHAT_URL,
        json={"messages": [{"role": "user", "content": "我还差多少学分才能毕业？"}]},
    )
    assert response.status_code == 200, response.text
    events = parse_sse(response.content)
    names = [name for name, _ in events]

    assert names.count("done") == 1
    assert "error" not in names
    done = events[-1][1]
    assert done["outcome"] == "refused"
    assert done["reason_code"] == "planning_unavailable"
    assert done["citation_count"] == 0
    assert all(name != "citation" for name in names)

    answer = "".join(str(payload["text"]) for name, payload in events if name == "token")
    assert answer == expected
    assert "尚未接入" not in answer


def test_unconfigured_llm_still_returns_plain_json_for_rag(tmp_path) -> None:
    settings = build_settings(tmp_path, llm_provider="openai_compatible", llm_api_key="")
    application = create_app(settings)
    try:
        with TestClient(application) as client:
            response = client.post(
                CHAT_URL, json={"messages": [{"role": "user", "content": "毕业总学分是多少？"}]}
            )
            assert response.status_code == 503
            assert response.headers["content-type"].startswith("application/json")
            assert response.json()["code"] == LLM_PROVIDER_UNAVAILABLE
    finally:
        application.state.context.engine.dispose()


# ---------------------------------------------------------------------------
# 2. 规划分支：LLM 未配置也可用，且数字与 /academic/plan 一致
# ---------------------------------------------------------------------------


def test_planning_works_without_any_llm_provider(tmp_path) -> None:
    settings = build_settings(tmp_path, llm_provider="openai_compatible", llm_api_key="")
    application = create_app(settings)
    try:
        with TestClient(application) as client:
            record_set_id = _import(client, RECORDS_URL, _write_records_xlsx(tmp_path))
            rule_set_id = _import(client, RULES_URL, _write_plan_xlsx(tmp_path))

            expected = client.post(
                PLAN_URL, json={"record_set_id": record_set_id, "rule_set_id": rule_set_id}
            )
            assert expected.status_code == 200, expected.text
            plan = expected.json()

            response = client.post(CHAT_URL, json=_planning_body(record_set_id, rule_set_id))
            assert response.status_code == 200, response.text
            events = parse_sse(response.content)

            terminals = [name for name, _ in events if name in ("done", "error")]
            assert terminals == ["done"], terminals
            done = events[-1][1]
            assert done["outcome"] == "answered"
            assert done["reason_code"] is None
            assert done["answer_source"] == "planning"
            assert done["citation_count"] == sum(1 for name, _ in events if name == "citation")

            answer = "".join(payload["text"] for name, payload in events if name == "token")
            assert answer.startswith("【规则引擎计算】")
            for field in ("required_credits", "completed_credits", "in_progress_credits"):
                assert credit_text_decimal(plan[field]) in answer, (field, answer)
            assert credit_text_decimal(plan["remaining_credits"]) in answer
            assert "学业规划" in answer
    finally:
        application.state.context.engine.dispose()


def credit_text_decimal(value: float) -> str:
    """把 API 返回的浮点学分还原成模板使用的「一位小数字符串」。"""

    return credit_text(Decimal(str(value)))


def test_planning_answer_matches_academic_plan_numbers(client, upload_selection) -> None:
    record_set_id, rule_set_id = upload_selection
    plan = client.post(
        PLAN_URL, json={"record_set_id": record_set_id, "rule_set_id": rule_set_id}
    ).json()
    response = client.post(CHAT_URL, json=_planning_body(record_set_id, rule_set_id))
    events = parse_sse(response.content)
    answer = "".join(payload["text"] for name, payload in events if name == "token")

    assert f"毕业要求 {credit_text_decimal(plan['required_credits'])} 学分" in answer
    assert f"已获得 {credit_text_decimal(plan['completed_credits'])} 学分" in answer
    assert f"在修 {credit_text_decimal(plan['in_progress_credits'])} 学分" in answer
    assert f"剩余 {credit_text_decimal(plan['remaining_credits'])} 学分" in answer
    for gap in plan["category_gaps"]:
        assert f"类别「{gap['category']}」" in answer
    for course in plan["missing_required_courses"]:
        assert course["course_code"] in answer


# ---------------------------------------------------------------------------
# 3. 引用契约：逐项对应、真实存在、字段完整
# ---------------------------------------------------------------------------


def test_citations_are_real_and_match_markers(client, upload_selection, context) -> None:
    record_set_id, rule_set_id = upload_selection
    response = client.post(CHAT_URL, json=_planning_body(record_set_id, rule_set_id))
    events = parse_sse(response.content)
    citations = [payload for name, payload in events if name == "citation"]
    answer = "".join(payload["text"] for name, payload in events if name == "token")

    assert citations, "规划答案必须带真实证据"
    assert len(citations) <= MAX_PLANNING_CITATIONS
    for position, citation in enumerate(citations, start=1):
        assert set(citation) == set(CITATION_FIELDS)
        assert citation["citation_index"] == position
        assert citation["quote"]
        assert f"[{position}]" in answer

    with context.session_factory() as session:
        for citation in citations:
            chunk = session.get(DocumentChunk, citation["chunk_id"])
            assert chunk is not None
            assert chunk.doc_id == citation["doc_id"]
            assert chunk.text == citation["quote"]


def test_planning_never_calls_models_or_retrieval(client, upload_selection, monkeypatch) -> None:
    record_set_id, rule_set_id = upload_selection

    def _forbidden(*_args, **_kwargs):  # pragma: no cover - 命中即失败
        raise AssertionError("规划分支不得构造 ChatRuntime / ChatStreamRunner")

    # 路由模块在导入时绑定了这两个名字：替换它才真正证明走了规划分支。
    monkeypatch.setattr("app.api.chat.ChatRuntime", _forbidden)
    monkeypatch.setattr("app.api.chat.ChatStreamRunner", _forbidden)

    response = client.post(CHAT_URL, json=_planning_body(record_set_id, rule_set_id))
    assert response.status_code == 200, response.text
    assert parse_sse(response.content)[-1][0] == "done"


# ---------------------------------------------------------------------------
# 4. 事务：上传证据回填成功后提交、失败时回滚
# ---------------------------------------------------------------------------


def test_upload_evidence_backfill_is_committed(client, upload_selection, context) -> None:
    record_set_id, rule_set_id = upload_selection
    response = client.post(CHAT_URL, json=_planning_body(record_set_id, rule_set_id))
    assert response.status_code == 200, response.text

    with context.session_factory() as session:
        chunk_ids = session.execute(
            text(
                "SELECT source_chunk_id FROM course_records WHERE record_set_id = :id"
            ),
            {"id": record_set_id},
        ).scalars().all()
        assert chunk_ids, "上传记录集应有课程行"
        assert all(chunk_id for chunk_id in chunk_ids), "证据回填必须已提交"
        assert session.execute(
            text("SELECT COUNT(*) FROM document_chunks WHERE doc_id IN ("
                 "SELECT source_doc_id FROM academic_record_sets WHERE id = :id)"),
            {"id": record_set_id},
        ).scalar_one() > 0


def test_failed_planning_rolls_back_client_writes(client, upload_selection, context, monkeypatch) -> None:
    record_set_id, rule_set_id = upload_selection
    with context.session_factory() as session:
        document_id = session.execute(
            text(
                "SELECT source_doc_id FROM academic_record_sets WHERE id = :id"
            ),
            {"id": record_set_id},
        ).scalar_one()

    def _boom(session, *_args, **_kwargs):
        session.execute(
            text("UPDATE documents SET file_name = 'tampered' WHERE id = :id"),
            {"id": document_id},
        )
        session.flush()
        raise ApiError(ACADEMIC_EVIDENCE_UNAVAILABLE, details={"reason": "test"})

    monkeypatch.setattr(planning_module, "build_plan", _boom)
    with pytest.raises(ApiError):
        planning_frames(
            settings=context.settings,
            session_factory=context.session_factory,
            request_id="req-test",
            record_set_id=record_set_id,
            rule_set_id=rule_set_id,
        )

    with context.session_factory() as session:
        assert session.execute(
            text("SELECT file_name FROM documents WHERE id = :id"), {"id": document_id}
        ).scalar_one() != "tampered", "失败的计划必须回滚其写入"


# ---------------------------------------------------------------------------
# 5. 请求契约
# ---------------------------------------------------------------------------


def test_planning_requires_both_ids(client) -> None:
    response = client.post(
        CHAT_URL, json={"messages": [{"role": "user", "content": PLANNING_QUESTION}], "mode": "planning"}
    )
    _assert_error(response, "REQUEST_VALIDATION_ERROR")


def test_academic_selection_is_rejected_in_rag_mode(client) -> None:
    response = client.post(
        CHAT_URL,
        json={
            "messages": [{"role": "user", "content": "毕业总学分是多少？"}],
            "academic": {
                "record_set_id": "00000000-0000-0000-0000-000000000001",
                "rule_set_id": "00000000-0000-0000-0000-000000000002",
            },
        },
    )
    _assert_error(response, "REQUEST_VALIDATION_ERROR")


def test_unknown_ids_return_stable_academic_error(client, upload_selection) -> None:
    response = client.post(
        CHAT_URL,
        json=_planning_body(
            "00000000-0000-0000-0000-000000000001", upload_selection[1]
        ),
    )
    _assert_error(response, "ACADEMIC_RECORD_SET_NOT_FOUND")


# ---------------------------------------------------------------------------
# 6. 预算不足时的降级
# ---------------------------------------------------------------------------


def test_budget_shortage_degrades_instead_of_dropping_numbers(client, upload_selection, context) -> None:
    record_set_id, rule_set_id = upload_selection
    with context.session_factory() as session:
        from app.academic.planning import build_plan, rule_evidence_index
        from app.models import AcademicRecordSet, AcademicRuleSet

        result = build_plan(session, context.settings, record_set_id, rule_set_id)
        record_set = session.get(AcademicRecordSet, record_set_id)
        rule_set = session.get(AcademicRuleSet, rule_set_id)
        index = rule_evidence_index(session, rule_set)
        record_chunks = tuple(
            item.chunk_id for item in result.evidence if item.doc_id == record_set.source_doc_id
        )

        answer = build_planning_answer(
            result=result,
            rule_label=rule_set.display_name,
            record_label=record_set.display_name,
            rule_evidence=index,
            record_chunk_ids=record_chunks,
            budget=1,
        )
    assert answer.degraded is True
    assert "毕业要求" in answer.text
    assert "已获得" not in answer.text
    assert "学业规划" in answer.text
    assert "前往" in answer.text
    assert len(answer.chunk_ids) == 1


def _write_large_records_xlsx(tmp_path: Path, rows: int = 60) -> Path:
    """记录行数足以让「表头 + 全部记录切片」超出引用预算。"""

    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "课程记录"
    sheet.append(["序号", "课程代码", "课程名称", "学分", "课程类别", "状态", "学期"])
    for index in range(rows):
        if index < 30:
            status = "passed"
        elif index < 40:
            status = "in_progress"
        else:
            status = "failed"
        sheet.append(
            [
                str(index + 1),
                f"QM-CS{200 + index:03d}",
                f"专业课程{index + 1:02d}",
                4,
                "专业必修",
                status,
                "2025-2026-1",
            ]
        )
    path = tmp_path / "records-large.xlsx"
    workbook.save(str(path))
    return path


def test_large_record_set_degrades_to_required_credits_only(client, tmp_path) -> None:
    rule_set_id = _import(client, RULES_URL, _write_plan_xlsx(tmp_path))
    record_set_id = _import(client, RECORDS_URL, _write_large_records_xlsx(tmp_path))

    events = parse_sse(
        client.post(CHAT_URL, json=_planning_body(record_set_id, rule_set_id)).content
    )
    answer = "".join(payload["text"] for name, payload in events if name == "token")
    citations = [payload for name, payload in events if name == "citation"]
    done = events[-1][1]

    assert done["outcome"] == "answered"
    assert done["answer_source"] == "planning"
    assert 1 <= len(citations) <= MAX_PLANNING_CITATIONS
    assert "毕业要求" in answer, "降级后仍要给出毕业要求并注明依据"
    for forbidden in ("已获得", "在修 ", "剩余 ", "仍缺必修课"):
        assert forbidden not in answer, f"降级答案不得出现 {forbidden!r}"
    assert "前往" in answer and "学业规划" in answer, "降级后必须提示前往完整规划页"


# ---------------------------------------------------------------------------
# 7. 证据完整性：类别缺口必须同时引用规则与课程记录
# ---------------------------------------------------------------------------


def _synthetic_result(
    warnings: tuple[ConflictWarning, ...],
    *,
    missing: tuple[MissingRequiredCourse, ...] = (),
    category_gaps: tuple[CategoryGap, ...] | None = None,
) -> PlanningResult:
    return PlanningResult(
        required_credits=Decimal("20.0"),
        completed_credits=Decimal("4.0"),
        in_progress_credits=Decimal("6.0"),
        remaining_credits=Decimal("10.0"),
        missing_required_courses=missing,
        category_gaps=(
            (
                CategoryGap(
                    category="专业必修",
                    required_credits=Decimal("16.0"),
                    completed_credits=Decimal("4.0"),
                    in_progress_credits=Decimal("0.0"),
                    remaining_credits=Decimal("12.0"),
                ),
            )
            if category_gaps is None
            else category_gaps
        ),
        conflict_warnings=warnings,
        evidence=(),
    )


def test_category_gap_claim_cites_both_rule_and_record_chunks() -> None:
    index = RuleEvidenceIndex(
        header="rule-header",
        by_category={"专业必修": "rule-category"},
        by_course={},
    )
    answer = build_planning_answer(
        result=_synthetic_result(()),
        rule_label="方案A",
        record_label="记录A",
        rule_evidence=index,
        record_chunk_ids=("record-1", "record-2"),
    )

    line = next(item for item in answer.text.splitlines() if "类别「专业必修」" in item)
    positions = [int(value) for value in re.findall(r"\[(\d+)\]", line)]
    cited = {answer.chunk_ids[position - 1] for position in positions}
    assert cited == {"rule-category", "record-1", "record-2"}, (
        "类别缺口的数字同时依赖规则最低学分与课程记录，两类证据都必须引用"
    )


def test_each_conflict_warning_uses_its_own_label() -> None:
    warnings = (
        ConflictWarning(WARN_VERSION_CONFLICT, "存在两个版本", "warning", ("rule-a",)),
        ConflictWarning(WARN_TIME_CONFLICT, "两门课时间重叠", "warning", ("rule-b",)),
        ConflictWarning(WARN_CATEGORY_MISMATCH, "类别不一致", "warning", ("rule-c",)),
        ConflictWarning(WARN_RECORD_CONTRADICTION, "同时存在通过与未通过", "warning", ("record-a",)),
        ConflictWarning(WARN_COURSE_NOT_IN_RULE, "不在课程目录", "warning", ("rule-d",)),
        ConflictWarning(WARN_REQUIRED_COURSE_UNKNOWN, "缺少学分信息", "warning", ("rule-e",)),
    )
    answer = build_planning_answer(
        result=_synthetic_result(warnings),
        rule_label="方案A",
        record_label="记录A",
        rule_evidence=RuleEvidenceIndex(
            header="rule-header",
            by_category={"专业必修": "rule-category"},
            by_course={},
        ),
        record_chunk_ids=("record-1",),
    )

    assert "版本提醒" not in answer.text, "不得把不同含义的警告统称版本提醒"
    for label, message in (
        ("培养方案版本冲突", "存在两个版本"),
        ("上课时间冲突", "两门课时间重叠"),
        ("课程类别不一致", "类别不一致"),
        ("课程记录矛盾", "同时存在通过与未通过"),
        ("课程不在培养方案目录", "不在课程目录"),
        ("必修课信息缺失", "缺少学分信息"),
    ):
        assert f"- {label}：{message}" in answer.text


def test_category_gap_sse_citation_covers_rule_and_record_documents(
    client, upload_selection, context
) -> None:
    record_set_id, rule_set_id = upload_selection
    response = client.post(CHAT_URL, json=_planning_body(record_set_id, rule_set_id))
    events = parse_sse(response.content)
    answer = "".join(payload["text"] for name, payload in events if name == "token")
    citations = {
        payload["citation_index"]: payload for name, payload in events if name == "citation"
    }

    with context.session_factory() as session:
        record_doc_id = session.execute(
            text("SELECT source_doc_id FROM academic_record_sets WHERE id = :id"),
            {"id": record_set_id},
        ).scalar_one()
        rule_doc_id = session.execute(
            text("SELECT source_doc_id FROM academic_rule_sets WHERE id = :id"),
            {"id": rule_set_id},
        ).scalar_one()

    lines = [item for item in answer.splitlines() if item.startswith("- 类别「")]
    assert lines, "测试档案应至少有一个类别缺口"
    for line in lines:
        positions = [int(value) for value in re.findall(r"\[(\d+)\]", line)]
        doc_ids = {citations[position]["doc_id"] for position in positions}
        assert record_doc_id in doc_ids, "类别缺口必须引用课程记录证据"
        assert rule_doc_id in doc_ids, "类别缺口必须引用培养方案规则证据"


# ---------------------------------------------------------------------------
# 8. 缺失必修课：规则侧 + 记录侧证据，缺一不可；预算不足整条省略
# ---------------------------------------------------------------------------

_MISSING_COURSE = MissingRequiredCourse(
    course_code="QM-CS103",
    course_name="数据结构",
    credits=Decimal("4.0"),
    category="专业必修",
    evidence_chunk_ids=("rule-requirement",),
)

_MISSING_INDEX = RuleEvidenceIndex(
    header="rule-header",
    by_category={"专业必修": "rule-category"},
    by_course={"QM-CS103": "rule-course"},
)


def _cited_chunks(answer, keyword: str) -> set[str]:
    line = next(item for item in answer.text.splitlines() if keyword in item)
    positions = [int(value) for value in re.findall(r"\[(\d+)\]", line)]
    return {answer.chunk_ids[position - 1] for position in positions}


def test_missing_course_claim_cites_the_complete_record_set() -> None:
    """课程完全不在记录里：只有整套记录切片能证明"没修过"，不能抽一两条行切片。"""
    answer = build_planning_answer(
        result=_synthetic_result((), missing=(_MISSING_COURSE,), category_gaps=()),
        rule_label="方案A",
        record_label="记录A",
        rule_evidence=_MISSING_INDEX,
        record_chunk_ids=("record-1", "record-2"),
    )

    assert _cited_chunks(answer, "仍缺必修课") == {"rule-course", "record-1", "record-2"}
    assert answer.chunk_ids[:3] == ("rule-header", "record-1", "record-2")
    assert len(answer.chunk_ids) == 4, "整套记录切片 + 规则课程切片 + 表头"


def test_missing_course_claim_keeps_its_failed_row_inside_the_complete_set() -> None:
    """仅有未通过记录：整套记录切片里自然包含这条未通过行，不单独抽它当证据。"""
    answer = build_planning_answer(
        result=_synthetic_result((), missing=(_MISSING_COURSE,), category_gaps=()),
        rule_label="方案A",
        record_label="记录A",
        rule_evidence=_MISSING_INDEX,
        record_chunk_ids=("record-failed-103", "record-2"),
    )

    cited = _cited_chunks(answer, "仍缺必修课")
    assert cited == {"rule-course", "record-failed-103", "record-2"}
    assert len(cited) == 3, "记录侧必须是整套切片，不能只留未通过那一行"


def test_duplicate_failed_and_passed_rows_are_both_cited() -> None:
    """同一课程同时有未通过与已通过记录：整套记录切片同时覆盖两条，交给读者核对。"""
    answer = build_planning_answer(
        result=_synthetic_result((), missing=(_MISSING_COURSE,), category_gaps=()),
        rule_label="方案A",
        record_label="记录A",
        rule_evidence=_MISSING_INDEX,
        record_chunk_ids=("record-failed-103", "record-passed-103"),
    )

    assert _cited_chunks(answer, "仍缺必修课") == {
        "rule-course",
        "record-failed-103",
        "record-passed-103",
    }


def test_missing_course_without_record_evidence_is_omitted() -> None:
    from app.chat.planning_answer import _claim_lines

    claims = _claim_lines(
        _synthetic_result((), missing=(_MISSING_COURSE,), category_gaps=()),
        _MISSING_INDEX,
        (),
    )
    assert claims == [], "记录侧证据缺失时不得输出任何「仍缺」结论"


def test_missing_course_without_rule_evidence_is_omitted() -> None:
    from app.chat.planning_answer import _claim_lines

    course_without_rule_evidence = MissingRequiredCourse(
        course_code="QM-CS999",
        course_name="未知课程",
        credits=Decimal("0.0"),
        category="专业必修",
        evidence_chunk_ids=(),
    )
    claims = _claim_lines(
        _synthetic_result((), missing=(course_without_rule_evidence,), category_gaps=()),
        RuleEvidenceIndex(header="rule-header", by_category={}, by_course={}),
        ("record-1",),
    )
    assert claims == [], "规则侧证据缺失时不得输出任何「仍缺」结论"


def test_missing_course_claim_is_dropped_whole_when_budget_runs_out() -> None:
    answer = build_planning_answer(
        result=_synthetic_result((), missing=(_MISSING_COURSE,), category_gaps=()),
        rule_label="方案A",
        record_label="记录A",
        rule_evidence=_MISSING_INDEX,
        record_chunk_ids=("record-1", "record-2"),
        budget=3,
    )

    # 四数字恰好吃满 3 条（表头 + 两条记录切片），缺失课还要再加 1 条规则切片 → 超预算。
    assert "仍缺必修课" not in answer.text
    assert "QM-CS103" not in answer.text, "不得留下只有一半证据的结论"
    assert len(answer.chunk_ids) == 3
    assert answer.degraded is False


def test_missing_course_sse_line_cites_rule_and_record_documents(
    client, upload_selection, context
) -> None:
    record_set_id, rule_set_id = upload_selection
    response = client.post(CHAT_URL, json=_planning_body(record_set_id, rule_set_id))
    events = parse_sse(response.content)
    answer = "".join(payload["text"] for name, payload in events if name == "token")
    citations = {
        payload["citation_index"]: payload for name, payload in events if name == "citation"
    }

    with context.session_factory() as session:
        record_doc_id = session.execute(
            text("SELECT source_doc_id FROM academic_record_sets WHERE id = :id"),
            {"id": record_set_id},
        ).scalar_one()
        rule_doc_id = session.execute(
            text("SELECT source_doc_id FROM academic_rule_sets WHERE id = :id"),
            {"id": rule_set_id},
        ).scalar_one()

    lines = [item for item in answer.splitlines() if item.startswith("- 仍缺必修课")]
    assert lines, "测试档案应有未修完的必修课"
    for line in lines:
        positions = [int(value) for value in re.findall(r"\[(\d+)\]", line)]
        doc_ids = {citations[position]["doc_id"] for position in positions}
        assert record_doc_id in doc_ids, "「仍缺」必须引用课程记录证据"
        assert rule_doc_id in doc_ids, "「仍缺」必须引用培养方案规则证据"


def _write_duplicate_records_xlsx(tmp_path: Path) -> Path:
    """同一门必修课同时存在未通过与已通过记录。"""

    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "课程记录"
    sheet.append(["序号", "课程代码", "课程名称", "学分", "课程类别", "状态", "学期"])
    sheet.append(["1", "QM-CS101", "程序设计基础", 4, "专业必修", "passed", "2025-2026-1"])
    sheet.append(
        ["2", "QM-CS102", "高等数学（一）", 6, "公共必修", "in_progress", "2025-2026-2"]
    )
    sheet.append(["3", "QM-CS103", "数据结构", 4, "专业必修", "failed", "2025-2026-1"])
    sheet.append(["4", "QM-CS103", "数据结构", 4, "专业必修", "passed", "2025-2026-2"])
    path = tmp_path / "records-duplicate.xlsx"
    workbook.save(str(path))
    return path


def test_duplicate_failed_and_passed_rows_are_not_reported_missing(
    client, tmp_path
) -> None:
    rule_set_id = _import(client, RULES_URL, _write_plan_xlsx(tmp_path))
    record_set_id = _import(client, RECORDS_URL, _write_duplicate_records_xlsx(tmp_path))

    plan = client.post(
        PLAN_URL, json={"record_set_id": record_set_id, "rule_set_id": rule_set_id}
    ).json()
    codes = [item["course_code"] for item in plan["missing_required_courses"]]
    assert "QM-CS103" not in codes, "通过优先：存在通过记录就不算缺失"

    events = parse_sse(
        client.post(CHAT_URL, json=_planning_body(record_set_id, rule_set_id)).content
    )
    answer = "".join(payload["text"] for name, payload in events if name == "token")
    assert not [
        line
        for line in answer.splitlines()
        if line.startswith("- 仍缺必修课") and "QM-CS103" in line
    ], "同一课程已有通过记录时，不得输出「仍缺」结论"
    assert "课程记录矛盾" in answer, "引擎必须把同一课程的通过/未通过冲突作为提醒列出"


def test_answer_markers_agree_with_citation_frames(client, upload_selection) -> None:
    record_set_id, rule_set_id = upload_selection
    response = client.post(CHAT_URL, json=_planning_body(record_set_id, rule_set_id))
    events = parse_sse(response.content)
    answer = "".join(payload["text"] for name, payload in events if name == "token")
    citations = [payload for name, payload in events if name == "citation"]

    positions = [int(value) for value in re.findall(r"\[(\d+)\]", answer)]
    cited = {int(item["citation_index"]) for item in citations}
    assert cited == set(range(1, len(citations) + 1))
    assert set(positions) == cited, "正文标记与 citation 帧必须一一对应，不能有孤立标记"
