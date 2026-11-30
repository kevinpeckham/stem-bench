# Study 53: the key from the chords

Registered 2026-11-30, before any key below was computed by any arm. The
brief, the corpus manifest, the chord model's runs on every item, the
ports, the graders, the runners and their tests are one commit; the
deterministic arms and the model pilot follow it. Asked for by Kevin on
2026-11-30 ("let's write the bench brief and run a study"), with the
pilot's go-ahead in the same request; the matrix is registered and
waits for his approval after the pilot's results are committed.

## Why

stem-shovel sets a new song's key at upload with a classical detector:
chroma per ten-second window matched against the Krumhansl-Kessler
profiles, a best path through the 24 keys with a cost of 0.35 per change
(`detectKeys`, src/lib/audio/analysis.ts). A user reported a song in a
major key, guitar and voice, whose voice rests on the fifth degree
through most of the song: the detector named the key of the fifth.
Profile matching weighs pitch classes, and a part that sits on the fifth
makes the fifth's key the better match; profiles also confuse a key with
its relative. The app already runs the ChordMini chord model on every
song's mix after upload (Studies 17 and 19) and stores its runs, and
nothing read a key from them. The app has now written a rule that does
(`keyFromChords`), and a request that asks a language model where the
rule is unsure. This study measures both, against the detector, on
recordings with typed keys and on synthesized cases built to break one
or the other.

**Privacy.** The reporting user's audio, chords, title and name are not
in this repository in any form and were never read by the bench. The
failure is reproduced generically by the synthetic class
`fifth-voice` (a voice holding the fifth over I, V, IV, iii and ii) in
four keys chosen without reference to the report. The app's own unit
test file for the rule carries the report's chord pattern and is
therefore NOT ported; the bench writes its own tests.

## The production code (pinned)

