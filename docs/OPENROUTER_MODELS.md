# OpenRouter model reference

A dated snapshot of the public OpenRouter model catalogue, with a shortlist
for StairLíne's gather and create calls. StairLíne defaults to the
recommended pair; Settings can use any other slug, including one added
after this snapshot.

- Source: <https://openrouter.ai/api/v1/models> (the same list as <https://openrouter.ai/models>)
- Snapshot: 2026-12-14 · 466 entries
- Prices: USD per one million tokens, base (non-batch) price
- AA: Artificial Analysis intelligence index, when the API supplies it
- Refresh: `.venv/bin/python tools/openrouter-models.py` (no key needed)

This is the whole public catalogue. Not every entry is suited to a
timeline: some are image or audio generators, some are small, and some
cannot return JSON. The shortlist below is the practical subset for
StairLíne's two text calls.

## Recommendations for StairLíne

The app makes two calls with separate models: a short **gather** turn and a
long **create** turn. Pick them independently in Settings. The recommendations
below use the published Artificial Analysis intelligence index only as a rough
quality signal; it is not a measure of historical accuracy. The review screen,
required references and uncertainty flags remain the safeguard.

**Recommended starting pair**

- **Gather:** `anthropic/claude-haiku-5.5`
- **Create:** `openai/gpt-6.2-sol`

Use `low` or `medium` effort for gather, and `medium` for create. Raise create
effort to `high` only when a measured run shows the extra quality is worth the
cost. These models require or default to reasoning; reasoning tokens are billed
as output and can raise both latency and cost.

For a 300-event timeline, the shipped create `max_tokens` default is
48,000; raise it to 64,000 if the review warnings show a cut-short answer,
and keep the timeout at 300 seconds (600 is the maximum the app allows).
Reduce `max_generated_events` rather than letting the answer truncate: a
cut-short answer is rejected rather than salvaged.

| Phase | Role | Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON | Effort |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Gather | Recommended | Anthropic: Claude Haiku 5.5 | `anthropic/claude-haiku-5.5` | 1,000,000 | 128,000 | $0.100 | $0.500 | 37 | schema | max, xhigh, high, medium, low, none |
| Create | Recommended | OpenAI: GPT-6.2 Sol | `openai/gpt-6.2-sol` | 1,050,000 | 128,000 | $2.00 | $10.00 | 57 | schema | max, xhigh, high, medium, low |
| Create | Alternative | Anthropic: Claude Sonnet 5.5 | `anthropic/claude-sonnet-5.5` | 1,000,000 | 128,000 | $2.00 | $10.00 | 55 | schema | max, xhigh, high, medium, low |
| Create | Best value | Google: Gemini 4 Hydrogen | `google/gemini-4-hydrogen` | 1,048,576 | 943,718 | $1.50 | $7.50 | 54 | schema | xhigh, high, medium, low |
| Create | Premium | Google: Gemini 4 Neon | `google/gemini-4-neon` | 1,048,576 | 943,718 | $3.00 | $15.00 | 62 | schema | xhigh, high, medium, low |
| Create | Frontier | Anthropic: Claude Fable 5.2 | `anthropic/claude-fable-5.2` | 1,000,000 | 128,000 | $8.00 | $40.00 | 65 | schema | max, xhigh, high, medium, low |
| Create | Budget | OpenAI: GPT-6.1 Terra | `openai/gpt-6.1-terra` | 1,050,000 | 128,000 | $1.00 | $5.00 | 51 | schema | max, xhigh, high, medium, low, none |
| Gather | Alternative | Meta: Muse Ember | `meta/muse-ember` | 1,048,576 | 943,718 | $0.100 | $0.500 | 36 | schema | max, xhigh, high, medium, low, minimal |
| Gather | Budget | DeepSeek: DeepSeek V4.1 Flash 1017 | `deepseek/deepseek-v4.1-flash-1017` | 1,048,576 | 393,216 | $0.150 | $0.600 | 32 | schema | max, high, low, none |

### Why these

- **Gather / Recommended:** `anthropic/claude-haiku-5.5` — Cheapest of the shortlisted options: $0.10/$0.50 per 1M, 1M context, structured output and a 128k output ceiling. The gather call is short and frequent, so speed and price dominate.
- **Create / Recommended:** `openai/gpt-6.2-sol` — Index 57 at $2/$10 per 1M, 1.05M context and a 128k output ceiling. A better quality-per-dollar starting point than the larger frontier models; measure it with live-check before locking it in.
- **Create / Alternative:** `anthropic/claude-sonnet-5.5` — Index 55 at the same $2/$10, 1M context and 128k output. Use it if its prose and instruction following suit the timeline better in review.
- **Create / Best value:** `google/gemini-4-hydrogen` — Index 54 at $1.50/$7.50, with a 943k output ceiling. The best balance when a timeline approaches the 300-event limit or the budget matters.
- **Create / Premium:** `google/gemini-4-neon` — Index 62, below only the $8/$40 frontier models (64–65), at $3/$15, with a 943k output ceiling. Choose it for very large or especially difficult timelines.
- **Create / Frontier:** `anthropic/claude-fable-5.2` — The top index in this snapshot (65) at $8/$40. A 50k-token answer costs about $2.08, four times the recommended model. Use it only if a measured comparison shows a quality gain that matters.
- **Create / Budget:** `openai/gpt-6.1-terra` — Index 51 at $1/$5 and 128k output. A lower-cost create model when the review burden is acceptable.
- **Gather / Alternative:** `meta/muse-ember` — Index 36 at the same $0.10/$0.50 as Haiku 5.5, with a 943k output ceiling. A reasonable substitute if Haiku is unavailable.
- **Gather / Budget:** `deepseek/deepseek-v4.1-flash-1017` — $0.15/$0.60, index 32 and 393k output. Cheap and capable enough for short clarification turns; not the first choice for the create phase.

All nine shortlisted models support `response_format` (JSON object mode),
which is what `llm.py` sends, and all have a context window of at least 1M
tokens. Context is not the constraint for a timeline prompt; output length
is. Choose a model whose `max_completion_tokens` comfortably exceeds the
answer you ask for.

### Rough cost per creation

These estimates assume a 10,000-token create prompt (including the style guide
and instructions) and a 50,000-token answer. They exclude gather and reasoning
tokens, and they use base prices; providers may charge more above a
long-context threshold.

| Model | ID | Estimated create cost |
| --- | --- | ---: |
| OpenAI: GPT-6.1 Terra | `openai/gpt-6.1-terra` | $0.2600 |
| Google: Gemini 4 Hydrogen | `google/gemini-4-hydrogen` | $0.3900 |
| Anthropic: Claude Sonnet 5.5 | `anthropic/claude-sonnet-5.5` | $0.5200 |
| OpenAI: GPT-6.2 Sol | `openai/gpt-6.2-sol` | $0.5200 |
| Google: Gemini 4 Neon | `google/gemini-4-neon` | $0.7800 |
| Anthropic: Claude Opus 5.5 | `anthropic/claude-opus-5.5` | $1.0400 |
| Anthropic: Claude Fable 5.2 | `anthropic/claude-fable-5.2` | $2.0800 |

Gather is negligible by comparison: a roughly 4,000-token prompt and a
1,000-token answer cost about $0.001 on Claude Haiku 5.5.

### What not to use in the interactive app

- **`:batch`** endpoints are half price but are built for asynchronous batch
  work. The app expects an interactive answer and can cancel it; use the base
  slug.
- **`:free`** variants are useful for experiments but are rate-limited and can
  disappear. Do not make one the default.
- **`~…-latest` aliases** move underneath you. The app records the model and
  raw output with every call, so prefer a pinned slug for a saved timeline.
- Very small or low-index models are tempting for create because they are
  cheap, but a timeline is a factual claim in structured prose. The review
  screen is not a fact-checker. Prefer a mid-tier model and fewer, better
  events.

### Choosing and measuring

Run one measured generation before settling on a model:

```sh
STAIRLINE_OPENROUTER_API_KEY=... .venv/bin/python tools/live-check.py \
  --gather-model anthropic/claude-haiku-5.5 \
  --create-model openai/gpt-6.2-sol --effort medium
```

It prints wall time, tokens, cost, warnings and the event count. The app's
metadata screen records the same fields for every saved call.

## Full catalogue

The API returned **466 entries** on 2026-12-14. Batch,
free and `-latest` alias variants are listed separately after the main
catalogue. `JSON` means `schema` (structured outputs), `object` (JSON object
mode only) or `—` (neither). Prices are USD per one million tokens and are the
base prices from the API; some models have long-context overrides that are not
shown here.

### Aion Labs (6)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| AionLabs: Aion 3.5 | `aion-labs/aion-3.5` | 262,144 | 32,768 | $3.00 | $6.00 | — | object |
| AionLabs: Aion 3.5 Mini | `aion-labs/aion-3.5-mini` | 262,144 | 32,768 | $0.700 | $1.40 | — | object |
| AionLabs: Aion-2.0 | `aion-labs/aion-2.0` | 131,072 | 32,768 | $0.800 | $1.60 | — | object |
| AionLabs: Aion-3.0 | `aion-labs/aion-3.0` | 131,072 | 32,768 | $3.00 | $6.00 | — | object |
| AionLabs: Aion-3.0-Mini | `aion-labs/aion-3.0-mini` | 131,072 | 32,768 | $0.700 | $1.40 | — | object |
| AionLabs: Aion-RP 1.0 (8B) | `aion-labs/aion-rp-llama-3.1-8b` | 32,768 | 29,491 | $0.800 | $1.60 | — | — |

### Amazon (6)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Amazon Ergo | `amazon/ergo-1.0` | 1,048,576 | 131,072 | $1.00 | $3.00 | 38 | schema |
| Amazon Ergo (TEE) | `amazon/ergo-1.0:tee` | 1,048,576 | 131,072 | $0.638 | $1.99 | 38 | schema |
| Amazon: Nova 2 Lite | `amazon/nova-2-lite-v1` | 1,000,000 | 65,535 | $0.330 | $2.75 | — | — |
| Amazon: Nova Lite 1.0 | `amazon/nova-lite-v1` | 300,000 | 5,120 | $0.060 | $0.240 | — | — |
| Amazon: Nova Micro 1.0 | `amazon/nova-micro-v1` | 128,000 | 5,120 | $0.035 | $0.140 | — | — |
| Amazon: Nova Pro 1.0 | `amazon/nova-pro-v1` | 300,000 | 5,120 | $0.800 | $3.20 | — | — |

