/**
 * Study 53 analysis (docs/BRIEF-STUDY53.md, "Measures", "Decision rules",
 * "Predictions"). Reads the manifest, the deterministic arms and whatever
 * model passes exist; writes results/analysis-study53.txt.
 *
 *   bun scripts/analyze-study53.ts
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import {
	changeHits,
	changesNearBoundaries,
	changesOf,
	hybrid,
	type KeyAt,
	marginBand,
	mcnemarExact,
	openingOf,
	parseKey,
	type Relation,
	relation,
	SURE,
	weighted,
} from "../src/study53/grade53.js";

const root = new URL("../", import.meta.url).pathname;
interface Item {
	id: string;
	group: string;
	truthKind: string;
	durationSec: number;
	truth: { keys: KeyAt[]; opening: boolean; changes: "single" | "graded" | "excluded"; gradedChanges: KeyAt[]; boundaries?: number[] };
	synth?: { cls: string };
}
const items = (JSON.parse(readFileSync(`${root}corpus/study53-manifest.json`, "utf8")) as { items: Item[] }).items;
const arms = new Map(
	(
		JSON.parse(readFileSync(`${root}results/study53-arms.json`, "utf8")) as {
			rows: { id: string; rule: { keys: KeyAt[]; margin: number }; detector: KeyAt[]; detectorMix: KeyAt[] }[];
		}
	).rows.map((r) => [r.id, r]),
);
interface LlmRec { id: string; keys: KeyAt[] | null; parseError: string | null; apiError: string | null; cost: number; usage: { inputTokens: number; outputTokens: number; reasoningTokens: number } }
const passes = readdirSync(`${root}results`)
	.filter((f) => /^study53-llm-.*\.json$/.test(f))
	.sort()
	.map((f) => {
		const j = JSON.parse(readFileSync(`${root}results/${f}`, "utf8")) as { model: string; pass: number; records: LlmRec[] };
		return { name: `${j.model.split("/")[1]}-p${j.pass}`, model: j.model, pass: j.pass, recs: new Map(j.records.map((r) => [r.id, r])) };
	});
const pilot = passes.find((p) => p.model === "google/gemini-3-flash" && p.pass === 1) ?? null;

const lines: string[] = [];
const out = (s = "") => lines.push(s);
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)} %` : "n/a");

type Arm = "detector" | "detectorMix" | "rule" | "llm" | "hybrid";
/** An arm's keys on an item; undefined when the arm did not run on it (a model call not made). */
function keysOf(it: Item, arm: Arm, pass = pilot): KeyAt[] | null | undefined {
	const a = arms.get(it.id)!;
	if (arm === "detector") return a.detector;
	if (arm === "detectorMix") return a.detectorMix;
	if (arm === "rule") return a.rule.keys;
	const rec = pass?.recs.get(it.id);
	if (arm === "llm") return rec ? rec.keys : undefined;
	// hybrid: needs the call only where the rule is unsure
	if (a.rule.margin < SURE && !rec) return undefined;
	return hybrid(a.rule, rec ? { keys: rec.keys } : null).keys;
}

const SETS: [string, (it: Item) => boolean][] = [
	["songs (MMKK, Josh Woodward, JAAH, GuitarSet)", (it) => ["mmkk", "jw", "jaah", "guitarset"].includes(it.group)],
	["Winterreise", (it) => it.group === "winterreise"],
	["synthetic", (it) => it.group === "synthetic"],
	["all typed", (it) => it.truthKind === "typed"],
];
const ARMS: Arm[] = ["detector", "detectorMix", "rule", "llm", "hybrid"];
const CLASSES: Relation[] = ["fifth", "fourth", "relative", "parallel", "other", "none"];

function opening(set: Item[], arm: Arm, pass = pilot) {
	let n = 0, exact = 0, w = 0, missing = 0;
	const errs: Record<string, number> = {};
	for (const it of set) {
		if (!it.truth.opening) continue;
		const k = keysOf(it, arm, pass);
		if (k === undefined) { missing++; continue; }
		const truth = parseKey(it.truth.keys[0]!.value)!;
		const est = openingOf(k);
		const r = relation(truth, est);
		n++;
		if (r === "exact") exact++;
		else errs[r] = (errs[r] ?? 0) + 1;
		w += weighted(truth, est);
	}
	return { n, exact, w: n ? w / n : 0, errs, missing };
}

