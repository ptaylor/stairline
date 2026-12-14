#!/usr/bin/env python3
"""Generate docs/OPENROUTER_MODELS.md from OpenRouter's public model list.

    .venv/bin/python tools/openrouter-models.py
    .venv/bin/python tools/openrouter-models.py --input /tmp/models.json

The default fetches https://openrouter.ai/api/v1/models. The Markdown document
and the compact JSON catalogue are snapshots, not a live view: rerun this tool
when the model list changes. No key is needed for the public list. Development
only.

Written with Claude Code (deepseek-flash, effort: high).
"""

from __future__ import annotations

import argparse
import json
import urllib.request
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any

API_URL = "https://openrouter.ai/api/v1/models"
VENDOR_NAMES = {
    "ai21": "AI21",
    "aion-labs": "Aion Labs",
    "alibaba": "Alibaba",
    "amazon": "Amazon",
    "anthropic": "Anthropic",
    "baidu": "Baidu",
    "bytedance": "ByteDance",
    "cohere": "Cohere",
    "deepseek": "DeepSeek",
    "google": "Google",
    "inclusionai": "InclusionAI",
    "liquid": "Liquid AI",
    "meta": "Meta",
    "meta-llama": "Meta",
    "minimax": "MiniMax",
    "mistralai": "Mistral AI",
    "moonshotai": "MoonshotAI",
    "morph": "Morph",
    "nvidia": "NVIDIA",
    "openai": "OpenAI",
    "openrouter": "OpenRouter",
    "perplexity": "Perplexity",
    "qwen": "Qwen",
    "recursive": "Recursive",
    "sakana": "Sakana AI",
    "scaledown": "ScaleDown",
    "stepfun": "StepFun",
    "tencent": "Tencent",
    "thinkingmachines": "Thinking Machines",
    "upstage": "Upstage",
    "x-ai": "xAI",
    "xiaomi": "Xiaomi",
    "z-ai": "Z.ai",
}

RECOMMENDATIONS = [
    {
        "phase": "Gather",
        "role": "Recommended",
        "id": "anthropic/claude-haiku-5.5",
        "why": "Cheapest of the shortlisted options: $0.10/$0.50 per 1M, 1M context, structured output and a 128k output ceiling. The gather call is short and frequent, so speed and price dominate.",
    },
    {
        "phase": "Create",
        "role": "Recommended",
        "id": "openai/gpt-6.2-sol",
        "why": "Index 57 at $2/$10 per 1M, 1.05M context and a 128k output ceiling. A better quality-per-dollar starting point than the larger frontier models; measure it with live-check before locking it in.",
    },
    {
        "phase": "Create",
        "role": "Alternative",
        "id": "anthropic/claude-sonnet-5.5",
        "why": "Index 55 at the same $2/$10, 1M context and 128k output. Use it if its prose and instruction following suit the timeline better in review.",
    },
    {
        "phase": "Create",
        "role": "Best value",
        "id": "google/gemini-4-hydrogen",
        "why": "Index 54 at $1.50/$7.50, with a 943k output ceiling. The best balance when a timeline approaches the 300-event limit or the budget matters.",
    },
    {
        "phase": "Create",
        "role": "Premium",
        "id": "google/gemini-4-neon",
        "why": "Index 62, below only the $8/$40 frontier models (64–65), at $3/$15, with a 943k output ceiling. Choose it for very large or especially difficult timelines.",
    },
    {
        "phase": "Create",
        "role": "Frontier",
        "id": "anthropic/claude-fable-5.2",
        "why": "The top index in this snapshot (65) at $8/$40. A 50k-token answer costs about $2.08, four times the recommended model. Use it only if a measured comparison shows a quality gain that matters.",
    },
    {
        "phase": "Create",
        "role": "Budget",
        "id": "openai/gpt-6.1-terra",
        "why": "Index 51 at $1/$5 and 128k output. A lower-cost create model when the review burden is acceptable.",
    },
    {
        "phase": "Gather",
        "role": "Alternative",
        "id": "meta/muse-ember",
        "why": "Index 36 at the same $0.10/$0.50 as Haiku 5.5, with a 943k output ceiling. A reasonable substitute if Haiku is unavailable.",
    },
    {
        "phase": "Gather",
        "role": "Budget",
        "id": "deepseek/deepseek-v4.1-flash-1017",
        "why": "$0.15/$0.60, index 32 and 393k output. Cheap and capable enough for short clarification turns; not the first choice for the create phase.",
    },
]


