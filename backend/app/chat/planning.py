"""聊天页「计算学分缺口」的确定性执行入口（PRODUCT_SPEC 6.3 / 7.2）。

这条路径与 RAG 完全独立：不读 Provider 配置、不调用 LLM / Embedding / Reranker、
不做向量或 FTS 检索，只调用 :func:`app.academic.planning.build_plan`。

事务边界（刻意设计）：

- 计算、证据索引、引用与模板渲染都在**同一个短 Session** 内完成；
- ``session_scope`` 正常退出即提交（上传资料可能在这里幂等回填证据切片），
  一旦抛错立即回滚；
- **提交之后**才构造 SSE 帧，流期间不持有任何 Session；
- 客户端在计算期间断开时，Python 线程无法被打断：``run_in_threadpool`` 会等线程
  自然结束，因此保证的是「原子 + 幂等」而不是「一定没有写入」——最坏情况是一次
  幂等回填已提交但无人消费；并发首次回填撞主键时与 ``/api/academic/plan`` 行为一致
  （回滚并返回错误），重试一次即可收敛，本实现不做自动重试。
"""

from __future__ import annotations

from collections.abc import Callable

from sqlalchemy.orm import Session

from app import constants
from app.academic.planning import build_plan, rule_evidence_index
from app.chat.planning_answer import ANSWER_SOURCE_PLANNING, build_planning_answer
from app.chat.sse import (
    CITATION_EVENT,
    DONE_EVENT,
    TOKEN_EVENT,
    encode_event,
    iter_answer_tokens,
)
from app.config import Settings
from app.core.errors import ACADEMIC_EVIDENCE_UNAVAILABLE, ApiError
from app.db import session_scope
from app.models import AcademicRecordSet, AcademicRuleSet, Document, DocumentChunk

SessionFactory = Callable[[], Session]


def _chunk_citation(session: Session, position: int, chunk_id: str) -> dict[str, object]:
    """按 ``CITATION_FIELDS`` 组装一条引用；字段全部来自真实 chunk 与其所属文档。"""

    chunk = session.get(DocumentChunk, chunk_id)
    if chunk is None:  # pragma: no cover - build_plan 已校验证据存在
        raise ApiError(ACADEMIC_EVIDENCE_UNAVAILABLE, details={"reason": "chunk_missing"})
    document = session.get(Document, chunk.doc_id)
    if document is None:  # pragma: no cover - 外键保证存在
        raise ApiError(ACADEMIC_EVIDENCE_UNAVAILABLE, details={"reason": "document_missing"})
    locator = dict(chunk.locator or {})
    citation = dict(chunk.citation or {})
    return {
        "citation_index": position,
        "chunk_id": chunk.id,
        "doc_id": document.id,
        "file_name": str(citation.get("file_name") or document.file_name),
        "document_version": citation.get("document_version") or document.document_version,
        "effective_from": citation.get("effective_from") or document.effective_from,
        "dataset_version": document.dataset_version,
        "page_number": locator.get("page_number"),
        "sheet_name": locator.get("sheet_name"),
        "row_start": locator.get("row_start"),
        "row_end": locator.get("row_end"),
        "section_title": locator.get("section_title"),
        # quote 必须是被引用 chunk 的真实文本，不得拼接或改写
        "quote": chunk.text,
    }


def _answer_and_citations(
    session: Session,
    *,
    settings: Settings,
    record_set_id: str,
    rule_set_id: str,
) -> tuple[str, list[dict[str, object]], bool]:
    """在调用方提供的事务内完成计算与渲染，返回 (正文, 引用, 是否降级)。"""

    result = build_plan(session, settings, record_set_id, rule_set_id)
    record_set = session.get(AcademicRecordSet, record_set_id)
    rule_set = session.get(AcademicRuleSet, rule_set_id)
    if record_set is None or rule_set is None:  # pragma: no cover - build_plan 已校验
        raise ApiError(ACADEMIC_EVIDENCE_UNAVAILABLE, details={"reason": "selection_missing"})

    index = rule_evidence_index(session, rule_set)
    # 只取"该课程记录文档"参与本次计算的切片；规则/课表的证据由各自 claim 携带。
    # 这些切片覆盖该记录集的**全部**课程行（build_plan 逐行注册），因此「仍缺必修课」
    # 用它证明"完整记录里没有任何通过记录"，而不是抽一条未通过行。
    record_chunk_ids = tuple(
        item.chunk_id for item in result.evidence if item.doc_id == record_set.source_doc_id
    )
    answer = build_planning_answer(
        result=result,
        rule_label=rule_set.display_name or rule_set.rule_version or "培养方案",
        record_label=record_set.display_name or "已选课程记录",
        rule_evidence=index,
        record_chunk_ids=record_chunk_ids,
    )
    citations = [
        _chunk_citation(session, position, chunk_id)
        for position, chunk_id in enumerate(answer.chunk_ids, start=1)
    ]
    return answer.text, citations, answer.degraded


def planning_frames(
    *,
    settings: Settings,
    session_factory: SessionFactory,
    request_id: str,
    record_set_id: str,
    rule_set_id: str,
) -> list[bytes]:
    """执行一次规划计算并返回完整 SSE 帧（提交后生成，流期间无 Session）。"""

    with session_scope(session_factory) as session:
        text, citations, _degraded = _answer_and_citations(
            session,
            settings=settings,
            record_set_id=record_set_id,
            rule_set_id=rule_set_id,
        )

    frames: list[bytes] = [encode_event(CITATION_EVENT, payload) for payload in citations]
    frames.extend(encode_event(TOKEN_EVENT, {"text": token}) for token in iter_answer_tokens(text))
    frames.append(
        encode_event(
            DONE_EVENT,
            {
                "request_id": request_id,
                "outcome": constants.CHAT_OUTCOME_ANSWERED,
                "reason_code": None,
                "citation_count": len(citations),
                "answer_source": ANSWER_SOURCE_PLANNING,
            },
        )
    )
    return frames


__all__ = ["planning_frames"]
