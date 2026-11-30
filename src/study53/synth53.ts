/**
 * Study 53's synthesized items (docs/BRIEF-STUDY53.md, "The synthetic
 * set"): eight failure classes of a key read, each in four keys, rendered
 * as four stems (bass, comp, voice, drums) whose sum is the mix. The stems
 * go to the stems' detector as an upload of stems would; the mix goes to
 * the chord model as the app's mix does. This renderer is its own code path
 * (the house rule: every committed fixture stays byte-identical); its tone
 * shapes follow src/fixture/synth.ts and src/study10/synth10.ts.
 * Deterministic per item: the same spec and seed give the same samples.
 */
import { mulberry32 } from "../fixture/synth.js";
import type { KeyAt } from "./grade53.js";

export const SYNTH_RATE = 32_000;
const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const DETECTOR_NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

type Quality = "" | "m" | "7" | "sus4";
const INTERVALS: Record<Quality, number[]> = {
	"": [0, 4, 7],
	m: [0, 3, 7],
	"7": [0, 4, 7, 10],
	sus4: [0, 5, 7],
};
/** Roman numerals the classes use: semitones above the tonic and the chord's quality. */
const ROMAN: Record<string, [number, Quality]> = {
	I: [0, ""],
	ii: [2, "m"],
	iii: [4, "m"],
	IV: [5, ""],
	iv: [5, "m"],
	V: [7, ""],
	vi: [9, "m"],
	bVII: [10, ""],
	I7: [0, "7"],
	IV7: [5, "7"],
	V7: [7, "7"],
	Vsus: [7, "sus4"],
	i: [0, "m"],
	VI: [8, ""],
};

export interface Bar {
	root: number;
	quality: Quality;
	/** The bar's key tonic (for the voice and the truth); changes only in the modulation class. */
	tonic: number;
}
export type ClassId =
	| "fifth-voice"
	| "relative-tie"
	| "one-four-vamp"
	| "blues-sevenths"
	| "minor-major-five"
	| "borrowed-chords"
	| "modulation-up-tone"
	| "rest-on-five";

export interface SynthItem {
	id: string;
	cls: ClassId;
	tonic: number;
	mode: "major" | "minor";
	bpm: number;
	seed: number;
	voice: "fifth" | "melody";
	bars: Bar[];
	/** The chart: one symbol a bar. */
	chart: string[];
	truth: KeyAt[];
	durationSec: number;
}

const rep = <T>(xs: T[], n: number): T[] => Array.from({ length: n }, () => xs).flat();

/** Each class's bars in Roman numerals (the modulation class's second half is marked "+2:"). */
const PLANS: Record<ClassId, string[]> = {
	"fifth-voice": [
		...rep(["I", "V", "IV", "I"], 2),
		...rep(["iii", "ii", "iii", "ii"], 2),
		...rep(["I", "V", "IV", "I"], 2),
		...rep(["iii", "ii", "iii", "ii"], 2),
		...rep(["I", "V", "IV", "I"], 2),
	],
	"relative-tie": [...rep(["I", "vi", "IV", "V"], 10), "I", "I"],
	"one-four-vamp": [...rep(["I", "IV"], 20), "I", "I"],
	"blues-sevenths": [
		...rep(["I7", "IV7", "I7", "I7", "IV7", "IV7", "I7", "I7", "V7", "IV7", "I7", "V7"], 3),
		"I7",
	],
	"minor-major-five": [...rep(["i", "iv", "V", "i"], 5), ...rep(["i", "VI", "iv", "V"], 5), "i", "i"],
	"borrowed-chords": [...rep(["I", "bVII", "IV", "I"], 5), ...rep(["I", "IV", "iv", "I"], 5), "I", "I"],
	"modulation-up-tone": [
		...rep(["I", "IV", "V", "vi", "I", "vi", "IV", "V"], 3),
		...rep(["+2:I", "+2:IV", "+2:V", "+2:vi", "+2:I", "+2:vi", "+2:IV", "+2:V"], 3),
	],
	"rest-on-five": [
		...rep(["I", "IV", "V", "I"], 4),
		...rep(["V", "V7", "Vsus", "V"], 3),
		...rep(["I", "IV", "V", "I"], 4),
	],
};

