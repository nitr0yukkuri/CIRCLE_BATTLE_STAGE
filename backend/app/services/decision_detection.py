"""Conservatively recognize explicit decisions in team messages.

This runs locally on message writes and never sends chat to an AI provider.
"""

import re

_NON_ASSERTION = re.compile(
    r"[?？]|(?:です|ます|でした|ました|でしょう|だろう|なの|なのです)か(?:[。！!\s]|$)"
    r"|(?:決定|確定)(?:していない|してません|していません|しない|しません|しなかった|"
    r"できない|できません|ではない|じゃない|ではありません|じゃありません|"
    r"するなら|したら|すれば|したい|する予定|かどうか|したか|するか|とは限らない)"
    r"|(?:未決定|未確定|仮決定|仮確定|決定候補|確定候補|決定事項ではない)"
    r"|(?:かな|だろうか|でしょうか)(?:[。！!\s]|$)"
    r"|(?:する|した|使う|いい|よい|良い|なの|なのです)か[。！!\s]*$"
    r"|(?:検討中|保留中|未定|決まっていない|決まっていません|予定|したい)"
    r"(?:です|だ)?[。！!\s]*$"
    r"|(?:かもしれない|わけではない|わけじゃない)[。！!\s]*$"
)
_PREFIX = re.compile(r"^(?:決定事項|確定事項|決定|確定)\s*[：:]\s*(\S[\s\S]*)$")
_ASSERTION = re.compile(
    r"^(.+?(?:を|に|で|と|が|は))\s*(?:決定|確定)(?:しました|します|したことになりました|した|です)?[。！!\s]*$"
)


def detect_decision(message: str) -> tuple[str, str] | None:
    """Return a title and original statement only for an explicit assertion.

    Questions, tentative language and negation are left for people to resolve.
    A message creates at most one record, preserving the original wording.
    """
    text = message.strip()
    if not text or _NON_ASSERTION.search(text) or re.match(r"^(?:もし|仮に|例えば|例として)", text):
        return None
    match = _PREFIX.fullmatch(text)
    if match:
        title = match.group(1).strip()
    else:
        # Match a complete sentence, avoiding quoted examples or discussion
        # about the word itself. Multiple sentences are evaluated separately.
        sentences = re.split(r"(?<=[。！!])\s*|[\r\n]+", text)
        match = next((_ASSERTION.fullmatch(part.strip()) for part in sentences
                      if _ASSERTION.fullmatch(part.strip())), None)
        if not match:
            return None
        title = match.group(0).strip().rstrip("。！!")
    if not title or not title.strip("。！! "):
        return None
    return title[:160], text[:5000]
