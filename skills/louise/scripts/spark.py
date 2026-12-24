#!/usr/bin/env python3
"""Deal random creative collisions. Usage: python spark.py [hands=3] [--seed N]"""
import argparse, random, sys

DECKS = {
"A form to steal": """a lost-property ledger|an airline safety card|a wedding speech going wrong|an auction|a weather forecast|a museum audio guide|a recipe|a referee reviewing the replay|a lullaby|a customer-service call|an eviction notice|a nature documentary|a school play|instructions for flat-pack furniture|a eulogy|a border crossing|a magic trick, explained|a menu|a courtroom sketch|a ship's log|a dating profile|an exam paper|a puppet show|an obituary|a heist plan|a restaurant review|a bedtime story|a repair manual|a guided meditation|a ransom note|a football commentary|a field guide|a last will|a shop window|a voicemail left by mistake|a children's pop-up book""",
"Made of": """wet clay|folded paper|shadows on one wall|things from a single kitchen drawer|embroidery|ice|chewed pencils|one long rope|dust|puddles|old maps|soap|sound alone|typewritten letters|bread|glass marbles|laundry|wire|light through a keyhole|moss|receipts|stamps|dominoes|smoke|rust|a single sheet of cardboard|sand|buttons|stained glass|shipping boxes|chalkboard and eraser|felt|spilled ink|postcards|keys|tin toys""",
"Seen by": """whoever cleans up afterwards|someone who arrived too late|the object in the middle of it|a very polite enemy|a child who misheard|a dog|the next owner|someone who has done this 10,000 times|the wall|a translator|the one who was wrong|a rival, grudgingly impressed|a night-shift guard|someone a hundred years on|the understudy|a pigeon overhead|the thing being thrown away|a person who can only see half|the map-maker|an insurance assessor|the last guest at the party|somebody in love with it|a thief|the machine that made it|the neighbour through the wall|two people who remember it differently""",
"A turn": """the background was the story|it's been counting down the whole time|the narrator is in the room|the smallest character decides everything|the ending explains the first second|what looked like a mistake was the message|everyone else already knows|it was a rehearsal|the prize is the problem|the viewer is asked to choose|it gets quieter where it should get louder|the frame itself breaks|the same scene twice, now different|the helper needed help|someone has been fixing things behind the camera|the rule turns on its maker|the joke stops being a joke|the question was the wrong one|it loops, but one thing changed|the thing they hid was kind|the tool outgrows the hand|the scale was wrong all along""",
"A limit": """one unbroken shot|only three colours, one held back until the end|no spoken words|nothing moves except one thing|every object appears twice|the camera never rises above knee height|told in exactly seven objects|no straight lines|each part is half as long as the last|everything is handwritten|never show the subject|one sound carries it all|symmetry until it breaks|the whole thing fits on a table|only verbs|must work with the sound off and with the eyes shut|the text may never sit still|start at the worst moment|every scene keeps one thing from the previous one|one room, no doors|only questions|it must be funny exactly once""",
}

def main():
    if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("hands", nargs="?", type=int, default=3)
    ap.add_argument("--seed", type=int, help="repeat an earlier deal")
    a = ap.parse_args()
    if not 1 <= a.hands <= 20: ap.error("hands must be between 1 and 20")
    seed = a.seed if a.seed is not None else random.SystemRandom().randrange(10**6)
    rng = random.Random(seed)
    # Without replacement, so no card repeats within one deal. Three cards a hand: five is a word salad.
    decks = {k: rng.sample(v.split("|"), len(v.split("|"))) for k, v in DECKS.items()}
    for h in range(a.hands):
        print(f"Hand {h + 1}")
        for k in rng.sample(list(decks), 3): print(f"  {k}: {decks[k].pop()}")
    print(f"\nSuppose one of these were the answer. What would it look like?  (seed {seed})")

main()