export const CLASSES = Object.keys(PLANS) as ClassId[];
/** The registered keys: four major tonics for the major classes, four minor for the minor class. */
export const MAJOR_TONICS = [2, 5, 8, 11]; // D, F, A♭, B
export const MINOR_TONICS = [9, 0, 6, 10]; // A, C, F♯, B♭ minor
export const TEMPOS = [96, 108, 120, 132];

export function synthItems(): SynthItem[] {
	const out: SynthItem[] = [];
	CLASSES.forEach((cls, ci) => {
		const minor = cls === "minor-major-five";
		const tonics = minor ? MINOR_TONICS : MAJOR_TONICS;
		tonics.forEach((tonic, ki) => {
			const bpm = TEMPOS[ki]!;
			const barSec = (4 * 60) / bpm;
			const bars: Bar[] = PLANS[cls].map((r) => {
				const up = r.startsWith("+2:");
				const t = (tonic + (up ? 2 : 0)) % 12;
				const [deg, quality] = ROMAN[up ? r.slice(3) : r]!;
				return { root: (t + deg) % 12, quality, tonic: t };
			});
			const mode = minor ? "minor" : "major";
			const truth: KeyAt[] = [{ start: 0, value: `${DETECTOR_NAMES[tonic]} ${mode}` }];
			const changeBar = bars.findIndex((b) => b.tonic !== tonic);
			if (changeBar > 0) truth.push({ start: changeBar * barSec, value: `${DETECTOR_NAMES[(tonic + 2) % 12]} ${mode}` });
			out.push({
				id: `s53-${cls}-${NAMES[tonic]}${minor ? "m" : ""}`,
				cls,
				tonic,
				mode,
				bpm,
				seed: 53_000 + ci * 10 + ki,
				voice: cls === "fifth-voice" ? "fifth" : "melody",
				bars,
				chart: bars.map((b) => `${NAMES[b.root]}${b.quality}`),
				truth,
				durationSec: bars.length * barSec + 1,
			});
		});
	});
	return out;
}

const midiHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A plucked tone: 10 ms attack, exponential decay, harmonics at 1/h². */
function pluck(out: Float32Array, at: number, dur: number, midi: number, gain: number, harmonics: number) {
	const f0 = midiHz(midi);
	const from = Math.max(0, Math.floor(at * SYNTH_RATE));
	const to = Math.min(out.length, Math.floor((at + dur) * SYNTH_RATE));
	const attack = 0.01 * SYNTH_RATE;
	const tau = dur * 0.5 * SYNTH_RATE;
	for (let i = from; i < to; i++) {
		const n = i - from;
		const env = (n < attack ? n / attack : Math.exp(-(n - attack) / tau)) * gain;
		const t = i / SYNTH_RATE;
		let s = 0;
		for (let h = 1; h <= harmonics; h++) s += Math.sin(2 * Math.PI * f0 * h * t) / h ** 2;
		out[i]! += s * env;
	}
}

/** A sung tone: 80 ms attack and release, 5.5 Hz vibrato of a third of a semitone, six harmonics at 1/h^1.5. */
function sing(out: Float32Array, at: number, dur: number, midi: number, gain: number) {
	const f0 = midiHz(midi);
	const from = Math.max(0, Math.floor(at * SYNTH_RATE));
	const to = Math.min(out.length, Math.floor((at + dur) * SYNTH_RATE));
	const ramp = 0.08 * SYNTH_RATE;
	let phase = 0;
	for (let i = from; i < to; i++) {
		const n = i - from;
		const env = Math.min(1, n / ramp, (to - i) / ramp) * gain;
		const f = f0 * 2 ** ((Math.sin(2 * Math.PI * 5.5 * (n / SYNTH_RATE)) * 0.33) / 12);
		phase += (2 * Math.PI * f) / SYNTH_RATE;
		let s = 0;
		for (let h = 1; h <= 6; h++) s += Math.sin(phase * h) / h ** 1.5;
		out[i]! += s * env;
	}
}

