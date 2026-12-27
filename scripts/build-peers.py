#!/usr/bin/env python3
"""Builds src/peers.json: weekly leisure-time activity minutes of US adults, by sex and age.

    python3 scripts/build-peers.py adult24.csv

adult24.csv is the public Sample Adult file of CDC's 2024 National Health Interview Survey:
https://www.cdc.gov/nchs/nhis/documentation/2024-nhis.html
"""
import csv
import json
import sys
from pathlib import Path

BANDS = [(18, 24), (25, 34), (35, 44), (45, 54), (55, 64), (65, 74), (75, 85)]
SEXES = {"male": "1", "female": "2", "all": None}


def weekly(times: str, minutes: str):
    """Minutes a week, or None when the answer is missing or flagged as extreme."""
    times = int(times or 99)
    if times in (0, 94, 96):  # less than once a week, never, unable
        return 0
    if times > 28 or not minutes or int(minutes) > 720:
        return None
    return times * int(minutes)


def main():
    people = []
    agree = checked = 0
    with open(sys.argv[1], encoding="utf-8-sig", newline="") as file:
        for row in csv.DictReader(file):
            moderate = weekly(row["MODFREQW_A"], row["MODMIN_A"])
            vigorous = weekly(row["VIGFREQW_A"], row["VIGMIN_A"])
            age = int(row["AGEP_A"])
            if moderate is None or vigorous is None or age > 85:
                continue
            # CDC's own recode: 3 means enough aerobic activity for the federal guideline.
            if row["PA18_02R_A"] in "123":
                checked += 1
                agree += (moderate + 2 * vigorous >= 150) == (row["PA18_02R_A"] == "3")
            people.append((moderate + vigorous, float(row["WTFA_A"]), age, row["SEX_A"]))
    print(f"{len(people)} people, guideline flag matches CDC for {agree / checked:.2%}", file=sys.stderr)

    groups = {}
    for sex, code in SEXES.items():
        for low, high in BANDS:
            group = sorted((m, w) for m, w, age, s in people if low <= age <= high and code in (None, s))
            total = sum(w for _, w in group)
            # below[i] is the share of people doing less than minutes[i], in tenths of a percent.
            steps = [1, *range(10, 301, 10), *range(330, 901, 30), *range(960, 1801, 120)]
            below = [round(1000 * sum(w for m, w in group if m < step) / total) for step in steps]
            groups[f"{sex}-{low}"] = {"people": len(group), "below": below}
    out = {"minutes": steps, "ages": [low for low, _ in BANDS], "groups": groups}
    path = Path(__file__).resolve().parent.parent / "src" / "peers.json"
    path.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    for key in ("male-25", "female-25", "all-45"):
        print(key, groups[key], file=sys.stderr)


main()
