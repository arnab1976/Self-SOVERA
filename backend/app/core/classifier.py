"""Sensitivity classifier.

Rule-based recognisers for Indian BFSI identifiers. In production, plug in Microsoft
Presidio by implementing `Detector` (see PresidioDetector stub) - the contract is the same:
return entity TYPES and the minimum sensitivity level they imply. Values are never returned
to callers or logged.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field

from app.core.levels import Level


@dataclass(frozen=True)
class Recogniser:
    entity: str
    pattern: re.Pattern
    level: Level
    validator: callable | None = None


def _luhn(digits: str) -> bool:
    d = [int(c) for c in re.sub(r"\D", "", digits)]
    if len(d) < 13:
        return False
    s = 0
    for i, n in enumerate(reversed(d)):
        if i % 2:
            n *= 2
            if n > 9:
                n -= 9
        s += n
    return s % 10 == 0


RECOGNISERS: list[Recogniser] = [
    Recogniser("IN_PAN", re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b"), Level.RESTRICTED),
    Recogniser("IN_AADHAAR", re.compile(r"\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b"), Level.RESTRICTED),
    Recogniser("CARD_NUMBER", re.compile(r"\b(?:\d{4}[ -]?){3}\d{4}\b"), Level.RESTRICTED, _luhn),
    Recogniser("BANK_ACCOUNT", re.compile(r"\b(?:a/c|acct|account)\s*(?:no\.?|number)?\s*[:#]?\s*\d{9,18}\b", re.I), Level.RESTRICTED),
    Recogniser("IN_IFSC", re.compile(r"\b[A-Z]{4}0[A-Z0-9]{6}\b"), Level.CONFIDENTIAL),
    Recogniser("EMAIL", re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.]+\b"), Level.CONFIDENTIAL),
    Recogniser("PHONE_IN", re.compile(r"(?<!\d)(?:\+91[ -]?)?[6-9]\d{9}(?!\d)"), Level.CONFIDENTIAL),
]


@dataclass
class Classification:
    entities: list[str] = field(default_factory=list)
    detected_level: Level | None = None


class Detector:
    def detect(self, text: str) -> Classification:  # pragma: no cover - interface
        raise NotImplementedError


class RegexDetector(Detector):
    def __init__(self, recognisers: list[Recogniser] | None = None):
        self.recognisers = recognisers or RECOGNISERS

    def detect(self, text: str) -> Classification:
        out = Classification()
        for r in self.recognisers:
            for m in r.pattern.finditer(text):
                if r.validator and not r.validator(m.group(0)):
                    continue
                if r.entity not in out.entities:
                    out.entities.append(r.entity)
                if out.detected_level is None or r.level > out.detected_level:
                    out.detected_level = r.level
                break
        return out


class PresidioDetector(Detector):  # pragma: no cover - optional integration
    """Wire Presidio here: AnalyzerEngine + the same India recognisers as PatternRecognizers."""

    def __init__(self):
        raise NotImplementedError("Install presidio-analyzer and implement detect()")


_detector: Detector = RegexDetector()


def get_detector() -> Detector:
    return _detector


def messages_text(messages: list[dict]) -> str:
    parts = []
    for m in messages:
        c = m.get("content", "")
        if isinstance(c, list):  # OpenAI content parts
            parts.extend(p.get("text", "") for p in c if isinstance(p, dict))
        else:
            parts.append(str(c))
    return "\n".join(parts)


def redact(text: str) -> str:
    for r in RECOGNISERS:
        text = r.pattern.sub(f"<{r.entity}>", text)
    return text


def stored_prompt(text: str, level: Level) -> str:
    if level == Level.RESTRICTED:
        return "sha256:" + hashlib.sha256(text.encode()).hexdigest()
    if level >= Level.INTERNAL:
        return redact(text)[:4000]
    return text[:4000]
