"""Download a snapshot of West Hollywood's "WeHo Filming Activity" open dataset.

Writes data/weho_permits.json (rows exactly as the API returns them), then re-bundles.
Source: https://data.weho.org/d/xd5y-dzvf (CC0 1.0 public domain).
"""
import datetime
import json
import urllib.parse
import urllib.request
from pathlib import Path

import bundle_data

DATASET = "xd5y-dzvf"
PAGE_URL = f"https://data.weho.org/d/{DATASET}"
API_URL = f"https://data.weho.org/resource/{DATASET}.json"
FIELDS = "permit_no,category,production,production_company,date,address,location"
OUT = Path(__file__).resolve().parent.parent / "data" / "weho_permits.json"


def main():
    query = urllib.parse.urlencode({"$select": FIELDS, "$order": "permit_no,date", "$limit": 50000})
    with urllib.request.urlopen(f"{API_URL}?{query}", timeout=60) as resp:
        rows = json.load(resp)
    if not rows:
        raise SystemExit("API returned no rows; keeping the existing snapshot.")
    snapshot = {
        "dataset": "WeHo Filming Activity",
        "publisher": "City of West Hollywood",
        "source_url": PAGE_URL,
        "api_url": API_URL,
        "license": "Creative Commons 1.0 Universal (Public Domain Dedication)",
        "snapshot_date": datetime.date.today().isoformat(),
        "row_count": len(rows),
        "rows": rows,
    }
    OUT.write_text(json.dumps(snapshot, indent=1) + "\n")
    print(f"wrote {len(rows)} rows to {OUT.name}")
    bundle_data.main()


if __name__ == "__main__":
    main()