def load(path: str | None) -> dict[str, Any]:
    if path:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    request = urllib.request.Request(
        API_URL,
        headers={
            "Accept": "application/json",
            "User-Agent": "StairLine-model-reference/1.0",
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:  # noqa: S310
        return json.load(response)


def money(value: Any) -> str:
    try:
        per_million = float(value) * 1_000_000
    except (TypeError, ValueError):
        return "—"
    if per_million < 0:
        return "variable"
    if per_million == 0:
        return "free"
    if per_million >= 1:
        return f"${per_million:,.2f}"
    if per_million >= 0.01:
        return f"${per_million:.3f}"
    return f"${per_million:.4f}"


def number(value: Any) -> str:
    try:
        return f"{int(value):,}"
    except (TypeError, ValueError):
        return "—"


def aa_index(model: dict[str, Any]) -> str:
    index = ((model.get("benchmarks") or {}).get("artificial_analysis") or {}).get(
        "intelligence_index"
    )
    return str(index) if isinstance(index, (int, float)) else "—"


def json_support(model: dict[str, Any]) -> str:
    params = model.get("supported_parameters") or []
    if "structured_outputs" in params:
        return "schema"
    if "response_format" in params:
        return "object"
    return "—"


def escape(text: Any) -> str:
    return str(text or "").replace("|", "\\|").replace("\n", " ")


def model_row(model: dict[str, Any]) -> str:
    provider = model.get("top_provider") or {}
    pricing = model.get("pricing") or {}
    return (
        f"| {escape(model.get('name'))} | `{model['id']}` | "
        f"{number(model.get('context_length'))} | "
        f"{number(provider.get('max_completion_tokens'))} | "
        f"{money(pricing.get('prompt'))} | {money(pricing.get('completion'))} | "
        f"{aa_index(model)} | {json_support(model)} |"
    )


def shortlist(models: list[dict[str, Any]]) -> list[str]:
    by_id = {model["id"]: model for model in models}
    lines = [
        "| Phase | Role | Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON | Effort |",
        "| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |",
    ]
    for item in RECOMMENDATIONS:
        model = by_id.get(item["id"])
        if model is None:
            lines.append(f"| {item['phase']} | {item['role']} | **{item['id']} (not in this snapshot)** | | | | | | | | |")
            continue
        provider = model.get("top_provider") or {}
        pricing = model.get("pricing") or {}
        reasoning = model.get("reasoning") or {}
        efforts = ", ".join(reasoning.get("supported_efforts") or []) or "—"
        lines.append(
            f"| {item['phase']} | {item['role']} | {escape(model.get('name'))} | "
            f"`{model['id']}` | {number(model.get('context_length'))} | "
            f"{number(provider.get('max_completion_tokens'))} | "
            f"{money(pricing.get('prompt'))} | {money(pricing.get('completion'))} | "
            f"{aa_index(model)} | {json_support(model)} | {efforts} |"
        )
    return lines


def estimate(mid: str, models: list[dict[str, Any]], input_tokens: int, output_tokens: int) -> str:
    by_id = {model["id"]: model for model in models}
    model = by_id.get(mid)
    if model is None:
        return "—"
    pricing = model.get("pricing") or {}
    try:
        cost = (
            float(pricing.get("prompt", 0)) * input_tokens
            + float(pricing.get("completion", 0)) * output_tokens
        )
    except (TypeError, ValueError):
        return "—"
    return f"${cost:,.4f}"


def variant(model: dict[str, Any]) -> str:
    model_id = model.get("id") or ""
    if ":batch" in model_id:
        return "batch"
    if ":free" in model_id:
        return "free"
    if model_id.startswith("~"):
        return "alias"
    return "base"


def per_million(value: Any) -> float | None:
    try:
        return round(float(value) * 1_000_000, 6)
    except (TypeError, ValueError):
        return None


def catalogue_payload(models: list[dict[str, Any]], count: int) -> dict[str, Any]:
    by_id = {model["id"]: model for model in models}
    recommended: dict[str, list[dict[str, Any]]] = {"gather": [], "create": []}
    for item in RECOMMENDATIONS:
        model = by_id.get(item["id"])
        if model is None:
            continue
        recommended[item["phase"].lower()].append(
            {
                "id": model["id"],
                "name": model.get("name"),
                "role": item["role"],
                "why": item["why"],
            }
        )
    entries = []
    for model in models:
        pricing = model.get("pricing") or {}
        provider = model.get("top_provider") or {}
        params = model.get("supported_parameters") or []
        entries.append(
            {
                "id": model["id"],
                "name": model.get("name") or model["id"],
                "provider": model["id"].split("/", 1)[0],
                "variant": variant(model),
                "context_length": model.get("context_length"),
                "max_completion_tokens": provider.get("max_completion_tokens"),
                "prompt_per_million": per_million(pricing.get("prompt")),
                "completion_per_million": per_million(pricing.get("completion")),
                "structured_outputs": "structured_outputs" in params,
                "response_format": "response_format" in params,
                "reasoning_efforts": (model.get("reasoning") or {}).get("supported_efforts") or [],
                "created": model.get("created"),
            }
        )
    return {
        "source": API_URL,
        "fetched": date.today().isoformat(),
        "generated_by": (
            "tools/openrouter-models.py; "
            "Assisted-by: Claude Code (deepseek-flash, effort: high)"
        ),
        "total_count": count,
        "recommended": recommended,
        "models": entries,
    }


def recommend_section(models: list[dict[str, Any]], count: int) -> list[str]:
    lines = [
        "## Recommendations for StairLíne",
        "",
        "The app makes two calls with separate models: a short **gather** turn and a",
        "long **create** turn. Pick them independently in Settings. The recommendations",
        "below use the published Artificial Analysis intelligence index only as a rough",
        "quality signal; it is not a measure of historical accuracy. The review screen,",
        "required references and uncertainty flags remain the safeguard.",
        "",
        "**Recommended starting pair**",
        "",
        "- **Gather:** `anthropic/claude-haiku-5.5`",
        "- **Create:** `openai/gpt-6.2-sol`",
        "",
        "Use `low` or `medium` effort for gather, and `medium` for create. Raise create",
        "effort to `high` only when a measured run shows the extra quality is worth the",
        "cost. These models require or default to reasoning; reasoning tokens are billed",
        "as output and can raise both latency and cost.",
        "",
        "For a 300-event timeline, the shipped create `max_tokens` default is",
        "48,000; raise it to 64,000 if the review warnings show a cut-short answer,",
        "and keep the timeout at 300 seconds (600 is the maximum the app allows).",
        "Reduce `max_generated_events` rather than letting the answer truncate: a",
        "cut-short answer is rejected rather than salvaged.",
        "",
        *shortlist(models),
        "",
        "### Why these",
        "",
    ]
    for item in RECOMMENDATIONS:
        lines.append(f"- **{item['phase']} / {item['role']}:** `{item['id']}` — {item['why']}")
    lines += [
        "",
        "All nine shortlisted models support `response_format` (JSON object mode),",
        "which is what `llm.py` sends, and all have a context window of at least 1M",
        "tokens. Context is not the constraint for a timeline prompt; output length",
        "is. Choose a model whose `max_completion_tokens` comfortably exceeds the",
        "answer you ask for.",
        "",
        "### Rough cost per creation",
        "",
        "These estimates assume a 10,000-token create prompt (including the style guide",
        "and instructions) and a 50,000-token answer. They exclude gather and reasoning",
        "tokens, and they use base prices; providers may charge more above a",
        "long-context threshold.",
        "",
        "| Model | ID | Estimated create cost |",
        "| --- | --- | ---: |",
    ]
    for mid in [
        "openai/gpt-6.1-terra",
        "google/gemini-4-hydrogen",
        "anthropic/claude-sonnet-5.5",
        "openai/gpt-6.2-sol",
        "google/gemini-4-neon",
        "anthropic/claude-opus-5.5",
        "anthropic/claude-fable-5.2",
    ]:
        # Keep the table honest: resolve the current price and label the model.
        by_id = {model["id"]: model for model in models}
        model = by_id.get(mid)
        if not model:
            continue
        lines.append(
            f"| {escape(model.get('name'))} | `{mid}` | {estimate(mid, models, 10_000, 50_000)} |"
        )
    lines += [
        "",
        "Gather is negligible by comparison: a roughly 4,000-token prompt and a",
        "1,000-token answer cost about $0.001 on Claude Haiku 5.5.",
        "",
        "### What not to use in the interactive app",
        "",
        "- **`:batch`** endpoints are half price but are built for asynchronous batch",
        "  work. The app expects an interactive answer and can cancel it; use the base",
        "  slug.",
        "- **`:free`** variants are useful for experiments but are rate-limited and can",
        "  disappear. Do not make one the default.",
        "- **`~…-latest` aliases** move underneath you. The app records the model and",
        "  raw output with every call, so prefer a pinned slug for a saved timeline.",
        "- Very small or low-index models are tempting for create because they are",
        "  cheap, but a timeline is a factual claim in structured prose. The review",
        "  screen is not a fact-checker. Prefer a mid-tier model and fewer, better",
        "  events.",
        "",
        "### Choosing and measuring",
        "",
        "Run one measured generation before settling on a model:",
        "",
        "```sh",
        "STAIRLINE_OPENROUTER_API_KEY=... .venv/bin/python tools/live-check.py \\",
        '  --gather-model anthropic/claude-haiku-5.5 \\',
        '  --create-model openai/gpt-6.2-sol --effort medium',
        "```",
        "",
        "It prints wall time, tokens, cost, warnings and the event count. The app's",
        "metadata screen records the same fields for every saved call.",
        "",
        "## Full catalogue",
        "",
        f"The API returned **{count} entries** on {date.today().isoformat()}. Batch,",
        "free and `-latest` alias variants are listed separately after the main",
        "catalogue. `JSON` means `schema` (structured outputs), `object` (JSON object",
        "mode only) or `—` (neither). Prices are USD per one million tokens and are the",
        "base prices from the API; some models have long-context overrides that are not",
        "shown here.",
        "",
    ]
    base = [
        model
        for model in models
        if ":batch" not in model["id"]
        and ":free" not in model["id"]
        and not model["id"].startswith("~")
    ]
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for model in base:
        grouped[model["id"].split("/", 1)[0]].append(model)
    for vendor in sorted(grouped):
        heading = VENDOR_NAMES.get(vendor, vendor)
        entries = sorted(grouped[vendor], key=lambda model: (model.get("name") or "").casefold())
        lines += [
            f"### {heading} ({len(entries)})",
            "",
            "| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |",
            "| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |",
            *[model_row(model) for model in entries],
            "",
        ]
    variants = [
        (
            "Batch variants",
            [
                model
                for model in models
                if ":batch" in model["id"]
            ],
            "Half-price asynchronous endpoints. Not used by the interactive app.",
        ),
        (
            "Free variants",
            [
                model
                for model in models
                if ":free" in model["id"] and ":batch" not in model["id"]
            ],
            "Rate-limited experiments; not recommended as a configured default.",
        ),
        (
            "Pinned `-latest` aliases",
            [
                model
                for model in models
                if model["id"].startswith("~") and ":free" not in model["id"]
            ],
            "Aliases whose target changes; prefer a pinned slug for saved timelines.",
        ),
    ]
    for title, entries, note in variants:
        lines += [
            f"### {title} ({len(entries)})",
            "",
            note,
            "",
            "| Model | ID | Context | Max out | $ in/M | $ out/M |",
            "| --- | --- | ---: | ---: | ---: | ---: |",
        ]
        for model in sorted(entries, key=lambda item: item["id"]):
            provider = model.get("top_provider") or {}
            pricing = model.get("pricing") or {}
            lines.append(
                f"| {escape(model.get('name'))} | `{model['id']}` | "
                f"{number(model.get('context_length'))} | "
                f"{number(provider.get('max_completion_tokens'))} | "
                f"{money(pricing.get('prompt'))} | {money(pricing.get('completion'))} |"
            )
        lines.append("")
    lines += [
        "---",
        "",
        "Generated by `tools/openrouter-models.py` from the public model list;",
        "re-run it to refresh this snapshot.",
        "",
        "Assisted-by: Claude Code (deepseek-flash, effort: high)",
        "",
    ]
    return lines


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", help="A saved /api/v1/models JSON response")
    parser.add_argument(
        "--output",
        default=str(Path(__file__).resolve().parent.parent / "docs" / "OPENROUTER_MODELS.md"),
    )
    parser.add_argument(
        "--json-output",
        default=str(Path(__file__).resolve().parent.parent / "docs" / "openrouter-models.json"),
        help="Compact catalogue consumed by the Settings screen",
    )
    args = parser.parse_args()
    payload = load(args.input)
    models = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(models, list):
        raise SystemExit("The model response has no data array.")
    count = int(payload.get("total_count") or len(models))
    lines = [
        "# OpenRouter model reference",
        "",
        "A dated snapshot of the public OpenRouter model catalogue, with a shortlist",
        "for StairLíne's gather and create calls. StairLíne defaults to the",
        "recommended pair; Settings can use any other slug, including one added",
        "after this snapshot.",
        "",
        f"- Source: <{API_URL}> (the same list as <https://openrouter.ai/models>)",
        f"- Snapshot: {date.today().isoformat()} · {count} entries",
        "- Prices: USD per one million tokens, base (non-batch) price",
        "- AA: Artificial Analysis intelligence index, when the API supplies it",
        "- Refresh: `.venv/bin/python tools/openrouter-models.py` (no key needed)",
        "",
        "This is the whole public catalogue. Not every entry is suited to a",
        "timeline: some are image or audio generators, some are small, and some",
        "cannot return JSON. The shortlist below is the practical subset for",
        "StairLíne's two text calls.",
        "",
        *recommend_section(models, count),
    ]
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text("\n".join(lines), encoding="utf-8")
    json_output = Path(args.json_output)
    json_output.parent.mkdir(parents=True, exist_ok=True)
    json_output.write_text(
        json.dumps(catalogue_payload(models, count), ensure_ascii=False, indent=2)
        + "\n",
        encoding="utf-8",
    )
    print(f"wrote {output} and {json_output} ({len(models)} models)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