### Anthropic (19)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Anthropic: Claude Fable 5 | `anthropic/claude-fable-5` | 1,000,000 | 128,000 | $10.00 | $50.00 | — | schema |
| Anthropic: Claude Fable 5.1 | `anthropic/claude-fable-5.1` | 1,000,000 | 128,000 | $10.00 | $50.00 | 50 | schema |
| Anthropic: Claude Fable 5.2 | `anthropic/claude-fable-5.2` | 1,000,000 | 128,000 | $8.00 | $40.00 | 65 | schema |
| Anthropic: Claude Haiku 4.5 | `anthropic/claude-haiku-4.5` | 200,000 | 64,000 | $1.00 | $5.00 | 7 | schema |
| Anthropic: Claude Haiku 5.5 | `anthropic/claude-haiku-5.5` | 1,000,000 | 128,000 | $0.100 | $0.500 | 37 | schema |
| Anthropic: Claude Mythos 5 | `anthropic/claude-mythos-5` | 1,000,000 | 128,000 | $10.00 | $50.00 | — | schema |
| Anthropic: Claude Mythos 5.1 | `anthropic/claude-mythos-5.1` | 1,000,000 | 128,000 | $10.00 | $50.00 | — | schema |
| Anthropic: Claude Mythos 5.2 | `anthropic/claude-mythos-5.2` | 1,000,000 | 128,000 | $8.00 | $40.00 | — | schema |
| Anthropic: Claude Opus 4.1 | `anthropic/claude-opus-4.1` | 200,000 | 32,000 | $15.00 | $75.00 | — | — |
| Anthropic: Claude Opus 4.5 | `anthropic/claude-opus-4.5` | 200,000 | 64,000 | $5.00 | $25.00 | — | schema |
| Anthropic: Claude Opus 4.6 | `anthropic/claude-opus-4.6` | 1,000,000 | 128,000 | $5.00 | $25.00 | — | schema |
| Anthropic: Claude Opus 4.7 | `anthropic/claude-opus-4.7` | 1,000,000 | 128,000 | $5.00 | $25.00 | — | schema |
| Anthropic: Claude Opus 4.8 | `anthropic/claude-opus-4.8` | 1,000,000 | 128,000 | $5.00 | $25.00 | — | schema |
| Anthropic: Claude Opus 5 | `anthropic/claude-opus-5` | 1,000,000 | 128,000 | $5.00 | $25.00 | 44 | schema |
| Anthropic: Claude Opus 5.5 | `anthropic/claude-opus-5.5` | 1,000,000 | 128,000 | $4.00 | $20.00 | 59 | schema |
| Anthropic: Claude Sonnet 4.5 | `anthropic/claude-sonnet-4.5` | 1,000,000 | 64,000 | $3.00 | $15.00 | — | schema |
| Anthropic: Claude Sonnet 4.6 | `anthropic/claude-sonnet-4.6` | 1,000,000 | 128,000 | $3.00 | $15.00 | — | schema |
| Anthropic: Claude Sonnet 5 | `anthropic/claude-sonnet-5` | 1,000,000 | 128,000 | $2.00 | $10.00 | — | schema |
| Anthropic: Claude Sonnet 5.5 | `anthropic/claude-sonnet-5.5` | 1,000,000 | 128,000 | $2.00 | $10.00 | 55 | schema |

### Baidu (2)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Baidu: ERNIE-5.5-Flash-Preview | `baidu/ernie-5.5-flash-preview` | 1,024,000 | 921,600 | $0.280 | $1.13 | 31 | schema |
| Baidu: ERNIE-Light-DT-1.0 | `baidu/ernie-light-dt-1.0-intl` | 1,024,000 | 131,072 | $1.13 | $3.94 | — | schema |

### ByteDance (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| ByteDance: UI-TARS 7B  | `bytedance/ui-tars-1.5-7b` | 128,000 | 2,048 | $0.100 | $0.200 | — | schema |

### bytedance-seed (3)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| ByteDance Seed: Seed 2.1 Turbo | `bytedance-seed/seed-2-1-turbo` | 262,144 | 235,929 | $0.500 | $2.50 | — | schema |
| ByteDance Seed: Seed-2.0-Lite | `bytedance-seed/seed-2.0-lite` | 262,144 | 131,072 | $0.250 | $2.00 | — | schema |
| ByteDance Seed: Seed-2.0-Mini | `bytedance-seed/seed-2.0-mini` | 262,144 | 131,072 | $0.100 | $0.400 | — | schema |

### cognitivecomputations (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Venice: Uncensored | `cognitivecomputations/dolphin-mistral-24b-venice-edition` | 128,000 | 8,192 | $0.200 | $0.900 | — | object |

### Cohere (5)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Cohere: Command A | `cohere/command-a` | 256,000 | 8,192 | $2.50 | $10.00 | — | schema |
| Cohere: Command A+ | `cohere/command-a-plus` | 192,000 | 64,000 | $0.300 | $1.50 | 6 | schema |
| Cohere: Command R (08-2024) | `cohere/command-r-08-2024` | 128,000 | 4,000 | $0.150 | $0.600 | — | schema |
| Cohere: Command R+ (08-2024) | `cohere/command-r-plus-08-2024` | 128,000 | 4,000 | $2.50 | $10.00 | — | schema |
| Cohere: Command R7B (12-2024) | `cohere/command-r7b-12-2024` | 128,000 | 4,000 | $0.037 | $0.150 | — | schema |

### DeepSeek (15)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| DeepSeek: DeepSeek V3 | `deepseek/deepseek-chat` | 163,840 | 16,384 | $0.320 | $0.890 | — | schema |
| DeepSeek: DeepSeek V3 0324 | `deepseek/deepseek-chat-v3-0324` | 163,840 | 147,456 | $0.250 | $1.00 | — | schema |
| DeepSeek: DeepSeek V3.1 | `deepseek/deepseek-chat-v3.1` | 163,840 | 147,456 | $0.250 | $0.950 | — | schema |
| DeepSeek: DeepSeek V3.1 Terminus | `deepseek/deepseek-v3.1-terminus` | 163,840 | 147,456 | $0.270 | $1.00 | — | schema |
| DeepSeek: DeepSeek V3.2 | `deepseek/deepseek-v3.2` | 163,840 | 65,536 | $0.280 | $0.420 | — | schema |
| DeepSeek: DeepSeek V3.2 Exp | `deepseek/deepseek-v3.2-exp` | 163,840 | 147,456 | $0.270 | $0.410 | — | schema |
| DeepSeek: DeepSeek V4 Flash 0423 | `deepseek/deepseek-v4-flash` | 1,048,576 | 393,216 | $0.090 | $0.180 | — | schema |
| DeepSeek: DeepSeek V4 Flash 0731 | `deepseek/deepseek-v4-flash-0731` | 1,048,576 | 384,000 | $0.060 | $0.180 | — | schema |
| DeepSeek: DeepSeek V4 Flash Vision Exp | `deepseek/deepseek-v4-flash-vision-exp` | 1,048,576 | 262,144 | $0.216 | $0.647 | — | schema |
| DeepSeek: DeepSeek V4 Pro 0423 | `deepseek/deepseek-v4-pro` | 1,048,576 | 393,216 | $0.890 | $1.51 | 21 | schema |
| DeepSeek: DeepSeek V4 Pro 0813 | `deepseek/deepseek-v4-pro-0813` | 1,048,576 | 393,216 | $0.550 | $2.00 | 23 | schema |
| DeepSeek: DeepSeek V4.1 Flash | `deepseek/deepseek-v4.1-flash` | 1,048,576 | 393,216 | $0.140 | $0.420 | — | schema |
| DeepSeek: DeepSeek V4.1 Flash 1017 | `deepseek/deepseek-v4.1-flash-1017` | 1,048,576 | 393,216 | $0.150 | $0.600 | 32 | schema |
| DeepSeek: DeepSeek V4.1 Flash 1017 (TEE) | `deepseek/deepseek-v4.1-flash-1017:tee` | 1,048,576 | 943,718 | $0.300 | $1.20 | 32 | schema |
| DeepSeek: R1 0528 | `deepseek/deepseek-r1-0528` | 163,840 | 32,768 | $0.500 | $2.15 | — | schema |

### elorian (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Elorian: Glimpse | `elorian/glimpse` | 262,144 | 256,000 | $0.600 | $3.00 | — | schema |

### fireworks (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Fireworks: Ember-1 | `fireworks/ember-1` | 1,048,576 | 943,718 | $3.00 | $15.00 | — | schema |

