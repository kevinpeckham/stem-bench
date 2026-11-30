/**
 * Study 53, the deterministic arms (docs/BRIEF-STUDY53.md, "Arms"), $0:
 *   detector    — the stems' detector at stem-shovel dab2b7eb as an upload
 *                 runs it: per stem extractKeySegments(buffer,
 *                 keyWindows(duration)), combineKeySegments, detectKeys.
 *   detectorMix — the same on the mix as one file (secondary; equal to
 *                 `detector` wherever the item is one file).
 *   rule        — keyFromChords on the chord model's stored runs.
 *
 *   bun scripts/run-study53.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { combineKeySegments, detectKeys, extractKeySegments } from "../src/study53/port/analysis.js";
import type { ChordminiRuns } from "../src/study53/port/chordminiRuns.js";
import { keyFromChords } from "../src/study53/port/keyFromChords.js";
import { keyWindows } from "../src/study53/port/keyWindows.js";
import type { KeyAt } from "../src/study53/grade53.js";

const root = new URL("../", import.meta.url).pathname;
const RATE = 32_000;

interface Item {
	id: string;
	mix22: string;
	stems32: string[];
}
const manifest = JSON.parse(readFileSync(`${root}corpus/study53-manifest.json`, "utf8")) as { items: Item[] };

/** What the detector reads of a decoded file: an AudioBuffer's shape over one mono channel. */
function buffer(data: Float32Array): AudioBuffer {
	return {
		sampleRate: RATE,
		length: data.length,
		duration: data.length / RATE,
		numberOfChannels: 1,
		getChannelData: () => data,
	} as unknown as AudioBuffer;
}
const load = (path: string) => {
	const b = readFileSync(`${root}${path}`);
	return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};

function detector(paths: string[]): KeyAt[] {
	const segments = paths.map((p) => {
		const buf = buffer(load(p));
		return extractKeySegments(buf, keyWindows(buf.duration));
	});
	return detectKeys(combineKeySegments(segments)).map((k) => ({ start: k.start, value: k.value }));
}

function mix32(it: Item): string {
	if (it.id.startsWith("s53-")) return it.mix22.replace("mix.22050", "mix.32000");
	if (it.stems32.length === 1) return it.stems32[0]!;
	const out = `corpus-study53/real/${it.id}/mix.32000.f32le.raw`;
	const p = Bun.spawnSync([
		"ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
		"-f", "f32le", "-ar", "22050", "-ac", "1", "-i", `${root}${it.mix22}`,
		"-ar", String(RATE), "-f", "f32le", `${root}${out}`,
	]);
	if (p.exitCode !== 0) throw new Error(`ffmpeg failed on ${it.id}`);
	return out;
}

const rows = [];
for (const it of manifest.items) {
	const runs = JSON.parse(readFileSync(`${root}results/study53-chords/${it.id}.json`, "utf8")) as ChordminiRuns;
	const rule = keyFromChords(runs);
	const det = detector(it.stems32);
	const detMix = it.stems32.length === 1 ? det : detector([mix32(it)]);
	rows.push({ id: it.id, rule, detector: det, detectorMix: detMix });
	console.log(
		`${it.id.padEnd(36)} rule ${rule.keys.map((k) => `${k.value}@${k.start}`).join(" > ")} (m ${rule.margin.toFixed(3)}) | det ${det.map((k) => `${k.value}@${k.start}`).join(" > ")}`,
	);
}
writeFileSync(`${root}results/study53-arms.json`, `${JSON.stringify({ commit: "stem-shovel dab2b7eb", rows }, null, "\t")}\n`);
console.log(`results/study53-arms.json: ${rows.length} items`);
