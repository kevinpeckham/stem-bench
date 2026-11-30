/**
 * Study 53's fixture check (docs/BRIEF-STUDY53.md, "The synthetic set"),
 * run before registration and scoring nothing about keys: on each
 * synthesized item, the share of its charted time where the chord model
 * names the charted root (any quality; "N"/"X" count as wrong). An item
 * the model cannot hear at all (under 0.5) would be a defective fixture.
 *
 *   bun scripts/check-fixture53.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { ChordminiRuns } from "../src/study53/port/chordminiRuns.js";

const root = new URL("../", import.meta.url).pathname;
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const rootOf = (s: string) => {
	const m = /^([A-G])([#b]?)/.exec(s);
	return m ? (LETTERS[m[1]!]! + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + 12) % 12 : null;
};
const manifest = JSON.parse(readFileSync(`${root}corpus/study53-manifest.json`, "utf8")) as {
	items: { id: string; synth?: { chart: string[]; bpm: number } }[];
};
const out: Record<string, number> = {};
for (const it of manifest.items) {
	if (!it.synth) continue;
	const r = JSON.parse(readFileSync(`${root}results/study53-chords/${it.id}.json`, "utf8")) as ChordminiRuns;
	const barSec = (4 * 60) / it.synth.bpm;
	let right = 0;
	let total = 0;
	for (const run of r.runs) {
		for (let f = run.start; f < run.end; f++) {
			const bar = Math.floor((f * r.frameSec) / barSec);
			if (bar >= it.synth.chart.length) continue;
			total++;
			if (rootOf(run.label) === rootOf(it.synth.chart[bar]!)) right++;
		}
	}
	out[it.id] = Number((right / total).toFixed(3));
	console.log(`${it.id.padEnd(36)} ${(right / total).toFixed(3)}`);
}
writeFileSync(`${root}results/study53-fixture-check.json`, `${JSON.stringify(out, null, "\t")}\n`);