### Google (36)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Google: Gemini 2.5 Flash Lite | `google/gemini-2.5-flash-lite` | 1,048,576 | 65,535 | $0.100 | $0.400 | — | schema |
| Google: Gemini 2.5 Pro Preview 06-05 | `google/gemini-2.5-pro-preview` | 1,048,576 | 65,536 | $1.25 | $10.00 | — | schema |
| Google: Gemini 3 Flash Preview | `google/gemini-3-flash-preview` | 1,048,576 | 65,536 | $0.500 | $3.00 | — | schema |
| Google: Gemini 3.1 Flash Lite | `google/gemini-3.1-flash-lite` | 1,048,576 | 65,536 | $0.250 | $1.50 | — | schema |
| Google: Gemini 3.1 Flash Lite Preview | `google/gemini-3.1-flash-lite-preview` | 1,048,576 | 65,536 | $0.250 | $1.50 | 6 | schema |
| Google: Gemini 3.1 Pro Preview | `google/gemini-3.1-pro-preview` | 1,048,576 | 65,536 | $2.00 | $12.00 | — | schema |
| Google: Gemini 3.1 Pro Preview Custom Tools | `google/gemini-3.1-pro-preview-customtools` | 1,048,576 | 65,536 | $2.00 | $12.00 | — | schema |
| Google: Gemini 3.5 Flash | `google/gemini-3.5-flash` | 1,048,576 | 65,536 | $1.50 | $9.00 | — | schema |
| Google: Gemini 3.5 Flash Lite | `google/gemini-3.5-flash-lite` | 1,048,576 | 65,536 | $0.300 | $2.50 | 12 | schema |
| Google: Gemini 3.6 Flash | `google/gemini-3.6-flash` | 1,048,576 | 65,536 | $0.750 | $3.75 | — | schema |
| Google: Gemini 3.7 Flash | `google/gemini-3.7-flash` | 1,048,576 | 65,536 | $0.750 | $3.75 | — | schema |
| Google: Gemini 3.8 Flash | `google/gemini-3.8-flash` | 1,048,576 | 65,536 | $0.825 | $4.12 | 31 | schema |
| Google: Gemini 4 Argon | `google/gemini-4-argon` | 1,048,576 | 943,718 | $4.00 | $20.00 | 51 | schema |
| Google: Gemini 4 Carbon | `google/gemini-4-carbon` | 1,048,576 | 943,718 | $4.00 | $20.00 | 60 | schema |
| Google: Gemini 4 Hydrogen | `google/gemini-4-hydrogen` | 1,048,576 | 943,718 | $1.50 | $7.50 | 54 | schema |
| Google: Gemini 4 Neon | `google/gemini-4-neon` | 1,048,576 | 943,718 | $3.00 | $15.00 | 62 | schema |
| Google: Gemini Omni 1.1 Flash | `google/gemini-omni-1.1-flash` | 131,072 | 65,536 | $1.50 | $9.00 | — | — |
| Google: Gemini Omni 1.2 Flash | `google/gemini-omni-1.2-flash` | 131,072 | 65,536 | $1.50 | $9.00 | — | — |
| Google: Gemma 2 27B | `google/gemma-2-27b-it` | 8,192 | 2,048 | $0.650 | $0.650 | — | schema |
| Google: Gemma 3 12B | `google/gemma-3-12b-it` | 131,072 | 16,384 | $0.050 | $0.150 | — | schema |
| Google: Gemma 3 27B | `google/gemma-3-27b-it` | 131,072 | 16,384 | $0.080 | $0.160 | — | schema |
| Google: Gemma 3 4B | `google/gemma-3-4b-it` | 131,072 | 16,384 | $0.050 | $0.100 | — | schema |
| Google: Gemma 4 26B A4B  | `google/gemma-4-26b-a4b-it` | 262,144 | 235,929 | $0.068 | $0.202 | 4 | schema |
| Google: Gemma 4 26B A4B  (TEE) | `google/gemma-4-26b-a4b-it:tee` | 262,144 | 65,536 | $0.032 | $0.117 | 4 | schema |
| Google: Gemma 4 31B | `google/gemma-4-31b-it` | 262,144 | 16,384 | $0.200 | $0.400 | 4 | schema |
| Google: Gemma 4 31B (TEE) | `google/gemma-4-31b-it:tee` | 131,072 | 65,536 | $0.096 | $0.296 | 4 | schema |
| Google: Lyria 3 Clip Preview | `google/lyria-3-clip-preview` | 1,048,576 | 65,536 | free | free | — | object |
| Google: Lyria 3 Pro Preview | `google/lyria-3-pro-preview` | 1,048,576 | 65,536 | free | free | — | object |
| Google: Nano Banana (Gemini 2.5 Flash Image) | `google/gemini-2.5-flash-image` | 32,768 | 8,192 | $0.300 | $2.50 | — | schema |
| Google: Nano Banana 2 (Gemini 3.1 Flash Image Preview) | `google/gemini-3.1-flash-image-preview` | 65,536 | 58,982 | $0.500 | $3.00 | — | schema |
| Google: Nano Banana 2 (Gemini 3.1 Flash Image) | `google/gemini-3.1-flash-image` | 131,072 | 32,768 | $0.500 | $3.00 | — | schema |
| Google: Nano Banana 2 Lite (Gemini 3.1 Flash Lite Image) | `google/gemini-3.1-flash-lite-image` | 65,536 | 58,982 | $0.250 | $1.50 | — | object |
| Google: Nano Banana 2.1 | `google/gemini-nano-banana-2.1` | 65,536 | 58,982 | $1.50 | $7.50 | — | schema |
| Google: Nano Banana 3 | `google/gemini-nano-banana-3` | 131,072 | 65,536 | $1.50 | $7.50 | — | — |
| Google: Nano Banana Pro (Gemini 3 Pro Image Preview) | `google/gemini-3-pro-image-preview` | 65,536 | 32,768 | $2.00 | $12.00 | — | schema |
| Google: Nano Banana Pro (Gemini 3 Pro Image) | `google/gemini-3-pro-image` | 131,072 | 32,768 | $2.00 | $12.00 | — | schema |

### gryphe (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| MythoMax 13B | `gryphe/mythomax-l2-13b` | 4,096 | 3,686 | $0.080 | $0.110 | — | schema |

### ibm-granite (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| IBM: Granite 4.2 8B | `ibm-granite/granite-4.2-8b` | 131,072 | 117,964 | $0.060 | $0.150 | — | schema |

### InclusionAI (6)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| inclusionAI: Ling 3.0 Flash | `inclusionai/ling-3.0-flash` | 262,144 | 32,768 | $0.021 | $0.063 | — | schema |
| inclusionAI: Ling 3.0 Flash VL | `inclusionai/ling-3.0-flash-vl` | 131,072 | 32,768 | $0.060 | $0.180 | — | schema |
| inclusionAI: Ling 3.1 Flash | `inclusionai/ling-3.1-flash` | 1,048,576 | 262,144 | $0.300 | $0.900 | 30 | schema |
| inclusionAI: Ling 3.2 Air | `inclusionai/ling-3.2-air` | 262,144 | 32,768 | $0.500 | $1.00 | 23 | — |
| inclusionAI: Ling 3.2 Flash | `inclusionai/ling-3.2-flash` | 262,144 | 235,929 | $0.300 | $0.900 | 33 | schema |
| inclusionAI: LingSante 3.1 Air VL | `inclusionai/lingsante-3.1-air-vl` | 131,072 | 32,768 | $0.120 | $0.360 | — | schema |

### inference-net (2)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Inference.net: Schematron V2 Small | `inference-net/schematron-v2-small` | 128,000 | 8,192 | $0.050 | $0.230 | — | schema |
| Inference.net: Schematron V2 Turbo | `inference-net/schematron-v2-turbo` | 128,000 | 8,192 | $0.030 | $0.150 | — | schema |

### kt (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| KT: Mi:dm K 3.0 Pro | `kt/midm-k-3.0-pro` | 261,795 | 235,615 | $0.200 | $0.800 | 11 | schema |

### Liquid AI (2)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| LiquidAI: LFM2.5-24B-A2B | `liquid/lfm-2.5-24b-a2b` | 128,000 | 8,192 | $0.050 | $0.700 | — | schema |
| LiquidAI: LFM3-1.7B | `liquid/lfm-3-1.7b` | 262,144 | 8,192 | $0.080 | $0.200 | 6 | schema |

### Meta (9)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Meta: Muse Ember | `meta/muse-ember` | 1,048,576 | 943,718 | $0.100 | $0.500 | 36 | schema |
| Meta: Muse Glimmer 30B | `meta/muse-glimmer-30b` | 131,072 | 16,384 | $0.300 | $1.20 | 6 | schema |
| Meta: Muse Spark 1.1 | `meta/muse-spark-1.1` | 1,048,576 | 943,718 | $1.25 | $4.25 | — | schema |
| Meta: Muse Spark 1.2 | `meta/muse-spark-1.2` | 1,048,576 | 943,718 | $1.25 | $4.25 | — | schema |
| Meta: Muse Spark 1.2 Contributor | `meta/muse-spark-1.2-contributor` | 1,048,576 | 943,718 | $0.100 | $0.200 | — | schema |
| Meta: Muse Spark 1.3 | `meta/muse-spark-1.3` | 1,048,576 | 943,718 | $1.25 | $4.25 | 37 | schema |
| Meta: Muse Spark 1.3 Contributor | `meta/muse-spark-1.3-contributor` | 1,048,576 | 943,718 | $0.100 | $0.200 | — | schema |
| Meta: Muse Spark Open | `meta/muse-spark-open` | 1,048,576 | 943,718 | $1.25 | $4.25 | 25 | schema |
| Meta: Muse Wonder | `meta/muse-wonder` | 1,048,576 | 943,718 | $4.00 | $20.00 | 44 | schema |

### Meta (7)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Meta: Llama 3.1 70B Instruct | `meta-llama/llama-3.1-70b-instruct` | 131,072 | 8,192 | $0.720 | $0.720 | — | — |
| Meta: Llama 3.1 8B Instruct | `meta-llama/llama-3.1-8b-instruct` | 131,072 | 117,964 | $0.050 | $0.080 | — | schema |
| Meta: Llama 3.2 3B Instruct | `meta-llama/llama-3.2-3b-instruct` | 131,072 | 117,964 | $0.050 | $0.330 | — | schema |
| Meta: Llama 3.3 70B Instruct | `meta-llama/llama-3.3-70b-instruct` | 131,072 | 32,768 | $0.590 | $0.790 | — | schema |
| Meta: Llama 4 Maverick | `meta-llama/llama-4-maverick` | 524,288 | 32,768 | $0.350 | $1.00 | — | schema |
| Meta: Llama 4 Scout | `meta-llama/llama-4-scout` | 1,310,720 | 16,384 | $0.100 | $0.300 | — | schema |
| Meta: Llama Guard 4 12B | `meta-llama/llama-guard-4-12b` | 163,840 | 16,384 | $0.180 | $0.180 | — | — |

### microsoft (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Microsoft: Phi 4 | `microsoft/phi-4` | 16,384 | 14,745 | $0.070 | $0.140 | — | schema |

### MiniMax (5)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| MiniMax: MiniMax M2.5 | `minimax/minimax-m2.5` | 65,536 | 58,982 | $0.300 | $1.20 | — | schema |
| MiniMax: MiniMax M2.7 | `minimax/minimax-m2.7` | 196,608 | 131,072 | $0.600 | $1.80 | — | — |
| MiniMax: MiniMax M3 | `minimax/minimax-m3` | 1,048,576 | 512,000 | $0.300 | $1.20 | 19 | schema |
| MiniMax: MiniMax M3.1 Flash | `minimax/minimax-m3.1-flash` | 1,048,576 | 524,288 | $0.150 | $0.600 | 29 | schema |
| MiniMax: MiniMax M4 | `minimax/minimax-m4` | 1,000,000 | 524,288 | $0.800 | $3.10 | 47 | object |

### Mistral AI (14)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Mistral: Codestral 2508 | `mistralai/codestral-2508` | 256,000 | 204,800 | $0.300 | $0.900 | — | schema |
| Mistral: Ministral 3 14B 2512 | `mistralai/ministral-14b-2512` | 262,144 | 209,715 | $0.200 | $0.200 | — | schema |
| Mistral: Ministral 3 3B 2512 | `mistralai/ministral-3b-2512` | 131,072 | 104,857 | $0.100 | $0.100 | — | schema |
| Mistral: Ministral 3 8B 2512 | `mistralai/ministral-8b-2512` | 262,144 | 209,715 | $0.150 | $0.150 | — | schema |
| Mistral: Mistral Large 3 2512 | `mistralai/mistral-large-2512` | 262,144 | 209,715 | $0.500 | $1.50 | — | schema |
| Mistral: Mistral Large 4 | `mistralai/mistral-large-4-0` | 1,048,576 | 262,144 | $0.700 | $2.10 | 26 | schema |
| Mistral: Mistral Medium 3.5 | `mistralai/mistral-medium-3-5` | 262,144 | 209,715 | $1.50 | $7.50 | 5 | schema |
| Mistral: Mistral Nemo | `mistralai/mistral-nemo` | 131,072 | 16,384 | $0.029 | $0.030 | — | schema |
| Mistral: Mistral Small 3 | `mistralai/mistral-small-24b-instruct-2501` | 32,768 | 16,384 | $0.050 | $0.080 | — | schema |
| Mistral: Mistral Small 3.1 24B | `mistralai/mistral-small-3.1-24b-instruct` | 128,000 | 102,400 | $0.351 | $0.555 | — | schema |
| Mistral: Mistral Small 3.2 24B | `mistralai/mistral-small-3.2-24b-instruct` | 131,072 | 16,384 | $0.075 | $0.200 | — | schema |
| Mistral: Mistral Small 4 | `mistralai/mistral-small-2603` | 262,144 | 209,715 | $0.150 | $0.600 | 4 | schema |
| Mistral: Pixtral Large 2502 | `mistralai/pixtral-large-2502` | 128,000 | 102,400 | $2.00 | $6.00 | — | — |
| Mistral: Voxtral Small 24B 2507 | `mistralai/voxtral-small-24b-2507` | 32,768 | 26,214 | $0.100 | $0.300 | — | schema |

