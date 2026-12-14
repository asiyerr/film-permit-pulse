/* Film Permit Pulse. Reads window.PULSE_DATA (data/data.js, built from data/*.json). */
(function () {
  "use strict";

  const DATA = window.PULSE_DATA;
  const css = getComputedStyle(document.documentElement);
  const token = (name) => css.getPropertyValue(name).trim();
  const ACCENT = token("--accent");
  const GREY = token("--grey-series");
  const BAD = token("--bad");
  const INK = token("--ink");
  const INK_SOFT = token("--ink-soft");
  const LINE = token("--line");
  const FONT = token("--font");
  const DAY_MS = 86400000;
  const TABLE_LIMIT = 10;

  const fmt = (n) => n.toLocaleString("en-US");
  const pct = (n, digits = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}%`;
  const qLabel = (q) => q.replace(/^(\d{4})-(Q\d)$/, "$2 $1");
  const parseDate = (s) => new Date(s + "T00:00:00Z");
  const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / DAY_MS);
  const sorted = (xs) => [...xs].sort((a, b) => a - b);
  const median = (xs) => {
    const s = sorted(xs);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  // Nearest-rank quantile: the value that a share q of observations do not exceed.
  const quantile = (xs, q) => sorted(xs)[Math.max(0, Math.ceil(q * xs.length) - 1)];
  const el = (id) => document.getElementById(id);
  const link = (url, text) => {
    const a = document.createElement("a");
    a.href = url;
    a.textContent = text;
    return a;
  };

  // One line per caveat in the collapsed "Method notes" panel (section 4).
  function methodNote(...parts) {
    const li = document.createElement("li");
    li.append(...parts);
    el("method-notes").append(li);
  }
  const methodLink = () => link("#method", "Method notes");

  /* ---------- Chart helpers ---------- */

  // Dashed vertical lines with labels: options.plugins.eventMarks = { marks: [{ index, label }] }
  const eventMarks = {
    id: "eventMarks",
    afterDatasetsDraw(chart, _args, opts) {
      const { ctx, chartArea, scales } = chart;
      // Each label gets its own row so neighbours never overlap on narrow screens.
      (opts.marks || []).forEach((m, row) => {
        const x = scales.x.getPixelForValue(m.index);
        const rightHalf = x > chartArea.left + chartArea.width * 0.6;
        ctx.save();
        ctx.strokeStyle = INK_SOFT;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.font = `600 12px ${FONT}`;
        ctx.textAlign = rightHalf ? "right" : "left";
        // Phones get numbers; the note under the chart names each event.
        const text = chart.width < 500 ? String(row + 1) : m.label;
        ctx.fillText(text, x + (rightHalf ? -6 : 6), chartArea.top + 12 + row * 16);
        ctx.restore();
      });
    },
  };

  // Text above each bar of one dataset: options.plugins.barLabels = { datasetIndex, labels: [...] }
  const barLabels = {
    id: "barLabels",
    afterDatasetsDraw(chart, _args, opts) {
      if (!opts.labels) return;
      const { ctx } = chart;
      const meta = chart.getDatasetMeta(opts.datasetIndex);
      ctx.save();
      ctx.font = `600 12px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillStyle = INK;
      meta.data.forEach((bar, i) => ctx.fillText(opts.labels[i], bar.x, bar.y - 6));
      ctx.restore();
    },
  };

  // Dots at both ends of floating [start, end] bars: options.plugins.dumbbellEnds = { startColor, endColors: [...] }
  const dumbbellEnds = {
    id: "dumbbellEnds",
    afterDatasetsDraw(chart, _args, opts) {
      const { ctx, scales } = chart;
      const ds = chart.data.datasets[0].data;
      chart.getDatasetMeta(0).data.forEach((bar, i) => {
        [[ds[i][0], opts.startColor], [ds[i][1], opts.endColors[i]]].forEach(([v, color]) => {
          ctx.beginPath();
          ctx.arc(scales.x.getPixelForValue(v), bar.y, 6, 0, 2 * Math.PI);
          ctx.fillStyle = color;
          ctx.fill();
        });
      });
    },
  };

  function chart(id, config, label) {
    const canvas = el(id);
    canvas.setAttribute("aria-label", label);
    config.options = Object.assign({ responsive: true, maintainAspectRatio: false }, config.options);
    return new Chart(canvas, config);
  }

  function setupChartDefaults() {
    Chart.defaults.font.family = FONT;
    Chart.defaults.color = INK_SOFT;
    Chart.defaults.borderColor = LINE;
    Chart.defaults.plugins.legend.labels.boxWidth = 12;
  }

  // Headline tile: label, big value, then any extra lines (strings or nodes).
  function statTile(id, label, value, ...lines) {
    const box = el(id);
    const make = (cls, ...content) => {
      const p = document.createElement("p");
      p.className = cls;
      p.append(...content);
      return p;
    };
    box.append(make("stat-label", ...[label].flat()), make("stat-value", value), ...lines.map((l) => (l instanceof Node ? l : make("stat-line", l))));
  }

  // Long label on wide screens, short label on phones (CSS toggles which shows).
  function dual(wide, narrow) {
    return [["narrow-hide", wide], ["narrow-only", narrow]].map(([cls, text]) => {
      const span = document.createElement("span");
      span.className = cls;
      span.textContent = text;
      return span;
    });
  }

  // Lightweight horizontal bars as an HTML list: label, track and count.
  function barList(id, entries) {
    const max = Math.max(...entries.map(([, n]) => n));
    const ol = el(id);
    entries.forEach(([label, n]) => {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.className = "bar-name";
      name.textContent = label;
      const track = document.createElement("span");
      track.className = "bar-track";
      const fill = document.createElement("span");
      fill.className = "bar-fill";
      fill.style.width = `${(n / max) * 100}%`;
      track.append(fill);
      const count = document.createElement("span");
      count.className = "bar-count";
      count.textContent = fmt(n);
      li.append(name, track, count);
      ol.append(li);
    });
  }

  /* ---------- Section 1: production health ---------- */

  function renderProduction(filmla) {
    const qs = filmla.quarters;
    const first = qs[0];
    const latest = qs[qs.length - 1];
    const fy = filmla.five_year;

    const byQ = Object.fromEntries(qs.map((q) => [q.quarter, q.shoot_days]));
    const prevYearQ = latest.quarter.replace(/^\d{4}/, (y) => String(+y - 1));
    const yoy = (latest.shoot_days / byQ[prevYearQ] - 1) * 100;
    const isLowest = qs.every((q) => q.shoot_days >= latest.shoot_days);

    // Lead with FilmLA's seasonally like-for-like comparison, not a Q1-to-Q3 drop.
    const fySrc = document.createElement("p");
    fySrc.className = "stat-line";
    fySrc.append(`FilmLA, ${qLabel(fy.published.quarter)} (`, link(fy.published.source_url, "source"), ")");
    statTile("stat-five-year", dual("Filming vs five-year average", "Vs five-year average"), pct(fy.published.pct_vs_avg), fySrc);
    const delta = document.createElement("p");
    delta.className = `stat-line delta ${yoy < 0 ? "down" : "up"}`;
    delta.textContent = `${yoy < 0 ? "Down" : "Up"} ${Math.abs(yoy).toFixed(1)}% vs ${qLabel(prevYearQ)}`;
    statTile(
      "stat-latest",
      dual(`On-location shoot days, ${qLabel(latest.quarter)}`, `Shoot days, ${qLabel(latest.quarter)}`),
      fmt(latest.shoot_days),
      delta,
      ...(isLowest ? [`Lowest of the ${qs.length} quarters shown`] : [])
    );
    el("verdict-production").textContent = isLowest
      ? `On-location filming hit its lowest quarter of the ${qs.length} shown.`
      : `On-location filming is ${Math.abs(yoy).toFixed(1)}% ${yoy < 0 ? "below" : "above"} a year earlier.`;

    const quarterIndex = Object.fromEntries(qs.map((q, i) => [q.quarter, i]));
    const events = (filmla.events || []).filter((e) => e.quarter in quarterIndex);
    el("quarterly-title").textContent = `Shoot days per quarter, ${qLabel(first.quarter)}–${qLabel(latest.quarter)}`;
    chart(
      "chart-quarterly",
      {
        type: "line",
        data: {
          labels: qs.map((q) => qLabel(q.quarter)),
          datasets: [{
            label: "Shoot days",
            data: qs.map((q) => q.shoot_days),
            borderColor: ACCENT,
            backgroundColor: `${ACCENT}1f`,
            fill: true,
            pointBackgroundColor: ACCENT,
            pointRadius: (ctx) => (ctx.dataIndex === qs.length - 1 ? 4 : 0),
            pointHoverRadius: 5,
            tension: 0.3,
          }],
        },
        options: {
          plugins: {
            legend: { display: false },
            eventMarks: { marks: events.map((e) => ({ index: quarterIndex[e.quarter], label: e.label })) },
          },
          scales: {
            x: {
              ticks: {
                autoSkip: false,
                maxRotation: 0,
                // Year only, at each Q1; the tooltip carries the quarter.
                callback(value) {
                  const label = this.getLabelForValue(value);
                  return label.startsWith("Q1") ? label.slice(3) : "";
                },
              },
              grid: { display: false },
            },
            y: { beginAtZero: true, border: { display: false }, ticks: { maxTicksLimit: 5, callback: (v) => fmt(v) } },
          },
        },
        plugins: [eventMarks],
      },
      `Line chart of quarterly shoot days from ${qLabel(first.quarter)} (${fmt(first.shoot_days)}) to ${qLabel(latest.quarter)} (${fmt(latest.shoot_days)}). ` +
        events.map((e) => `${e.label} marked at ${qLabel(e.quarter)}.`).join(" ")
    );
    const evSrc = el("event-sources");
    if (events.length) {
      evSrc.append("Marked events: ");
      events.forEach((e, i) => evSrc.append(`${i ? "; " : ""}${i + 1} ${e.label} (`, link(e.source_url, "source"), ")"));
      evSrc.append(".");
    }

    const bd = filmla.latest_breakdown;
    const changes = bd.categories.map((c) => (c.shoot_days / c.prior_year - 1) * 100);
    const other = bd.categories.find((c) => c.category === "Other");
    const otherShare = ((other.shoot_days / latest.shoot_days) * 100).toFixed(0);
    el("breakdown-title").textContent = `Small "Other" shoots were ${otherShare}% of ${qLabel(bd.quarter)} shoot days`;
    el("breakdown-source").append("Source: ", link(bd.source_url, bd.source_title));
    chart(
      "chart-breakdown",
      {
        type: "bar",
        data: {
          labels: bd.categories.map((c) => c.category),
          datasets: [
            { label: qLabel(bd.compare_quarter), data: bd.categories.map((c) => c.prior_year), backgroundColor: GREY },
            { label: qLabel(bd.quarter), data: bd.categories.map((c) => c.shoot_days), backgroundColor: ACCENT },
          ],
        },
        options: {
          layout: { padding: { top: 18 } },
          plugins: { barLabels: { datasetIndex: 1, labels: changes.map((c) => pct(c)) } },
          scales: {
            x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0, font: { size: 11 } } },
            y: { beginAtZero: true, border: { display: false }, ticks: { maxTicksLimit: 5 } },
          },
        },
        plugins: [barLabels],
      },
      "Bar chart by category: " +
        bd.categories.map((c, i) => `${c.category} ${fmt(c.shoot_days)} vs ${fmt(c.prior_year)} (${pct(changes[i])})`).join("; ") + "."
    );

    const base = Object.entries(fy.computed.baseline_quarters).map(([q, n]) => `${qLabel(q)} ${fmt(n)}`).join(", ");
    methodNote(
      "Shoot days are FilmLA's count of on-location production days in the areas it serves; sound-stage work isn't included. ",
      `The five-year figure compares a quarter with the average of the same quarter over the previous five years. FilmLA published ${pct(fy.published.pct_vs_avg)} for ${qLabel(fy.published.quarter)}. `,
      `For ${qLabel(fy.computed.quarter)} this page computes ${pct(fy.computed.pct_vs_avg)} against an average of ${fmt(Math.round(fy.computed.baseline_avg))} (${base}); FilmLA hasn't published this figure. `,
      "2021 and 2022 values: ",
      link(fy.computed.source_url, "FilmLA 2024 Q4/YTD report"),
      "."
    );

    const takeaways = [
      ["LA County's film and TV industry averaged 92,454 payroll jobs in 2025, down 36.3% from its 2022 peak (", link("https://lacounty.gov/2026/11/16/la-county-releases-new-report-highlighting-production-and-job-losses-in-screen-industries-and-recommendations-for-county-action/", "LA County, Nov 2026"), ")."],
      "The decline continued after the 2023 strikes and the 2025 tax-credit expansion; commercials, which don't qualify for the credit, fell most.",
      `Small "Other" shoots (stills, student films, documentaries, online content) are the largest category, so a low-impact permit path would reach the most shoots.`,
    ];
    const ul = el("takeaways");
    takeaways.forEach((text) => {
      const li = document.createElement("li");
      li.append(...[text].flat());
      ul.append(li);
    });

    const ol = el("quarter-sources");
    qs.forEach((q) => {
      const li = document.createElement("li");
      li.append(`${qLabel(q.quarter)}: ${fmt(q.shoot_days)}. `, link(q.source_url, q.source_title));
      ol.append(li);
    });
  }

  /* ---------- Section 4: West Hollywood precedent ---------- */

  // Ordered rules: first match wins. Raw labels are free text with many spellings.
  const WEHO_GROUPS = [
    ["TV Reality", /reality|game show/i],
    ["Music Video", /music video/i],
    ["Commercial", /commercial/i],
    ["Feature", /feature/i],
    ["Student", /student/i],
    ["Documentary", /doc/i],
    ["Other TV", /^(tv|television|misc tv|mic tv)|episodic|talk show|broadcast/i],
    ["Still Photo", /still|photo/i],
    ["Web / Digital", /web/i],
  ];
  const groupFor = (raw) => {
    const label = (raw || "").trim();
    const hit = WEHO_GROUPS.find(([, re]) => re.test(label));
    return hit ? hit[0] : "Other";
  };

  function streetOf(address) {
    if (!address || !/^\s*\d/.test(address)) return null;
    let s = address.split(/[,&]| and | \/ /i)[0];
    s = s.replace(/\./g, "").replace(/\s+/g, " ").trim();
    s = s.replace(/^\d+[\w-]*\s+/, "");
    s = s.replace(/^(N|S|E|W|North|South|East|West)\s+/i, "");
    s = s.replace(/\s+(#|suite|ste|unit).*$/i, "");
    s = s.replace(/\b(Blvd|Boulevard)$/i, "Blvd").replace(/\b(Ave|Avenue)$/i, "Ave").replace(/\b(St|Street)$/i, "St").replace(/\b(Rd|Road)$/i, "Rd").replace(/\b(Dr|Drive)$/i, "Dr");
    if (!s) return null;
    return s.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
  }

  function renderWeho(weho) {
    const snapYear = +weho.snapshot_date.slice(0, 4);
    el("weho-meta").append(
      ` Snapshot of ${fmt(weho.row_count)} rows taken ${weho.snapshot_date} from `,
      link(weho.source_url, "WeHo Filming Activity, data.weho.org"),
      " (CC0 1.0, public domain)."
    );

    // One record per permit: earliest date, first category and every address listed.
    const permits = new Map();
    weho.rows.forEach((r) => {
      if (!r.permit_no) return;
      const p = permits.get(r.permit_no) || { category: r.category, date: null, streets: new Set() };
      const d = r.date ? r.date.slice(0, 10) : null;
      if (d && (!p.date || d < p.date)) p.date = d;
      const st = streetOf(r.address);
      if (st) p.streets.add(st);
      permits.set(r.permit_no, p);
    });

    const years = {};
    let excluded = 0;
    for (let y = 2017; y <= snapYear; y++) years[y] = 0;
    permits.forEach((p) => {
      const y = p.date ? +p.date.slice(0, 4) : null;
      if (y in years) years[y] += 1;
      else excluded += 1;
    });
    const fullYears = Object.keys(years).filter((y) => +y < snapYear);
    const peak = fullYears.reduce((a, b) => (years[b] > years[a] ? b : a));
    const lastFull = fullYears[fullYears.length - 1];
    const fromPeak = Math.abs((years[lastFull] / years[peak] - 1) * 100).toFixed(0);
    el("weho-years-title").textContent = `West Hollywood film permits peaked in ${peak}; ${lastFull} was ${fromPeak}% lower`;
    chart(
      "chart-weho-years",
      {
        type: "bar",
        data: {
          labels: Object.keys(years).map((y) => (+y === snapYear ? `${y} YTD` : y)),
          datasets: [{
            label: "Permits",
            data: Object.values(years),
            backgroundColor: Object.keys(years).map((y) => (+y === snapYear ? GREY : ACCENT)),
          }],
        },
        options: {
          plugins: { legend: { display: false } },
          scales: {
            x: {
              ticks: {
                autoSkip: false,
                maxRotation: 0,
                font: { size: 11 },
                // Narrow screens: '17 … '26 (the grey bar marks the year to date).
                callback(value) {
                  const label = this.getLabelForValue(value);
                  return this.chart.width >= 500 ? label : label.replace(/^20(\d\d).*$/, "'$1");
                },
              },
              grid: { display: false },
            },
            y: { beginAtZero: true, border: { display: false }, ticks: { maxTicksLimit: 5 } },
          },
        },
      },
      "Bar chart of West Hollywood permits per year: " + Object.entries(years).map(([y, n]) => `${y} ${n}`).join(", ") + "."
    );
    el("weho-years-note").append(`${fmt(permits.size)} distinct permits; ${snapYear} is year to date; 2020 reflects the COVID-19 shutdown. `, methodLink());
    methodNote(
      `West Hollywood: each distinct permit number is counted once (${fmt(permits.size)} in total) and dated by its earliest listed date. `,
      `${excluded} permits with no date, or a date outside 2017–${snapYear}, are left out. `,
      "The dataset doesn't say whether this date is the filming date or the issue date. ",
      'Streets come from the address field; entries without a street number, such as "All Commercial Areas", are left out.'
    );

    const groups = {};
    const mapping = {};
    permits.forEach((p) => {
      const g = groupFor(p.category);
      groups[g] = (groups[g] || 0) + 1;
      const raw = (p.category || "(blank)").trim();
      mapping[g] = mapping[g] || {};
      mapping[g][raw] = (mapping[g][raw] || 0) + 1;
    });
    const groupEntries = Object.entries(groups).sort((a, b) => b[1] - a[1]);
    const topShare = ((groupEntries[0][1] / permits.size) * 100).toFixed(0);
    el("weho-cats-title").textContent = `${groupEntries[0][0]} accounts for ${topShare}% of permits`;
    barList("weho-cats", groupEntries);

    const mapBox = el("weho-mapping");
    groupEntries.forEach(([g]) => {
      const div = document.createElement("div");
      const h = document.createElement("h4");
      h.textContent = g;
      const p = document.createElement("p");
      p.textContent = Object.entries(mapping[g]).sort((a, b) => b[1] - a[1]).map(([raw, n]) => `${raw}: ${n}`).join("; ");
      div.append(h, p);
      mapBox.append(div);
    });

    // Group "Robertson" with "Robertson Blvd"; label each street with its most common spelling.
    const SUFFIX = /\s+(Blvd|Ave|St|Rd|Dr|Pl|Way|Ln|Ct)$/;
    const streetCounts = {};
    const spellings = {};
    permits.forEach((p) => {
      const keys = new Set();
      p.streets.forEach((s) => {
        const key = s.replace(SUFFIX, "");
        keys.add(key);
        spellings[key] = spellings[key] || {};
        spellings[key][s] = (spellings[key][s] || 0) + 1;
      });
      keys.forEach((k) => { streetCounts[k] = (streetCounts[k] || 0) + 1; });
    });
    const labelFor = (key) => Object.entries(spellings[key]).sort((a, b) => b[1] - a[1])[0][0];
    const topStreets = Object.entries(streetCounts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => [labelFor(k), n]);
    el("weho-streets-title").textContent = `${topStreets[0][0]} is the most-filmed street`;
    barList("weho-streets", topStreets);
  }

  /* ---------- Section 3: synthetic tracker ---------- */

  function renderSynthetic(syn) {
    const asOf = syn.as_of;
    const asOfText = parseDate(asOf).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    el("syn-meta").append(
      ` ${syn.permits.length} made-up permits as of ${asOfText}; targets follow `,
      link("#journey", "Section 2"),
      "'s lead times (6 days, or 8 with Rec & Parks or LAPD)."
    );

    const issued = syn.permits.filter((p) => p.issued);
    const issueDays = issued.map((p) => daysBetween(p.submitted, p.issued));
    const withinTarget = issued.filter((p, i) => issueDays[i] <= p.target_days).length;
    const open = syn.permits.filter((p) => !p.issued);
    const overdue = open.filter((p) => p.status === "overdue");

    const goals = syn.goals;
    const medianDays = median(issueDays);
    const withinPct = Math.round((withinTarget / issued.length) * 100);
    const kpis = [
      { value: `${medianDays} days`, label: "Median time from submission to issue", goal: `${goals.median_days} days or less`, met: medianDays <= goals.median_days },
      { value: `${withinPct}%`, label: "Issued within their target time", goal: `${goals.within_target_pct}%`, met: withinPct >= goals.within_target_pct },
      { value: `${overdue.length} of ${open.length}`, label: "Open permits currently past their target", goal: "0 overdue", met: overdue.length === 0 },
    ];
    const kBox = el("kpis");
    kpis.forEach((k) => {
      const div = document.createElement("div");
      div.className = "kpi";
      const v = document.createElement("div");
      v.className = "value" + (k.met ? "" : " bad");
      v.textContent = k.value;
      const l = document.createElement("div");
      l.className = "label";
      l.textContent = k.label;
      const g = document.createElement("div");
      g.className = "goal" + (k.met ? "" : " bad");
      g.textContent = `Goal: ${k.goal}, ${k.met ? "met" : "missed"}`;
      div.append(v, l, g);
      kBox.append(div);
    });

    const byDept = {};
    syn.permits.forEach((p) => p.departments.forEach((d) => {
      if (d.start && d.end) (byDept[d.dept] = byDept[d.dept] || []).push(daysBetween(d.start, d.end));
    }));
    const depts = Object.entries(byDept)
      .map(([dept, xs]) => ({ dept, median: median(xs), p90: quantile(xs, 0.9), n: xs.length }))
      .sort((a, b) => b.p90 - a.p90 || b.median - a.median);
    const slowest = depts[0];
    el("depts-title").textContent = `In this synthetic sample, ${slowest.dept} has the longest slow-case reviews (${slowest.p90}+ days for 1 in 10)`;
    chart(
      "chart-depts",
      {
        type: "bar",
        data: {
          // Two lines for long names, so narrow charts don't clip them.
          labels: depts.map((d) => (d.dept.length > 16 ? d.dept.split(" ") : d.dept)),
          datasets: [{ label: "Median to 90th percentile", data: depts.map((d) => [d.median, d.p90]), backgroundColor: GREY, barThickness: 3 }],
        },
        options: {
          indexAxis: "y",
          layout: { padding: { right: 8 } },
          plugins: {
            legend: { display: false },
            dumbbellEnds: { startColor: GREY, endColors: depts.map((d) => (d === slowest ? BAD : ACCENT)) },
            tooltip: {
              callbacks: {
                label: (ctx) => `Median ${depts[ctx.dataIndex].median}, 90th percentile ${depts[ctx.dataIndex].p90} days`,
                afterLabel: (ctx) => `${depts[ctx.dataIndex].n} completed reviews`,
              },
            },
          },
          scales: {
            x: { beginAtZero: true, suggestedMax: slowest.p90 + 1, border: { display: false }, ticks: { maxTicksLimit: 6 }, title: { display: true, text: "Review days (synthetic)" } },
            y: { grid: { display: false } },
          },
        },
        plugins: [dumbbellEnds],
      },
      "Synthetic data. Chart of review days by department, from median to 90th percentile: " +
        depts.map((d) => `${d.dept} median ${d.median}, 90th percentile ${d.p90}`).join("; ") + "."
    );
    methodNote(
      "Percentiles use the nearest-rank method: the 90th percentile is the review time that 1 in 10 reviews exceeds. ",
      "Bottlenecks show up in that tail more than in the typical case."
    );
    methodNote(
      `Synthetic data: ${syn.permits.length} permits generated by scripts/generate_synthetic.py with a fixed seed (${syn.seed}), so every run gives the same data. `,
      `Shown as of ${asOf}; all durations are in ${syn.units}. Targets are ${syn.target_rule}. `,
      "The goals on the summary cards are illustrative, not City policy."
    );

    renderTable(open, asOf);
  }

  function renderTable(open, asOf) {
    const rows = open.map((p) => ({
      ...p,
      age: daysBetween(p.submitted, asOf),
      waiting: p.departments.filter((d) => !d.end).map((d) => d.dept).join(", ") || "Final release",
    }));
    const table = el("open-table");
    const tbody = table.querySelector("tbody");
    const catSel = el("filter-category");
    const statusSel = el("filter-status");
    const showAllBtn = el("show-all");
    [...new Set(rows.map((r) => r.category))].sort().forEach((c) => catSel.add(new Option(c, c)));

    let sortKey = "age";
    let sortDir = -1;
    let showAll = false;

    function cell(tr, content, cls) {
      const td = document.createElement("td");
      if (cls) td.className = cls;
      td.append(...content);
      tr.append(td);
    }

    function draw() {
      const matching = rows
        .filter((r) => (!catSel.value || r.category === catSel.value) && (!statusSel.value || r.status === statusSel.value))
        .sort((a, b) => (a[sortKey] > b[sortKey] ? 1 : a[sortKey] < b[sortKey] ? -1 : 0) * sortDir);
      const shown = showAll ? matching : matching.slice(0, TABLE_LIMIT);
      tbody.innerHTML = "";
      shown.forEach((r) => {
        const tr = document.createElement("tr");
        const age = [String(r.age)];
        if (r.status === "overdue") {
          tr.className = "overdue";
          const late = document.createElement("span");
          late.className = "late";
          late.textContent = `Overdue by ${r.age - r.target_days} days`;
          age.push(late);
        }
        cell(tr, [r.permit_id]);
        cell(tr, [r.category], "narrow-hide");
        cell(tr, [r.submitted], "narrow-hide");
        cell(tr, age);
        cell(tr, [String(r.target_days)], "numeric narrow-hide");
        cell(tr, [r.waiting], "wrap-cell waiting");
        tbody.append(tr);
      });
      el("table-count").textContent = `Showing ${shown.length} of ${matching.length} matching open permits`;
      showAllBtn.hidden = matching.length <= TABLE_LIMIT;
      showAllBtn.textContent = showAll ? `Show the top ${TABLE_LIMIT}` : `Show all ${matching.length}`;
      table.querySelectorAll("th").forEach((th) => {
        th.setAttribute("aria-sort", th.dataset.key === sortKey ? (sortDir === 1 ? "ascending" : "descending") : "none");
      });
    }

    table.querySelectorAll("th button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.parentElement.dataset.key;
        sortDir = key === sortKey ? -sortDir : 1;
        sortKey = key;
        draw();
      });
    });
    catSel.addEventListener("change", draw);
    statusSel.addEventListener("change", draw);
    showAllBtn.addEventListener("click", () => {
      showAll = !showAll;
      draw();
    });
    draw();
  }

  if (!DATA) {
    document.querySelector("main").insertAdjacentHTML(
      "afterbegin",
      '<p class="banner">Data failed to load. Run <code>python3 scripts/bundle_data.py</code> to rebuild data/data.js.</p>'
    );
    return;
  }
  if (window.Chart) setupChartDefaults();
  else {
    window.Chart = function () {};
    document.querySelector("main").insertAdjacentHTML(
      "afterbegin",
      `<p class="banner">Charts need Chart.js from cdn.jsdelivr.net, which didn't load. Tables and text still work.</p>`
    );
  }
  renderProduction(DATA.filmla);
  renderSynthetic(DATA.synthetic);
  renderWeho(DATA.weho);

  // Open every collapsed <details> around a linked target, so in-page links never land on hidden content.
  function revealHash(hash) {
    const target = hash.length > 1 && document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) return;
    for (let d = target.closest("details"); d; d = d.parentElement && d.parentElement.closest("details")) d.open = true;
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (a) revealHash(a.getAttribute("href"));
  });
  window.addEventListener("hashchange", () => revealHash(location.hash));
  revealHash(location.hash);

  // Highlight the section-bar link for the section under the bar.
  const barLinks = [...document.querySelectorAll(".section-bar a")];
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Drop the right-edge fade once the bar is scrolled to its end.
  const barWrap = document.querySelector(".section-bar .wrap");
  const markEnd = () => barWrap.classList.toggle("at-end", barWrap.scrollLeft + barWrap.clientWidth >= barWrap.scrollWidth - 2);
  barWrap.addEventListener("scroll", markEnd, { passive: true });
  markEnd();
  const observer = new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      barLinks.forEach((a) => {
        if (a.getAttribute("href") !== `#${e.target.id}`) return a.removeAttribute("aria-current");
        a.setAttribute("aria-current", "true");
        // Keep the active link in view when the bar scrolls sideways on phones.
        const bar = a.parentElement;
        const left = a.getBoundingClientRect().left - bar.getBoundingClientRect().left;
        if (left < 0 || left + a.offsetWidth > bar.clientWidth) {
          bar.scrollBy({ left: left - 16, behavior: reduceMotion ? "auto" : "smooth" });
        }
      });
    }),
    { rootMargin: "-20% 0px -70% 0px" }
  );
  barLinks.forEach((a) => observer.observe(document.querySelector(a.getAttribute("href"))));
})();
