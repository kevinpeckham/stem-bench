import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import {
	changeHits,
	changesNearBoundaries,
	changesOf,
	hybrid,
	marginBand,
	mcnemarExact,
	mergeKeys,
	openingOf,
	parseKey,
	relation,
	weighted,
} from "../src/study53/grade53.js";
import { keyFromChords } from "../src/study53/port/keyFromChords.js";
import { keyFromChordsMessage } from "../src/study53/port/keyFromChordsMessage.js";
import { parseChordsKeyAnswer } from "../src/study53/port/parseChordsKeyAnswer.js";
import { detectKeys } from "../src/study53/port/analysis.js";
import { CHORDS_KEY_SURE } from "../src/study53/port/chordsKey.js";
import { runsFromNchord } from "../src/study53/runs53.js";
import { callCost, FENCES, mayCall } from "../src/study53/spend53.js";
import { renderItem, synthItems } from "../src/study53/synth53.js";

const root = new URL("../", import.meta.url).pathname;

/**
 * The ports are stem-shovel's files at dab2b7eb byte for byte but for the
 * import lines rewritten below (the app's `#lib` aliases to siblings, and
 * barmark 0.26.0 under the bench's alias). Each hash is of the file as
 * committed in the app at that commit.
 */
const PINS: [string, string, string][] = [
	["chordsKey.ts", "src/lib/constants/chordsKey.ts", "3abcb84be79ab2f9019ba8597eb381d493e7164b136942ab18d680929bdc1545"],
	["keyWindows.ts", "src/lib/utils/keyWindows.ts", "7aa62e46fa2a547ddbdcb7d89b4af0b79ab59990d21557dbb9b09aa5a0f95c16"],
	["chordminiRuns.ts", "src/lib/utils/chordminiRuns.ts", "b2f86cdecb2480913ee007a1d139bc0aba37f750bf0291e50dddc02035c09dbc"],
	["chordminiRunsOf.ts", "src/lib/utils/chordminiRunsOf.ts", "57ecc57df63ef362ee955e9f3ef390324df54d4e7ad1027c580dad393abe77c1"],
	["keyFromChords.ts", "src/lib/utils/keyFromChords.ts", "5fbe2967d74e1268a8cfe99778bd7d1a851b2ba1e61d554bcfddbccd20280420"],
	["keyFromChordsMessage.ts", "src/lib/utils/keyFromChordsMessage.ts", "434509fa283403d30ffe2e41362638d1d4286d537555f9738ed155399463a4a3"],
	["parseChordsKeyAnswer.ts", "src/lib/utils/parseChordsKeyAnswer.ts", "44f3306ce2c1f0092b758ef453743c74fbc042bcb940ddcfa38d41fc827f9ed9"],
	["analysis.ts", "src/lib/audio/analysis.ts", "12d94204568dd017f5a0d209a4dc6f14cc8898cd490426d046cf1022cff12a2d"],
	["tempoLadderMatch.ts", "src/lib/utils/tempoLadderMatch.ts", "db38b04eb57d823fc4796b1f8fae28d15a6254f23a4980936ef1bae348f43bbd"],
];
const unport = (text: string) =>
	text
		.replace('"./chordsKey.js"', '"#lib/constants/chordsKey.js"')
		.replace('"./tempoLadderMatch.js"', '"#lib/utils/tempoLadderMatch.js"')
		.replace('import { harteToBarmark } from "barmark-0-26";', 'import { harteToBarmark } from "barmark";');
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

describe("the ports are stem-shovel dab2b7eb", () => {
	for (const [file, , hash] of PINS) {
		it(`${file} hashes to the app's file once its imports are put back`, () => {
			expect(sha(unport(readFileSync(`${root}src/study53/port/${file}`, "utf8")))).toBe(hash);
		});
	}
	const app = `${root}../stem-shovel/.git`;
	it.skipIf(!existsSync(app))("the recorded hashes are the app's at that commit (checked when the app's clone is beside the bench)", () => {
		for (const [, path, hash] of PINS) {
			const p = Bun.spawnSync(["git", "-C", `${root}../stem-shovel`, "show", `dab2b7eb302c4d2a5bd273e62b8b03f09ac7726a:${path}`]);
			if (p.exitCode !== 0) continue; // the commit not fetched here: the pins above still hold the text
			expect(sha(p.stdout)).toBe(hash);
		}
	});
	it("the sure margin is 0.1", () => expect(CHORDS_KEY_SURE).toBe(0.1));
	it("barmark is 0.26.0, the app's version at that commit", () => {
		expect(JSON.parse(readFileSync(`${root}node_modules/barmark-0-26/package.json`, "utf8")).version).toBe("0.26.0");
	});
});