### MoonshotAI (5)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| MoonshotAI: Kimi K2.5 | `moonshotai/kimi-k2.5` | 262,144 | 235,929 | $0.500 | $2.50 | — | schema |
| MoonshotAI: Kimi K2.6 | `moonshotai/kimi-k2.6` | 262,144 | 235,929 | $0.650 | $3.41 | — | schema |
| MoonshotAI: Kimi K2.7 Code | `moonshotai/kimi-k2.7-code` | 262,144 | 235,929 | $0.630 | $3.50 | — | schema |
| MoonshotAI: Kimi K3 | `moonshotai/kimi-k3` | 1,048,576 | 943,718 | $1.50 | $7.50 | 17 | schema |
| MoonshotAI: Kimi K3.1 Pro | `moonshotai/kimi-k3.1-pro` | 1,048,576 | 693,000 | $0.253 | $8.10 | 47 | schema |

### Morph (2)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Morph: Morph V3 Fast | `morph/morph-v3-fast` | 262,144 | 131,072 | $0.800 | $1.20 | — | schema |
| Morph: Morph V3 Large | `morph/morph-v3-large` | 262,144 | 131,072 | $0.900 | $1.90 | — | schema |

### motif-technologies (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Motif Technologies: Motif 3 | `motif-technologies/motif-3` | 262,144 | 235,929 | $0.300 | $1.20 | — | schema |

### nousresearch (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Nous: Hermes 4 405B | `nousresearch/hermes-4-405b` | 131,072 | 117,964 | $1.00 | $3.00 | — | schema |

### NVIDIA (6)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| NVIDIA: Nemotron 3 Nano 30B A3B | `nvidia/nemotron-3-nano-30b-a3b` | 262,144 | 235,929 | $0.060 | $0.240 | — | schema |
| NVIDIA: Nemotron 3 Super | `nvidia/nemotron-3-super-120b-a12b` | 262,144 | 16,384 | $0.075 | $0.400 | — | schema |
| NVIDIA: Nemotron 3 Ultra | `nvidia/nemotron-3-ultra-550b-a55b` | 262,144 | 235,929 | $0.300 | $1.20 | 12 | schema |
| NVIDIA: Nemotron 3.5 Lightning | `nvidia/nemotron-3.5-lightning` | 1,048,576 | 943,718 | $0.050 | $0.160 | 6 | schema |
| NVIDIA: Nemotron 3.5 Super VL | `nvidia/nemotron-3.5-super-vl` | 1,048,576 | 943,718 | $0.150 | $0.470 | 14 | schema |
| NVIDIA: Switchyard | `nvidia/switchyard` | 1,000,000 | — | variable | variable | — | — |

### OpenAI (56)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| OpenAI: GPT Audio | `openai/gpt-audio` | 128,000 | 16,384 | $2.50 | $10.00 | — | schema |
| OpenAI: GPT Audio Mini | `openai/gpt-audio-mini` | 128,000 | 16,384 | $0.600 | $2.40 | — | schema |
| OpenAI: GPT Chat Latest | `openai/gpt-chat-latest` | 400,000 | 128,000 | $5.00 | $30.00 | — | schema |
| OpenAI: GPT-4.1 | `openai/gpt-4.1` | 1,047,576 | 32,768 | $2.00 | $8.00 | — | schema |
| OpenAI: GPT-4.1 Mini | `openai/gpt-4.1-mini` | 1,047,576 | 32,768 | $0.400 | $1.60 | — | schema |
| OpenAI: GPT-4.1 Nano | `openai/gpt-4.1-nano` | 1,047,576 | 942,818 | $0.100 | $0.400 | — | schema |
| OpenAI: GPT-4o | `openai/gpt-4o` | 128,000 | 16,384 | $2.50 | $10.00 | — | schema |
| OpenAI: GPT-4o (2024-05-13) | `openai/gpt-4o-2024-05-13` | 128,000 | 4,096 | $5.00 | $15.00 | — | schema |
| OpenAI: GPT-4o (2024-08-06) | `openai/gpt-4o-2024-08-06` | 128,000 | 16,384 | $2.50 | $10.00 | — | schema |
| OpenAI: GPT-4o (2024-11-20) | `openai/gpt-4o-2024-11-20` | 128,000 | 16,384 | $2.50 | $10.00 | — | schema |
| OpenAI: GPT-4o-mini | `openai/gpt-4o-mini` | 128,000 | 16,384 | $0.150 | $0.600 | — | schema |
| OpenAI: GPT-4o-mini (2024-07-18) | `openai/gpt-4o-mini-2024-07-18` | 128,000 | 16,384 | $0.150 | $0.600 | — | schema |
| OpenAI: GPT-5 | `openai/gpt-5` | 400,000 | 128,000 | $1.25 | $10.00 | — | schema |
| OpenAI: GPT-5 Mini | `openai/gpt-5-mini` | 400,000 | 360,000 | $0.250 | $2.00 | — | schema |
| OpenAI: GPT-5 Nano | `openai/gpt-5-nano` | 400,000 | 360,000 | $0.050 | $0.400 | — | schema |
| OpenAI: GPT-5.1 | `openai/gpt-5.1` | 400,000 | 128,000 | $1.25 | $10.00 | — | schema |
| OpenAI: GPT-5.1-Codex | `openai/gpt-5.1-codex` | 400,000 | 128,000 | $1.25 | $10.00 | — | schema |
| OpenAI: GPT-5.1-Codex-Max | `openai/gpt-5.1-codex-max` | 400,000 | 128,000 | $1.25 | $10.00 | — | schema |
| OpenAI: GPT-5.1-Codex-Mini | `openai/gpt-5.1-codex-mini` | 400,000 | 128,000 | $0.250 | $2.00 | — | schema |
| OpenAI: GPT-5.2 | `openai/gpt-5.2` | 400,000 | 128,000 | $1.75 | $14.00 | — | schema |
| OpenAI: GPT-5.2 Chat | `openai/gpt-5.2-chat` | 128,000 | 32,000 | $1.75 | $14.00 | — | schema |
| OpenAI: GPT-5.2 Pro | `openai/gpt-5.2-pro` | 400,000 | 128,000 | $21.00 | $168.00 | — | schema |
| OpenAI: GPT-5.2-Codex | `openai/gpt-5.2-codex` | 400,000 | 128,000 | $1.75 | $14.00 | — | schema |
| OpenAI: GPT-5.3-Codex | `openai/gpt-5.3-codex` | 400,000 | 128,000 | $1.75 | $14.00 | — | schema |
| OpenAI: GPT-5.4 | `openai/gpt-5.4` | 1,050,000 | 128,000 | $2.50 | $15.00 | — | schema |
| OpenAI: GPT-5.4 Image 2 | `openai/gpt-5.4-image-2` | 272,000 | 128,000 | $8.00 | $15.00 | — | schema |
| OpenAI: GPT-5.4 Mini | `openai/gpt-5.4-mini` | 400,000 | 128,000 | $0.750 | $4.50 | — | schema |
| OpenAI: GPT-5.4 Nano | `openai/gpt-5.4-nano` | 400,000 | 128,000 | $0.200 | $1.25 | — | schema |
| OpenAI: GPT-5.4 Pro | `openai/gpt-5.4-pro` | 1,050,000 | 128,000 | $30.00 | $180.00 | — | schema |
| OpenAI: GPT-5.5 | `openai/gpt-5.5` | 1,050,000 | 128,000 | $5.00 | $30.00 | — | schema |
| OpenAI: GPT-5.5 Pro | `openai/gpt-5.5-pro` | 1,050,000 | 128,000 | $30.00 | $180.00 | — | schema |
| OpenAI: GPT-5.6 Cyber | `openai/gpt-5.6-cyber` | 400,000 | 128,000 | $12.50 | $75.00 | — | schema |
| OpenAI: GPT-5.6 Luna | `openai/gpt-5.6-luna` | 1,050,000 | 128,000 | $0.200 | $1.20 | 24 | schema |
| OpenAI: GPT-5.6 Luna Pro | `openai/gpt-5.6-luna-pro` | 1,050,000 | 128,000 | $0.200 | $1.20 | — | schema |
| OpenAI: GPT-5.6 Sol | `openai/gpt-5.6-sol` | 1,050,000 | 128,000 | $5.50 | $33.00 | — | schema |
| OpenAI: GPT-5.6 Sol Pro | `openai/gpt-5.6-sol-pro` | 1,050,000 | 128,000 | $5.00 | $30.00 | — | schema |
| OpenAI: GPT-5.6 Terra | `openai/gpt-5.6-terra` | 1,050,000 | 128,000 | $2.00 | $12.00 | 32 | schema |
| OpenAI: GPT-5.6 Terra Pro | `openai/gpt-5.6-terra-pro` | 1,050,000 | 128,000 | $2.00 | $12.00 | — | schema |
| OpenAI: GPT-6 Astra | `openai/gpt-6-astra` | 1,050,000 | 128,000 | $10.00 | $50.00 | 57 | schema |
| OpenAI: GPT-6 Astra Pro | `openai/gpt-6-astra-pro` | 1,050,000 | 128,000 | $10.00 | $50.00 | — | schema |
| OpenAI: GPT-6 Luna | `openai/gpt-6-luna` | 1,050,000 | 128,000 | $0.100 | $0.500 | 28 | schema |
| OpenAI: GPT-6 Luna Pro | `openai/gpt-6-luna-pro` | 1,050,000 | 128,000 | $0.100 | $0.500 | — | schema |
| OpenAI: GPT-6 Sol | `openai/gpt-6-sol` | 1,050,000 | 128,000 | $2.00 | $10.00 | 44 | schema |
| OpenAI: GPT-6 Sol Pro | `openai/gpt-6-sol-pro` | 1,050,000 | 128,000 | $2.00 | $10.00 | — | schema |
| OpenAI: GPT-6.1 Sol | `openai/gpt-6.1-sol` | 1,050,000 | 128,000 | $2.00 | $10.00 | 55 | schema |
| OpenAI: GPT-6.1 Sol Pro | `openai/gpt-6.1-sol-pro` | 1,050,000 | 128,000 | $2.00 | $10.00 | — | schema |
| OpenAI: GPT-6.1 Terra | `openai/gpt-6.1-terra` | 1,050,000 | 128,000 | $1.00 | $5.00 | 51 | schema |
| OpenAI: GPT-6.1 Terra Pro | `openai/gpt-6.1-terra-pro` | 1,050,000 | 128,000 | $1.00 | $5.00 | — | schema |
| OpenAI: GPT-6.2 Astra | `openai/gpt-6.2-astra` | 1,050,000 | 128,000 | $8.00 | $40.00 | 62 | schema |
| OpenAI: GPT-6.2 Astra Pro | `openai/gpt-6.2-astra-pro` | 1,050,000 | 128,000 | $8.00 | $40.00 | — | schema |
| OpenAI: GPT-6.2 Sol | `openai/gpt-6.2-sol` | 1,050,000 | 128,000 | $2.00 | $10.00 | 57 | schema |
| OpenAI: GPT-6.2 Sol Pro | `openai/gpt-6.2-sol-pro` | 1,050,000 | 128,000 | $2.00 | $10.00 | — | schema |
| OpenAI: GPT-6.3 Astra | `openai/gpt-6.3-astra` | 1,050,000 | 128,000 | $8.00 | $40.00 | 64 | schema |
| OpenAI: gpt-oss-120b | `openai/gpt-oss-120b` | 131,072 | 117,964 | $0.090 | $0.360 | 4 | schema |
| OpenAI: gpt-oss-20b | `openai/gpt-oss-20b` | 131,072 | 117,964 | $0.030 | $0.130 | — | schema |
| OpenAI: gpt-oss-safeguard-20b | `openai/gpt-oss-safeguard-20b` | 131,072 | 65,536 | $0.170 | $0.360 | — | schema |

