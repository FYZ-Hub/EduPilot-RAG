"""课程记录「安全身份前缀」的离线测试（9B 质量改进）。

覆盖三件事：
1. 只有已脱敏化名才会被识别，真实姓名绝不进入切片正文；
2. 前缀写入是幂等的，且不影响 chunk_id（chunk_id 不包含正文）；
3. 只有 ``course_records`` 类别、且标题/文件名带化名时才会加前缀。
"""

from __future__ import annotations

import pytest

from app.documents.chunking import ChunkSourceBlock, chunk_blocks
from app.documents.identity import (
    IDENTITY_PREFIX_TEMPLATE,
    safe_record_label,
    with_record_identity,
)
from app.documents.service import build_chunk_records
from app.models import Document

RECORD_DOC = "course_records"


def _document(
    *, doc_category: str = RECORD_DOC, file_name: str = "记录.xlsx"
) -> Document:
    return Document(
        id=7,
        source_type="demo",
        source_key="demo:record-a",
        file_name=file_name,
        file_type="xlsx",
        mime_type=(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
        sha256="a" * 64,
        doc_category=doc_category,
        status="ready",
    )


def _drafts():
    return chunk_blocks(
        [
            ChunkSourceBlock(
                block_index=0,
                text="QM-CS201 数据结构 4.0 学分 90 分。",
                block_type="paragraph",
                page_number=1,
                section_title="课程记录",
            )
        ],
        target_chars=550,
        overlap_chars=100,
    )


def _records(document: Document, title: str | None) -> list[dict]:
    return build_chunk_records(
        document,
        _drafts(),
        parser_version="1.0.0",
        chunker_version="1.0.0",
        chunker_fingerprint="f" * 64,
        title=title,
    )


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        ("启明大学匿名课程及成绩记录（匿名学生A，模拟）", "匿名学生A"),
        ("匿名学生 B 成绩单.xlsx", "匿名学生B"),
        ("匿名同学2.xlsx", "匿名同学2"),
        ("示例学生1-课程记录.xlsx", "示例学生1"),
        ("记录-模拟学生甲.xlsx", "模拟学生甲"),
    ],
)
def test_safe_label_accepts_only_allowlisted_pseudonyms(
    source: str, expected: str
) -> None:
    assert safe_record_label(source) == expected


@pytest.mark.parametrize(
    "source",
    ["张三的课程记录.xlsx", "李四成绩记录.xlsx", "成绩记录.xlsx", "匿名文件.xlsx", "", None],
)
def test_safe_label_rejects_real_names_and_non_pseudonyms(source) -> None:
    assert safe_record_label(source) is None


def test_identity_prefix_is_idempotent() -> None:
    once = with_record_identity("QM-CS201 数据结构", "匿名学生A")
    assert once == IDENTITY_PREFIX_TEMPLATE.format(label="匿名学生A") + "\nQM-CS201 数据结构"
    assert with_record_identity(once, "匿名学生A") == once
    assert with_record_identity("QM-CS201 数据结构", None) == "QM-CS201 数据结构"


def test_course_records_chunks_carry_identity_without_changing_ids() -> None:
    document = _document()
    plain = _records(document, None)
    labelled = _records(document, "启明大学匿名课程及成绩记录（匿名学生A，模拟）")

    assert all(record["text"].startswith("记录归属：匿名学生A") for record in labelled)
    assert "记录归属" not in plain[0]["text"]
    # 身份前缀只改正文，不改 chunk_id（否则重导入会产生新切片）
    assert [record["id"] for record in labelled] == [record["id"] for record in plain]


def test_non_record_documents_are_untouched() -> None:
    document = _document(doc_category="degree_plan", file_name="培养方案.pdf")
    records = _records(document, "匿名学生A 相关说明")
    assert "记录归属" not in records[0]["text"]


def test_real_name_record_document_is_never_prefixed() -> None:
    document = _document(file_name="张三-课程记录.xlsx")
    records = _records(document, "张三-课程记录")
    assert "记录归属" not in records[0]["text"]
    assert "张三" not in records[0]["text"]
