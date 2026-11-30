/**
 * Study 53 fixture (docs/BRIEF-STUDY53.md, "Corpus"): the manifest of every
 * item with its key truth, the synthesized items' audio, the detector's
 * inputs at the app's decode rate, and the chord model's runs on every mix.
 * No arm is scored here: the runs are the fixture, as Basic Pitch's notes
 * were Study 1's. Audio stays in gitignored folders; the manifest and the
 * runs are committed.
 *
 *   bun scripts/build-fixture53.ts
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { parseKey, type KeyAt, keyName, mergeKeys } from "../src/study53/grade53.js";
import { runsFromNchord, type NchordOut } from "../src/study53/runs53.js";
import { renderItem, SYNTH_RATE, synthItems } from "../src/study53/synth53.js";

const root = new URL("../", import.meta.url).pathname;
const PY = `${root}.venv-study10/bin/python`;
const NCHORD = `${root}scripts/study10/nchord.py`;
const AUDIO = `${root}corpus-study53/`;
const RUNS = `${root}results/study53-chords/`;
mkdirSync(AUDIO, { recursive: true });
mkdirSync(RUNS, { recursive: true });

type Group = "mmkk" | "jw" | "jaah" | "guitarset" | "winterreise" | "synthetic";
export interface Item53 {
	id: string;
	group: Group;
	truthKind: "typed" | "synthetic";
	truthSource: string;
	/** The mix at 22050 Hz mono, the chord model's input. */
	mix22: string;
	/** The detector's input: the stems (or the one file) at 32 kHz, longest first. */
	stems32: string[];
	durationSec: number;
	truth: {
		keys: KeyAt[];
		/** Opening key graded? (Winterreise: only where its three annotators agree.) */
		opening: boolean;
		/** "single": the truth holds one key (false changes counted); "graded": its changes are graded; "excluded": neither. */
		changes: "single" | "graded" | "excluded";
		/** Truth changes graded for hits (Winterreise: annotator 1's changes whose new key lasts 20 s). */
		gradedChanges: KeyAt[];
		/** Every annotator's boundaries, for reported changes near a boundary (Winterreise only). */
		boundaries?: number[];
		note?: string;
	};
	synth?: { cls: string; chart: string[]; bpm: number };
	sha256: string;
}

const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
const secondsOf = (raw: string, rate = 22050) => statSync(raw).size / 4 / rate;

function resample(src: string, dst: string, from: number, to: number) {
	if (existsSync(dst)) return;
	const p = Bun.spawnSync([
		"ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
		"-f", "f32le", "-ar", String(from), "-ac", "1", "-i", src,
		"-ar", String(to), "-f", "f32le", dst,
	]);
	if (p.exitCode !== 0) throw new Error(`ffmpeg failed on ${src}: ${p.stderr}`);
}

const items: Item53[] = [];
const keyOf = (text: string): string => {
	const k = parseKey(text);
	if (!k) throw new Error(`unparsed key ${text}`);
	return keyName(k);
};