out("Study 53 — the key from the chords: analysis");
out(`items: ${items.length} (${items.filter((i) => i.truthKind === "typed").length} typed, ${items.filter((i) => i.truthKind === "synthetic").length} synthetic)`);
out(`model passes present: ${passes.map((p) => `${p.name} (${p.recs.size} calls)`).join(", ") || "none"}`);
out();
out("== Q1. Opening key: exact, MIREX weighted, error classes (llm/hybrid = the pilot pass) ==");
for (const [name, f] of SETS) {
	const set = items.filter(f);
	out(`-- ${name}`);
	for (const arm of ARMS) {
		const r = opening(set, arm);
		if (!r.n && !r.missing) continue;
		out(
			`  ${arm.padEnd(12)} exact ${String(r.exact).padStart(3)}/${String(r.n).padEnd(3)} ${pct(r.exact, r.n).padStart(8)}  weighted ${r.w.toFixed(3)}  errors ${CLASSES.filter((c) => r.errs[c]).map((c) => `${c} ${r.errs[c]}`).join(", ") || "none"}${r.missing ? `  (not run on ${r.missing})` : ""}`,
		);
	}
}
out();
out("-- by group (opening exact: detector / rule / llm / hybrid)");
for (const g of ["mmkk", "jw", "jaah", "guitarset", "winterreise", "synthetic"]) {
	const set = items.filter((i) => i.group === g);
	out(`  ${g.padEnd(12)} ${(["detector", "rule", "llm", "hybrid"] as Arm[]).map((a) => { const r = opening(set, a); return `${r.exact}/${r.n}`; }).join("  ")}`);
}
out();
out("-- per item (typed songs and Winterreise): truth | detector | rule (margin) | llm");
for (const it of items.filter((i) => i.group !== "synthetic")) {
	const a = arms.get(it.id)!;
	const l = pilot?.recs.get(it.id);
	const tag = (k: KeyAt[] | null | undefined) => {
		if (k === undefined) return "—";
		const o = openingOf(k);
		const r = relation(parseKey(it.truth.keys[0]!.value)!, o);
		return `${k?.[0]?.value ?? "none"}${r === "exact" ? "" : ` [${r}]`}${k && k.length > 1 ? ` +${k.length - 1}ch` : ""}`;
	};
	out(`  ${it.id.padEnd(28)} ${it.truth.keys[0]!.value.padEnd(10)} | ${tag(a.detector).padEnd(26)} | ${tag(a.rule.keys).padEnd(26)} (${a.rule.margin.toFixed(3)}) | ${tag(l ? l.keys : undefined)}`);
}

out();
out("== Q2. The rule by margin band (opening exact) ==");
for (const [name, f] of SETS) {
	const set = items.filter(f).filter((i) => i.truth.opening);
	const bands: Record<string, [number, number]> = {};
	let sureN = 0, sureX = 0, unN = 0, unX = 0;
	for (const it of set) {
		const a = arms.get(it.id)!;
		const ok = relation(parseKey(it.truth.keys[0]!.value)!, openingOf(a.rule.keys)) === "exact";
		const b = marginBand(a.rule.margin);
		bands[b] = [(bands[b]?.[0] ?? 0) + (ok ? 1 : 0), (bands[b]?.[1] ?? 0) + 1];
		if (a.rule.margin >= SURE) { sureN++; if (ok) sureX++; } else { unN++; if (ok) unX++; }
	}
	out(`-- ${name}: margin >= 0.1: ${sureX}/${sureN} ${pct(sureX, sureN)} right (${pct(sureN, set.length)} of items sure); < 0.1: ${unX}/${unN} ${pct(unX, unN)} right`);
	for (const b of ["0-0.05", "0.05-0.1", "0.1-0.2", "0.2+"]) if (bands[b]) out(`     ${b.padEnd(9)} ${bands[b]![0]}/${bands[b]![1]} ${pct(bands[b]![0], bands[b]![1])}`);
}
out("-- observation, not a gate: other sure-margins on the songs and on all typed items (share sure, right among sure)");
for (const [name, f] of [SETS[0]!, SETS[3]!]) {
	const set = items.filter(f).filter((i) => i.truth.opening);
	const row = [0, 0.02, 0.05, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3].map((t) => {
		const sure = set.filter((it) => arms.get(it.id)!.rule.margin >= t);
		const ok = sure.filter((it) => relation(parseKey(it.truth.keys[0]!.value)!, openingOf(arms.get(it.id)!.rule.keys)) === "exact").length;
		return `${t}: ${pct(sure.length, set.length)} sure, ${pct(ok, sure.length)} right`;
	});
	out(`   ${name}: ${row.join(" | ")}`);
}

