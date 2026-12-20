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

  function composedImageUrl(width) {
    const L = layer();
    const selected = state.classes.filter((c) => c.enabled);
    const q = new URLSearchParams();
    q.set("territoryId", state.territory ? state.territory.id : TERRITORY);
    q.set("subthemeKey", L.subtheme);
    q.set("legendKey", L.legend);
    q.set("year", String(state.year));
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

  async function renderRaster(width, onProgress) {
    const selected = state.classes.filter((c) => c.enabled);
    if (!selected.length) throw new Error("Selecione pelo menos uma classe.");
    if (onProgress) onProgress("Recebendo o mapa…");
    const res = await api(composedImageUrl(width));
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
      state.rect.bringToFront();
      if (state.regionLayer) state.regionLayer.bringToFront();
    } catch (e) {
      /* prévia é opcional; mantém o mapa base */
    }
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

      if ($("#toolWhiteBg").checked) {
        mctx.fillStyle = "#ffffff";
        mctx.fillRect(0, 0, MW, MH);
      }
      mctx.drawImage(raster.canvas, 0, 0);

      if (state.regionGeometry && $("#toolRegionOutline").checked) {
        set("Desenhando limite do território…");
        drawRegion(mctx, MW, MH);
      }

      if (state.overlay) {
        set("Desenhando contorno…");
        drawOverlay(mctx, MW, MH);
      }

      const final = withFooter(mapCanvas, selected, $("#toolLegend").checked);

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

  function drawRing(ctx, ring, W, H) {
    if (!ring || !ring.length) return;
    ctx.beginPath();
    ring.forEach((pt, i) => {
      const p = project(pt[0], pt[1], W, H);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
    });
    ctx.closePath();
  }

  function strokeGeometry(ctx, g, W, H, fill, color) {
    if (!g) return;
    if (g.type === "GeometryCollection" && Array.isArray(g.geometries)) {
      g.geometries.forEach((x) => strokeGeometry(ctx, x, W, H, fill, color));
      return;
    }
    if (g.type === "Polygon") {
      g.coordinates.forEach((ring) => drawRing(ctx, ring, W, H));
      if (fill) { ctx.globalAlpha = 0.18; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.stroke();
    } else if (g.type === "MultiPolygon") {
      g.coordinates.forEach((poly) => {
        poly.forEach((ring) => drawRing(ctx, ring, W, H));
        if (fill) { ctx.globalAlpha = 0.18; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1; }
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
    const fill = $("#toolOverlayFill").checked;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    (state.overlay.features || []).forEach((f) => {
      strokeGeometry(ctx, f.geometry, W, H, fill, color);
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

  function withFooter(image, selected, includeLegend) {
    const W = image.width;
    const fs = Math.max(13, Math.round(W / 95));
    const line = Math.round(fs * 1.55);
    const pad = Math.round(fs * 1.3);
    const cols = W > 1200 ? 3 : 2;
    const rows = Math.ceil(selected.length / cols);
    const legendH = includeLegend ? pad * 2 + line + 8 + rows * line : 0;
    const sfs = Math.max(10, Math.round(W / 80));
    const sr = Math.max(11, Math.round(W / 42));
    const elemH = 14 + Math.round(sfs * 3.8) + 2 * sr;
    const baseY = image.height + elemH;
    const out = document.createElement("canvas");
    out.width = W;
    out.height = baseY + legendH;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, out.height);
    ctx.drawImage(image, 0, 0);

    // Escala e norte ficam na faixa branca abaixo do mapa, sem cobri-lo.
    drawScaleNorth(ctx, W, baseY - Math.round(sfs * 0.6) - 4);

    if (includeLegend) {
      ctx.fillStyle = "#191919";
      ctx.font = "700 " + Math.round(fs * 1.15) + "px system-ui, sans-serif";
      ctx.fillText(legendTitle(), pad, baseY + pad + fs);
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
    const row = $("#toolImgRow");
    if (row) row.classList.toggle("single", !L.year);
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
    if (outline) outline.addEventListener("change", renderRegionLayer);
    $("#toolDownload").addEventListener("click", () => {
      if (!state.canvas) return;
      state.canvas.toBlob((blob) => {
        if (blob) downloadBlob(exportName(), blob);
      }, "image/png");
    });
    $("#toolOverlay").addEventListener("change", (e) => loadOverlay(e.target.files[0]));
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
  }

  window.TOOLS_APP = {
    show() {
      init();
      if (state.map) requestAnimationFrame(() => state.map.invalidateSize());
    },
    resize() {
      if (state.map) state.map.invalidateSize();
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