// ---- MMKK (Badverbs): the band's own key settings, typed by Kevin.
const mmkk = JSON.parse(readFileSync(`${root}corpus/fixture-mmkk.json`, "utf8")) as {
	songs: { slug: string; declared: { key: { start: number; value: string }[] }; stems: { name: string; url: string; seconds: number }[]; mix?: { seconds: number } | null }[];
};
/** Files on a song that are not stems of its arrangement: a demo named after the song, far shorter than the mix. */
const MMKK_NOT_STEMS = new Set(["yBbWRO2soPRWaRPBfNCKA.m4a", "Vw3QO1a1w9qEuCxekdLAz.mp3"]);
for (const s of mmkk.songs) {
	if (!s.declared.key.length) continue; // the-cure-was-my-beatles: no key typed
	const dir = `corpus-mmkk/${s.slug}/`;
	const hasMix = existsSync(`${root}${dir}mix.mp3.22050.f32le.raw`);
	const files = s.stems.map((st) => st.url.split("/").at(-1)!).filter((f) => !MMKK_NOT_STEMS.has(f));
	const stems22 = files.map((f) => `${dir}${f}.22050.f32le.raw`).sort((a, b) => secondsOf(`${root}${b}`) - secondsOf(`${root}${a}`));
	const mix22 = hasMix ? `${dir}mix.mp3.22050.f32le.raw` : stems22[0]!;
	const keys = s.declared.key.map((k) => ({ start: k.start, value: keyOf(k.value) }));
	const id = `mmkk-${s.slug}`;
	const stems32 = stems22.map((p, i) => {
		const out = `corpus-study53/real/${id}/${i}.32000.f32le.raw`;
		mkdirSync(`${root}corpus-study53/real/${id}`, { recursive: true });
		resample(`${root}${p}`, `${root}${out}`, 22050, SYNTH_RATE);
		return out;
	});
	const changes = s.slug === "mop-heart" ? "graded" : s.slug === "interbellum" ? "excluded" : "single";
	items.push({
		id,
		group: "mmkk",
		truthKind: "typed",
		truthSource: "the band's key setting on stemshovel.com (corpus/fixture-mmkk.json declared.key), typed by Kevin",
		mix22,
		stems32,
		durationSec: secondsOf(`${root}${mix22}`),
		truth: {
			keys,
			opening: true,
			changes,
			gradedChanges: changes === "graded" ? keys.slice(1) : [],
			note:
				s.slug === "interbellum"
					? "the setting holds C only; the band's chart has an A major section (DAOM) from 110.6 s and returns to C: changes not graded"
					: s.slug === "mop-heart"
						? "the setting changes to B major at 99.64 s (the Outro)"
						: undefined,
		},
		sha256: sha(`${root}${mix22}`),
	});
}

// ---- Josh Woodward: the artist's own declared key (CC BY recordings, Studies 34/35).
for (const dir of ["corpus/study34-truth", "corpus/study35-truth"]) {
	for (const f of readdirSync(`${root}${dir}`).filter((f) => f.startsWith("jw-"))) {
		const t = JSON.parse(readFileSync(`${root}${dir}/${f}`, "utf8")) as { declared: { key: string } };
		const slug = f.replace(".truth.json", "");
		const raw = existsSync(`${root}corpus-study34/${slug}.mp3.22050.f32le.raw`)
			? `corpus-study34/${slug}.mp3.22050.f32le.raw`
			: `corpus-study35/${slug}.mp3.22050.f32le.raw`;
		const id = `jw-${slug.slice(3)}`;
		const out = `corpus-study53/real/${id}/0.32000.f32le.raw`;
		mkdirSync(`${root}corpus-study53/real/${id}`, { recursive: true });
		resample(`${root}${raw}`, `${root}${out}`, 22050, SYNTH_RATE);
		items.push({
			id,
			group: "jw",
			truthKind: "typed",
			truthSource: `the artist's declared key on joshwoodward.com (${dir}/${f} declared.key)`,
			mix22: raw,
			stems32: [out],
			durationSec: secondsOf(`${root}${raw}`),
			truth: { keys: [{ start: 0, value: keyOf(t.declared.key) }], opening: true, changes: "single", gradedChanges: [] },
			sha256: sha(`${root}${raw}`),
		});
	}
}

// ---- JAAH: the dataset's annotated key, where it names a mode (St. Louis Blues says only "D": left out).
for (const slug of ["dippermouth-blues", "livery-stable-blues"]) {
	const t = JSON.parse(readFileSync(`${root}corpus/study34-truth/${slug}.truth.json`, "utf8")) as { key: string };
	const raw = `corpus-study34/${slug}.mp3.22050.f32le.raw`;
	const id = `jaah-${slug}`;
	const out = `corpus-study53/real/${id}/0.32000.f32le.raw`;
	mkdirSync(`${root}corpus-study53/real/${id}`, { recursive: true });
	resample(`${root}${raw}`, `${root}${out}`, 22050, SYNTH_RATE);
	items.push({
		id,
		group: "jaah",
		truthKind: "typed",
		truthSource: `JAAH annotation key "${t.key}" (MTG, CC BY; corpus/study34-truth/${slug}.truth.json)`,
		mix22: raw,
		stems32: [out],
		durationSec: secondsOf(`${root}${raw}`),
		truth: { keys: [{ start: 0, value: keyOf(t.key) }], opening: true, changes: "single", gradedChanges: [] },
		sha256: sha(`${root}${raw}`),
	});
}