### OpenRouter (7)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Auto Code | `openrouter/auto-code` | 2,000,000 | 128,000 | variable | variable | — | schema |
| Auto Router | `openrouter/auto` | 2,000,000 | 128,000 | variable | variable | — | schema |
| Auto Router (Beta) | `openrouter/auto-beta` | 2,000,000 | 128,000 | variable | variable | — | schema |
| Body Builder (beta) | `openrouter/bodybuilder` | 128,000 | — | variable | variable | — | — |
| Free Models Router | `openrouter/free` | 200,000 | — | free | free | — | schema |
| OpenRouter: Fusion | `openrouter/fusion` | 1,000,000 | — | variable | variable | — | — |
| Pareto Code Router | `openrouter/pareto-code` | 2,000,000 | — | variable | variable | — | schema |

### particle-ai (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Particle AI: Particle-1 | `particle-ai/particle-1` | 1,048,576 | 943,718 | $0.070 | $0.500 | — | schema |

### perceptron (2)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Perceptron: Perceptron Mk1 | `perceptron/perceptron-mk1` | 32,768 | 8,192 | $0.150 | $1.50 | — | schema |
| Perceptron: Perceptron Mk1.5 | `perceptron/perceptron-mk1.5` | 36,864 | 8,192 | $0.150 | $1.50 | — | schema |

### Perplexity (5)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Perplexity: Sonar | `perplexity/sonar` | 127,072 | 114,364 | $1.00 | $1.00 | — | — |
| Perplexity: Sonar Deep Research | `perplexity/sonar-deep-research` | 128,000 | 115,200 | $2.00 | $8.00 | — | — |
| Perplexity: Sonar Pro | `perplexity/sonar-pro` | 200,000 | 8,000 | $3.00 | $15.00 | — | — |
| Perplexity: Sonar Pro Search | `perplexity/sonar-pro-search` | 200,000 | 8,000 | $3.00 | $15.00 | — | schema |
| Perplexity: Sonar Reasoning Pro | `perplexity/sonar-reasoning-pro` | 128,000 | 115,200 | $2.00 | $8.00 | — | — |

### prism-ml (2)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| PrismML: Ternary Bonsai 2 27B | `prism-ml/ternary-bonsai-2-27b` | 262,144 | 32,768 | $0.075 | $0.500 | — | schema |
| PrismML: Ternary Bonsai 2 9B | `prism-ml/ternary-bonsai-2-9b` | 262,144 | 65,536 | $0.080 | $0.130 | — | schema |

### Qwen (44)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Qwen2.5 72B Instruct | `qwen/qwen-2.5-72b-instruct` | 32,768 | 16,384 | $0.360 | $0.400 | — | schema |
| Qwen2.5 Coder 32B Instruct | `qwen/qwen-2.5-coder-32b-instruct` | 32,768 | 29,491 | $0.660 | $1.00 | — | object |
| Qwen: Qwen-Plus | `qwen/qwen-plus` | 1,000,000 | 32,768 | $0.260 | $0.780 | — | schema |
| Qwen: Qwen2.5 VL 72B Instruct | `qwen/qwen2.5-vl-72b-instruct` | 128,000 | 115,200 | $0.800 | $1.00 | — | schema |
| Qwen: Qwen3 14B | `qwen/qwen3-14b` | 40,960 | 16,384 | $0.120 | $0.240 | — | schema |
| Qwen: Qwen3 235B A22B Instruct 2507 | `qwen/qwen3-235b-a22b-2507` | 262,144 | 16,384 | $0.090 | $0.550 | — | schema |
| Qwen: Qwen3 30B A3B | `qwen/qwen3-30b-a3b` | 40,960 | 16,384 | $0.120 | $0.500 | — | schema |
| Qwen: Qwen3 30B A3B Instruct 2507 | `qwen/qwen3-30b-a3b-instruct-2507` | 262,144 | 235,929 | $0.100 | $0.300 | — | schema |
| Qwen: Qwen3 32B | `qwen/qwen3-32b` | 131,072 | 16,384 | $0.080 | $0.280 | — | schema |
| Qwen: Qwen3 Coder 30B A3B Instruct | `qwen/qwen3-coder-30b-a3b-instruct` | 262,144 | 235,929 | $0.150 | $0.600 | — | schema |
| Qwen: Qwen3 Coder 480B A35B | `qwen/qwen3-coder` | 262,144 | 65,536 | $0.300 | $1.00 | — | schema |
| Qwen: Qwen3 Coder Flash | `qwen/qwen3-coder-flash` | 1,000,000 | 65,536 | $0.195 | $0.975 | — | object |
| Qwen: Qwen3 Coder Next | `qwen/qwen3-coder-next` | 262,144 | 235,929 | $0.120 | $0.800 | — | schema |
| Qwen: Qwen3 Next 80B A3B Instruct | `qwen/qwen3-next-80b-a3b-instruct` | 262,144 | 16,384 | $0.090 | $1.10 | — | schema |
| Qwen: Qwen3 VL 235B A22B Instruct | `qwen/qwen3-vl-235b-a22b-instruct` | 262,144 | 16,384 | $0.200 | $0.880 | — | schema |
| Qwen: Qwen3 VL 30B A3B Instruct | `qwen/qwen3-vl-30b-a3b-instruct` | 262,144 | 16,384 | $0.150 | $0.600 | — | schema |
| Qwen: Qwen3 VL 8B Instruct | `qwen/qwen3-vl-8b-instruct` | 262,144 | 235,929 | $0.250 | $0.750 | — | schema |
| Qwen: Qwen3.5 397B A17B | `qwen/qwen3.5-397b-a17b` | 262,144 | 64,000 | $0.600 | $3.60 | — | schema |
| Qwen: Qwen3.5 Plus 2026-02-15 | `qwen/qwen3.5-plus-02-15` | 1,000,000 | 65,536 | $0.260 | $1.56 | — | schema |
| Qwen: Qwen3.5 Plus 2026-04-20 | `qwen/qwen3.5-plus-20260420` | 1,000,000 | 65,536 | $0.300 | $1.80 | — | schema |
| Qwen: Qwen3.5-122B-A10B | `qwen/qwen3.5-122b-a10b` | 262,144 | 65,536 | $0.260 | $2.08 | — | schema |
| Qwen: Qwen3.5-27B | `qwen/qwen3.5-27b` | 262,144 | 81,920 | $0.260 | $2.60 | — | schema |
| Qwen: Qwen3.5-27B (TEE) | `qwen/qwen3.5-27b:tee` | 262,144 | 235,929 | $0.180 | $1.50 | — | schema |
| Qwen: Qwen3.5-35B-A3B | `qwen/qwen3.5-35b-a3b` | 262,144 | 81,920 | $0.140 | $1.00 | — | schema |
| Qwen: Qwen3.5-9B | `qwen/qwen3.5-9b` | 262,144 | 40,960 | $0.082 | $0.120 | — | schema |
| Qwen: Qwen3.5-Flash | `qwen/qwen3.5-flash-02-23` | 1,000,000 | 65,536 | $0.065 | $0.260 | — | schema |
| Qwen: Qwen3.6 27B | `qwen/qwen3.6-27b` | 262,144 | 65,536 | $0.249 | $2.43 | — | schema |
| Qwen: Qwen3.6 27B (TEE) | `qwen/qwen3.6-27b:tee` | 262,144 | 65,536 | $0.249 | $2.43 | — | schema |
| Qwen: Qwen3.6 35B A3B | `qwen/qwen3.6-35b-a3b` | 262,144 | 65,536 | $0.117 | $0.878 | — | schema |
| Qwen: Qwen3.6 Flash | `qwen/qwen3.6-flash` | 1,000,000 | 65,536 | $0.188 | $1.12 | — | schema |
| Qwen: Qwen3.6 Plus | `qwen/qwen3.6-plus` | 1,000,000 | 65,536 | $0.325 | $1.95 | — | schema |
| Qwen: Qwen3.7 Flash | `qwen/qwen3.7-flash` | 1,000,000 | 65,536 | $0.030 | $0.130 | — | object |
| Qwen: Qwen3.7 Max | `qwen/qwen3.7-max` | 1,000,000 | 131,072 | $1.48 | $4.42 | — | schema |
| Qwen: Qwen3.7 Plus | `qwen/qwen3.7-plus` | 1,000,000 | 131,072 | $0.221 | $0.881 | — | schema |
| Qwen: Qwen3.8 2.4T A95B | `qwen/qwen3.8-2.4t-a95b` | 1,000,000 | 900,000 | $2.00 | $6.00 | — | schema |
| Qwen: Qwen3.8 27B | `qwen/qwen3.8-27b` | 1,024,000 | 65,536 | $0.040 | $1.35 | 20 | schema |
| Qwen: Qwen3.8 27B (TEE) | `qwen/qwen3.8-27b:tee` | 262,144 | 65,536 | $0.060 | $1.25 | 20 | schema |
| Qwen: Qwen3.8 Flash | `qwen/qwen3.8-flash` | 1,000,000 | 131,072 | $0.150 | $0.470 | 28 | schema |
| Qwen: Qwen3.8 Max (0902) | `qwen/qwen3.8-max-0902` | 1,000,000 | 131,072 | $2.00 | $6.00 | 34 | schema |
| Qwen: Qwen3.8 Max Prime | `qwen/qwen3.8-max-prime` | 1,000,000 | 131,072 | $4.00 | $12.00 | — | schema |
| Qwen: Qwen3.8 Omni Flash | `qwen/qwen3.8-omni-flash` | 1,000,000 | 131,072 | $0.150 | $0.470 | — | schema |
| Qwen: Qwen4 35B A3B | `qwen/qwen4-35b-a3b` | 1,048,576 | 65,536 | $0.024 | $0.144 | 25 | schema |
| Qwen: Qwen4 35B A3B (TEE) | `qwen/qwen4-35b-a3b:tee` | 1,048,576 | 65,536 | $0.029 | $0.175 | 25 | schema |
| Qwen: Qwen4 Max | `qwen/qwen4-max` | 1,000,000 | 131,072 | $1.42 | $4.27 | 43 | schema |