describe("parseKey reads every spelling in the corpus", () => {
	const cases: [string, number, string][] = [
		["E♭ major", 3, "major"],
		["A♭ minor", 8, "minor"],
		["Eb:minor", 3, "minor"],
		["Gb:major", 6, "major"],
		["C:min", 0, "minor"],
		["D#:maj", 3, "major"],
		["F#maj", 6, "major"],
		["Emin", 4, "minor"],
		["Amaj", 9, "major"],
		["C", 0, "major"],
		["A Major", 9, "major"],
		["A# Major", 10, "major"],
		["D minor", 2, "minor"],
		["C major", 0, "major"],
		["Bb minor", 10, "minor"],
		["B minor", 11, "minor"],
		["b minor", 11, "minor"],
	];
	for (const [text, pc, mode] of cases) it(text, () => expect(parseKey(text)).toEqual({ pc, mode: mode as "major" }));
	it("null for what is not a key", () => {
		expect(parseKey("")).toBeNull();
		expect(parseKey("H major")).toBeNull();
		expect(parseKey("C dorian")).toBeNull();
	});
});

describe("relation and the MIREX weighted score", () => {
	const E = parseKey("E major")!;
	it("exact", () => {
		expect(relation(E, parseKey("E major"))).toBe("exact");
		expect(weighted(E, parseKey("E major"))).toBe(1);
	});
	it("the fifth above scores half; the fifth below is its own class and scores 0", () => {
		expect(relation(E, parseKey("B major"))).toBe("fifth");
		expect(weighted(E, parseKey("B major"))).toBe(0.5);
		expect(relation(E, parseKey("A major"))).toBe("fourth");
		expect(weighted(E, parseKey("A major"))).toBe(0);
	});
	it("relative both ways", () => {
		expect(relation(E, parseKey("C# minor"))).toBe("relative");
		expect(weighted(E, parseKey("C# minor"))).toBe(0.3);
		expect(relation(parseKey("A minor")!, parseKey("C major"))).toBe("relative");
		expect(relation(parseKey("A minor")!, parseKey("F# major"))).toBe("other");
	});
	it("parallel", () => {
		expect(relation(E, parseKey("E minor"))).toBe("parallel");
		expect(weighted(E, parseKey("E minor"))).toBe(0.2);
	});
	it("other and none", () => {
		expect(relation(E, parseKey("F major"))).toBe("other");
		expect(weighted(E, parseKey("F major"))).toBe(0);
		expect(relation(E, null)).toBe("none");
		expect(weighted(E, null)).toBe(0);
	});
	it("a fifth in the minor mode too", () => {
		expect(relation(parseKey("A minor")!, parseKey("E minor"))).toBe("fifth");
		expect(relation(parseKey("A minor")!, parseKey("D minor"))).toBe("fourth");
	});
});

describe("openings and changes", () => {
	it("the opening is the first key", () => {
		expect(openingOf([{ start: 0, value: "D major" }, { start: 50, value: "E major" }])).toEqual(parseKey("D major"));
		expect(openingOf([])).toBeNull();
		expect(openingOf(null)).toBeNull();
	});
	it("a key repeated in a row is one key, and changes are what follows the first", () => {
		const keys = [
			{ start: 0, value: "D major" },
			{ start: 10, value: "D major" },
			{ start: 40, value: "E major" },
		];
		expect(mergeKeys(keys)).toHaveLength(2);
		expect(changesOf(keys)).toEqual([{ start: 40, value: "E major" }]);
		expect(changesOf(null)).toEqual([]);
	});
	it("a truth change is found within ten seconds and to the same key only", () => {
		const truth = [{ start: 50, value: "E major" }];
		expect(changeHits(truth, [{ start: 0, value: "D major" }, { start: 60, value: "E major" }]).hits).toBe(1);
		expect(changeHits(truth, [{ start: 0, value: "D major" }, { start: 60.5, value: "E major" }]).hits).toBe(0);
		expect(changeHits(truth, [{ start: 0, value: "D major" }, { start: 50, value: "E minor" }]).hits).toBe(0);
		expect(changeHits(truth, [{ start: 0, value: "D major" }]).hits).toBe(0);
		expect(changeHits(truth, [{ start: 0, value: "D major" }, { start: 50, value: "E major" }])).toEqual({ hits: 1, truth: 1, reported: 1 });
	});
	it("reported changes near any boundary", () => {
		const ans = [
			{ start: 0, value: "C minor" },
			{ start: 30, value: "E♭ major" },
			{ start: 90, value: "C minor" },
		];
		expect(changesNearBoundaries(ans, [31.7, 49])).toBe(1);
	});
});

