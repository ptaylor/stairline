"""Historical dates for StairLíne.

A timeline is not a time series: it spans centuries, often includes BCE, and is
allowed to say "the 1780s" or "c. 1789" rather than invent a day. This module is
the single Python source for that model. ``js/date-model.js`` mirrors it, and
``test/fixtures/dates.json`` is read by both test suites.

Nothing here uses :class:`datetime.date` for a historical date. The proleptic
Gregorian / Julian calendars are used only to validate a month/day pair, and
astronomical year numbering is used only to place a date on a continuous axis.
"""

from __future__ import annotations

import math
import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, field_validator, model_validator

Precision = Literal["day", "month", "year", "decade", "century", "unknown"]
Certainty = Literal["exact", "approximate", "disputed", "unknown"]
Calendar = Literal["gregorian", "julian", "unspecified"]

PRECISIONS: tuple[str, ...] = ("day", "month", "year", "decade", "century", "unknown")
CERTAINTIES: tuple[str, ...] = ("exact", "approximate", "disputed", "unknown")
CALENDARS: tuple[str, ...] = ("gregorian", "julian", "unspecified")

MONTH_NAMES = (
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
)
MONTH_LOOKUP = {name.lower(): index + 1 for index, name in enumerate(MONTH_NAMES)}
MONTH_LOOKUP.update({name.lower()[:3]: index + 1 for index, name in enumerate(MONTH_NAMES)})

MIN_YEAR = -100_000
MAX_YEAR = 9_999
MAX_SPAN_YEARS = 50_000
DAYS_PER_YEAR = 365.2425


def _clean_text(value: Any) -> Any:
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


