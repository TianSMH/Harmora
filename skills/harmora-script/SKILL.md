---
name: harmora-script
description: >-
  Write scroll-stopping, retention-audited, fact-checked video scripts and
  4-column production storyboards for Harmora using the S.C.R.I.P.T. Method
  (Brief, 10 Hooks across 6 styles, Short/Long Structure, 5–8s Pattern
  Interrupts, Spoken Polish + 3-Pass web Fact Check, and Test/Track swipe file).
  Use when brainstorming a video brief/script before rendering, workshopping
  hooks, fact-checking claims, or analyzing posted video retention stats.
---

# /harmora-script

Standalone **scriptwriting, hook lab, 4-column production storyboarding, 3-Pass Fact Check, and retention-tracking skill** for Harmora — usable either in its own brainstorming thread *before* rendering a video, or automatically as Stage 1 inside `/harmora`.

## Required Reading
1. [script-formulas.md](../harmora/references/script-formulas.md) — Full S.C.R.I.P.T. Method, spoken pacing cheat sheet, 6 hook styles, 4-column storyboard format, 5–8s pattern interrupts, 3-Pass Fact Check + red-flag safe wording, and swipe-file tracking loop.

## Workflow
1. **Check Swipe File (Optional):** If `./harmora-swipefile.md` exists, read its saved winning hooks and lessons first.
2. **Step 1 (`S` + `C` — Brief & Hook Lab):**
   - Lock the flexible brief (topic, platform, target length/word budget, tone, visual style, CTA/loop). Auto-infer clean defaults if the user gives a quick topic; ask at most 2–3 brief questions only if something material is missing.
   - Write **10 hooks (<12 words)** across all 6 styles (*Contrast, Shock Number, Mistake, Secret, Promise, Open Loop*), mark the **Top 3** with a 1-line why, and include the **sound-off visual/text hook**. Let the user pick or tweak.
3. **Step 2 (`R` + `I` + `P` — Storyboard, Retention & 3-Pass Fact Check):**
   - Draft the complete **4-Column Production Storyboard** (`Time / Scene | Voiceover (Delivery & Env) | Visuals, Camera & Causal Physics | On-Screen Text & SFX`).
   - Run the **5–8s Pattern Interrupt Audit** (bored phone-scroller test) and **Spoken One-Breath Polish** (zero em-dashes, natural spoken cadence, vivid trigger words for `wordFrame30()`).
   - For any script with real facts, dates, stats, quotes, rankings, or brands, run the **3-Pass Fact Check** using `search_web` (Pass 1 Extract → Pass 2 Primary-Source Verify → Pass 3 Skeptic `"well, actually"` rewrite).
   - Save approved outputs straight into `./harmora-output/<slug>/STORYBOARD.md`, `FACT-CHECK.md` (when factual), and ready-to-render `script.json`.
4. **Step `T` (Optional — Post-Publish Tracking):** When the user shares retention/performance numbers from posted videos, diagnose the bottleneck (hook vs. middle vs. drop-off vs. payoff vs. CTA), append winning hooks + 3 concrete rules to `./harmora-swipefile.md`, and carry them into the next script.