### radixark (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| RadixArk: DaisyRose 27B | `radixark/daisyrose-27b` | 262,144 | 235,929 | $0.150 | $1.88 | — | schema |

### reflection (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Reflection: Beam 1.0 501B A23B | `reflection/beam-1.0-501b-a23b` | 1,048,576 | 943,718 | $0.300 | $1.00 | 18 | schema |

### rekaai (2)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Reka Edge | `rekaai/reka-edge` | 16,384 | 14,745 | $0.100 | $0.100 | — | schema |
| Reka Flash 3 | `rekaai/reka-flash-3` | 65,536 | 58,982 | $0.100 | $0.200 | — | schema |

### relace (2)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Relace: Relace Apply 3 | `relace/relace-apply-3` | 256,000 | 128,000 | $0.850 | $1.25 | — | — |
| Relace: Relace Search | `relace/relace-search` | 256,000 | 128,000 | $1.00 | $3.00 | — | object |

### ricursiveai (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Ricursive: Ripple 65B Preview | `ricursiveai/ripple-65b-preview` | 131,072 | 117,964 | $0.200 | $0.600 | — | schema |

### Sakana AI (4)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Sakana: Fugu Max | `sakana/fugu-max` | 1,000,000 | 128,000 | $2.00 | $6.00 | — | schema |
| Sakana: Fugu Ultra | `sakana/fugu-ultra` | 1,000,000 | 128,000 | $5.00 | $30.00 | — | schema |
| Sakana: Fugu Ultra v2 | `sakana/fugu-ultra-v2` | 1,000,000 | 128,000 | $5.00 | $30.00 | — | schema |
| Sakana: Sakana Namazu | `sakana/sakana-namazu` | 262,144 | 65,536 | $1.90 | $6.00 | — | schema |

### sao10k (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Sao10K: Llama 3 8B Lunaris | `sao10k/l3-lunaris-8b` | 8,192 | 7,372 | $0.040 | $0.050 | — | schema |

### ScaleDown (2)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| ScaleDown: Extract | `scaledown/extract` | 1,000,000 | 900,000 | $0.040 | free | — | — |
| ScaleDown: Summarize | `scaledown/summarize` | 1,000,000 | 4,000 | $0.040 | free | — | — |

### StepFun (2)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| StepFun: Step 3.7 Flash | `stepfun/step-3.7-flash` | 256,000 | 230,400 | $0.200 | $1.15 | — | schema |
| StepFun: Step 5 | `stepfun/step-5` | 1,048,576 | 64,000 | $1.00 | $2.70 | 40 | schema |

### Tencent (5)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Tencent: Hy-MT2-1.8B | `tencent/hy-mt2-1.8b` | 8,192 | 4,096 | $0.044 | $0.177 | — | — |
| Tencent: Hy-MT2-30B-A3B | `tencent/hy-mt2-30b-a3b` | 8,192 | 4,096 | $0.074 | $0.295 | — | schema |
| Tencent: Hy-MT2-7B | `tencent/hy-mt2-7b` | 8,192 | 4,096 | $0.074 | $0.295 | — | schema |
| Tencent: Hy4 | `tencent/hy4` | 1,048,576 | 65,536 | $0.417 | $1.25 | 35 | schema |
| Tencent: Hy4 flash | `tencent/hy4-flash` | 1,048,576 | 65,536 | $0.070 | $0.281 | 24 | schema |

### thedrummer (3)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| TheDrummer: Cydonia 24B V4.1 | `thedrummer/cydonia-24b-v4.1` | 131,072 | 117,964 | $0.300 | $0.500 | — | schema |
| TheDrummer: Skyfall 36B V2 | `thedrummer/skyfall-36b-v2` | 32,768 | 29,491 | $0.550 | $0.800 | — | schema |
| TheDrummer: UnslopNemo 12B | `thedrummer/unslopnemo-12b` | 1,024,000 | 819,200 | $0.400 | $0.400 | — | schema |

### Thinking Machines (5)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Thinking Machines: Inkling | `thinkingmachines/inkling` | 1,048,576 | 262,144 | $1.20 | $5.00 | 13 | — |
| Thinking Machines: Inkling 2 Mini | `thinkingmachines/inkling-2-mini` | 1,048,576 | 65,536 | $0.060 | $0.240 | 20 | schema |
| Thinking Machines: Inkling 2 Mini (TEE) | `thinkingmachines/inkling-2-mini:tee` | 262,144 | 65,536 | $0.024 | $0.097 | 20 | schema |
| Thinking Machines: Inkling 2 Small | `thinkingmachines/inkling-2-small` | 1,048,576 | 943,718 | $0.300 | $1.00 | 31 | schema |
| Thinking Machines: Inkling Small | `thinkingmachines/inkling-small` | 524,288 | 262,144 | $0.450 | $1.20 | 13 | — |

### tngtech (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| TNG: DeepSeek R1T2 Chimera | `tngtech/deepseek-r1t2-chimera` | 131,072 | 32,768 | $1.00 | $2.62 | — | — |

### typesafe (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| TypeSafe: Jev Router | `typesafe/jev-router` | 1,000,000 | 128,000 | variable | variable | — | schema |

### Upstage (3)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Upstage: Solar Mini 4.5 | `upstage/solar-mini-4-5` | 524,288 | 131,072 | $0.010 | $0.040 | 24 | schema |
| Upstage: Solar Pro 4 | `upstage/solar-pro4` | 524,288 | 131,072 | $0.150 | $0.600 | 14 | schema |
| Upstage: Solar Pro 4 Contributor | `upstage/solar-pro-4-contributor` | 524,288 | 131,072 | $0.090 | $0.360 | — | schema |

### writer (1)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Writer: Palmyra X5 | `writer/palmyra-x5` | 1,040,000 | 8,192 | $0.600 | $6.00 | — | — |

### xAI (6)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| SpaceXSI: Grok 4.20 | `x-ai/grok-4.20` | 2,000,000 | 1,800,000 | $1.25 | $2.50 | — | schema |
| SpaceXSI: Grok 4.20 Multi-Agent | `x-ai/grok-4.20-multi-agent` | 2,000,000 | 1,800,000 | $1.25 | $2.50 | — | schema |
| SpaceXSI: Grok 4.3 | `x-ai/grok-4.3` | 1,000,000 | 900,000 | $1.25 | $2.50 | — | schema |
| SpaceXSI: Grok 4.5 | `x-ai/grok-4.5` | 500,000 | 450,000 | $2.00 | $6.00 | — | schema |
| SpaceXSI: Grok 4.6 | `x-ai/grok-4.6` | 500,000 | 450,000 | $2.00 | $6.00 | 31 | schema |
| SpaceXSI: Grok 4.7 | `x-ai/grok-4.7` | 500,000 | 450,000 | $2.00 | $6.00 | 35 | schema |

### Xiaomi (4)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Xiaomi: MiMo-V2.6-Flash | `xiaomi/mimo-v2.6-flash` | 1,048,576 | 131,072 | $0.140 | $0.280 | 27 | schema |
| Xiaomi: MiMo-V2.6-Flash-MOPD | `xiaomi/mimo-v2.6-flash-mopd` | 1,048,576 | 32,768 | $0.500 | $1.00 | — | — |
| Xiaomi: MiMo-V2.6-Pro | `xiaomi/mimo-v2.6-pro` | 1,048,576 | 131,072 | $0.435 | $0.870 | 30 | schema |
| Xiaomi: MiMo-V2.6-Pro-UltraSpeed | `xiaomi/mimo-v2.6-pro-ultraspeed` | 1,048,576 | 131,072 | $4.35 | $8.70 | — | schema |

### Z.ai (20)

| Model | ID | Context | Max out | $ in/M | $ out/M | AA | JSON |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Z.ai: GLM 4.5 | `z-ai/glm-4.5` | 131,072 | 98,304 | $0.600 | $2.20 | — | object |
| Z.ai: GLM 4.5 Air | `z-ai/glm-4.5-air` | 131,072 | 98,304 | $0.200 | $1.10 | — | — |
| Z.ai: GLM 4.5V | `z-ai/glm-4.5v` | 65,536 | 16,384 | $0.600 | $1.80 | — | object |
| Z.ai: GLM 4.6 | `z-ai/glm-4.6` | 202,752 | 131,072 | $0.500 | $2.00 | — | schema |
| Z.ai: GLM 4.6V | `z-ai/glm-4.6v` | 131,072 | 32,768 | $0.300 | $0.900 | — | — |
| Z.ai: GLM 4.7 | `z-ai/glm-4.7` | 202,752 | 131,072 | $0.400 | $1.75 | — | schema |
| Z.ai: GLM 4.7 Flash | `z-ai/glm-4.7-flash` | 131,072 | 117,964 | $0.061 | $0.400 | — | schema |
| Z.ai: GLM 5 | `z-ai/glm-5` | 204,800 | 131,072 | $1.00 | $3.20 | — | schema |
| Z.ai: GLM 5 Turbo | `z-ai/glm-5-turbo` | 202,752 | 131,072 | $1.20 | $4.00 | — | object |
| Z.ai: GLM 5.1 | `z-ai/glm-5.1` | 204,800 | 131,072 | $0.939 | $2.95 | — | schema |
| Z.ai: GLM 5.1 (TEE) | `z-ai/glm-5.1:tee` | 202,752 | 65,535 | $0.940 | $2.95 | — | schema |
| Z.ai: GLM 5.2 | `z-ai/glm-5.2` | 1,048,576 | 943,718 | $0.620 | $2.42 | — | schema |
| Z.ai: GLM 5.3 | `z-ai/glm-5.3` | 1,048,576 | 943,718 | $0.070 | $1.40 | 32 | schema |
| Z.ai: GLM 5.3 Flash | `z-ai/glm-5.3-flash` | 1,048,576 | 131,072 | $0.074 | $0.240 | 28 | schema |
| Z.ai: GLM 5.3 Flash (TEE) | `z-ai/glm-5.3-flash:tee` | 1,048,576 | 943,718 | $0.080 | $0.500 | 28 | schema |
| Z.ai: GLM 5.3 FlashX | `z-ai/glm-5.3-flashx` | 1,048,576 | 131,072 | $0.370 | $1.25 | — | schema |
| Z.ai: GLM 5.3 FlashX Legal | `z-ai/glm-5.3-flashx-legal` | 1,048,576 | 131,072 | $0.370 | $1.25 | — | schema |
| Z.ai: GLM 5.3 Prime | `z-ai/glm-5.3-prime` | 1,000,000 | 131,072 | $1.68 | $5.28 | — | object |
| Z.ai: GLM 5.4 | `z-ai/glm-5.4` | 1,048,576 | 943,718 | $1.40 | $4.40 | 42 | schema |
| Z.ai: GLM 5V Turbo | `z-ai/glm-5v-turbo` | 202,752 | 131,072 | $1.20 | $4.00 | — | object |

