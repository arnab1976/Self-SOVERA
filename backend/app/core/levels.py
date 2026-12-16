from enum import IntEnum


class Level(IntEnum):
    PUBLIC = 0
    INTERNAL = 1
    CONFIDENTIAL = 2
    RESTRICTED = 3

    @classmethod
    def parse(cls, value: str | int | None, default: "Level" = None) -> "Level":
        if value is None or value == "":
            return default if default is not None else cls.INTERNAL
        if isinstance(value, int):
            return cls(value)
        try:
            return cls[str(value).strip().upper()]
        except KeyError as exc:
            raise ValueError(f"unknown sensitivity '{value}'") from exc


PRIVATE_ONLY_DEFAULT = {Level.CONFIDENTIAL, Level.RESTRICTED}

# What is stored about the prompt, per final level (data minimisation).
PROMPT_STORAGE = {
    Level.PUBLIC: "full",
    Level.INTERNAL: "redacted",
    Level.CONFIDENTIAL: "redacted",
    Level.RESTRICTED: "sha256",
}