// ---- GuitarSet: player 00's thirty comping excerpts, the JAMS key_mode annotation.
const GS = `${root}corpus-study38/guitarset/`;
for (const f of readdirSync(`${GS}annotation`).filter((f) => /^00_.*_comp\.jams$/.test(f)).sort()) {
	const j = JSON.parse(readFileSync(`${GS}annotation/${f}`, "utf8")) as {
		annotations: { namespace: string; data: { time: number; value: string }[] }[];
	};
	const km = j.annotations.find((a) => a.namespace === "key_mode")!.data;
	const name = f.replace(".jams", "");
	const raw = `corpus-study38/guitarset/raw/${name}.22050.f32le.raw`;
	const id = `gs-${name.slice(3, -5)}`;
	const out = `corpus-study53/real/${id}/0.32000.f32le.raw`;
	mkdirSync(`${root}corpus-study53/real/${id}`, { recursive: true });
	resample(`${root}${raw}`, `${root}${out}`, 22050, SYNTH_RATE);
	const keys = mergeKeys(km.map((d) => ({ start: d.time, value: keyOf(d.value) })));
	items.push({
		id,
		group: "guitarset",
		truthKind: "typed",
		truthSource: `GuitarSet v1.1.0 key_mode annotation (CC BY 4.0; ${f})`,
		mix22: raw,
		stems32: [out],
		durationSec: secondsOf(`${root}${raw}`),
		truth: { keys, opening: true, changes: keys.length === 1 ? "single" : "excluded", gradedChanges: [] },
		sha256: sha(`${root}${raw}`),
	});
}

// ---- Winterreise (SWD v2.1): three annotators' local keys on the audio.
const SWD = `${root}corpus-study38/winterreise/swd/02_Annotations/`;
function localKeys(ann: number, perf: string): KeyAt[] {
	const rows = readFileSync(`${SWD}ann_audio_localkey-ann${ann}/${perf}.csv`, "utf8").trim().split("\n").slice(1);
	return mergeKeys(
		rows.map((r) => {
			const [start, , key] = r.split(";");
			return { start: Number(start), value: keyOf(key!.replaceAll('"', "")) };
		}),
	);
}
for (const f of readdirSync(`${root}corpus-study38/winterreise/raw`).sort()) {
	const perf = f.replace(".22050.f32le.raw", "");
	const raw = `corpus-study38/winterreise/raw/${f}`;
	const anns = [1, 2, 3].map((a) => localKeys(a, perf));
	const openings = anns.map((a) => a[0]!.value);
	const agree = openings.every((o) => o === openings[0]);
	const a1 = anns[0]!;
	const durationSec = secondsOf(`${root}${raw}`);
	const ends = a1.map((k, i) => a1[i + 1]?.start ?? durationSec);
	const gradedChanges = a1.slice(1).filter((k, i) => ends[i + 1]! - k.start >= 20);
	const id = `swd-${perf.replace("Schubert_D911-", "")}`;
	const out = `corpus-study53/real/${id}/0.32000.f32le.raw`;
	mkdirSync(`${root}corpus-study53/real/${id}`, { recursive: true });
	resample(`${root}${raw}`, `${root}${out}`, 22050, SYNTH_RATE);
	items.push({
		id,
		group: "winterreise",
		truthKind: "typed",
		truthSource: `Schubert Winterreise Dataset v2.1, ann_audio_localkey-ann1..3/${perf}.csv`,
		mix22: raw,
		stems32: [out],
		durationSec,
		truth: {
			keys: [{ start: 0, value: a1[0]!.value }, ...a1.slice(1)],
			opening: agree,
			changes: a1.length === 1 ? "single" : "graded",
			gradedChanges,
			boundaries: [...new Set(anns.flatMap((a) => a.slice(1).map((k) => k.start)))].sort((x, y) => x - y),
			note: agree ? undefined : `annotators' opening keys differ (${openings.join(" / ")}): opening not graded`,
		},
		sha256: sha(`${root}${raw}`),
	});
}