stem-shovel commit `dab2b7eb302c4d2a5bd273e62b8b03f09ac7726a` ("feat: a
key read from the chord model's runs, by rule, and the model's request
and answer"; the rule is not yet wired into the app). Copied byte for
byte into `src/study53/port/`, with only the import lines rewritten (the
app's `#lib` aliases to siblings; `barmark` to the bench's alias of
barmark 0.26.0, the app's version at that commit).
`tests/study53.test.ts` pins every file by the SHA-256 of the app's text
at that commit:

| port | app path | role |
|---|---|---|
| keyFromChords.ts | src/lib/utils/keyFromChords.ts | the rule: per ten-second window each of the 24 keys scores the chord time whose triad lies in its scale (a minor key also takes its major V; the tonic triad counts half as much again); best path with a cost of 1 per change; `margin` = the least certain key's lead over the next key as a share of chord time |
| chordsKey.ts | src/lib/constants/chordsKey.ts | `CHORDS_KEY_SURE = 0.1`, `CHORDS_KEY_MAX = 8`, `KEY_FROM_CHORDS_SYSTEM` (the system prompt), `DETECTOR_NOTE_NAMES` |
| keyFromChordsMessage.ts | src/lib/utils/keyFromChordsMessage.ts | the user message built from the runs |
| parseChordsKeyAnswer.ts | src/lib/utils/parseChordsKeyAnswer.ts | the answer parser |
| keyWindows.ts, chordminiRuns.ts, chordminiRunsOf.ts | src/lib/utils/ | windows and the stored run shape |
| analysis.ts, tempoLadderMatch.ts | src/lib/audio/analysis.ts and its one import | the detector as of v0.274.0 (whole-octave chroma bands, 1/f weighting, rest gate) |

The ports are not improved. A defect found in them is reported, never
fixed here.

**The production decision**, as the app intends it and as this study
registers it (`hybrid` in src/study53/grade53.ts): the rule's keys when
its margin is at least 0.1; otherwise the model's parsed answer; the
rule's keys when the model's answer does not parse.

## Arms

All arms read the same items. The detector reads audio; the rule and
the model read the chord model's runs on the mix.

- **detector** ($0): the upload path at dab2b7eb
  (StemUploader.svelte): per stem `extractKeySegments(buffer,
  keyWindows(buffer.duration))`, then `combineKeySegments`, then
  `detectKeys` with its default 0.35. Stems where the bench holds the
  song's stems (the five Badverbs songs with stems and every synthetic
  item); the one file otherwise, as a single upload.
- **detectorMix** ($0, secondary, gates nothing): the same on the mix
  as one file; identical to `detector` wherever the item is one file.
- **rule** ($0): `keyFromChords(runs)`.
- **llm** (the spend): `generateText` through the Vercel AI Gateway
  with system `KEY_FROM_CHORDS_SYSTEM` and prompt
  `keyFromChordsMessage(runs)`, the answer through
  `parseChordsKeyAnswer(text, frames × frameSec)`; an unparsed answer
  or a failed call is no key. Asked on every item, so that both "the
  model on every song" and the hybrid are measured from the same calls.
- **hybrid**: the production decision over `rule` and `llm`.

**The model.** Production's intended model for this call is
`google/gemini-3-flash` (the app's cheap text model, `MODEL` in
src/lib/server/aiDetect.ts). The pilot runs it, once per item. The
matrix (not run without Kevin's approval) adds two more passes of
`google/gemini-3-flash` and one of `anthropic/claude-fable-5-1` (the
app's document model, with its production options: adaptive thinking,
low effort).

### Registered deviations from production

1. **The chord runs come from the Python reference** (scripts/study10/nchord.py,
   ChordMini as Study 10 pinned it), turned into the app's stored run
   shape by `runsFromNchord` (src/study53/runs53.ts). Study 19 measured
   the app's TypeScript pipeline against this reference at 100.000 %
   frame agreement on four real mixes, and reconstructed frames from
   segments exactly as here.
2. **Decoding.** The app decodes each uploaded file in the browser at
   32 kHz (`STEM_CONTEXT_RATE`); the bench's audio is already 22050 Hz
   mono, so the detector's inputs are those raws resampled to 32 kHz by
   ffmpeg (the synthetic stems are rendered at 32 kHz directly). The
   detector's key band ends at 3.5 kHz, far under either Nyquist.
3. **Stem order.** `combineKeySegments` takes the first stem's windows
   as the song's (a stem longer than the first loses its later
   windows), so the result depends on upload order. The bench passes
   stems longest first. Two files on Badverbs songs that are demos
   named after the song (45 s and 82 s against mixes of 147 s and
   135 s) are not stems of the arrangement and are left out.
4. **The model call.** The app's request is not wired yet; the call
   shape is the app's listening calls' (system + user text, no
   provider options for Gemini) with the house's standing deviation,
   temperature 0, and a cap of 8000 output tokens (none in production),
   `maxRetries` 4.

## Corpus (corpus/study53-manifest.json; runs in results/study53-chords/)

**129 items: 97 with independently typed key truth, 32 synthetic.**

Typed (truth written by someone other than the bench, before this study):

| group | items | truth | audio rights |
|---|---|---|---|
| Badverbs (MMKK) | 7 | the band's key setting on stemshovel.com, typed by Kevin (corpus/fixture-mmkk.json): Eat All the Clocks E minor, Interbellum C, Letter Lands F♯, Mop Heart A then B at 99.6 s, Peaceful Dreams D, I Liked You Wild F, The Bells G | Kevin's outright (the registered exception since Study 10) |
| Josh Woodward | 10 | the artist's declared key on joshwoodward.com (Studies 34/35 truth files, `declared.key`) | CC BY 4.0 |
| JAAH | 2 | the dataset's annotated key: Dippermouth Blues C major, Livery Stable Blues E♭ major (St. Louis Blues is left out: its annotation names no mode) | public domain recordings, CC BY annotations |
| GuitarSet v1.1.0 | 30 | the JAMS `key_mode` annotation of player 00's thirty comping excerpts (14 to 46 s each) | CC BY 4.0 |
| Schubert Winterreise Dataset v2.1 | 48 | three annotators' local keys on the audio (24 songs, two performances); the opening key graded only where all three agree (they agree on all 48) | the dataset's licence, analysed locally as in Study 38 |

The **songs set** (Badverbs, Josh Woodward, JAAH, GuitarSet: 49 items)
is the app's domain and is what the decision rules gate on. Winterreise
(voice and piano, art song, frequent local modulation) is reported
beside it and carries most of the graded key changes.

**The synthetic set** (src/study53/synth53.ts, 32 items): eight classes
in four keys each, each item four stems (bass, comp, voice, drums) whose
sum is the mix. Major classes in D, F, A♭ and B at 96, 108, 120 and 132
bpm; the minor class in A, C, F♯ and B♭ minor. Truth by construction:

1. `fifth-voice`: a voice holds the key's fifth (three and a half bars
   sung, half a bar's breath) over I V IV I and iii ii iii ii sections.
   Truth: I.
2. `relative-tie`: I vi IV V, each a bar, ten times, then I I. The key
   and its relative hold the same chord time: truth I major, registered
   as the music's intent; it is built to test whether the rule's margin
   falls under 0.1 and what the model then says.
3. `one-four-vamp`: I IV twenty times, then I I (I-IV in I, or V-I in
   IV). Truth: I.
4. `blues-sevenths`: three twelve-bar choruses on I7, IV7 and V7, then
   I7. Truth: I major.
5. `minor-major-five`: i iv V i and i VI iv V in a minor key. Truth: i
   minor.
6. `borrowed-chords`: I bVII IV I and I IV iv I. Truth: I major.
7. `modulation-up-tone`: 24 bars of I IV V vi I vi IV V, then the same
   a tone up for 24 bars, which stays. Truth: I at 0, the new key at the
   25th bar.
8. `rest-on-five`: I IV V I four times, twelve bars resting on V (V V7
   Vsus4 V), I IV V I four times. Truth: I throughout, no change.

Every item but the fifth-voice class has a voice singing chord tones.

**Fixture check (before registration, scoring no key):**
scripts/check-fixture53.ts, the share of each synthetic item's charted
time where the chord model names the charted root:
0.902 to 0.994, every item (results/study53-fixture-check.json). The
chord model hears the synthesized chords; none is a defective fixture.
That also means the synthetic set exercises the rule more than the
chord model's own mistakes, which the real recordings carry.

## Measures (src/study53/grade53.ts, tests/study53.test.ts)

- **Opening key**: an arm's first key against the truth's key at 0.
  Exact = tonic and mode. **MIREX weighted** score as mir_eval scores it
  by default: exact 1, the estimate a perfect fifth above in the same
  mode 0.5, relative 0.3, parallel 0.2, else 0. **Error classes**:
  fifth (a fifth above, same mode), fourth (a fifth below, same mode),
  relative, parallel, other, none.
- **Margin bands** of the rule: [0, 0.05), [0.05, 0.1), [0.1, 0.2),
  ≥ 0.2; accuracy at ≥ 0.1 (sure) and below (unsure).
- **Key changes.** Tolerance 10 s (one window). On items whose truth
  holds one key: **false changes per song** = the changes an arm
  reports (consecutive equal keys merged), and the share of songs with
  any. On items whose changes are graded: a truth change is **found**
  when the arm reports a change within 10 s of it to exactly that key.
  Graded changes: Mop Heart's (A to B at 99.6 s), the four synthetic
  modulations, and Winterreise's changes by annotator 1 whose new key
  lasts at least 20 s (97 changes on 48 recordings); for Winterreise,
  the changes an arm reports within 10 s of any annotator's boundary
  are also counted. Interbellum's changes are not graded (its setting
  says C only; its chart has an A major section) and GuitarSet's
  excerpts all hold one key.