out();
out("== Q3. Where the rule is unsure (margin < 0.1): the model against the rule; hybrid, rule and model overall ==");
if (!pilot) out("  (no model pass yet)");
for (const pass of passes) {
	out(`-- pass ${pass.name}`);
	for (const [name, f] of SETS) {
		const set = items.filter(f).filter((i) => i.truth.opening && arms.get(i.id)!.rule.margin < SURE && pass.recs.has(i.id));
		let b = 0, c = 0, rx = 0, lx = 0;
		for (const it of set) {
			const t = parseKey(it.truth.keys[0]!.value)!;
			const r = relation(t, openingOf(arms.get(it.id)!.rule.keys)) === "exact";
			const l = relation(t, openingOf(pass.recs.get(it.id)!.keys)) === "exact";
			if (r) rx++;
			if (l) lx++;
			if (r && !l) b++;
			if (l && !r) c++;
		}
		out(`  ${name}: unsure items ${set.length}; rule right ${rx}, model right ${lx}; only rule ${b}, only model ${c}; exact McNemar p = ${mcnemarExact(b, c).toFixed(4)}`);
	}
	const recs = [...pass.recs.values()];
	const cost = recs.reduce((s, r) => s + r.cost, 0);
	const fails = recs.filter((r) => !r.keys).length;
	out(`  calls ${recs.length}, unparsed or failed ${fails} (${pct(fails, recs.length)}), spend $${cost.toFixed(4)}; mean per call $${(cost / Math.max(1, recs.length)).toFixed(5)}; mean tokens in ${(recs.reduce((s, r) => s + r.usage.inputTokens, 0) / Math.max(1, recs.length)).toFixed(0)}, out ${(recs.reduce((s, r) => s + r.usage.outputTokens, 0) / Math.max(1, recs.length)).toFixed(0)} (reasoning ${(recs.reduce((s, r) => s + r.usage.reasoningTokens, 0) / Math.max(1, recs.length)).toFixed(0)})`);
	for (const [name, f] of SETS) {
		const set = items.filter(f).filter((i) => i.truth.opening && pass.recs.has(i.id));
		const hyCost = set.reduce((s, it) => s + (arms.get(it.id)!.rule.margin < SURE ? pass.recs.get(it.id)!.cost : 0), 0);
		const llCost = set.reduce((s, it) => s + pass.recs.get(it.id)!.cost, 0);
		const row = (["rule", "llm", "hybrid"] as Arm[]).map((a) => { const r = opening(set, a, pass); return `${a} ${r.exact}/${r.n} ${pct(r.exact, r.n)} (w ${r.w.toFixed(3)})`; });
		out(`  ${name} (items with the call made, ${set.length}): ${row.join(" | ")}; cost per song: model-on-every-item $${(llCost / Math.max(1, set.length)).toFixed(5)}, hybrid $${(hyCost / Math.max(1, set.length)).toFixed(5)}`);
	}
}

