/* Aba "Amostras de Treinamento" — usa window.TRAINING_DATA + window.PIXEL_DATA */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const TD = window.TRAINING_DATA;
  const P = window.PIXEL_DATA;
  const D = window.DASH_DATA;
  if (!TD || !P) return;

  const pontos = TD.pontos || [];
  const classes = P.meta.classes || [];
  const classByCod = new Map(classes.map((c) => [Number(c.cod), c]));
  const munByCode = new Map(
    D && D.meta && D.meta.municipios
      ? D.meta.municipios.map((m) => [Number(m.v), m.nome])
      : []
  );
  const munName = (code) => munByCode.get(Number(code)) || String(code || "Sem município");
  const ufNameBySigla = new Map(
    D && D.meta && D.meta.ufs ? D.meta.ufs.map((u) => [u.sigla, u.nome]) : []
  );
  const munUfByCode = new Map();
  pontos.forEach((p) => {
    if (p.mun) munUfByCode.set(Number(p.mun), p.uf || "");
  });

  const BIOME_COLORS = {
    1: "#348A3F", // Amazônia
    2: "#F5D976", // Caatinga
    3: "#E59866", // Cerrado
    4: "#90BE6D", // Mata Atlântica
    5: "#C39BD3", // Pampa
    6: "#76D7C4", // Pantanal
  };
  // Mini dash das matrizes no Code Editor. Salve gee_matrizes_dashboard.js
  // em users/<usuario>/dashboard-mapbiomas-solo:matrizes_dash.
  const GEE_MATRIX_SCRIPT = window.GEE_MATRIX_SCRIPT ||
    "users/cardosomvs/dashboard-mapbiomas-solo:matrizes_dash";
  const COLLECTION_COLORS = {
    c1: "#6B7280", c2: "#2563EB", c21: "#7C3AED", c3: "#16A34A", c4: "#B45309",
  };
  const UF_COLORS = {
    AC: "#A5D6A7", AL: "#FFE082", AP: "#66BB6A", AM: "#C8E6C9",
    BA: "#FFCC80", CE: "#FFB74D", DF: "#C2185B", ES: "#9575CD",
    GO: "#EF9A9A", MA: "#FFE0B2", MT: "#FFCDD2", MS: "#E57373",
    MG: "#D1C4E9", PA: "#81C784", PB: "#FFD54F", PR: "#90CAF9",
    PE: "#FFA726", PI: "#FFF59D", RJ: "#B39DDB", RN: "#FFCA28",
    RS: "#42A5F5", RO: "#4CAF50", RR: "#388E3C", SC: "#BBDEFB",
    SP: "#7E57C2", SE: "#F57C00", TO: "#DCEDC8",
  };

  function varyColor(hex, factor) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    let r = (n >> 16) & 255;
    let g = (n >> 8) & 255;
    let b = n & 255;
    const ch = (v) => Math.max(0, Math.min(255, Math.round(v)));
    if (factor >= 0) {
      r = r + (255 - r) * factor;
      g = g + (255 - g) * factor;
      b = b + (255 - b) * factor;
    } else {
      r = r * (1 + factor);
      g = g * (1 + factor);
      b = b * (1 + factor);
    }
    return "rgb(" + ch(r) + "," + ch(g) + "," + ch(b) + ")";
  }

  function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    return Math.abs(h);
  }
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


  const MATRIX_META = {
    clay_000_030cm: { unit: "%", dec: 1, group: "Textura" },
    sand_000_030cm: { unit: "%", dec: 1, group: "Textura" },
    silt_000_030cm: { unit: "%", dec: 1, group: "Textura" },
    elevation: { unit: "m", dec: 0, group: "Relevo" },
    slope: { unit: "%", dec: 1, group: "Relevo" },
    cti: { unit: "índice", dec: 2, group: "Relevo" },
    spi: { unit: "índice", dec: 2, group: "Relevo" },
    eastness: { unit: "índice", dec: 2, group: "Relevo" },
    northness: { unit: "índice", dec: 2, group: "Relevo" },
    mb_ndvi_median_decay: { unit: "índice", dec: 2, group: "Cobertura e uso" },
    mb_evi2_median_decay: { unit: "índice", dec: 2, group: "Cobertura e uso" },
    formacaoFlorestal: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    formacaoSavanica: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    formacaoCampestre: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    campoAlagadoAreaPantanosa: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    restingas: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    afloramento: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    vegNatural: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    lavouras: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    pastagem: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    silvicultura: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    mosaicoDeUsos: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    agropecuaria: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    areia: { unit: "anos", dec: 0, group: "Cobertura e uso" },
    Blacksoil_Prob_Corrigida: { unit: "prob.", dec: 2, group: "Solo e água" },
    YEAR_OFFSET: { unit: "anos", dec: 0, group: "Índices e flags" },
    IFN_FLAG: { unit: "0/1", dec: 0, group: "Índices e flags" },
    PSEUDOROCK_FLAG: { unit: "0/1", dec: 0, group: "Índices e flags" },
    PSEUDOSAND_FLAG: { unit: "0/1", dec: 0, group: "Índices e flags" },
  };
  const MATRIX_GROUP_ORDER = ["Textura", "Relevo", "Cobertura e uso", "Solo e água", "Índices e flags"];

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Converte cores em rgb() para #rrggbb (inputs type=color do editor só
  // aceitam hexadecimal). Cores já hexadecimais passam intactas.
  function toHexColor(v) {
    const s = String(v == null ? "" : v).trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s;
    const m = /^rgba?\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)/i.exec(s);
    if (!m) return "";
    return "#" + [1, 2, 3]
      .map((i) => Math.max(0, Math.min(255, Number(m[i]))).toString(16).padStart(2, "0"))
      .join("");
  }

  // Normaliza para busca: sem acentos, maiúsculas/minúsculas e espaços extras.
  const normText = (s) =>
    String(s == null ? "" : s)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();

  const COS_RANGES = [
    { key: "all", label: "Todos os estoques" },
    { key: "zero", label: "0", min: null, max: 0 },
    { key: "0-1", label: ">0 a 1", min: 0, max: 1 },
    { key: "1-10", label: ">1 a 10", min: 1, max: 10 },
  ];
  for (let a = 10; a < 100; a += 10) {
    COS_RANGES.push({ key: a + "-" + (a + 10), label: ">" + a + " a " + (a + 10), min: a, max: a + 10 });
  }
  for (let a = 100; a < 1000; a += 100) {
    COS_RANGES.push({ key: a + "-" + (a + 100), label: ">" + a + " a " + fmt0(a + 100), min: a, max: a + 100 });
  }
  COS_RANGES.push({ key: "gt1000", label: ">1.000", min: 1000, max: Infinity });
  const cosRangeLabel = (key) => {
    const r = COS_RANGES.find((x) => x.key === key);
    return r ? r.label : "todos";
  };

  const state = {
    classe: "all",
    ano: "all",
    cosRange: "all",
    color: "cos",
    base: "sat",
    chartType: "bar",
    uf: "",
    bm: "all",
    mun: 0,
    munSearch: "",
    seriesFit: false,
    selected: null,
  };

  let map = null;
  let satLayer = null;
  let lightLayer = null;
  let pointsLayer = null;
  let selectedLayer = null;
  let selectedMarker = null;
  const dimCharts = new Map();
  let renderer = null;
  let textureChart = null;
  let seriesChart = null;
  let seriesCache = null;
  let seriesPromise = null;
  let lulcCache = null;
  let lulcPromise = null;
  let prevCache = null;
  let prevPromise = null;
  let hoverTip = null;
  let hoverPoint = null;
  let hoverIndex = null;
  let mapMarkers = [];
  let lastMapPoints = [];

  function cosColor(v) {
    if (v <= 0) return "#b3b9bf";
    const stops = ["#fff7bc", "#fee391", "#fec44f", "#fe9929", "#ec7014", "#cc4c02", "#993404"];
    const t = Math.min(1, Math.log1p(v) / Math.log1p(300));
    const i = Math.min(stops.length - 1, Math.floor(t * (stops.length - 1)));
    return stops[i];
  }

  function filtered(except) {
    return pontos.filter((p) => {
      if (except !== "classe" && state.classe !== "all" && Number(p.classe) !== Number(state.classe)) return false;
      if (except !== "ano" && state.ano !== "all" && Number(p.ano) !== Number(state.ano)) return false;
      if (except !== "uf" && state.uf && p.uf !== state.uf) return false;
      if (except !== "bm" && state.bm !== "all" && Number(p.bm) !== Number(state.bm)) return false;
      if (except !== "mun" && state.mun && Number(p.mun) !== Number(state.mun)) return false;
      if (state.cosRange !== "all") {
        const r = COS_RANGES.find((x) => x.key === state.cosRange);
        if (r) {
          if (r.key === "zero") {
            if (p.cos > 0) return false;
          } else if (r.key === "gt1000") {
            if (!(p.cos > 1000)) return false;
          } else if (!(p.cos > r.min && p.cos <= r.max)) {
            return false;
          }
        }
      }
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
    selectedLayer = L.layerGroup().addTo(map);
    renderer = L.canvas({ padding: 0.5 });
    hoverTip = L.tooltip({ direction: "top", offset: [0, -4], className: "tr-hover" });
    map.on("zoomend", applyMarkerSizes);
    map.on("click", handleMapClick);
    map.on("mousemove", handleMapHover);
    map.on("mouseout", hideMapHover);
    map.on("movestart", hideMapHover);
    map.on("moveend zoomend", buildHoverIndex);
    window.__TRAINING_MAP = map;
    return map;
  }

  // Quanto menos pontos no recorte, maiores as bolinhas — inclusive em zoom
  // afastado, para que um conjunto pequeno não desapareça no mapa.
  function normalMarkerRadius(zoom) {
    return zoom >= 12 ? 6 : zoom >= 9 ? 4.5 : zoom >= 6 ? 3.2 : 2.2;
  }

  function markerBaseRadius(count, zoom, selected) {
    const base = normalMarkerRadius(zoom);
    // Com um ponto selecionado, o mapa volta ao tamanho normal para mostrar
    // com precisão onde o ponto está.
    if (selected) return base;
    let factor = 1;
    if (count <= 5) factor = 5.5;
    else if (count <= 10) factor = 5;
    else if (count <= 30) factor = 4.2;
    else if (count <= 100) factor = 3.2;
    else if (count <= 300) factor = 2.5;
    else if (count <= 1000) factor = 2;
    else if (count <= 5000) factor = 1.55;
    else if (count <= 20000) factor = 1.25;
    return Math.min(18, base * factor);
  }

  function applyMarkerSizes() {
    if (!map) return;
    const z = map.getZoom();
    const radius = markerBaseRadius(lastMapPoints.length, z, !!state.selected);
    mapMarkers.forEach(({ marker }) => marker.setRadius(radius));
    if (selectedMarker) selectedMarker.setRadius(Math.max(6, normalMarkerRadius(z) + 2));
  }

  const HOVER_CELL = 24;

  function hoverHtml(p) {
    return "<b>" + esc(p.id) + "</b><br>" +
      esc(usoName(p.classe)) + "<br>" +
      fmt1(p.cos) + " t/ha · " + p.ano;
  }

  // Índice espacial em pixels para achar o ponto sob o mouse sem varrer 36 mil
  // pontos a cada movimento. Refeito a cada pan/zoom.
  function buildHoverIndex() {
    hoverIndex = new Map();
    if (!map || !lastMapPoints.length) return;
    const size = map.getSize();
    lastMapPoints.forEach((p) => {
      const q = map.latLngToContainerPoint([p.lat, p.lon]);
      if (q.x < -HOVER_CELL || q.y < -HOVER_CELL ||
          q.x > size.x + HOVER_CELL || q.y > size.y + HOVER_CELL) return;
      const key = Math.floor(q.x / HOVER_CELL) + "," + Math.floor(q.y / HOVER_CELL);
      let arr = hoverIndex.get(key);
      if (!arr) hoverIndex.set(key, (arr = []));
      arr.push({ p, x: q.x, y: q.y });
    });
  }

  function hideMapHover() {
    hoverPoint = null;
    if (hoverTip && map && map.hasLayer(hoverTip)) map.removeLayer(hoverTip);
  }

  // Hover pelo mapa (e não pelo marker): continua funcionando mesmo com um
  // ponto já selecionado e com o marcador branco por cima.
  function handleMapHover(e) {
    if (!map || !hoverIndex) return;
    if (e.originalEvent && e.originalEvent.buttons) return;
    const cp = map.latLngToContainerPoint(e.latlng);
    const cx = Math.floor(cp.x / HOVER_CELL);
    const cy = Math.floor(cp.y / HOVER_CELL);
    let best = null;
    let bestD = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const arr = hoverIndex.get((cx + dx) + "," + (cy + dy));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const it = arr[i];
          const ox = it.x - cp.x;
          const oy = it.y - cp.y;
          const d = ox * ox + oy * oy;
          if (d < bestD) { bestD = d; best = it.p; }
        }
      }
    }
    const threshold = Math.max(map.getZoom() >= 10 ? 14 : 10,
      markerBaseRadius(lastMapPoints.length, map.getZoom(), !!state.selected));
    if (best && bestD <= threshold * threshold) {
      if (best !== hoverPoint) {
        hoverPoint = best;
        if (hoverTip) {
          hoverTip.setLatLng([best.lat, best.lon]).setContent(hoverHtml(best)).addTo(map);
        }
      }
    } else {
      hideMapHover();
    }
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
    const threshold = Math.max(map.getZoom() >= 10 ? 18 : 12,
      markerBaseRadius(lastMapPoints.length, map.getZoom(), !!state.selected) + 4);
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
    const baseR = markerBaseRadius(pts.length, z, !!state.selected);
    const markers = pts.map((p) => {
      const color = state.color === "classe" ? usoColor(p.classe) : cosColor(p.cos);
      const marker = L.circleMarker([p.lat, p.lon], {
        renderer,
        radius: baseR,
        color,
        fillColor: color,
        fillOpacity: 0.75,
        weight: 0,
        interactive: true,
        bubblingMouseEvents: false,
      });
      marker.on("click", () => selectPoint(p));
      mapMarkers.push({ marker, p });
      return marker;
    });
    pointsLayer.addLayer(L.layerGroup(markers));
    $("#trMapBadge").textContent = fmt0(pts.length) + " pontos no mapa";
    map.invalidateSize();
    requestAnimationFrame(buildHoverIndex);
  }

  function renderLegend(pts) {
    const el = $("#trLegend");
    if (!el) return;
    if (state.color === "cos") {
      el.innerHTML =
        "<span><i style='background:#b3b9bf'></i>Estoque de COS 0</span>" +
        "<span style='display:inline-flex;align-items:center;gap:4px'>" +
        "<span>0</span><span style='display:inline-block;width:140px;height:9px;border-radius:99px;" +
        "background:linear-gradient(90deg,#fff7bc,#fee391,#fec44f,#fe9929,#ec7014,#cc4c02,#993404)'></span>" +
        "<span>300+</span></span>";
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
    const gee =
      "https://code.earthengine.google.com/?scriptPath=users/cardosomvs/dashboard-mapbiomas-solo:link" +
      "#lon=" + p.lon.toFixed(6) + ";lat=" + p.lat.toFixed(6) + ";zoom=15;ano=" + p.ano;
    const matrixFrag = "#ponto=" + encodeURIComponent(p.id) +
      ";prof=" + encodeURIComponent(p.prof) +
      ";lon=" + p.lon.toFixed(6) + ";lat=" + p.lat.toFixed(6) +
      ";id=" + encodeURIComponent(p.id) + ";depth=" + encodeURIComponent(p.prof) + ";";
    const geeMatrix = GEE_MATRIX_SCRIPT
      ? "https://code.earthengine.google.com/?scriptPath=" + GEE_MATRIX_SCRIPT +
        "&ponto=" + encodeURIComponent(p.id) + "&prof=" + encodeURIComponent(p.prof) +
        "&lon=" + p.lon.toFixed(6) + "&lat=" + p.lat.toFixed(6) + matrixFrag
      : null;
    const matrixKeys = TD.meta.matrix_keys || [];
    const keyCov = [
      ["clay_000_030cm", "Argila", "%", 1],
      ["silt_000_030cm", "Silte", "%", 1],
      ["sand_000_030cm", "Areia", "%", 1],
      ["elevation", "Elevação", "m", 1],
      ["slope", "Declividade", "%", 1],
      ["mb_ndvi_median_decay", "NDVI decaimento", "", 2],
    ].map(([k, label, unit, dec]) => {
      const v = matrixValue(p, k);
      return '<div class="trp-cov"><span>' + esc(label) + '</span><b>' +
        (v == null ? "—" : (dec === 2 ? fmt2(v) : fmt1(v))) + '</b>' +
        (unit ? "<em>" + unit + "</em>" : "") + '</div>';
    }).join("");
    const matrixRows = MATRIX_GROUP_ORDER.map((group) => {
      const keys = matrixKeys.filter((k) => MATRIX_META[k] && MATRIX_META[k].group === group);
      if (!keys.length) return "";
      return '<tr class="tr-mx-group"><td colspan="3">' + esc(group) + "</td></tr>" +
        keys.map((k) => {
          const meta = MATRIX_META[k] || { unit: "", dec: 2 };
          const v = matrixValue(p, k);
          const text = v == null ? "—"
            : meta.dec === 0 ? fmt0(v) : meta.dec === 1 ? fmt1(v) : fmt2(v);
          return '<tr class="tr-mx-row" data-search="' +
            esc((MATRIX_LABELS[k] || k) + " " + k) + '">' +
            "<td>" + esc(MATRIX_LABELS[k] || k) +
            (meta.unit ? '<span class="tr-mx-unit">' + esc(meta.unit) + "</span>" : "") +
            "</td><td class='src'>" + esc(k) + "</td>" +
            "<td class='num'>" + text + "</td></tr>";
        }).join("");
    }).join("");
    const matrixHtml = !p.m
      ? '<div class="tr-hint">Sem matriz C4 para este ponto.</div>'
      : '<div class="trp-cov-grid">' + keyCov + "</div>" +
        '<div class="tr-mx-tools"><input id="trC4Search" class="tr-search" type="search" ' +
        'placeholder="Filtrar variável…" autocomplete="off">' +
        '<span class="tr-hint-inline">' + matrixKeys.length + ' variáveis</span></div>' +
        '<div class="tr-mx-wrap"><table class="px-table tr-mx-table">' +
        "<thead><tr><th>Variável</th><th>Coluna</th><th class='num'>Valor</th></tr></thead>" +
        '<tbody id="trC4Body">' + matrixRows + "</tbody></table></div>" +
        '<div class="tr-hint">Matriz C4 completa; valores 0 incluídos. Nas colunas de cobertura e uso, o valor é a <b>idade do uso em anos</b> (20 em 1985; reinicia em 1 quando o uso muda), não percentual.</div>';
    const place = [p.uf || "", p.mun ? munName(p.mun) : ""].filter(Boolean).join(" · ");
    const tags =
      '<span class="trp-tag trp-tag-use" style="--c:' + usoColor(p.classe) + '">' +
      esc(usoName(p.classe)) + "</span>" +
      '<span class="trp-tag">' + p.ano + "</span>" +
      '<span class="trp-tag">' + fmt1(p.prof) + " cm</span>" +
      (p.bm != null ? '<span class="trp-tag">' + esc(biomeName(p.bm)) + "</span>" : "") +
      (place ? '<span class="trp-tag">' + esc(place) + "</span>" : "") +
      (p.rep ? '<span class="trp-tag">repetição</span>' : "");

    el.innerHTML =
      '<div class="trp">' +
        '<header class="trp-hero">' +
          '<div class="trp-identity">' +
            '<span class="trp-use-dot" style="background:' + usoColor(p.classe) + '"></span>' +
            '<div class="trp-id-block">' +
              '<div class="trp-eyebrow">Amostra de treinamento · Coleção 4</div>' +
              '<div class="trp-id">' + esc(p.id) + '</div>' +
              '<div class="trp-tags">' + tags + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="trp-actions">' +
            '<button type="button" class="trp-btn" id="trBackMap">Ver no mapa</button>' +
            '<a class="trp-btn" target="_blank" rel="noopener" href="' + gee + '">Abrir no GEE</a>' +
            (geeMatrix ? '<a class="trp-btn" target="_blank" rel="noopener" href="' + geeMatrix +
              '" title="Abrir as matrizes C1–C4 no GEE para este ponto">Matrizes no GEE</a>' : '') +
            '<a class="trp-btn" target="_blank" rel="noopener" href="' + earth + '">Google Earth</a>' +
          '</div>' +
        '</header>' +
        '<div class="trp-kpis">' +
          '<div class="trp-kpi main"><span>Estoque de COS observado</span><b>' + fmt1(p.cos) + '</b><em>t/ha</em></div>' +
          '<div class="trp-kpi"><span>Estoque observado</span><b>' + fmt0(p.cg) + '</b><em>g/m²</em></div>' +
          '<div class="trp-kpi"><span>Profundidade</span><b>' + fmt1(p.prof) + '</b><em>cm</em></div>' +
          '<div class="trp-kpi"><span>Repetição</span><b>' + (p.rep ? "Sim" : "Não") + '</b><em>' +
            (p.rep ? "amostra repetida" : "amostra única") + '</em></div>' +
        '</div>' +
        '<div class="trp-coordbar">' +
          '<span>Coordenadas</span>' +
          '<code id="trCoords">' + Number(p.lat).toFixed(6) + ', ' + Number(p.lon).toFixed(6) + '</code>' +
          '<button type="button" class="trp-link" id="trCopyCoords">Copiar</button>' +
        '</div>' +
        '<div class="trp-grid">' +
          '<section class="trp-panel trp-span2">' +
            '<div class="trp-panel-head"><div><h4>Série das coleções</h4>' +
            '<p>C1–C4 e Estoque de COS observado, 1985–2025, no mesmo eixo.</p></div>' +
            '<label class="tr-fit"><input type="checkbox" id="trSeriesFit"' +
            (state.seriesFit ? ' checked' : '') + '> Ajustar eixo Y aos dados (±5)</label></div>' +
            '<div class="tr-series" id="trSeries"><div class="tr-empty">Carregando série…</div></div>' +
          '</section>' +
          '<section class="trp-panel trp-span2">' +
            '<div class="trp-panel-head"><div><h4>Uso e cobertura por coleção</h4>' +
            '<p>C11, C10, C9 e C7 no mesmo eixo de anos.</p></div></div>' +
            '<div class="tr-use-strips" id="trUseStrip"><div class="tr-empty">Carregando uso…</div></div>' +
            '<div class="use-strip-years" id="trUseYears"></div>' +
            '<div class="use-strip-legend" id="trUseLegend"></div>' +
            '<div class="tr-hint">Cores e nomes pela legenda da C11; faixas cinzas = fora do período da coleção ou sem dado.</div>' +
          '</section>' +
          '<section class="trp-panel trp-span2">' +
            '<div class="trp-panel-head"><div><h4>Estoque de COS observado por coleção</h4></div></div>' +
            '<div id="trPrevious" class="tr-previous"><div class="tr-empty">Carregando coleções anteriores…</div></div>' +
          '</section>' +
          '<section class="trp-panel trp-span2">' +
            '<div class="trp-panel-head"><div><h4>Granulometria por coleção</h4>' +
            '<p>Argila, silte e areia (0–30 cm), comparadas entre C1, C2, C3 e C4.</p></div></div>' +
            '<div class="tr-texture-compare" id="trTexture"></div>' +
            '<div id="trTextureTable" class="tr-texture-table"></div>' +
          '</section>' +
          '<section class="trp-panel trp-span2">' +
            '<div class="trp-panel-head"><div><h4>Matriz C4</h4>' +
            '<p>Principais covariáveis e lista completa.</p></div></div>' +
            matrixHtml +
          '</section>' +
        '</div>' +
      '</div>';

    const back = document.getElementById("trBackMap");
    if (back) back.addEventListener("click", () => {
      const mapCard = document.querySelector(".tr-map-card");
      if (mapCard) mapCard.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    const copy = document.getElementById("trCopyCoords");
    if (copy) copy.addEventListener("click", async () => {
      const txt = Number(p.lat).toFixed(6) + ", " + Number(p.lon).toFixed(6);
      try {
        await navigator.clipboard.writeText(txt);
        copy.textContent = "Copiado";
        setTimeout(() => { copy.textContent = "Copiar"; }, 1500);
      } catch (e) {
        window.prompt("Copie as coordenadas:", txt);
      }
    });

    const c4Search = document.getElementById("trC4Search");
    if (c4Search) {
      c4Search.addEventListener("input", () => {
        const q = normText(c4Search.value);
        const body = document.getElementById("trC4Body");
        if (!body) return;
        let group = null;
        let groupVisible = false;
        Array.from(body.children).forEach((row) => {
          if (row.classList.contains("tr-mx-group")) {
            if (group) group.hidden = !groupVisible;
            group = row;
            groupVisible = false;
          } else {
            const match = !q || normText(row.dataset.search).includes(q);
            row.hidden = !match;
            if (match) groupVisible = true;
          }
        });
        if (group) group.hidden = !groupVisible;
      });
    }

    const seriesFit = document.getElementById("trSeriesFit");
    if (seriesFit) {
      seriesFit.addEventListener("change", () => {
        state.seriesFit = seriesFit.checked;
        if (state.selected) renderSeries(state.selected);
      });
    }

    renderTexture(p);
    renderSeries(p);
    renderUseStrip(p);
    renderPrevious(p);
  }

  function matrixValue(p, key) {
    const keys = TD.meta.matrix_keys || [];
    const i = keys.indexOf(key);
    return i >= 0 && p.m && p.m[i] != null ? Number(p.m[i]) : null;
  }

  function renderTexture(p) {
    const el = document.getElementById("trTexture");
    if (!el) return;
    if (!window.TRAINING_PREVIOUS) {
      ensurePrevious().then(() => {
        if (state.selected === p) renderTexture(p);
      }).catch(() => {
        el.innerHTML = '<div class="tr-empty">Comparação de textura indisponível.</div>';
      });
      return;
    }
    const D = decodePrevious();
    const sent = D.meta.sentinel.f32;
    const i = p.idx;
    const num = (v) => (v == null || v === sent || !isFinite(v) ? null : Number(v));
    const usable = (flag, dist) => !!flag && dist !== sent && dist <= 10000;
    const c4 = {
      clay: matrixValue(p, "clay_000_030cm"),
      silt: matrixValue(p, "silt_000_030cm"),
      sand: matrixValue(p, "sand_000_030cm"),
    };
    const rows = [
      {
        label: "C4", color: COLLECTION_COLORS.c4, clay: c4.clay, silt: c4.silt, sand: c4.sand,
        carbon: p.cg, year: p.ano,
        cols: "clay/silt/sand_000_030cm · carbono_gm2",
      },
      {
        label: "C3", color: COLLECTION_COLORS.c3,
        clay: usable(D.c3Inc[i], D.c3Dist[i]) && D.c3Match[i] ? num(D.c3Clay[i]) : null,
        silt: usable(D.c3Inc[i], D.c3Dist[i]) && D.c3Match[i] ? num(D.c3Silt[i]) : null,
        sand: usable(D.c3Inc[i], D.c3Dist[i]) && D.c3Match[i] ? num(D.c3Sand[i]) : null,
        carbon: usable(D.c3Inc[i], D.c3Dist[i]) && D.c3Match[i] ? num(D.c3Stock[i]) : null,
        year: usable(D.c3Inc[i], D.c3Dist[i]) && D.c3Match[i] ? p.ano : null,
        cols: "argila/silte/areia_000_030cm · carbono_gm2",
      },
      {
        label: "C2", color: COLLECTION_COLORS.c2,
        clay: usable(D.c2Flag[i], D.c2Dist[i]) ? num(D.c2Clay[i]) : null,
        silt: usable(D.c2Flag[i], D.c2Dist[i]) ? num(D.c2Silt[i]) : null,
        sand: usable(D.c2Flag[i], D.c2Dist[i]) ? num(D.c2Sand[i]) : null,
        carbon: usable(D.c2Flag[i], D.c2Dist[i]) ? num(D.c2Cos[i]) : null,
        year: usable(D.c2Flag[i], D.c2Dist[i]) ? D.c2Ano[i] : null,
        cols: "clay/silt/sand_000_030cm · soc_stock_g_m2",
      },
      {
        label: "C1", color: COLLECTION_COLORS.c1,
        clay: usable(D.c1Flag[i], D.c1Dist[i]) ? num(D.c1Clay[i]) : null,
        silt: usable(D.c1Flag[i], D.c1Dist[i]) ? num(D.c1Silt[i]) : null,
        sand: usable(D.c1Flag[i], D.c1Dist[i]) ? num(D.c1Sand[i]) : null,
        carbon: usable(D.c1Flag[i], D.c1Dist[i]) ? num(D.c1Cos[i]) : null,
        year: usable(D.c1Flag[i], D.c1Dist[i]) ? D.c1Ano[i] : null,
        cols: "clay/silt/sand (g/kg→%) · estoque",
      },
    ];

    const text = getComputedStyle(document.documentElement);
    const text2 = text.getPropertyValue("--text-2").trim() || "#5f6b76";
    const bg = text.getPropertyValue("--surface").trim() || "#fff";
    const grid = text.getPropertyValue("--grid").trim() || "#e6eaee";
    el.innerHTML = "";
    textureChart = echarts.init(el);
    const texSeries = [
      { name: "Argila", key: "clay", color: "#F4CDCF", line: "#c9a6a9", text: "#5a2a2f" },
      { name: "Silte", key: "silt", color: "#E5FFDD", line: "#b7d6ae", text: "#2f5a2f" },
      { name: "Areia", key: "sand", color: "#FFFBED", line: "#d6cfb8", text: "#5a4a2f" },
    ];
    const labels = rows.map((r) => r.label);
    textureChart.setOption({
      backgroundColor: bg,
      textStyle: { color: text.getPropertyValue("--text").trim() || "#191919" },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: bg,
        borderColor: grid,
        textStyle: { color: text.getPropertyValue("--text").trim() || "#191919", fontSize: 12 },
        formatter: (ps) => {
          if (!ps || !ps.length) return "";
          const r = rows[ps[0].dataIndex];
          if (!r) return "";
          return "<b>" + esc(r.label) + "</b><br>" +
            "Argila: <b>" + (r.clay == null ? "—" : fmt1(r.clay) + "%") + "</b><br>" +
            "Silte: <b>" + (r.silt == null ? "—" : fmt1(r.silt) + "%") + "</b><br>" +
            "Areia: <b>" + (r.sand == null ? "—" : fmt1(r.sand) + "%") + "</b>";
        },
      },
      legend: { top: 0, textStyle: { color: text2, fontSize: 11 }, itemWidth: 13, itemHeight: 9 },
      grid: { left: 42, right: 24, top: 36, bottom: 28 },
      xAxis: {
        type: "value", max: 100, name: "%", nameGap: 8,
        nameTextStyle: { color: text2, fontSize: 10 },
        axisLabel: { color: text2, fontSize: 10, formatter: (v) => fmt0(v) + "%" },
        splitLine: { lineStyle: { color: grid, type: "dashed" } },
        axisLine: { show: false },
      },
      yAxis: {
        type: "category", data: labels, inverse: true,
        axisLabel: {
          color: text2, fontSize: 11,
          formatter: (v) => {
            const key = { C4: "c4", C3: "c3", C2: "c2", C1: "c1" }[v];
            return key ? "{" + key + "|● " + v + "}" : v;
          },
          rich: {
            c4: { color: COLLECTION_COLORS.c4, fontWeight: "bold" },
            c3: { color: COLLECTION_COLORS.c3, fontWeight: "bold" },
            c2: { color: COLLECTION_COLORS.c2, fontWeight: "bold" },
            c1: { color: COLLECTION_COLORS.c1, fontWeight: "bold" },
          },
        },
        axisLine: { lineStyle: { color: grid } },
        axisTick: { show: false },
      },
      series: texSeries.map((t) => ({
        name: t.name, type: "bar", stack: "tex",
        data: rows.map((r) => r[t.key]),
        barMaxWidth: 26,
        itemStyle: { color: t.color, borderColor: t.line, borderWidth: 0.6 },
        label: {
          show: true, position: "inside", color: t.text, fontSize: 10,
          formatter: (x) => (x.value == null || x.value < 5 ? "" : fmt0(x.value) + "%"),
        },
      })),
    }, true);

    const tbl = document.getElementById("trTextureTable");
    if (!tbl) return;
    const cell = (v, dec) => (v == null ? '<td class="num muted">—</td>' :
      '<td class="num">' + (dec === 0 ? fmt0(v) : fmt1(v)) + "</td>");
    tbl.innerHTML = '<div class="tr-tex-table-wrap"><table class="px-table tr-tex-table">' +
      "<thead><tr><th>Coleção</th><th class='num'>Argila %</th><th class='num'>Silte %</th>" +
      "<th class='num'>Areia %</th><th class='num'>Estoque de COS observado (g/m²)</th><th class='num'>Ano</th>" +
      "<th>Colunas usadas</th></tr></thead><tbody>" +
      rows.map((r) => "<tr><td><span class='tr-tex-dot' style='background:" + r.color +
        "'></span>" + r.label + "</td>" + cell(r.clay, 1) + cell(r.silt, 1) + cell(r.sand, 1) +
        cell(r.carbon, 0) + "<td class='num'>" + (r.year == null ? "—" : r.year) +
        "</td><td class='src'>" + esc(r.cols) + "</td></tr>").join("") +
      "</tbody></table></div>" +
      '<div class="tr-hint">C1: textura em g/kg convertida para %; C2/C3/C4 já em %. Textura 0–30 cm. “—” = coleção ausente ou localização divergente.</div>';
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

  function ensureLulc() {
    if (window.TRAINING_LULC) return Promise.resolve();
    if (lulcPromise) return lulcPromise;
    lulcPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "training_lulc.js";
      s.onload = resolve;
      s.onerror = () => reject(new Error("training_lulc.js"));
      document.body.appendChild(s);
    });
    return lulcPromise;
  }

  function decodeLulc() {
    if (lulcCache) return lulcCache;
    const TL = window.TRAINING_LULC;
    const bin = atob(TL.data);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    lulcCache = { arr: u8, meta: TL.meta };
    return lulcCache;
  }

  function ensurePrevious() {
    if (window.TRAINING_PREVIOUS) return Promise.resolve();
    if (prevPromise) return prevPromise;
    prevPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "training_previous.js";
      s.onload = resolve;
      s.onerror = () => reject(new Error("training_previous.js"));
      document.body.appendChild(s);
    });
    return prevPromise;
  }

  function decodePrevious() {
    if (prevCache) return prevCache;
    const P = window.TRAINING_PREVIOUS;
    const dec = (key, Ctor) => {
      const bin = atob(P.data[key]);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return new Ctor(u8.buffer);
    };
    prevCache = {
      meta: P.meta,
      c1Flag: dec("c1Flag", Uint8Array),
      c1Cos: dec("c1Cos", Float32Array),
      c1Ano: dec("c1Ano", Int16Array),
      c1Dist: dec("c1Dist", Float32Array),
      c1Clay: dec("c1Clay", Float32Array),
      c1Silt: dec("c1Silt", Float32Array),
      c1Sand: dec("c1Sand", Float32Array),
      c2Flag: dec("c2Flag", Uint8Array),
      c2Cos: dec("c2Cos", Float32Array),
      c2Ano: dec("c2Ano", Int16Array),
      c2Dist: dec("c2Dist", Float32Array),
      c2Clay: dec("c2Clay", Float32Array),
      c2Silt: dec("c2Silt", Float32Array),
      c2Sand: dec("c2Sand", Float32Array),
      c3Inc: dec("c3Inc", Uint8Array),
      c3Match: dec("c3Match", Uint8Array),
      c3Stock: dec("c3Stock", Float32Array),
      c3Depth: dec("c3Depth", Float32Array),
      c3Dist: dec("c3Dist", Float32Array),
      c3Clay: dec("c3Clay", Float32Array),
      c3Silt: dec("c3Silt", Float32Array),
      c3Sand: dec("c3Sand", Float32Array),
    };
    return prevCache;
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
    const colors = COLLECTION_COLORS;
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
        name: "Estoque de COS obs",
        type: "scatter",
        yAxisIndex: 0,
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
              position: "right",
              offset: [10, 0],
              align: "left",
              color: "#b2182b",
              fontWeight: "bold",
              fontSize: 11,
              backgroundColor: "rgba(255,255,255,.82)",
              padding: [2, 4],
              borderRadius: 3,
              formatter: "Estoque de COS obs " + fmt0(p.cos),
            },
          }],
        },
        z: 10,
      });
    }
    const allVals = [];
    series.forEach((s0) => {
      (s0.data || []).forEach((v) => {
        if (v != null && isFinite(v)) allVals.push(Number(v));
      });
    });
    // Se o observado for o maior/menor valor, usa o valor arredondado dele
    // para o ±5 do eixo (evita máximo tipo 1.323,37).
    if (p.cos != null && isFinite(p.cos)) allVals.push(Math.round(Number(p.cos)));
    const dataMin = allVals.length ? Math.min.apply(null, allVals) : 0;
    const dataMax = allVals.length ? Math.max.apply(null, allVals) : 0;
    const fit = !!state.seriesFit;
    const yMin = fit ? Math.max(0, dataMin - 5) : 0;
    const yMax = fit
      ? Math.max(dataMax + 5, yMin + 1)
      : Math.max(100, Math.ceil((dataMax * 1.08) / 10) * 10);
    const text = getComputedStyle(document.documentElement);
    const text2 = text.getPropertyValue("--text-2").trim() || "#5f6b76";
    const grid = text.getPropertyValue("--grid").trim() || "#e6eaee";
    // Ao alternar o ajuste do eixo, o gráfico é redesenhado. Descartar a
    // instância antiga antes de limpar o container evita tela em branco.
    if (seriesChart) {
      seriesChart.dispose();
      seriesChart = null;
    }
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
          label: { show: true, backgroundColor: "#5b2c1b", color: "#fff", fontSize: 11 },
        },
        backgroundColor: text.getPropertyValue("--surface").trim() || "#fff",
        borderColor: grid,
        textStyle: { color: text.getPropertyValue("--text").trim() || "#191919", fontSize: 13 },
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
      legend: { top: 0, textStyle: { color: text2, fontSize: 11 }, itemWidth: 14, itemHeight: 8 },
      grid: { left: 62, right: 34, top: 44, bottom: 46 },
      xAxis: {
        type: "category", data: anos, boundaryGap: false,
        name: "Ano", nameLocation: "middle", nameGap: 26,
        nameTextStyle: { color: text2, fontSize: 10 },
        axisLabel: { color: text2, fontSize: 10 },
        axisLine: { lineStyle: { color: grid } },
        splitLine: { show: false },
      },
      yAxis: [
        {
          type: "value", name: "Estoque de COS (t/ha)", nameGap: 20,
          min: yMin, max: yMax,
          nameTextStyle: { color: text2, fontSize: 10 },
          axisLabel: { color: text2, fontSize: 10 },
          splitNumber: 4,
          splitLine: { lineStyle: { color: grid, type: "dashed" } },
        },
      ],
      series,
    }, true);
  }

  function renderUseStrip(p) {
    const box = document.getElementById("trUseStrip");
    if (!box) return;
    if (!window.TRAINING_LULC) {
      ensureLulc().then(() => {
        if (state.selected === p) renderUseStrip(p);
      }).catch(() => {
        box.innerHTML = '<div class="tr-empty">Série de uso indisponível.</div>';
      });
      return;
    }
    const { arr, meta } = decodeLulc();
    const anos = meta.anos;
    const cols = meta.cols || [];
    const sentinel = meta.sentinel;
    if (p.idx == null || !cols.length) {
      box.innerHTML = '<div class="tr-empty">Série de uso sem índice para este ponto.</div>';
      return;
    }
    const nY = anos.length;
    const nC = cols.length;
    const base = p.idx * nC * nY;
    const seen = new Set();
    let anyOut = false;
    const rows = cols.map((col, ci) => {
      const inCol = new Set(col.anos || []);
      const segs = [];
      for (let yi = 0; yi < nY; yi++) {
        const cod = arr[base + ci * nY + yi];
        const inRange = inCol.has(anos[yi]);
        const out = !inRange || cod === sentinel;
        const key = out ? (inRange ? "nodata" : "out") : cod;
        if (!segs.length || segs[segs.length - 1].key !== key) {
          segs.push({ key, cod, out, inRange, start: anos[yi], end: anos[yi], len: 1 });
        } else {
          segs[segs.length - 1].end = anos[yi];
          segs[segs.length - 1].len++;
        }
        if (!out && !seen.has(cod)) seen.add(cod);
        if (out) anyOut = true;
      }
      const strip = segs.map((s) => {
        let title;
        if (!s.inRange) title = "Fora do período da " + col.label + " · " + s.start + "–" + s.end;
        else if (s.out) title = "Sem dado · " + s.start + "–" + s.end;
        else title = s.start + "–" + s.end + ": " + usoName(s.cod);
        const bg = s.out ? "" : "background:" + usoColor(s.cod) + ";";
        return "<div class='seg" + (s.out ? " out" : "") + "' style='flex-grow:" + s.len + ";" + bg +
          "' title='" + esc(title) + "'></div>";
      }).join("");
      return "<div class='tr-use-row'><span class='tr-use-label'>" + esc(col.label) +
        "</span><div class='use-strip'>" + strip + "</div></div>";
    }).join("");
    box.innerHTML = rows;

    const yearsBox = document.getElementById("trUseYears");
    if (yearsBox) {
      const first = anos[0];
      const last = anos[nY - 1];
      const ticks = [];
      for (let y = 1990; y < last; y += 5) ticks.push(y);
      const parts = ["<span class='edge start'>" + first + "</span>"];
      ticks.forEach((y, k) => {
        const pct = ((y - first) / (last - first)) * 100;
        parts.push("<span class='change" + (k % 2 ? " alt" : "") + "' style='left:" +
          pct.toFixed(2) + "%'>" + y + "</span>");
      });
      parts.push("<span class='edge end'>" + last + "</span>");
      yearsBox.innerHTML = parts.join("");
    }

    const legend = document.getElementById("trUseLegend");
    if (legend) {
      const items = Array.from(seen).sort((a, b) => a - b).map((cod) =>
        "<span><i style='background:" + usoColor(cod) + "'></i>" + esc(usoName(cod)) + "</span>"
      );
      if (anyOut) items.push("<span><i style='background:repeating-linear-gradient(45deg,var(--surface-2) 0 3px,var(--border) 3px 6px)'></i>Sem dado / fora do período</span>");
      legend.innerHTML = items.join("");
    }
  }

  function renderPrevious(p) {
    const box = document.getElementById("trPrevious");
    if (!box) return;
    if (!window.TRAINING_PREVIOUS) {
      ensurePrevious().then(() => {
        if (state.selected === p) renderPrevious(p);
      }).catch(() => {
        box.innerHTML = '<div class="tr-empty">Comparação com C1, C2 e C3 indisponível.</div>';
      });
      return;
    }
    const D = decodePrevious();
    const meta = D.meta;
    if (p.idx == null || p.idx < 0 || p.idx >= meta.n) {
      box.innerHTML = '<div class="tr-empty">Sem índice para comparar as coleções.</div>';
      return;
    }
    const i = p.idx;
    const sent = meta.sentinel.f32;
    const f = (v, dec) => (v == null || v === sent || !isFinite(v) ? "—" : fmt1(v));
    const idxFmt = (v) => {
      if (v == null || v === sent || !isFinite(v)) return "—";
      return Number.isInteger(v) ? fmt0(v) : fmt1(v);
    };
    const signed = (v) => (v == null || v === sent || !isFinite(v) ? "—" : (v > 0 ? "+" : "") + fmt0(v));
    const locState = (d) => {
      if (d == null || d === sent || !isFinite(d)) return "unknown";
      if (d <= 100) return "ok";
      if (d <= 10000) return "approx";
      return "bad";
    };
    const locText = (d) => {
      if (d == null || d === sent || !isFinite(d)) return "—";
      return d < 1000 ? fmt0(d) + " m" : fmt1(d / 1000) + " km";
    };
    const c1 = D.c1Flag[i], c2 = D.c2Flag[i], c3inc = D.c3Inc[i];
    const d1 = D.c1Dist[i], d2 = D.c2Dist[i], d3 = D.c3Dist[i];
    const l1 = locState(d1), l2 = locState(d2), l3 = locState(d3);
    const c3bad = !!c3inc && !!D.c3Match[i] && l3 === "bad";
    const card = (title, status, main, unit, sub, loc) => {
      const label = {
        ok: "incluída", approx: "localização aproximada",
        bad: "ID em outro local", no: "não incluída", ref: "referência",
      }[status];
      const coll = { C1: COLLECTION_COLORS.c1, C2: COLLECTION_COLORS.c2,
        C3: COLLECTION_COLORS.c3, C4: COLLECTION_COLORS.c4 }[title] || "var(--border)";
      return '<article class="trp-coll-card ' + status + '" style="--coll:' + coll + '">' +
        '<div class="trp-coll-head"><b>' + title + '</b><span>' + label + '</span></div>' +
        '<div class="trp-coll-main">' + main + (unit ? '<small>' + unit + '</small>' : '') + '</div>' +
        '<div class="trp-coll-sub">' + sub + '</div>' +
        '<div class="trp-coll-id" title="ID usado na correspondência">ID: ' + esc(p.id) + '</div>' +
        (loc ? '<div class="trp-coll-loc">' + loc + '</div>' : '') +
        '</article>';
    };

    const c4Html = card("C4", "ref", fmt0(p.cg), "g/m²",
      "Ano " + p.ano + " · " + fmt1(p.prof) + " cm · amostra de referência",
      "Localização: ponto atual");
    let c1Html, c2Html, c3Html;
    if (c1 && l1 !== "bad") {
      const delta = p.cg != null ? D.c1Cos[i] - p.cg : null;
      c1Html = card("C1", l1, fmt0(D.c1Cos[i]), "g/m²",
        "Ano " + D.c1Ano[i] + " · 0–30 cm" +
        (delta == null ? "" : " · Δ " + signed(delta) + " g/m² vs C4"),
        "Localização: " + locText(d1));
    } else if (c1) {
      c1Html = card("C1", "bad", "—", "", "ID a " + locText(d1) + " — não usado", "Provável colisão de ID");
    } else {
      c1Html = card("C1", "no", "—", "", "ID não encontrado", "");
    }
    if (c2 && l2 !== "bad") {
      const delta = p.cg != null ? D.c2Cos[i] - p.cg : null;
      c2Html = card("C2", l2, fmt0(D.c2Cos[i]), "g/m²",
        "Ano " + D.c2Ano[i] + " · 0–30 cm" +
        (delta == null ? "" : " · Δ " + signed(delta) + " g/m² vs C4"),
        "Localização: " + locText(d2));
    } else if (c2) {
      c2Html = card("C2", "bad", "—", "", "ID a " + locText(d2) + " — não usado", "Provável colisão de ID");
    } else {
      c2Html = card("C2", "no", "—", "", "ID não encontrado", "");
    }
    if (c3inc && D.c3Match[i] && !c3bad) {
      const matchTxt = D.c3Match[i] === 1 ? "profundidade exata" : "profundidade mais próxima";
      c3Html = card("C3", l3, fmt0(D.c3Stock[i]), "g/m²",
        "Ano " + p.ano + " · " + f(D.c3Depth[i]) + " cm · " + matchTxt,
        "Localização: " + locText(d3));
    } else if (c3bad) {
      c3Html = card("C3", "bad", "—", "", "ID a " + locText(d3) + " — carbono não usado", "Provável colisão de ID");
    } else if (c3inc) {
      c3Html = card("C3", "ok", "—", "", "Sem linha para o ano " + p.ano, "ID localizado na C3");
    } else {
      c3Html = card("C3", "no", "—", "", "ID não encontrado", "");
    }
    let html = '<div class="trp-coll-grid">' + c4Html + c3Html + c2Html + c1Html + "</div>";
    html += '<div class="trp-coll-note">C1 e C2 por ID + localização; C3 por ID + localização, com carbono e data de coleta.</div>';

    box.innerHTML = html;
    function row(k, v) {
      return '<div class="tr-row"><span>' + esc(k) + "</span><b>" + esc(v) + "</b></div>";
    }
  }

  function setSelectedView(selected) {
    const point = document.getElementById("trPointCard");
    if (point) point.hidden = !selected;
    // Modo foco: esconde a pré-seleção e deixa mapa + card do ponto.
    const app = document.getElementById("trainingApp");
    if (app) app.classList.toggle("point-focus", !!selected);
    requestAnimationFrame(() => {
      if (!selected) dimCharts.forEach((ch) => ch.resize());
      if (map) {
        map.invalidateSize();
        buildHoverIndex();
      }
    });
  }

  function clearSelection() {
    state.selected = null;
    if (selectedLayer) selectedLayer.clearLayers();
    selectedMarker = null;
    if (applyMarkerSizes) applyMarkerSizes();
    hideMapHover();
    setSelectedView(false);
    renderPoint(null);
    const mapCard = document.querySelector(".tr-map-card");
    if (mapCard) {
      window.setTimeout(() => mapCard.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    }
  }

  function selectPoint(p, resetFilters) {
    if (!p) return;
    if (resetFilters) {
      state.classe = "all";
      state.ano = "all";
      $("#trClasse").value = "all";
      $("#trAno").value = "all";
      renderMap(filtered());
      renderLegend(filtered());
    }
    state.selected = p;
    if (applyMarkerSizes) applyMarkerSizes();
    setSelectedView(true);
    renderPoint(p);
    ensureMap();
    selectedLayer.clearLayers();
    const selR = Math.max(6, normalMarkerRadius(map.getZoom()) + 2);
    selectedMarker = L.circleMarker([p.lat, p.lon], {
      radius: selR,
      color: "#111827",
      weight: 2,
      fillColor: "#ffffff",
      fillOpacity: 0.9,
      interactive: false,
    }).addTo(selectedLayer);
    map.setView([p.lat, p.lon], Math.max(map.getZoom(), 11));
    // Leva o usuário até o card de pós-seleção quando ele não está visível.
    const revealCard = () => {
      const card = document.getElementById("trPointCard");
      if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    requestAnimationFrame(revealCard);
    window.setTimeout(revealCard, 160);
  }

  function biomeName(code) {
    const list = P.meta.biomas || [];
    const b = list.find((x) => Number(x.v) === Number(code));
    return b ? b.nome : "Sem bioma";
  }

  const DIM_CONFIG = {
    use: { id: "trUseChart", except: "classe", left: 190 },
    biome: { id: "trBiomeChart", except: "bm", left: 118 },
    uf: { id: "trUfChart", except: "uf", left: 46 },
    mun: { id: "trMunChart", except: "mun", left: 190 },
    year: { id: "trYearChart", except: "ano", left: 54 },
  };

  const DIM_TITLE = {
    use: "Usos no recorte",
    biome: "Biomas no recorte",
    uf: "Estados no recorte",
    mun: "Municípios no recorte",
    year: "Anos no recorte",
  };
  const DIM_FILE = {
    use: "usos", biome: "biomas", uf: "estados", mun: "municipios", year: "anos",
  };

  // Guarda o último resultado desenhado em cada gráfico para exportar
  // exatamente o que está na tela (filtros, busca e estilo atuais).
  const lastDim = new Map();

  function dimKey(dim, p) {
    if (dim === "use") return String(p.classe);
    if (dim === "biome") return String(p.bm == null ? 0 : p.bm);
    if (dim === "uf") return p.uf || "";
    if (dim === "mun") return String(p.mun || 0);
    return String(p.ano);
  }

  function dimLabel(dim, key) {
    if (dim === "use") return usoName(key);
    if (dim === "biome") return biomeName(key);
    if (dim === "uf") return key || "Sem UF";
    if (dim === "mun") return munName(key);
    return key;
  }

  function dimColor(dim, key) {
    if (dim === "use") return usoColor(key);
    if (dim === "biome") return BIOME_COLORS[Number(key)] || "#B3B9BF";
    if (dim === "uf") return UF_COLORS[key] || "#8C6A4A";
    if (dim === "mun") {
      const base = UF_COLORS[munUfByCode.get(Number(key))] || "#8C6A4A";
      const factor = ((hashString(String(key)) % 7) - 3) * 0.055;
      return varyColor(base, factor);
    }
    if (dim === "year") {
      // Ano é categoria, não intensidade: a mesma cor para todos evita a
      // leitura falsa de "quanto mais recente, maior/mais escuro". O ano
      // selecionado já se destaca pela borda escura.
      return getComputedStyle(document.documentElement)
        .getPropertyValue("--cos-chart").trim() || "#993404";
    }
    return "#B08968";
  }

  function dimSelected(dim, key) {
    if (dim === "use") return state.classe !== "all" && Number(state.classe) === Number(key);
    if (dim === "biome") return state.bm !== "all" && Number(state.bm) === Number(key);
    if (dim === "uf") return state.uf === key;
    if (dim === "mun") return Number(state.mun) === Number(key);
    return state.ano !== "all" && Number(state.ano) === Number(key);
  }

  function setDimFilter(dim, key) {
    if (dim === "use") {
      state.classe = dimSelected(dim, key) ? "all" : String(key);
      const el = $("#trClasse");
      if (el) el.value = state.classe;
    } else if (dim === "biome") {
      state.bm = dimSelected(dim, key) ? "all" : String(key);
    } else if (dim === "uf") {
      state.uf = dimSelected(dim, key) ? "" : key;
    } else if (dim === "mun") {
      state.mun = dimSelected(dim, key) ? 0 : Number(key);
    } else if (dim === "ano") {
      state.ano = dimSelected(dim, key) ? "all" : String(key);
      const el = $("#trAno");
      if (el) el.value = state.ano;
    }
  }

  function clearDim(dim) {
    if (dim === "use" || dim === "all") {
      state.classe = "all";
      const el = $("#trClasse");
      if (el) el.value = "all";
    }
    if (dim === "biome" || dim === "all") state.bm = "all";
    if (dim === "uf" || dim === "all") state.uf = "";
    if (dim === "mun" || dim === "all") {
      state.mun = 0;
      state.munSearch = "";
      const search = $("#trMunSearch");
      if (search) search.value = "";
    }
    if (dim === "ano" || dim === "all") {
      state.ano = "all";
      const el = $("#trAno");
      if (el) el.value = "all";
    }
    if (dim === "cosrange" || dim === "all") {
      state.cosRange = "all";
      const el = $("#trCosRange");
      if (el) el.value = "all";
    }
  }

  function renderActiveFilters() {
    const el = document.getElementById("trActiveFilters");
    if (!el) return;
    const items = [];
    if (state.classe !== "all") items.push({ dim: "use", text: "Uso: " + usoName(state.classe) });
    if (state.bm !== "all") items.push({ dim: "biome", text: "Bioma: " + biomeName(state.bm) });
    if (state.uf) items.push({ dim: "uf", text: "Estado: " + state.uf });
    if (state.mun) items.push({ dim: "mun", text: "Município: " + munName(state.mun) });
    if (state.ano !== "all") items.push({ dim: "ano", text: "Ano: " + state.ano });
    if (state.cosRange !== "all") items.push({ dim: "cosrange", text: "Estoque: " + cosRangeLabel(state.cosRange) });
    el.innerHTML = items.length
      ? items.map((x) =>
          '<button type="button" class="tr-chip" data-clear="' + x.dim + '">' +
          esc(x.text) + " ×</button>"
        ).join("") +
        '<button type="button" class="tr-chip tr-chip-all" data-clear="all">Limpar filtros</button>'
      : '<span class="tr-chip-empty">Nenhum filtro de grupo ativo. Clique num gráfico para filtrar.</span>';
  }

  function renderDimChart(dim) {
    const cfg = DIM_CONFIG[dim];
    const el = document.getElementById(cfg.id);
    if (!el) return;
    let chart = dimCharts.get(dim);
    if (!chart) {
      chart = echarts.init(el);
      dimCharts.set(dim, chart);
    }
    const pts = filtered(cfg.except);
    const pos = pts.filter((p) => p.cos > 0);
    const groups = new Map();
    pos.forEach((p) => {
      const key = dimKey(dim, p);
      const g = groups.get(key) || { n: 0, sum: 0, vals: [] };
      g.n++;
      g.sum += p.cos;
      g.vals.push(p.cos);
      groups.set(key, g);
    });
    let rows = Array.from(groups.entries()).map(([key, g]) => {
      const v = g.vals.slice().sort((a, b) => a - b);
      return {
        key, n: g.n, mean: g.sum / g.n, vals: v,
        min: v[0], q1: quantile(v, 0.25), median: quantile(v, 0.5),
        q3: quantile(v, 0.75), max: v[v.length - 1],
      };
    });
    if (dim === "mun") {
      // Busca por nome (sem acentos). O filtro de município ativo não entra
      // aqui: o gráfico precisa listar os demais municípios do recorte para
      // que seja possível trocar de município sem limpar o filtro antes.
      const q = normText(state.munSearch);
      if (q) {
        rows = rows.filter((r) => normText(dimLabel("mun", r.key)).includes(q));
      }
      rows.sort((a, b) => b.n - a.n);
      const matchCount = rows.length;
      const selected = rows.find((r) => dimSelected(dim, r.key));
      rows = rows.slice(0, 27);
      if (selected && !rows.some((r) => r.key === selected.key)) rows.push(selected);
      const sub = document.getElementById("trMunSub");
      if (sub) {
        if (q) {
          if (!matchCount) {
            sub.textContent = "Nenhum município encontrado para “" + state.munSearch.trim() + "”.";
          } else if (matchCount > 27) {
            sub.textContent =
              "Busca: “" + state.munSearch.trim() + "” — 27 de " + matchCount +
              " municípios (os maiores); refine para ver outros.";
          } else {
            sub.textContent =
              "Busca: “" + state.munSearch.trim() + "” — " + matchCount +
              " resultado(s). Clique para filtrar.";
          }
        } else {
          sub.textContent = "Top 27 por número de pontos; digite para buscar outro.";
        }
      }
    } else if (dim === "year") {
      rows.sort((a, b) => Number(a.key) - Number(b.key));
    } else {
      rows.sort((a, b) => b.mean - a.mean);
    }
    if (!rows.length) {
      lastDim.set(dim, { rows: [], chartType: state.chartType });
      chart.clear();
      return;
    }
    lastDim.set(dim, { rows: rows.slice(), chartType: state.chartType });
    const c = getComputedStyle(document.documentElement);
    const text = c.getPropertyValue("--text").trim() || "#191919";
    const text2 = c.getPropertyValue("--text-2").trim() || "#5f6b76";
    const grid = c.getPropertyValue("--grid").trim() || "#e6eaee";
    const labels = rows.map((r) => dimLabel(dim, r.key));
    // Altura acompanha o número de categorias: nenhum rótulo do eixo Y
    // deve ser escondido pelo ECharts.
    const chartH = Math.max(320, labels.length * 18 + 64);
    el.style.height = chartH + "px";
    if (chart.getHeight && chart.getHeight() !== chartH) chart.resize({ height: chartH });
    const baseOption = {
      textStyle: { color: text, fontFamily: "system-ui, sans-serif" },
      grid: { left: cfg.left, right: 34, top: 12, bottom: 30 },
      xAxis: {
        type: "value", name: "t/ha", nameTextStyle: { color: text2, fontSize: 10 },
        axisLabel: { color: text2, fontSize: 10 },
        splitLine: { lineStyle: { color: grid } },
      },
      yAxis: {
        type: "category", data: labels, inverse: true,
        axisLabel: { color: text2, fontSize: 10, interval: 0 },
        axisLine: { lineStyle: { color: grid } },
      },
    };
    const tooltip = {
      trigger: "item",
      backgroundColor: c.getPropertyValue("--surface").trim() || "#fff",
      borderColor: grid,
      textStyle: { color: text, fontSize: 13 },
      formatter: (p) => {
        const r = rows[p.dataIndex];
        if (!r) return "";
        return "<b>" + esc(dimLabel(dim, r.key)) + "</b><br>n: " + fmt0(r.n) +
          "<br>mín: " + fmt1(r.min) + " t/ha" +
          "<br>média: " + fmt1(r.mean) + " t/ha" +
          "<br>mediana: " + fmt1(r.median) + " t/ha" +
          "<br>máx: " + fmt1(r.max) + " t/ha";
      },
    };
    if (state.chartType === "box") {
      const boxData = rows.map((r) => {
        const sel = dimSelected(dim, r.key);
        return {
          value: [r.min, r.q1, r.median, r.q3, r.max],
          itemStyle: {
            color: dimColor(dim, r.key),
            borderColor: sel ? "#111827" : dimColor(dim, r.key),
            borderWidth: sel ? 2.8 : 1.5,
            opacity: 0.8,
          },
        };
      });
      chart.setOption(Object.assign({}, baseOption, {
        tooltip,
        series: [{ type: "boxplot", data: boxData, boxWidth: [7, 22] }],
      }), true);
    } else {
      chart.setOption(Object.assign({}, baseOption, {
        tooltip,
        series: [{
          type: "bar",
          data: rows.map((r) => {
            const sel = dimSelected(dim, r.key);
            return {
              value: r.mean,
              itemStyle: {
                color: dimColor(dim, r.key),
                borderColor: sel ? "#111827" : "transparent",
                borderWidth: sel ? 2 : 0,
                borderRadius: [0, 4, 4, 0],
              },
            };
          }),
          barMaxWidth: 18,
          emphasis: { focus: "series", itemStyle: { shadowBlur: 8, shadowColor: "rgba(0,0,0,.18)" } },
        }],
      }), true);
    }
    chart.off("click");
    chart.on("click", (p) => {
      const r = rows[p.dataIndex];
      if (!r) return;
      setDimFilter(dim, r.key);
      render();
    });
    if (!dimCharts.has(dim)) dimCharts.set(dim, chart);
  }

  /* ---------- Exportação dos gráficos (CSV dos dados e PNG da imagem) ---------- */

  function downloadBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
  }

  function filterSummary() {
    const bits = [];
    bits.push(state.classe === "all" ? "uso: todos" : "uso: " + usoName(state.classe));
    bits.push(state.bm === "all" ? "bioma: todos" : "bioma: " + biomeName(state.bm));
    bits.push(state.uf ? "UF: " + state.uf : "UF: todas");
    bits.push(state.mun ? "município: " + munName(state.mun) : "município: todos");
    bits.push(state.ano === "all" ? "ano: todos" : "ano: " + state.ano);
    if (state.cosRange !== "all") bits.push("estoque: " + cosRangeLabel(state.cosRange));
    if (state.munSearch.trim()) bits.push('busca de município: "' + state.munSearch.trim() + '"');
    return bits.join(" · ");
  }

  function exportName(dim, ext) {
    const parts = ["treinamento", DIM_FILE[dim] || dim];
    if (state.classe !== "all") parts.push("uso-" + state.classe);
    if (state.bm !== "all") parts.push("bioma-" + state.bm);
    if (state.uf) parts.push(state.uf);
    if (state.mun) parts.push("mun-" + state.mun);
    if (state.ano !== "all") parts.push("ano-" + state.ano);
    if (state.cosRange !== "all") parts.push("estoque-" + state.cosRange);
    const d = new Date();
    const stamp = d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
    return parts.join("_") + "_" + stamp + "." + ext;
  }

  const csvField = (v) => {
    const s = String(v == null ? "" : v);
    return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  // CSV em pt-BR: separador ";" e vírgula decimal (abre direto no Excel).
  const csvNum = (v) => (v == null || !isFinite(v) ? "" : Number(v).toFixed(2).replace(".", ","));

  function exportDimCsv(dim) {
    const rec = lastDim.get(dim);
    if (!rec || !rec.rows.length) {
      window.alert("Este gráfico não tem dados no recorte atual.");
      return;
    }
    const style = rec.chartType === "box" ? "boxplot" : "barras";
    const lines = [
      "# Amostras de Treinamento — MapBiomas (C4 / Estoque de COS)",
      "# Gráfico: " + DIM_TITLE[dim],
      "# Métrica: Estoque de COS observado (t/ha); apenas amostras com Estoque de COS > 0",
      "# Estilo: " + style,
      "# Recorte: " + filterSummary(),
      "# Gerado em: " + new Date().toLocaleString("pt-BR"),
      "grupo;n;min;media;mediana;q1;q3;max;selecionado",
    ];
    rec.rows.forEach((r) => {
      lines.push([
        csvField(dimLabel(dim, r.key)),
        String(r.n),
        csvNum(r.min),
        csvNum(r.mean),
        csvNum(r.median),
        csvNum(r.q1),
        csvNum(r.q3),
        csvNum(r.max),
        dimSelected(dim, r.key) ? "sim" : "não",
      ].join(";"));
    });
    downloadBlob(
      exportName(dim, "csv"),
      new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" })
    );
  }

  function exportDimPng(dim) {
    const cfg = DIM_CONFIG[dim];
    const chart = dimCharts.get(dim) ||
      (cfg && echarts.getInstanceByDom(document.getElementById(cfg.id)));
    const rec = lastDim.get(dim);
    if (!chart || !rec || !rec.rows.length) {
      window.alert("Este gráfico não tem dados no recorte atual.");
      return;
    }
    const c = getComputedStyle(document.documentElement);
    const surface = c.getPropertyValue("--surface").trim() || "#ffffff";
    const text = c.getPropertyValue("--text").trim() || "#191919";
    const text2 = c.getPropertyValue("--text-2").trim() || "#5f6b76";
    const ratio = 2;
    const dataUrl = chart.getDataURL({ type: "png", pixelRatio: ratio, backgroundColor: surface });
    const img = new Image();
    img.onload = () => {
      const pad = 24 * ratio;
      const titleSize = 16 * ratio;
      const subSize = 11 * ratio;
      const gap = 6 * ratio;
      const header = pad + titleSize + gap + subSize + pad * 0.7;
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height + header;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = surface;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = text;
      ctx.font = "700 " + titleSize + "px system-ui, sans-serif";
      ctx.fillText(
        DIM_TITLE[dim] + " — Estoque de COS " + (rec.chartType === "box" ? "por grupo (boxplot)" : "médio") + " (t/ha)",
        pad, pad + titleSize * 0.85
      );
      ctx.fillStyle = text2;
      ctx.font = subSize + "px system-ui, sans-serif";
      ctx.fillText(
        filterSummary() + " · n = " + fmt0(rec.rows.reduce((a, r) => a + r.n, 0)) + " amostras",
        pad, pad + titleSize + gap + subSize * 0.82
      );
      ctx.drawImage(img, 0, header);
      canvas.toBlob((blob) => {
        if (blob) downloadBlob(exportName(dim, "png"), blob);
      }, "image/png");
    };
    img.onerror = () => window.alert("Não foi possível gerar a imagem deste gráfico.");
    img.src = dataUrl;
  }

  function openEditor(dim) {
    const rec = lastDim.get(dim);
    if (!rec || !rec.rows.length) {
      window.alert("Este gráfico não tem dados no recorte atual.");
      return;
    }
    const c = getComputedStyle(document.documentElement);
    const rows = rec.rows.map((r) => ({
      label: dimLabel(dim, r.key),
      n: r.n,
      min: r.min,
      q1: r.q1,
      median: r.median,
      q3: r.q3,
      max: r.max,
      mean: r.mean,
      color: toHexColor(dimColor(dim, r.key)) || "#8c3b1e",
    }));
    const payload = {
      v: 1,
      dim,
      title: DIM_TITLE[dim],
      subtitle: filterSummary() + " · n = " +
        fmt0(rows.reduce((a, r) => a + r.n, 0)) + " amostras",
      axisName: "t/ha",
      chartType: rec.chartType,
      fileBase: exportName(dim, "csv").replace(/\.csv$/, ""),
      rows,
      theme: {
        surface: c.getPropertyValue("--surface").trim() || "#ffffff",
        panel: c.getPropertyValue("--surface-2").trim() || "#f7f4f1",
        border: c.getPropertyValue("--border").trim() || "#e2ddd8",
        text: c.getPropertyValue("--text").trim() || "#191919",
        text2: c.getPropertyValue("--text-2").trim() || "#5f6b76",
        grid: c.getPropertyValue("--grid").trim() || "#e6eaee",
        brown: c.getPropertyValue("--ui-brown").trim() || "#8c3b1e",
      },
    };
    const url = new URL("chart_editor.html", location.href).href +
      "#d=" + encodeURIComponent(JSON.stringify(payload));
    const win = window.open(url, "_blank");
    if (!win) {
      window.alert("O navegador bloqueou a nova aba. Permita pop-ups para este site e tente novamente.");
    }
  }

  function bindExports() {
    document.addEventListener("click", (e) => {
      const edit = e.target.closest("[data-edit]");
      if (edit) {
        if (DIM_CONFIG[edit.dataset.edit]) openEditor(edit.dataset.edit);
        return;
      }
      const btn = e.target.closest("[data-export]");
      if (!btn) return;
      const dim = btn.dataset.export;
      if (!DIM_CONFIG[dim]) return;
      if (btn.dataset.kind === "png") exportDimPng(dim);
      else exportDimCsv(dim);
    });
  }

  function renderUseTable() {
    const table = document.getElementById("trGroupTable");
    if (!table) return;
    const pts = filtered("classe").filter((p) => p.cos > 0);
    const groups = new Map();
    pts.forEach((p) => {
      const key = String(p.classe);
      const g = groups.get(key) || { n: 0, sum: 0, vals: [] };
      g.n++;
      g.sum += p.cos;
      g.vals.push(p.cos);
      groups.set(key, g);
    });
    const rows = Array.from(groups.entries()).map(([key, g]) => {
      const v = g.vals.slice().sort((a, b) => a - b);
      return {
        key, n: g.n, mean: g.sum / g.n,
        min: v[0], max: v[v.length - 1], median: quantile(v, 0.5),
      };
    }).sort((a, b) => b.mean - a.mean);
    if (!rows.length) {
      table.innerHTML = '<tbody><tr><td class="muted">Sem amostras no recorte.</td></tr></tbody>';
      return;
    }
    const head = "<thead><tr><th>Uso</th><th class='num'>n</th>" +
      "<th class='num'>Mín</th><th class='num'>Média</th>" +
      "<th class='num'>Máx</th><th class='num'>Mediana</th></tr></thead>";
    const body = rows.map((r) => {
      const sel = state.classe !== "all" && Number(state.classe) === Number(r.key);
      return "<tr class='" + (sel ? "sel" : "") + "'>" +
        "<td><span class='tr-dot' style='background:" + usoColor(r.key) + "'></span> " +
        esc(usoName(r.key)) + "</td>" +
        "<td class='num'>" + fmt0(r.n) + "</td>" +
        "<td class='num'>" + fmt1(r.min) + "</td>" +
        "<td class='num em'>" + fmt1(r.mean) + "</td>" +
        "<td class='num'>" + fmt1(r.max) + "</td>" +
        "<td class='num'>" + fmt1(r.median) + "</td></tr>";
    }).join("");
    table.innerHTML = head + "<tbody>" + body + "</tbody>";
  }

  function renderYearTable() {
    const table = document.getElementById("trYearTable");
    if (!table) return;
    const pts = filtered("ano").filter((p) => p.cos > 0);
    const groups = new Map();
    pts.forEach((p) => {
      const key = String(p.ano);
      const g = groups.get(key) || { n: 0, sum: 0, vals: [] };
      g.n++;
      g.sum += p.cos;
      g.vals.push(p.cos);
      groups.set(key, g);
    });
    const rows = Array.from(groups.entries()).map(([key, g]) => {
      const v = g.vals.slice().sort((a, b) => a - b);
      return {
        key, n: g.n, mean: g.sum / g.n,
        min: v[0], max: v[v.length - 1], median: quantile(v, 0.5),
      };
    }).sort((a, b) => Number(a.key) - Number(b.key));
    if (!rows.length) {
      table.innerHTML = '<tbody><tr><td class="muted">Sem amostras no recorte.</td></tr></tbody>';
      return;
    }
    const head = "<thead><tr><th>Ano</th><th class='num'>n</th>" +
      "<th class='num'>Mín</th><th class='num'>Média</th>" +
      "<th class='num'>Máx</th><th class='num'>Mediana</th></tr></thead>";
    const body = rows.map((r) => {
      const sel = state.ano !== "all" && Number(state.ano) === Number(r.key);
      return "<tr class='" + (sel ? "sel" : "") + "'>" +
        "<td><b>" + esc(r.key) + "</b></td>" +
        "<td class='num'>" + fmt0(r.n) + "</td>" +
        "<td class='num'>" + fmt1(r.min) + "</td>" +
        "<td class='num em'>" + fmt1(r.mean) + "</td>" +
        "<td class='num'>" + fmt1(r.max) + "</td>" +
        "<td class='num'>" + fmt1(r.median) + "</td></tr>";
    }).join("");
    table.innerHTML = head + "<tbody>" + body + "</tbody>";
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
      "</b> classes · <b>" + fmt0(zeros) + "</b> com Estoque de COS 0.<br>" +
      "Média (Estoque de COS > 0): <b>" + (mean == null ? "—" : fmt1(mean)) +
      " t/ha</b> · mediana <b>" + fmt1(quantile(vals, 0.5)) + "</b>.";
    renderMap(pts);
    renderLegend(pts);
    ["use", "biome", "uf", "mun", "year"].forEach(renderDimChart);
    renderUseTable();
    renderYearTable();
    renderActiveFilters();
    const ufs = new Set(pts.map((p) => p.uf).filter(Boolean)).size;
    const bms = new Set(pts.map((p) => p.bm)).size;
    const mus = new Set(pts.map((p) => p.mun).filter(Boolean)).size;
    const min = vals.length ? Math.min.apply(null, vals) : null;
    const meanTxt = mean == null ? "—" : fmt1(mean);
    const minTxt = min == null ? "—" : fmt1(min);
    const maxTxt = max == null ? "—" : fmt1(max);
    const stat = (value, label) =>
      '<span class="tr-stat"><b>' + value + "</b><small>" + label + "</small></span>";
    const statRow = (label, items) =>
      '<div class="tr-stat-row"><span class="tr-stat-row-label">' + label +
      '</span><div class="tr-stat-items">' + items.join("") + "</div></div>";
    $("#trGeneralStats").innerHTML =
      statRow("Amostras", [
        stat(fmt0(pts.length), "no filtro"),
        stat(fmt0(pos.length), "Estoque de COS > 0"),
        stat(fmt0(zeros), "Estoque de COS = 0"),
      ]) +
      statRow("Recorte", [
        stat(fmt0(ufs), "UFs"),
        stat(fmt0(bms), "biomas"),
        stat(fmt0(mus), "municípios"),
        stat(fmt0(classCount), "usos"),
      ]) +
      statRow("Estoque de COS (t/ha)", [
        stat(minTxt, "mín"),
        stat(meanTxt, "média"),
        stat(maxTxt, "máx"),
        stat(fmt1(quantile(vals, 0.5)), "mediana"),
        stat(fmt1(quantile(vals, 0.9)), "p90"),
      ]);
    setSelectedView(!!state.selected);
    renderPoint(state.selected);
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
    const range = $("#trCosRange");
    if (range) {
      range.innerHTML = COS_RANGES.map((r) =>
        "<option value='" + r.key + "'>" + esc(r.label) + "</option>").join("");
      range.value = "all";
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
    const cosRange = $("#trCosRange");
    if (cosRange) {
      cosRange.addEventListener("change", (e) => {
        state.cosRange = e.target.value;
        render();
      });
    }
    const munSearch = $("#trMunSearch");
    if (munSearch) {
      munSearch.addEventListener("input", (e) => {
        state.munSearch = e.target.value;
        renderDimChart("mun");
      });
    }
    $("#trColor").addEventListener("change", (e) => {
      state.color = e.target.value;
      renderMap(filtered());
      renderLegend(filtered());
    });
    $("#trBase").addEventListener("change", (e) => {
      state.base = e.target.value;
      renderMap(filtered());
    });
    $$(".tr-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.chartType = btn.dataset.chart;
        $$(".tr-toggle").forEach((b) => {
          const on = b.dataset.chart === state.chartType;
          b.classList.toggle("active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        ["use", "biome", "uf", "mun", "year"].forEach(renderDimChart);
      });
    });
    const active = $("#trActiveFilters");
    if (active) {
      active.addEventListener("click", (e) => {
        const b = e.target.closest("[data-clear]");
        if (!b) return;
        clearDim(b.dataset.clear);
        render();
      });
    }
    $("#trClear").addEventListener("click", clearSelection);
  }

  function show() {
    ensureMap();
    map.invalidateSize();
    render();
    dimCharts.forEach((ch) => ch.resize());
  }

  function init() {
    buildSelects();
    ensureMap();
    bind();
    bindExports();
    render();
    window.TRAINING_APP = { show, resize: () => map && map.invalidateSize() };
    if (!$("#trainingApp").hidden) {
      requestAnimationFrame(show);
    }
  }

  init();
})();
