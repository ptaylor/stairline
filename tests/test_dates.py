from __future__ import annotations

import pytest
from pydantic import ValidationError

from dates import (
    HistoricalDate,
    astro_year,
    century_start_astro,
    date_in_bounds,
    date_range,
    days_in_month,
    decade_start_astro,
    format_date,
    historical_year,
    is_leap_year,
    nominal_position,
    validate_bounds,
)


def test_year_zero_is_not_a_historical_year():
    with pytest.raises(ValidationError):
        HistoricalDate(year=0)


def test_unknown_date_has_no_year_and_says_so():
    value = HistoricalDate(precision="unknown", year=1685)
    assert value.year is None
    assert value.certainty == "unknown"
    assert date_range(value) is None
    assert format_date(value) == "date unknown"


def test_ce_bce_conversion():
    assert astro_year(-1) == 0
    assert astro_year(1) == 1
    assert astro_year(-384) == -383
    assert historical_year(0) == -1
    assert historical_year(-383) == -384
    assert historical_year(1789) == 1789


def test_leap_years_gregorian_and_julian():
    assert is_leap_year(-1, "gregorian") is True  # 1 BCE is astronomical 0
    assert is_leap_year(1, "gregorian") is False
    assert is_leap_year(1900, "gregorian") is False
    assert is_leap_year(2000, "gregorian") is True
    assert is_leap_year(1900, "julian") is True
    assert days_in_month(1900, 2, "gregorian") == 28
    assert days_in_month(1900, 2, "julian") == 29
    assert days_in_month(2000, 2, "gregorian") == 29


def test_day_precision_validates_real_dates():
    value = HistoricalDate(year=1789, month=7, day=14, precision="day")
    assert format_date(value) == "14 July 1789"
    with pytest.raises(ValidationError):
        HistoricalDate(year=1900, month=2, day=30, precision="day")


def test_month_and_day_precision_shapes():
    with pytest.raises(ValidationError):
        HistoricalDate(year=1900, precision="day")
    with pytest.raises(ValidationError):
        HistoricalDate(year=1900, month=7, day=14, precision="month")
    value = HistoricalDate(year=1900, month=7, precision="month")
    assert format_date(value) == "July 1900"


def test_decade_and_century_are_bands():
    decade = HistoricalDate(year=1950, precision="decade")
    assert date_range(decade) == (1950.0, 1960.0)
    assert format_date(decade) == "1950s"

    bce_decade = HistoricalDate(year=-384, precision="decade")
    assert decade_start_astro(-384) == -388.0
    assert date_range(bce_decade) == (-388.0, -378.0)
    assert format_date(bce_decade) == "380s BCE"

    century = HistoricalDate(year=1789, precision="century")
    assert century_start_astro(1789) == 1701.0
    assert date_range(century) == (1701.0, 1801.0)
    assert format_date(century) == "18th century"

    bce_century = HistoricalDate(year=-384, precision="century")
    assert century_start_astro(-384) == -399.0
    assert date_range(bce_century) == (-399.0, -299.0)
    assert format_date(bce_century) == "4th century BCE"


def test_certainty_is_explicit_in_text():
    assert format_date(HistoricalDate(year=1789, certainty="approximate")) == "c. 1789"
    assert (
        format_date(HistoricalDate(year=1789, certainty="disputed"))
        == "1789 (disputed)"
    )
    assert (
        format_date(HistoricalDate(year=1789, certainty="unknown"))
        == "1789 (uncertain)"
    )


def test_string_years_and_months_are_accepted():
    assert HistoricalDate(year="384 BCE").year == -384
    assert HistoricalDate(year="1789 CE").year == 1789
    assert HistoricalDate(year="1789", month="July", day="14", precision="day").month == 7
    assert HistoricalDate(year="unknown", precision="unknown").year is None


def test_bounds_and_membership():
    assert validate_bounds(1600, 1950) == (1600, 1950)
    assert validate_bounds(-1700, -1600) == (-1700, -1600)
    with pytest.raises(ValueError):
        validate_bounds(1950, 1600)
    with pytest.raises(ValueError):
        validate_bounds(0, 1600)
    with pytest.raises(ValueError):
        validate_bounds(-60_000, 60_000)

    inside = HistoricalDate(year=1685)
    outside = HistoricalDate(year=2000)
    assert date_in_bounds(inside, 1600, 1950) is True
    assert date_in_bounds(outside, 1600, 1950) is False
    assert date_in_bounds(HistoricalDate(precision="unknown"), 1600, 1950) is None


def test_nominal_position_is_mid_period():
    assert nominal_position(HistoricalDate(year=1900)) == 1900.5
    assert nominal_position(HistoricalDate(year=1950, precision="decade")) == 1955.0