out();
out("== Q4. Key changes ==");
out("-- false changes on items whose truth holds one key (changes reported per song; share with any)");
for (const [name, f] of SETS) {
	const set = items.filter(f).filter((i) => i.truth.changes === "single");
	if (!set.length) continue;
	const row = ARMS.map((arm) => {
		let n = 0, tot = 0, any = 0;
		for (const it of set) {
			const k = keysOf(it, arm);
			if (k === undefined) continue;
			n++;
			const c = changesOf(k).length;
			tot += c;
			if (c) any++;
		}
		return `${arm} ${n ? (tot / n).toFixed(3) : "n/a"} (${any}/${n})`;
	});
	out(`  ${name} [${set.length} single-key]: ${row.join(" | ")}`);
}
out("-- truth changes found (within 10 s, to the same key) on items whose changes are graded");
for (const [name, f] of SETS) {
	const set = items.filter(f).filter((i) => i.truth.changes === "graded");
	if (!set.length) continue;
	const row = ARMS.map((arm) => {
		let hits = 0, truth = 0, reported = 0, near = 0, n = 0;
		for (const it of set) {
			const k = keysOf(it, arm);
			if (k === undefined) continue;
			n++;
			const h = changeHits(it.truth.gradedChanges, k);
			hits += h.hits; truth += h.truth; reported += h.reported;
			near += changesNearBoundaries(k, it.truth.boundaries ?? it.truth.gradedChanges.map((c) => c.start));
		}
		return `${arm} ${hits}/${truth} found, ${reported} reported (${near} near a boundary) on ${n}`;
	});
	out(`  ${name} [${set.length} items]: ${row.join(" | ")}`);
}

out();
out("== Q5. The synthetic classes: opening right of four (detector / rule / llm / hybrid), and changes ==");
for (const cls of [...new Set(items.filter((i) => i.synth).map((i) => i.synth!.cls))]) {
	const set = items.filter((i) => i.synth?.cls === cls);
	const row = (["detector", "rule", "llm", "hybrid"] as Arm[]).map((a) => { const r = opening(set, a); return `${r.exact}/${r.n}${Object.keys(r.errs).length ? ` (${Object.entries(r.errs).map(([k, v]) => `${k} ${v}`).join(", ")})` : ""}`; });
	const margins = set.map((i) => arms.get(i.id)!.rule.margin.toFixed(3)).join(", ");
	const ch = (["detector", "rule", "llm", "hybrid"] as Arm[]).map((a) => set.map((i) => { const k = keysOf(i, a); return k === undefined ? "—" : String(changesOf(k).length); }).join(""));
	out(`  ${cls.padEnd(20)} ${row.join(" | ")}  margins ${margins}  changes ${ch.join("/")}`);
	if (cls === "modulation-up-tone") {
		const hits = (["detector", "rule", "llm", "hybrid"] as Arm[]).map((a) => set.reduce((s, i) => { const k = keysOf(i, a); return s + (k === undefined ? 0 : changeHits(i.truth.gradedChanges, k).hits); }, 0));
		out(`    modulation found: detector ${hits[0]}/4, rule ${hits[1]}/4, llm ${hits[2]}/4, hybrid ${hits[3]}/4`);
	}
}
out("-- per synthetic item: truth | detector | rule (margin) | llm");
for (const it of items.filter((i) => i.synth)) {
	const a = arms.get(it.id)!;
	const l = pilot?.recs.get(it.id);
	const s = (k: KeyAt[] | null | undefined) => (k === undefined ? "—" : k === null ? "none" : k.map((x) => `${x.value}@${x.start.toFixed(0)}`).join(">"));
	out(`  ${it.id.padEnd(34)} ${s(it.truth.keys).padEnd(22)} | ${s(a.detector).padEnd(30)} | ${s(a.rule.keys).padEnd(26)} (${a.rule.margin.toFixed(3)}) | ${s(l ? l.keys : undefined)}`);
}

// ---- The registered decision rules and predictions, computed.
out();
out("== Decision rules (registered) ==");
const songs = items.filter(SETS[0]![1]).filter((i) => i.truth.opening);
const typedSyn = items.filter((i) => i.truth.opening);
const isExact = (it: Item, k: KeyAt[] | null | undefined) =>
	k !== undefined && relation(parseKey(it.truth.keys[0]!.value)!, openingOf(k)) === "exact";
