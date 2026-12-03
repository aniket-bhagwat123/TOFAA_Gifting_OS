"""Builds public/pincodes.json from the India Post "All India Pincode Directory".

    py -I scripts/build-pincodes.py pincode.csv public/pincodes.json   (then copy the file to TOFAA CRM's frontend/public)

Source: Department of Posts, Government of India, All India Pincode Directory, data.gov.in (GODL-India licence).
"""

import collections
import csv
import json
import re
import sys

RANK = {"HO": 0, "PO": 1, "SO": 1, "BO": 2}  # the bigger post office gives the PIN its area name
SMALL = {"and", "of", "the"}


def title(text: str) -> str:
    words = re.sub(r"\s+", " ", text.strip()).lower().split(" ")
    return " ".join(w if w in SMALL and i else re.sub(r"(^|[-(.])([a-z])", lambda m: m[1] + m[2].upper(), w) for i, w in enumerate(words))


def build(rows) -> dict:
    # PIN codes starting with 9 are the army postal service: the few in the file are typing errors.
    found: dict = collections.defaultdict(list)
    for row in rows:
        pin, district, state = row["Pincode"].strip(), row["District"].strip(), row["StateName"].strip()
        if re.fullmatch(r"[1-8]\d{5}", pin) and district.upper() not in ("", "NA") and state.upper() not in ("", "NA"):
            found[pin].append(row)
    places: dict = {}
    pins = {}
    for pin in sorted(found):
        offices = found[pin]
        district, state = collections.Counter((title(r["District"]), title(r["StateName"])) for r in offices).most_common(1)[0][0]
        best = min(offices, key=lambda r: (RANK.get(r["OfficeType"].strip(), 3), r["OfficeName"]))
        area = re.sub(r"\s+[BSHG]\.?P?\.?O\.?$", "", best["OfficeName"].strip())
        pins[pin] = [places.setdefault((district, state), len(places)), title(area)]
    return {
        "source": "Department of Posts, Government of India, All India Pincode Directory, data.gov.in (GODL-India)",
        "places": [list(p) for p in places],
        "pins": pins,
    }


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8", errors="replace", newline="") as source:
        data = build(csv.DictReader(source))
    with open(sys.argv[2], "w", encoding="utf-8", newline="\n") as out:
        json.dump(data, out, ensure_ascii=False, separators=(",", ":"))
    print(len(data["pins"]), "PIN codes,", len(data["places"]), "districts")