def _parse_year(value: Any) -> int | None:
    """Accept ints, numeric strings, and the usual CE/BCE spellings."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if value != value or math.isinf(value):  # NaN/inf
            return None
        return int(value)
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text or text.lower() in {"none", "null", "unknown", "n/a", "na"}:
        return None
    lower = text.lower()
    negative = False
    if re.search(r"(bce|bc)$", lower):
        negative = True
        text = re.sub(r"(bce|bc)$", "", lower).strip()
    elif re.search(r"(ce|ad)$", lower):
        text = re.sub(r"(ce|ad)$", "", lower).strip()
    text = text.replace(",", "").strip()
    try:
        number = int(float(text))
    except (TypeError, ValueError):
        return None
    return -abs(number) if negative else number


def _parse_month(value: Any) -> int | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value) if math.isfinite(value) else None
    if not isinstance(value, str):
        return None
    text = value.strip().lower()
    if not text or text in {"none", "null", "unknown", "n/a", "na"}:
        return None
    if text.isdigit():
        return int(text)
    return MONTH_LOOKUP.get(text)


def _parse_day(value: Any) -> int | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value) if math.isfinite(value) else None
    if not isinstance(value, str):
        return None
    text = value.strip().lower()
    if not text or text in {"none", "null", "unknown", "n/a", "na"}:
        return None
    if text.isdigit():
        return int(text)
    return None


def _normalise_precision(value: Any) -> str:
    if value is None:
        return "year"
    text = str(value).strip().lower()
    aliases = {
        "d": "day",
        "day": "day",
        "m": "month",
        "month": "month",
        "y": "year",
        "yr": "year",
        "year": "year",
        "dec": "decade",
        "decade": "decade",
        "c": "century",
        "cent": "century",
        "century": "century",
        "unknown": "unknown",
        "none": "unknown",
        "n/a": "unknown",
    }
    return aliases.get(text, "unknown")


def _normalise_certainty(value: Any) -> str:
    if value is None:
        return "exact"
    text = str(value).strip().lower()
    aliases = {
        "exact": "exact",
        "known": "exact",
        "approximate": "approximate",
        "approx": "approximate",
        "about": "approximate",
        "ca": "approximate",
        "c": "approximate",
        "circa": "approximate",
        "disputed": "disputed",
        "contested": "disputed",
        "uncertain": "unknown",
        "unknown": "unknown",
        "guess": "unknown",
    }
    return aliases.get(text, "unknown")


def _normalise_calendar(value: Any) -> str:
    if value is None:
        return "unspecified"
    text = str(value).strip().lower()
    if text.startswith("gregorian"):
        return "gregorian"
    if text.startswith("julian"):
        return "julian"
    return "unspecified"


def astro_year(year: int) -> int:
    """Historical year -> astronomical year (1 BCE is 0; year 0 never stored)."""
    if year == 0:
        raise ValueError("year 0 is not a historical year")
    return year + 1 if year < 0 else year


def historical_year(astro: int) -> int:
    """Astronomical year -> historical year (astro 0 is 1 BCE)."""
    return astro - 1 if astro <= 0 else astro


def is_leap_year(year: int, calendar: str = "gregorian") -> bool:
    """Leap-year test on an astronomical year.

    The proleptic Gregorian rule applies to astronomical year numbering, so
    1 BCE (astronomical 0) is a leap year and 1 CE is not. Julian uses the
    simple divisible-by-four rule.
    """
    astro = astro_year(year)
    if calendar == "julian":
        return astro % 4 == 0
    return astro % 4 == 0 and (astro % 100 != 0 or astro % 400 == 0)


def days_in_month(year: int, month: int, calendar: str = "gregorian") -> int:
    if month == 2:
        return 29 if is_leap_year(year, calendar) else 28
    if month in (4, 6, 9, 11):
        return 30
    return 31


class HistoricalDate(BaseModel):
    """A date as it is stored, independent of any timeline scale.

    ``precision`` says how much of the date is known; ``certainty`` says how
    sure we are. A decade or century is a band, not a guessed year.
    """

    model_config = ConfigDict(extra="ignore", frozen=True)

    year: int | None = None
    month: int | None = None
    day: int | None = None
    precision: Precision = "year"
    certainty: Certainty = "exact"
    calendar: Calendar = "unspecified"
    note: str | None = None

    @model_validator(mode="before")
    @classmethod
    def _normalise(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        value = dict(data)
        value["precision"] = _normalise_precision(value.get("precision"))
        value["certainty"] = _normalise_certainty(value.get("certainty"))
        value["calendar"] = _normalise_calendar(value.get("calendar"))
        value["year"] = _parse_year(value.get("year"))
        value["month"] = _parse_month(value.get("month"))
        value["day"] = _parse_day(value.get("day"))
        value["note"] = _clean_text(value.get("note"))

        if value["precision"] == "unknown":
            value["year"] = None
            value["month"] = None
            value["day"] = None
            value["certainty"] = "unknown"
        return value

    @field_validator("year")
    @classmethod
    def _check_year(cls, value: int | None) -> int | None:
        if value is None:
            return None
        if value == 0:
            raise ValueError("year 0 is not a historical year")
        if value < MIN_YEAR or value > MAX_YEAR:
            raise ValueError(f"year must be between {MIN_YEAR} and {MAX_YEAR}")
        return value

    @field_validator("month")
    @classmethod
    def _check_month(cls, value: int | None) -> int | None:
        if value is None:
            return None
        if value < 1 or value > 12:
            raise ValueError("month must be between 1 and 12")
        return value

    @field_validator("day")
    @classmethod
    def _check_day(cls, value: int | None) -> int | None:
        if value is None:
            return None
        if value < 1 or value > 31:
            raise ValueError("day must be between 1 and 31")
        return value

    @field_validator("note")
    @classmethod
    def _check_note(cls, value: str | None) -> str | None:
        if value is not None and len(value) > 200:
            raise ValueError("note must be at most 200 characters")
        return value

    @model_validator(mode="after")
    def _check_shape(self) -> "HistoricalDate":
        if self.precision == "unknown":
            if self.year is not None or self.month is not None or self.day is not None:
                raise ValueError("an unknown date has no year, month or day")
            if self.certainty != "unknown":
                raise ValueError("an unknown date has unknown certainty")
            return self

        if self.year is None:
            raise ValueError(f"a {self.precision} date needs a year")

        if self.precision == "day":
            if self.month is None or self.day is None:
                raise ValueError("a day-precision date needs a month and day")
            limit = days_in_month(self.year, self.month, self.calendar)
            if self.day > limit:
                raise ValueError(f"{self.month}/{self.day} is not a valid date")
        elif self.precision == "month":
            if self.month is None:
                raise ValueError("a month-precision date needs a month")
            if self.day is not None:
                raise ValueError("a month-precision date has no day")
        else:
            if self.month is not None or self.day is not None:
                raise ValueError(f"a {self.precision} date has no month or day")
        return self


def decade_start_astro(year: int) -> float:
    """Start of the decade containing a historical year, in astronomical years."""
    if year > 0:
        return float((year // 10) * 10)
    magnitude = -year
    base = (magnitude // 10) * 10
    return float(-base - 8)


def century_start_astro(year: int) -> float:
    """Start of the century containing a historical year, in astronomical years."""
    if year > 0:
        start = 100 * ((year - 1) // 100) + 1
        return float(start)
    magnitude = -year
    base = ((magnitude + 99) // 100) * 100
    return float(-base + 1)


def date_range(value: HistoricalDate) -> tuple[float, float] | None:
    """Half-open astronomical-year range for a date; ``None`` if unknown."""
    if value.precision == "unknown" or value.year is None:
        return None
    astro = astro_year(value.year)
    if value.precision == "day":
        month = value.month or 1
        day = value.day or 1
        start = astro + (month - 1) / 12 + (day - 1) / DAYS_PER_YEAR
        return start, start + 1 / DAYS_PER_YEAR
    if value.precision == "month":
        month = value.month or 1
        return astro + (month - 1) / 12, astro + month / 12
    if value.precision == "year":
        return astro, astro + 1
    if value.precision == "decade":
        start = decade_start_astro(value.year)
        return start, start + 10
    if value.precision == "century":
        start = century_start_astro(value.year)
        return start, start + 100
    return None


def nominal_position(value: HistoricalDate) -> float | None:
    """A single point for a marker; the middle of the period for coarse dates."""
    span = date_range(value)
    if span is None:
        return None
    return (span[0] + span[1]) / 2


def _ordinal(number: int) -> str:
    if 10 <= number % 100 <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(number % 10, "th")
    return f"{number}{suffix}"


def _year_label(year: int) -> str:
    return f"{abs(year)} BCE" if year < 0 else str(year)


def _decade_label(year: int) -> str:
    if year > 0:
        return f"{(year // 10) * 10}s"
    base = ((-year) // 10) * 10
    return f"{base}s BCE"


def _century_label(year: int) -> str:
    if year > 0:
        number = (year - 1) // 100 + 1
        return f"{_ordinal(number)} century"
    base = ((-year + 99) // 100) * 100
    return f"{_ordinal(base // 100)} century BCE"


def format_date(value: HistoricalDate, *, short: bool = False) -> str:
    """Human-facing date text, with uncertainty stated rather than implied."""
    if value.precision == "unknown" or value.year is None:
        return "date unknown"

    prefix = "c. " if value.certainty == "approximate" else ""
    if value.precision == "decade":
        text = _decade_label(value.year)
    elif value.precision == "century":
        text = _century_label(value.year)
    elif value.precision == "month":
        text = f"{MONTH_NAMES[(value.month or 1) - 1]} {_year_label(value.year)}"
    elif value.precision == "day":
        text = (
            f"{value.day} {MONTH_NAMES[(value.month or 1) - 1]} "
            f"{_year_label(value.year)}"
        )
    else:
        text = _year_label(value.year)

    if value.certainty == "disputed":
        text += " (disputed)"
    elif value.certainty == "unknown" and not short:
        text += " (uncertain)"
    return prefix + text


def validate_bounds(start_year: Any, end_year: Any) -> tuple[int, int]:
    """Validate a timeline's fixed bounds; returns the pair or raises."""
    start = _parse_year(start_year)
    end = _parse_year(end_year)
    if start is None or end is None:
        raise ValueError("timebounds need a start year and an end year")
    if start == 0 or end == 0:
        raise ValueError("year 0 is not a historical year")
    if start < MIN_YEAR or end > MAX_YEAR or end < MIN_YEAR or start > MAX_YEAR:
        raise ValueError(f"years must be between {MIN_YEAR} and {MAX_YEAR}")
    if start >= end:
        raise ValueError("the start year must be before the end year")
    if end - start > MAX_SPAN_YEARS:
        raise ValueError(f"a timeline may span at most {MAX_SPAN_YEARS} years")
    return start, end


def bounds_astro(start_year: int, end_year: int) -> tuple[float, float]:
    """Half-open astronomical-year interval covered by fixed bounds."""
    start, end = validate_bounds(start_year, end_year)
    return float(astro_year(start)), float(astro_year(end) + 1)


def date_in_bounds(value: HistoricalDate, start_year: int, end_year: int) -> bool | None:
    """True/False for a dated item; ``None`` for an unknown date."""
    span = date_range(value)
    if span is None:
        return None
    low, high = bounds_astro(start_year, end_year)
    return span[0] >= low and span[1] <= high


def date_sort_key(value: HistoricalDate) -> tuple[int, float]:
    span = date_range(value)
    if span is None:
        return (1, 0.0)
    return (0, span[0])
