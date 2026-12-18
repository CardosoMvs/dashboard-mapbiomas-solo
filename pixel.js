/* Aba "Análise por pixel" — usa window.PIXEL_DATA + window.DASH_DATA */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const root = document.documentElement;
  const P = window.PIXEL_DATA;
  const D = window.DASH_DATA;

  const charts = {};
  const state = {
    tab: "overview",
    guide: "diagnostico",
    uf: "BR",
    classe: "15",
    limiar: 5,
    metric: "rate",
    use: "todos",
    periodo: "1985-2025",
    event: null,
    apiPixel: null,
    apiBuffers: null,
    buffers: null,
    bufferYear: 2025,
    bufferRadius: 10,
  };

  const API_BASE = (() => {
    if (location.protocol === "file:") return "http://127.0.0.1:8766";
    if (location.hostname === "127.0.0.1" || location.hostname === "localhost") {
      return location.port === "8766" ? "" : "http://127.0.0.1:8766";
    }
    return null;
  })();
  let apiAvailable = false;
  let pxMap = null;
  let pxMarker = null;
  let pxRect = null;
  let useOverlay = null;
  let cosOverlay = null;
  let bufferSeq = 0;

  const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
  const fmt0 = (v) => (v == null || !isFinite(v) ? "—" : nf0.format(v));
  const fmt1 = (v) => (v == null || !isFinite(v) ? "—" : nf1.format(v));
  const fmt2 = (v) => (v == null || !isFinite(v) ? "—" : nf2.format(v));
  const fmtPct = (v) => (v == null || !isFinite(v) ? "—" : fmt2(v) + "%");
  const fmtSigned = (v, dec = 0) =>
    v == null || !isFinite(v) ? "—" : (v > 0 ? "+" : "") + (dec === 0 ? fmt0(v) : fmt1(v));
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function compact(v) {
    if (v == null || !isFinite(v)) return "—";
    if (v >= 1e9) return fmt2(v / 1e9) + " bi";
    if (v >= 1e6) return fmt1(v / 1e6) + " mi";
    if (v >= 1e3) return fmt0(v / 1e3) + " mil";
    return fmt0(v);
  }

  function cssVar(name) {
    return getComputedStyle(root).getPropertyValue(name).trim();
  }
  function colors() {
    return {
      text: cssVar("--text") || "#191919",
      text2: cssVar("--text-2") || "#5f6b76",
      muted: cssVar("--muted") || "#8a949e",
      grid: cssVar("--grid") || "#e6eaee",
      surface: cssVar("--surface") || "#ffffff",
      border: cssVar("--border") || "rgba(11,11,11,.09)",
      accent: cssVar("--accent") || "#257de0",
    };
  }
  function base(c) {
    return {
      textStyle: { color: c.text, fontFamily: "system-ui, sans-serif" },
      tooltip: {
        backgroundColor: c.surface,
        borderColor: c.border,
        textStyle: { color: c.text, fontSize: 12 },
        extraCssText: "box-shadow:0 8px 24px rgba(0,0,0,.12);border-radius:8px;",
      },
    };
  }
  function axis(c) {
    return {
      axisLine: { lineStyle: { color: c.grid } },
      axisTick: { lineStyle: { color: c.grid } },
      axisLabel: { color: c.text2 },
      splitLine: { lineStyle: { color: c.grid } },
    };
  }
  function chart(id) {
    if (!charts[id]) {
      const el = document.getElementById(id);
      if (!el) return null;
      charts[id] = echarts.init(el);
    }
    return charts[id];
  }
  function empty(id, msg) {
    if (charts[id]) {
      charts[id].dispose();
      delete charts[id];
    }
    const el = document.getElementById(id);
    if (el) el.innerHTML = '<div class="px-empty">' + esc(msg) + "</div>";
  }
  function prep(id) {
    const el = document.getElementById(id);
    if (el && el.querySelector(".px-empty")) el.innerHTML = "";
    return chart(id);
  }
  function resizeAll() {
    Object.values(charts).forEach((c) => c && c.resize());
    if (pxMap) pxMap.invalidateSize();
  }

  /* ------------------------------ dados ------------------------------ */
  const anos = P ? P.meta.anos.map(Number) : [];
  const classes = P ? P.meta.classes : [];
  const usoByCod = new Map(classes.map((u) => [Number(u.cod), u]));
  const ufMeta = P ? P.meta.ufs : [];
  const ufBySigla = new Map(ufMeta.map((u) => [u.sigla, u]));
  const munByCode = new Map(
    D ? D.meta.municipios.map((m) => [Number(m.v), m]) : []
  );

  function ufName(sigla) {
    const u = ufBySigla.get(sigla);
    return u ? u.nome : sigla;
  }
  function munName(code) {
    const m = munByCode.get(Number(code));
    return m ? m.nome : String(code);
  }
  function usoName(code) {
    const u = usoByCod.get(Number(code));
    return u ? u.nome : String(code);
  }
  function usoColor(code) {
    const u = usoByCod.get(Number(code));
    return u ? u.cor : "#b3b9bf";
  }

  function diagRows(uf) {
    if (!P) return [];
    return uf === "BR" ? P.diag_br_ano || [] : P.diag_uf_ano[uf] || [];
  }
  function rateIdx() {
    return state.limiar === 3 ? 6 : state.limiar === 5 ? 7 : 8;
  }
  function metricValue(row) {
    if (!row) return null;
    if (state.metric === "rate") return row[rateIdx()];
    if (state.metric === "med") return row[3];
    if (state.metric === "p90") return row[4];
    return row[2];
  }
  function metricLabel() {
    if (state.metric === "rate") return "% pixels com |Δ| ≥ " + state.limiar + " t/ha";
    if (state.metric === "med") return "mediana do Δ (t/ha)";
    if (state.metric === "p90") return "p90 do Δ (t/ha)";
    return "média do Δ (t/ha)";
  }

  // COS médio por classe/ano a partir dos agregados oficiais (DASH_DATA).
  const classCache = new Map();
  function aggregateClassSeries(uf, code) {
    if (!D) return [];
    const key = uf + ":" + code;
    if (classCache.has(key)) return classCache.get(key);
    const ufCode = uf === "BR" ? null : (ufBySigla.get(uf) || {}).v;
    const ci = code === "all" ? -1 : D.meta.usos.findIndex((u) => Number(u.cod) === Number(code));
    const years = D.meta.anos.map(Number);
    const out = years.map((year) => [year, 0, 0]);
    for (const mm of D.meta.municipios) {
      if (ufCode != null && Number(mm.uf) !== Number(ufCode)) continue;
      const m = D.municipios[mm.v];
      if (!m) continue;
      for (let yi = 0; yi < years.length; yi++) {
        if (ci >= 0) {
          out[yi][1] += m.s[yi][ci] || 0;
          out[yi][2] += m.n[yi][ci] || 0;
        } else {
          for (let c = 0; c < m.s[yi].length; c++) {
            out[yi][1] += m.s[yi][c] || 0;
            out[yi][2] += m.n[yi][c] || 0;
          }
        }
      }
    }
    const series = out.map(([year, sum, n]) => [year, n > 0 ? sum / n : null, n]);
    classCache.set(key, series);
    return series;
  }

  /* ------------------------------ guias ------------------------------ */
  const GUIDE_ID = {
    diagnostico: "guideDiagnostico",
    eventos: "guideEventos",
    carbono: "guideCarbono",
    trajetorias: "guideTrajetorias",
    inspetor: "guideInspetor",
  };
  // Cada guia mostra apenas os filtros laterais que realmente usa.
  const FILTERS_BY_GUIDE = {
    diagnostico: ["uf", "classe", "limiar", "metric"],
    eventos: ["uf", "limiar"],
    carbono: [],
    trajetorias: ["uf"],
    inspetor: [],
  };
  const FILTER_ELEMENTS = {
    uf: "#pxFieldUf",
    classe: "#pxFieldClasse",
    limiar: "#pxFieldLimiar",
    metric: "#pxFieldMetric",
  };
  function updateFilterVisibility(name) {
    const show = FILTERS_BY_GUIDE[name] || [];
    Object.entries(FILTER_ELEMENTS).forEach(([key, sel]) => {
      const el = $(sel);
      if (el) el.hidden = !show.includes(key);
    });
    const card = $("#pxFilterCard");
    if (card) card.hidden = show.length === 0;
  }
  function showGuide(name) {
    state.guide = name;
    updateFilterVisibility(name);
    if (name === "inspetor" && API_BASE != null && !apiAvailable) checkApi();
    $$(".guide-list button").forEach((b) => b.classList.toggle("active", b.dataset.guide === name));
    Object.values(GUIDE_ID).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.hidden = id !== GUIDE_ID[name];
    });
    requestAnimationFrame(() => {
      renderGuide(name);
      resizeAll();
    });
  }
  function renderGuide(name) {
    if (!P) return;
    if (name === "diagnostico") {
      renderHeat();
      renderClass();
      renderAnnual();
      renderYearsTable();
    } else if (name === "eventos") {
      renderEventsBar();
      renderEventsTable();
    } else if (name === "carbono") {
      renderTransitions();
    } else if (name === "trajetorias") {
      renderTypology();
      renderSpaghetti();
    } else if (name === "inspetor") {
      renderInspector();
    }
  }

  /* ------------------------------ diagnóstico ------------------------------ */
  function renderHeat() {
    const c = colors();
    const ch = prep("pxHeat");
    if (!ch) return;
    const heatYears = anos.slice(1);
    const siglas = ufMeta.map((u) => u.sigla).sort((a, b) => a.localeCompare(b));
    const yIndex = new Map(siglas.map((s, i) => [s, i]));
    const xIndex = new Map(heatYears.map((y, i) => [y, i]));
    const cells = [];
    const vals = [];
    siglas.forEach((sigla) => {
      const rows = diagRows(sigla);
      rows.forEach((row) => {
        const xi = xIndex.get(Number(row[0]));
        if (xi == null) return;
        const v = metricValue(row);
        if (v == null || !isFinite(v)) return;
        cells.push({ xi, yi: yIndex.get(sigla), v, row, sigla });
        vals.push(v);
      });
    });
    if (!cells.length) {
      empty("pxHeat", "Sem dados de diagnóstico para esta amostra.");
      return;
    }
    const data = cells.map((x) => [x.xi, x.yi, x.v]);
    let vmin = 0;
    let vmax = 0;
    let palette = ["#fff7bc", "#fee391", "#fec44f", "#fe9929", "#ec7014", "#cc4c02", "#662506"];
    if (state.metric === "rate") {
      vmax = Math.max(0.1, Math.max.apply(null, vals));
      vmax = Math.ceil(vmax * 10) / 10;
    } else {
      const maxAbs = Math.max(1, ...vals.map((v) => Math.abs(v)));
      vmin = -maxAbs;
      vmax = maxAbs;
      palette = ["#2166ac", "#67a9cf", "#f7f7f7", "#ef8a62", "#b2182b"];
    }
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, {
          formatter: (p) => {
            const cell = cells[p.dataIndex];
            const row = cell.row;
            const sigla = cell.sigla;
            return (
              "<b>" + esc(sigla) + " — " + ufName(sigla) + "</b><br>" +
              "Ano " + row[0] + "<br>" +
              "Pixels estáveis: <b>" + fmt0(row[1]) + "</b><br>" +
              "Taxa |Δ| ≥ " + state.limiar + ": <b>" + fmtPct(row[rateIdx()]) + "</b><br>" +
              "Mediana Δ: <b>" + fmtSigned(row[3]) + " t/ha</b><br>" +
              "p90 Δ: <b>" + fmtSigned(row[4]) + " t/ha</b>"
            );
          },
        }),
        grid: { left: 44, right: 20, top: 10, bottom: 52 },
        xAxis: Object.assign(
          { type: "category", data: heatYears, splitArea: { show: true } },
          axis(c)
        ),
        yAxis: Object.assign(
          { type: "category", data: siglas, splitArea: { show: true } },
          axis(c),
          { axisLabel: { color: c.text2, fontSize: 9 } }
        ),
        visualMap: {
          show: false,
          min: vmin,
          max: vmax,
          inRange: { color: palette },
        },
        series: [
          {
            type: "heatmap",
            data,
            emphasis: { itemStyle: { borderColor: c.text, borderWidth: 1 } },
          },
        ],
      }),
      true
    );
    $("#pxHeatBadge").textContent = data.length + " células · amostra";
    $("#pxHeatLegend").textContent = metricLabel();
    const ramp = $("#pxHeatRamp");
    if (ramp) ramp.className = "ramp " + (state.metric === "rate" ? "rate" : "div");
    const top = cells.slice().sort((a, b) => b.v - a.v).slice(0, 5);
    const cellValue = (x) =>
      state.metric === "rate" ? fmtPct(x.row[rateIdx()]) : fmtSigned(x.v, 2) + " t/ha";
    $("#pxHeatNote").innerHTML =
      "Pixels estáveis (mesma classe e COS válido nos dois anos), 1986–2025. " +
      "Maiores células: " +
      top.map((x) => "<b>" + esc(x.sigla) + " " + x.row[0] + "</b> (" + cellValue(x) + ")").join(", ") +
      ". A amostra não é o censo nacional.";
  }

  function renderAnnual() {
    const c = colors();
    const ch = prep("pxAnnual");
    if (!ch) return;
    const rows = diagRows(state.uf);
    if (!rows.length) {
      empty("pxAnnual", "Sem dados anuais para esta UF.");
      return;
    }
    const years = rows.map((r) => r[0]);
    const rates = rows.map((r) => r[rateIdx()]);
    const meds = rows.map((r) => r[3]);
    const nAvg = rows.reduce((a, r) => a + r[1], 0) / rows.length;
    const mark2014 = years.includes(2014) ? [{ xAxis: 2014 }] : [];
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, {
          trigger: "axis",
          formatter: (ps) => {
            const r = rows[ps[0].dataIndex];
            return (
              "<b>" + r[0] + "</b><br>" +
              "Pixels estáveis: <b>" + fmt0(r[1]) + "</b><br>" +
              "Taxa |Δ| ≥ " + state.limiar + ": <b>" + fmtPct(r[rateIdx()]) + "</b><br>" +
              "Mediana Δ: <b>" + fmtSigned(r[3]) + " t/ha</b>"
            );
          },
        }),
        legend: { bottom: 0, textStyle: { color: c.text2 } },
        grid: { left: 52, right: 52, top: 32, bottom: 52 },
        xAxis: Object.assign({ type: "category", data: years, boundaryGap: true }, axis(c)),
        yAxis: [
          Object.assign(
            { type: "value", name: "% pixels", nameTextStyle: { color: c.text2 }, nameGap: 10 },
            axis(c)
          ),
          Object.assign(
            { type: "value", name: "Δ t/ha", nameTextStyle: { color: c.text2 }, nameGap: 10 },
            axis(c)
          ),
        ],
        series: [
          {
            name: "Taxa |Δ| ≥ " + state.limiar,
            type: "bar",
            data: rates,
            barMaxWidth: 17,
            itemStyle: { color: "#ec7014", borderRadius: [3, 3, 0, 0] },
            markLine: {
              symbol: "none",
              lineStyle: { color: c.text2, type: "dashed" },
              label: { color: c.text2, formatter: "2014" },
              data: mark2014,
            },
          },
          {
            name: "Mediana Δ",
            type: "line",
            yAxisIndex: 1,
            data: meds,
            showSymbol: false,
            lineStyle: { width: 2, color: c.accent },
            itemStyle: { color: c.accent },
          },
        ],
      }),
      true
    );
    const maxRow = rows.reduce((a, b) => (b[rateIdx()] > a[rateIdx()] ? b : a), rows[0]);
    $("#pxAnnualNote").innerHTML =
      (state.uf === "BR" ? "Brasil (amostra)" : esc(state.uf) + " — " + esc(ufName(state.uf))) +
      " · média de <b>" + fmt0(nAvg) + "</b> pixels estáveis por ano. Maior taxa em <b>" +
      maxRow[0] + "</b> (" + fmtPct(maxRow[rateIdx()]) + "). A linha tracejada marca 2014.";
  }

  function renderYearsTable() {
    const rows = diagRows(state.uf).slice();
    const table = $("#pxYearsTable");
    if (!table) return;
    if (!rows.length) {
      table.innerHTML = '<tbody><tr><td class="muted">Sem dados.</td></tr></tbody>';
      return;
    }
    rows.sort((a, b) => b[rateIdx()] - a[rateIdx()]);
    const head =
      "<thead><tr><th>Ano</th><th class='num'>Pixels estáveis</th>" +
      "<th class='num'>Taxa ≥ " + state.limiar + "</th><th class='num'>Mediana Δ</th>" +
      "<th class='num'>p90 Δ</th><th class='num'>Média Δ</th></tr></thead>";
    const body = rows
      .slice(0, 12)
      .map(
        (r) =>
          "<tr><td><b>" + r[0] + "</b></td>" +
          "<td class='num'>" + fmt0(r[1]) + "</td>" +
          "<td class='num em'>" + fmtPct(r[rateIdx()]) + "</td>" +
          "<td class='num'>" + fmtSigned(r[3]) + "</td>" +
          "<td class='num'>" + fmtSigned(r[4]) + "</td>" +
          "<td class='num'>" + fmtSigned(r[2], 1) + "</td></tr>"
      )
      .join("");
    table.innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  function renderClass() {
    const c = colors();
    const ch = prep("pxClass");
    if (!ch) return;
    const code = state.classe;
    const sel = code === "all" ? null : usoByCod.get(Number(code));
    const series = aggregateClassSeries(state.uf, code);
    if (!series.length) {
      empty("pxClass", "Sem dados agregados para esta classe/UF.");
      return;
    }
    const allSeries = code === "all" ? null : aggregateClassSeries(state.uf, "all");
    const color = sel ? sel.cor : c.accent;
    const data = series.map((r) => r[1]);
    const opt = Object.assign(base(c), {
      tooltip: Object.assign(base(c).tooltip, {
        trigger: "axis",
        valueFormatter: (v) => (v == null ? "—" : fmt2(v) + " t/ha"),
      }),
      legend: { bottom: 0, textStyle: { color: c.text2 } },
      grid: { left: 56, right: 20, top: 20, bottom: 52 },
      xAxis: Object.assign({ type: "category", data: anos, boundaryGap: false }, axis(c)),
      yAxis: Object.assign(
        { type: "value", name: "t/ha", nameGap: 12, nameTextStyle: { color: c.text2 } },
        axis(c)
      ),
      series: [
        {
          name: sel ? sel.nome : "Todas as classes",
          type: "line",
          data,
          showSymbol: false,
          connectNulls: false,
          lineStyle: { width: 2.4, color },
          itemStyle: { color },
        },
      ],
    });
    if (allSeries) {
      opt.series.push({
        name: "Todas as classes",
        type: "line",
        data: allSeries.map((r) => r[1]),
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 1.4, type: "dashed", color: c.muted },
        itemStyle: { color: c.muted },
      });
    }
    ch.setOption(opt, true);
    const ufLabel = state.uf === "BR" ? "Brasil" : state.uf + " — " + ufName(state.uf);
    $("#pxClassNote").innerHTML =
      "Agregado oficial (s/n dos municípios) — <b>" + esc(ufLabel) + "</b>. " +
      "Mistura composição: não é o Δ de pixels estáveis.";
  }

  /* ------------------------------ eventos ------------------------------ */
  let lastFilteredEvents = [];
  function filteredEvents() {
    return (P.eventos || [])
      .filter((e) => state.uf === "BR" || e.uf === state.uf)
      .filter((e) => Math.abs(e.delta) >= state.limiar)
      .filter((e) =>
        state.use === "todos" ? true : state.use === "com" ? e.mudou_uso : !e.mudou_uso
      )
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  }
  function renderEventsBar() {
    const c = colors();
    const ch = prep("pxEventsBar");
    if (!ch) return;
    const evs = filteredEvents();
    lastFilteredEvents = evs;
    if (!evs.length) {
      empty("pxEventsBar", "Nenhum evento com os filtros atuais.");
      return;
    }
    const years = anos.slice(1);
    const com = new Array(years.length).fill(0);
    const sem = new Array(years.length).fill(0);
    const yi = new Map(years.map((y, i) => [y, i]));
    evs.forEach((e) => {
      const i = yi.get(Number(e.ano));
      if (i == null) return;
      if (e.mudou_uso) com[i]++;
      else sem[i]++;
    });
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, { trigger: "axis", axisPointer: { type: "shadow" } }),
        legend: { bottom: 0, textStyle: { color: c.text2 } },
        grid: { left: 44, right: 18, top: 24, bottom: 52 },
        xAxis: Object.assign({ type: "category", data: years }, axis(c)),
        yAxis: Object.assign({ type: "value", name: "eventos", nameTextStyle: { color: c.text2 } }, axis(c)),
        series: [
          { name: "Com mudança de uso", type: "bar", stack: "ev", data: com, itemStyle: { color: "#cc4c02" }, barMaxWidth: 15 },
          { name: "Sem mudança de uso", type: "bar", stack: "ev", data: sem, itemStyle: { color: "#2166ac" }, barMaxWidth: 15 },
        ],
      }),
      true
    );
  }
  function renderEventsTable() {
    const table = $("#pxEventsTable");
    if (!table) return;
    const evs = lastFilteredEvents.length ? lastFilteredEvents : filteredEvents();
    lastFilteredEvents = evs;
    if (!evs.length) {
      table.innerHTML = '<tbody><tr><td class="muted">Nenhum evento com os filtros atuais.</td></tr></tbody>';
      return;
    }
    const head =
      "<thead><tr><th>UF</th><th>Município</th><th>Ano</th><th>Transição</th>" +
      "<th class='num'>ΔCOS</th><th>Uso</th></tr></thead>";
    const body = evs
      .slice(0, 40)
      .map(
        (e, i) =>
          "<tr data-index='" + i + "'>" +
          "<td><b>" + esc(e.uf) + "</b></td>" +
          "<td>" + esc(munName(e.mun)) + "</td>" +
          "<td>" + e.ano + "</td>" +
          "<td>" + esc(usoName(e.de)) + " → " + esc(usoName(e.para)) + "</td>" +
          "<td class='num " + (e.delta >= 0 ? "up" : "down") + "'>" + fmtSigned(e.delta) + "</td>" +
          "<td>" + (e.mudou_uso ? "com" : "sem") + "</td></tr>"
      )
      .join("");
    table.innerHTML = head + "<tbody>" + body + "</tbody>";
  }
  function openEvent(e) {
    if (!e) return;
    state.event = e;
    state.apiPixel = null;
    state.apiBuffers = null;
    state.buffers = null;
    if (e.ano) {
      state.bufferYear = Number(e.ano);
      const y = $("#pxBufferYear");
      if (y) y.value = String(state.bufferYear);
    }
    const idx = (P.eventos || []).indexOf(e);
    const pick = $("#pxEventPick");
    if (pick && idx >= 0) pick.value = String(idx);
    showGuide("inspetor");
  }

  /* ------------------------------ carbono × uso ------------------------------ */
  function renderTransitions() {
    const c = colors();
    const ch = prep("pxTransitions");
    if (!ch) return;
    const rows = (P.transicoes || [])
      .filter((r) => r[0] === state.periodo && r[5] >= 5)
      .sort((a, b) => b[5] - a[5])
      .slice(0, 18);
    if (!rows.length) {
      empty("pxTransitions", "Sem transições para este período.");
      return;
    }
    const labels = rows.map((r) => r[3] + " → " + r[4]);
    const vals = rows.map((r) => r[8]);
    const ns = rows.map((r) => r[5]);
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          formatter: (ps) => {
            const r = rows[ps[0].dataIndex];
            return (
              "<b>" + esc(r[3]) + " → " + esc(r[4]) + "</b><br>" +
              "Pixels convertidos: <b>" + fmt0(r[5]) + "</b><br>" +
              "COS antes: <b>" + fmt2(r[6]) + " t/ha</b><br>" +
              "COS depois: <b>" + fmt2(r[7]) + " t/ha</b><br>" +
              "ΔCOS: <b>" + fmtSigned(r[8], 2) + " t/ha</b>"
            );
          },
        }),
        grid: { left: 250, right: 40, top: 12, bottom: 38 },
        xAxis: Object.assign({ type: "value", name: "ΔCOS (t/ha)", nameTextStyle: { color: c.text2 } }, axis(c)),
        yAxis: Object.assign(
          { type: "category", inverse: true, data: labels },
          axis(c),
          { axisLabel: { color: c.text2, fontSize: 9.5, width: 235, overflow: "truncate" } }
        ),
        series: [
          {
            type: "bar",
            data: vals.map((v, i) => ({
              value: v,
              n: ns[i],
              itemStyle: { color: v >= 0 ? "#cc4c02" : "#2166ac" },
            })),
            barMaxWidth: 15,
            label: {
              show: true,
              position: "right",
              color: c.text2,
              fontSize: 9,
              formatter: (p) => (p.value > 0 ? "+" : "") + fmt1(p.value),
            },
          },
        ],
      }),
      true
    );
    const table = $("#pxTransTable");
    if (table) {
      const head =
        "<thead><tr><th>De</th><th>Para</th><th class='num'>Pixels</th>" +
        "<th class='num'>COS antes</th><th class='num'>COS depois</th><th class='num'>ΔCOS</th></tr></thead>";
      const body = rows
        .slice(0, 30)
        .map(
          (r) =>
            "<tr><td>" + esc(r[3]) + "</td><td>" + esc(r[4]) + "</td>" +
            "<td class='num'>" + fmt0(r[5]) + "</td>" +
            "<td class='num'>" + fmt2(r[6]) + "</td>" +
            "<td class='num'>" + fmt2(r[7]) + "</td>" +
            "<td class='num " + (r[8] >= 0 ? "up" : "down") + "'>" + fmtSigned(r[8], 2) + "</td></tr>"
        )
        .join("");
      table.innerHTML = head + "<tbody>" + body + "</tbody>";
    }
  }

  /* ------------------------------ trajetórias ------------------------------ */
  const TIPOS = ["estável", "conversão única", "regeneração", "múltiplas conversões", "oscilação", "insuficiente"];
  function renderTypology() {
    const c = colors();
    const ch = prep("pxTypo");
    if (!ch) return;
    const counts =
      state.uf === "BR"
        ? (P.tipologia && P.tipologia.BR) || {}
        : (P.tipologia && P.tipologia.ufs && P.tipologia.ufs[state.uf]) || {};
    const data = TIPOS.map((t) => Number(counts[t] || 0));
    const total = data.reduce((a, b) => a + b, 0);
    if (!total) {
      empty("pxTypo", "Sem séries amostradas para esta UF.");
      return;
    }
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          formatter: (ps) => {
            const i = ps[0].dataIndex;
            return "<b>" + esc(TIPOS[i]) + "</b><br>" + fmt0(data[i]) + " séries (" + fmtPct((100 * data[i]) / total) + ")";
          },
        }),
        grid: { left: 150, right: 40, top: 12, bottom: 30 },
        xAxis: Object.assign({ type: "value", name: "séries", nameTextStyle: { color: c.text2 } }, axis(c)),
        yAxis: Object.assign(
          { type: "category", inverse: true, data: TIPOS },
          axis(c),
          { axisLabel: { color: c.text2, fontSize: 10 } }
        ),
        series: [
          {
            type: "bar",
            data: data.map((v, i) => ({
              value: v,
              itemStyle: {
                color: ["#00b894", "#257de0", "#6a4ce2", "#f47230", "#d03535", "#8a949e"][i],
              },
            })),
            barMaxWidth: 17,
            label: { show: true, position: "right", color: c.text2, fontSize: 9, formatter: (p) => fmt0(p.value) },
          },
        ],
      }),
      true
    );
    $("#pxTypoNote").innerHTML =
      fmt0(total) + " séries amostradas em <b>" + (state.uf === "BR" ? "Brasil" : esc(state.uf)) +
      "</b>. Amostra não ponderada; use como ilustração.";
  }

  function median(values) {
    const v = values.filter((x) => x != null && isFinite(x) && x > 0).sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }
  function renderSpaghetti() {
    const c = colors();
    const ch = prep("pxSpaghetti");
    if (!ch) return;
    let samples = (P.amostra || []).filter((s) => state.uf === "BR" || s.uf === state.uf);
    if (samples.length > 80) {
      const step = samples.length / 80;
      samples = Array.from({ length: 80 }, (_, i) => samples[Math.floor(i * step)]);
    }
    if (!samples.length) {
      empty("pxSpaghetti", "Sem séries amostradas para esta UF.");
      return;
    }
    const series = samples.map((s) => ({
      type: "line",
      data: s.cos.map((v) => (v > 0 ? v : null)),
      showSymbol: false,
      connectNulls: false,
      silent: true,
      lineStyle: { width: 1, opacity: 0.18, color: c.text2 },
      itemStyle: { color: c.text2 },
    }));
    const med = anos.map((_, yi) => median(samples.map((s) => s.cos[yi])));
    series.push({
      name: "Mediana",
      type: "line",
      data: med,
      showSymbol: false,
      connectNulls: false,
      lineStyle: { width: 3, color: c.accent },
      itemStyle: { color: c.accent },
      z: 10,
    });
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, {
          trigger: "axis",
          formatter: (ps) => {
            const i = ps[0].dataIndex;
            const vals = samples.map((s) => s.cos[i]).filter((v) => v > 0);
            return (
              "<b>" + anos[i] + "</b><br>" +
              "Mediana: <b>" + (med[i] == null ? "—" : fmt2(med[i]) + " t/ha") + "</b><br>" +
              "Séries com COS: <b>" + vals.length + "</b>"
            );
          },
        }),
        grid: { left: 56, right: 20, top: 18, bottom: 38 },
        xAxis: Object.assign({ type: "category", data: anos, boundaryGap: false }, axis(c)),
        yAxis: Object.assign(
          { type: "value", name: "COS (t/ha)", nameGap: 12, scale: true, nameTextStyle: { color: c.text2 } },
          axis(c)
        ),
        series,
      }),
      true
    );
  }

  /* ------------------------------ mapa e API ------------------------------ */
  function setApiStatus(ok, text) {
    const el = $("#pxApiStatus");
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("px-api-ok", ok === true);
    el.classList.toggle("px-api-off", ok === false);
  }

  async function checkApi() {
    if (API_BASE == null) {
      setApiStatus(false, "API local: indisponível nesta versão");
      return;
    }
    setApiStatus(null, "API local: verificando…");
    try {
      const r = await fetch(API_BASE + "/api/health", { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json();
      apiAvailable = !!d.ok;
      setApiStatus(apiAvailable, apiAvailable ? "API local: conectada" : "API local: não encontrada");
      if (apiAvailable && state.tab === "pixels" && state.guide === "inspetor") {
        const src = currentSource();
        if (src) fetchBuffers(src, state.bufferYear, state.bufferRadius);
      }
    } catch (e) {
      apiAvailable = false;
      setApiStatus(false, "API local: não encontrada");
    }
  }

  function ensureMap() {
    const el = $("#pxMap");
    if (!el) return false;
    if (!window.L) {
      el.innerHTML = '<div class="px-empty">Leaflet não carregou.</div>';
      return false;
    }
    if (pxMap) {
      setTimeout(() => pxMap.invalidateSize(), 80);
      return true;
    }
    pxMap = L.map(el, { zoomControl: true, attributionControl: true, zoomSnap: 0.25 }).setView([-15, -50], 4);
    const sat = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { attribution: "© Esri, Maxar, Earthstar Geographics", maxZoom: 18 }
    );
    const light = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      { attribution: "© Esri, HERE, Garmin, © OpenStreetMap contributors", maxZoom: 16 }
    );
    const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap",
      subdomains: "abc",
      maxZoom: 19,
    });
    sat.addTo(pxMap);
    L.control.layers({ "Satélite": sat, "Mapa claro": light, "OpenStreetMap": osm }, null, {
      position: "topright",
      collapsed: true,
    }).addTo(pxMap);
    L.control.scale({ imperial: false, position: "bottomleft" }).addTo(pxMap);
    pxMap.on("click", (ev) => selectFromMap(ev.latlng.lng, ev.latlng.lat));
    setTimeout(() => pxMap.invalidateSize(), 80);
    return true;
  }

  function updateMap(src) {
    if (!ensureMap() || !src) return;
    if (src.lon != null && src.lat != null) {
      const lat = Number(src.lat);
      const lon = Number(src.lon);
      if (isFinite(lat) && isFinite(lon)) {
        pxMap.setView([lat, lon], Math.max(pxMap.getZoom(), 15));
        if (pxMarker) pxMap.removeLayer(pxMarker);
        pxMarker = L.circleMarker([lat, lon], {
          radius: 6,
          color: "#ffffff",
          weight: 2,
          fillColor: colors().accent,
          fillOpacity: 1,
        }).addTo(pxMap);
        const d = 0.000135;
        if (pxRect) pxMap.removeLayer(pxRect);
        pxRect = L.rectangle(
          [[lat - d, lon - d], [lat + d, lon + d]],
          { color: "#ffffff", weight: 1, fill: false, dashArray: "2,2" }
        ).addTo(pxMap);
      }
    }
    setTimeout(() => pxMap.invalidateSize(), 80);
  }

  function clearBuffers() {
    if (useOverlay && pxMap && pxMap.hasLayer(useOverlay)) pxMap.removeLayer(useOverlay);
    if (cosOverlay && pxMap && pxMap.hasLayer(cosOverlay)) pxMap.removeLayer(cosOverlay);
    useOverlay = null;
    cosOverlay = null;
  }

  function bufferCanvas(buf, paint) {
    if (!buf || !buf.length || !buf[0] || !buf[0].length) return null;
    const h = buf.length;
    const w = buf[0].length;
    const scale = 8;
    const canvas = document.createElement("canvas");
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const color = paint(buf[r][c]);
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(c * scale, r * scale, scale, scale);
      }
    }
    return canvas.toDataURL("image/png");
  }

  const COS_STOPS = [
    [255, 255, 229], [255, 247, 188], [254, 227, 145], [254, 196, 79],
    [254, 153, 41], [236, 112, 20], [204, 76, 2], [153, 52, 4], [102, 37, 6],
  ];
  function cosColor(v, min, max) {
    if (v == null || !isFinite(v) || v <= 0) return null;
    const t = Math.max(0, Math.min(1, (v - min) / (max > min ? max - min : 1)));
    const p = t * (COS_STOPS.length - 1);
    const i = Math.min(COS_STOPS.length - 2, Math.floor(p));
    const f = p - i;
    const a = COS_STOPS[i];
    const b = COS_STOPS[i + 1];
    return "rgb(" + Math.round(a[0] + (b[0] - a[0]) * f) + "," +
      Math.round(a[1] + (b[1] - a[1]) * f) + "," +
      Math.round(a[2] + (b[2] - a[2]) * f) + ")";
  }

  function drawBuffers(data) {
    state.buffers = data;
    clearBuffers();
    if (!pxMap || !data) return;
    const showUse = $("#pxShowUse") ? $("#pxShowUse").checked : true;
    const showCos = $("#pxShowCos") ? $("#pxShowCos").checked : true;
    if (showUse && data.use_buffer && data.use_buffer.length && data.use_bounds) {
      const url = bufferCanvas(data.use_buffer, (code) => (Number(code) > 0 ? usoColor(code) : null));
      if (url) {
        const b = data.use_bounds;
        useOverlay = L.imageOverlay(url, [[b[1], b[0]], [b[3], b[2]]], {
          opacity: 0.78,
          interactive: false,
        }).addTo(pxMap);
      }
    }
    if (showCos && data.cos_buffer && data.cos_buffer.length && data.cos_bounds) {
      let min = Infinity;
      let max = -Infinity;
      data.cos_buffer.forEach((row) =>
        row.forEach((v) => {
          if (v > 0) {
            if (v < min) min = v;
            if (v > max) max = v;
          }
        })
      );
      if (isFinite(min) && isFinite(max)) {
        const url = bufferCanvas(data.cos_buffer, (v) => cosColor(v, min, max));
        if (url) {
          const b = data.cos_bounds;
          cosOverlay = L.imageOverlay(url, [[b[1], b[0]], [b[3], b[2]]], {
            opacity: 0.82,
            interactive: false,
          }).addTo(pxMap);
        }
      }
    }
  }

  async function fetchBuffers(src, year, radius) {
    if (!apiAvailable || !src || src.lon == null || src.lat == null) {
      clearBuffers();
      state.buffers = null;
      return;
    }
    const token = ++bufferSeq;
    const uf = src.uf && src.uf !== "BR" ? src.uf : "";
    const url =
      API_BASE + "/api/pixel?lon=" + encodeURIComponent(src.lon) +
      "&lat=" + encodeURIComponent(src.lat) +
      "&year=" + encodeURIComponent(year) +
      "&radius=" + encodeURIComponent(radius) +
      "&uf=" + encodeURIComponent(uf);
    try {
      const r = await fetch(url, { cache: "no-store" });
      const d = await r.json();
      if (token !== bufferSeq) return;
      if (!d.ok) throw new Error(d.error || "erro ao ler buffers");
      setApiStatus(true, "API local: conectada");
      drawBuffers(d);
    } catch (e) {
      if (token !== bufferSeq) return;
      clearBuffers();
      state.buffers = null;
      console.warn("buffers:", e);
    }
  }

  async function selectFromMap(lon, lat) {
    if (!apiAvailable && API_BASE != null) await checkApi();
    if (!apiAvailable) {
      setApiStatus(false, "API local: não encontrada");
      $("#pxInspectorSub").textContent =
        "Inicie scripts/pixel_server.py e abra http://127.0.0.1:8766/ para selecionar pixels no mapa.";
      return;
    }
    const hint = state.event && state.event.uf
      ? state.event.uf
      : state.uf !== "BR"
      ? state.uf
      : "";
    setApiStatus(true, "API local: buscando pixel…");
    const url =
      API_BASE + "/api/pixel?lon=" + encodeURIComponent(lon) +
      "&lat=" + encodeURIComponent(lat) +
      "&year=" + encodeURIComponent(state.bufferYear) +
      "&radius=" + encodeURIComponent(state.bufferRadius) +
      "&uf=" + encodeURIComponent(hint);
    try {
      const r = await fetch(url, { cache: "no-store" });
      const d = await r.json();
      if (!d.ok) throw new Error(d.error || "pixel não encontrado");
      d.ano = d.year;
      state.apiPixel = d;
      state.apiBuffers = d;
      state.event = null;
      state.bufferYear = Number(d.year);
      state.bufferRadius = Number(d.radius);
      const pick = $("#pxEventPick");
      if (pick) pick.value = "";
      const y = $("#pxBufferYear");
      if (y) y.value = String(state.bufferYear);
      const rad = $("#pxRadius");
      if (rad) rad.value = String(state.bufferRadius);
      setApiStatus(true, "API local: conectada");
      renderInspector();
    } catch (e) {
      setApiStatus(true, "API local: conectada");
      $("#pxInspectorSub").textContent = "Não foi possível selecionar: " + (e.message || e);
    }
  }

  function currentSource() {
    return state.apiPixel || state.event || (P.eventos && P.eventos[0]) || null;
  }

  function buildBufferControls() {
    const y = $("#pxBufferYear");
    if (y) {
      if (!anos.includes(state.bufferYear)) state.bufferYear = anos[anos.length - 1];
      y.innerHTML = anos
        .slice()
        .reverse()
        .map((a) => "<option value='" + a + "'>" + a + "</option>")
        .join("");
      y.value = String(state.bufferYear);
      y.addEventListener("change", (e) => {
        state.bufferYear = Number(e.target.value);
        state.apiBuffers = null;
        const src = currentSource();
        if (state.apiPixel) renderInspector();
        else if (src) fetchBuffers(src, state.bufferYear, state.bufferRadius);
      });
    }
    const rad = $("#pxRadius");
    if (rad) {
      rad.value = String(state.bufferRadius);
      rad.addEventListener("change", (e) => {
        state.bufferRadius = Number(e.target.value);
        state.apiBuffers = null;
        const src = currentSource();
        if (state.apiPixel) renderInspector();
        else if (src) fetchBuffers(src, state.bufferYear, state.bufferRadius);
      });
    }
    ["pxShowUse", "pxShowCos"].forEach((id) => {
      const cb = $("#" + id);
      if (cb) cb.addEventListener("change", () => {
        if (state.buffers) drawBuffers(state.buffers);
      });
    });
  }

  /* ------------------------------ inspetor ------------------------------ */
  function buildEventPick() {
    const pick = $("#pxEventPick");
    if (!pick) return;
    pick.innerHTML =
      "<option value=''>Seleção no mapa</option>" +
      (P.eventos || [])
        .map(
          (e, i) =>
            "<option value='" + i + "'>" + esc(e.uf) + " " + e.ano + " · " +
            esc(usoName(e.de)) + " → " + esc(usoName(e.para)) +
            " · Δ " + fmtSigned(e.delta) + "</option>"
        )
        .join("");
    if (state.apiPixel) pick.value = "";
    else if (state.event) {
      const idx = (P.eventos || []).indexOf(state.event);
      if (idx >= 0) pick.value = String(idx);
    }
  }
  function renderInspector() {
    if (!P) {
      empty("pxInspectorChart", "pixel_data.js não encontrado.");
      return;
    }
    const src = currentSource();
    if (!src) {
      empty("pxInspectorChart", "Nenhum pixel ou evento disponível.");
      return;
    }
    const isApi = !!state.apiPixel;
    const e = src;
    const c = colors();
    const ch = prep("pxInspectorChart");
    if (!ch) return;
    const data = anos.map((year, i) => (e.cos[i] > 0 ? e.cos[i] : null));
    const markYear = isApi ? state.bufferYear : e.ano;
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, {
          trigger: "axis",
          formatter: (ps) => {
            const i = ps[0].dataIndex;
            return (
              "<b>" + anos[i] + "</b><br>" +
              "COS: <b>" + (e.cos[i] > 0 ? fmt2(e.cos[i]) + " t/ha" : "sem dado") + "</b><br>" +
              "Uso: <b>" + esc(usoName(e.use[i])) + "</b>"
            );
          },
        }),
        grid: { left: 56, right: 24, top: 28, bottom: 40 },
        xAxis: Object.assign({ type: "category", data: anos, boundaryGap: false }, axis(c)),
        yAxis: Object.assign(
          { type: "value", name: "COS (t/ha)", nameGap: 12, scale: true, nameTextStyle: { color: c.text2 } },
          axis(c)
        ),
        series: [
          {
            type: "line",
            data,
            showSymbol: true,
            symbolSize: 3,
            connectNulls: false,
            lineStyle: { width: 2, color: c.accent },
            itemStyle: { color: c.accent },
            areaStyle: { opacity: 0.08, color: c.accent },
            markLine: {
              symbol: "none",
              lineStyle: { color: c.text2, type: "dashed" },
              label: { color: c.text2, formatter: isApi ? "ano" : "evento" },
              data: [{ xAxis: markYear }],
            },
          },
        ],
      }),
      true
    );

    if (isApi) {
      const yi = anos.indexOf(Number(markYear));
      const cosv = yi >= 0 ? e.cos[yi] : null;
      const usev = yi >= 0 ? e.use[yi] : null;
      $("#pxInspectorTitle").textContent =
        "Pixel selecionado — " + e.uf + " · " + munName(e.mun);
      $("#pxInspectorSub").innerHTML =
        "Clique no mapa para trocar · <b>" + Number(e.lon).toFixed(5) + "</b>, <b>" +
        Number(e.lat).toFixed(5) + "</b> · COS " +
        (cosv > 0 ? "<b>" + fmt2(cosv) + " t/ha</b>" : "sem dado") +
        " em " + markYear + " · " + esc(usoName(usev));
    } else {
      $("#pxInspectorTitle").textContent = "Série do pixel — " + e.uf + " · " + munName(e.mun);
      $("#pxInspectorSub").innerHTML =
        "Evento em <b>" + e.ano + "</b>: COS " + fmt2(e.cos_antes) + " → " + fmt2(e.cos_depois) +
        " t/ha (Δ <b>" + fmtSigned(e.delta) + "</b>) · " +
        esc(usoName(e.de)) + " → " + esc(usoName(e.para)) +
        " · " + (e.mudou_uso ? "com" : "sem") + " mudança de uso";
    }

    const pick = $("#pxEventPick");
    if (pick) {
      if (isApi) pick.value = "";
      else {
        const idx = (P.eventos || []).indexOf(e);
        if (idx >= 0) pick.value = String(idx);
      }
    }

    renderUseStrip(e);
    updateMap(e);
    if (isApi && state.apiBuffers) drawBuffers(state.apiBuffers);
    else if (apiAvailable) fetchBuffers(e, state.bufferYear, state.bufferRadius);
    else clearBuffers();

    const key = isApi
      ? "Coordenadas <b>" + Number(e.lon).toFixed(5) + ", " + Number(e.lat).toFixed(5) +
        "</b> · tile " + esc(e.tile) + " / linha " + fmt0(e.row)
      : "Chave: <b>" + esc(e.uf) + " / " + esc(e.tile) + " / linha " + fmt0(e.row) + "</b>";
    const bufInfo = apiAvailable
      ? " · buffer de " + state.bufferYear + ", raio " + state.bufferRadius +
        " px · uso nas cores C11; COS em amarelo→marrom (0 transparente)"
      : " · API local não conectada: mapa/satélite disponíveis; buffers e clique exigem scripts/pixel_server.py";
    $("#pxInspectorNote").innerHTML =
      key + ". COS = 0 é tratado como ausente. A faixa mostra a classe C11 de cada ano." + bufInfo;
  }
  function renderUseStrip(e) {
    const strip = $("#pxUseStrip");
    const legend = $("#pxUseLegend");
    if (!strip) return;
    const segs = [];
    for (let i = 0; i < e.use.length; i++) {
      if (!segs.length || segs[segs.length - 1].cod !== e.use[i]) {
        segs.push({ cod: e.use[i], start: anos[i], end: anos[i], len: 1 });
      } else {
        segs[segs.length - 1].end = anos[i];
        segs[segs.length - 1].len++;
      }
    }
    strip.innerHTML = segs
      .map(
        (s) =>
          "<div class='seg' style='flex-grow:" + s.len + ";background:" + usoColor(s.cod) + "'" +
          " title='" + s.start + "–" + s.end + ": " + esc(usoName(s.cod)) + "'></div>"
      )
      .join("");
    if (legend) {
      const seen = new Set();
      legend.innerHTML = segs
        .filter((s) => {
          if (seen.has(s.cod)) return false;
          seen.add(s.cod);
          return true;
        })
        .map(
          (s) =>
            "<span><i style='background:" + usoColor(s.cod) + "'></i>" +
            esc(usoName(s.cod)) + "</span>"
        )
        .join("");
    }
  }

  /* ------------------------------ selects e eventos ------------------------------ */
  function buildSelects() {
    const ufSel = $("#pxUf");
    if (ufSel) {
      ufSel.innerHTML =
        "<option value='BR'>Brasil (amostra)</option>" +
        ufMeta
          .slice()
          .sort((a, b) => a.sigla.localeCompare(b.sigla))
          .map((u) => "<option value='" + esc(u.sigla) + "'>" + esc(u.sigla) + " — " + esc(u.nome) + "</option>")
          .join("");
      ufSel.value = state.uf;
    }
    const clSel = $("#pxClasse");
    if (clSel) {
      const opts = classes
        .slice()
        .sort((a, b) => Number(a.cod) - Number(b.cod))
        .map((u) => "<option value='" + u.cod + "'>" + esc(u.cod) + " — " + esc(u.nome) + "</option>")
        .join("");
      clSel.innerHTML = "<option value='all'>Todas as classes</option>" + opts;
      if (!classes.some((u) => String(u.cod) === state.classe)) state.classe = "15";
      if (!classes.some((u) => String(u.cod) === state.classe)) state.classe = "all";
      clSel.value = state.classe;
    }
    const perSel = $("#pxPeriodo");
    if (perSel) {
      const periods = Array.from(new Set((P.transicoes || []).map((r) => r[0])));
      const order = ["1985-2025", "2005-2025", "1985-1995", "1995-2005", "2005-2015", "2015-2025"];
      periods.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
      perSel.innerHTML = periods.map((p) => "<option value='" + esc(p) + "'>" + esc(p) + "</option>").join("");
      if (periods.length && !periods.includes(state.periodo)) state.periodo = periods[0];
      perSel.value = state.periodo;
    }
    buildEventPick();
  }

  function updateSampleInfo() {
    const tiles = (P.meta.tiles || []).length;
    const rows = (P.meta.tiles || []).reduce((a, t) => a + (t.rows || 0), 0);
    const pct = (100 * rows) / 9779062518;
    const events = (P.eventos || []).length;
    const samples = (P.amostra || []).length;
    $("#pxKPixels").textContent = compact(rows);
    $("#pxKTiles").textContent = fmt0(tiles);
    $("#pxKEvents").textContent = fmt0(events);
    $("#pxKSamples").textContent = fmt0(samples);
    $("#pxBadgeTiles").textContent = tiles + " tiles · " + (P.meta.tiles_por_uf || 1) + " por UF";
    $("#pxBadgeRows").textContent = fmt1(pct) + "% do país";
    $("#pxSampleInfo").innerHTML =
      "<b>" + fmt0(tiles) + "</b> tiles, <b>" + compact(rows) + "</b> pixels (" +
      fmt1(pct) + "% dos 9,78 bi).<br>" +
      "<b>" + fmt0(events) + "</b> eventos no ranking e <b>" + fmt0(samples) + "</b> séries amostradas.<br>" +
      "Gerado em " + esc((P.meta.gerado_em || "").slice(0, 10)) + ".";
  }

  function switchTab(tab) {
    state.tab = tab;
    const ov = $("#overviewApp");
    const px = $("#pixelApp");
    if (ov) ov.hidden = tab !== "overview";
    if (px) px.hidden = tab !== "pixels";
    document.body.classList.toggle("pixels", tab === "pixels");
    $$(".tab-btn").forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (tab === "pixels") {
      if (location.hash !== "#pixels") history.replaceState(null, "", "#pixels");
      requestAnimationFrame(() => {
        showGuide(state.guide);
      });
    } else {
      if (location.hash === "#pixels") history.replaceState(null, "", location.pathname + location.search);
      requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    }
  }

  function init() {
    if (!P) {
      const note = $("#pxSampleInfo");
      if (note) note.textContent = "pixel_data.js não encontrado. Rode scripts/pixel_amostra.py.";
      $$(".tab-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
      return;
    }
    buildSelects();
    buildBufferControls();
    updateSampleInfo();
    checkApi();

    $$(".tab-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
    $$(".nav-link").forEach((a) => a.addEventListener("click", () => switchTab("overview")));
    $$(".guide-list button").forEach((b) => b.addEventListener("click", () => showGuide(b.dataset.guide)));

    const ufSel = $("#pxUf");
    if (ufSel)
      ufSel.addEventListener("change", (e) => {
        state.uf = e.target.value;
        if (state.tab === "pixels") showGuide(state.guide);
      });
    const clSel = $("#pxClasse");
    if (clSel)
      clSel.addEventListener("change", (e) => {
        state.classe = e.target.value;
        if (state.guide === "diagnostico") renderClass();
      });
    const lim = $("#pxLimiar");
    if (lim)
      lim.addEventListener("change", (e) => {
        state.limiar = Number(e.target.value);
        if (state.guide === "diagnostico") {
          renderHeat();
          renderAnnual();
          renderYearsTable();
        } else if (state.guide === "eventos") {
          renderEventsBar();
          renderEventsTable();
        }
      });
    const met = $("#pxMetric");
    if (met)
      met.addEventListener("change", (e) => {
        state.metric = e.target.value;
        if (state.guide === "diagnostico") renderHeat();
      });
    const use = $("#pxUse");
    if (use)
      use.addEventListener("change", (e) => {
        state.use = e.target.value;
        if (state.guide === "eventos") {
          renderEventsBar();
          renderEventsTable();
        }
      });
    const per = $("#pxPeriodo");
    if (per)
      per.addEventListener("change", (e) => {
        state.periodo = e.target.value;
        if (state.guide === "carbono") renderTransitions();
      });
    const pick = $("#pxEventPick");
    if (pick)
      pick.addEventListener("change", (e) => {
        const val = e.target.value;
        if (val === "") {
          if (state.apiPixel) renderInspector();
          return;
        }
        const ev = (P.eventos || [])[Number(val)] || null;
        state.event = ev;
        state.apiPixel = null;
        state.apiBuffers = null;
        state.buffers = null;
        if (ev && ev.ano) {
          state.bufferYear = Number(ev.ano);
          const y = $("#pxBufferYear");
          if (y) y.value = String(state.bufferYear);
        }
        renderInspector();
      });

    const evTable = $("#pxEventsTable");
    if (evTable)
      evTable.addEventListener("click", (e) => {
        const tr = e.target.closest("tr[data-index]");
        if (!tr) return;
        const item = lastFilteredEvents[Number(tr.dataset.index)];
        if (item) openEvent(item);
      });

    window.addEventListener("resize", resizeAll);
    new MutationObserver(() => {
      if (state.tab === "pixels") {
        renderGuide(state.guide);
        setTimeout(resizeAll, 30);
      }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    if (location.hash === "#pixels") switchTab("pixels");
    else switchTab("overview");
  }

  init();
})();
