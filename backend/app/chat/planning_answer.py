"""聊天页「计算学分缺口」的确定性答案渲染与引用预算（PRODUCT_SPEC 6.3）。

约束（全部由本模块与 :mod:`app.chat.planning` 共同保证）：

- 数字**只**来自 ``build_plan`` 返回的 :class:`PlanningResult`，本模块不做任何
  学分运算，也不调用模型；
- 每一条保留的事实都必须携带至少一个真实证据 chunk，模板里的 ``[n]`` 标记由
  证据出现顺序生成，引用列表与标记**逐项对应**；
- 「仍缺必修课」必须同时有规则侧（课程要求）与记录侧（尚未完成）证据，且记录侧
  一律引用整套记录切片：只引该课程某条未通过行，无法证明完整记录里不存在通过记录；
  任一侧缺失就整条省略；
- 引用总数受 :data:`MAX_PLANNING_CITATIONS` 限制：按固定顺序取前缀，放不下就
  **停止**（跳过会让后面的缺口凭空出现），绝不"抽几条记录"充当总学分的证据；
- 四个核心数字的证据超出预算时，降级为只陈述"毕业要求"并指向学业规划页，
  而不是让常见档案直接报错。
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from app.academic.planning import RuleEvidenceIndex
from app.academic.types import (
    WARN_CATEGORY_MISMATCH,
    WARN_COURSE_NOT_IN_RULE,
    WARN_RECORD_CONTRADICTION,
    WARN_REQUIRED_COURSE_UNKNOWN,
    WARN_TIME_CONFLICT,
    WARN_VERSION_CONFLICT,
    PlanningResult,
    credit_text,
)

# 单条回答允许携带的证据上限：与检索路径的 10 条上下文同量级，保证证据面板可读。
MAX_PLANNING_CITATIONS = 10

# 写入 ``done.answer_source``，前端据此显示「规则引擎计算」徽标。
ANSWER_SOURCE_PLANNING = "planning"

_FOOTER = (
    "以上数字由确定性规则引擎依据所选培养方案与课程记录计算，未经大模型推算；"
    "完整计算过程与全部证据见「学业规划」页面。"
)

_DEGRADED_TAIL = (
    "该课程记录的课程条目较多，已修、在修与剩余学分无法在单条回答的引用预算内"
    "逐项给出依据；请前往「学业规划」页面查看完整计算结果与证据。"
)

# 每种 ``ConflictWarning.code`` 都有自己的含义，不能用同一个"版本提醒"统称。
_WARNING_LABELS = {
    WARN_VERSION_CONFLICT: "培养方案版本冲突",
    WARN_TIME_CONFLICT: "上课时间冲突",
    WARN_CATEGORY_MISMATCH: "课程类别不一致",
    WARN_RECORD_CONTRADICTION: "课程记录矛盾",
    WARN_COURSE_NOT_IN_RULE: "课程不在培养方案目录",
    WARN_REQUIRED_COURSE_UNKNOWN: "必修课信息缺失",
}
_WARNING_LABEL_FALLBACK = "需要确认的提醒"


@dataclass(frozen=True)
class PlanningAnswer:
    """一段已渲染好的规划答案，以及"引用序号 → chunk"的稳定映射。"""

    text: str
    chunk_ids: tuple[str, ...]
    degraded: bool

    @property
    def citation_count(self) -> int:
        return len(self.chunk_ids)


@dataclass(frozen=True)
class _Claim:
    text: str
    chunk_ids: tuple[str, ...]


def _label(value: str | None, fallback: str) -> str:
    text = (value or "").strip()
    return text or fallback


def _credits(value: Decimal) -> str:
    return credit_text(value)


def _claim_lines(
    result: PlanningResult,
    index: RuleEvidenceIndex,
    record_chunk_ids: tuple[str, ...],
) -> list[_Claim]:
    """按固定顺序构造候选事实：数值提醒 → 类别缺口 → 缺失必修课。

    缺少证据的事实**直接丢弃**（宁可少说，也不说没有依据的话）：

    - 类别缺口的数字同时依赖培养方案的类别最低学分与课程记录中的已修/在修学分，
      两类证据必须同时引用；
    - 「仍缺必修课」同时依赖规则侧的课程要求与记录侧「尚未完成」的证据，且记录侧
      **一律引用整套记录切片**：引擎的规则是"通过优先于未通过"，所以"仍缺"等价于
      完整记录里没有任何一条通过记录；只引该课程自己的某条未通过行，无法证明别处
      不存在通过记录，属于抽样冒充完整依据。
    """

    claims: list[_Claim] = []
    for warning in result.conflict_warnings:
        chunk_ids = tuple(dict.fromkeys(warning.evidence_chunk_ids))
        if chunk_ids:
            label = _WARNING_LABELS.get(warning.code, _WARNING_LABEL_FALLBACK)
            claims.append(_Claim(f"- {label}：{warning.message}", chunk_ids))
    for gap in result.category_gaps:
        chunk_id = index.by_category.get(gap.category)
        if not chunk_id:
            continue
        # 规则侧（类别最低学分）+ 记录侧（参与聚合的课程记录切片），缺一不可。
        chunk_ids = tuple(dict.fromkeys((chunk_id, *record_chunk_ids)))
        claims.append(
            _Claim(
                (
                    f"- 类别「{gap.category}」还差 {_credits(gap.remaining_credits)} 学分"
                    f"（要求 {_credits(gap.required_credits)}，"
                    f"已获得 {_credits(gap.completed_credits)}，"
                    f"在修 {_credits(gap.in_progress_credits)}）。"
                ),
                chunk_ids,
            )
        )
    for course in result.missing_required_courses:
        rule_chunk_id = index.by_course.get(course.course_code)
        if rule_chunk_id is None and course.evidence_chunk_ids:
            # 引擎已为缺失课程准备规则侧证据（课程行 / 类别行 / 表头），都是规则文档切片。
            rule_chunk_id = course.evidence_chunk_ids[0]
        if rule_chunk_id is None or not record_chunk_ids:
            # 规则侧或记录侧证据不完整：整条结论不输出，绝不给"仍缺"配半套证据。
            continue
        # 记录侧复用已取得的整套记录切片（含该课程自己的行），不抽取单条行切片。
        chunk_ids = tuple(dict.fromkeys((rule_chunk_id, *record_chunk_ids)))
        claims.append(
            _Claim(
                (
                    f"- 仍缺必修课：{course.course_name}（{course.course_code}，"
                    f"{_credits(course.credits)} 学分）。"
                ),
                chunk_ids,
            )
        )
    return claims


def _select(claims: list[_Claim], budget: int) -> tuple[list[_Claim], set[str]]:
    """按顺序取前缀；任何一条放不下就停止，保证裁剪点之后不再出现数字。"""

    selected: list[_Claim] = []
    seen: set[str] = set()
    for claim in claims:
        chunk_ids = tuple(dict.fromkeys(claim.chunk_ids))
        if len(seen | set(chunk_ids)) > budget:
            break
        seen |= set(chunk_ids)
        selected.append(_Claim(claim.text, chunk_ids))
    return selected, seen


def _render(claims: list[_Claim]) -> tuple[str, tuple[str, ...]]:
    order: list[str] = []
    for claim in claims:
        for chunk_id in claim.chunk_ids:
            if chunk_id not in order:
                order.append(chunk_id)
    position = {chunk_id: index for index, chunk_id in enumerate(order, start=1)}
    lines: list[str] = []
    for claim in claims:
        markers = "".join(f"[{position[chunk_id]}]" for chunk_id in claim.chunk_ids)
        lines.append(f"{claim.text}{markers}")
    return "\n".join(lines), tuple(order)


def build_planning_answer(
    *,
    result: PlanningResult,
    rule_label: str,
    record_label: str,
    rule_evidence: RuleEvidenceIndex,
    record_chunk_ids: tuple[str, ...],
    budget: int = MAX_PLANNING_CITATIONS,
) -> PlanningAnswer:
    """把 ``PlanningResult`` 渲染成带引用的中文答案（不调用任何模型）。"""

    head = (
        f"【规则引擎计算】培养方案「{_label(rule_label, '所选培养方案')}」，"
        f"课程记录「{_label(record_label, '所选课程记录')}」："
        f"毕业要求 {_credits(result.required_credits)} 学分，"
        f"已获得 {_credits(result.completed_credits)} 学分，"
        f"在修 {_credits(result.in_progress_credits)} 学分，"
        f"剩余 {_credits(result.remaining_credits)} 学分。"
    )
    # 总学分的证据 = 培养方案表头 + 实际参与计算的课程记录切片（去重，保持稳定顺序）。
    headline_ids = tuple(dict.fromkeys((rule_evidence.header, *record_chunk_ids)))
    if not record_chunk_ids or len(headline_ids) > budget:
        # 四数字无法在预算内可靠展示：只说"毕业要求"，并给出明确去向。
        required_only = _Claim(
            (
                f"【规则引擎计算】培养方案「{_label(rule_label, '所选培养方案')}」，"
                f"课程记录「{_label(record_label, '所选课程记录')}」："
                f"毕业要求 {_credits(result.required_credits)} 学分。"
            ),
            (rule_evidence.header,),
        )
        text, order = _render([required_only])
        return PlanningAnswer(
            text=f"{text}\n{_DEGRADED_TAIL}",
            chunk_ids=order,
            degraded=True,
        )

    headline = _Claim(head, headline_ids)
    claims = [headline, *_claim_lines(result, rule_evidence, record_chunk_ids)]
    selected, _ = _select(claims, budget)
    text, order = _render(selected)
    return PlanningAnswer(text=f"{text}\n{_FOOTER}", chunk_ids=order, degraded=False)


__all__ = [
    "ANSWER_SOURCE_PLANNING",
    "MAX_PLANNING_CITATIONS",
    "PlanningAnswer",
    "build_planning_answer",
]