// ---- Synthetic: eight classes in four keys each.
for (const s of synthItems()) {
	const dir = `corpus-study53/synth/${s.id}/`;
	mkdirSync(`${root}${dir}`, { recursive: true });
	const r = renderItem(s);
	const stems32: string[] = [];
	for (const [name, data] of Object.entries(r.stems)) {
		const p = `${dir}${name}.32000.f32le.raw`;
		writeFileSync(`${root}${p}`, Buffer.from(data.buffer));
		stems32.push(p);
	}
	writeFileSync(`${root}${dir}mix.32000.f32le.raw`, Buffer.from(r.mix.buffer));
	const mix22 = `${dir}mix.22050.f32le.raw`;
	if (existsSync(`${root}${mix22}`)) Bun.spawnSync(["rm", `${root}${mix22}`]);
	resample(`${root}${dir}mix.32000.f32le.raw`, `${root}${mix22}`, SYNTH_RATE, 22050);
	items.push({
		id: s.id,
		group: "synthetic",
		truthKind: "synthetic",
		truthSource: `by construction (src/study53/synth53.ts, class ${s.cls})`,
		mix22,
		stems32,
		durationSec: s.durationSec,
		truth: {
			keys: s.truth,
			opening: true,
			changes: s.truth.length > 1 ? "graded" : "single",
			gradedChanges: s.truth.slice(1),
		},
		synth: { cls: s.cls, chart: s.chart, bpm: s.bpm },
		sha256: sha(`${root}${mix22}`),
	});
}

// ---- The chord model on every mix (Study 10's reference runner), in parallel.
const queue = items.filter((it) => !existsSync(`${RUNS}${it.id}.json`));
console.log(`${items.length} items; chord model to run on ${queue.length}`);
const workers = Math.max(1, Math.min(8, cpus().length - 2));
let next = 0;
await Promise.all(
	Array.from({ length: workers }, async () => {
		while (next < queue.length) {
			const it = queue[next++]!;
			const tmp = `${AUDIO}${it.id}.nchord.json`;
			const p = Bun.spawn([PY, NCHORD, "--raw", `${root}${it.mix22}`, "--out", tmp], { stdout: "pipe", stderr: "pipe" });
			if ((await p.exited) !== 0) throw new Error(`nchord failed on ${it.id}: ${await new Response(p.stderr).text()}`);
			const out = JSON.parse(readFileSync(tmp, "utf8")) as NchordOut;
			const runs = runsFromNchord(out);
			writeFileSync(`${RUNS}${it.id}.json`, `${JSON.stringify({ id: it.id, input: it.mix22, inputSha256: it.sha256, ...runs })}\n`);
			console.log(`  ${it.id}: ${runs.runs.length} runs, ${(runs.frames * runs.frameSec).toFixed(1)} s`);
		}
	}),
);

writeFileSync(
	`${root}corpus/study53-manifest.json`,
	`${JSON.stringify(
		{
			note: "Study 53 corpus (docs/BRIEF-STUDY53.md). Built by scripts/build-fixture53.ts. Truth keys are named as the app's detectors name a key. Chord runs in results/study53-chords/<id>.json.",
			items,
		},
		null,
		"\t",
	)}\n`,
);
console.log(
	`manifest: ${items.length} items (${items.filter((i) => i.truthKind === "typed").length} typed, ${items.filter((i) => i.truthKind === "synthetic").length} synthetic)`,
);