describe("the production decision", () => {
	const rule = (margin: number) => ({ keys: [{ start: 0, value: "D major" }], margin });
	const model = { keys: [{ start: 0, value: "B minor" }] };
	it("the rule when its margin is 0.1 or more", () => {
		expect(hybrid(rule(0.1), model)).toEqual({ keys: rule(0.1).keys, source: "rule-sure" });
	});
	it("the model under 0.1", () => {
		expect(hybrid(rule(0.0999), model)).toEqual({ keys: model.keys, source: "model" });
	});
	it("the rule when the model's answer did not parse or it was not asked", () => {
		expect(hybrid(rule(0.02), { keys: null }).source).toBe("rule-fallback");
		expect(hybrid(rule(0.02), null).source).toBe("rule-fallback");
	});
	it("margin bands", () => {
		expect([0, 0.049, 0.05, 0.0999, 0.1, 0.199, 0.2, 0.8].map(marginBand)).toEqual([
			"0-0.05", "0-0.05", "0.05-0.1", "0.05-0.1", "0.1-0.2", "0.1-0.2", "0.2+", "0.2+",
		]);
	});
	it("exact McNemar", () => {
		expect(mcnemarExact(0, 0)).toBe(1);
		expect(mcnemarExact(5, 0)).toBeCloseTo(0.0625, 6);
		expect(mcnemarExact(3, 3)).toBe(1);
		expect(mcnemarExact(10, 2)).toBeCloseTo(0.03857, 4);
	});
});

const FRAME = 2048 / 22050;
function runsOf(chords: [string, number][], times = 1) {
	const runs: { start: number; end: number; label: string; chord: string }[] = [];
	let at = 0;
	for (let n = 0; n < times; n++)
		for (const [label, sec] of chords) {
			const f = Math.round(sec / FRAME);
			runs.push({ start: at, end: at + f, label, chord: label });
			at += f;
		}
	return { version: "t", frameSec: FRAME, frames: at, runs };
}

describe("the ported rule behaves as the app's rule (generic cases, the bench's own)", () => {
	it("I, IV, V with ii in G is G major", () => {
		const r = keyFromChords(runsOf([["G", 4], ["C", 4], ["D", 4], ["A:min", 2], ["G", 4]], 8));
		expect(r.keys).toEqual([{ start: 0, value: "G major" }]);
		expect(r.margin).toBeGreaterThan(0.1);
	});
	it("a minor key takes its major V", () => {
		expect(keyFromChords(runsOf([["A:min", 4], ["D:min", 4], ["E", 4], ["A:min", 4]], 8)).keys[0]!.value).toBe("A minor");
	});
	it("I, vi, IV, V held alike is a tie: margin 0", () => {
		expect(keyFromChords(runsOf([["C", 2], ["A:min", 2], ["F", 2], ["G", 2]], 12)).margin).toBeCloseTo(0, 9);
	});
	it("no chords: no keys, margin 0", () => {
		expect(keyFromChords(runsOf([["N", 30]]))).toEqual({ keys: [], margin: 0 });
	});
	it("a modulation that stays is two keys", () => {
		const a = runsOf([["C", 2], ["F", 2], ["G", 2], ["C", 2]], 8);
		const b = runsOf([["D", 2], ["G", 2], ["A", 2], ["D", 2]], 8);
		const joined = { ...a, frames: a.frames + b.frames, runs: [...a.runs, ...b.runs.map((r) => ({ ...r, start: r.start + a.frames, end: r.end + a.frames }))] };
		expect(keyFromChords(joined).keys.map((k) => k.value)).toEqual(["C major", "D major"]);
	});
});