const share = (set: Item[], arm: Arm) => { const r = opening(set, arm); return { ...r, p: r.n ? r.exact / r.n : 0 }; };
const det = share(songs, "detector");
const rul = share(songs, "rule");
const fifth = items.filter((i) => i.synth?.cls === "fifth-voice");
const fifthRule = fifth.filter((i) => isExact(i, keysOf(i, "rule"))).length;
const d1 = rul.p - det.p >= 0.05 && rul.w >= det.w && fifthRule >= 3;
out(`S53-D1 ${d1 ? "PASS" : "FAIL"}: rule ${pct(rul.exact, rul.n)} vs detector ${pct(det.exact, det.n)} (Δ ${((rul.p - det.p) * 100).toFixed(1)} pts, need ≥ 5); weighted ${rul.w.toFixed(3)} vs ${det.w.toFixed(3)}; fifth-voice ${fifthRule}/4 (need ≥ 3)`);
const sure = songs.filter((i) => arms.get(i.id)!.rule.margin >= SURE);
const sureOk = sure.filter((i) => isExact(i, keysOf(i, "rule"))).length;
const d2acc = sure.length > 0 && sureOk / sure.length >= 0.9;
const d2cov = sure.length / songs.length >= 0.4;
out(`S53-D2 ${d2acc && d2cov ? "PASS" : "FAIL"}: right at margin ≥ 0.1 ${sureOk}/${sure.length} ${pct(sureOk, sure.length)} (need ≥ 90 %: ${d2acc ? "yes" : "no"}); coverage ${pct(sure.length, songs.length)} (need ≥ 40 %: ${d2cov ? "yes" : "no"})`);
if (pilot) {
	const unsure = typedSyn.filter((i) => arms.get(i.id)!.rule.margin < SURE && pilot.recs.has(i.id));
	const rx = unsure.filter((i) => isExact(i, keysOf(i, "rule"))).length;
	const lx = unsure.filter((i) => isExact(i, keysOf(i, "llm"))).length;
	const missingUnsure = typedSyn.filter((i) => arms.get(i.id)!.rule.margin < SURE && !pilot.recs.has(i.id)).length;
	const hy = share(songs, "hybrid");
	const d3 = lx > rx && hy.exact >= rul.exact && missingUnsure === 0;
	out(`S53-D3 ${d3 ? "PASS" : "FAIL"} (pilot): unsure items ${unsure.length}${missingUnsure ? ` (${missingUnsure} NOT CALLED)` : ""}: model right ${lx}, rule right ${rx} (need model > rule); songs set hybrid ${hy.exact}/${hy.n} vs rule ${rul.exact}/${rul.n} (need ≥)`);
	const ll = share(songs, "llm");
	const d4 = ll.missing === 0 && ll.p - hy.p >= 0.05;
	out(`S53-D4 ${d4 ? "PASS" : "FAIL"} (pilot): songs set model ${pct(ll.exact, ll.n)} vs hybrid ${pct(hy.exact, hy.n)} (Δ ${((ll.p - hy.p) * 100).toFixed(1)} pts, need ≥ 5)${ll.missing ? `; model not called on ${ll.missing}` : ""}`);
} else out("S53-D3, S53-D4: no model pass yet");
const single = items.filter((i) => i.truth.changes === "single");
const fc = (arm: Arm) => single.reduce((s, i) => s + changesOf(keysOf(i, arm) ?? null).length, 0) / single.length;
const mods = items.filter((i) => i.synth?.cls === "modulation-up-tone");
const modHits = mods.reduce((s, i) => s + changeHits(i.truth.gradedChanges, keysOf(i, "rule") ?? null).hits, 0);
const d5 = fc("rule") <= fc("detector") && fc("rule") <= 0.2 && modHits >= 3;
out(`S53-D5 ${d5 ? "PASS" : "FAIL"}: false changes per single-key song (${single.length}): rule ${fc("rule").toFixed(3)}, detector ${fc("detector").toFixed(3)} (rule ≤ detector and ≤ 0.2); synthetic modulations found by the rule ${modHits}/4 (need ≥ 3)`);

