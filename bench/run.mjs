#!/usr/bin/env node
/**
 * Offline prediction benchmark for dsh-composer-ghost-text.
 *
 * Modes:
 *   baseline  - 0.12 prompt, semanticCompression OFF (deterministic earlier brief)
 *   semantic  - 0.12 prompt, semanticCompression ON
 *   expanded  - wider context window (30 messages / 30000 chars), semantic OFF
 *   expanded-semantic - wider context window with semanticCompression ON
 *
 * All modes use the same model and reference messages. The only intended
 * difference between "baseline" and "semantic" is the optional semantic
 * briefing of earlier turns, so this is an ablation, not a total 0.11 vs 0.12
 * comparison. The expanded mode is an upper-bound context reference; the
 * expanded-semantic mode tests whether semantic compression adds anything on
 * top of the expanded window (only when an older turn is actually truncated).
 *
 * Usage:
 *   node bench/run.mjs [--modes baseline,semantic,expanded,expanded-semantic] [--case id]
 *                      [--cases-file bench/cases-long.json]
 *                      [--repeats N] [--out bench/results.json] [--dry-run]
 *
 * Runs only when an OpenCode Go credential is available for the eval account;
 * the key is read into memory and never written to results or stdout.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import {
  MAX_SUGGESTION_CHARS,
  PREDICTION_DEFAULTS,
  SEMANTIC_COMPRESSION_SYSTEM_PROMPT,
  SYSTEM_PROMPT,
  buildConversationContext,
  buildSemanticCompressionSource,
  buildSemanticCompressionUserPrompt,
  buildUserPrompt,
  sanitizeSemanticDigest,
  sanitizeSuggestion,
} from "../index.js";
import { SCORE_WEIGHTS, aggregateScores, normalizeText, scorePrediction } from "./score.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MODES = ["baseline", "semantic", "expanded", "expanded-semantic"];
const API_BASE = "https://opencode.ai/zen/go/v1";
const MODEL = "deepseek-v4.1-flash";
const TEMPERATURE = 0;
const MAX_TOKENS = 2048;
const REQUEST_TIMEOUT_MS = 60_000;
const RETRY_DELAYS_MS = [1_500, 4_000];
const CREDENTIAL_ENV_PREFIX = "DSH_OPENCODE_GO_ACCOUNT_";

const MODE_SETTINGS = {
  baseline: { ...PREDICTION_DEFAULTS, semanticCompression: false },
  semantic: { ...PREDICTION_DEFAULTS, semanticCompression: true },
  expanded: {
    ...PREDICTION_DEFAULTS,
    contextMessages: 30,
    contextChars: 30_000,
    semanticCompression: false,
  },
  "expanded-semantic": {
    ...PREDICTION_DEFAULTS,
    contextMessages: 30,
    contextChars: 30_000,
    semanticCompression: true,
  },
};

function parseArgs(argv) {
  const options = {
    modes: DEFAULT_MODES,
    caseId: null,
    casesFile: path.join(HERE, "cases.json"),
    repeats: 1,
    out: path.join(HERE, "results.json"),
    dryRun: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--modes") options.modes = String(argv[++index] ?? "").split(",").filter(Boolean);
    else if (arg === "--case") options.caseId = argv[++index];
    else if (arg === "--cases-file") options.casesFile = path.resolve(String(argv[++index] ?? ""));
    else if (arg === "--repeats") options.repeats = Number(argv[++index]);
    else if (arg === "--out") options.out = path.resolve(argv[++index]);
    else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: node bench/run.mjs [--modes baseline,semantic,expanded,expanded-semantic] [--case id] [--cases-file file] [--repeats N] [--out file] [--dry-run]",
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  for (const mode of options.modes) {
    if (!MODE_SETTINGS[mode]) throw new Error(`Unknown mode: ${mode}`);
  }
  if (!Number.isInteger(options.repeats) || options.repeats < 1 || options.repeats > 10) {
    throw new Error("--repeats must be an integer from 1 to 10");
  }
  return options;
}

function readCredential() {
  for (const [name, value] of Object.entries(process.env)) {
    if (name.startsWith(CREDENTIAL_ENV_PREFIX) && value) return { key: value, source: "environment" };
  }
  const candidates = [process.env.GHOST_BENCH_CREDENTIAL_FILE, path.join(os.homedir(), ".dsh", ".credentials.yaml")].filter(Boolean);
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    const pattern = /^\s*(DSH_OPENCODE_GO_ACCOUNT_[A-Za-z0-9]+)\s*:\s*(\S+)\s*$/;
    for (const line of lines) {
      const match = line.match(pattern);
      if (match) return { key: match[2].replace(/^['"]|['"]$/g, ""), source: "credentials-file" };
    }
  }
  return null;
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== "object") return null;
  const prompt = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0) || 0;
  const completion = Number(usage.completion_tokens ?? usage.output_tokens ?? 0) || 0;
  return {
    promptTokens: prompt,
    completionTokens: completion,
    totalTokens: Number(usage.total_tokens ?? prompt + completion) || prompt + completion,
    reasoningTokens: Number(usage.completion_tokens_details?.reasoning_tokens ?? usage.reasoning_tokens ?? 0) || 0,
    cachedTokens: Number(usage.prompt_tokens_details?.cached_tokens ?? usage.cached_tokens ?? 0) || 0,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createClient(credential, runId) {
  async function requestJson(body, attempt = 0) {
    let response;
    try {
      response = await fetch(`${API_BASE}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${credential.key}`,
          "x-opencode-session": `ghost-bench-${runId}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      if (attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        return requestJson(body, attempt + 1);
      }
      throw new Error(`eval request failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!response.ok && attempt < RETRY_DELAYS_MS.length && (response.status === 429 || response.status >= 500)) {
      await sleep(RETRY_DELAYS_MS[attempt]);
      return requestJson(body, attempt + 1);
    }
    const text = await response.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`eval response was not JSON (HTTP ${response.status})`);
    }
    if (!response.ok) {
      const detail = json?.error?.message ?? json?.error?.type ?? `HTTP ${response.status}`;
      throw new Error(`eval request failed: ${detail}`);
    }
    return json;
  }

  async function chat({ system, user, maxTokens = MAX_TOKENS }) {
    const startedAt = Date.now();
    const json = await requestJson({
      model: MODEL,
      temperature: TEMPERATURE,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    });
    const latencyMs = Date.now() - startedAt;
    const choice = Array.isArray(json.choices) ? json.choices[0] : null;
    return {
      content: typeof choice?.message?.content === "string" ? choice.message.content : "",
      finishReason: choice?.finish_reason ?? null,
      usage: normalizeUsage(json.usage),
      latencyMs,
    };
  }

  return { chat };
}

function matchLongRange(text, checks) {
  const normalized = normalizeText(text);
  const matched = [];
  const missing = [];
  for (const group of checks) {
    if (group.longRange !== true) continue;
    const alternatives = Array.isArray(group.any) ? group.any : [];
    const hit = alternatives.some((alt) => {
      const needle = normalizeText(alt);
      return needle.length > 0 && normalized.includes(needle);
    });
    (hit ? matched : missing).push(group.label);
  }
  return { matched: matched.length, total: matched.length + missing.length, matchedLabels: matched, missingLabels: missing };
}

function computeContextInputs(caseDef, settings) {
  const messages = caseDef.messages;
  const context = buildConversationContext(messages, {
    maxMessages: settings.contextMessages,
    maxContextChars: settings.contextChars,
  });
  return { messages, context };
}

function assemblePrompt(messages, context, settings, { earlierConversation, earlierIsSemantic = false }) {
  return buildUserPrompt(context.transcript, {
    toolSummary: "",
    predictionPreference: settings.predictionPreference ?? "",
    earlierConversation,
    earlierIsSemantic,
    userStyle: context.userStyle,
  });
}

function addUsage(target, usage) {
  if (!usage) return target;
  target.requests += usage.requests ?? 0;
  target.promptTokens += usage.promptTokens ?? 0;
  target.completionTokens += usage.completionTokens ?? 0;
  target.totalTokens += usage.totalTokens ?? 0;
  target.reasoningTokens += usage.reasoningTokens ?? 0;
  target.cachedTokens += usage.cachedTokens ?? 0;
  target.latencyMs += usage.latencyMs ?? 0;
  return target;
}

function summarizeUsage(entries) {
  const totals = {
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    reasoningTokens: 0,
    cachedTokens: 0,
    latencyMs: 0,
  };
  for (const entry of entries) {
    const parts = [entry.usage?.prediction, entry.usage?.semantic].filter(Boolean);
    for (const usage of parts) addUsage(totals, { ...usage, requests: 1 });
  }
  return {
    ...totals,
    averageCaseLatencyMs: entries.length === 0 ? 0 : Math.round(totals.latencyMs / entries.length),
  };
}

function summarize(results, mode) {
  const entries = results.filter((entry) => entry.mode === mode);
  const longEntries = entries.filter((entry) => entry.caseId !== "safari-short-regression");
  return {
    mode,
    cases: entries.length,
    semanticCalls: entries.filter((entry) => entry.earlierIsSemantic).length,
    aggregate: aggregateScores(entries),
    longCasesAggregate: aggregateScores(longEntries),
    usage: summarizeUsage(entries),
  };
}

async function runOne({ client, caseDef, mode, runId }) {
  const settings = MODE_SETTINGS[mode];
  const { messages, context } = computeContextInputs(caseDef, settings);
  const entry = {
    caseId: caseDef.id,
    title: caseDef.title,
    mode,
    runId,
    promptChars: 0,
    transcriptChars: context.transcript.length,
    earlierChars: context.earlierConversation.length,
    earlierLossy: context.earlierLossy,
    earlierIsSemantic: false,
    semantic: null,
    usage: { prediction: null, semantic: null },
    prediction: "",
    error: null,
    score: null,
  };
  let earlierConversation = context.earlierConversation;
  let earlierIsSemantic = false;

  if (settings.semanticCompression && context.earlierLossy) {
    const source = buildSemanticCompressionSource(messages, {
      beforeIndex: context.earlierStartIndex,
    });
    if (source) {
      try {
        const semanticPrompt = buildSemanticCompressionUserPrompt(source, {
          predictionPreference: settings.predictionPreference,
        });
        const semanticResponse = await client.chat({
          system: SEMANTIC_COMPRESSION_SYSTEM_PROMPT,
          user: semanticPrompt,
          maxTokens: MAX_TOKENS,
        });
        const digest = sanitizeSemanticDigest(semanticResponse.content);
        entry.semantic = {
          promptChars: semanticPrompt.length,
          sourceChars: source.length,
          chars: digest.length,
          digest: digest || null,
          finishReason: semanticResponse.finishReason,
          latencyMs: semanticResponse.latencyMs,
        };
        entry.usage.semantic = { ...semanticResponse.usage, latencyMs: semanticResponse.latencyMs };
        if (digest && semanticResponse.finishReason === "stop") {
          earlierConversation = digest;
          earlierIsSemantic = true;
        }
      } catch (error) {
        entry.error = `semantic: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
  }

  const prompt = assemblePrompt(messages, context, settings, {
    earlierConversation,
    earlierIsSemantic,
  });
  entry.promptChars = prompt.length;
  entry.earlierIsSemantic = earlierIsSemantic;
  entry.promptLongRange = matchLongRange(`${SYSTEM_PROMPT}\n${prompt}`, caseDef.checks);
  entry.semanticDigestLongRange = earlierIsSemantic
    ? matchLongRange(earlierConversation, caseDef.checks)
    : null;

  if (entry.error && entry.error.startsWith("semantic:")) {
    // Semantic compression is optional in production; a failure falls back to
    // the deterministic excerpt and the prediction still runs.
    entry.error = null;
  }

  try {
    const response = await client.chat({
      system: SYSTEM_PROMPT,
      user: prompt,
      maxTokens: MAX_TOKENS,
    });
    entry.usage.prediction = { ...response.usage, latencyMs: response.latencyMs };
    entry.finishReason = response.finishReason;
    entry.rawChars = response.content.length;
    if (response.finishReason !== "stop") {
      entry.error = `prediction did not finish cleanly (${response.finishReason ?? "no finish"})`;
    } else {
      entry.prediction = sanitizeSuggestion(response.content);
    }
  } catch (error) {
    entry.error = error instanceof Error ? error.message : String(error);
  }

  entry.score = scorePrediction(entry.prediction, caseDef, { maxChars: MAX_SUGGESTION_CHARS });
  return entry;
}

function printSummary(summaries) {
  const header = [
    "mode".padEnd(17),
    "sem".padStart(4),
    "cases".padStart(5),
    "valid".padStart(5),
    "facts".padStart(7),
    "long".padStart(8),
    "bigram".padStart(7),
    "length".padStart(7),
    "composite".padStart(9),
    "chars".padStart(6),
    "over".padStart(5),
    "promptTok".padStart(9),
    "outTok".padStart(7),
  ].join(" ");
  console.log(header);
  for (const item of summaries) {
    const a = item.aggregate;
    console.log(
      [
        item.mode.padEnd(17),
        String(item.semanticCalls).padStart(4),
        String(item.cases).padStart(5),
        String(a.valid).padStart(5),
        a.factRecall.toFixed(3).padStart(7),
        a.longRangeRecall === null ? "  n/a".padStart(8) : a.longRangeRecall.toFixed(3).padStart(8),
        a.bigramF1.toFixed(3).padStart(7),
        a.lengthFit.toFixed(3).padStart(7),
        a.composite.toFixed(3).padStart(9),
        String(a.avgChars).padStart(6),
        String(a.overLimit).padStart(5),
        String(item.usage.promptTokens).padStart(9),
        String(item.usage.completionTokens).padStart(7),
      ].join(" "),
    );
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const cases = JSON.parse(fs.readFileSync(options.casesFile, "utf8"));
  const selected = options.caseId ? cases.filter((item) => item.id === options.caseId) : cases;
  if (selected.length === 0) throw new Error(`No case matched: ${options.caseId}`);
  const packageInfo = JSON.parse(fs.readFileSync(path.join(HERE, "..", "package.json"), "utf8"));

  if (options.dryRun) {
    for (const mode of options.modes) {
      console.log(`\nMODE ${mode}`);
      for (const caseDef of selected) {
        const settings = MODE_SETTINGS[mode];
        const { messages, context } = computeContextInputs(caseDef, settings);
        const prompt = assemblePrompt(messages, context, settings, {
          earlierConversation: context.earlierConversation,
          earlierIsSemantic: false,
        });
        const coverage = matchLongRange(`${SYSTEM_PROMPT}\n${prompt}`, caseDef.checks);
        const omitted = coverage.missingLabels.join(" | ") || "-";
        console.log(
          `${caseDef.id.padEnd(27)} msgs=${String(caseDef.messages.length).padEnd(3)} transcript=${String(context.transcript.length).padStart(5)} earlier=${String(context.earlierConversation.length).padStart(4)} lossy=${String(context.earlierLossy).padEnd(5)} promptLongRange=${coverage.matched}/${coverage.total} omitted=[${omitted}]`,
        );
      }
    }
    return;
  }

  const credential = readCredential();
  if (!credential) {
    throw new Error(
      "No OpenCode Go eval credential found. Export a DSH_OPENCODE_GO_ACCOUNT_* variable, add one to ~/.dsh/.credentials.yaml, or set GHOST_BENCH_CREDENTIAL_FILE; see bench/README.md.",
    );
  }
  const runId = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
  const startedAt = new Date();
  const results = [];
  for (let repeat = 1; repeat <= options.repeats; repeat += 1) {
    const repeatRunId = options.repeats > 1 ? `${runId}r${repeat}` : runId;
    const client = createClient(credential, repeatRunId);
    for (const mode of options.modes) {
      for (const caseDef of selected) {
        process.stdout.write(`running ${mode} / ${caseDef.id}${options.repeats > 1 ? ` [repeat ${repeat}]` : ""} ... `);
        const entry = await runOne({ client, caseDef, mode, runId: repeatRunId });
        entry.repeat = repeat;
        results.push(entry);
        console.log(
          `${entry.score.factRecall.toFixed(2)} facts, long ${entry.score.longRange.matched}/${entry.score.longRange.total}, ${entry.score.chars} chars${entry.error ? `, ERROR: ${entry.error}` : ""}`,
        );
      }
    }
  }
  const summaries = options.modes.map((mode) => summarize(results, mode));
  const output = {
    meta: {
      generatedAt: new Date().toISOString(),
      startedAt: startedAt.toISOString(),
      pluginVersion: packageInfo.version,
      model: MODEL,
      endpoint: `${API_BASE}/chat/completions`,
      temperature: TEMPERATURE,
      maxTokens: MAX_TOKENS,
      maxSuggestionChars: MAX_SUGGESTION_CHARS,
      casesFile: path.relative(path.join(HERE, ".."), options.casesFile).replaceAll("\\", "/"),
      modes: options.modes,
      repeats: options.repeats,
      modeDescriptions: {
        baseline: "0.12 prompt, semanticCompression=false (deterministic earlier briefing; last 14 messages)",
        semantic: "0.12 prompt, semanticCompression=true (semantic briefing only when deterministic earlier turns are lossy)",
        expanded: "0.12 prompt, semanticCompression=false, contextMessages=30, contextChars=30000 (expanded context reference)",
        "expanded-semantic": "0.12 prompt, semanticCompression=true, contextMessages=30, contextChars=30000 (semantic compression on top of expanded; only runs if earlier turns are still lossy)",
      },
      scoreWeights: SCORE_WEIGHTS,
      caveats: [
        "Small, self-authored Chinese benchmark (6 long + 1 short); not a held-out or third-party evaluation.",
        "Rule/synonym-based fact recall with bigram overlap; a human judge or LLM judge is not used.",
        `Averaged over ${options.repeats} run(s) at temperature 0 per case and mode; small samples and model nondeterminism mean differences of a few points are not statistically robust.`,
        "Direct OpenCode Go HTTP API is used for repeatability; production uses DSH's provider call controls and may differ in latency.",
        "Baseline vs semantic isolates semanticCompression; both share the 0.12 prompt.",
        "Expanded-semantic isolates semanticCompression on top of the expanded window; on 16-turn cases the expanded tail leaves only one earlier turn, so semantic compression is normally not triggered there.",
      ],
    },
    summaries,
    results,
  };
  fs.mkdirSync(path.dirname(options.out), { recursive: true });
  fs.writeFileSync(options.out, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  console.log(`\nSaved ${path.relative(process.cwd(), options.out)} (${results.length} runs)`);
  printSummary(summaries);
}

main().catch((error) => {
  console.error(`benchmark failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
