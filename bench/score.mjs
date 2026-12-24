/**
 * Deterministic scoring helpers for the offline prediction benchmark.
 *
 * The score is intentionally transparent and cheap: it does not call a judge
 * model. `factRecall` checks whether the prediction expresses each essential
 * intent in the reference next message (via conservative synonym groups), and
 * `bigramF1` gives a soft bonus for phrasing similarity. `longRangeRecall`
 * reports the subset of required facts that are only available in older turns
 * which the default 0.11 context window would otherwise drop.
 */

export const SCORE_WEIGHTS = Object.freeze({
  factRecall: 0.7,
  bigramF1: 0.2,
  lengthFit: 0.1,
});

export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function characterLength(value) {
  return Array.from(String(value ?? "").trim()).length;
}

function bigrams(value) {
  const tokens = normalizeText(value).match(/[\u3400-\u9fff]|[a-z0-9]+/g) ?? [];
  const set = new Set();
  if (tokens.length === 1) set.add(tokens[0]);
  for (let index = 0; index < tokens.length - 1; index += 1) {
    set.add(`${tokens[index]}\u0000${tokens[index + 1]}`);
  }
  return set;
}

export function bigramF1(prediction, reference) {
  const predicted = bigrams(prediction);
  const expected = bigrams(reference);
  if (predicted.size === 0 || expected.size === 0) return 0;
  let overlap = 0;
  for (const value of predicted) {
    if (expected.has(value)) overlap += 1;
  }
  if (overlap === 0) return 0;
  const precision = overlap / predicted.size;
  const recall = overlap / expected.size;
  return (2 * precision * recall) / (precision + recall);
}

function groupMatches(normalized, group) {
  const alternatives = Array.isArray(group?.any) ? group.any : [];
  return alternatives.some((alternative) => {
    const needle = normalizeText(alternative);
    return needle.length > 0 && normalized.includes(needle);
  });
}

function recallOf(groups, normalized) {
  if (groups.length === 0) return { matched: 0, total: 0, value: null };
  const matched = groups.filter((group) => groupMatches(normalized, group)).length;
  return { matched, total: groups.length, value: matched / groups.length };
}

/**
 * @param {string} prediction Sanitized suggestion, or "" when no suggestion was shown.
 * @param {object} caseDef One benchmark case.
 * @param {{ maxChars?: number }} [options]
 */
export function scorePrediction(prediction, caseDef, options = {}) {
  const maxChars = options.maxChars ?? 240;
  const text = String(prediction ?? "");
  const normalized = normalizeText(text);
  const checks = Array.isArray(caseDef?.checks) ? caseDef.checks : [];
  const matchedLabels = [];
  const missingLabels = [];
  for (const group of checks) {
    if (groupMatches(normalized, group)) matchedLabels.push(group.label);
    else missingLabels.push(group.label);
  }
  const factRecallValue = checks.length === 0 ? 0 : matchedLabels.length / checks.length;
  const longGroups = checks.filter((group) => group.longRange === true);
  const longMatched = longGroups.filter((group) => groupMatches(normalized, group)).length;
  const longRangeRecallValue = longGroups.length === 0 ? null : longMatched / longGroups.length;
  const reference = String(caseDef?.reference ?? "");
  const referenceLength = characterLength(reference);
  const predictionLength = characterLength(text);
  const lengthFit =
    referenceLength === 0 ? 0 : Math.min(predictionLength, referenceLength) / Math.max(predictionLength, referenceLength);
  const similarity = bigramF1(text, reference);
  const valid = normalized.length > 0;
  const withinLimit = predictionLength <= maxChars;
  const composite = valid
    ? SCORE_WEIGHTS.factRecall * factRecallValue +
      SCORE_WEIGHTS.bigramF1 * similarity +
      SCORE_WEIGHTS.lengthFit * lengthFit
    : 0;
  return {
    valid,
    empty: !valid,
    withinLimit,
    chars: predictionLength,
    factRecall: Number(factRecallValue.toFixed(4)),
    longRangeRecall: longRangeRecallValue === null ? null : Number(longRangeRecallValue.toFixed(4)),
    bigramF1: Number(similarity.toFixed(4)),
    lengthFit: Number(lengthFit.toFixed(4)),
    composite: Number(composite.toFixed(4)),
    matched: matchedLabels,
    missing: missingLabels,
    longRange: { matched: longMatched, total: longGroups.length },
  };
}

/**
 * Aggregate already-scored cases per mode. Long-range recall is computed over
 * cases that actually define longRange checks; `null` is returned when none do.
 */
export function aggregateScores(results) {
  const scored = results.filter((entry) => entry?.score);
  if (scored.length === 0) return null;
  const average = (values) => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);
  const longEntries = scored.filter((entry) => entry.score.longRange && entry.score.longRange.total > 0);
  const sumLong = longEntries.reduce(
    (accumulator, entry) => ({
      matched: accumulator.matched + entry.score.longRange.matched,
      total: accumulator.total + entry.score.longRange.total,
    }),
    { matched: 0, total: 0 },
  );
  return {
    cases: scored.length,
    valid: scored.filter((entry) => entry.score.valid).length,
    complete: scored.filter((entry) => entry.score.factRecall === 1).length,
    avgChars: Math.round(average(scored.map((entry) => entry.score.chars))),
    factRecall: Number(average(scored.map((entry) => entry.score.factRecall)).toFixed(4)),
    longRangeRecall:
      sumLong.total === 0 ? null : Number((sumLong.matched / sumLong.total).toFixed(4)),
    longRangeMatched: sumLong.matched,
    longRangeTotal: sumLong.total,
    bigramF1: Number(average(scored.map((entry) => entry.score.bigramF1)).toFixed(4)),
    lengthFit: Number(average(scored.map((entry) => entry.score.lengthFit)).toFixed(4)),
    composite: Number(average(scored.map((entry) => entry.score.composite)).toFixed(4)),
    overLimit: scored.filter((entry) => !entry.score.withinLimit).length,
  };
}
