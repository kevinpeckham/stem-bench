/**
 * Study 53 graders (docs/BRIEF-STUDY53.md, "Measures"). Mechanical only:
 * key names from every source in the corpus parsed to (tonic pitch class,
 * mode); the MIREX weighted score as mir_eval scores it by default; the
 * error class of a wrong key; key changes matched to truth within a
 * registered tolerance; the production decision between the rule and the
 * model (as the brief states it); margin bands; an exact McNemar test.
 */

export type Mode = "major" | "minor";
export interface Key {
	pc: number;
	mode: Mode;
}
export interface KeyAt {
	start: number;
	value: string;
}

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

/**
 * Any key spelling the corpus or an arm uses: "E♭ major" (the app's
 * detectors), "Eb:minor" (GuitarSet), "C:min" / "D#:maj" (Winterreise),
 * "F#maj" / "Emin" / "Amaj" / "C" (the band's settings; a bare tonic is
 * major), "A Major" / "D minor" (the artist's pages), "C major" (JAAH).
 * Null for anything else.
 */
export function parseKey(text: string): Key | null {
	const m = /^\s*([A-Ga-g])([#b♯♭]?)\s*:?\s*(major|minor|maj|min|m)?\s*$/i.exec(text);
	if (!m) return null;
	const accidental = m[2] === "#" || m[2] === "♯" ? 1 : m[2] === "b" || m[2] === "♭" ? -1 : 0;
	const pc = (LETTERS[m[1]!.toUpperCase()]! + accidental + 12) % 12;
	const q = (m[3] ?? "major").toLowerCase();
	const mode: Mode = q === "minor" || q === "min" || q === "m" ? "minor" : "major";
	return { pc, mode };
}

export const keyName = (k: Key) => `${NAMES[k.pc]} ${k.mode}`;
export const sameKey = (a: Key, b: Key) => a.pc === b.pc && a.mode === b.mode;

export type Relation = "exact" | "fifth" | "fourth" | "relative" | "parallel" | "other" | "none";

/**
 * How an estimate stands to the truth. "fifth": same mode, tonic a perfect
 * fifth above (the dominant's key); "fourth": same mode, a fifth below (the
 * subdominant's); "relative": the relative major or minor; "parallel": same
 * tonic, other mode; "none": no estimate.
 */
export function relation(truth: Key, est: Key | null): Relation {
	if (!est) return "none";
	if (sameKey(truth, est)) return "exact";
	const up = (est.pc - truth.pc + 12) % 12;
	if (truth.mode === est.mode && up === 7) return "fifth";
	if (truth.mode === est.mode && up === 5) return "fourth";
	if (truth.mode === "major" && est.mode === "minor" && up === 9) return "relative";
	if (truth.mode === "minor" && est.mode === "major" && up === 3) return "relative";
	if (up === 0) return "parallel";
	return "other";
}

/**
 * The MIREX weighted score as mir_eval.key.weighted_score computes it by
 * default: exact 1, the estimate a fifth ABOVE in the same mode 0.5,
 * relative 0.3, parallel 0.2, else 0. A fifth below scores 0 (mir_eval's
 * default; its descending-fifth option is not used).
 */
export function weighted(truth: Key, est: Key | null): number {
	const r = relation(truth, est);
	return r === "exact" ? 1 : r === "fifth" ? 0.5 : r === "relative" ? 0.3 : r === "parallel" ? 0.2 : 0;
}

/** The opening key of an arm's answer: the key at 0 (the first entry), parsed. */
export function openingOf(keys: KeyAt[] | null): Key | null {
	if (!keys || keys.length === 0) return null;
	return parseKey(keys[0]!.value);
}

/** Consecutive equal keys merged (an arm or an annotation that repeats a key in a row is one key). */
export function mergeKeys(keys: KeyAt[]): KeyAt[] {
	const out: KeyAt[] = [];
	for (const k of keys) {
		const p = parseKey(k.value);
		const last = out.at(-1);
		if (last && p && sameKey(parseKey(last.value)!, p)) continue;
		out.push(k);
	}
	return out;
}

/** The changes an answer reports: every entry after the first, merged first. */
export function changesOf(keys: KeyAt[] | null): KeyAt[] {
	return keys ? mergeKeys(keys).slice(1) : [];
}

/** The registered change tolerance, seconds: one key window. */
export const CHANGE_TOLERANCE = 10;

/**
 * Truth changes found: a truth change counts as found when the answer
 * reports a change within `tol` seconds of it to exactly that key.
 */
export function changeHits(truthChanges: KeyAt[], answer: KeyAt[] | null, tol = CHANGE_TOLERANCE) {
	const reported = changesOf(answer);
	let hits = 0;
	for (const t of truthChanges) {
		const tk = parseKey(t.value)!;
		if (reported.some((r) => Math.abs(r.start - t.start) <= tol && sameKey(parseKey(r.value)!, tk))) hits++;
	}
	return { hits, truth: truthChanges.length, reported: reported.length };
}

/** Reported changes that land within `tol` of some truth boundary (any annotator's), whatever key they name. */
export function changesNearBoundaries(answer: KeyAt[] | null, boundaries: number[], tol = CHANGE_TOLERANCE) {
	return changesOf(answer).filter((r) => boundaries.some((b) => Math.abs(b - r.start) <= tol)).length;
}

/** Production's sure-margin (stem-shovel CHORDS_KEY_SURE at dab2b7eb), restated for the decision. */
export const SURE = 0.1;

/**
 * The production decision as the brief registers it: the rule's keys when
 * its margin is at least 0.1; otherwise the model's parsed keys; the rule's
 * when the model's answer does not parse (or the model was not asked).
 */
export function hybrid(
	rule: { keys: KeyAt[]; margin: number },
	model: { keys: KeyAt[] | null } | null,
): { keys: KeyAt[]; source: "rule-sure" | "model" | "rule-fallback" } {
	if (rule.margin >= SURE) return { keys: rule.keys, source: "rule-sure" };
	if (model?.keys) return { keys: model.keys, source: "model" };
	return { keys: rule.keys, source: "rule-fallback" };
}

/** The registered margin bands. */
export function marginBand(m: number): "0-0.05" | "0.05-0.1" | "0.1-0.2" | "0.2+" {
	return m < 0.05 ? "0-0.05" : m < 0.1 ? "0.05-0.1" : m < 0.2 ? "0.1-0.2" : "0.2+";
}

/** Two-sided exact McNemar p over the discordant pairs (b: only A right, c: only B right). */
export function mcnemarExact(b: number, c: number): number {
	const n = b + c;
	if (n === 0) return 1;
	const k = Math.min(b, c);
	let p = 0;
	let coef = 1; // C(n, 0)
	for (let i = 0; i <= k; i++) {
		if (i > 0) coef = (coef * (n - i + 1)) / i;
		p += coef;
	}
	return Math.min(1, (2 * p) / 2 ** n);
}