out();
out("== Predictions ==");
const commonest = (errs: Record<string, number>) => Object.entries(errs).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "none";
const res: [string, boolean | null, string][] = [];
res.push(["P1 rule ≥ detector + 10 pts (songs)", rul.p - det.p >= 0.1, `${((rul.p - det.p) * 100).toFixed(1)} pts`]);
res.push(["P2 detector's commonest error fifth or fourth", ["fifth", "fourth"].includes(commonest(det.errs)), commonest(det.errs)]);
res.push(["P3 rule's commonest error relative", commonest(rul.errs) === "relative", commonest(rul.errs)]);
res.push(["P4 ≥ 90 % right at margin ≥ 0.1", d2acc, pct(sureOk, sure.length)]);
res.push(["P5 ≥ 30 % of songs under 0.1", 1 - sure.length / songs.length >= 0.3, pct(songs.length - sure.length, songs.length)]);
if (pilot) {
	const unsure = typedSyn.filter((i) => arms.get(i.id)!.rule.margin < SURE && pilot.recs.has(i.id));
	const rx = unsure.filter((i) => isExact(i, keysOf(i, "rule"))).length;
	const lx = unsure.filter((i) => isExact(i, keysOf(i, "llm"))).length;
	res.push(["P6 model ≥ rule + 3 on unsure items", lx - rx >= 3, `${lx} vs ${rx}`]);
	const recs = [...pilot.recs.values()];
	const fails = recs.filter((r) => !r.keys).length;
	res.push(["P11 ≤ 2 % of answers unparsed", fails / recs.length <= 0.02, `${fails}/${recs.length}`]);
} else {
	res.push(["P6", null, "no pilot"]);
	res.push(["P11", null, "no pilot"]);
}
res.push(["P7 rule's false changes < detector's", fc("rule") < fc("detector"), `${fc("rule").toFixed(3)} vs ${fc("detector").toFixed(3)}`]);
const fifthDet = fifth.filter((i) => isExact(i, keysOf(i, "detector"))).length;
res.push(["P8 fifth-voice: rule 4/4, detector ≤ 2/4", fifthRule === 4 && fifthDet <= 2, `rule ${fifthRule}, detector ${fifthDet}`]);
const borrowed = items.filter((i) => i.synth?.cls === "borrowed-chords");
const borrowedWrong = borrowed.filter((i) => !isExact(i, keysOf(i, "rule"))).length;
res.push(["P9 borrowed-chords: rule wrong on ≥ 2/4", borrowedWrong >= 2, `${borrowedWrong} wrong`]);
res.push(["P10 rule finds ≥ 3/4 modulations", modHits >= 3, `${modHits}`]);
const swd = items.filter((i) => i.group === "winterreise");
const swdArms = (["detector", "rule", ...(pilot ? ["llm", "hybrid"] : [])] as Arm[]).map((a) => share(swd, a));
res.push(["P12 Winterreise: every arm under 70 %", swdArms.every((r) => r.p < 0.7), swdArms.map((r) => pct(r.exact, r.n)).join(", ")]);
for (const [name, ok, detail] of res) out(`  ${ok === null ? "—" : ok ? "right" : "WRONG"}  ${name}: ${detail}`);

// ---- Post hoc, labelled (added after registration on the app's word, 2026-11-30): production's
// shipped fallback (stem-shovel src/lib/server/chordsKey.ts at 498ffeb4) keeps the detector's key
// when the model fails or does not parse, where the registered hybrid falls back to the rule's.
out();
out("== Post hoc (not registered): production's shipped fallback, the detector's key when the model fails ==");
if (pilot) {
	const branch = items.filter((i) => arms.get(i.id)!.rule.margin < SURE && pilot.recs.has(i.id) && !pilot.recs.get(i.id)!.keys);
	out(`  unsure items whose model answer failed or did not parse: ${branch.length}${branch.length ? ` (${branch.map((i) => i.id).join(", ")})` : ""}`);
	for (const [name, f] of SETS) {
		const set = items.filter(f).filter((i) => i.truth.opening);
		let x = 0;
		for (const it of set) {
			const a = arms.get(it.id)!;
			const rec = pilot.recs.get(it.id);
			const k = a.rule.margin >= SURE ? a.rule.keys : rec?.keys ? rec.keys : a.detector;
			if (isExact(it, k)) x++;
		}
		out(`  ${name}: production hybrid ${x}/${set.length} ${pct(x, set.length)} vs registered hybrid ${share(set, "hybrid").exact}/${set.length}`);
	}
}

writeFileSync(`${root}results/analysis-study53.txt`, `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
void existsSync;
