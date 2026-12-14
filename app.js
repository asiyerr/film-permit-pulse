/* Film Permit Pulse. Reads window.PULSE_DATA (data/data.js, built from data/*.json). */
(function () {
  "use strict";

  const DATA = window.PULSE_DATA;
  const css = getComputedStyle(document.documentElement);
  const ACCENT = css.getPropertyValue("--accent").trim();
  const GREY = css.getPropertyValue("--grey-series").trim();
  const WARN = css.getPropertyValue("--warn").trim();
  const INK_SOFT = css.getPropertyValue("--ink-soft").trim();
  const DAY_MS = 86400000;

  const fmt = (n) => n.toLocaleString("en-US");
  const pct = (n, digits = 1) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`;
  const qLabel = (q) => q.replace(/^(\d{4})-(Q\d)$/, "$2 $1");
  const parseDate = (s) => new Date(s + "T00:00:00Z");
  const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / DAY_MS);
  const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const el = (id) => document.getElementById(id);
  const link = (url, text) => {
    const a = document.createElement("a");
    a.href = url;
    a.textContent = text;
    return a;
  };

  function describe(canvas, text) {
    canvas.setAttribute("aria-label", text);
  }

  function chart(id, config, label) {
    const canvas = el(id);
    describe(canvas, label);
    config.options = Object.assign({ responsive: true, maintainAspectRatio: false }, config.options);
    return new Chart(canvas, config);
  }

  function setupChartDefaults() {
    Chart.defaults.font.family = css.getPropertyValue("--font").trim();
    Chart.defaults.color = INK_SOFT;
    Chart.defaults.plugins.legend.labels.boxWidth = 12;
  }

  /* ---------- Section 1: production health ---------- */

  function renderProduction(filmla) {
    const qs = filmla.quarters;
    const first = qs[0];
    const latest = qs[qs.length - 1];
    const dropFromFirst = (latest.shoot_days / first.shoot_days - 1) * 100;

    el("intro-latest").textContent = fmt(latest.shoot_days);
    el("intro-latest-q").textContent = qLabel(latest.quarter);
    el("intro-drop").textContent = `${Math.abs(dropFromFirst).toFixed(0)}%`;
    el("intro-first-q").textContent = qLabel(first.quarter);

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
            backgroundColor: ACCENT,
            pointRadius: 3,
            tension: 0.2,
          }],
        },
        options: {
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmt(v) } } },
        },
      },
      `Line chart of quarterly shoot days from ${qLabel(first.quarter)} (${fmt(first.shoot_days)}) to ${qLabel(latest.quarter)} (${fmt(latest.shoot_days)}).`
    );

    const bd = filmla.latest_breakdown;
    el("breakdown-title").textContent = `Shoot days by category, ${qLabel(bd.quarter)} vs ${qLabel(bd.compare_quarter)}`;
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
        options: { scales: { y: { beginAtZero: true } } },
      },
      "Bar chart by category: " +
        bd.categories.map((c) => `${c.category} ${fmt(c.shoot_days)} vs ${fmt(c.prior_year)}`).join("; ") + "."
    );

    const fy = filmla.five_year;
    const box = el("five-year");
    box.innerHTML = "";
    const addStat = (value, label, sourceUrl, sourceText) => {
      const v = document.createElement("div");
      v.className = "big";
      v.textContent = pct(value);
      const l = document.createElement("p");
      l.className = "big-label";
      l.append(label, " ");
      if (sourceUrl) l.append("(", link(sourceUrl, sourceText), ")");
      box.append(v, l);
    };
    addStat(
      fy.computed.pct_vs_avg,
      `${qLabel(fy.computed.quarter)} vs the average of the same quarter in 2021–2025 (${fmt(Math.round(fy.computed.baseline_avg))} shoot days). Computed here with FilmLA's method, not published by FilmLA.`,
      fy.computed.source_url,
      "2021–2022 values"
    );
    addStat(
      fy.published.pct_vs_avg,
      `${qLabel(fy.published.quarter)} vs its five-year average, as published by FilmLA.`,
      fy.published.source_url,
      "source"
    );

    const byQ = Object.fromEntries(qs.map((q) => [q.quarter, q.shoot_days]));
    const prevYearQ = latest.quarter.replace(/^\d{4}/, (y) => String(+y - 1));
    const yoy = (latest.shoot_days / byQ[prevYearQ] - 1) * 100;
    const minQ = qs.reduce((a, b) => (b.shoot_days < a.shoot_days ? b : a));
    const other = bd.categories.find((c) => c.category === "Other");
    const otherShare = (other.shoot_days / latest.shoot_days) * 100;

    const takeaways = [
      `${qLabel(latest.quarter)} logged ${fmt(latest.shoot_days)} shoot days, ${minQ === latest ? "the lowest of the quarters shown" : `against a low of ${fmt(minQ.shoot_days)} in ${qLabel(minQ.quarter)}`}. That is ${Math.abs(dropFromFirst).toFixed(0)}% below ${qLabel(first.quarter)} and ${Math.abs(yoy).toFixed(1)}% below ${qLabel(prevYearQ)}.`,
      `Features were the only category to grow year over year in ${qLabel(bd.quarter)}. Commercials fell the most, and commercials do not qualify for the state tax credit.`,
      `Small shoots in FilmLA's "Other" category (stills, student films, documentaries, online content) made up ${otherShare.toFixed(0)}% of shoot days. A faster, cheaper path for low-impact permits would reach a large share of permitted activity.`,
    ];
    const ul = el("takeaways");
    takeaways.forEach((t) => {
      const li = document.createElement("li");
      li.textContent = t;
      ul.append(li);
    });

    const ol = el("quarter-sources");
    qs.forEach((q) => {
      const li = document.createElement("li");
      li.append(`${qLabel(q.quarter)}: ${fmt(q.shoot_days)}. `, link(q.source_url, q.source_title));
      ol.append(li);
    });
  }

  /* ---------- Section 3a: West Hollywood ---------- */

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
    const meta = el("weho-meta");
    meta.append(
      ` Snapshot of ${fmt(weho.row_count)} rows taken ${weho.snapshot_date} from `,
      link(weho.source_url, "WeHo Filming Activity, data.weho.org"),
      ` (${weho.license}).`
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
    for (const y of Array.from({ length: snapYear - 2017 + 1 }, (_, i) => 2017 + i)) years[y] = 0;
    permits.forEach((p) => {
      const y = p.date ? +p.date.slice(0, 4) : null;
      if (y in years) years[y] += 1;
      else excluded += 1;
    });
    const yearLabels = Object.keys(years).map((y) => (+y === snapYear ? `${y} (to date)` : y));
    chart(
      "chart-weho-years",
      {
        type: "bar",
        data: {
          labels: yearLabels,
          datasets: [{
            label: "Permits",
            data: Object.values(years),
            backgroundColor: Object.keys(years).map((y) => (+y === snapYear ? GREY : ACCENT)),
          }],
        },
        options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } },
      },
      "Bar chart of West Hollywood permits per year: " +
        Object.entries(years).map(([y, n]) => `${y} ${n}`).join(", ") + "."
    );
    el("weho-years-note").textContent =
      `Counts distinct permit numbers (${fmt(permits.size)} in total), dated by each permit's earliest listed date. ` +
      `${excluded} permits with no date, or a date outside 2017–${snapYear}, are left out. ` +
      `The dataset does not say whether this date is the filming date or the issue date. 2020 reflects the COVID-19 production shutdown.`;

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
    chart(
      "chart-weho-cats",
      {
        type: "bar",
        data: {
          labels: groupEntries.map(([g]) => g),
          datasets: [{ label: "Permits", data: groupEntries.map(([, n]) => n), backgroundColor: ACCENT }],
        },
        options: { indexAxis: "y", plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true } } },
      },
      "Horizontal bar chart of permits by category: " + groupEntries.map(([g, n]) => `${g} ${n}`).join(", ") + "."
    );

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
    chart(
      "chart-weho-streets",
      {
        type: "bar",
        data: {
          labels: topStreets.map(([s]) => s),
          datasets: [{ label: "Permits", data: topStreets.map(([, n]) => n), backgroundColor: ACCENT }],
        },
        options: { indexAxis: "y", plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true } } },
      },
      "Horizontal bar chart of the ten most-filmed streets: " + topStreets.map(([s, n]) => `${s} ${n}`).join(", ") + "."
    );
  }

  /* ---------- Section 3b: synthetic tracker ---------- */

  function renderSynthetic(syn) {
    const asOf = syn.as_of;
    el("syn-meta").textContent =
      `${syn.permits.length} made-up permits, generated with a fixed seed (${syn.seed}) and shown as of ${asOf}. All durations are in ${syn.units}.`;

    const issued = syn.permits.filter((p) => p.issued);
    const issueDays = issued.map((p) => daysBetween(p.submitted, p.issued));
    const withinTarget = issued.filter((p) => daysBetween(p.submitted, p.issued) <= p.target_days).length;
    const open = syn.permits.filter((p) => !p.issued);
    const overdue = open.filter((p) => p.status === "overdue");

    const kpis = [
      [`${median(issueDays)} days`, "Median days from submission to issue (synthetic)", false],
      [`${Math.round((withinTarget / issued.length) * 100)}%`, "Issued within target (synthetic)", false],
      [fmt(overdue.length), `Open permits currently overdue, of ${open.length} open (synthetic)`, overdue.length > 0],
    ];
    const kBox = el("kpis");
    kpis.forEach(([value, label, warn]) => {
      const div = document.createElement("div");
      div.className = "kpi";
      const v = document.createElement("div");
      v.className = "value" + (warn ? " warn" : "");
      v.textContent = value;
      const l = document.createElement("div");
      l.className = "label";
      l.textContent = label;
      div.append(v, l);
      kBox.append(div);
    });

    const byDept = {};
    syn.permits.forEach((p) => p.departments.forEach((d) => {
      if (d.start && d.end) (byDept[d.dept] = byDept[d.dept] || []).push(daysBetween(d.start, d.end));
    }));
    const deptEntries = Object.entries(byDept).map(([d, xs]) => [d, median(xs), xs.length]).sort((a, b) => b[1] - a[1]);
    const slowest = deptEntries[0][1];
    chart(
      "chart-depts",
      {
        type: "bar",
        data: {
          labels: deptEntries.map(([d]) => d),
          datasets: [{
            label: "Median days (synthetic)",
            data: deptEntries.map(([, m]) => m),
            backgroundColor: deptEntries.map(([, m]) => (m === slowest ? WARN : ACCENT)),
          }],
        },
        options: {
          indexAxis: "y",
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { afterLabel: (ctx) => `${deptEntries[ctx.dataIndex][2]} completed reviews` } },
          },
          scales: { x: { beginAtZero: true, title: { display: true, text: "Median review days (synthetic)" } } },
        },
      },
      "Synthetic data. Horizontal bar chart of median review days by department: " +
        deptEntries.map(([d, m]) => `${d} ${m}`).join(", ") + "."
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
    [...new Set(rows.map((r) => r.category))].sort().forEach((c) => catSel.add(new Option(c, c)));

    let sortKey = "age";
    let sortDir = -1;

    function draw() {
      const shown = rows
        .filter((r) => (!catSel.value || r.category === catSel.value) && (!statusSel.value || r.status === statusSel.value))
        .sort((a, b) => (a[sortKey] > b[sortKey] ? 1 : a[sortKey] < b[sortKey] ? -1 : 0) * sortDir);
      tbody.innerHTML = "";
      shown.forEach((r) => {
        const tr = document.createElement("tr");
        if (r.status === "overdue") tr.className = "overdue";
        const cells = [
          [r.permit_id], [r.category], [r.submitted],
          [r.age, "numeric"], [r.target_days, "numeric"], [r.waiting, "wrap-cell"],
          [r.status === "overdue" ? "Overdue" : "In review", "status " + r.status],
        ];
        cells.forEach(([text, cls]) => {
          const td = document.createElement("td");
          td.textContent = text;
          if (cls) td.className = cls;
          tr.append(td);
        });
        tbody.append(tr);
      });
      el("table-count").textContent = `${shown.length} of ${rows.length} open permits`;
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
      '<p class="banner">Charts need Chart.js from cdn.jsdelivr.net, which did not load. Tables and text still work.</p>'
    );
  }
  renderProduction(DATA.filmla);
  renderWeho(DATA.weho);
  renderSynthetic(DATA.synthetic);
})();
