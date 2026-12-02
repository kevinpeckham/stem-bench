# Study 54: splitting a recording into stems

**DRAFT, not registered.** Drafted by the stem-shovel side on
2026-12-02, after Kevin approved the test plan ("yes test plan
approved; for research licensing is not an issue, based on results we
can then evaluate"). Nothing has been run, downloaded or spent. The
bench finishes this brief, pins what it leaves open ("Left to the
bench" at the end), registers it by commit, and only then runs the
first scored stage. The research behind it, with its sources, is
docs/LANDSCAPE-2026-12-02-stem-splitting.md. Kevin settled the corpus
the same day ("I may have other songs to offer later but not at
present. I agree."): a fixed subset of MUSDB18-HQ's test set beside the
band's five multitracks, as written below.

## Why

Stem Shovel's backlog holds a stem splitter (Kevin, 2026-11-13): a tool
that takes a stereo or mono recording and makes a set of stems from it.
Nothing in the app separates sources today. The landscape review found
that the compute is cheap (about a cent a song on a rented GPU, free on
a visitor's desktop graphics card) and that published scores cannot
choose a model for us: leaderboards mix two SDR definitions, SDR tracks
listeners only weakly outside vocals, and the benchmark songs may sit in
the training data of the models compared. The band's own multitracks,
where the true stems exist, can. This study measures the candidate
models and the places they can run on those recordings, in stages from
free to paid, so that money is spent only on what the free stages leave
open.

## The questions

1. **Which open model separates the band's recordings best**, per stem,
   and by how much over plain htdemucs?
2. **Is a six-stem split (guitar and piano) good enough to offer**, or
   should the app offer four stems?
3. **Where can it run for this app**: a Vercel function, a Vercel
   Sandbox, the visitor's browser, a rented GPU; at what time, memory
   and cost per song?
4. **Do the browser and Node ports match the PyTorch original?**
5. **Is a vendor API audibly better than the best open model**, by
   enough to justify 20 to 100 times the price?

## Corpus

**The band's own multitracks.** Kevin holds exclusive rights
to MMKK's originals on Stem Shovel (the rights exception registered in
Study 10, Amendment 1). The bench already holds five songs with stems,
fetched from their public song pages into gitignored `corpus-mmkk/` by
`scripts/fetch-mmkk.ts` (corpus/mmkk-sources.json): eat-all-the-clocks
(6 stems), interbellum (7), letter-lands (5), mop-heart (4) and
peaceful-dreams (6). The other three entries are single files and have
no truth.

**The band's five are too few to carry intervals**, so the corpus has
two parts (Kevin's decision, 2026-12-02):

- **The public set, which carries the statistics:** 15 songs of
  MUSDB18-HQ's test set, drawn by a committed seed from its 50, with 2
  more drawn by the same seed as pilot songs. Kevin: licensing is not an
  issue for research. The dataset is released for research on request;
  if the fetch needs an account, it is Kevin's. Its truth is four
  classes (vocals, drums, bass, other), so it scores the four-stem task
  only. The interval gates (G1, G2, G3) are decided on it.
- **The band's five, which carry the verdict:** scored by the same
  graders and reported song by song, with no interval claimed. They are
  the only material no benchmark was tuned on, and the only truth for
  guitar and piano. A system that leads on the public set and not on
  the band's songs is a finding, stated as such, and the report gives
  both tables side by side.
- **More of the band's multitracks may come later.** Each joins by an
  amendment registered before it is scored; nothing already scored is
  rescored for it.

A recording that came from another account, or any user's audio, never
enters this repository or this machine for this study. Audio is never
committed: the manifest carries URLs or paths, SHA-256, bytes,
durations and the class mapping.

**What the models may have heard.** The band's songs are public on
Stem Shovel, so "no model has heard them" is likely and not certain.
MUSDB18-HQ's test set is the field's held-out set, but a community
checkpoint whose training data is undisclosed may have seen it. The
report says both.

**Class mapping, fixed before scoring.** MUSDB18-HQ's stems are already
the four classes. For the band's songs a written table per song
assigns every session track to a class: lead and backing vocals to
vocals; kit, room and percussion to drums; bass guitar and synth bass
to bass; guitars to other in the four-stem task and to guitar in the
six-stem task; keys to other or piano; click, guide and scratch tracks
left out; anything ambiguous marked and left out of that stem's score.

**The mixture is the sum of the class stems**, with nothing on the mix
bus, so a perfect separation is possible and scores are not capped by
mastering. Where a mastered mix exists it is a secondary condition
(stage 7), scored with gain-tolerant measures only and labelled as not
comparable.

**Strata.** The public subset is whatever the seed draws; the band's
five are what they are. The report lists, per song, whether it has
vocals, keys and more than one guitar.

**Pilot songs** (the two drawn from MUSDB18-HQ's test set outside the
15) run the whole pipeline before registration closes and are never
scored.

## Candidates

| Group | Candidates | Role |
|---|---|---|
| Baseline | htdemucs, four stems, PyTorch, default settings | Every paired difference is taken against it |
| Open, four stems | htdemucs_ft; SCNet XL IHF; the best available BS-RoFormer four-stem checkpoint; SubRoFormer-S and -B | The quality frontier |
| Open, vocals | Mel-Band RoFormer (Kimberley Jensen); BS-RoFormer (viperx) | Vocal specialists |
| Open, six stems | htdemucs_6s; BS-RoFormer SW | Guitar and piano |
| Floor | Spleeter, four stems | The one set of weights with a stated MIT license |
| Port parity | htdemucs as ONNX on onnxruntime-node and onnxruntime-web (WebGPU and WASM) | Do the ports match PyTorch |
| Hosted open | MVSEP's ensemble | A ceiling for open models |
| Vendors (stage 6 only) | Fadr, Music.ai, Gaudio GSEP; AudioShake if a price is obtained | Proprietary quality at a known price |

A candidate whose weights cannot be obtained, or that will not run on
the bench's hardware, is recorded as "not run" with the reason; it is
not replaced after registration. Each candidate's inference settings
(segment, overlap, shifts, precision) are fixed at registration.

**Licenses are recorded, not gated.** For each candidate the report
states the code's license, the weights' license as its source states
it, and what the weights were trained on. Kevin's decision of
2026-12-02: licensing is not an issue for the research; it is weighed
after the results.

## Measures

**Primary: global SDR per stem per song**, the challenge definition,
fixed here: SDR = 10·log10((Σ‖s‖² + ε) / (Σ‖s − ŝ‖² + ε)), ε = 1e-8,
the norm over both channels and the whole song, at 44.1 kHz. Committed
code with unit tests computes it. It is not museval's median of frame
medians, which gives other numbers on the same files.

**Secondary, gating nothing unless a gate below names them:**

- SI-SDR and SI-SAR, which forgive a gain error.
- Bleedless and Fullness (MVSEP's mel-spectrogram measures), which
  separate added energy from missing content.
- **Silence:** the estimate's RMS in dBFS wherever the reference stem
  is silent (vocals on an instrumental song, a stem a song does not
  have).
- **Confusion:** the SDR of each estimated stem against the wrong
  reference (guitar against piano, bass against drums).
- **Tails and cymbals:** Fullness over each song's last seconds, and
  the error above 8 kHz on the drum stem.

**Practical, per system and song:** wall time from start to the last
stem written, cold and warm; real-time factor; peak memory (RSS, or
VRAM on a GPU); model download size; cost from the bill, not the price
list; failures (timeout, error, truncated or shifted output); output
format and sample rate; and whether two runs on one input agree.

**Alignment.** Each estimate is cross-correlated with its reference; an
offset up to a registered maximum is corrected, a larger one is a
failure. Everything is compared at one sample rate through one named
resampler. A vendor's lossy output is scored as delivered and labelled.

**Listening (stage 5), a registered exception to "mechanical graders
only".** The bench's rule allows judged scoring by independent human
judges. Kevin is the judge and is not the analyst. Clips of 10 to 15
seconds are chosen by timestamp before any system runs (a chorus, a
sparse section, a drum-heavy section, an ending with a tail). A script
loudness-matches each pair, shuffles sides and order, and writes
blinded names; the key is committed sealed (its hash in the brief's
amendment) and opened only after every answer is recorded. Per pair he
answers: which is better overall, fuller, less bled, less artifacted.
The analyst never listens and never judges.

## Analysis

Paired per song against htdemucs. Per stem: the median difference with
a song-level bootstrap 95% interval (10,000 resamples), Wilcoxon
signed-rank as a second test, Holm correction across systems and
stems. The smallest difference of interest is 0.5 dB. The intervals
are computed on the 15 public songs. A set of fewer than 12 songs
claims no interval: the band's five are tabled song by song, with the
median beside them as a description, and a later amendment that brings
the band's set to 12 or more may compute its own.

## Gates (as proposed to Kevin on 2026-12-02 and agreed with the plan; not moved after registration)

G1 to G3 are decided on the public set. G4 has guitar and piano truth
only in the band's songs, so its SDR half is read there, descriptively,
and its listening half decides. G5 to G11 are read on every song they
apply to.

| Gate | Pass rule |
|---|---|
| G1 better than baseline | Per stem, the interval of the median ΔSDR lies wholly above +0.5 dB |
| G2 equivalent | The interval lies inside ±0.5 dB; then the cheaper option stands |
| G3 no regression | No stem's median worse than htdemucs by more than 0.5 dB |
| G4 six stems usable | Guitar and piano median SDR at least 5 dB, and judged usable on at least two of three clips in stage 5; else the app offers four stems |
| G5 silence | Estimate under −50 dBFS RMS wherever the reference is silent, on every such song |
| G6 reliable | No failure, truncation or uncorrectable offset across the corpus and the long file |
| G7 GPU time | A 4-minute song done in 60 s warm and 180 s cold, upload to last stem stored |
| G8 browser time | A 4-minute song done in 3 minutes on the reference desktop, and no crash on Kevin's phone; else the browser path is desktop-only or dropped |
| G9 Vercel CPU | Done in 600 s under 3.2 GB peak; else the function path is dropped |
| G10 cost | Self-hosted at most $0.05 a 4-minute song all-in; a vendor at most $0.30 unless it passes G11 |
| G11 worth a vendor | Interval's lower bound at least +1.0 dB over the best open candidate on vocals, drums or bass, and at least 15 of 18 blind wins in stage 5 |

## Stages and spend

Each stage's results are committed before the next begins. A stage
that needs money or a third party names its fence; nothing past stage
2 runs on this draft's approval alone.

| Stage | What runs | Where | Fence | It decides |
|---|---|---|---|---|
| 0 | Mapping tables, class stems and sums, graders and their tests, clip timestamps; the whole pipeline on the pilot songs, unscored | this machine | $0 | A working pipeline; registration |
| 1 | Every open candidate on every scored song | this machine, CPU (16 cores, 62 GB, no GPU) | $0 | The best two or three open systems per stem |
| 2 | Port parity (ONNX against PyTorch on every song); browser timing on Kevin's desktop, laptop and phone | this machine and Kevin's devices | $0 | Whether the browser path stands, and where |
| 3 | htdemucs in one Vercel function on three songs and the long file; one run in Vercel Sandbox | a Vercel preview | $5, Kevin's go-ahead | G9 |
| 4 | Stage 1's survivors in a container on a rented GPU: cold, warm, cost from the bill, the long file in chunks | Modal (or RunPod) | $10, inside the free credit where it applies; Kevin's go-ahead and his account | G7, G10 |
| 5 | Blind pairs among the survivors | Kevin's ears | $0 | Whether the measured leader is the heard leader; G4 |
| 6 | MVSEP's ensemble and the vendors on the same songs, only if stage 5 leaves a gap that matters | vendor APIs | $150 in all; Kevin's explicit approval after stages 1 to 5 are committed; each vendor's retention and training terms read first, since the band's audio goes to a third party | G11 |
| 7 | Degraded inputs for the last two candidates: 128 kbps MP3, a mono fold, 48 kHz, a phone re-recording of a playback, the mastered mix, one file of 45 to 60 minutes | wherever they run | cents | What a band app will actually be sent |

## Predictions (the analyst's, scored in the report)

1. A RoFormer four-stem checkpoint beats htdemucs on vocals by more
   than 1 dB on the band's songs, and by less than its 3 dB on MUSDB.
2. htdemucs_6s fails G4 on piano.
3. No candidate passes G9: the Vercel function path is dropped.
4. The ONNX ports match PyTorch within 0.1 dB.
5. No vendor passes G11.

## Disclosures

- The analyst is Claude Fable 5. Every score is computed by committed
  code; the one judged stage is Kevin's, blind, with a sealed key.
- The landscape review's timings are mostly estimates; this study's
  measurements replace them.
- The songs are public, so a model may have seen them.
- Commercial services change their models without notice: stage 6
  records the call dates and keeps the raw outputs outside the
  repository.

## Left to the bench

- The seed and the draw of MUSDB18-HQ's test songs (15 scored, 2
  pilot), the dataset's fetch (about 23 GB; it may need Kevin's
  account) and its manifest; the mapping tables for the band's five.
- Which checkpoints, by file and SHA-256, stand for "the best available
  BS-RoFormer four-stem checkpoint" and for each community model, and
  where each is fetched from.
- Each candidate's inference settings, the runtime versions, and the
  Python environments.
- The alignment maximum, the resampler, and the reference devices for
  stage 2.
- The clip timestamps for stage 5 and the long file for stage 7.
- If stage 1's time on this machine's CPU allows, whether the whole 50
  are run as a secondary table (the 15 stay the registered set).
