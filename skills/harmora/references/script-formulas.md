# Harmora S.C.R.I.P.T. Method — Storytelling, Storyboarding & 3-Pass Fact Check

Great videos win on **a scroll-stopping first 3 seconds**, **5–8 second retention rhythm**, **spoken human cadence**, **causal visual storytelling**, and **airtight facts**. Write for the ear and the eye together — never like an essay.

*(Adapted from the FXJ S.C.R.I.P.T. Method and unified directly with Harmora's camera/3D/SFX/voice production pipeline.)*

---

## Token-Lean Workflow (2-Step Interactive · 1-Step `--auto`)

- **Interactive (default):**
  1. **Step 1 (`S` + `C`):** Lock the flexible brief (auto-inferring sensible defaults from short prompts; ask at most 2–3 crisp questions only if genuinely ambiguous) and pitch **10 hooks (<12 words)** across all 6 hook styles, ranking the **Top 3** with a 1-line why. Wait for the user to pick/tweak a hook.
  2. **Step 2 (`R` + `I` + `P`):** Deliver the full **4-Column Production Storyboard** (`STORYBOARD.md`) with **5–8s pattern interrupts**, **spoken one-breath polish**, and (whenever real facts, dates, stats, quotes, or brands appear) the **3-Pass Fact Check** (`FACT-CHECK.md` via `search_web`). Once approved, write `./harmora-output/<slug>/script.json` and move to Stage 2 (`tts`).
- **`--auto` / one-shot mode:** Run `S → C → R → I → P` cleanly in one pass, pick the highest-ranked hook, save `STORYBOARD.md`, `FACT-CHECK.md` (when factual), and `script.json`, and proceed directly into Stage 2.

*(If `./harmora-swipefile.md` exists in the workspace, read its proven rules and winning hooks first before drafting.)*

---

## Step `S` — Set the Brief (Flexible Per Video)

Never write from a vague 4-word prompt without defining the brief first (infer clean defaults when the user keeps it brief):

| Field | What to Lock |
| :--- | :--- |
| **Topic** | The **one** core idea or story this video is about |
| **Niche & Audience** | Flexible per video — who it's for and what they already know |
| **Platform & Format** | Instagram Reels / TikTok / YouTube Shorts (`9:16`) or YouTube (`16:9`) |
| **Length & Word Budget** | Pick from the Pacing Cheat Sheet below |
| **Goal** | Followers / comments / saves / shares / education |
| **Tone & Voice** | e.g. casual curious podcast (`aveline` `f5tts`), punchy storyteller, calm expert |
| **Must Include** | Specific facts, mechanisms, stories, brands, or visual moments |
| **CTA / Ending** | One clear closing line **or** a seamless loop back to Frame 0 |

### Spoken Pacing Cheat Sheet

| Video Length | Conversational (`aveline` / `2.3–2.5 wps`) | Lively Fast (`Edge TTS +12%` / `2.6–2.9 wps`) | Best For |
| :--- | :--- | :--- | :--- |
| **15s** | 35–40 words | 40–45 words | One fact, micro-teaser, benchmark |
| **30s** | 70–75 words | 78–85 words | Quick tips, hot news, tight cutaways |
| **60s** | 135–150 words | 150–170 words | Stories, explainers, engineering breakdowns |
| **90s** | 205–225 words | 230–255 words | Full multi-chapter story Reels |
| **5 min** | 700–750 words | 780–850 words | Deep explainers, YouTube mid-form |
| **10 min** | 1,400–1,500 words | 1,550–1,700 words | Documentaries, full deep dives |

---

## Step `C` — Craft Hooks (10 Hooks, 6 Styles, Top 3 Ranked)

The first **2–3 seconds** decide if anyone watches the rest. Never settle for draft #1.

Generate **10 hooks** following these rules:
- **Under 12 words** each, natural to say out loud in one breath.
- Cover all **6 proven hook archetypes**:
  1. **The Contrast:** Huge before-and-after gap (*"He washed dishes at a diner. Then he built a $5 trillion company."*)
  2. **The Shock Number:** Unexpected concrete stat (*"Jensen Huang's motto for 33 years: we're 30 days from going out of business."*)
  3. **The Mistake:** Call out a common misconception (*"You're editing your Reels backwards."*)
  4. **The Secret:** Promise something hidden or overlooked (*"Nobody talks about the real reason Nokia died."*)
  5. **The Promise:** Exact payoff + speed (*"3 settings that make your phone faster in 30 seconds."*)
  6. **The Open Loop:** Start in the middle of stakes and withhold the answer (*"They were weeks from bankruptcy. Then Sega called."*)
- **Zero fake clickbait:** The video must pay off the hook honestly.
- **Sound-Off Rule:** Pair the spoken hook with a **bold visual/on-screen text hook** so muted mobile scrollers stop immediately.
- **Rank Top 3** with a crisp 1-line explanation of why each stops the scroll.

---

## Step `R` — Run the Structure & 4-Column Production Storyboard

Pick the right narrative shape so the script never rambles:

### Short-Form Shape (`15s–90s`)
| Part | Share | Job |
| :--- | :--- | :--- |
| **Hook** | `0–3s` | Scroll-stopping spoken + visual/text hook (zero slow fade-in) |
| **Setup** | `~15%` | Establish stakes, world, or concrete problem in 1–2 lines |
| **Tension** | `~30%` | Escalation, failure, twist, or mechanical puzzle |
| **Payoff** | `~40%` | Core reveal, causal mechanism, or surprising answer |
| **CTA / Loop** | `3–5s` | One crisp takeaway/CTA **or** seamless narrative loop to Frame 0 |

### Long-Form Shape (`5 min+`)
**Hook (`0–30s`, show payoff)** → **Promise** → **3–5 Chapters (each opening with a mini re-hook)** → **Mid CTA** → **Payoff + Outro**.

### Mandatory Output: 4-Column Storyboard (`STORYBOARD.md`)
Always output the approved script as a **4-column production storyboard** saved to `./harmora-output/<slug>/STORYBOARD.md` so it doubles directly as the Remotion / 3D / SFX edit plan:

```markdown
| Time / Scene | Voiceover (Delivery & Env) | Visuals, Camera & Causal Physics | On-Screen Text & SFX |
| :--- | :--- | :--- | :--- |
| 0:00–0:03 · Hook | "..." (`podcast`, `podcast`) | Wide 3/4 establish -> IK hand turns crank | Big title + `vault/whoosh-whip` |
```

- Every scene in the Visuals column MUST name the **exact physical action / causal mechanism** happening on screen while those words are spoken (no vague "show cool 3D animation").

---

## Step `I` — Inject Retention (Pattern Interrupt Audit)

Viewers leave when **nothing new happens for 5–8 seconds**. Audit every draft as a **bored viewer scrolling on their phone**:
1. Mark every flat 5–8s stretch where attention could dip (30s in long-form).
2. Inject a **Pattern Interrupt** pairing verbal energy with a real visual/audio shift:
   - **A Question:** *"So why did nobody care?"*
   - **A Twist:** *"But here's the crazy part..."*
   - **A Number Reveal:** Big animated stat slam (`"$5,000,000"`) + `sfxLayer.cinematicHit`
   - **A Visual Change:** Hard angle cut, X-ray cutaway, zoom punch-in, lighting/color shift
   - **A Sound Hit / Silence Vacuum:** `150–250ms` quiet breath before a `hitAtFrame` impact or riser
   - **A Verbal Re-Hook:** *"Bad start."* · *"And it gets worse."* · *"Then 2012."*

---

## Step `P` — Spoken Polish & The 3-Pass Fact Check

### 1. Spoken Polish & Harmora Prosody Checklist
- [ ] Hook works with **sound off** (visual action + crisp on-screen text)
- [ ] Word count is within **±10%** of the target runtime budget
- [ ] **No sentence longer than one breath** (~7–14 words); zero tongue-twisters
- [ ] **Punctuation hygiene:** NEVER use em-dashes (`—`) or en-dashes (`–`); use commas (`,`) or periods (`.`)
- [ ] Vivid action keywords planted in `narration` for `wordFrame30()` timing locks
- [ ] Per-scene `"delivery"` (`podcast`, `excited`, `dramatic`, `warm`, `whisper`) and `"environment"` (`podcast`, `underwater`, `phone`, `cavern`, etc.) assigned intentionally
- [ ] CTA is **one clear line** (or a clean seamless loop), never three asks stacked together

### 2. The 3-Pass Fact Check (Mandatory for Real-World Claims)
*(Run whenever a script contains real people, companies, history, science stats, dates, prices, quotes, or rankings. Save results to `./harmora-output/<slug>/FACT-CHECK.md`. Skip for pure fictional stories.)*

- **Pass 1 · Extract Every Claim:** List every factual claim (names, dates, numbers, quotes, rankings, `"first ever"` — **including claims hidden in the hook and on-screen text**) in a table:
  `Claim | Type | Confidence (high/med/low) | Changes Over Time? (yes/no)`
- **Pass 2 · Verify With `search_web`:** Check every claim against primary sources first (official filings, press releases, original interviews, peer-reviewed papers, major outlets). Record source + date + link + verdict (`CONFIRMED / NEEDS REWORDING / WRONG / CAN'T VERIFY`). **Hook claims require 2 independent sources.** Rewrite any non-confirmed line safely.
- **Pass 3 · The Skeptic ("Well, Actually") Audit:** Read like the pickiest commenter on the internet — catch exaggerations, missing context, outdated numbers, misquotes, or shaky math, and rewrite so every line stays **100% defensible AND punchy**.

### Red Flags & Safe Wording Cheat Sheet
| Red Flag | Why It's Risky | Safer, Still-Punchy Version |
| :--- | :--- | :--- |
| `"X is the biggest / most valuable"` | Rankings flip week to week | `"X became the first to..."` |
| `"It's worth $4 trillion"` | Market prices move daily | `"It hit $5 trillion in 2026"` |
| `"He runs company X"` | Executives change roles | Verify today, or `"he co-founded X"` |
| A famous quote | Frequently misquoted/paraphrased | Cite the original interview and verify exact words |
| `"First ever"` / `"the only"` | Easy to disprove with obscure edge cases | Verify tightly, or `"one of the first"` |
| `"90% of people..."` | Round stats are often myths | Use the real cited figure with year/source |

---

## Step `T` — Test, Track & Swipe File Loop (`harmora-swipefile.md`)

After posting, paste your real metrics (`3s retention`, `avg watch time`, `drop-off timestamp`, `shares/saves`, `comments`) into `/harmora-script` to update `./harmora-swipefile.md` (gitignored):

| Metric | What It Diagnoses | What to Adjust Next Video |
| :--- | :--- | :--- |
| **3s hold / views** | Hook strength | Test a new hook archetype + stronger frame-0 visual |
| **Avg watch time** | Middle pacing | Add tighter 5–8s pattern interrupts |
| **Drop-off timestamp** | Exact boring beat | Cut exposition or swap to a cutaway/mechanic |
| **Shares & saves** | Payoff value | Sharper reveal, clearer analogy, or stronger visual demo |
| **Comments** | CTA / debate spark | Ask one simpler, more specific closing question |