- **Cost per song**: the model's spend over the items, for the model on
  every item and for the hybrid (a call only where the margin is under
  0.1).
- **Paired test** where two arms are compared on the same items: exact
  McNemar over the discordant items, reported, gating nothing.

## Decision rules

- **S53-G0, the instrument (stop rule).** `bun test` passes with the
  pins; every item has its chord run; a second run of the deterministic
  arms writes an identical results file. Any failure: stop, fix,
  re-register.
- **S53-D1, the rule sets the opening key.** On the songs set: the
  rule's exact share is at least 5 points over the detector's, its
  weighted score is no lower, and it is right on at least 3 of the 4
  `fifth-voice` items. Pass: where a song has chord runs, the chords'
  key should replace the detector's.
- **S53-D2, the sure margin.** On the songs set, the rule is right on at
  least 90 % of the items whose margin is at least 0.1, and at least
  40 % of the items have such a margin. Pass: 0.1 stands. Accuracy
  under 90 %: the rule is taken at its word too often. Coverage under
  40 %: the model is asked on most songs. What another margin would have
  given is reported as an observation and never re-thresholds this rule.
- **S53-D3, the model where the rule is unsure (pilot).** Over every
  item (typed and synthetic) whose margin is under 0.1, the model is
  right on more items than the rule; and on the songs set the hybrid's
  exact count is at least the rule's. Pass: keep the model call for
  unsure songs. Fail: the rule alone. A pilot pass is one call per item
  at temperature 0; the matrix's repeat passes and second model confirm
  or overturn it.