function kick(out: Float32Array, at: number, gain: number) {
	const from = Math.max(0, Math.floor(at * SYNTH_RATE));
	const to = Math.min(out.length, from + Math.floor(0.12 * SYNTH_RATE));
	for (let i = from; i < to; i++) {
		const n = (i - from) / SYNTH_RATE;
		out[i]! += Math.sin(2 * Math.PI * (52 + 60 * Math.exp(-n * 35)) * n) * Math.exp(-n * 22) * gain;
	}
}
function noise(out: Float32Array, at: number, dur: number, gain: number, rand: () => number) {
	const from = Math.max(0, Math.floor(at * SYNTH_RATE));
	const to = Math.min(out.length, from + Math.floor(dur * SYNTH_RATE));
	for (let i = from; i < to; i++) {
		const n = (i - from) / SYNTH_RATE;
		out[i]! += (rand() * 2 - 1) * Math.exp(-n * (3 / dur)) * gain;
	}
}

/** The pitch of `pc` nearest above `low`. */
const above = (pc: number, low: number) => low + ((pc - low) % 12 + 12) % 12;

export interface Rendered {
	stems: Record<"bass" | "comp" | "voice" | "drums", Float32Array>;
	mix: Float32Array;
}

export function renderItem(item: SynthItem): Rendered {
	const len = Math.ceil(item.durationSec * SYNTH_RATE);
	const bass = new Float32Array(len);
	const comp = new Float32Array(len);
	const voice = new Float32Array(len);
	const drums = new Float32Array(len);
	const rand = mulberry32(item.seed);
	const beat = 60 / item.bpm;
	const barSec = 4 * beat;
	item.bars.forEach((bar, b) => {
		const at = b * barSec;
		const tones = INTERVALS[bar.quality].map((i) => 60 + bar.root + i);
		pluck(bass, at, beat * 1.8, 36 + bar.root, 0.42, 2);
		pluck(bass, at + 2 * beat, beat * 1.8, 36 + bar.root, 0.38, 2);
		for (let q = 0; q < 4; q++)
			tones.forEach((tone, k) =>
				pluck(comp, at + q * beat + k * 0.018, beat * 0.95, tone, 0.22, 3),
			);
		kick(drums, at, 0.8);
		kick(drums, at + 2 * beat, 0.7);
		noise(drums, at + beat, 0.12, 0.4, rand);
		noise(drums, at + 3 * beat, 0.12, 0.4, rand);
		for (let e = 0; e < 8; e++) noise(drums, at + (e * beat) / 2, 0.03, 0.12, rand);
		if (item.voice === "melody") {
			for (const half of [0, 1]) {
				const pick = INTERVALS[bar.quality][Math.floor(rand() * 3)]!;
				sing(voice, at + half * 2 * beat, 2 * beat - 0.05, above((bar.root + pick) % 12, 64), 0.4);
			}
		}
	});
	if (item.voice === "fifth") {
		// The voice holds the key's fifth: three and a half bars sung, half a bar's breath, through the song.
		const fifth = above((item.tonic + 7) % 12, 67);
		for (let b = 0; b < item.bars.length; b += 4) {
			const phrase = Math.min(4, item.bars.length - b) - 0.5;
			sing(voice, b * barSec, phrase * barSec, fifth, 0.5);
		}
	}
	const mix = new Float32Array(len);
	for (const s of [bass, comp, voice, drums]) for (let i = 0; i < len; i++) mix[i]! += s[i]!;
	let peak = 0;
	for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(mix[i]!));
	const g = peak > 0 ? 0.9 / peak : 1;
	for (const s of [bass, comp, voice, drums, mix]) for (let i = 0; i < len; i++) s[i]! *= g;
	return { stems: { bass, comp, voice, drums }, mix };
}