describe("the ported message and parser", () => {
	it("the message spells the model's labels as barmark 0.26.0 does", () => {
		const text = keyFromChordsMessage({ version: "t", frameSec: 0.5, frames: 8, runs: [
			{ start: 0, end: 4, label: "A:min7", chord: "" },
			{ start: 4, end: 6, label: "N", chord: "" },
			{ start: 6, end: 8, label: "X", chord: "" },
		] });
		expect(text).toBe("The recording is 4.0 seconds long.\n0.0 Am7 2.0\n2.0 N.C. 1.0\n3.0 ? 1.0\nName the key or keys.");
	});
	it("the parser names keys as the detector does and refuses what is not a key", () => {
		expect(parseChordsKeyAnswer('{"keys":[{"start":0,"key":"F# minor"}]}', 100).keys).toEqual([{ start: 0, value: "F♯ minor" }]);
		expect(parseChordsKeyAnswer('{"keys":[{"start":0,"key":"F# dorian"}]}', 100).keys).toBeNull();
		expect(parseChordsKeyAnswer("no json", 100).keys).toBeNull();
	});
});

describe("the ported detector's path", () => {
	it("one segment whose chroma is C major's profile is C major", () => {
		const major = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
		const seg = { start: 0, chroma: new Float32Array(major), bassChroma: new Float32Array(12) };
		expect(detectKeys([seg]).map((k) => k.value)).toEqual(["C major"]);
	});
});

describe("runs from the reference runner", () => {
	it("segments in seconds back to frames, contiguous, spelled by barmark", () => {
		const f = 2048 / 22050;
		const r = runsFromNchord({ frameSec: f, segments: [
			{ start: 0, end: Number((3 * f).toFixed(3)), chord: "N" },
			{ start: Number((3 * f).toFixed(3)), end: Number((10 * f).toFixed(3)), chord: "E:min" },
		] });
		expect(r.frames).toBe(10);
		expect(r.runs).toEqual([
			{ start: 0, end: 3, label: "N", chord: "N.C." },
			{ start: 3, end: 10, label: "E:min", chord: "Em" },
		]);
	});
});

describe("spend", () => {
	it("the gateway's cost when it gives one, else tokens at list price", () => {
		expect(callCost("google/gemini-3-flash", { inputTokens: 1000, outputTokens: 1000 }, 0.01)).toBe(0.01);
		expect(callCost("google/gemini-3-flash", { inputTokens: 1_000_000, outputTokens: 0 }, null)).toBeCloseTo(0.5, 9);
		expect(callCost("google/gemini-3-flash", { inputTokens: 0, outputTokens: 1_000_000 }, null)).toBeCloseTo(3, 9);
		expect(() => callCost("x/y", { inputTokens: 1, outputTokens: 1 }, null)).toThrow();
	});
	it("a call starts only with its reserve inside the fence", () => {
		expect(FENCES).toEqual({ pilot: 3, matrix: 15 });
		expect(mayCall(2.9, 0.01, 3)).toBe(true);
		expect(mayCall(2.96, 0.01, 3)).toBe(false);
		expect(mayCall(2.8, 0.15, 3)).toBe(false);
	});
});

describe("the synthetic set", () => {
	const items = synthItems();
	it("eight classes in four keys", () => {
		expect(items).toHaveLength(32);
		expect(new Set(items.map((i) => i.id)).size).toBe(32);
	});
	it("only the modulation class changes key, up a tone, at its 25th bar", () => {
		for (const it of items) {
			if (it.cls === "modulation-up-tone") {
				expect(it.truth).toHaveLength(2);
				expect(it.truth[1]!.start).toBeCloseTo((24 * 4 * 60) / it.bpm, 9);
				expect((parseKey(it.truth[1]!.value)!.pc - it.tonic + 12) % 12).toBe(2);
			} else expect(it.truth).toHaveLength(1);
		}
	});
	it("the fifth-voice class holds the key's fifth; the others sing chord tones", () => {
		expect(items.filter((i) => i.voice === "fifth").map((i) => i.cls)).toEqual(Array(4).fill("fifth-voice"));
	});
	it("the borrowed-chord class carries bVII and iv", () => {
		const d = items.find((i) => i.id === "s53-borrowed-chords-D")!;
		expect(d.chart).toContain("C");
		expect(d.chart).toContain("Gm");
	});
	it("rendering is deterministic and the stems sum to the mix", () => {
		const it0 = items[0]!;
		const a = renderItem(it0);
		const b = renderItem(it0);
		expect(sha(Buffer.from(a.mix.buffer))).toBe(sha(Buffer.from(b.mix.buffer)));
		let worst = 0;
		for (let i = 0; i < a.mix.length; i += 997) {
			const s = a.stems.bass[i]! + a.stems.comp[i]! + a.stems.voice[i]! + a.stems.drums[i]!;
			worst = Math.max(worst, Math.abs(s - a.mix[i]!));
		}
		expect(worst).toBeLessThan(1e-5);
	}, 120_000);
});