- **S53-D4, the model on every song.** On the songs set, the model's
  exact share is at least 5 points over the hybrid's. Pass: the hybrid
  leaves accuracy on the table, and asking on every song is worth its
  cost (reported per song). Fail: the hybrid.
- **S53-D5, changes.** Over every item whose truth holds one key (typed
  and synthetic), the rule's false changes per song are at most the
  detector's and at most 0.2; and the rule finds at least 3 of the 4
  synthetic modulations. Pass: the rule's change cost (1) stands.

## Predictions (the analyst's, scored in the report)

- **P1.** On the songs set the rule's exact share is at least 10 points
  over the detector's.
- **P2.** The detector's commonest error class on the songs set is the
  fifth or the fourth.
- **P3.** The rule's commonest error class on the songs set is the
  relative.
- **P4.** S53-D2's accuracy condition holds (at least 90 % right at a
  margin of 0.1 or more).
- **P5.** At least 30 % of the songs set has a margin under 0.1.
- **P6.** On the unsure items the model is right on at least 3 more
  items than the rule.
- **P7.** The rule's false changes per single-key song are under the
  detector's.
- **P8.** On `fifth-voice` the rule is right 4 of 4 and the detector at
  most 2 of 4.
- **P9.** On `borrowed-chords` the rule is wrong on at least 2 of 4
  (bVII and IV fit the key a fourth up).
- **P10.** The rule finds at least 3 of the 4 synthetic modulations.
- **P11.** At most 2 % of the model's answers fail to parse.
- **P12.** On Winterreise every arm is under 70 % exact.

## Spend

- **Pilot fence US$3**, run on this registration's go-ahead:
  `google/gemini-3-flash`, one call per item (129), the items with a
  margin under 0.1 first. A call's cost is the gateway's reported cost,
  else its tokens at $0.50 / $3.00 per million (input / output); a call
  starts only while the spend plus a reserve of twice the dearest call
  so far (at least $0.05) stays inside the fence
  (src/study53/spend53.ts). Estimate: about 70,000 input tokens in all
  and the output dominated by the model's reasoning, under $1.
- **Matrix fence US$15**, NOT run: two more passes of
  `google/gemini-3-flash` and one of `anthropic/claude-fable-5-1`
  ($10 / $50 per million), about $11 estimated. It needs Kevin's
  explicit approval after the pilot's results are committed; the
  runner refuses `--matrix` without `--approved-by-kevin`.

## Disclosures

- **Seen before registration.** The chord model's runs on every item
  (counts of runs and durations, printed as they were written) and the
  fixture check above. No arm's key was computed on any item. The
  analyst read the ported code and the app's own tests (whose cases are
  not ported). From reading alone, two properties of the rule that the
  data may show: on an exact tie its path takes the lowest-numbered key
  (C major first, B minor last), so a tie's answer depends on the
  key's letter (the margin is then 0, so production asks the model);
  and `combineKeySegments` (the detector's upload path) sums the stems
  without the tonal weighting `combineFeatures` applies, so a drum
  stem's chroma counts as much as a pitched stem's.
- **Domain.** Forty-nine songs-set items, thirty of them short guitar
  excerpts; the typed keys of the Josh Woodward songs are the artist's
  metadata, which can disagree with a recording (a capo, a later
  transposition); Badverbs is one writer. Winterreise is far from the
  app's users. The synthetic set is clean by construction: the chord
  model hears it at 90 % or better, so its classes test the rule's
  logic, not the chord model's ear.
- **What the sample cannot show.** Rates on populations: 49 songs give
  a 95 % interval of about ±14 points on an exact share. No item is a
  phone recording, a live recording or a solo voice. Key changes in pop
  are rare here (one typed change); change behaviour is learned mostly
  from art song and synthesis.
- **Family.** The analyst is a Claude model; the matrix's second model
  is `claude-fable-5-1`. Every grade is mechanical and committed before
  any run.
- Deterministic but for the model; the chord runs and the detector's
  inputs are reproducible from the committed scripts.
