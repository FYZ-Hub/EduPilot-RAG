"""课程记录切片的安全身份前缀（阶段 9B 质量改进）。

背景（9B 正式 run 20261006-152530 的失败诊断）：

- 课程记录类文档以「表格行」为单位切片，切片正文只有课程代码/名称/学分等字段，
  **不包含这份记录属于谁**。当知识库同时存在多份同构记录（如两份不同学生的成绩单），
  模型无法判断某一行属于哪一份记录：要么错误引用另一份记录，要么因无法确认归属而拒答。
- 修复方式是在**切片正文**开头加一行「记录归属」标签。标签只允许来自
  **已经脱敏的化名**（匿名学生A、示例学生1 等）；未匹配的标题文本（包括真实姓名）
  不会被复制进前缀。正文内容本身保持原样。

隐私核对（PRODUCT_SPEC §9 的落地约束）：

1. 只有与本模块 ``PSEUDONYM_PATTERNS`` 完全匹配的标签才会被采用；``张三.pdf`` 这类
   真实姓名文件不会产生任何前缀，行为与改动前完全一致。
2. 标签来源仅为文档标题或文件名，不读取表格内容、不读取任何用户身份字段。
3. 前缀只包含「记录归属 + 化名 + 固定说明」，不含学号、身份证号、联系方式、路径。
4. 该模块是**纯函数**，不做 I/O、不访问数据库、不依赖时间或随机数；同一输入必定得到
   同一输出，因此不影响 chunk_id（chunk_id 不包含正文文本）。
5. 切片正文是否包含姓名只取决于用户上传的原始文件内容：本模块不读取表格内容、
   不推断身份、不改写正文，也不会把未匹配的标题复制进正文。
"""

from __future__ import annotations

import re

# 只接受这些前缀开头的化名；捕获 1~2 个 ASCII 字母/数字或中文序号。
_SUFFIX = r"([0-9A-Za-z]{1,2}|[一二三四五六七八九十甲乙丙丁戊]{1,2})"
PSEUDONYM_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"匿名学生\s*" + _SUFFIX),
    re.compile(r"匿名同学\s*" + _SUFFIX),
    re.compile(r"示例学生\s*" + _SUFFIX),
    re.compile(r"测试学生\s*" + _SUFFIX),
    re.compile(r"模拟学生\s*" + _SUFFIX),
)

# 允许携带身份标签的文档类别（与 demo/manifest.json 的 doc_category 一致）。
RECORD_DOC_CATEGORY = "course_records"

IDENTITY_PREFIX_TEMPLATE = "记录归属：{label}（课程与成绩记录）"


def safe_record_label(source: str | None) -> str | None:
    """从标题/文件名中提取**已脱敏**的记录归属标签；没有则返回 ``None``。

    只接受 ``匿名学生A`` 这类化名；真实姓名（如 ``张三``）不会匹配，
    因此不会出现在任何切片正文或外发提示词中。
    """
    if not source:
        return None
    text = str(source)
    for pattern in PSEUDONYM_PATTERNS:
        match = pattern.search(text)
        if match is None:
            continue
        prefix = match.group(0)[: match.start(1) - match.start(0)]
        label = f"{prefix.strip()}{match.group(1)}"
        # 化名总长度受控，防止把后面的说明文字一并吞进来
        return label if len(label) <= 12 else None
    return None


def with_record_identity(text: str, label: str | None) -> str:
    """在切片正文前加一行记录归属标签；``label`` 为空时原样返回。"""
    if not label or not text:
        return text
    prefix = IDENTITY_PREFIX_TEMPLATE.format(label=label)
    if text.startswith(prefix):
        return text
    return f"{prefix}\n{text}"


__all__ = [
    "IDENTITY_PREFIX_TEMPLATE",
    "PSEUDONYM_PATTERNS",
    "RECORD_DOC_CATEGORY",
    "safe_record_label",
    "with_record_identity",
]
