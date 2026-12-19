/* Aba "Pontos de treinamento" — usa window.TRAINING_DATA + window.PIXEL_DATA */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const TD = window.TRAINING_DATA;
  const P = window.PIXEL_DATA;
  if (!TD || !P) return;

  const pontos = TD.pontos || [];
  const classes = P.meta.classes || [];
  const classByCod = new Map(classes.map((c) => [Number(c.cod), c]));
  const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
  const fmt0 = (v) => (v == null || !isFinite(v) ? "—" : nf0.format(v));
  const fmt1 = (v) => (v == null || !isFinite(v) ? "—" : nf1.format(v));
  const fmt2 = (v) => (v == null || !isFinite(v) ? "—" : nf2.format(v));
  const usoName = (cod) => {
    const c = classByCod.get(Number(cod));
    return c ? c.nome : "Sem classe";
  };
  const usoColor = (cod) => {
    const c = classByCod.get(Number(cod));
    return c ? c.cor : "#b3b9bf";
  };
  const MATRIX_LABELS = {
    clay_000_030cm: "Argila 0–30 cm",
    sand_000_030cm: "Areia 0–30 cm",
    silt_000_030cm: "Silte 0–30 cm",
    elevation: "Elevação",
    slope: "Declividade",
    cti: "CTI",
    spi: "SPI",
    eastness: "Eastness",
    northness: "Northness",
    mb_ndvi_median_decay: "NDVI decaimento",
    mb_evi2_median_decay: "EVI2 decaimento",
    formacaoFlorestal: "Formação Florestal",
    formacaoSavanica: "Formação Savânica",
    formacaoCampestre: "Formação Campestre",
    campoAlagadoAreaPantanosa: "Campo Alagado/Área Pantanosa",
    restingas: "Restingas",
    afloramento: "Afloramento",
    vegNatural: "Vegetação natural",
    lavouras: "Lavouras",
    pastagem: "Pastagem",
    silvicultura: "Silvicultura",
    mosaicoDeUsos: "Mosaico de usos",
    agropecuaria: "Agropecuária",
    areia: "Areia",
    Blacksoil_Prob_Corrigida: "Blacksoil (prob.)",
    YEAR_OFFSET: "YEAR_OFFSET",
    IFN_FLAG: "IFN_FLAG",
    PSEUDOROCK_FLAG: "PSEUDOROCK_FLAG",
    PSEUDOSAND_FLAG: "PSEUDOSAND_FLAG",
  };

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const state = {
    classe: "all",
    ano: "all",
    outliers: false,
    color: "cos",
    base: "sat",
    group: "classe",
    selected: null,
  };

  let map = null;
  let satLayer = null;
  let lightLayer = null;
  let pointsLayer = null;
  let outlierLayer = null;
  let selectedLayer = null;
  let chart = null;
  let renderer = null;
  let textureChart = null;
  let seriesChart = null;
  let seriesCache = null;
  let seriesPromise = null;
  let hoverTip = null;
  let mapMarkers = [];
  let lastMapPoints = [];

  function cosColor(v) {
    if (v > 1000) return "#b2182b";
    if (v <= 0) return "#b3b9bf";
    const stops = ["#fff7bc", "#fee391", "#fec44f", "#fe9929", "#ec7014", "#cc4c02", "#993404"];
    const t = Math.min(1, Math.log1p(v) / Math.log1p(300));
    const i = Math.min(stops.length - 1, Math.floor(t * (stops.length - 1)));
    return stops[i];
  }

  function filtered() {
    return pontos.filter((p) => {
      if (state.classe !== "all" && Number(p.classe) !== Number(state.classe)) return false;
      if (state.ano !== "all" && Number(p.ano) !== Number(state.ano)) return false;
      if (state.outliers && p.cos <= 1000) return false;
      return true;
    });
  }

  function quantile(arr, q) {
    if (!arr.length) return null;
    const a = arr.slice().sort((x, y) => x - y);
    const i = Math.max(0, Math.min(a.length - 1, Math.ceil(q * a.length) - 1));
    return a[i];
  }

  function ensureMap() {
    if (map) return map;
    map = L.map("trMap", { preferCanvas: true, minZoom: 3, maxZoom: 16 })
      .setView([-15, -52], 4);
    satLayer = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { attribution: "© Esri, Maxar, Earthstar Geographics", maxZoom: 18 }
    );
    lightLayer = L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
      { attribution: "© OpenStreetMap, © CARTO", maxZoom: 19 }
    );
    (state.base === "light" ? lightLayer : satLayer).addTo(map);
    pointsLayer = L.layerGroup().addTo(map);
    outlierLayer = L.layerGroup().addTo(map);
    selectedLayer = L.layerGroup().addTo(map);
    renderer = L.canvas({ padding: 0.5 });
    hoverTip = L.tooltip({ direction: "top", offset: [0, -4], className: "tr-hover" });
    map.on("zoomend", applyMarkerSizes);
    map.on("click", handleMapClick);
    window.__TRAINING_MAP = map;
    return map;
  }

  function applyMarkerSizes() {
    if (!map) return;
    const z = map.getZoom();
    const base = z >= 12 ? 6 : z >= 9 ? 4.5 : z >= 6 ? 3.2 : 2.2;
    mapMarkers.forEach(({ marker, p }) => {
      marker.setRadius(p.cos > 1000 ? Math.max(7, base + 2) : base);
    });
  }

  function handleMapClick(e) {
    if (!lastMapPoints.length || !map) return;
    const cp = map.latLngToContainerPoint(e.latlng);
    let best = null;
    let bestD = Infinity;
    lastMapPoints.forEach((p) => {
      const q = map.latLngToContainerPoint([p.lat, p.lon]);
      const d = q.distanceTo(cp);
      if (d < bestD) { bestD = d; best = p; }
    });
    const threshold = map.getZoom() >= 10 ? 18 : 12;
    if (best && bestD <= threshold) selectPoint(best);
  }

  function renderMap(pts) {
    ensureMap();
    if (state.base === "light") {
      if (map.hasLayer(satLayer)) map.removeLayer(satLayer);
      if (!map.hasLayer(lightLayer)) lightLayer.addTo(map);
    } else {
      if (map.hasLayer(lightLayer)) map.removeLayer(lightLayer);
      if (!map.hasLayer(satLayer)) satLayer.addTo(map);
    }
    pointsLayer.clearLayers();
    mapMarkers = [];
    lastMapPoints = pts;
    const z = map.getZoom();
    const baseR = z >= 12 ? 6 : z >= 9 ? 4.5 : z >= 6 ? 3.2 : 2.2;
    const markers = pts.map((p) => {
      const color = state.color === "classe" ? usoColor(p.classe) : cosColor(p.cos);
      const marker = L.circleMarker([p.lat, p.lon], {
        renderer,
        radius: p.cos > 1000 ? Math.max(7, baseR + 2) : baseR,
        color,
        fillColor: color,
        fillOpacity: 0.75,
        weight: 0,
        interactive: true,
        bubblingMouseEvents: false,
      });
      marker.on("click", () => selectPoint(p));
      marker.on("mouseover", (e) => {
        if (!hoverTip || !map) return;
        hoverTip.setLatLng(e.latlng).setContent(
          "<b>" + esc(p.id) + "</b><br>" +
          esc(usoName(p.classe)) + "<br>" +
          fmt1(p.cos) + " t/ha · " + p.ano
        ).addTo(map);
      });
      marker.on("mouseout", () => {
        if (hoverTip && map && map.hasLayer(hoverTip)) map.removeLayer(hoverTip);
      });
      mapMarkers.push({ marker, p });
      return marker;
    });
    pointsLayer.addLayer(L.layerGroup(markers));
    // Os quatro outliers >1000 ficam por cima, em vermelho e maiores.
    outlierLayer.clearLayers();
    pts.filter((p) => p.cos > 1000).forEach((p) => {
      const m = L.circleMarker([p.lat, p.lon], {
        renderer,
        radius: 7,
        color: "#ffffff",
        weight: 2,
        fillColor: "#b2182b",
        fillOpacity: 1,
        interactive: true,
        bubblingMouseEvents: false,
      });
      m.on("click", () => selectPoint(p));
      m.addTo(outlierLayer);
    });
    $("#trMapBadge").textContent = fmt0(pts.length) + " pontos no mapa";
    map.invalidateSize();
  }

  function renderLegend(pts) {
    const el = $("#trLegend");
    if (!el) return;
    if (state.color === "cos") {
      el.innerHTML =
        "<span><i style='background:#b3b9bf'></i>COS 0</span>" +
        "<span style='display:inline-flex;align-items:center;gap:4px'>" +
        "<span>0</span><span style='display:inline-block;width:140px;height:9px;border-radius:99px;" +
        "background:linear-gradient(90deg,#fff7bc,#fee391,#fec44f,#fe9929,#ec7014,#cc4c02,#993404)'></span>" +
        "<span>300+</span></span>" +
        "<span><i style='background:#b2182b'></i>&gt; 1.000 t/ha</span>";
    } else {
      const counts = new Map();
      pts.forEach((p) => counts.set(p.classe, (counts.get(p.classe) || 0) + 1));
      const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10);
      el.innerHTML = top
        .map(([cod, n]) =>
          "<span><i style='background:" + usoColor(cod) + "'></i>" +
          esc(usoName(cod)) + " (" + fmt0(n) + ")</span>"
        )
        .join("");
    }
  }

  function renderPoint(p) {
    const el = $("#trPoint");
    if (!el) return;
    if (textureChart) { textureChart.dispose(); textureChart = null; }
    if (seriesChart) { seriesChart.dispose(); seriesChart = null; }
    if (!p) {
      el.innerHTML = '<div class="tr-empty">Nenhum ponto selecionado.</div>';
      return;
    }
    const earth =
      "https://earth.google.com/web/@" + p.lat.toFixed(6) + "," + p.lon.toFixed(6) +
      ",0a,1200d,35y,0h,0t,0r";
    const matrixKeys = TD.meta.matrix_keys || [];
    const matrixRows = p.m
      ? matrixKeys
          .map((k, i) => ({ k, v: p.m[i] }))
          .filter((x) => x.v != null && Number(x.v) !== 0)
      : [];
    const matrixHtml = !p.m
      ? ""
      : '<details class="tr-matrix"><summary>Matriz C4 — covariáveis</summary>' +
        (matrixRows.length
          ? '<div class="tr-rows">' +
            matrixRows.map((x) => row(MATRIX_LABELS[x.k] || x.k, fmt2(x.v))).join("") +
            "</div>"
          : '<div class="tr-hint">Sem covariáveis não nulas neste ponto.</div>') +
        '<div class="tr-hint">Variáveis com valor 0 omitidas; conjunto completo no GEE.</div></details>';
    el.innerHTML =
      '<div class="tr-point-head">' +
      '<span class="tr-dot" style="background:' + usoColor(p.classe) + '"></span>' +
      "<b>" + esc(p.id) + "</b></div>" +
      '<div class="tr-point-class">' + esc(usoName(p.classe)) + " · " + p.ano + "</div>" +
      '<div class="tr-rows">' +
      row("Estoque de COS obs (t/ha)", fmt1(p.cos) + " t/ha") +
      row("Estoque de COS obs (g/m²)", fmt0(p.cg) + " g/m²") +
      row("Profundidade", fmt1(p.prof) + " cm") +
      row("Coordenadas", p.lat.toFixed(5) + ", " + p.lon.toFixed(5)) +
      row("Repetição", p.rep ? "sim" : "não") +
      "</div>" +
      '<div class="tr-mini-title">Série das coleções — 1985–2025 · COS obs no eixo direito</div>' +
      '<div class="tr-series" id="trSeries"><div class="tr-empty">Carregando série…</div></div>' +
      '<div class="tr-mini-title">Textura — proporção</div>' +
      '<div class="tr-texture" id="trTexture"></div>' +
      matrixHtml +
      '<div class="tr-point-actions">' +
      '<a class="px-badge" target="_blank" rel="noopener" href="' + earth + '">Abrir no Google Earth</a>' +
      "</div>";
    renderTexture(p);
    renderSeries(p);
    function row(k, v) {
      return '<div class="tr-row"><span>' + esc(k) + "</span><b>" + esc(v) + "</b></div>";
    }
  }

  function matrixValue(p, key) {
    const keys = TD.meta.matrix_keys || [];
    const i = keys.indexOf(key);
    return i >= 0 && p.m && p.m[i] != null ? Number(p.m[i]) : null;
  }

  function renderTexture(p) {
    const el = document.getElementById("trTexture");
    if (!el) return;
    const clay = matrixValue(p, "clay_000_030cm");
    const silt = matrixValue(p, "silt_000_030cm");
    const sand = matrixValue(p, "sand_000_030cm");
    const total = (clay || 0) + (silt || 0) + (sand || 0);
    if (!(total > 0)) {
      el.innerHTML = '<div class="tr-empty">Sem dados de textura.</div>';
      return;
    }
    const pct = (v) => (100 * (v || 0)) / total;
    const text = getComputedStyle(document.documentElement);
    const text2 = text.getPropertyValue("--text-2").trim() || "#5f6b76";
    const c = text.getPropertyValue("--surface").trim() || "#fff";
    textureChart = echarts.init(el);
    textureChart.setOption({
      grid: { left: 2, right: 2, top: 8, bottom: 34 },
      tooltip: {
        trigger: "item",
        backgroundColor: c,
        textStyle: { color: text.getPropertyValue("--text").trim() || "#191919", fontSize: 12 },
        formatter: () =>
          "Argila: " + fmt1(clay) + " (" + fmt0(pct(clay)) + "%)<br>" +
          "Silte: " + fmt1(silt) + " (" + fmt0(pct(silt)) + "%)<br>" +
          "Areia: " + fmt1(sand) + " (" + fmt0(pct(sand)) + "%)",
      },
      legend: { bottom: 0, textStyle: { color: text2, fontSize: 10 }, itemWidth: 11, itemHeight: 8 },
      xAxis: { type: "value", max: 100, show: false },
      yAxis: { type: "category", data: ["Textura"], show: false },
      series: [
        {
          name: "Argila", type: "bar", stack: "tex", data: [pct(clay)],
          itemStyle: { color: "#F4CDCF", borderColor: "#c9a6a9", borderWidth: 0.6 },
          label: { show: true, position: "inside", color: "#5a2a2f", fontSize: 10,
            formatter: (x) => (x.value >= 4 ? fmt0(x.value) + "%" : "") },
        },
        {
          name: "Silte", type: "bar", stack: "tex", data: [pct(silt)],
          itemStyle: { color: "#E5FFDD", borderColor: "#b7d6ae", borderWidth: 0.6 },
          label: { show: true, position: "inside", color: "#2f5a2f", fontSize: 10,
            formatter: (x) => (x.value >= 4 ? fmt0(x.value) + "%" : "") },
        },
        {
          name: "Areia", type: "bar", stack: "tex", data: [pct(sand)],
          itemStyle: { color: "#FFFBED", borderColor: "#d6cfb8", borderWidth: 0.6, borderRadius: [0, 4, 4, 0] },
          label: { show: true, position: "inside", color: "#5a4a2f", fontSize: 10,
            formatter: (x) => (x.value >= 4 ? fmt0(x.value) + "%" : "") },
        },
      ],
    }, true);
  }

  function ensureSeries() {
    if (window.TRAINING_SERIES) return Promise.resolve();
    if (seriesPromise) return seriesPromise;
    seriesPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "training_series.js";
      s.onload = resolve;
      s.onerror = () => reject(new Error("training_series.js"));
      document.body.appendChild(s);
    });
    return seriesPromise;
  }

  function decodeSeries() {
    if (seriesCache) return seriesCache;
    const TS = window.TRAINING_SERIES;
    const bin = atob(TS.data);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    seriesCache = { arr: new Int16Array(u8.buffer), meta: TS.meta };
    return seriesCache;
  }

  function renderSeries(p) {
    const box = document.getElementById("trSeries");
    if (!box) return;
    if (!window.TRAINING_SERIES) {
      ensureSeries().then(() => {
        if (state.selected === p) renderSeries(p);
      }).catch(() => {
        box.innerHTML = '<div class="tr-empty">Série das coleções indisponível.</div>';
      });
      return;
    }
    const { arr, meta } = decodeSeries();
    const cols = meta.cols;
    const anos = meta.anos;
    const sentinel = meta.sentinel;
    if (p.idx == null) {
      box.innerHTML = '<div class="tr-empty">Série sem índice para este ponto.</div>';
      return;
    }
    const names = { c1: "C1", c2: "C2", c21: "C2.1", c3: "C3", c4: "C4" };
    const colors = { c1: "#6b7280", c2: "#2166ac", c21: "#2ca25f", c3: "#1f8d49", c4: "#993404" };
    const nY = anos.length;
    const nC = cols.length;
    const base = p.idx * nC * nY;
    const series = cols.map((c, ci) => {
      const data = anos.map((_, yi) => {
        const v = arr[base + ci * nY + yi];
        return v === sentinel || v <= 0 ? null : v;
      });
      return {
        name: names[c] || c,
        type: "line",
        yAxisIndex: 0,
        data,
        showSymbol: true,
        symbol: "circle",
        symbolSize: 3,
        connectNulls: false,
        smooth: 0.18,
        lineStyle: { width: 2.4, color: colors[c] || "#666" },
        itemStyle: { color: colors[c] || "#666" },
        emphasis: { focus: "series", lineStyle: { width: 3.4 } },
      };
    });
    if (p.cos != null) {
      series.push({
        name: "COS obs",
        type: "scatter",
        yAxisIndex: 1,
        data: [],
        symbolSize: 10,
        itemStyle: { color: "#b2182b" },
        markPoint: {
          symbol: "circle",
          symbolSize: 10,
          data: [{
            coord: [String(p.ano), p.cos],
            value: p.cos,
            itemStyle: { color: "#b2182b", borderColor: "#ffffff", borderWidth: 1.5 },
            label: {
              show: true,
              position: "top",
              color: "#b2182b",
              fontWeight: "bold",
              fontSize: 10,
              formatter: "COS obs " + fmt0(p.cos),
            },
          }],
        },
        z: 10,
      });
    }
    const text = getComputedStyle(document.documentElement);
    const text2 = text.getPropertyValue("--text-2").trim() || "#5f6b76";
    const grid = text.getPropertyValue("--grid").trim() || "#e6eaee";
    const obsMax = Math.max(100, Math.ceil((p.cos || 0) * 1.2 / 100) * 100);
    box.innerHTML = "";
    seriesChart = echarts.init(box);
    seriesChart.setOption({
      textStyle: { color: text.getPropertyValue("--text").trim() || "#191919" },
      animationDuration: 450,
      tooltip: {
        trigger: "axis",
        axisPointer: {
          type: "line",
          snap: true,
          lineStyle: { color: text2, type: "dashed", width: 1 },
          label: { show: true, backgroundColor: "#5b2c1b", color: "#fff", fontSize: 10 },
        },
        backgroundColor: text.getPropertyValue("--surface").trim() || "#fff",
        borderColor: grid,
        textStyle: { color: text.getPropertyValue("--text").trim() || "#191919", fontSize: 12 },
        formatter: (ps) => {
          const year = ps && ps.length ? ps[0].axisValue : "";
          const rows = (ps || []).map((p) => {
            const v = Array.isArray(p.value) ? p.value[1] : p.value;
            if (v == null || !isFinite(v)) return "";
            return "<tr><td style='padding:1px 6px 1px 0'>" + p.marker + "</td>" +
              "<td style='padding:1px 6px 1px 0'>" + esc(p.seriesName) + "</td>" +
              "<td style='text-align:right;padding-left:8px'><b>" + fmt1(v) + "</b> t/ha</td></tr>";
          }).join("");
          return "<div style='font-weight:700;margin-bottom:4px'>" + year + "</div>" +
            "<table style='border-collapse:collapse;font-size:12px'>" + rows + "</table>";
        },
      },
      legend: { top: 0, textStyle: { color: text2, fontSize: 10 }, itemWidth: 14, itemHeight: 8 },
      grid: { left: 56, right: 78, top: 44, bottom: 46 },
      xAxis: {
        type: "category", data: anos, boundaryGap: false,
        name: "Ano", nameLocation: "middle", nameGap: 26,
        nameTextStyle: { color: text2, fontSize: 9 },
        axisLabel: { color: text2, fontSize: 9 },
        axisLine: { lineStyle: { color: grid } },
        splitLine: { show: false },
      },
      yAxis: [
        {
          type: "value", name: "Coleções (t/ha)", nameGap: 20,
          nameTextStyle: { color: text2, fontSize: 9 },
          axisLabel: { color: text2, fontSize: 9 },
          splitNumber: 4,
          splitLine: { lineStyle: { color: grid, type: "dashed" } },
        },
        {
          type: "value",
          min: 0, max: obsMax, splitNumber: 4, show: p.cos != null,
          axisLabel: { color: "#b2182b", fontSize: 9, formatter: (v) => fmt0(v) },
          splitLine: { show: false },
        },
      ],
      series,
    }, true);
  }

  function setSelectedView(selected) {
    const general = document.getElementById("trGeneralCard");
    const point = document.getElementById("trPointCard");
    if (general) general.hidden = !!selected;
    if (point) point.hidden = !selected;
    if (!selected && chart) requestAnimationFrame(() => chart.resize());
  }

  function clearSelection() {
    state.selected = null;
    if (selectedLayer) selectedLayer.clearLayers();
    if (hoverTip && map && map.hasLayer(hoverTip)) map.removeLayer(hoverTip);
    setSelectedView(false);
    renderPoint(null);
    updateOutlierActive();
  }

  function selectPoint(p, resetFilters) {
    if (!p) return;
    if (resetFilters) {
      state.classe = "all";
      state.ano = "all";
      state.outliers = false;
      $("#trClasse").value = "all";
      $("#trAno").value = "all";
      $("#trOutliers").checked = false;
      renderMap(filtered());
      renderLegend(filtered());
    }
    state.selected = p;
    setSelectedView(true);
    renderPoint(p);
    ensureMap();
    selectedLayer.clearLayers();
    L.circleMarker([p.lat, p.lon], {
      radius: 8,
      color: "#111827",
      weight: 2,
      fillColor: "#ffffff",
      fillOpacity: 0.9,
      interactive: false,
    }).addTo(selectedLayer);
    map.setView([p.lat, p.lon], Math.max(map.getZoom(), 11));
    updateOutlierActive();
  }

  function biomeName(code) {
    const list = P.meta.biomas || [];
    const b = list.find((x) => Number(x.v) === Number(code));
    return b ? b.nome : "Sem bioma";
  }

  function groupLabel(key) {
    if (state.group === "uf") return key || "Sem UF";
    if (state.group === "bm") return biomeName(key);
    return usoName(key);
  }

  function groupColor(key, index) {
    if (state.group === "classe") return usoColor(key);
    const light = 72 - Math.min(40, index * 2);
    return "hsl(24, 42%, " + light + "%)";
  }

  function renderGroupChart(pts) {
    const el = document.getElementById("trGroupChart");
    if (!el) return;
    if (!chart) chart = echarts.init(el);
    const pos = pts.filter((p) => p.cos > 0);
    const groups = new Map();
    pos.forEach((p) => {
      const key = state.group === "classe" ? String(p.classe)
        : state.group === "uf" ? (p.uf || "")
        : String(p.bm == null ? 0 : p.bm);
      const g = groups.get(key) || { n: 0, sum: 0 };
      g.n++;
      g.sum += p.cos;
      groups.set(key, g);
    });
    const rows = Array.from(groups.entries())
      .map(([key, g]) => ({ key, n: g.n, mean: g.sum / g.n }))
      .sort((a, b) => b.mean - a.mean);
    if (!rows.length) {
      chart.clear();
      $("#trGeneralStats").textContent = "Sem amostras com COS > 0 neste filtro.";
      return;
    }
    const c = getComputedStyle(document.documentElement);
    const text = c.getPropertyValue("--text").trim() || "#191919";
    const text2 = c.getPropertyValue("--text-2").trim() || "#5f6b76";
    const grid = c.getPropertyValue("--grid").trim() || "#e6eaee";
    const left = state.group === "classe" ? 150 : state.group === "bm" ? 100 : 42;
    chart.setOption(
      {
        textStyle: { color: text, fontFamily: "system-ui, sans-serif" },
        tooltip: {
          trigger: "item",
          backgroundColor: c.getPropertyValue("--surface").trim() || "#fff",
          borderColor: grid,
          textStyle: { color: text, fontSize: 12 },
          formatter: (p) => {
            const r = rows[p.dataIndex];
            return "<b>" + esc(groupLabel(r.key)) + "</b><br>n: " + fmt0(r.n) +
              "<br>média: " + fmt1(r.mean) + " t/ha";
          },
        },
        grid: { left, right: 44, top: 14, bottom: 34 },
        xAxis: {
          type: "value",
          name: "t/ha",
          axisLabel: { color: text2 },
          splitLine: { lineStyle: { color: grid } },
        },
        yAxis: {
          type: "category",
          data: rows.map((r) => groupLabel(r.key)),
          inverse: true,
          axisLabel: { color: text2, fontSize: state.group === "uf" ? 9 : 9 },
          axisLine: { lineStyle: { color: grid } },
        },
        series: [
          {
            type: "bar",
            data: rows.map((r, i) => ({
              value: r.mean,
              itemStyle: { color: groupColor(r.key, i), borderRadius: [0, 4, 4, 0] },
            })),
            barMaxWidth: 20,
            label: {
              show: true, position: "right", color: text2, fontSize: 9,
              formatter: (x) => fmt1(x.value),
            },
            emphasis: { focus: "series", itemStyle: { shadowBlur: 8, shadowColor: "rgba(0,0,0,.18)" } },
          },
        ],
      },
      true
    );
    chart.off("click");
    chart.on("click", (p) => {
      if (state.group !== "classe") return;
      const r = rows[p.dataIndex];
      if (!r) return;
      state.classe = String(r.key);
      $("#trClasse").value = state.classe;
      render();
    });
    const vals = pos.map((p) => p.cos);
    const ufs = new Set(pts.map((p) => p.uf).filter(Boolean)).size;
    const bms = new Set(pts.map((p) => p.bm)).size;
    const cls = new Set(pts.map((p) => p.classe)).size;
    $("#trGeneralStats").innerHTML =
      "<b>" + fmt0(pos.length) + "</b> amostras com COS > 0 · <b>" + ufs +
      "</b> UFs · <b>" + bms + "</b> biomas · <b>" + cls +
      "</b> usos · mediana <b>" + fmt1(quantile(vals, 0.5)) +
      "</b> · p90 <b>" + fmt1(quantile(vals, 0.9)) + "</b> t/ha." +
      (state.group === "classe" ? " Clique numa barra para filtrar o uso." : "");
  }

  function updateOutliers() {
    const outliers = pontos
      .filter((p) => p.cos > 1000)
      .sort((a, b) => b.cos - a.cos);
    const box = $("#trOutlierList");
    const count = $("#trOutlierCount");
    if (count) count.textContent = fmt0(outliers.length);
    if (!box) return;
    box.innerHTML = outliers
      .map((p) =>
        '<button type="button" class="tr-outlier" data-id="' + esc(p.id) + '">' +
        '<span class="tr-dot" style="background:' + usoColor(p.classe) + '"></span>' +
        '<span><b>' + esc(p.id) + "</b><br>" + esc(usoName(p.classe)) +
        " · " + p.ano + " · <b>" + fmt1(p.cos) + " t/ha</b></span></button>"
      )
      .join("");
    box.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        const p = outliers.find((x) => x.id === b.dataset.id);
        if (p) selectPoint(p, true);
      });
    });
  }

  function updateOutlierActive() {
    $$("#trOutlierList button").forEach((b) => {
      b.classList.toggle("active", state.selected && b.dataset.id === state.selected.id);
    });
  }

  function render() {
    const pts = filtered();
    const pos = pts.filter((p) => p.cos > 0);
    const zeros = pts.length - pos.length;
    const vals = pos.map((p) => p.cos);
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    const max = vals.length ? Math.max.apply(null, vals) : null;
    $("#trKTotal").textContent = fmt0(pts.length);
    $("#trKPos").textContent = fmt0(pos.length);
    $("#trKZeros").textContent = fmt0(zeros);
    $("#trKMean").textContent = mean == null ? "—" : fmt1(mean);
    $("#trKMax").textContent = max == null ? "—" : fmt1(max);
    const classCount = new Set(pts.map((p) => p.classe)).size;
    $("#trSummary").innerHTML =
      "<b>" + fmt0(pts.length) + "</b> amostras no filtro · <b>" + classCount +
      "</b> classes · <b>" + fmt0(zeros) + "</b> com COS 0.<br>" +
      "Média (COS > 0): <b>" + (mean == null ? "—" : fmt1(mean)) +
      " t/ha</b> · mediana <b>" + fmt1(quantile(vals, 0.5)) + "</b>.";
    renderMap(pts);
    renderLegend(pts);
    renderGroupChart(pts);
    updateOutliers();
    setSelectedView(!!state.selected);
    renderPoint(state.selected);
    updateOutlierActive();
  }

  function buildSelects() {
    const cls = $("#trClasse");
    if (cls) {
      const present = Array.from(new Set(pontos.map((p) => Number(p.classe))))
        .sort((a, b) => a - b);
      cls.innerHTML =
        "<option value='all'>Todas as classes</option>" +
        present
          .map((cod) => "<option value='" + cod + "'>" + cod + " — " + esc(usoName(cod)) + "</option>")
          .join("");
      cls.value = "all";
    }
    const yr = $("#trAno");
    if (yr) {
      const years = Array.from(new Set(pontos.map((p) => Number(p.ano)))).sort((a, b) => a - b);
      yr.innerHTML =
        "<option value='all'>Todos os anos</option>" +
        years.map((y) => "<option value='" + y + "'>" + y + "</option>").join("");
      yr.value = "all";
    }
  }

  function bind() {
    $("#trClasse").addEventListener("change", (e) => {
      state.classe = e.target.value;
      render();
    });
    $("#trAno").addEventListener("change", (e) => {
      state.ano = e.target.value;
      render();
    });
    $("#trOutliers").addEventListener("change", (e) => {
      state.outliers = e.target.checked;
      render();
    });
    $("#trColor").addEventListener("change", (e) => {
      state.color = e.target.value;
      renderMap(filtered());
      renderLegend(filtered());
    });
    $("#trBase").addEventListener("change", (e) => {
      state.base = e.target.value;
      renderMap(filtered());
    });
    $("#trGroup").addEventListener("change", (e) => {
      state.group = e.target.value;
      renderGroupChart(filtered());
    });
    $("#trClear").addEventListener("click", clearSelection);
  }

  function show() {
    ensureMap();
    map.invalidateSize();
    render();
    if (chart) chart.resize();
  }

  function init() {
    buildSelects();
    ensureMap();
    bind();
    render();
    window.TRAINING_APP = { show, resize: () => map && map.invalidateSize() };
    if (!$("#trainingApp").hidden) {
      requestAnimationFrame(show);
    }
  }

  init();
})();
