/**
 * Study 53, the model arm (docs/BRIEF-STUDY53.md, "Arms" and "Spend").
 * One request per item: production's KEY_FROM_CHORDS_SYSTEM as the system
 * prompt and keyFromChordsMessage(runs) as the user message, both from the
 * port pinned at stem-shovel dab2b7eb; the answer through
 * parseChordsKeyAnswer(text, frames × frameSec). Registered call shape:
 * temperature 0 (the house deviation), maxOutputTokens 8000, maxRetries 4,
 * no provider options for Gemini (production's listening calls pass none);
 * claude-fable-5-1 (matrix only) with production's document-model options.
 *
 *   bun scripts/run-study53-llm.ts --pilot           gemini-3-flash, one pass, fence $3
 *   bun scripts/run-study53-llm.ts --matrix          NEEDS KEVIN'S APPROVAL (fence $15)
 *
 * Order: the items where the rule is unsure (margin < 0.1) first, then the
 * rest, each in manifest order, so a fence stop costs the hybrid nothing.
 * A record is written after every call; a rerun resumes.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createGateway } from "@ai-sdk/gateway";
import { generateText } from "ai";
import { KEY_FROM_CHORDS_SYSTEM } from "../src/study53/port/chordsKey.js";
import type { ChordminiRuns } from "../src/study53/port/chordminiRuns.js";
import { keyFromChordsMessage } from "../src/study53/port/keyFromChordsMessage.js";
import { parseChordsKeyAnswer } from "../src/study53/port/parseChordsKeyAnswer.js";
import { SURE } from "../src/study53/grade53.js";
import { callCost, FENCES, mayCall } from "../src/study53/spend53.js";

const root = new URL("../", import.meta.url).pathname;
const mode = process.argv.includes("--matrix") ? "matrix" : process.argv.includes("--pilot") ? "pilot" : null;
if (!mode) throw new Error("--pilot or --matrix");
if (mode === "matrix" && !process.argv.includes("--approved-by-kevin"))
	throw new Error("The matrix needs Kevin's explicit approval after the pilot's results are committed (CLAUDE.md, Spend fences).");

const apiKey = (() => {
	const env = readFileSync(`${root}.env.local`, "utf8");
	return env.match(/AI_GATEWAY_API_KEY\s*=\s*"?([^"\n]+)/)?.[1] ?? "";
})();
if (!apiKey) throw new Error("AI_GATEWAY_API_KEY missing from .env.local");
const gateway = createGateway({ apiKey });

const PASSES =
	mode === "pilot"
		? [{ model: "google/gemini-3-flash", pass: 1 }]
		: [
				{ model: "google/gemini-3-flash", pass: 2 },
				{ model: "google/gemini-3-flash", pass: 3 },
				{ model: "anthropic/claude-fable-5-1", pass: 1 },
			];
const fence = FENCES[mode];

const manifest = JSON.parse(readFileSync(`${root}corpus/study53-manifest.json`, "utf8")) as { items: { id: string }[] };
const arms = JSON.parse(readFileSync(`${root}results/study53-arms.json`, "utf8")) as {
	rows: { id: string; rule: { margin: number } }[];
};
const margin = new Map(arms.rows.map((r) => [r.id, r.rule.margin]));
const ordered = [
	...manifest.items.filter((it) => margin.get(it.id)! < SURE),
	...manifest.items.filter((it) => margin.get(it.id)! >= SURE),
];

const ledgerPath = `${root}results/study53-spend-${mode}.json`;
const ledger: { spent: number; calls: number; stopped: string | null } = existsSync(ledgerPath)
	? JSON.parse(readFileSync(ledgerPath, "utf8"))
	: { spent: 0, calls: 0, stopped: null };
let biggest = 0;

for (const { model, pass } of PASSES) {
	const outPath = `${root}results/study53-llm-${model.replace("/", "_").replaceAll(".", "_")}-p${pass}.json`;
	const records: Record<string, unknown>[] = existsSync(outPath) ? JSON.parse(readFileSync(outPath, "utf8")).records : [];
	const done = new Set(records.map((r) => r.id as string));
	for (const it of ordered) {
		if (done.has(it.id)) continue;
		if (!mayCall(ledger.spent, biggest, fence)) {
			ledger.stopped = `fence: spent ${ledger.spent.toFixed(4)} of ${fence} before ${model} p${pass} ${it.id}`;
			console.log(ledger.stopped);
			break;
		}
		const runs = JSON.parse(readFileSync(`${root}results/study53-chords/${it.id}.json`, "utf8")) as ChordminiRuns;
		const message = keyFromChordsMessage(runs);
		const started = performance.now();
		let text = "";
		let error: string | null = null;
		let usage = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0 };
		let gatewayCost: number | null = null;
		let finishReason: string | null = null;
		try {
			const result = await generateText({
				model: gateway(model),
				system: KEY_FROM_CHORDS_SYSTEM,
				prompt: message,
				temperature: 0,
				maxOutputTokens: 8000,
				maxRetries: 4,
				...(model.includes("fable")
					? { providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "low" } } }
					: {}),
			} as Parameters<typeof generateText>[0]);
			text = result.text;
			finishReason = result.finishReason ?? null;
			const u = result.totalUsage ?? result.usage;
			usage = {
				inputTokens: u?.inputTokens ?? 0,
				outputTokens: u?.outputTokens ?? 0,
				reasoningTokens: (u as { reasoningTokens?: number })?.reasoningTokens ?? 0,
			};
			const meta = (result.providerMetadata as { gateway?: { cost?: string | number } } | undefined)?.gateway;
			gatewayCost = meta?.cost != null ? Number(meta.cost) : null;
		} catch (e) {
			error = e instanceof Error ? e.message.slice(0, 500) : String(e).slice(0, 500);
		}
		const cost = callCost(model, usage, gatewayCost);
		ledger.spent += cost;
		ledger.calls++;
		biggest = Math.max(biggest, cost);
		const parsed = error ? { keys: null, error } : parseChordsKeyAnswer(text, runs.frames * runs.frameSec);
		records.push({
			id: it.id,
			model,
			pass,
			text,
			keys: parsed.keys,
			parseError: parsed.error,
			apiError: error,
			finishReason,
			usage,
			gatewayCost,
			cost,
			latencyMs: Math.round(performance.now() - started),
		});
		writeFileSync(outPath, `${JSON.stringify({ model, pass, mode, records }, null, "\t")}\n`);
		writeFileSync(ledgerPath, `${JSON.stringify(ledger, null, "\t")}\n`);
		console.log(
			`${model} p${pass} ${it.id.padEnd(36)} ${parsed.keys ? parsed.keys.map((k) => `${k.value}@${k.start}`).join(" > ") : `ERR ${parsed.error}`}  $${cost.toFixed(4)} (total ${ledger.spent.toFixed(4)})`,
		);
	}
	if (ledger.stopped) break;
}
writeFileSync(ledgerPath, `${JSON.stringify(ledger, null, "\t")}\n`);
console.log(`spent $${ledger.spent.toFixed(4)} on ${ledger.calls} calls; fence $${fence}`);
