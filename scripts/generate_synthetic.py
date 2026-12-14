"""Generate a reproducible SYNTHETIC set of City of LA film permits for the tracker demo.

None of these records are real. The City of LA does not publish permit-level timing data.
Lead-time shapes loosely follow FilmLA's published City of LA requirements (3 business days
minimum, parks 4+, notification 3 days); department review durations are invented.
"""
import datetime as dt
import json
import random
from pathlib import Path

import bundle_data

SEED = 2026
N_PERMITS = 220
AS_OF = dt.date(2026, 12, 11)  # fixed so "overdue" counts reproduce
FIRST_SUBMIT = dt.date(2026, 7, 1)
OUT = Path(__file__).resolve().parent.parent / "data" / "synthetic_permits.json"

CATEGORIES = [("Television", 30), ("Commercial", 22), ("Feature", 14), ("Still Photo", 14), ("Other", 20)]

# dept -> (probability involved, typical days, extra spread, chance of a long review, long-review extra days)
# Medians stay close; the long tail is what separates departments.
DEPARTMENTS = {
    "LAFD": (0.75, 2, 1, 0.15, (3, 7)),
    "LAPD": (0.35, 2, 2, 0.08, (2, 5)),
    "LADOT posting": (0.55, 3, 0, 0.03, (1, 2)),
    "Rec & Parks": (0.20, 4, 3, 0.20, (3, 8)),
    "Neighborhood notification": (1.00, 3, 0, 0.05, (1, 3)),
}
UNRESOLVED_WINDOW = 24  # days before AS_OF in which a review may still be open
UNRESOLVED_CHANCE = 0.4


def iso(d):
    return d.isoformat() if d else None


def main():
    rng = random.Random(SEED)
    span = (AS_OF - FIRST_SUBMIT).days
    permits = []
    for i in range(N_PERMITS):
        category = rng.choices([c for c, _ in CATEGORIES], [w for _, w in CATEGORIES])[0]
        submitted = FIRST_SUBMIT + dt.timedelta(days=rng.randrange(span))
        intake_end = submitted + dt.timedelta(days=rng.choice([1, 1, 2]))
        reviews = [("FilmLA intake", submitted, intake_end)]
        for dept, (p, typical, spread, tail_p, tail) in DEPARTMENTS.items():
            if rng.random() > p:
                continue
            days = max(1, typical + rng.randint(-1, spread))
            if rng.random() < tail_p:  # short-notice change, missing document or scheduling conflict
                days += rng.randint(*tail)
            reviews.append((dept, intake_end, intake_end + dt.timedelta(days=days)))
        # Recent applications sometimes have one review still unresolved as of AS_OF.
        if (AS_OF - submitted).days <= UNRESOLVED_WINDOW and len(reviews) > 1 and rng.random() < UNRESOLVED_CHANCE:
            dept, start, _ = rng.choice(reviews[1:])
            reviews = [(d, s, AS_OF + dt.timedelta(days=1)) if d == dept else (d, s, e) for d, s, e in reviews]
        involved = {r[0] for r in reviews}
        target = 8 if {"Rec & Parks", "LAPD"} & involved else 6
        issued = max(r[2] for r in reviews) + dt.timedelta(days=rng.choice([0, 0, 1]))
        if issued > AS_OF:
            issued = None
            status = "overdue" if (AS_OF - submitted).days > target else "in_review"
        else:
            status = "issued"
        departments = [
            {
                "dept": dept,
                "start": iso(start if start <= AS_OF else None),
                "end": iso(end if end <= AS_OF else None),
            }
            for dept, start, end in reviews
        ]
        permits.append({
            "permit_id": f"SYN-{26000 + i:05d}",
            "category": category,
            "submitted": iso(submitted),
            "departments": departments,
            "target_days": target,
            "issued": iso(issued),
            "status": status,
        })
    permits.sort(key=lambda p: p["submitted"])
    out = {
        "synthetic": True,
        "notice": "Synthetic data for illustration. The City of LA does not currently publish permit-level timing data.",
        "seed": SEED,
        "as_of": AS_OF.isoformat(),
        "units": "calendar days",
        "target_rule": "6 calendar days, or 8 when Rec & Parks or LAPD review the permit",
        # Illustrative goals a Film Office might set; not City policy.
        "goals": {"median_days": 6, "within_target_pct": 90},
        "permits": permits,
    }
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    print(f"wrote {len(permits)} synthetic permits to {OUT.name}")
    bundle_data.main()


if __name__ == "__main__":
    main()
