# Film Permit Pulse

A prototype for faster, more predictable film permitting in Los Angeles.

This is a single static page. It shows what a city Film Office could track: on-location production trends from FilmLA's published reports, a researched map of how a City of LA film permit moves, real permit data from West Hollywood, and a turnaround tracker built on clearly labeled synthetic data.

Live page: https://asiyerr.github.io/film-permit-pulse/

Independent prototype by Aditya Iyer. Not affiliated with or endorsed by the City of Los Angeles or FilmLA.

## How this runs

The page is static files served by GitHub Pages. There is no backend, no build step, no framework and no secrets.

```
 FilmLA releases ──(hand-entered, cited)──────────┐
 data.weho.org ──── scripts/fetch_weho.py ────────┤
 seeded RNG ─────── scripts/generate_synthetic.py ┤
                                                  ▼
                                   data/*.json  (source of truth, committed)
                                                  │
                                   scripts/bundle_data.py
                                                  ▼
                                   data/data.js  (window.PULSE_DATA)
                                                  │
                    index.html + styles.css + app.js + Chart.js (CDN)
```

- **Snapshots are committed.** The page never calls a live API, so an outage or schema change at a source cannot break it. Git history is the audit trail for every data change, and each FilmLA row carries its own source URL.
- **Works from disk and on Pages.** Browsers block `fetch()` of local files on `file://`. The bundler therefore copies the JSON into `data/data.js`, which loads through a plain `<script>` tag. Both refresh scripts run the bundler, so the two never drift.
- **One third-party runtime dependency.** Chart.js 4.6.3 is pinned to an exact version and loaded with a Subresource Integrity hash. If it fails to load, the page says so and the text and table still work.
- **Reproducible synthetic data.** The generator uses a fixed seed and a fixed "as of" date, so the same command produces identical output. To check:
  ```sh
  python3 scripts/generate_synthetic.py && git diff --exit-code data/
  ```
- **Deploy and rollback.** Pushing to `main` deploys, because Pages serves the branch as it is. A bad data snapshot is rolled back with `git revert`.
- **Scripts need only Python 3 and its standard library.** There is nothing to install.

For production use, the next steps would be a scheduled job (for example a GitHub Actions cron) to refresh the snapshots and open a pull request with the diff, plus a proper data store once real permit-level data exists. Neither is built here.

## Data sources

| Dataset | Source | License / terms | Snapshot |
|---|---|---|---|
| Quarterly on-location shoot days, Q1 2023–Q3 2026, plus the Q3 2026 category breakdown | [FilmLA Research](https://filmla.com/research/). Each quarter's release is linked in `data/filmla_quarterly.json` and on the page | Published reports, cited | Through the Oct 21, 2026 release |
| LA County film and TV jobs (2025 vs 2022 peak) and the County's permitting recommendation | [LA County Screen Sectors Landscape Analysis](https://opportunity.lacounty.gov/wp-content/uploads/2026/11/Landscape-Analysis-Film-office-DEO-report-and-memo-11.16.26-1.pdf), LA County Department of Economic Opportunity, with the [county release](https://lacounty.gov/2026/11/16/la-county-releases-new-report-highlighting-production-and-job-losses-in-screen-industries-and-recommendations-for-county-action/) | Published report, cited | Released Nov 16, 2026 |
| City of LA permit steps, lead times and fees | [FilmLA: Get a Film Permit](https://filmla.com/get-a-film-permit/) and [Area Requirements: City of Los Angeles](https://info.filmla.com/area-requirements/area-requirements-city-of-los-angeles) | Published guidance, cited | KB page published Oct 30, 2026 |
| West Hollywood film permits | [WeHo Filming Activity](https://data.weho.org/d/xd5y-dzvf), City of West Hollywood | CC0 1.0 (public domain) | `snapshot_date` in `data/weho_permits.json` |
| Synthetic City of LA permits | `scripts/generate_synthetic.py` | Synthetic, for illustration only | Seed 2026, as of 2026-12-11 |

The page leads with FilmLA's published five-year comparison (Q2 2026). A Q3 2026 figure, computed by this project with FilmLA's method, appears only as a labeled footnote. The events marked on the quarterly chart (the 2023 strikes and the 2025 tax-credit expansion) are listed in `events` in `data/filmla_quarterly.json`, each with its source.

## Refresh and regenerate

```sh
# Pull a fresh West Hollywood snapshot, then rebuild data/data.js
python3 scripts/fetch_weho.py

# Regenerate the synthetic permits (same output every time), then rebuild data/data.js
python3 scripts/generate_synthetic.py

# Rebuild data/data.js only, for example after editing data/filmla_quarterly.json by hand
python3 scripts/bundle_data.py
```

To add a new FilmLA quarter, append a row to `data/filmla_quarterly.json` with its `source_url`, update `latest_breakdown` if the release has category figures, add any context event to `events`, and run the bundler.

The link-preview image, `assets/og.png`, is rendered from `scripts/og_card.html`. Re-render it when its headline figure changes:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars \
  --window-size=1200,630 --screenshot="$PWD/assets/og.png" "file://$PWD/scripts/og_card.html"
```

To preview, open `index.html` directly, or run `python3 -m http.server` and visit http://localhost:8000.

## Repeating the method

The approach here is four steps, and none of them is specific to film:

1. Map how the process works today, from published rules.
2. Find where it stalls, or where departments' requirements conflict.
3. Track each case's status against a target timeline.
4. Measure whether turnaround is improving.

**Business licensing.** The record to start from is the Office of Finance business tax registration, plus any permits from other departments (Building and Safety, Fire, Health) that a new business needs before it can open. The measure would be days from first application to being able to operate legally.

**Procurement.** The records are solicitations, bids and contract awards, with a date for each stage: requisition, solicitation, award, Council approval where it is required, and the signed contract. The measure would be days from request to signed contract, with each stage timed so the slowest one is visible.