### Batch variants (88)

Half-price asynchronous endpoints. Not used by the interactive app.

| Model | ID | Context | Max out | $ in/M | $ out/M |
| --- | --- | ---: | ---: | ---: | ---: |
| Anthropic: Claude Fable 5.1 (batch) | `anthropic/claude-fable-5.1:batch` | 1,000,000 | 128,000 | $5.00 | $25.00 |
| Anthropic: Claude Fable 5.2 (batch) | `anthropic/claude-fable-5.2:batch` | 1,000,000 | 128,000 | $4.00 | $20.00 |
| Anthropic: Claude Fable 5 (batch) | `anthropic/claude-fable-5:batch` | 1,000,000 | 128,000 | $5.00 | $25.00 |
| Anthropic: Claude Haiku 4.5 (batch) | `anthropic/claude-haiku-4.5:batch` | 200,000 | 64,000 | $0.500 | $2.50 |
| Anthropic: Claude Haiku 5.5 (batch) | `anthropic/claude-haiku-5.5:batch` | 1,000,000 | 128,000 | $0.050 | $0.250 |
| Anthropic: Claude Opus 4.1 (batch) | `anthropic/claude-opus-4.1:batch` | 200,000 | 32,000 | $7.50 | $37.50 |
| Anthropic: Claude Opus 4.5 (batch) | `anthropic/claude-opus-4.5:batch` | 200,000 | 64,000 | $2.50 | $12.50 |
| Anthropic: Claude Opus 4.6 (batch) | `anthropic/claude-opus-4.6:batch` | 1,000,000 | 128,000 | $2.50 | $12.50 |
| Anthropic: Claude Opus 4.7 (batch) | `anthropic/claude-opus-4.7:batch` | 1,000,000 | 128,000 | $2.50 | $12.50 |
| Anthropic: Claude Opus 4.8 (batch) | `anthropic/claude-opus-4.8:batch` | 1,000,000 | 128,000 | $2.50 | $12.50 |
| Anthropic: Claude Opus 5.5 (batch) | `anthropic/claude-opus-5.5:batch` | 1,000,000 | 128,000 | $2.00 | $10.00 |
| Anthropic: Claude Opus 5 (batch) | `anthropic/claude-opus-5:batch` | 1,000,000 | 128,000 | $2.50 | $12.50 |
| Anthropic: Claude Sonnet 4.6 (batch) | `anthropic/claude-sonnet-4.6:batch` | 1,000,000 | 128,000 | $1.50 | $7.50 |
| Anthropic: Claude Sonnet 5.5 (batch) | `anthropic/claude-sonnet-5.5:batch` | 1,000,000 | 128,000 | $1.00 | $5.00 |
| Anthropic: Claude Sonnet 5 (batch) | `anthropic/claude-sonnet-5:batch` | 1,000,000 | 128,000 | $1.00 | $5.00 |
| DeepSeek: DeepSeek V4 Flash 0731 (batch) | `deepseek/deepseek-v4-flash-0731:batch` | 1,048,576 | 384,000 | $0.048 | $0.144 |
| DeepSeek: DeepSeek V4.1 Flash 1017 (batch) | `deepseek/deepseek-v4.1-flash-1017:batch` | 1,048,576 | 943,718 | $0.035 | $0.149 |
| DeepSeek: DeepSeek V4.1 Flash (batch) | `deepseek/deepseek-v4.1-flash:batch` | 1,048,576 | 384,000 | $0.050 | $0.150 |
| Google: Gemini 3 Flash Preview (batch) | `google/gemini-3-flash-preview:batch` | 1,048,576 | 65,536 | $0.250 | $1.50 |
| Google: Nano Banana 2 Lite (Gemini 3.1 Flash Lite Image) (batch) | `google/gemini-3.1-flash-lite-image:batch` | 65,536 | 58,982 | $0.125 | $0.750 |
| Google: Gemini 3.1 Flash Lite (batch) | `google/gemini-3.1-flash-lite:batch` | 1,048,576 | 65,536 | $0.125 | $0.750 |
| Google: Gemini 3.1 Pro Preview (batch) | `google/gemini-3.1-pro-preview:batch` | 1,048,576 | 65,536 | $1.00 | $6.00 |
| Google: Gemini 3.5 Flash Lite (batch) | `google/gemini-3.5-flash-lite:batch` | 1,048,576 | 65,536 | $0.150 | $1.25 |
| Google: Gemini 3.5 Flash (batch) | `google/gemini-3.5-flash:batch` | 1,048,576 | 65,536 | $0.750 | $4.50 |
| Google: Gemini 3.6 Flash (batch) | `google/gemini-3.6-flash:batch` | 1,048,576 | 65,536 | $0.375 | $1.88 |
| Google: Gemini 3.7 Flash (batch) | `google/gemini-3.7-flash:batch` | 1,048,576 | 65,536 | $0.375 | $1.88 |
| Google: Gemini 3.8 Flash (batch) | `google/gemini-3.8-flash:batch` | 1,048,576 | 65,536 | $0.375 | $1.88 |
| Google: Gemini 4 Argon (batch) | `google/gemini-4-argon:batch` | 1,048,576 | 32,768 | $2.00 | $10.00 |
| Google: Gemini 4 Carbon (batch) | `google/gemini-4-carbon:batch` | 1,048,576 | 943,718 | $2.00 | $10.00 |
| Google: Gemini 4 Hydrogen (batch) | `google/gemini-4-hydrogen:batch` | 1,048,576 | 943,718 | $0.750 | $3.75 |
| Google: Gemini 4 Neon (batch) | `google/gemini-4-neon:batch` | 1,048,576 | 943,718 | $1.50 | $7.50 |
| Google: Nano Banana 2.1 (batch) | `google/gemini-nano-banana-2.1:batch` | 65,536 | 58,982 | $0.750 | $3.75 |
| Meta: Muse Glimmer 30B (batch) | `meta/muse-glimmer-30b:batch` | 131,072 | 16,384 | $0.240 | $0.960 |
| MiniMax: MiniMax M3 (batch) | `minimax/minimax-m3:batch` | 524,288 | 512,000 | $0.224 | $0.880 |
| Mistral: Codestral 2508 (batch) | `mistralai/codestral-2508:batch` | 256,000 | 204,800 | $0.150 | $0.450 |
| Mistral: Ministral 3 8B 2512 (batch) | `mistralai/ministral-8b-2512:batch` | 262,144 | 209,715 | $0.075 | $0.075 |
| Mistral: Mistral Large 3 2512 (batch) | `mistralai/mistral-large-2512:batch` | 262,144 | 209,715 | $0.250 | $0.750 |
| Mistral: Mistral Medium 3.5 (batch) | `mistralai/mistral-medium-3-5:batch` | 262,144 | 209,715 | $0.750 | $3.75 |
| Mistral: Mistral Small 4 (batch) | `mistralai/mistral-small-2603:batch` | 262,144 | 209,715 | $0.075 | $0.300 |
| MoonshotAI: Kimi K3.1 Pro (batch) | `moonshotai/kimi-k3.1-pro:batch` | 1,048,576 | 943,718 | $0.372 | $5.58 |
| MoonshotAI: Kimi K3 (batch) | `moonshotai/kimi-k3:batch` | 1,048,576 | 16,384 | $2.28 | $11.40 |
| Morph: Morph V3 Fast (batch) | `morph/morph-v3-fast:batch` | 81,920 | 38,000 | $0.400 | $0.600 |
| Morph: Morph V3 Large (batch) | `morph/morph-v3-large:batch` | 262,144 | 131,072 | $0.450 | $0.950 |
| OpenAI: GPT-4.1 Mini (batch) | `openai/gpt-4.1-mini:batch` | 1,047,576 | 32,768 | $0.200 | $0.800 |
| OpenAI: GPT-4.1 (batch) | `openai/gpt-4.1:batch` | 1,047,576 | 32,768 | $1.00 | $4.00 |
| OpenAI: GPT-4o-mini (batch) | `openai/gpt-4o-mini:batch` | 128,000 | 16,384 | $0.075 | $0.300 |
| OpenAI: GPT-4o (batch) | `openai/gpt-4o:batch` | 128,000 | 16,384 | $1.25 | $5.00 |
| OpenAI: GPT-5.1 (batch) | `openai/gpt-5.1:batch` | 400,000 | 128,000 | $0.625 | $5.00 |
| OpenAI: GPT-5.2 Pro (batch) | `openai/gpt-5.2-pro:batch` | 400,000 | 128,000 | $10.50 | $84.00 |
| OpenAI: GPT-5.2 (batch) | `openai/gpt-5.2:batch` | 400,000 | 128,000 | $0.875 | $7.00 |
| OpenAI: GPT-5.4 Mini (batch) | `openai/gpt-5.4-mini:batch` | 400,000 | 128,000 | $0.375 | $2.25 |
| OpenAI: GPT-5.4 Nano (batch) | `openai/gpt-5.4-nano:batch` | 400,000 | 128,000 | $0.100 | $0.625 |
| OpenAI: GPT-5.4 Pro (batch) | `openai/gpt-5.4-pro:batch` | 1,050,000 | 128,000 | $15.00 | $90.00 |
| OpenAI: GPT-5.4 (batch) | `openai/gpt-5.4:batch` | 1,050,000 | 128,000 | $1.25 | $7.50 |
| OpenAI: GPT-5.5 Pro (batch) | `openai/gpt-5.5-pro:batch` | 1,050,000 | 128,000 | $15.00 | $90.00 |
| OpenAI: GPT-5.5 (batch) | `openai/gpt-5.5:batch` | 1,050,000 | 128,000 | $2.50 | $15.00 |
| OpenAI: GPT-5.6 Luna Pro (batch) | `openai/gpt-5.6-luna-pro:batch` | 1,050,000 | 128,000 | $0.100 | $0.600 |
| OpenAI: GPT-5.6 Luna (batch) | `openai/gpt-5.6-luna:batch` | 1,050,000 | 128,000 | $0.100 | $0.600 |
| OpenAI: GPT-5.6 Sol Pro (batch) | `openai/gpt-5.6-sol-pro:batch` | 1,050,000 | 128,000 | $2.50 | $15.00 |
| OpenAI: GPT-5.6 Sol (batch) | `openai/gpt-5.6-sol:batch` | 1,050,000 | 128,000 | $2.50 | $15.00 |
| OpenAI: GPT-5.6 Terra Pro (batch) | `openai/gpt-5.6-terra-pro:batch` | 1,050,000 | 128,000 | $1.00 | $6.00 |
| OpenAI: GPT-5.6 Terra (batch) | `openai/gpt-5.6-terra:batch` | 1,050,000 | 128,000 | $1.00 | $6.00 |
| OpenAI: GPT-6 Astra Pro (batch) | `openai/gpt-6-astra-pro:batch` | 1,050,000 | 128,000 | $5.00 | $25.00 |
| OpenAI: GPT-6 Astra (batch) | `openai/gpt-6-astra:batch` | 1,050,000 | 128,000 | $5.00 | $25.00 |
| OpenAI: GPT-6 Luna Pro (batch) | `openai/gpt-6-luna-pro:batch` | 1,050,000 | 128,000 | $0.050 | $0.250 |
| OpenAI: GPT-6 Luna (batch) | `openai/gpt-6-luna:batch` | 1,050,000 | 128,000 | $0.050 | $0.250 |
| OpenAI: GPT-6 Sol Pro (batch) | `openai/gpt-6-sol-pro:batch` | 1,050,000 | 128,000 | $1.00 | $5.00 |
| OpenAI: GPT-6 Sol (batch) | `openai/gpt-6-sol:batch` | 1,050,000 | 128,000 | $1.00 | $5.00 |
| OpenAI: GPT-6.1 Sol Pro (batch) | `openai/gpt-6.1-sol-pro:batch` | 1,050,000 | 128,000 | $1.00 | $5.00 |
| OpenAI: GPT-6.1 Sol (batch) | `openai/gpt-6.1-sol:batch` | 1,050,000 | 128,000 | $1.00 | $5.00 |
| OpenAI: GPT-6.1 Terra Pro (batch) | `openai/gpt-6.1-terra-pro:batch` | 1,050,000 | 128,000 | $0.500 | $2.50 |
| OpenAI: GPT-6.1 Terra (batch) | `openai/gpt-6.1-terra:batch` | 1,050,000 | 128,000 | $0.500 | $2.50 |
| OpenAI: GPT-6.2 Astra Pro (batch) | `openai/gpt-6.2-astra-pro:batch` | 1,050,000 | 128,000 | $4.00 | $20.00 |
| OpenAI: GPT-6.2 Astra (batch) | `openai/gpt-6.2-astra:batch` | 1,050,000 | 128,000 | $4.00 | $20.00 |
| OpenAI: GPT-6.2 Sol Pro (batch) | `openai/gpt-6.2-sol-pro:batch` | 1,050,000 | 128,000 | $1.00 | $5.00 |
| OpenAI: GPT-6.2 Sol (batch) | `openai/gpt-6.2-sol:batch` | 1,050,000 | 128,000 | $1.00 | $5.00 |
| OpenAI: GPT-6.3 Astra (batch) | `openai/gpt-6.3-astra:batch` | 1,050,000 | 128,000 | $4.00 | $20.00 |
| OpenAI: gpt-oss-120b (batch) | `openai/gpt-oss-120b:batch` | 131,072 | 117,964 | $0.030 | $0.136 |
| OpenAI: gpt-oss-20b (batch) | `openai/gpt-oss-20b:batch` | 131,072 | 117,964 | $0.024 | $0.112 |
| Qwen: Qwen3.7 Plus (batch) | `qwen/qwen3.7-plus:batch` | 262,144 | 131,072 | $0.230 | $0.920 |
| Qwen: Qwen3.8 27B (batch) | `qwen/qwen3.8-27b:batch` | 262,144 | 235,929 | $0.160 | $2.00 |
| Qwen: Qwen3.8 Max (0902) (batch) | `qwen/qwen3.8-max-0902:batch` | 262,144 | 131,072 | $1.15 | $3.45 |
| Thinking Machines: Inkling Small (batch) | `thinkingmachines/inkling-small:batch` | 524,288 | 262,144 | $0.360 | $0.960 |
| SpaceXSI: Grok 4.3 (batch) | `x-ai/grok-4.3:batch` | 1,000,000 | 900,000 | $1.00 | $2.00 |
| SpaceXSI: Grok 4.6 (batch) | `x-ai/grok-4.6:batch` | 500,000 | 450,000 | $1.60 | $4.80 |
| SpaceXSI: Grok 4.7 (batch) | `x-ai/grok-4.7:batch` | 500,000 | 450,000 | $1.60 | $4.80 |
| Z.ai: GLM 5.3 Flash (batch) | `z-ai/glm-5.3-flash:batch` | 1,048,576 | 943,717 | $0.023 | $0.068 |
| Z.ai: GLM 5.3 (batch) | `z-ai/glm-5.3:batch` | 1,048,576 | 943,717 | $0.280 | $1.25 |

