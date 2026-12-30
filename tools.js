/* Ferramentas — gerador de imagens dos mapas de solo do MapBiomas */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const API = "https://prd.plataforma.mapbiomas.org/api/v1";
  const TENANT = "mapbiomas";
  const PROJECT = "brazil";
  const TERRITORY = "0582a562-7ef9-419c-8d0f-02622b631f6b"; // Brasil (IBGE 2025)
  // Extremos do Brasil (N 5,27 / S -33,75 / O -73,99 / L -34,79) + folga de 0,25°
  const BRAZIL = { w: -74.25, s: -34.0, e: -34.55, n: 5.55 };

  const TYPE_LABEL = { 210: "Região", 214: "Estado", 230: "Município", 4: "Bioma" };
  const TYPE_PLURAL = { 210: "regiões", 214: "estados", 230: "municípios", 4: "biomas" };

  const DEPTHS_FINE = [
    ["000_010", "0–10 cm"], ["010_020", "10–20 cm"], ["020_030", "20–30 cm"],
    ["030_040", "30–40 cm"], ["040_050", "40–50 cm"], ["050_060", "50–60 cm"],
    ["060_070", "60–70 cm"], ["070_080", "70–80 cm"], ["080_090", "80–90 cm"],
    ["090_100", "90–100 cm"],
  ];

  const DEPTHS_TEXTURAL = [
    ["000_010", "0–10 cm"], ["000_020", "0–20 cm"], ["000_030", "0–30 cm"],
    ["020_040", "20–40 cm"], ["030_060", "30–60 cm"], ["060_100", "60–100 cm"],
  ];

  const VOLUMES = [["50", "50%"], ["90", "90%"]];

  const OV_DEFS = {
    brazil: { name: "Brasil", categoryId: 213, color: "#000000" },
    biomes: { name: "Biomas", categoryId: 4, color: "#000000" },
    states: { name: "Estados", categoryId: 214, color: "#000000" },
    regions: { name: "Regiões", categoryId: 210, color: "#000000" },
  };

  // A legenda da pedregosidade traz frases longas; encurtamos para caber no mapa.
  const STONE_LABELS = {
    1: "0–10 cm", 2: "10–20 cm", 3: "20–30 cm", 4: "30–40 cm", 5: "40–50 cm",
    6: "50–60 cm", 7: "60–70 cm", 8: "70–80 cm", 9: "80–90 cm", 10: "90–100 cm",
    11: "não atingido até 100 cm",
  };

  const LAYERS = {
    cos: {
      name: "Estoque de COS",
      subtheme: "soil_soil_organic_carbon_stock",
      legend: "soil_soil_organic_carbon_stock_mapbiomas_soil_organic_carbon_stock",
      year: true,
    },
    sand: {
      name: "Areia",
      subtheme: "soil_sand_fraction",
      legend: "soil_sand_fraction_mapbiomas_sand",
      depths: DEPTHS_FINE,
    },
    silt: {
      name: "Silte",
      subtheme: "soil_silt_fraction",
      legend: "soil_silt_fraction_mapbiomas_silt",
      depths: DEPTHS_FINE,
    },
    clay: {
      name: "Argila",
      subtheme: "soil_clay_fraction",
      legend: "soil_clay_fraction_mapbiomas_clay",
      depths: DEPTHS_FINE,
    },
    tgroup: {
      name: "Grupo textural",
      subtheme: "soil_textural_group",
      legend: "soil_textural_group_mapbiomas_textural_group",
      depths: DEPTHS_TEXTURAL,
    },
    tsubgroup: {
      name: "Subgrupo textural",
      subtheme: "soil_textural-subgroup-dv4fbh",
      legend: "textural-subgroup-71a1fff2-826a-40a4-89e9-821daf156010",
      depths: DEPTHS_TEXTURAL,
    },
    tclass: {
      name: "Classe textural",
      subtheme: "soil_textural_class",
      legend: "soil_textural_class_mapbiomas_textural_class",
      depths: DEPTHS_TEXTURAL,
    },
    stoniness: {
      name: "Pedregosidade",
      subtheme: "soil_stoniness",
      legend: "soil_stoniness_mapbiomas_depth_to_stoniness",
      volume: true,
    },
  };

  const state = {
    map: null,
    rect: null,
    drawing: false,
    dragStart: null,
    bounds: Object.assign({}, BRAZIL),
    year: 2025,
    width: 1600,
    layer: "cos",
    depth: "000_010",
    volume: "50",
    classes: [],
    overlay: null,
    overlayName: "",
    canvas: null,
    busy: false,
    categoryId: 213,
    territories: [],
    territory: null,       // { id, name } — recorte oficial da plataforma
    regionGeometry: null,  // GeoJSON do limite do território
    regionLayer: null,
    previewLayer: null,
    previewSeq: 0,
    previewTimer: 0,
    overlayCats: { biomes: false, states: false, regions: false },
    overlayGeo: {},
    overlayJobs: {},
    overlayLayers: {},
    gifBusy: false,
    gifBlob: null,
    gifName: "",
    toolView: "gen",
    charts: [],
    scales: [],
    chartUso: null,
    chartsReady: false,
    chartsYear: 2025,
    usoSelected: null,
    texCompUses: null,
    texGroups: null,
    samplesAllYears: true,
    chartMap: {},
  };

  const fmtB = (v) => Number(v).toFixed(3);

  const layer = () => LAYERS[state.layer] || LAYERS.cos;

  function depthLabel() {
    const d = (layer().depths || []).find((x) => x[0] === state.depth);
    return d ? d[1] : "";
  }

  function legendTitle() {
    const L = layer();
    const parts = [L.name];
    if (L.depths) parts.push(depthLabel());
    if (L.volume) parts.push("volume " + state.volume + "%");
    if (L.year) parts.push(String(state.year));
    return parts.join(" — ");
  }

  function exportName() {
    const L = layer();
    const parts = ["mapbiomas", state.layer];
    if (L.depths) parts.push(state.depth.replace("_", "-"));
    if (L.volume) parts.push(state.volume);
    return parts.join("_") + ".png";
  }

  function api(url) {
    return fetch(url, { headers: { "tenant-id": TENANT } }).then((r) => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r;
    });
  }

  function downloadBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  function blobImage(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("imagem inválida")); };
      img.src = url;
    });
  }

  function ensureShp() {
    if (window.shp) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/shpjs@6.0.1/dist/shp.min.js";
      s.onload = resolve;
      s.onerror = () => reject(new Error("não foi possível carregar o leitor de shapefile"));
      document.body.appendChild(s);
    });
  }

  function initMap() {
    if (state.map) return;
    const map = L.map("toolMap", { minZoom: 3, maxZoom: 16 }).setView([-15, -52], 4);
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { attribution: "© Esri, Maxar, Earthstar Geographics", maxZoom: 18 }
    ).addTo(map);
    const b = state.bounds;
    state.rect = L.rectangle([[b.s, b.w], [b.n, b.e]], {
      color: "#f59e0b", weight: 2, fill: false, dashArray: "7 5",
    }).addTo(map);
    map.fitBounds(state.rect.getBounds(), { padding: [10, 10] });
    map.on("mousedown", startDraw);
    map.on("mousemove", moveDraw);
    map.on("mouseup", endDraw);
    state.map = map;
    updateBoundsUI();
  }

  function startDraw(e) {
    if (!state.drawing) return;
    state.dragStart = e.latlng;
    state.rect.setBounds(L.latLngBounds(e.latlng, e.latlng));
    state.map.dragging.disable();
  }

  function moveDraw(e) {
    if (!state.drawing || !state.dragStart) return;
    state.rect.setBounds(L.latLngBounds(state.dragStart, e.latlng));
  }

  function endDraw() {
    if (!state.drawing || !state.dragStart) return;
    const b = state.rect.getBounds();
    if (b.isValid() && b.getNorth() - b.getSouth() > 0.001 && b.getEast() - b.getWest() > 0.001) {
      state.bounds = { w: b.getWest(), s: b.getSouth(), e: b.getEast(), n: b.getNorth() };
    }
    state.dragStart = null;
    state.map.dragging.enable();
    setDrawing(false);
    updateBoundsUI();
    scheduleMapPreview();
  }

  function setDrawing(on) {
    state.drawing = on;
    const btn = $("#toolDraw");
    if (btn) {
      btn.textContent = on ? "Arraste o retângulo no mapa…" : "Desenhar recorte no mapa";
      btn.classList.toggle("active", on);
    }
    if (state.map) {
      state.map.getContainer().style.cursor = on ? "crosshair" : "";
      if (!on) state.map.dragging.enable();
    }
  }

  function updateBoundsUI() {
    const b = state.bounds;
    const txt = "Área: " + fmtB(b.w) + " / " + fmtB(b.s) + " / " + fmtB(b.e) + " / " + fmtB(b.n) + " (W/S/E/N)";
    if ($("#toolBounds")) $("#toolBounds").textContent = txt;
    const badge = $("#toolAreaBadge");
    if (badge) {
      const same = ["w", "s", "e", "n"].every((k) => Math.abs(b[k] - BRAZIL[k]) < 0.001);
      badge.textContent = same ? "Brasil inteiro" : "recorte ativo";
    }
  }

  function resetBrazil() {
    state.bounds = Object.assign({}, BRAZIL);
    if (state.map) {
      state.rect.setBounds([[BRAZIL.s, BRAZIL.w], [BRAZIL.n, BRAZIL.e]]);
      state.map.fitBounds(state.rect.getBounds(), { padding: [10, 10] });
    }
    updateBoundsUI();
    scheduleMapPreview();
  }

  function note(t) {
    const el = $("#toolTerritoryNote");
    if (el) el.textContent = t;
  }

  function clearTerritory() {
    state.territory = null;
    state.regionGeometry = null;
    if (state.regionLayer) {
      state.regionLayer.remove();
      state.regionLayer = null;
    }
  }

  function renderRegionLayer() {
    if (state.regionLayer) {
      state.regionLayer.remove();
      state.regionLayer = null;
    }
    if (!state.map || !state.regionGeometry) return;
    const outline = $("#toolRegionOutline");
    if (outline && !outline.checked) return;
    state.regionLayer = L.geoJSON(state.regionGeometry, {
      style: { color: "#7c2d12", weight: 2, fill: false, dashArray: "5 4" },
      interactive: false,
    }).addTo(state.map);
  }

  function resetToBrazil() {
    clearTerritory();
    resetBrazil();
    const type = $("#toolTerritoryType");
    const sel = $("#toolTerritory");
    const search = $("#toolTerritorySearchWrap");
    if (type) type.value = "213";
    if (sel) {
      sel.innerHTML = "";
      sel.add(new Option("Brasil inteiro", ""));
      sel.value = "";
      sel.disabled = false;
    }
    if (search) search.hidden = true;
    const input = $("#toolTerritorySearch");
    if (input) input.value = "";
    state.categoryId = 213;
    note("Escolha um bioma, estado ou município para recortar.");
  }

  async function loadTerritories(categoryId) {
    const sel = $("#toolTerritory");
    if (!sel) return;
    sel.disabled = true;
    sel.innerHTML = "";
    sel.add(new Option("Carregando…", ""));
    try {
      const q = new URLSearchParams({ categoryId: String(categoryId), pageSize: "200" });
      const res = await api(API + "/" + PROJECT + "/territories?" + q.toString());
      const j = await res.json();
      const items = (j.territories || []).filter((t) => Number(t.categoryId) === Number(categoryId));
      state.territories = items;
      sel.innerHTML = "";
      sel.add(new Option("Brasil inteiro", ""));
      items.forEach((t) => sel.add(new Option(t.name, t.id)));
      sel.value = "";
      note(items.length + " " + (TYPE_PLURAL[categoryId] || "territórios") + " disponíveis.");
    } catch (e) {
      sel.innerHTML = "";
      sel.add(new Option("Falha ao carregar", ""));
      note("Falha ao listar territórios: " + (e.message || e));
    } finally {
      sel.disabled = false;
    }
  }

  async function searchMunicipalities(term) {
    const sel = $("#toolTerritory");
    if (!sel) return;
    if (term.length < 3) {
      sel.innerHTML = "";
      sel.add(new Option("Digite ao menos 3 letras…", ""));
      note("Busque um município pelo nome (mín. 3 letras).");
      return;
    }
    sel.disabled = true;
    sel.innerHTML = "";
    sel.add(new Option("Buscando…", ""));
    try {
      const q = new URLSearchParams({ categoryId: "230", search: term, pageSize: "50" });
      const res = await api(API + "/" + PROJECT + "/territories?" + q.toString());
      const j = await res.json();
      const items = (j.territories || []).filter((t) => Number(t.categoryId) === 230);
      state.territories = items;
      sel.innerHTML = "";
      sel.add(new Option("Brasil inteiro", ""));
      items.forEach((t) => sel.add(new Option(t.name, t.id)));
      sel.value = "";
      note(items.length ? items.length + " município(s) encontrado(s)." : "Nenhum município encontrado.");
    } catch (e) {
      sel.innerHTML = "";
      sel.add(new Option("Falha na busca", ""));
      note("Falha ao buscar municípios: " + (e.message || e));
    } finally {
      sel.disabled = false;
    }
  }

  async function selectTerritory(id) {
    if (!id) {
      clearTerritory();
      resetBrazil();
      note("Brasil inteiro — recorte padrão.");
      return;
    }
    const item = state.territories.find((t) => t.id === id);
    state.territory = { id: id, name: item ? item.name : "Território" };
    note("Carregando limite de " + state.territory.name + "…");
    try {
      const q = new URLSearchParams({ territoryId: id });
      const res = await api(API + "/" + PROJECT + "/territories/bounds?" + q.toString());
      const j = await res.json();
      const ring = j.bounds && j.bounds.coordinates && j.bounds.coordinates[0];
      if (!ring || !ring.length) throw new Error("limite não encontrado");
      const lons = ring.map((p) => p[0]);
      const lats = ring.map((p) => p[1]);
      state.bounds = {
        w: Math.min.apply(null, lons),
        s: Math.min.apply(null, lats),
        e: Math.max.apply(null, lons),
        n: Math.max.apply(null, lats),
      };
      if (state.map) {
        state.rect.setBounds([[state.bounds.s, state.bounds.w], [state.bounds.n, state.bounds.e]]);
        state.map.fitBounds(state.rect.getBounds(), { padding: [10, 10] });
      }
      updateBoundsUI();
    } catch (e) {
      clearTerritory();
      note("Falha ao carregar o limite: " + (e.message || e));
      return;
    }
    try {
      const q = new URLSearchParams({ territoryId: id, simplify: "false" });
      const res = await api(API + "/" + PROJECT + "/territories/geometry?" + q.toString());
      const j = await res.json();
      state.regionGeometry = j.geometry || null;
    } catch (e) {
      state.regionGeometry = null;
    }
    renderRegionLayer();
    const label = TYPE_LABEL[state.categoryId] || "Território";
    note(label + ": " + state.territory.name + " — recorte aplicado.");
    scheduleMapPreview();
  }

  function renderClasses() {
    const box = $("#toolClasses");
    if (!box) return;
    box.innerHTML = "";
    state.classes.forEach((c, i) => {
      const row = document.createElement("div");
      row.className = "tool-class";
      const label = document.createElement("label");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.dataset.class = String(i);
      check.checked = !!c.enabled;
      const span = document.createElement("span");
      span.textContent = c.label;
      label.appendChild(check);
      label.appendChild(span);
      const color = document.createElement("input");
      color.type = "color";
      color.dataset.color = String(i);
      color.value = /^#[0-9a-f]{6}$/i.test(c.color || "") ? c.color : "#999999";
      color.title = "Cor da classe";
      row.appendChild(label);
      row.appendChild(color);
      box.appendChild(row);
    });
  }

  async function loadLegend() {
    const L = layer();
    const key = L.legend;
    const res = await api(API + "/" + PROJECT + "/legends/by/key/" + encodeURIComponent(key));
    const j = await res.json();
    if (layer().legend !== key) return; // trocou de camada durante o carregamento
    const items = (j.legend && j.legend.items ? j.legend.items : [])
      .filter((x) => x.pixelValue != null && Number(x.pixelValue) > 0)
      .sort((a, b) => Number(a.pixelValue) - Number(b.pixelValue));
    state.classes = items.map((x) => {
      const pv = Number(x.pixelValue);
      const raw = (x.name && (x.name["pt-BR"] || x.name["en-US"])) || ("Classe " + x.pixelValue);
      return {
        pv: pv,
        label: (L.volume && STONE_LABELS[pv]) || raw,
        color: x.color || "#999999",
        defaultColor: x.color || "#999999",
        enabled: true,
      };
    });
    renderClasses();
    scheduleMapPreview();
  }

  function resetColors() {
    state.classes.forEach((c) => { c.color = c.defaultColor; });
    renderClasses();
    scheduleMapPreview();
  }

  function ringForBounds() {
    const b = state.bounds;
    return [[[b.w, b.s], [b.w, b.n], [b.e, b.n], [b.e, b.s], [b.w, b.s]]];
  }

  function composedImageUrl(width, year) {
    const L = layer();
    const selected = state.classes.filter((c) => c.enabled);
    const q = new URLSearchParams();
    q.set("territoryId", state.territory ? state.territory.id : TERRITORY);
    q.set("subthemeKey", L.subtheme);
    q.set("legendKey", L.legend);
    q.set("year", String(year || state.year));
    q.set("dimensions", String(width || state.width));
    q.set("bounds", JSON.stringify(ringForBounds()));
    if (L.depths) q.set("filters", JSON.stringify({ depth: state.depth }));
    else if (L.volume) q.set("filters", JSON.stringify({ volume: state.volume }));
    // Repetir pixelValue pede todas as classes numa única imagem já composta.
    selected.forEach((c) => q.append("pixelValue", String(c.pv)));
    return API + "/" + PROJECT + "/maps/image.png?" + q.toString();
  }

  function hexRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function recolorClasses(ctx, W, H, changes) {
    if (!changes.size) return;
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      const to = changes.get(key);
      if (to) {
        d[i] = to[0];
        d[i + 1] = to[1];
        d[i + 2] = to[2];
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  async function renderRaster(width, onProgress, year) {
    const selected = state.classes.filter((c) => c.enabled);
    if (!selected.length) throw new Error("Selecione pelo menos uma classe.");
    if (onProgress) onProgress("Recebendo o mapa…");
    const res = await api(composedImageUrl(width, year));
    const img = await blobImage(await res.blob());

    const W = img.width;
    const H = img.height;
    const composed = document.createElement("canvas");
    composed.width = W;
    composed.height = H;
    const ctx = composed.getContext("2d");
    ctx.drawImage(img, 0, 0, W, H);

    // Aplica as cores alteradas pelo usuário (a API devolve as cores padrão).
    const changes = new Map();
    selected.forEach((c) => {
      const from = hexRgb(c.defaultColor);
      const to = hexRgb(c.color);
      if (from && to) {
        const fk = (from[0] << 16) | (from[1] << 8) | from[2];
        const tk = (to[0] << 16) | (to[1] << 8) | to[2];
        if (fk !== tk) changes.set(fk, to);
      }
    });
    recolorClasses(ctx, W, H, changes);

    if (onProgress) onProgress("Corrigindo a projeção…");
    const soil = warpToMercator(composed, W, H);
    const MW = soil.width;
    const MH = soil.height;
    const out = document.createElement("canvas");
    out.width = MW;
    out.height = MH;
    const octx = out.getContext("2d");

    // A API recorta o raster com a geometria dela, que não coincide exatamente
    // com a linha do território. Cortamos o raster pela mesma geometria usada
    // no contorno, para ele não passar da delimitação.
    octx.save();
    if (state.regionGeometry) {
      octx.beginPath();
      pathGeometry(octx, state.regionGeometry, MW, MH);
      octx.clip("evenodd");
    }
    octx.drawImage(soil, 0, 0);
    octx.restore();
    return { canvas: out, selected: selected };
  }

  function scheduleMapPreview() {
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(updateMapPreview, 500);
  }

  async function updateMapPreview() {
    if (!state.map || !state.classes.length) return;
    const seq = (state.previewSeq || 0) + 1;
    state.previewSeq = seq;
    try {
      const { canvas } = await renderRaster(600);
      if (seq !== state.previewSeq || !state.map) return;
      if (state.previewLayer) {
        state.previewLayer.remove();
        state.previewLayer = null;
      }
      state.previewLayer = L.imageOverlay(
        canvas.toDataURL("image/png"),
        [[state.bounds.s, state.bounds.w], [state.bounds.n, state.bounds.e]],
        { interactive: false, opacity: 1 }
      ).addTo(state.map);
      bringOverlaysToFront();
    } catch (e) {
      /* prévia é opcional; mantém o mapa base */
    }
  }

  function ovNote(t) {
    const el = $("#toolOvNote");
    if (el) el.textContent = t;
  }

  function capKey(k) {
    return k.charAt(0).toUpperCase() + k.slice(1);
  }

  function ovStyle(key) {
    const colorEl = $("#toolOv" + capKey(key) + "Color");
    const widthEl = $("#toolOv" + capKey(key) + "Width");
    const fillEl = $("#toolOvFill");
    const fillColorEl = $("#toolFillColor");
    const fillOpacityEl = $("#toolFillOpacity");
    const color = (colorEl && colorEl.value) || OV_DEFS[key].color;
    const width = Math.max(0.5, Number(widthEl && widthEl.value) || 1.5);
    const pct = Number(fillOpacityEl && fillOpacityEl.value);
    return {
      color: color,
      width: width,
      fill: !!(fillEl && fillEl.checked),
      fillColor: (fillColorEl && fillColorEl.value) || "#111827",
      fillAlpha: Math.min(1, Math.max(0, (Number.isFinite(pct) ? pct : 18) / 100)),
    };
  }

  function refreshCategoryStyles() {
    Object.keys(state.overlayLayers).forEach((k) => {
      const st = ovStyle(k);
      state.overlayLayers[k].setStyle({
        color: st.color,
        weight: st.width,
        fill: st.fill,
        fillColor: st.fillColor,
        fillOpacity: st.fillAlpha,
      });
    });
  }

  function bringOverlaysToFront() {
    Object.keys(state.overlayLayers).forEach((k) => {
      if (state.overlayLayers[k]) state.overlayLayers[k].bringToFront();
    });
    if (state.rect) state.rect.bringToFront();
    if (state.regionLayer) state.regionLayer.bringToFront();
  }

  function loadCategoryOverlays(key) {
    if (state.overlayGeo[key]) return Promise.resolve(state.overlayGeo[key]);
    if (state.overlayJobs[key]) return state.overlayJobs[key];
    const def = OV_DEFS[key];
    state.overlayJobs[key] = (async () => {
      const q = new URLSearchParams({ categoryId: String(def.categoryId), pageSize: "200" });
      const list = await (await api(API + "/" + PROJECT + "/territories?" + q.toString())).json();
      const items = (list.territories || []).filter((t) => Number(t.categoryId) === def.categoryId);
      const features = await Promise.all(items.map(async (t) => {
        try {
          const gq = new URLSearchParams({ territoryId: t.id, simplify: "true" });
          const res = await api(API + "/" + PROJECT + "/territories/geometry?" + gq.toString());
          const j = await res.json();
          return j.geometry ? { type: "Feature", properties: { name: t.name }, geometry: j.geometry } : null;
        } catch (e) {
          return null;
        }
      }));
      const fc = { type: "FeatureCollection", features: features.filter(Boolean) };
      state.overlayGeo[key] = fc;
      return fc;
    })().finally(() => { delete state.overlayJobs[key]; });
    return state.overlayJobs[key];
  }

  function renderCategoryOverlay(key) {
    if (state.overlayLayers[key]) {
      state.overlayLayers[key].remove();
      delete state.overlayLayers[key];
    }
    if (!state.overlayCats[key] || !state.overlayGeo[key] || !state.map) return;
    const st = ovStyle(key);
    state.overlayLayers[key] = L.geoJSON(state.overlayGeo[key], {
      style: {
        color: st.color, weight: st.width, fill: st.fill,
        fillColor: st.fillColor, fillOpacity: st.fillAlpha, interactive: false,
      },
    }).addTo(state.map);
    bringOverlaysToFront();
  }

  async function toggleCategoryOverlay(key, on) {
    state.overlayCats[key] = on;
    if (!on) {
      renderCategoryOverlay(key);
      ovNote("Aparecem no mapa e no PNG, além do recorte selecionado.");
      return;
    }
    ovNote("Carregando contornos de " + OV_DEFS[key].name.toLowerCase() + "…");
    try {
      await loadCategoryOverlays(key);
      renderCategoryOverlay(key);
      const n = (state.overlayGeo[key].features || []).length;
      ovNote(OV_DEFS[key].name + ": " + n + " contorno" + (n === 1 ? "" : "s") + ".");
    } catch (e) {
      const id = "toolOv" + key.charAt(0).toUpperCase() + key.slice(1);
      const cb = $("#" + id);
      if (cb) cb.checked = false;
      state.overlayCats[key] = false;
      ovNote("Falha ao carregar " + OV_DEFS[key].name.toLowerCase() + ": " + (e.message || e));
    }
  }

  function drawCategoryOverlays(ctx, W, H) {
    const keys = Object.keys(OV_DEFS).filter((k) => state.overlayCats[k] && state.overlayGeo[k]);
    if (!keys.length) return;
    const fillAll = $("#toolOvFill") ? $("#toolOvFill").checked : false;
    keys.forEach((key) => {
      const geo = state.overlayGeo[key];
      const st = ovStyle(key);
      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.width;
      (geo.features || []).forEach((f) => strokeGeometry(
        ctx, f.geometry, W, H, fillAll, st.color, st.fillColor, st.fillAlpha
      ));
      ctx.restore();
    });
  }

  async function generate() {
    if (state.busy) return;
    const selected = state.classes.filter((c) => c.enabled);
    if (!selected.length) {
      status("Selecione pelo menos uma classe.");
      return;
    }
    if (!state.map) initMap();
    state.busy = true;
    $("#toolGenerate").disabled = true;
    $("#toolDownload").disabled = true;
    const statusEl = $("#toolStatus");
    const set = (s) => { if (statusEl) statusEl.textContent = s; };
    set("Gerando " + selected.length + " classes em " + state.width + " px…");

    try {
      const raster = await renderRaster(state.width, set);
      const MW = raster.canvas.width;
      const MH = raster.canvas.height;
      const mapCanvas = document.createElement("canvas");
      mapCanvas.width = MW;
      mapCanvas.height = MH;
      const mctx = mapCanvas.getContext("2d");

      const bgColor = $("#toolBgColor") ? $("#toolBgColor").value : "#ffffff";
      mctx.fillStyle = bgColor;
      mctx.fillRect(0, 0, MW, MH);
      mctx.drawImage(raster.canvas, 0, 0);

      const catKeys = Object.keys(OV_DEFS).filter((k) => state.overlayCats[k]);
      if (catKeys.length) {
        set("Carregando contornos…");
        await Promise.all(catKeys.map((k) => loadCategoryOverlays(k).catch(() => null)));
        drawCategoryOverlays(mctx, MW, MH);
      }

      if (state.regionGeometry && $("#toolRegionOutline").checked) {
        set("Desenhando limite do território…");
        drawRegion(mctx, MW, MH);
      }

      if (state.overlay) {
        set("Desenhando contorno…");
        drawOverlay(mctx, MW, MH);
      }

      const final = withFooter(mapCanvas, selected);

      state.canvas = final;
      const prev = $("#toolPreview");
      prev.innerHTML = "";
      final.style.maxWidth = "100%";
      final.style.maxHeight = "none";
      final.style.width = "auto";
      final.style.height = "auto";
      final.style.display = "block";
      prev.appendChild(final);
      $("#toolDownload").disabled = false;
      set("Imagem gerada: " + final.width + " × " + final.height + " px.");
    } catch (e) {
      set("Falha ao gerar: " + (e.message || e));
    } finally {
      state.busy = false;
      $("#toolGenerate").disabled = false;
    }
  }

  // A API entrega a imagem em projeção linear (graus), o que "achata" o mapa
  // nas latitudes altas. Reprojetamos sempre para Mercator, a mesma projeção
  // usada no mapa interativo da plataforma.
  function merc(lat) {
    return Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  }

  function invMerc(y) {
    return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * (180 / Math.PI);
  }

  function mercatorHeight(W) {
    const b = state.bounds;
    const lonSpan = ((b.e - b.w) * Math.PI) / 180;
    return Math.round((W * (merc(b.n) - merc(b.s))) / lonSpan);
  }

  function warpToMercator(src, W, H) {
    const b = state.bounds;
    const yn = merc(b.n);
    const ys = merc(b.s);
    const outH = mercatorHeight(W);
    const srcCtx = src.getContext("2d");
    const srcData = srcCtx.getImageData(0, 0, W, H);
    const out = document.createElement("canvas");
    out.width = W;
    out.height = outH;
    const outCtx = out.getContext("2d");
    const outData = outCtx.createImageData(W, outH);
    const rowBytes = W * 4;
    for (let y = 0; y < outH; y++) {
      const lat = invMerc(yn - (((y + 0.5) / outH) * (yn - ys)));
      let sy = Math.round(((b.n - lat) / (b.n - b.s)) * H - 0.5);
      if (sy < 0) sy = 0;
      if (sy >= H) sy = H - 1;
      const srcOff = sy * rowBytes;
      outData.data.set(srcData.data.subarray(srcOff, srcOff + rowBytes), y * rowBytes);
    }
    outCtx.putImageData(outData, 0, 0);
    return out;
  }

  function project(lon, lat, W, H) {
    const b = state.bounds;
    const yn = merc(b.n);
    const ys = merc(b.s);
    return [
      ((lon - b.w) / (b.e - b.w)) * W,
      ((yn - merc(lat)) / (yn - ys)) * H,
    ];
  }

  function pathRing(ctx, ring, W, H) {
    if (!ring || !ring.length) return;
    ring.forEach((pt, i) => {
      const p = project(pt[0], pt[1], W, H);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
    });
    ctx.closePath();
  }

  function pathGeometry(ctx, g, W, H) {
    if (!g) return;
    if (g.type === "GeometryCollection" && Array.isArray(g.geometries)) {
      g.geometries.forEach((x) => pathGeometry(ctx, x, W, H));
      return;
    }
    if (g.type === "Polygon") {
      g.coordinates.forEach((ring) => pathRing(ctx, ring, W, H));
    } else if (g.type === "MultiPolygon") {
      g.coordinates.forEach((poly) => poly.forEach((ring) => pathRing(ctx, ring, W, H)));
    }
  }

  function strokeGeometry(ctx, g, W, H, fill, color, fillColor, fillAlpha) {
    if (!g) return;
    if (g.type === "GeometryCollection" && Array.isArray(g.geometries)) {
      g.geometries.forEach((x) => strokeGeometry(ctx, x, W, H, fill, color, fillColor, fillAlpha));
      return;
    }
    const alpha = fillAlpha == null ? 0.18 : fillAlpha;
    const fcolor = fillColor || color;
    if (g.type === "Polygon") {
      ctx.beginPath();
      g.coordinates.forEach((ring) => pathRing(ctx, ring, W, H));
      if (fill) { ctx.globalAlpha = alpha; ctx.fillStyle = fcolor; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.stroke();
    } else if (g.type === "MultiPolygon") {
      g.coordinates.forEach((poly) => {
        ctx.beginPath();
        poly.forEach((ring) => pathRing(ctx, ring, W, H));
        if (fill) { ctx.globalAlpha = alpha; ctx.fillStyle = fcolor; ctx.fill(); ctx.globalAlpha = 1; }
        ctx.stroke();
      });
    } else if (g.type === "LineString") {
      ctx.beginPath();
      g.coordinates.forEach((pt, i) => {
        const p = project(pt[0], pt[1], W, H);
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      });
      ctx.stroke();
    } else if (g.type === "MultiLineString") {
      g.coordinates.forEach((line) => {
        ctx.beginPath();
        line.forEach((pt, i) => {
          const p = project(pt[0], pt[1], W, H);
          if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        });
        ctx.stroke();
      });
    }
  }

  function drawOverlay(ctx, W, H) {
    const color = $("#toolOverlayColor").value || "#111827";
    const width = Math.max(1, Number($("#toolOverlayWidth").value) || 2);
    const fill = $("#toolOvFill") ? $("#toolOvFill").checked : false;
    const fillColor = $("#toolFillColor") ? $("#toolFillColor").value : "#111827";
    const pct = Number($("#toolFillOpacity") && $("#toolFillOpacity").value);
    const fillAlpha = Math.min(1, Math.max(0, (Number.isFinite(pct) ? pct : 18) / 100));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    (state.overlay.features || []).forEach((f) => {
      strokeGeometry(ctx, f.geometry, W, H, fill, color, fillColor, fillAlpha);
    });
    ctx.restore();
  }

  function drawRegion(ctx, W, H) {
    if (!state.regionGeometry) return;
    ctx.save();
    ctx.strokeStyle = "#3f3f3f";
    ctx.lineWidth = Math.max(1.2, Math.round(W / 900));
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    strokeGeometry(ctx, state.regionGeometry, W, H, false, "#3f3f3f");
    ctx.restore();
  }

  function niceDistance(m) {
    const p = Math.pow(10, Math.floor(Math.log10(m)));
    let best = p;
    let bestErr = Infinity;
    [1, 2, 2.5, 5, 10].forEach((v) => {
      const c = v * p;
      const err = Math.abs(Math.log(c / m));
      if (err < bestErr) { bestErr = err; best = c; }
    });
    return best;
  }

  function distLabel(m) {
    if (m >= 1000) {
      const km = m / 1000;
      const s = Number.isInteger(km)
        ? km.toLocaleString("pt-BR")
        : km.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      return s + " km";
    }
    return Math.round(m).toLocaleString("pt-BR") + " m";
  }

  function drawScaleNorth(ctx, W, barY) {
    const b = state.bounds;
    const pad = Math.round(W * 0.035);
    const fs = Math.max(10, Math.round(W / 80));
    const lineW = Math.max(1.4, W / 600);
    const x = pad;
    const y = barY;
    // Barra fora do mapa: usa a latitude central como referência.
    const scaleLat = invMerc((merc(b.n) + merc(b.s)) / 2);
    const mPerPx =
      (6378137 * ((b.e - b.w) * Math.PI / 180) * Math.cos((scaleLat * Math.PI) / 180)) / W;
    const dist = niceDistance(W * 0.07 * mPerPx);
    const barW = Math.max(30, dist / mPerPx);

    ctx.save();
    ctx.font = "600 " + fs + "px system-ui, sans-serif";
    ctx.textBaseline = "alphabetic";
    const rightLabel = distLabel(dist);
    const r = Math.max(11, Math.round(W / 42));
    const cx = x + barW - ctx.measureText(rightLabel).width / 2;
    const cy = y - Math.round(fs * 2.6) - r;

    ctx.strokeStyle = "#4a4a4a";
    ctx.fillStyle = "#2f2f2f";
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + barW, y);
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + Math.round(fs * 0.55));
    ctx.moveTo(x + barW, y);
    ctx.lineTo(x + barW, y + Math.round(fs * 0.55));
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillText("0", x, y - Math.round(fs * 0.85));
    ctx.textAlign = "right";
    ctx.fillText(rightLabel, x + barW, y - Math.round(fs * 0.85));

    ctx.strokeStyle = "#5c5c5c";
    ctx.lineWidth = Math.max(1.2, W / 550);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#2f2f2f";
    ctx.lineWidth = Math.max(2, W / 360);
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.5);
    ctx.lineTo(cx, cy - r * 0.72);
    ctx.stroke();
    ctx.restore();
  }

  function truncate(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    let s = text;
    while (s.length > 3 && ctx.measureText(s + "…").width > maxW) s = s.slice(0, -1);
    return s + "…";
  }

  function withFooter(image, selected) {
    const W = image.width;
    const includeLegend = !!($("#toolLegend") && $("#toolLegend").checked);
    const includeScale = !!($("#toolScale") && $("#toolScale").checked);
    const fs = Math.max(13, Math.round(W / 95));
    const line = Math.round(fs * 1.55);
    const pad = Math.round(fs * 1.3);
    const cols = W > 1200 ? 3 : 2;
    const rows = Math.ceil(selected.length / cols);
    const legendH = includeLegend ? pad * 2 + line + 8 + rows * line : 0;
    const sfs = Math.max(10, Math.round(W / 80));
    const sr = Math.max(11, Math.round(W / 42));
    const elemH = includeScale ? 14 + Math.round(sfs * 3.8) + 2 * sr : 0;
    const baseY = image.height + elemH;
    const out = document.createElement("canvas");
    out.width = W;
    out.height = baseY + legendH;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, out.height);
    ctx.drawImage(image, 0, 0);

    // Escala e norte ficam na faixa branca abaixo do mapa, sem cobri-lo.
    if (includeScale) drawScaleNorth(ctx, W, baseY - Math.round(sfs * 0.6) - 4);

    if (includeLegend) {
      const custom = $("#toolTitle") ? $("#toolTitle").value.trim() : "";
      ctx.fillStyle = "#191919";
      ctx.font = "700 " + Math.round(fs * 1.15) + "px system-ui, sans-serif";
      ctx.fillText(custom || legendTitle(), pad, baseY + pad + fs);
      ctx.font = fs + "px system-ui, sans-serif";
      const colW = Math.floor((W - pad * 2) / cols);
      selected.forEach((c, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = pad + col * colW;
        const y = baseY + pad + line + 10 + row * line + fs;
        ctx.fillStyle = c.color;
        ctx.fillRect(x, y - fs, fs, fs);
        ctx.strokeStyle = "rgba(0,0,0,.35)";
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y - fs, fs, fs);
        ctx.fillStyle = "#333333";
        ctx.font = fs + "px system-ui, sans-serif";
        ctx.fillText(truncate(ctx, c.label, colW - fs - 12), x + fs + 7, y);
      });
    }
    return out;
  }

  function status(t) {
    const el = $("#toolStatus");
    if (el) el.textContent = t;
  }

  function gifFrame(raster, year) {
    const W = raster.canvas.width;
    const H = raster.canvas.height;
    const out = document.createElement("canvas");
    out.width = W;
    out.height = H;
    const ctx = out.getContext("2d");
    const bg = $("#toolBgColor") ? $("#toolBgColor").value : "#ffffff";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(raster.canvas, 0, 0);
    if (state.regionGeometry && $("#toolRegionOutline").checked) drawRegion(ctx, W, H);
    const fs = Math.max(16, Math.round(W / 14));
    ctx.save();
    ctx.font = "700 " + fs + "px system-ui, sans-serif";
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    const x = Math.round(W * 0.03);
    const y = Math.round(H * 0.03);
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, fs / 5);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.strokeText(String(year), x, y);
    ctx.fillStyle = "#222222";
    ctx.fillText(String(year), x, y);
    ctx.restore();
    return out;
  }

  async function loadGifenc() {
    if (!window.__gifenc) {
      window.__gifenc = await import("https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js");
    }
    return window.__gifenc;
  }

  async function generateGif() {
    if (state.gifBusy || !layer().year) return;
    const start = Number($("#toolGifStart").value);
    const end = Number($("#toolGifEnd").value);
    const delay = Math.max(50, Number($("#toolGifDelay").value) || 350);
    const statusEl = $("#toolGifStatus");
    const set = (t) => { if (statusEl) statusEl.textContent = t; };
    const btn = $("#toolGifGenerate");
    const dl = $("#toolGifDownload");
    if (!start || !end || start > end) {
      set("Escolha um intervalo válido (início ≤ fim).");
      return;
    }
    const years = [];
    for (let y = start; y <= end; y++) years.push(y);
    const layerKey = state.layer;
    state.gifBusy = true;
    if (btn) btn.disabled = true;
    if (dl) dl.disabled = true;
    set("Gerando quadro 1/" + years.length + "…");
    try {
      const enc = await loadGifenc();
      const gif = enc.GIFEncoder();
      let count = 0;
      for (let i = 0; i < years.length; i++) {
        if (state.layer !== layerKey) {
          set("Geração interrompida: a camada mudou.");
          return;
        }
        const year = years[i];
        set("Gerando quadro " + (i + 1) + "/" + years.length + " (" + year + ")…");
        const raster = await renderRaster(600, null, year);
        const frame = gifFrame(raster, year);
        const data = frame.getContext("2d").getImageData(0, 0, frame.width, frame.height).data;
        const palette = enc.quantize(data, 256);
        const index = enc.applyPalette(data, palette);
        gif.writeFrame(index, frame.width, frame.height, { palette: palette, delay: delay });
        count += 1;
        await new Promise((r) => setTimeout(r, 0));
      }
      gif.finish();
      const blob = new Blob([gif.bytes()], { type: "image/gif" });
      state.gifBlob = blob;
      state.gifName = "mapbiomas_" + layerKey + "_" + start + "-" + end + ".gif";
      if (dl) dl.disabled = false;
      set("GIF gerado: " + count + " quadros (" + Math.round(blob.size / 1024) + " KB).");
      downloadBlob(state.gifName, blob);
    } catch (e) {
      set("Falha ao gerar GIF: " + (e.message || e));
    } finally {
      state.gifBusy = false;
      if (btn) btn.disabled = false;
    }
  }

  function resetPreview() {
    state.canvas = null;
    const prev = $("#toolPreview");
    if (prev) prev.innerHTML = '<div class="tr-empty">Gere uma imagem para ver a prévia.</div>';
    const dl = $("#toolDownload");
    if (dl) dl.disabled = true;
    status("Pronto.");
  }

  function fillDepthSelect(L) {
    const sel = $("#toolDepth");
    if (!sel) return;
    sel.innerHTML = "";
    if (!L.depths) return;
    L.depths.forEach(([value, label]) => sel.add(new Option(label, value)));
    if (!L.depths.some((x) => x[0] === state.depth)) state.depth = L.depths[0][0];
    sel.value = state.depth;
  }

  function refreshLayerUI() {
    const L = layer();
    const depthWrap = $("#toolDepthWrap");
    if (depthWrap) depthWrap.hidden = !L.depths;
    const volumeWrap = $("#toolVolumeWrap");
    if (volumeWrap) volumeWrap.hidden = !L.volume;
    const yearWrap = $("#toolYearWrap");
    if (yearWrap) yearWrap.hidden = !L.year;
    const gifSec = $("#toolGifSection");
    if (gifSec) gifSec.hidden = !L.year;
    fillDepthSelect(L);
  }

  async function loadOverlay(file) {
    if (!file) { state.overlay = null; state.overlayName = ""; status("Contorno removido."); return; }
    status("Lendo contorno " + file.name + "…");
    try {
      let geo;
      if (/\.zip$/i.test(file.name)) {
        await ensureShp();
        geo = await window.shp(await file.arrayBuffer());
      } else {
        geo = JSON.parse(await file.text());
      }
      const features = Array.isArray(geo)
        ? geo.flatMap((g) => g.features || [])
        : (geo.features || []);
      if (!features.length) throw new Error("nenhuma feição encontrada");
      state.overlay = { type: "FeatureCollection", features };
      state.overlayName = file.name;
      status("Contorno: " + file.name + " (" + features.length + " feições).");
    } catch (e) {
      state.overlay = null;
      status("Falha no contorno: " + (e.message || e));
    }
  }

  function fmt1(v) {
    return Number(v).toFixed(1).replace(".", ",");
  }

  function fmtInt(v) {
    return Number(v).toLocaleString("pt-BR");
  }

  function fmtMha(v) {
    const n = Number(v);
    if (v == null || !isFinite(n)) return "";
    const a = Math.abs(n);
    if (a >= 1) return fmtInt(Math.round(n)) + " Mha";
    if (a === 0) return "0 Mha";
    let digits = 1;
    while (digits < 4 && Number(n.toFixed(digits)) === 0) digits += 1;
    return n.toLocaleString("pt-BR", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }) + " Mha";
  }

  function contrastColor(value) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(value || ""));
    if (!m) return "#ffffff";
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.58 ? "#111111" : "#ffffff";
  }

  function brasilGraphic(brazilValue, totalValue, fontSize, fontFamily) {
    const style = {
      text: "Brasil: " + brazilValue + "\nTotal: " + totalValue,
      fill: "#333333",
      fontSize: fontSize || 12,
      fontWeight: 700,
    };
    if (fontFamily) style.fontFamily = fontFamily;
    style.textAlign = "right";
    return [{
      type: "text",
      right: 10,
      top: 4,
      style: style,
    }];
  }

  function brasilMassaTotal(D, year) {
    const MC = D.massa_classes;
    const y = MC && MC.anos ? (MC.anos[String(year)] || MC.anos["2025"]) : null;
    if (!y) return 0;
    return y.total != null
      ? Number(y.total)
      : (y.values || []).reduce((a, b) => a + b, 0);
  }

  const MONTSERRAT_FONT = "Montserrat, 'Segoe UI', Arial, sans-serif";
  const USO_AGRI_CODES = [39, 20, 40, 62, 41, 46, 47, 35, 48];
  const USO_AGRI_KEY = "agri";

  function usoEntries(D) {
    const MC = D.massa_classes;
    if (!MC) return [];
    const agri = new Set(USO_AGRI_CODES);
    const out = [];
    MC.codes.forEach((code, i) => {
      if (agri.has(code)) return;
      out.push({ code: String(code), name: MC.labels[i], color: MC.colors[i], agri: false });
    });
    out.push({ code: USO_AGRI_KEY, name: "Agricultura", color: "#E974ED", agri: true });
    return out;
  }

  function usoEntryValue(D, entry, year) {
    const MC = D.massa_classes;
    const y = MC && MC.anos ? (MC.anos[String(year)] || MC.anos["2025"]) : null;
    if (!y) return 0;
    if (entry.agri) {
      return USO_AGRI_CODES.reduce((sum, code) => {
        const i = MC.codes.indexOf(code);
        return sum + (i >= 0 ? Number(y.values[i]) || 0 : 0);
      }, 0);
    }
    const i = MC.codes.indexOf(Number(entry.code));
    return i >= 0 ? Number(y.values[i]) || 0 : 0;
  }

  function usoOption(D, year) {
    const MC = D.massa_classes;
    const y = MC && MC.anos ? (MC.anos[String(year)] || MC.anos["2025"]) : null;
    if (!MC || !y) {
      return {
        tooltip: { show: false },
        xAxis: { type: "category", data: [year], axisTick: { show: false } },
        yAxis: { type: "value", max: 10 },
        series: [],
        graphic: [{ type: "text", left: "center", top: "middle", style: { text: "Dados de classes indisponíveis", fill: "#777777", fontSize: 13 } }],
      };
    }
    const sel = state.usoSelected || {};
    const all = usoEntries(D).map((e) => ({
      name: e.name, code: e.code, color: e.color, value: usoEntryValue(D, e, year),
    }));
    const items = all.filter((it) => sel[it.code]).sort((a, b) => b.value - a.value);
    const brasilTotal = all.reduce((a, it) => a + it.value, 0);
    const selectedTotal = items.reduce((a, it) => a + it.value, 0);
    const outros = Math.max(0, brasilTotal - selectedTotal);
    const chartItems = outros > 0.0005
      ? items.concat([{ name: "Outros", code: "outros", color: "#ffa07a", value: outros, outros: true }])
      : items;
    const total = brasilTotal;
    const max = total > 0 ? Math.ceil(total / 5) * 5 + 5 : 10;
    const series = chartItems.map((it) => ({
      name: it.name,
      type: "bar",
      stack: "total",
      barMaxWidth: 400,
      data: [it.value],
      itemStyle: { color: it.color },
      emphasis: { focus: "series" },
      label: {
        show: true, position: "inside", color: it.outros ? "#333333" : "#ffffff",
        fontWeight: 700, fontSize: 24, fontFamily: MONTSERRAT_FONT, lineHeight: 34,
        formatter: (p) => (p.value >= 0.4 ? fmt1(p.value) : ""),
      },
    }));
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT },
      tooltip: { trigger: "item", formatter: (p) => p.seriesName + ": " + fmt1(p.value) + " Gt" },
      legend: {
        show: chartItems.length > 0, type: "scroll", bottom: 0, left: 8, right: 8,
        itemWidth: 10, itemHeight: 10, itemGap: 8, selectedMode: false,
        textStyle: { fontSize: 23, color: "#555555", fontFamily: MONTSERRAT_FONT },
        pageIconColor: "#8c3b1e", pageIconInactiveColor: "#bbbbbb",
        pageTextStyle: { fontSize: 23, color: "#666666", fontFamily: MONTSERRAT_FONT },
      },
      grid: { left: 52, right: 92, top: 64, bottom: chartItems.length ? 84 : 40, containLabel: true },
      xAxis: {
        type: "category", data: [year], axisTick: { show: false },
        axisLabel: { fontSize: 23, fontFamily: MONTSERRAT_FONT, rotate: 0 },
        splitLine: { show: false },
      },
      yAxis: {
        type: "value", name: "Gt", max: max,
        nameTextStyle: { fontSize: 23, fontFamily: MONTSERRAT_FONT },
        axisLabel: { fontSize: 23, fontFamily: MONTSERRAT_FONT },
        splitLine: { show: true, lineStyle: { color: "#eeeeee" } },
      },
      series: series,
      graphic: brasilGraphic(fmt1(brasilTotal) + " Gt", fmt1(total) + " Gt", 23),
    };
  }

  function usoValueForYear(D, year) {
    const MC = D.massa_classes;
    const y = MC && MC.anos ? (MC.anos[String(year)] || MC.anos["2025"]) : null;
    return { MC: MC, y: y };
  }

  function initUsoSelection(D) {
    state.usoSelected = {};
    usoEntries(D).forEach((e) => {
      state.usoSelected[e.code] = usoEntryValue(D, e, state.chartsYear) >= 1;
    });
  }

  function updateUsoCount(D) {
    const entries = usoEntries(D);
    const count = entries.filter((e) => state.usoSelected && state.usoSelected[e.code]).length;
    const c = document.getElementById("usoClassesCount");
    const t = document.getElementById("usoClassesTotal");
    if (c) c.textContent = String(count);
    if (t) t.textContent = String(entries.length);
  }

  function buildUsoClassesPicker(D) {
    const box = document.getElementById("usoClassesList");
    const MC = D.massa_classes;
    if (!box || !MC) return;
    if (!state.usoSelected) initUsoSelection(D);
    const items = usoEntries(D).map((e) => ({
      name: e.name, code: e.code, color: e.color,
      value: usoEntryValue(D, e, state.chartsYear),
    })).sort((a, b) => b.value - a.value);
    box.innerHTML = "";
    items.forEach((it) => {
      const label = document.createElement("label");
      label.className = "uso-classes-item";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = !!state.usoSelected[it.code];
      cb.dataset.code = String(it.code);
      const sw = document.createElement("span");
      sw.className = "sw";
      sw.style.background = it.color;
      const nm = document.createElement("span");
      nm.textContent = it.name + " — " + fmt1(it.value) + " Gt";
      label.appendChild(cb);
      label.appendChild(sw);
      label.appendChild(nm);
      cb.addEventListener("change", () => {
        state.usoSelected[it.code] = cb.checked;
        updateUsoCount(D);
        refreshUsoChart(D);
      });
      box.appendChild(label);
    });
    updateUsoCount(D);
  }

  function refreshUsoChart(D) {
    if (state.chartMap && state.chartMap.uso) {
      state.chartMap.uso.setOption(usoOption(D, state.chartsYear), true);
    }
  }

  function grandesOption(D, year) {
    const G = D.massa_grandes;
    const y = G && G.anos ? (G.anos[String(year)] || G.anos["2025"]) : null;
    if (!G || !y) {
      return {
        tooltip: { show: false },
        xAxis: { type: "category", data: [year], axisTick: { show: false } },
        yAxis: { type: "value", max: 10 },
        series: [],
        graphic: [{ type: "text", left: "center", top: "middle", style: { text: "Dados indisponíveis", fill: "#777777", fontSize: 13 } }],
      };
    }
    const total = y.total;
    const max = Math.ceil((total * 1.15) / 5) * 5;
    const series = G.labels.map((name, i) => ({
      name: name,
      type: "bar",
      stack: "total",
      barMaxWidth: 400,
      data: [y.values[i]],
      itemStyle: { color: G.colors[i] },
      emphasis: { focus: "series" },
      label: {
        show: true, position: "inside", color: "#ffffff", fontWeight: 700, fontSize: 24,
        fontFamily: MONTSERRAT_FONT, lineHeight: 34,
        formatter: (p) => (p.value >= 0.1 ? fmt1(p.value) : ""),
      },
    }));
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT },
      tooltip: { trigger: "item", formatter: (p) => p.seriesName + ": " + fmt1(p.value) + " Gt" },
      legend: {
        type: "scroll", bottom: 0, left: 8, right: 8,
        itemWidth: 10, itemHeight: 10, itemGap: 8,
        textStyle: { fontSize: 23, color: "#555555", fontFamily: MONTSERRAT_FONT },
        pageIconColor: "#8c3b1e", pageIconInactiveColor: "#bbbbbb",
        pageTextStyle: { fontSize: 23, color: "#666666", fontFamily: MONTSERRAT_FONT },
      },
      grid: { left: 52, right: 92, top: 64, bottom: 84, containLabel: true },
      xAxis: {
        type: "category", data: [year], axisTick: { show: false },
        axisLabel: { fontSize: 23, fontFamily: MONTSERRAT_FONT, rotate: 0 },
        splitLine: { show: false },
      },
      yAxis: {
        type: "value", name: "Gt", max: max,
        nameTextStyle: { fontSize: 23, fontFamily: MONTSERRAT_FONT },
        axisLabel: { fontSize: 23, fontFamily: MONTSERRAT_FONT },
        splitLine: { show: true, lineStyle: { color: "#eeeeee" } },
      },
      series: series,
    };
  }

  function agriculturaOption(D, year) {
    const A = D.massa_agricultura;
    const y = A && A.anos ? (A.anos[String(year)] || A.anos["2025"]) : null;
    if (!A || !y) {
      return {
        tooltip: { show: false },
        xAxis: { type: "category", data: [year], axisTick: { show: false } },
        yAxis: { type: "value", max: 10 },
        series: [],
        graphic: [{ type: "text", left: "center", top: "middle", style: { text: "Dados indisponíveis", fill: "#777777", fontSize: 13 } }],
      };
    }
    const total = y.total;
    const brasilTotal = brasilMassaTotal(D, year);
    const max = Math.ceil((total * 1.15) / 5) * 5;
    const series = A.labels.map((name, i) => ({
      name: name,
      type: "bar",
      stack: "total",
      barMaxWidth: 400,
      data: [y.values[i]],
      itemStyle: { color: A.colors[i] },
      emphasis: { focus: "series" },
      label: {
        show: true, position: "inside", color: "#ffffff", fontWeight: 700, fontSize: 24,
        fontFamily: MONTSERRAT_FONT, lineHeight: 34,
        formatter: (p) => (p.value >= 0.1 ? fmt1(p.value) : ""),
      },
    }));
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT },
      tooltip: { trigger: "item", formatter: (p) => p.seriesName + ": " + fmt1(p.value) + " Gt" },
      legend: {
        type: "scroll", bottom: 0, left: 8, right: 8,
        itemWidth: 10, itemHeight: 10, itemGap: 8,
        textStyle: { fontSize: 23, color: "#555555", fontFamily: MONTSERRAT_FONT },
        pageIconColor: "#8c3b1e", pageIconInactiveColor: "#bbbbbb",
        pageTextStyle: { fontSize: 23, color: "#666666", fontFamily: MONTSERRAT_FONT },
      },
      grid: { left: 52, right: 92, top: 64, bottom: 84, containLabel: true },
      xAxis: {
        type: "category", data: [year], axisTick: { show: false },
        axisLabel: { fontSize: 23, fontFamily: MONTSERRAT_FONT, rotate: 0 },
        splitLine: { show: false },
      },
      yAxis: {
        type: "value", name: "Gt", max: max,
        nameTextStyle: { fontSize: 23, fontFamily: MONTSERRAT_FONT },
        axisLabel: { fontSize: 23, fontFamily: MONTSERRAT_FONT },
        splitLine: { show: true, lineStyle: { color: "#eeeeee" } },
      },
      series: series,
      graphic: brasilGraphic(fmt1(brasilTotal) + " Gt", fmt1(total) + " Gt", 23),
    };
  }

  function classesOption(D, year) {
    const per = D.cos_classes.por_ano;
    const c = (per && per[String(year)]) ? per[String(year)] : D.cos_classes;
    const labels = D.cos_classes.labels || [];
    const colors = ["#ffffe5", "#fff7bc", "#fee391", "#fec44f", "#fe9929", "#ec7014", "#cc4c02", "#993404", "#662506"];
    const data = labels.map((name, i) => ({
      name: name + " t/ha",
      value: c.areas_mha[i],
      itemStyle: { color: colors[i] || "#999999" },
      label: { show: c.areas_mha[i] >= 10 },
      labelLine: { show: c.areas_mha[i] >= 10 },
    }));
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT, fontSize: 8 },
      tooltip: {
        trigger: "item",
        formatter: (p) => p.name + ": " + fmt1(p.value) + " Mha (" + fmt1(p.percent) + "%)",
      },
      graphic: [{
        type: "text",
        left: "center",
        top: "center",
        style: {
          text: "Estoque de\nCOS (t/ha)",
          textAlign: "center",
          fontSize: 10,
          fontWeight: 600,
          fontFamily: MONTSERRAT_FONT,
          fill: "#444444",
          lineHeight: 16,
        },
      }],
      series: [{
        type: "pie",
        radius: ["29%", "62%"],
        center: ["50%", "50%"],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: "#ffffff", borderWidth: 1, borderJoin: "round" },
        label: {
          color: "#545454", fontSize: 15, lineHeight: 14,
          position: "outside", fontFamily: MONTSERRAT_FONT, fontWeight: "bold",
          formatter: (p) => fmt1(p.percent) + "%\n" + fmtMha(p.value),
        },
        labelLine: { length: 20, length2: 20 },
        labelLayout: { hideOverlap: true },
        data: data,
      }],
    };
  }

  function biomasMediaOption(D, year) {
    const per = D.biomas.por_ano;
    const B = (per && per[String(year)]) ? per[String(year)] : D.biomas;
    const labels = D.biomas.labels;
    const max = Math.ceil((Math.max.apply(null, B.medias) * 1.2) / 10) * 10;
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT },
      tooltip: { trigger: "axis", formatter: (p) => p[0].name + ": " + fmt1(p[0].value) + " t/ha" },
      grid: { left: 54, right: 116, top: 58, bottom: 64, containLabel: true },
      xAxis: {
        type: "category",
        data: labels.map((l, i) => "(" + (i + 1) + ") " + l),
        axisLabel: { interval: 0, fontSize: 27, fontWeight: "bold", fontFamily: MONTSERRAT_FONT, rotate: 0 },
        axisTick: { show: false },
        splitLine: { show: false },
      },
      yAxis: {
        type: "value", name: "t/ha", max: max,
        nameTextStyle: { fontSize: 27, fontWeight: "bold", fontFamily: MONTSERRAT_FONT },
        splitLine: { show: true, lineStyle: { color: "#eeeeee" } },
        axisLabel: { fontSize: 27, fontWeight: "bold", fontFamily: MONTSERRAT_FONT },
      },
      series: [{
        type: "bar",
        barWidth: "86%",
        barCategoryGap: "0%",
        data: B.medias,
        itemStyle: { color: "#e07b39", borderRadius: 0 },
        label: {
          show: true, position: "inside", fontWeight: 700, fontSize: 25,
          fontFamily: MONTSERRAT_FONT, color: "#ffffff", lineHeight: 35,
          formatter: (p) => fmt1(p.value),
        },
        markLine: {
          silent: true, symbol: "none",
          lineStyle: { type: "dashed", color: "#7f7f7f", width: 1.4 },
          label: {
            formatter: "Brasil: " + fmt1(B.media_brasil) + " t/ha",
            position: "insideEndTop", color: "#555555", fontSize: 26,
            fontFamily: MONTSERRAT_FONT,
          },
          data: [{ yAxis: B.media_brasil }],
        },
      }],
    };
  }

  function biomasMassaOption(D, year) {
    const per = D.biomas.por_ano;
    const B = (per && per[String(year)]) ? per[String(year)] : D.biomas;
    const labels = D.biomas.labels;
    const max = Math.ceil((Math.max.apply(null, B.massas_gt) * 1.25) / 5) * 5;
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT },
      tooltip: { trigger: "axis", formatter: (p) => p[0].name + ": " + fmt1(p[0].value) + " Gt" },
      grid: { left: 132, right: 56, top: 50, bottom: 54, containLabel: true },
      xAxis: {
        type: "value", name: "Gt", max: max,
        nameTextStyle: { fontSize: 20, fontWeight: "bold", fontFamily: MONTSERRAT_FONT },
        splitLine: { show: true, lineStyle: { color: "#eeeeee" } },
        axisLabel: { fontSize: 20, fontWeight: "bold", fontFamily: MONTSERRAT_FONT },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: labels.map((l, i) => "(" + (i + 1) + ") " + l),
        axisLabel: { fontSize: 20, fontWeight: "bold", fontFamily: MONTSERRAT_FONT, interval: 0 },
        axisTick: { show: false },
        splitLine: { show: false },
      },
      series: [{
        type: "bar",
        barWidth: "80%",
        barCategoryGap: "0%",
        data: B.massas_gt,
        itemStyle: { color: "#b03a2e", borderRadius: 0 },
        label: {
          show: true, position: "right", fontWeight: 700, fontSize: 25,
          fontFamily: MONTSERRAT_FONT, color: "#333333", lineHeight: 35,
          formatter: (p) => fmt1(p.value),
        },
      }],
    };
  }

  function amostrasOption(D, year, allYears) {
    const labels = D.biomas.labels;
    const per = D.biomas.amostras_por_ano;
    const totals = {
      counts: Array.isArray(D.biomas.amostras) ? D.biomas.amostras : [],
      pct: D.biomas.amostras_pct || [],
    };
    let counts;
    let pct;
    if (allYears) {
      counts = totals.counts;
      pct = totals.pct;
    } else if (per && per[String(year)]) {
      counts = per[String(year)].counts;
      pct = per[String(year)].pct;
    } else {
      counts = totals.counts;
      pct = totals.pct;
    }
    const max = Math.ceil((Math.max.apply(null, counts) * 1.18) / 2000) * 2000;
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT },
      tooltip: {
        trigger: "axis",
        formatter: (p) => p[0].name + ": " + fmtInt(p[0].value) + " amostras (" + fmt1(pct[p[0].dataIndex]) + "%)",
      },
      grid: { left: 60, right: 24, top: 86, bottom: 54, containLabel: true },
      xAxis: {
        type: "category",
        data: labels.map((l, i) => "(" + (i + 1) + ") " + l),
        axisLabel: { interval: 0, fontSize: 25, fontWeight: "bold", fontFamily: MONTSERRAT_FONT, rotate: 0 },
        axisTick: { show: false },
        splitLine: { show: false },
      },
      yAxis: {
        type: "value",
        max: max,
        splitLine: { show: true, lineStyle: { color: "#eeeeee" } },
        axisLabel: { fontSize: 25, fontWeight: "bold", fontFamily: MONTSERRAT_FONT, formatter: (v) => fmtInt(v) },
      },
      series: [{
        type: "bar",
        showPct: true,
        barWidth: "89%",
        barCategoryGap: "0%",
        data: counts,
        itemStyle: { color: "#9e1b1b", borderRadius: 6 },
        label: {
          show: true, position: "inside", fontWeight: 700, fontSize: 28,
          fontFamily: MONTSERRAT_FONT, color: "#ffffff", lineHeight: 39,
          formatter: (p) => fmtInt(p.value) + "\n(" + fmt1(pct[p.dataIndex]) + "%)",
        },
      }],
    };
  }

  function textureAreaOption(TA) {
    const totals = new Map();
    (TA.rows || []).forEach((r) => totals.set(Number(r.tg), (totals.get(Number(r.tg)) || 0) + Number(r.area_ha || 0)));
    const groups = (TA.texture_groups || []).filter((g) => (totals.get(Number(g.id)) || 0) > 0);
    const total = groups.reduce((a, g) => a + (totals.get(Number(g.id)) || 0), 0);
    const data = groups
      .filter((g) => total > 0)
      .map((g) => {
        const value = (totals.get(Number(g.id)) || 0) / 1e6;
        const pct = total ? (100 * (totals.get(Number(g.id)) || 0)) / total : 0;
        if (pct >= 3) {
          return {
            name: g.label,
            value,
            itemStyle: { color: g.color },
            label: { show: true, position: "inside" },
            labelLine: { show: false },
          };
        }
        return {
          name: g.label,
          value,
          itemStyle: { color: g.color },
          label: { show: true, position: "outside" },
          labelLine: {
            show: true,
            length: /siltosa/i.test(g.label) ? 14 : 20,
            length2: /siltosa/i.test(g.label) ? 7 : 10,
            lineStyle: { color: "#777777", width: 1 },
          },
          emphasis: { label: { show: true, position: "outside" } },
        };
      });
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT, fontSize: 16 },
      tooltip: {
        trigger: "item",
        formatter: (p) => p.name + ": " + fmtMha(p.value) + " (" + fmt1(p.percent) + "%)",
      },
      series: [{
        type: "pie",
        radius: ["29%", "62%"],
        center: ["50%", "50%"],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: "#ffffff", borderWidth: 1, borderJoin: "round" },
        label: {
          color: "#545454",
          fontSize: 18,
          lineHeight: 20,
          position: "outside",
          fontFamily: MONTSERRAT_FONT,
          fontWeight: "bold",
          formatter: (p) => fmt1(p.percent) + "%\n" + fmtMha(p.value),
        },
        labelLine: { show: true, length: 10, length2: 10, lineStyle: { color: "#777777", width: 1 } },
        labelLayout: { hideOverlap: true },
        data,
      }],
      graphic: [{
        type: "text",
        left: "center",
        top: "center",
        style: {
          text: "Área total\n" + fmtInt(Math.round(total / 1e6)) + " Mha",
          textAlign: "center",
          fontSize: 18,
          fontWeight: 600,
          fontFamily: MONTSERRAT_FONT,
          fill: "#444444",
          lineHeight: 16,
        },
      }],
    };
  }

  function initTexGroupPicker(TA, onChange) {
    const el = document.getElementById("texGroupList");
    if (!el) return;
    const all = (TA.texture_groups || []).filter((g) => (TA.rows || []).some((r) => Number(r.tg) === Number(g.id)));
    if (!state.texGroups) state.texGroups = new Set(all.map((g) => Number(g.id)));
    const render = () => {
      el.innerHTML = all.map((g) => (
        '<label class="uso-classes-item"><input type="checkbox" data-texgroup="' + g.id + '"' +
        (state.texGroups.has(Number(g.id)) ? " checked" : "") + '><span class="sw" style="background:' + g.color + '"></span><span>' + g.label + "</span></label>"
      )).join("");
      const count = document.getElementById("texGroupCount");
      if (count) count.textContent = String(state.texGroups.size);
    };
    const update = () => {
      render();
      if (onChange) onChange();
    };
    if (!el.dataset.bound) {
      el.dataset.bound = "1";
      el.addEventListener("change", (event) => {
        const cb = event.target.closest("input[data-texgroup]");
        if (!cb) return;
        const id = Number(cb.dataset.texgroup);
        if (cb.checked) state.texGroups.add(id);
        else state.texGroups.delete(id);
        const count = document.getElementById("texGroupCount");
        if (count) count.textContent = String(state.texGroups.size);
        if (onChange) onChange();
      });
    }
    const allBtn = document.getElementById("texGroupAll");
    if (allBtn) allBtn.addEventListener("click", () => {
      state.texGroups = new Set(all.map((g) => Number(g.id)));
      update();
    });
    const noneBtn = document.getElementById("texGroupNone");
    if (noneBtn) noneBtn.addEventListener("click", () => {
      state.texGroups = new Set();
      update();
    });
    render();
  }

  function textureBiomesOption(TA, selectedGroups) {
    const biom = new Map(((window.DASH_DATA && window.DASH_DATA.meta && window.DASH_DATA.meta.biomas) || []).map((b) => [Number(b.v), b.nome]));
    const groups = (TA.texture_groups || []).filter((g) => !selectedGroups || selectedGroups.has(Number(g.id)));
    const rows = TA.rows || [];
    const biomeOrder = [1, 2, 3, 4, 5, 6].filter((bm) => rows.some((r) => Number(r.bm) === bm));
    const totals = new Map();
    const by = new Map();
    rows.forEach((r) => {
      const bm = Number(r.bm);
      const tg = Number(r.tg);
      if (!biomeOrder.includes(bm)) return;
      const area = Number(r.area_ha || 0);
      totals.set(bm, (totals.get(bm) || 0) + area);
      const k = bm + "|" + tg;
      by.set(k, (by.get(k) || 0) + area);
    });
    const tgList = groups.filter((g) => biomeOrder.some((bm) => {
      const area = by.get(bm + "|" + Number(g.id)) || 0;
      const total = totals.get(bm) || 0;
      return total > 0 && (100 * area) / total >= 1;
    }));
    const series = tgList.map((g) => ({
      name: g.label,
      type: "bar",
      stack: "total",
      barWidth: "85%",
      barCategoryGap: "0%",
      itemStyle: { color: g.color, borderRadius: 2 },
      label: {
        show: true,
        position: "inside",
        fontSize: 21,
        fontWeight: 700,
        fontFamily: MONTSERRAT_FONT,
        color: contrastColor(g.color),
        formatter: (p) => (
          p.data && p.data.pct != null && p.data.pct >= 1
            ? fmt1(p.data.pct) + "% (" + fmtMha(p.data.mha) + ")"
            : ""
        ),
      },
      data: biomeOrder.map((bm) => {
        const area = by.get(bm + "|" + Number(g.id)) || 0;
        const total = totals.get(bm) || 0;
        const pct = total ? (100 * area) / total : 0;
        return { value: pct >= 1 ? pct : null, pct, mha: area / 1e6 };
      }),
    }));
    const sub = document.getElementById("texBiomesSub");
    if (sub) {
      const all = (TA.texture_groups || []).filter((g) => (TA.rows || []).some((r) => Number(r.tg) === Number(g.id)));
      sub.textContent = "Percentual da área de cada bioma por classe textural, 2025." +
        (selectedGroups && selectedGroups.size < all.length ? " Percentual relativo às classes selecionadas." : "");
    }
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT, fontSize: 28 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (ps) => {
          const i = ps && ps[0] ? ps[0].dataIndex : 0;
          const bm = biomeOrder[i];
          return "<b>" + (biom.get(bm) || "Bioma " + bm) + "</b><br>" +
            ps.filter((p) => p.data && p.data.pct != null && p.data.pct >= 1)
              .map((p) => p.marker + p.seriesName + ": " + fmt1(p.data.pct) + "% · " + fmtMha(p.data.mha))
              .join("<br>");
        },
      },
      legend: {
        top: 4,
        textStyle: { fontSize: 28, color: "#555555", fontFamily: MONTSERRAT_FONT },
        pageTextStyle: { fontSize: 28, color: "#666666" },
        icon: "roundRect",
        itemWidth: 14,
        itemHeight: 10,
      },
      grid: { left: 80, right: 40, top: 80, bottom: 140, containLabel: true },
      xAxis: {
        type: "category",
        data: biomeOrder.map((bm) => "(" + bm + ") " + (biom.get(bm) || "Bioma " + bm)),
        axisLabel: {
          fontSize: 28,
          fontWeight: 700,
          fontFamily: MONTSERRAT_FONT,
          interval: 0,
          rotate: 0,
          width: 220,
          overflow: "break",
          lineHeight: 34,
        },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        max: 100,
        axisLabel: { fontSize: 28, fontFamily: MONTSERRAT_FONT, formatter: "{value}%" },
        splitLine: { lineStyle: { color: "#eeeeee" } },
      },
      series,
    };
  }

  function texCompUseCodes(C) {
    const usos = new Map(((window.DASH_DATA && window.DASH_DATA.meta && window.DASH_DATA.meta.usos) || []).map((u) => [Number(u.cod), u]));
    const totals = new Map();
    (C.rows || []).forEach((r) => {
      if (Number(r.uso) > 0) totals.set(Number(r.uso), (totals.get(Number(r.uso)) || 0) + Number(r.area_ha || 0));
    });
    return [...totals.keys()].sort((a, b) => (totals.get(b) || 0) - (totals.get(a) || 0)).map((code) => ({
      code,
      name: (usos.get(code) && usos.get(code).nome) || "Classe " + code,
      color: (usos.get(code) && usos.get(code).cor) || "#999999",
      area: totals.get(code) || 0,
    }));
  }

  function initTexCompUses(C, onChange) {
    const el = document.getElementById("texCompUsesList");
    if (!el) return;
    const all = texCompUseCodes(C);
    if (!state.texCompUses) {
      state.texCompUses = new Set(all.slice(0, 8).map((u) => u.code));
    }
    const render = () => {
      el.innerHTML = all.map((u) => (
        '<label class="uso-classes-item"><input type="checkbox" data-texuse="' + u.code + '"' +
        (state.texCompUses.has(u.code) ? " checked" : "") + '><span class="sw" style="background:' + u.color + '"></span><span>' + u.name + "</span></label>"
      )).join("");
      const count = document.getElementById("texCompUsesCount");
      if (count) count.textContent = String(state.texCompUses.size);
    };
    const update = () => {
      render();
      if (onChange) onChange();
    };
    if (!el.dataset.bound) {
      el.dataset.bound = "1";
      el.addEventListener("change", (event) => {
        const cb = event.target.closest("input[data-texuse]");
        if (!cb) return;
        const code = Number(cb.dataset.texuse);
        if (cb.checked) state.texCompUses.add(code);
        else state.texCompUses.delete(code);
        const count = document.getElementById("texCompUsesCount");
        if (count) count.textContent = String(state.texCompUses.size);
        if (onChange) onChange();
      });
    }
    const top = document.getElementById("texCompUsesTop");
    if (top) top.addEventListener("click", () => {
      state.texCompUses = new Set(all.slice(0, 8).map((u) => u.code));
      update();
    });
    const allBtn = document.getElementById("texCompUsesAll");
    if (allBtn) allBtn.addEventListener("click", () => {
      state.texCompUses = new Set(all.map((u) => u.code));
      update();
    });
    render();
  }

  function textureUseOption(C, yearA, yearB, selectedUses) {
    const usos = new Map(((window.DASH_DATA && window.DASH_DATA.meta && window.DASH_DATA.meta.usos) || []).map((u) => [Number(u.cod), u]));
    const groups = (C.texture_groups || []);
    const years = [Number(yearA), Number(yearB)];
    const rows = (C.rows || []).filter((r) => r.tg > 0 && years.includes(Number(r.ano)) && r.uso > 0);
    const groupPresent = groups.filter((g) => rows.some((r) => Number(r.tg) === Number(g.id)));
    const totalUse = new Map();
    rows.forEach((r) => totalUse.set(Number(r.uso), (totalUse.get(Number(r.uso)) || 0) + Number(r.area_ha || 0)));
    const topUses = [...totalUse.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([u]) => u);
    const selected = selectedUses || new Set(topUses);
    const topSet = new Set([...selected].map(Number).filter((u) => totalUse.has(u)));
    const categories = [];
    const values = [];
    groupPresent.forEach((g) => {
      years.forEach((year) => {
        const parts = new Map();
        rows.forEach((r) => {
          if (Number(r.tg) !== Number(g.id) || Number(r.ano) !== year) return;
          const u = topSet.has(Number(r.uso)) ? Number(r.uso) : -1;
          parts.set(u, (parts.get(u) || 0) + Number(r.area_ha || 0));
        });
        const total = [...parts.values()].reduce((a, v) => a + v, 0);
        categories.push(g.label + " " + year);
        values.push({ g, year, parts, total });
      });
    });
    const useName = (u) => u === -1 ? "Outros" : ((usos.get(u) && usos.get(u).nome) || "Classe " + u);
    const useColor = (u) => u === -1 ? "#b8b8b8" : ((usos.get(u) && usos.get(u).cor) || "#999999");
    const useOrder = new Map(((window.DASH_DATA && window.DASH_DATA.meta && window.DASH_DATA.meta.usos) || []).map((u, i) => [Number(u.cod), i]));
    const names = [...topSet].sort((a, b) => (useOrder.get(a) ?? 9999) - (useOrder.get(b) ?? 9999))
      .concat(values.some((v) => (v.parts.get(-1) || 0) > 0) ? [-1] : []);
    const series = names.map((u) => ({
      name: useName(u),
      type: "bar",
      stack: "total",
      barMaxWidth: 58,
      itemStyle: { color: useColor(u) },
      label: {
        show: true,
        position: "inside",
        fontSize: 10,
        fontWeight: 700,
        fontFamily: MONTSERRAT_FONT,
        color: contrastColor(useColor(u)),
        formatter: (p) => (p.data.pct >= 4 ? fmt1(p.data.pct) + "%\n(" + fmtMha(p.data.mha) + ")" : ""),
      },
      data: values.map((v) => {
        const area = v.parts.get(u) || 0;
        const pct = v.total ? (100 * area) / v.total : 0;
        return { value: pct, pct, mha: area / 1e6 };
      }),
    }));
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (ps) => {
          const i = ps && ps[0] ? ps[0].dataIndex : 0;
          const v = values[i];
          if (!v) return "";
          return "<b>" + v.g.label + " · " + v.year + "</b><br>" +
            ps.filter((p) => p.data && p.data.pct > 0).map((p) => p.marker + p.seriesName + ": " + fmt1(p.data.pct) + "% · " + fmtMha(p.data.mha)).join("<br>");
        },
      },
      legend: {
        type: "scroll",
        bottom: 0,
        textStyle: { fontSize: 11, fontFamily: MONTSERRAT_FONT, color: "#555555" },
        pageTextStyle: { color: "#666666" },
        icon: "roundRect",
        itemWidth: 13,
        itemHeight: 9,
      },
      grid: { left: 56, right: 22, top: 26, bottom: 70, containLabel: true },
      xAxis: {
        type: "category",
        data: categories,
        axisLabel: { fontSize: 10, fontFamily: MONTSERRAT_FONT, interval: 0, rotate: 0, width: 100, overflow: "truncate" },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        max: 100,
        axisLabel: { fontSize: 11, fontFamily: MONTSERRAT_FONT, formatter: "{value}%" },
        splitLine: { lineStyle: { color: "#eeeeee" } },
      },
      series,
    };
  }

  const TEX_USE_GROUPS = [
    { id: "native", label: "Vegetação nativa", color: "#1f8d49", codes: [3, 4, 5, 6, 7, 11, 12, 32, 49, 50, 77, 84] },
    { id: "pasture", label: "Pastagem", color: "#edde8e", codes: [15] },
    { id: "agri", label: "Agricultura", color: "#e974ed", codes: [18, 19, 20, 35, 36, 39, 40, 41, 46, 47, 48, 62] },
    { id: "mosaic", label: "Mosaico de usos", color: "#ffefc3", codes: [21] },
    { id: "silvi", label: "Silvicultura", color: "#7a5900", codes: [9] },
    { id: "nonveg", label: "Área não vegetada", color: "#d4271e", codes: [23, 24, 25, 29, 30, 31, 33, 75, 91] },
  ];

  function textureGroupedUseOption(C, yearA, yearB) {
    const defs = TEX_USE_GROUPS;
    const groupOf = new Map();
    defs.forEach((g) => g.codes.forEach((code) => groupOf.set(code, g.id)));
    const years = [Number(yearA), Number(yearB)];
    const rows = (C.rows || []).filter((r) => r.tg > 0 && years.includes(Number(r.ano)) && r.uso > 0);
    const groups = (C.texture_groups || []).filter((g) => rows.some((r) => Number(r.tg) === Number(g.id)));
    const groupList = groups.slice().sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
    const panelData = groupList.map((g) => years.map((year) => {
      const parts = new Map();
      rows.forEach((r) => {
        if (Number(r.tg) !== Number(g.id) || Number(r.ano) !== year) return;
        const gid = groupOf.get(Number(r.uso)) || "other";
        parts.set(gid, (parts.get(gid) || 0) + Number(r.area_ha || 0));
      });
      const total = [...parts.values()].reduce((a, v) => a + v, 0);
      return { g, year, parts, total };
    }));
    const used = defs.filter((d) => panelData.some((pair) => pair.some((v) => (v.parts.get(d.id) || 0) > 0)));
    if (panelData.some((pair) => pair.some((v) => (v.parts.get("other") || 0) > 0))) {
      used.push({ id: "other", label: "Outros", color: "#b8b8b8" });
    }
    const panelLeft = groupList.map((_, i) => 6 + i * 18.5);
    const series = [];
    used.forEach((d) => {
      groupList.forEach((g, pi) => {
        const col = contrastColor(d.color);
        series.push({
          name: d.label,
          type: "bar",
          stack: "panel-" + pi,
          xAxisIndex: pi,
          yAxisIndex: pi,
          barWidth: "96%",
          itemStyle: { color: d.color },
          labelLayout: { hideOverlap: true },
          label: {
            show: true,
            position: "inside",
            color: col,
            rich: {
              pct: { fontSize: 16, fontWeight: 700, lineHeight: 19, color: col, fontFamily: MONTSERRAT_FONT },
              mha: { fontSize: 12, fontWeight: 600, lineHeight: 15, color: col, fontFamily: MONTSERRAT_FONT },
            },
            formatter: (p) => {
              if (!p.data || p.data.pct == null || p.data.pct < 3) return "";
              const pctText = "{pct|" + fmt1(p.data.pct) + "%}";
              const areaText = "{mha|(" + fmtMha(p.data.mha) + ")}";
              return p.data.pct < 5 ? pctText + " " + areaText : pctText + "\n" + areaText;
            },
          },
          data: years.map((year, yi) => {
            const v = panelData[pi][yi];
            const area = v.parts.get(d.id) || 0;
            const pct = v.total ? (100 * area) / v.total : 0;
            return { value: pct, pct, mha: area / 1e6 };
          }),
        });
      });
    });
    return {
      textStyle: { fontFamily: MONTSERRAT_FONT, fontSize: 22 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (ps) => {
          if (!ps || !ps.length) return "";
          return "<b>" + ps[0].axisValue + "</b><br>" +
            ps.filter((p) => p.data && p.data.pct > 0.05)
              .map((p) => p.marker + p.seriesName + ": " + fmt1(p.data.pct) + "% · " + fmtMha(p.data.mha))
              .join("<br>");
        },
      },
      title: groupList.map((g, i) => ({
        text: "{sw|}  " + g.label,
        left: panelLeft[i] + "%",
        top: 6,
        textStyle: {
          fontSize: 24,
          fontWeight: 700,
          color: "#444444",
          fontFamily: MONTSERRAT_FONT,
          rich: {
            sw: { backgroundColor: g.color, width: 18, height: 18, borderRadius: 2 },
          },
        },
      })),
      grid: groupList.map((_, i) => ({
        left: panelLeft[i] + "%",
        width: "14%",
        top: 84,
        bottom: 56,
      })),
      xAxis: groupList.map((g, i) => ({
        type: "category",
        gridIndex: i,
        data: years.map((y) => String(y)),
        axisLabel: {
          fontSize: 22,
          fontFamily: MONTSERRAT_FONT,
          color: "#333333",
          interval: 0,
          rotate: 0,
        },
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "#999999" } },
      })),
      yAxis: groupList.map((g, i) => ({
        type: "value",
        gridIndex: i,
        min: 0,
        max: 100,
        axisLabel: {
          show: i === 0,
          fontSize: 20,
          fontFamily: MONTSERRAT_FONT,
          color: "#555555",
          formatter: "{value}%",
        },
        axisTick: { show: false },
        axisLine: { show: false },
        splitLine: { show: true, lineStyle: { color: "#eeeeee" } },
        splitNumber: 5,
      })),
      series,
    };
  }

  const CHART_IDS = {
    uso: "chartUso",
    uso_grandes: "chartGrandes",
    agricultura: "chartAgricultura",
    classes: "chartClasses",
    biomas_media: "chartBiomasMedia",
    biomas_massa: "chartBiomasMassa",
    amostras: "chartAmostras",
    tex_area: "chartTexArea",
    tex_biomes: "chartTexBiomas",
    tex_comp: "chartTexComp",
    tex_grouped: "chartTexGrouped",
  };

  function csvField(v) {
    const s = v == null ? "" : String(v);
    return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function csvNum(v) {
    return Number(v).toFixed(1).replace(".", ",");
  }

  function chartCsv(key, D) {
    const currentYear = String(state.chartsYear || 2025);
    if (key === "uso") {
      const year = currentYear;
      const all = usoEntries(D).map((e) => ({
        name: e.name, code: e.code, value: usoEntryValue(D, e, year),
      }));
      const entries = all.filter((e) => state.usoSelected && state.usoSelected[e.code])
        .sort((a, b) => b.value - a.value);
      const brasilTotal = all.reduce((a, e) => a + e.value, 0);
      const selectedTotal = entries.reduce((a, e) => a + e.value, 0);
      const outros = Math.max(0, brasilTotal - selectedTotal);
      const rows = entries.map((e) => [year, e.name, csvNum(e.value)]);
      if (outros > 0.0005) rows.push([year, "Outros", csvNum(outros)]);
      return {
        name: "graficos-massa-uso-" + year,
        rows: [["ano", "classe", "Gt"]].concat(rows),
      };
    }
    if (key === "uso_grandes") {
      const year = currentYear;
      const G = D.massa_grandes;
      const y = G && G.anos ? (G.anos[year] || G.anos["2025"]) : null;
      if (G && y) {
        return {
          name: "graficos-massa-grandes-classes-" + year,
          rows: [["ano", "grande_classe", "Gt"]].concat(
            G.labels.map((l, i) => [year, l, csvNum(y.values[i])])
          ),
        };
      }
      return { name: "graficos-massa-grandes-classes-" + year, rows: [["ano", "grande_classe", "Gt"]] };
    }
    if (key === "agricultura") {
      const year = currentYear;
      const A = D.massa_agricultura;
      const y = A && A.anos ? (A.anos[year] || A.anos["2025"]) : null;
      if (A && y) {
        return {
          name: "graficos-massa-agricultura-" + year,
          rows: [["ano", "classe_agricola", "Gt"]].concat(
            A.labels.map((l, i) => [year, l, csvNum(y.values[i])])
          ),
        };
      }
      return { name: "graficos-massa-agricultura-" + year, rows: [["ano", "classe_agricola", "Gt"]] };
    }
    if (key === "classes") {
      const per = D.cos_classes.por_ano;
      const c = (per && per[currentYear]) ? per[currentYear] : D.cos_classes;
      return {
        name: "graficos-area-classes-cos-" + currentYear,
        rows: [["classe_t_ha", "area_mha", "percentual"]].concat(
          c.labels.map((l, i) => [l + " t/ha", csvNum(c.areas_mha[i]), csvNum(c.pct[i])])
        ),
      };
    }
    if (key === "biomas_media") {
      const per = D.biomas.por_ano;
      const B = (per && per[currentYear]) ? per[currentYear] : D.biomas;
      return {
        name: "graficos-cos-medio-biomas-" + currentYear,
        rows: [["bioma", "t_ha"]].concat(B.labels.map((l, i) => [l, csvNum(B.medias[i])])),
      };
    }
    if (key === "biomas_massa") {
      const per = D.biomas.por_ano;
      const B = (per && per[currentYear]) ? per[currentYear] : D.biomas;
      return {
        name: "graficos-massa-biomas-" + currentYear,
        rows: [["bioma", "Gt"]].concat(B.labels.map((l, i) => [l, csvNum(B.massas_gt[i])])),
      };
    }
    if (key === "tex_area") {
      const TA = window.TEXTURE_AREA_DATA;
      const header = [["classe_textural", "area_mha", "percentual"]];
      if (!TA) return { name: "graficos-area-textura-2025", rows: header };
      const rows = TA.rows || [];
      const total = rows.reduce((a, r) => a + Number(r.area_ha || 0), 0);
      const areas = new Map();
      rows.forEach((r) => areas.set(Number(r.tg), (areas.get(Number(r.tg)) || 0) + Number(r.area_ha || 0)));
      const data = (TA.texture_groups || [])
        .filter((g) => (areas.get(Number(g.id)) || 0) > 0)
        .map((g) => {
          const area = areas.get(Number(g.id)) || 0;
          return [g.label, csvNum(area / 1e6), csvNum(total ? (100 * area) / total : 0)];
        });
      return { name: "graficos-area-textura-2025", rows: header.concat(data) };
    }

    if (key === "tex_biomes") {
      const TA = window.TEXTURE_AREA_DATA;
      const header = [["bioma", "classe_textural", "area_mha", "percentual"]];
      if (!TA) return { name: "graficos-biomas-textura-2025", rows: header };
      const biom = new Map(((window.DASH_DATA && window.DASH_DATA.meta && window.DASH_DATA.meta.biomas) || []).map((b) => [Number(b.v), b.nome]));
      const rows = TA.rows || [];
      const selected = state.texGroups || new Set((TA.texture_groups || []).map((g) => Number(g.id)));
      const biomeOrder = [1, 2, 3, 4, 5, 6].filter((bm) => rows.some((r) => Number(r.bm) === bm));
      const totals = new Map();
      const areas = new Map();
      rows.forEach((r) => {
        const bm = Number(r.bm);
        const tg = Number(r.tg);
        const area = Number(r.area_ha || 0);
        totals.set(bm, (totals.get(bm) || 0) + area);
        areas.set(bm + "|" + tg, (areas.get(bm + "|" + tg) || 0) + area);
      });
      const data = [];
      biomeOrder.forEach((bm) => {
        const total = totals.get(bm) || 0;
        (TA.texture_groups || []).forEach((g) => {
          const tg = Number(g.id);
          if (!selected.has(tg)) return;
          const area = areas.get(bm + "|" + tg) || 0;
          if (area <= 0) return;
          data.push([
            biom.get(bm) || "Bioma " + bm,
            g.label,
            csvNum(area / 1e6),
            csvNum(total ? (100 * area) / total : 0),
          ]);
        });
      });
      return { name: "graficos-biomas-textura-2025", rows: header.concat(data) };
    }

    if (key === "tex_comp") {
      const C = window.COS_TEXTURE_DATA;
      const yearA = (document.getElementById("texCompYearA") || {}).value || "1985";
      const yearB = (document.getElementById("texCompYearB") || {}).value || "2025";
      const header = [["ano", "classe_textural", "classe_uso", "area_mha", "percentual"]];
      if (!C) return { name: "graficos-uso-textura-" + yearA + "-" + yearB, rows: header };
      const usos = new Map(((window.DASH_DATA && window.DASH_DATA.meta && window.DASH_DATA.meta.usos) || []).map((u) => [Number(u.cod), u]));
      const years = [Number(yearA), Number(yearB)];
      const rows = (C.rows || []).filter((r) => r.tg > 0 && years.includes(Number(r.ano)) && r.uso > 0);
      const totalUse = new Map();
      rows.forEach((r) => totalUse.set(Number(r.uso), (totalUse.get(Number(r.uso)) || 0) + Number(r.area_ha || 0)));
      const topUses = [...totalUse.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([u]) => u);
      const selected = state.texCompUses || new Set(topUses);
      const topSet = new Set([...selected].map(Number).filter((u) => totalUse.has(u)));
      const groupPresent = (C.texture_groups || []).filter((g) => rows.some((r) => Number(r.tg) === Number(g.id)));
      const useName = (u) => u === -1 ? "Outros" : ((usos.get(u) && usos.get(u).nome) || "Classe " + u);
      const useOrder = new Map(((window.DASH_DATA && window.DASH_DATA.meta && window.DASH_DATA.meta.usos) || []).map((u, i) => [Number(u.cod), i]));
      const data = [];
      groupPresent.forEach((g) => {
        years.forEach((year) => {
          const parts = new Map();
          rows.forEach((r) => {
            if (Number(r.tg) !== Number(g.id) || Number(r.ano) !== year) return;
            const u = topSet.has(Number(r.uso)) ? Number(r.uso) : -1;
            parts.set(u, (parts.get(u) || 0) + Number(r.area_ha || 0));
          });
          const total = [...parts.values()].reduce((a, v) => a + v, 0);
          const names = [...topSet].sort((a, b) => (useOrder.get(a) ?? 9999) - (useOrder.get(b) ?? 9999))
            .concat((parts.get(-1) || 0) > 0 ? [-1] : []);
          names.forEach((u) => {
            const area = parts.get(u) || 0;
            if (area <= 0) return;
            data.push([year, g.label, useName(u), csvNum(area / 1e6), csvNum(total ? (100 * area) / total : 0)]);
          });
        });
      });
      return { name: "graficos-uso-textura-" + yearA + "-" + yearB, rows: header.concat(data) };
    }

    if (key === "tex_grouped") {
      const C = window.COS_TEXTURE_DATA;
      const yearA = (document.getElementById("texGroupedYearA") || {}).value || "1985";
      const yearB = (document.getElementById("texGroupedYearB") || {}).value || "2025";
      const header = [["ano", "classe_textural", "classe_uso_agrupada", "area_mha", "percentual"]];
      if (!C) return { name: "graficos-uso-agrupado-textura-" + yearA + "-" + yearB, rows: header };
      const groupOf = new Map();
      TEX_USE_GROUPS.forEach((g) => g.codes.forEach((code) => groupOf.set(code, g.id)));
      const years = [Number(yearA), Number(yearB)];
      const rows = (C.rows || []).filter((r) => r.tg > 0 && years.includes(Number(r.ano)) && r.uso > 0);
      const groups = (C.texture_groups || []).filter((g) => rows.some((r) => Number(r.tg) === Number(g.id)));
      const data = [];
      groups.forEach((g) => {
        years.forEach((year) => {
          const parts = new Map();
          rows.forEach((r) => {
            if (Number(r.tg) !== Number(g.id) || Number(r.ano) !== year) return;
            const gid = groupOf.get(Number(r.uso)) || "other";
            parts.set(gid, (parts.get(gid) || 0) + Number(r.area_ha || 0));
          });
          const total = [...parts.values()].reduce((a, v) => a + v, 0);
          TEX_USE_GROUPS.forEach((d) => {
            const area = parts.get(d.id) || 0;
            if (area <= 0) return;
            data.push([year, g.label, d.label, csvNum(area / 1e6), csvNum(total ? (100 * area) / total : 0)]);
          });
          const other = parts.get("other") || 0;
          if (other > 0) {
            data.push([year, g.label, "Outros", csvNum(other / 1e6), csvNum(total ? (100 * other) / total : 0)]);
          }
        });
      });
      return { name: "graficos-uso-agrupado-textura-" + yearA + "-" + yearB, rows: header.concat(data) };
    }

    const labels = D.biomas.labels;
    const per = D.biomas.amostras_por_ano;
    const totals = {
      counts: Array.isArray(D.biomas.amostras) ? D.biomas.amostras : [],
      pct: D.biomas.amostras_pct || [],
    };
    const A = state.samplesAllYears
      ? totals
      : ((per && per[currentYear]) ? per[currentYear] : totals);
    return {
      name: "graficos-amostras-biomas-" + (state.samplesAllYears ? "todos-anos" : currentYear),
      rows: [["bioma", "amostras", "percentual"]].concat(
        labels.map((l, i) => [l, A.counts[i], csvNum(A.pct[i])])
      ),
    };
  }

  function exportChart(key, kind, D) {
    if (kind === "png") {
      const id = CHART_IDS[key];
      const el = id && document.getElementById(id);
      const ch = el && window.echarts ? window.echarts.getInstanceByDom(el) : null;
      if (!ch) return;
      let url = null;
      const ew = el ? Number(el.dataset.exportWidth) || 0 : 0;
      const eh = el ? Number(el.dataset.exportHeight) || 0 : 0;
      if (ew || eh) {
        const w = ew || Math.round(el.clientWidth || ch.getWidth());
        const h = eh || Math.round(el.clientHeight || ch.getHeight());
        const tmp = document.createElement("div");
        tmp.style.cssText = "position:absolute;left:-100000px;top:0;width:" + w + "px;height:" + h + "px;";
        document.body.appendChild(tmp);
        try {
          const opt = ch.getOption();
          opt.animation = false;
          const tch = window.echarts.init(tmp, null, { renderer: "canvas" });
          tch.setOption(opt, true);
          url = tch.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: "#ffffff" });
          tch.dispose();
        } catch (e) {
          url = null;
        }
        tmp.remove();
      }
      if (!url) url = ch.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: "#ffffff" });
      const a = document.createElement("a");
      a.href = url;
      a.download = "graficos-" + key + ".png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    const csv = chartCsv(key, D);
    const text = "\uFEFF" + csv.rows.map((r) => r.map(csvField).join(";")).join("\r\n");
    downloadBlob(csv.name + ".csv", new Blob([text], { type: "text/csv;charset=utf-8" }));
  }

  function updateChartsYear(D, year) {
    state.chartsYear = Number(year);
    const m = state.chartMap || {};
    if (m.uso) m.uso.setOption(usoOption(D, year), true);
    if (m.grandes) m.grandes.setOption(grandesOption(D, year), true);
    if (m.agricultura) m.agricultura.setOption(agriculturaOption(D, year), true);
    if (m.classes) m.classes.setOption(classesOption(D, year), true);
    if (m.biomasMedia) m.biomasMedia.setOption(biomasMediaOption(D, year), true);
    if (m.biomasMassa) m.biomasMassa.setOption(biomasMassaOption(D, year), true);
    if (m.amostras) m.amostras.setOption(amostrasOption(D, year, state.samplesAllYears), true);
    document.querySelectorAll("[data-chart-year]").forEach((el) => { el.textContent = String(year); });
    buildUsoClassesPicker(D);
    updateSamplesLabel();
  }

  function updateSamplesLabel() {
    const el = document.getElementById("samplesYearLabel");
    const mode = document.getElementById("chartAmostrasMode");
    if (!el) return;
    el.textContent = (mode && mode.value === "todos") ? "todos os anos" : String(state.chartsYear);
  }

  function refreshAmostrasChart(D) {
    if (state.chartMap && state.chartMap.amostras) {
      state.chartMap.amostras.setOption(
        amostrasOption(D, state.chartsYear, state.samplesAllYears), true
      );
    }
  }

  function updateSamplesMode(D) {
    const mode = document.getElementById("chartAmostrasMode");
    state.samplesAllYears = !!(mode && mode.value === "todos");
    refreshAmostrasChart(D);
    updateSamplesLabel();
  }

  function setupScale(el) {
    const previewH = Number(el.dataset.previewHeight) || 0;
    const exportH = Number(el.dataset.exportHeight) || 0;
    const exportW = Number(el.dataset.exportWidth) || 0;
    if (!exportH || (!previewH && !exportW)) return null;
    const wrap = document.createElement("div");
    wrap.className = "chart-scale-wrap";
    el.parentNode.insertBefore(wrap, el);
    wrap.appendChild(el);
    el.style.height = exportH + "px";
    el.style.transformOrigin = "top left";
    wrap.style.height = previewH + "px";
    const fit = () => {
      const avail = Math.max(200, Math.round(wrap.clientWidth || el.clientWidth || 600));
      if (exportW) {
        const hCap = previewH ? previewH / exportH : 1;
        const s = Math.min(1, avail / exportW, hCap);
        const shownW = exportW * s;
        el.style.width = exportW + "px";
        el.style.height = exportH + "px";
        el.style.transform = "scale(" + s + ")";
        el.style.marginLeft = Math.max(0, Math.round((avail - shownW) / 2)) + "px";
        wrap.style.height = Math.round(exportH * s) + "px";
        return;
      }
      el.style.marginLeft = "0px";
      const s = Math.min(1, previewH / exportH);
      const designW = Math.max(200, Math.round(avail / s));
      el.style.width = designW + "px";
      el.style.height = exportH + "px";
      el.style.transform = "scale(" + s + ")";
      wrap.style.height = previewH + "px";
    };
    fit();
    return fit;
  }

  function initCharts() {
    if (state.chartsReady) return;
    const D = window.GRAFICOS_DATA;
    if (!D || !window.echarts) return;
    state.chartsReady = true;
    const mk = (id, option) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const fit = setupScale(el);
      if (fit) state.scales.push(fit);
      const ch = window.echarts.init(el);
      ch.setOption(option);
      state.charts.push(ch);
      return ch;
    };
    const yearSel = $("#chartsYear");
    const years = (D.meta && Array.isArray(D.meta.anos))
      ? D.meta.anos
      : [Number((D.meta && D.meta.ano) || 2025)];
    if (yearSel) {
      yearSel.innerHTML = "";
      years.forEach((y) => yearSel.add(new Option(String(y), String(y))));
      yearSel.value = String((D.meta && D.meta.ano) || 2025);
      state.chartsYear = Number(yearSel.value);
    }
    if (!state.usoSelected) initUsoSelection(D);
    buildUsoClassesPicker(D);
    const TA = window.TEXTURE_AREA_DATA;
    document.getElementById("cardTexArea")?.toggleAttribute("hidden", !TA);
    document.getElementById("cardTexBiomes")?.toggleAttribute("hidden", !TA);
    state.chartMap = {
      texArea: TA ? mk("chartTexArea", textureAreaOption(TA)) : null,
      texBiomas: TA ? mk("chartTexBiomas", textureBiomesOption(TA)) : null,
      uso: mk("chartUso", usoOption(D, state.chartsYear)),
      grandes: mk("chartGrandes", grandesOption(D, state.chartsYear)),
      agricultura: mk("chartAgricultura", agriculturaOption(D, state.chartsYear)),
      classes: mk("chartClasses", classesOption(D, state.chartsYear)),
      biomasMedia: mk("chartBiomasMedia", biomasMediaOption(D, state.chartsYear)),
      biomasMassa: mk("chartBiomasMassa", biomasMassaOption(D, state.chartsYear)),
      amostras: mk("chartAmostras", amostrasOption(D, state.chartsYear, true)),
    };
    if (TA) {
      initTexGroupPicker(TA, () => {
        if (state.chartMap.texBiomas) state.chartMap.texBiomas.setOption(textureBiomesOption(TA, state.texGroups), true);
      });
    }
    const C = window.COS_TEXTURE_DATA;
    const texA = document.getElementById("texCompYearA");
    const texB = document.getElementById("texCompYearB");
    if (C && texA && texB) {
      const years = C.meta.anos || [];
      [texA, texB].forEach((sel) => {
        sel.innerHTML = "";
        years.forEach((y) => sel.add(new Option(String(y), String(y))));
      });
      texA.value = years.includes(1985) ? "1985" : String(years[0]);
      texB.value = years.includes(2025) ? "2025" : String(years[years.length - 1]);
      const rerender = () => {
        if (state.chartMap.texComp) state.chartMap.texComp.setOption(textureUseOption(C, texA.value, texB.value, state.texCompUses), true);
      };
      initTexCompUses(C, rerender);
      state.chartMap.texComp = mk("chartTexComp", textureUseOption(C, texA.value, texB.value, state.texCompUses));
      texA.addEventListener("change", rerender);
      texB.addEventListener("change", rerender);
      const legend = document.getElementById("texCompLegend");
      if (legend) {
        legend.innerHTML = (C.texture_groups || [])
          .filter((g) => (C.rows || []).some((r) => Number(r.tg) === Number(g.id) && (Number(r.ano) === Number(texA.value) || Number(r.ano) === Number(texB.value))))
          .map((g) => '<span><i style="background:' + g.color + '"></i>' + g.label + "</span>")
          .join("");
      }
    }
    const gA = document.getElementById("texGroupedYearA");
    const gB = document.getElementById("texGroupedYearB");
    if (C && gA && gB) {
      const years = C.meta.anos || [];
      [gA, gB].forEach((sel) => {
        sel.innerHTML = "";
        years.forEach((y) => sel.add(new Option(String(y), String(y))));
      });
      gA.value = years.includes(1985) ? "1985" : String(years[0]);
      gB.value = years.includes(2025) ? "2025" : String(years[years.length - 1]);
      state.chartMap.texGrouped = mk("chartTexGrouped", textureGroupedUseOption(C, gA.value, gB.value));
      const rerender = () => state.chartMap.texGrouped && state.chartMap.texGrouped.setOption(textureGroupedUseOption(C, gA.value, gB.value), true);
      gA.addEventListener("change", rerender);
      gB.addEventListener("change", rerender);
      const legend = document.getElementById("texGroupedLegend");
      if (legend) {
        legend.hidden = true;
        legend.innerHTML = "";
      }
    }
    state.chartUso = state.chartMap.uso;
    if (yearSel) {
      yearSel.addEventListener("change", () => updateChartsYear(D, yearSel.value));
    }
    const modeSel = document.getElementById("chartAmostrasMode");
    if (modeSel) modeSel.addEventListener("change", () => updateSamplesMode(D));
    const ge1Btn = document.getElementById("usoClassesGe1");
    if (ge1Btn) {
      ge1Btn.addEventListener("click", () => {
        usoEntries(D).forEach((e) => {
          state.usoSelected[e.code] = usoEntryValue(D, e, state.chartsYear) >= 1;
        });
        buildUsoClassesPicker(D);
        refreshUsoChart(D);
      });
    }
    const allBtn = document.getElementById("usoClassesAll");
    if (allBtn) {
      allBtn.addEventListener("click", () => {
        usoEntries(D).forEach((e) => { state.usoSelected[e.code] = true; });
        buildUsoClassesPicker(D);
        refreshUsoChart(D);
      });
    }
    const noneBtn = document.getElementById("usoClassesNone");
    if (noneBtn) {
      noneBtn.addEventListener("click", () => {
        usoEntries(D).forEach((e) => { state.usoSelected[e.code] = false; });
        buildUsoClassesPicker(D);
        refreshUsoChart(D);
      });
    }
    updateSamplesLabel();
    document.querySelectorAll("[data-chart-export]").forEach((btn) => {
      btn.addEventListener("click", () => exportChart(btn.dataset.chartExport, btn.dataset.kind, D));
    });
    const note = $("#chartsNote");
    if (note) {
      const nAmostras = Array.isArray(D.biomas.amostras) ? D.biomas.amostras.reduce((a, b) => a + b, 0) : 0;
      note.textContent =
        "Fonte: " + D.meta.fonte + " (" +
        fmtInt(D.meta.pixels || D.meta.amostra_pixels) + " pixels). Área total estimada: " +
        fmt1(D.cos_classes.total_mha) + " Mha. Amostras de treinamento: " +
        fmtInt(nAmostras) + " pontos. Série 1985–2025; escolha o ano acima.";
    }
    if (window.TRAINING_MAP) window.TRAINING_MAP.render();
    window.addEventListener("resize", () => {
      state.scales.forEach((fit) => fit());
      state.charts.forEach((c) => c.resize());
      if (window.TRAINING_MAP) window.TRAINING_MAP.render();
    });
  }

  function switchToolView(view) {
    state.toolView = view === "charts" ? "charts" : "gen";
    const app = document.getElementById("toolsApp");
    const gen = document.getElementById("toolViewGen");
    const charts = document.getElementById("toolViewCharts");
    const side = app ? app.querySelector("aside.sidebar") : null;
    if (gen) gen.hidden = state.toolView !== "gen";
    if (charts) charts.hidden = state.toolView !== "charts";
    if (side) side.hidden = state.toolView !== "gen";
    if (app) app.classList.toggle("charts-view", state.toolView === "charts");
    document.querySelectorAll("[data-tooltab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.tooltab === state.toolView);
    });
    if (state.toolView === "charts") {
      initCharts();
      requestAnimationFrame(() => {
        state.scales.forEach((fit) => fit());
        state.charts.forEach((c) => c.resize());
        if (window.TRAINING_MAP) window.TRAINING_MAP.render();
      });
    } else if (state.map) {
      requestAnimationFrame(() => state.map.invalidateSize());
    }
  }

  function init() {
    if (state.map) return;
    const year = $("#toolYear");
    if (year) {
      year.innerHTML = "";
      for (let y = 2025; y >= 1985; y--) {
        year.innerHTML += "<option value='" + y + "'>" + y + "</option>";
      }
      year.value = "2025";
      year.addEventListener("change", (e) => {
        state.year = Number(e.target.value);
        scheduleMapPreview();
      });
    }
    const width = $("#toolWidth");
    if (width) {
      width.addEventListener("change", (e) => { state.width = Number(e.target.value); });
    }

    const gifYears = [];
    for (let y = 1985; y <= 2025; y++) gifYears.push(y);
    ["toolGifStart", "toolGifEnd"].forEach((id) => {
      const el = $("#" + id);
      if (!el) return;
      el.innerHTML = "";
      gifYears.forEach((y) => el.add(new Option(String(y), String(y))));
    });
    const gs = $("#toolGifStart");
    if (gs) gs.value = "2000";
    const ge = $("#toolGifEnd");
    if (ge) ge.value = "2025";
    const gifBtn = $("#toolGifGenerate");
    if (gifBtn) gifBtn.addEventListener("click", generateGif);
    const gifDl = $("#toolGifDownload");
    if (gifDl) {
      gifDl.addEventListener("click", () => {
        if (state.gifBlob) downloadBlob(state.gifName || "mapbiomas_cos.gif", state.gifBlob);
      });
    }

    const depthSel = $("#toolDepth");
    if (depthSel) {
      depthSel.addEventListener("change", (e) => {
        state.depth = e.target.value;
        resetPreview();
        scheduleMapPreview();
      });
    }

    const volumeSel = $("#toolVolume");
    if (volumeSel) {
      volumeSel.innerHTML = "";
      VOLUMES.forEach(([value, label]) => volumeSel.add(new Option(label, value)));
      volumeSel.value = state.volume;
      volumeSel.addEventListener("change", (e) => {
        state.volume = e.target.value;
        resetPreview();
        scheduleMapPreview();
      });
    }

    const layerSel = $("#toolLayer");
    if (layerSel) {
      state.layer = layerSel.value || "cos";
      layerSel.addEventListener("change", async (e) => {
        state.layer = e.target.value;
        refreshLayerUI();
        resetPreview();
        try {
          await loadLegend();
        } catch (err) {
          status("Falha ao carregar legenda: " + (err.message || err));
        }
      });
    }
    refreshLayerUI();
    initMap();
    updateBoundsUI();
    loadLegend().catch((e) => status("Falha ao carregar legenda: " + (e.message || e)));

    $("#toolDraw").addEventListener("click", () => setDrawing(!state.drawing));
    $("#toolBrazil").addEventListener("click", resetToBrazil);
    $("#toolGenerate").addEventListener("click", generate);
    $("#toolResetColors").addEventListener("click", resetColors);

    const typeSel = $("#toolTerritoryType");
    if (typeSel) {
      typeSel.addEventListener("change", async (e) => {
        const categoryId = Number(e.target.value);
        state.categoryId = categoryId;
        clearTerritory();
        const searchWrap = $("#toolTerritorySearchWrap");
        const searchInput = $("#toolTerritorySearch");
        if (searchWrap) searchWrap.hidden = categoryId !== 230;
        if (searchInput) searchInput.value = "";
        if (categoryId === 213) {
          resetToBrazil();
          return;
        }
        if (categoryId === 230) {
          const sel = $("#toolTerritory");
          if (sel) {
            sel.innerHTML = "";
            sel.add(new Option("Digite ao menos 3 letras…", ""));
          }
          note("Busque um município pelo nome (mín. 3 letras).");
        } else {
          await loadTerritories(categoryId);
        }
        resetBrazil();
      });
    }

    const territorySel = $("#toolTerritory");
    if (territorySel) {
      territorySel.addEventListener("change", (e) => selectTerritory(e.target.value));
    }

    const searchInput = $("#toolTerritorySearch");
    if (searchInput) {
      let searchTimer = 0;
      searchInput.addEventListener("input", (e) => {
        clearTimeout(searchTimer);
        const term = e.target.value.trim();
        searchTimer = setTimeout(() => searchMunicipalities(term), 450);
      });
    }

    const outline = $("#toolRegionOutline");
    if (outline) {
      outline.addEventListener("change", () => {
        const tools = $("#toolTerritoryTools");
        if (tools) tools.hidden = !outline.checked;
        renderRegionLayer();
      });
    }

    [["brazil", "toolOvBrazil"], ["biomes", "toolOvBiomes"], ["states", "toolOvStates"], ["regions", "toolOvRegions"]].forEach(([key, id]) => {
      const cb = $("#" + id);
      if (cb) cb.addEventListener("change", () => toggleCategoryOverlay(key, cb.checked));
    });

    ["brazil", "biomes", "states", "regions"].forEach((key) => {
      const c = $("#toolOv" + capKey(key) + "Color");
      const w = $("#toolOv" + capKey(key) + "Width");
      if (c) c.addEventListener("input", refreshCategoryStyles);
      if (w) w.addEventListener("input", refreshCategoryStyles);
    });
    const ovFill = $("#toolOvFill");
    if (ovFill) {
      ovFill.addEventListener("change", () => {
        const wrap = $("#toolFillStyleWrap");
        if (wrap) wrap.hidden = !ovFill.checked;
        refreshCategoryStyles();
      });
    }
    const fillColorEl = $("#toolFillColor");
    if (fillColorEl) fillColorEl.addEventListener("input", refreshCategoryStyles);
    const fillOpacityEl = $("#toolFillOpacity");
    if (fillOpacityEl) fillOpacityEl.addEventListener("input", refreshCategoryStyles);
    $("#toolDownload").addEventListener("click", () => {
      if (!state.canvas) return;
      state.canvas.toBlob((blob) => {
        if (blob) downloadBlob(exportName(), blob);
      }, "image/png");
    });
    $("#toolOverlay").addEventListener("change", async (e) => {
      await loadOverlay(e.target.files[0]);
      const has = !!state.overlay;
      const wrap = $("#toolFileStyleWrap");
      const hint = $("#toolFileHint");
      if (wrap) wrap.hidden = !has;
      if (hint) hint.hidden = has;
    });
    $("#toolClasses").addEventListener("input", (e) => {
      const ci = e.target.dataset.class;
      if (ci != null) {
        state.classes[Number(ci)].enabled = e.target.checked;
        scheduleMapPreview();
        return;
      }
      const co = e.target.dataset.color;
      if (co != null) {
        state.classes[Number(co)].color = e.target.value;
        scheduleMapPreview();
      }
    });

    document.querySelectorAll("[data-tooltab]").forEach((btn) => {
      btn.addEventListener("click", () => switchToolView(btn.dataset.tooltab));
    });
  }

  window.TOOLS_APP = {
    show() {
      init();
      if (state.map) requestAnimationFrame(() => state.map.invalidateSize());
      switchToolView(state.toolView);
    },
    showView(view) {
      init();
      switchToolView(view);
    },
    currentView() {
      return state.toolView;
    },
    resize() {
      if (state.map) state.map.invalidateSize();
      state.scales.forEach((fit) => fit());
      state.charts.forEach((c) => c.resize());
      if (window.TRAINING_MAP) window.TRAINING_MAP.render();
    },
  };

  // Se a página foi aberta direto em #tools (ou a aba foi clicada antes deste
  // script carregar), o switchTab já rodou e o show() se perdeu. Inicializa aqui.
  function autoShow() {
    const app = document.getElementById("toolsApp");
    if (app && !app.hidden) {
      requestAnimationFrame(() => window.TOOLS_APP.show());
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", autoShow);
  } else {
    autoShow();
  }
})();
