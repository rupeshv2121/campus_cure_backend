/**
 * CC-14 evaluation: rules vs model vs hybrid.
 *
 * The point is a defensible comparison, not a demonstration that the AI wins.
 * If rules beat the model, that is the result and it gets reported.
 *
 * Writes nothing. Run from campus_cure_backend:
 *     npx tsx src/scripts/evalIntake.ts
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { completeWithFallback, getChatProviders } from "../services/ai/chat/index.js";
import { INTAKE_PREFER_MODEL } from "../config/env.js";
import { parseComplaintText } from "../services/intake/parseComplaint.js";
import { __testing } from "../services/intake/parseComplaint.js";
import { parseWithRules } from "../services/intake/rules.js";

interface Case {
  kind: string;
  text: string;
  expectedCategory: string | null;
  expectedRoom: string | null;
}

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, "../__tests__/fixtures/complaint-intake.json");

/** Model with no rules in front of it, for the comparison. */
const modelOnly = async (text: string): Promise<{ category: string | null; failed: boolean }> => {
  const completion = await completeWithFallback(
    [
      { role: "system", content: __testing.systemPrompt() },
      { role: "user", content: text },
    ],
    { maxTokens: 800, temperature: 0 },
  ).catch(() => null);

  if (!completion) return { category: null, failed: true };
  return { category: __testing.parseModelJson(completion.content).category ?? null, failed: false };
};

const pct = (n: number, d: number) => (d === 0 ? "0.0%" : `${((n / d) * 100).toFixed(1)}%`);

const computeMacroMetrics = (truth: string[], pred: string[]) => {
  const labels = [...new Set([...truth, ...pred])].sort();
  let sumP = 0;
  let sumR = 0;
  let sumF1 = 0;
  const perLabel: Array<{ label: string; precision: number; recall: number; f1: number; support: number }> = [];

  for (const label of labels) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (let i = 0; i < truth.length; i++) {
      if (truth[i] === label && pred[i] === label) tp++;
      else if (truth[i] !== label && pred[i] === label) fp++;
      else if (truth[i] === label && pred[i] !== label) fn++;
    }
    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
    const support = truth.filter((t) => t === label).length;
    if (support > 0) {
      sumP += precision;
      sumR += recall;
      sumF1 += f1;
      perLabel.push({ label, precision, recall, f1, support });
    }
  }

  const k = perLabel.length || 1;
  return {
    macroPrecision: sumP / k,
    macroRecall: sumR / k,
    macroF1: sumF1 / k,
    perLabel,
  };
};

const main = async () => {
  const rulesOnlyFlag = process.argv.includes("--rules-only");
  const { cases } = JSON.parse(readFileSync(fixtures, "utf8")) as {
    cases: Case[];
  };
  const providers = getChatProviders().map((p) => `${p.name}:${p.model}`);

  console.log(
    `Run date: ${new Date().toISOString()} | Mode: ${rulesOnlyFlag ? "rules-only (offline)" : "rules + model + hybrid"} | INTAKE_PREFER_MODEL=${INTAKE_PREFER_MODEL}\n` +
      `Providers: ${providers.length ? providers.join(", ") : "none configured"}\n` +
      `Evaluating ${cases.length} labelled complaints...\n`,
  );

  const configs = rulesOnlyFlag
    ? (["rules"] as const)
    : (["rules", "model", "hybrid"] as const);
  const correct: Record<string, number> = { rules: 0, model: 0, hybrid: 0 };
  const byKind: Record<string, Record<string, number>> = {};
  const counts: Record<string, number> = {};
  const truthLabels: string[] = [];
  const preds: Record<string, string[]> = { rules: [], model: [], hybrid: [] };
  let roomCorrect = 0;
  let modelCalls = 0;
  let modelFailures = 0;

  for (const testCase of cases) {
    counts[testCase.kind] = (counts[testCase.kind] ?? 0) + 1;
    byKind[testCase.kind] ??= {};

    const rulesParsed = parseWithRules(testCase.text);
    const rulesCategory = rulesParsed.category;
    let modelCategory: string | null = null;
    let hybridCategory: string | null = rulesCategory;
    let hybridRoom: string | null = rulesParsed.classroomNumber;

    if (!rulesOnlyFlag) {
      const m = await modelOnly(testCase.text);
      modelCategory = m.category;
      if (m.failed) modelFailures++;
      const hybrid = await parseComplaintText(testCase.text);
      if (hybrid.source === "model") modelCalls++;
      hybridCategory = hybrid.category;
      hybridRoom = hybrid.classroomNumber ?? null;
    }

    const want = testCase.expectedCategory ?? "OTHER";
    truthLabels.push(want);

    const results: Record<string, string | null> = {
      rules: rulesCategory,
      model: modelCategory,
      hybrid: hybridCategory,
    };

    for (const config of configs) {
      const got = results[config] ?? "OTHER";
      preds[config]!.push(got);
      if (got === want) {
        correct[config]!++;
        byKind[testCase.kind]![config] = (byKind[testCase.kind]![config] ?? 0) + 1;
      }
    }

    if ((hybridRoom ?? null) === testCase.expectedRoom) roomCorrect++;
  }

  const n = cases.length;
  console.log("=== Category accuracy & macro metrics ===\n");
  console.log("config    accuracy   macro-P   macro-R   macro-F1");
  console.log("-".repeat(52));
  for (const config of configs) {
    const m = computeMacroMetrics(truthLabels, preds[config]!);
    console.log(
      `${config.padEnd(9)} ${pct(correct[config]!, n).padStart(8)}   ${pct(m.macroPrecision, 1).padStart(7)}   ${pct(m.macroRecall, 1).padStart(7)}   ${pct(m.macroF1, 1).padStart(8)}`,
    );
  }

  console.log("\n=== By case type ===\n");
  console.log(`kind${" ".repeat(7)}n  ` + configs.map((c) => c.padStart(9)).join(""));
  console.log("-".repeat(45));
  for (const kind of Object.keys(counts).sort()) {
    const row = configs
      .map((c) => pct(byKind[kind]![c] ?? 0, counts[kind]!).padStart(9))
      .join("");
    console.log(`${kind.padEnd(10)} ${String(counts[kind]).padStart(2)} ${row}`);
  }

  console.log(
    `\nRoom extraction (${rulesOnlyFlag ? "rules" : "hybrid"}): ${pct(roomCorrect, n)} exact match`,
  );
  if (!rulesOnlyFlag) {
    console.log(
      `Model was called for ${modelCalls}/${n} hybrid cases — the rest were answered by rules at no cost.`,
    );
    console.log(
      `Model-only failures/timeouts (degraded to OTHER): ${modelFailures}/${n}`,
    );
  }
  console.log(`\nn=${n} synthetic non-PII labelled cases.`);
};

main()
  .catch((error) => {
    console.error("Evaluation failed:", error);
    process.exitCode = 1;
  })
  .finally(() => process.exit(process.exitCode ?? 0));
