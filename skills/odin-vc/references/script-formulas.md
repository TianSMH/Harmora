# OdinVC 60-Second Script Formulas

A 60-second explainer succeeds in the **first 5 seconds** and on **spoken energy**. Write for the ear, not an essay reader.

---

## 1. Pacing Math
- Lively narration rate (Edge TTS default `+12%` rate, `+2Hz` lift): **~155–175 words/minute** (~2.6–2.9 words/sec).
- With `130ms` inter-scene pauses (`380–420ms` outro) across 5–6 scenes (~1.0s total pauses), target:
  - **145–175 total spoken words** -> **55–64 seconds final runtime**
  - **22–32 words per scene** (~8.5–11 seconds each)

---

## 2. The 6-Beat Narrative Arc

| Beat | Target Time | Words | Narrative Job | Recommended Visual / Prosody |
| :--- | :--- | :--- | :--- | :--- |
| **01 · Hook / World** | `0–9s` | 22–30 | Establish serene world & tease threat/question | Wide atmospheric establish (`rate="+12%"`, `pitch="+2Hz"`) |
| **02 · Inciting Mechanism** | `9–19s` | 24–30 | How it breaks in, locks on, or fails | Macro closeup -> dive inside (`rate="+14%"`, `pitch="+1Hz"`) |
| **03 · Escalation / Turning Point** | `19–30s` | 24–30 | Alarm triggered or counter-system awakens | Dramatic scale contrast (`rate="+17%"`, `pitch="+3Hz"`) |
| **04 · Rush / Core Twist** | `30–40s` | 24–30 | High-speed travel, activation, or core insight | Tunnel/warp camera rush (`rate="+20%"`, `pitch="+4Hz"`) |
| **05 · Climax / Payoff** | `40–51s` | 26–32 | Full system action solving the conflict | Dynamic multi-actor clash (`rate="+18%"`, `pitch="+3Hz"`) |
| **06 · Resolution / Memory** | `51–62s` | 22–30 | Restored calm + lasting takeaway | Golden dawn pull-back (`rate="+12%"`, `pitch="+2Hz"`) |

---

## 3. Spoken-First & Prosody Rules
1. **Dynamic per-scene `rate` & `pitch`**: Set per-scene `"rate"` and `"pitch"` fields on each scene object in `script.json` so tension, sprints, and calm endings sound naturally directed.
2. **Short punchy sentences** (7–14 words max). Concrete nouns + active verbs.
3. **NEVER use em-dashes (`—`) or en-dashes (`–`)**; always use commas (`,`) or periods (`.`) so captions stay clean.
4. **Sync visual triggers**: Put clear vivid keywords in `narration` (e.g., `lock`, `hijacks`, `swallows`, `rushes`) so TSX `wordFrame30()` locks right onto vocal stress.