### Free variants (11)

Rate-limited experiments; not recommended as a configured default.

| Model | ID | Context | Max out | $ in/M | $ out/M |
| --- | --- | ---: | ---: | ---: | ---: |
| Google: Gemma 4 26B A4B  (free) | `google/gemma-4-26b-a4b-it:free` | 262,144 | 32,768 | free | free |
| Google: Gemma 4 31B (free) | `google/gemma-4-31b-it:free` | 262,144 | 32,768 | free | free |
| LiquidAI: LFM3-1.7B (free) | `liquid/lfm-3-1.7b:free` | 262,144 | 8,192 | free | free |
| Meta: Muse Ember 1.1 (free) | `meta/muse-ember-1.1:free` | 1,048,576 | 524,288 | free | free |
| NVIDIA: Nemotron 3 Nano Omni (free) | `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` | 256,000 | 65,536 | free | free |
| NVIDIA: Nemotron 3 Ultra (free) | `nvidia/nemotron-3-ultra-550b-a55b:free` | 1,000,000 | 65,536 | free | free |
| NVIDIA: Nemotron 3.5 Lightning (free) | `nvidia/nemotron-3.5-lightning:free` | 1,000,000 | 65,536 | free | free |
| NVIDIA: Nemotron 3.5 Super VL (free) | `nvidia/nemotron-3.5-super-vl:free` | 1,000,000 | 131,072 | free | free |
| Recursive: Flint 1.1 (free) | `recursive/flint-v1.1:free` | 262,144 | 235,929 | free | free |
| ScaleDown: Toolcall (free) | `scaledown/toolcall:free` | 1,000,000 | 900,000 | free | free |
| Recursive: Flint Latest (free) | `~recursive/flint-latest:free` | 262,144 | 235,929 | free | free |

### Pinned `-latest` aliases (25)

Aliases whose target changes; prefer a pinned slug for saved timelines.

| Model | ID | Context | Max out | $ in/M | $ out/M |
| --- | --- | ---: | ---: | ---: | ---: |
| Anthropic: Claude Fable Latest | `~anthropic/claude-fable-latest` | 1,000,000 | 128,000 | $8.00 | $40.00 |
| Anthropic: Claude Haiku Latest | `~anthropic/claude-haiku-latest` | 1,000,000 | 128,000 | $0.100 | $0.500 |
| Anthropic: Claude Opus Latest | `~anthropic/claude-opus-latest` | 1,000,000 | 128,000 | $4.00 | $20.00 |
| Anthropic: Claude Sonnet Latest | `~anthropic/claude-sonnet-latest` | 1,000,000 | 128,000 | $2.00 | $10.00 |
| DeepSeek: DeepSeek Flash Latest | `~deepseek/deepseek-flash-latest` | 1,048,576 | 384,000 | $0.026 | $0.260 |
| DeepSeek: DeepSeek Flash Latest (TEE) | `~deepseek/deepseek-flash-latest:tee` | 1,048,576 | 943,718 | $0.300 | $1.20 |
| DeepSeek: DeepSeek Pro Latest | `~deepseek/deepseek-pro-latest` | 1,048,576 | 393,216 | $0.549 | $1.65 |
| DeepSeek: DeepSeek V4 Flash Latest | `~deepseek/deepseek-v4-flash-latest` | 1,048,576 | 943,718 | $0.046 | $0.270 |
| Google: Gemini Carbon Latest | `~google/gemini-carbon-latest` | 1,048,576 | 943,718 | $4.00 | $20.00 |
| Google: Gemini Flash Latest | `~google/gemini-flash-latest` | 1,048,576 | 943,718 | $1.50 | $7.50 |
| Google: Gemini Hydrogen Latest | `~google/gemini-hydrogen-latest` | 1,048,576 | 943,718 | $1.50 | $7.50 |
| Google: Gemini Neon Latest | `~google/gemini-neon-latest` | 1,048,576 | 65,536 | $3.00 | $15.00 |
| Google: Gemini Pro Latest | `~google/gemini-pro-latest` | 1,048,576 | 943,718 | $4.00 | $20.00 |
| MoonshotAI: Kimi Latest | `~moonshotai/kimi-latest` | 1,048,576 | 943,718 | $0.192 | $15.90 |
| MoonshotAI: Kimi Pro Latest | `~moonshotai/kimi-pro-latest` | 1,048,576 | 693,000 | $0.253 | $8.10 |
| OpenAI: GPT Astra Latest | `~openai/gpt-astra-latest` | 1,050,000 | 128,000 | $8.00 | $40.00 |
| OpenAI: GPT Luna Latest | `~openai/gpt-luna-latest` | 1,050,000 | 128,000 | $0.100 | $0.500 |
| OpenAI: GPT Mini Latest | `~openai/gpt-mini-latest` | 400,000 | 128,000 | $0.750 | $4.50 |
| OpenAI: GPT Sol Latest | `~openai/gpt-sol-latest` | 1,050,000 | 128,000 | $2.00 | $10.00 |
| OpenAI: GPT Terra Latest | `~openai/gpt-terra-latest` | 1,050,000 | 128,000 | $1.00 | $5.00 |
| Pareto Latest | `~unbiased/pareto-latest` | 262,144 | — | variable | variable |
| xAI: Grok Latest | `~x-ai/grok-latest` | 500,000 | 450,000 | $2.00 | $6.00 |
| Z.ai: GLM Flash Latest | `~z-ai/glm-flash-latest` | 1,048,576 | 131,072 | $0.036 | $0.081 |
| Z.ai: GLM Flash Latest (TEE) | `~z-ai/glm-flash-latest:tee` | 1,048,576 | 943,718 | $0.080 | $0.500 |
| Z.ai: GLM Latest | `~z-ai/glm-latest` | 1,048,576 | 943,718 | $1.20 | $4.00 |

---

Generated by `tools/openrouter-models.py` from the public model list;
re-run it to refresh this snapshot.

Assisted-by: Claude Code (deepseek-flash, effort: high)
