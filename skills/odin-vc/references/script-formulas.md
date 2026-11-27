# OdinVC 60-Second Script Formulas

A 60-second explainer succeeds or fails in the **first 5 seconds** and on **spoken clarity**. Write for the ear, not for an essay reader.

---

## 1. Pacing Math
- Natural editorial narration rate: **~140–160 words/minute** (~2.4–2.6 words/sec)
- With `300ms` inter-scene pauses across 5–6 scenes (~1.8s total pauses), target:
  - **135–160 total spoken words** -> **55–65 seconds final runtime**
  - **20–32 words per scene** (~8–13 seconds each)

---

## 2. The 6-Beat Explainer Arc (Recommended)

| Beat | Target Time | Words | Narrative Job | Ideal Swiss Visual |
| :--- | :--- | :--- | :--- | :--- |
| **01 · Hook** | `0–8s` | 15–22 | Provocative question, contrast, or crisp core promise | Full-bleed display headline + bold geometric motif |
| **02 · Problem / Stakes** | `8–17s` | 22–28 | Why the naive approach breaks or what's at stake | Split comparison or failure diagram (red/accent signal) |
| **03 · Core Mechanism I** | `17–29s` | 26–34 | Step 1 of how the system actually works | Animated left-to-right SVG node flow / handshake |
| **04 · Core Mechanism II** | `29–41s` | 26–34 | Step 2 — the clever twist, math, or architecture | Layered diagram, key exchange, or live state transition |
| **05 · Proof / Impact** | `41–51s` | 22–28 | Concrete real-world numbers, scale, or verification | 3-column Swiss stat rules (`StatBlock`) or verified badge |
| **06 · Takeaway** | `51–60s` | 15–22 | Memorable closing synthesis | Clean centered/asymmetric summary + accent rule |

*(5-scene variation: combine Mechanism I & II when the topic has a single clean mechanism.)*

---

## 3. Spoken-First Writing Rules
1. **Short, punchy sentences** (8–15 words max). Avoid nested clauses and parentheses.
2. **Concrete nouns & active verbs**: Say *"Every packet travels in plain text"* instead of *"Data transmission occurs without cryptographic obfuscation."*
3. **Pronounceable acronyms & symbols**: Write `"HTTPS"` or `"API"` cleanly, avoid raw code syntax (`foo.bar()`) in `narration` (keep code syntax on screen, explain its meaning aloud).
4. **Sync Visual Beats to Phrases**: Note in `visualBeat` *which* spoken phrase triggers *which* visual reveal so Stage 3 TSX hits the beat cleanly.
5. **Multilingual Adaptation**: Keep the same 55–65s total time target; adjust word count slightly for denser/longer languages (e.g., ~120–145 words for Indonesian/German, ~140–160 for English/Spanish).
