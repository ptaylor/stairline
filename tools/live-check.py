#!/usr/bin/env python3
"""One real OpenRouter run, for measuring a model before choosing it.

    STAIRLINE_OPENROUTER_API_KEY=... .venv/bin/python tools/live-check.py \
      --gather-model vendor/model --create-model vendor/model \
      --effort low --subject "Classical Music Composers" \
      --description "Bach, Mozart and Beethoven." --start 1685 --end 1830

This calls the paid API. It is never used by the test suite and writes nothing
to the normal state or settings. It prints wall time, tokens, cost, warnings and
the number of events. Record the numbers in AGENTS.md before recommending a
model. Development only.

Written with Claude Code (deepseek-flash, effort: high).
"""

from __future__ import annotations

import argparse
import asyncio
import time

import httpx

import config
from llm import LLMClient, create_timeline, gather_turn, sum_usage
from models import Bounds, Settings
from prompts import resolve_prompts


async def run(args: argparse.Namespace) -> int:
    settings = Settings.model_validate(
        {
            "gather": {
                "model": args.gather_model,
                "effort": args.effort,
                "temperature": 0.2,
                "max_tokens": args.max_tokens,
                "timeout_seconds": 90,
            },
            "create": {
                "model": args.create_model,
                "effort": args.effort,
                "temperature": 0.2,
                "max_tokens": args.max_tokens,
                "timeout_seconds": 600,
            },
        }
    )
    bounds = Bounds(start_year=args.start, end_year=args.end)
    prompts = resolve_prompts(settings)
    history = [{"role": "user", "text": f"{args.subject}\n\n{args.description}"}]
    draft = {"name": args.subject, "description": args.description, "bounds": None}
    started = time.perf_counter()
    calls: list[dict] = []
    async with httpx.AsyncClient() as http:
        client = LLMClient(http, args.key)
        gather, records = await gather_turn(
            client,
            settings.gather,
            prompts,
            history,
            draft,
        )
        calls.extend(records)
        confirmed = gather["draft"]
        confirmed_bounds = Bounds.model_validate(confirmed.get("bounds") or bounds.model_dump())
        content, warnings, records = await create_timeline(
            client,
            settings.create,
            prompts,
            name=str(confirmed.get("name") or args.subject),
            description=str(confirmed.get("description") or args.description),
            bounds=confirmed_bounds,
            max_tracks=settings.limits.max_tracks,
            max_events=settings.limits.max_events,
            max_generated_events=settings.limits.max_generated_events,
        )
        calls.extend(records)
    elapsed = round(time.perf_counter() - started, 1)
    totals = sum_usage(calls)
    print(f"model: {args.gather_model} / {args.create_model} (effort: {args.effort})")
    print(f"wall time: {elapsed}s")
    print(f"tokens: {totals.get('total_tokens')} · cost: ${totals.get('cost', 0):.6f}")
    print(f"tracks: {len(content.tracks)} · events: {len(content.events)}")
    if warnings:
        print("warnings:")
        for warning in warnings:
            print(f"  - {warning}")
    missing = sum(1 for event in content.events if event.source is None)
    print(f"events without a reference: {missing}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gather-model", required=True, help="OpenRouter slug for the gather call")
    parser.add_argument("--create-model", required=True, help="OpenRouter slug for the create call")
    parser.add_argument("--effort", default="low", help="Reasoning effort, or empty for the model default")
    parser.add_argument("--subject", default="Classical Music Composers")
    parser.add_argument(
        "--description",
        default="Bach, Mozart and Beethoven: three composers and their major works.",
    )
    parser.add_argument("--start", type=int, default=1685, help="Start year; negative is BCE")
    parser.add_argument("--end", type=int, default=1830, help="End year")
    parser.add_argument("--max-tokens", type=int, default=12000)
    args = parser.parse_args()
    args.key = config.api_key()
    if not args.key:
        parser.error(
            "STAIRLINE_OPENROUTER_API_KEY is not set (OPENROUTER_API_KEY is also accepted)"
        )
    return asyncio.run(run(args))


if __name__ == "__main__":
    raise SystemExit(main())
