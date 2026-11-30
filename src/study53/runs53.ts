/**
 * The chord model's output as the app stores it (stem-shovel
 * src/lib/utils/chordminiRuns.ts at dab2b7eb, ported in ./port/): the
 * reference runner's segments (scripts/study10/nchord.py, seconds rounded to
 * the millisecond) turned back into per-frame runs. Study 19 measured the
 * reference and the app's TypeScript pipeline at 100.000 % frame agreement,
 * and reconstructed frames from segments by `round(start / frameSec)`, exact
 * at these precisions; the same reconstruction is used here.
 */
import { harteToBarmark } from "barmark-0-26";
import type { ChordminiRuns } from "./port/chordminiRuns.js";

export interface NchordOut {
	frameSec: number;
	segments: { start: number; end: number; chord: string }[];
}

export function runsFromNchord(out: NchordOut, version = "nchord-study10"): ChordminiRuns {
	const f = out.frameSec;
	const runs = out.segments.map((s) => ({
		start: Math.round(s.start / f),
		end: Math.round(s.end / f),
		label: s.chord,
		chord: harteToBarmark(s.chord) ?? "?",
	}));
	for (let i = 1; i < runs.length; i++) {
		if (runs[i]!.start !== runs[i - 1]!.end) throw new Error(`runs not contiguous at ${i}`);
	}
	return { version, frameSec: f, frames: runs.at(-1)?.end ?? 0, runs };
}
