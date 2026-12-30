/* Aba "Estoque de Carbono Orgânico x uso x textura" */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const NATIONAL_DATA = window.COS_TEXTURE_DATA;
  let DATA = NATIONAL_DATA;
  const D = window.DASH_DATA;
  const charts = {};
  const state = {
    ano: null, level: "group", selectedUses: null, changeA: null, changeB: null,
    recorte: "brasil", uf: null, bioma: null, municipio: null, recorteLabel: "Brasil",
  };
  const MONTSERRAT_FONT = "Montserrat, 'Segoe UI', Arial, sans-serif";
  const triSel = { group: null, subgroup: null, class: null };
  let heatBound = false;
  let territorialLoad = null;
  const municipioLoads = {};
  let recorteToken = 0;

  const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  const fmt1 = (v) => nf1.format(v);
  const nf2 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
  const HEATMAP_HIDDEN_USES = new Set([23, 24, 30]); // Praia/Duna/Areal, Área Urbanizada, Mineração
  const fallbackColors = ["#1f8d49", "#7dc975", "#d6bc74", "#edde8e", "#e974ed", "#db7093", "#ffaa5f", "#ffd966", "#f2b705", "#d4271e", "#9c0027", "#2532e4"];

  const useInfo = new Map();
  const useOrder = new Map();
  ((D && D.meta && D.meta.usos) || []).forEach((u, i) => {
    useInfo.set(Number(u.cod), { name: u.nome, color: u.cor });
    useOrder.set(Number(u.cod), i);
  });
  const groupInfo = new Map(((DATA && DATA.texture_groups) || []).map((g) => [Number(g.id), g]));
  const subgroupInfo = new Map(((DATA && DATA.texture_subgroups) || []).map((g) => [Number(g.id), g]));

  function cssVar(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function useName(code) {
    const u = useInfo.get(Number(code));
    return u && u.name ? u.name : "Classe " + code;
  }

  function useColor(code, index) {
    const u = useInfo.get(Number(code));
    return u && u.color ? u.color : fallbackColors[index % fallbackColors.length];
  }

  function levelMeta() {
    return state.level === "subgroup" ? subgroupInfo : groupInfo;
  }

  function levelName() {
    return state.level === "subgroup" ? "subgrupo textural" : "grupo textural";
  }

  function levelKey(row) {
    return state.level === "subgroup" ? Number(row.ts) : Number(row.tg);
  }

  function rowsForYear(year) {
    const sel = triSel[state.level];
    return (DATA.rows || []).filter(
      (r) => Number(r.ano) === Number(year) && Number(r.uso) > 0 && levelKey(r) > 0 &&
        (!sel || sel.has(levelKey(r)))
    );
  }

  function levelRows() {
    return rowsForYear(state.ano);
  }

  function allLevelRows() {
    return (DATA.rows || []).filter(
      (r) => Number(r.ano) === Number(state.ano) && Number(r.uso) > 0 && levelKey(r) > 0
    );
  }

  function levelList(rows) {
    const present = new Set((rows || levelRows()).map(levelKey));
    const meta = levelMeta();
    return [...present]
      .sort((a, b) => a - b)
      .map((id) => meta.get(id) || { id, label: (state.level === "subgroup" ? "Subgrupo " : "Grupo ") + id, color: "#999999" });
  }

  function levelLabel(id) {
    const m = levelMeta().get(Number(id));
    return m ? m.label : (state.level === "subgroup" ? "Subgrupo " : "Grupo ") + id;
  }

  function levelColor(id) {
    const m = levelMeta().get(Number(id));
    return m ? m.color : "#999999";
  }

  function cells(rows) {
    const map = new Map();
    rows.forEach((r) => {
      const key = levelKey(r);
      const k = key + "|" + r.uso;
      const c = map.get(k) || { key, uso: Number(r.uso), pixels: 0, cos_n: 0, cos_sum: 0, area_ha: 0, cos_area_ha: 0, mass_t: 0 };
      c.pixels += Number(r.pixels) || 0;
      c.cos_n += Number(r.cos_n) || 0;
      c.cos_sum += Number(r.cos_sum) || 0;
      if (r.area_ha != null) c.area_ha += Number(r.area_ha) || 0;
      if (r.cos_area_ha != null) c.cos_area_ha += Number(r.cos_area_ha) || 0;
      if (r.mass_t != null) c.mass_t += Number(r.mass_t) || 0;
      map.set(k, c);
    });
    return map;
  }

  function areaMha(pixels) {
    return (pixels * Number(DATA.meta.pixel_ha || 0.09)) / 1e6;
  }

  function massGt(cosSum) {
    return (cosSum * Number(DATA.meta.pixel_ha || 0.09)) / 1e9;
  }

  function cellAreaHa(c) {
    return c.area_ha != null ? Number(c.area_ha) : c.pixels * Number(DATA.meta.pixel_ha || 0.09);
  }

  function cellCosAreaHa(c) {
    return c.cos_area_ha != null ? Number(c.cos_area_ha) : c.cos_n * Number(DATA.meta.pixel_ha || 0.09);
  }

  function cellMassT(c) {
    return c.mass_t != null ? Number(c.mass_t) : c.cos_sum * Number(DATA.meta.pixel_ha || 0.09);
  }

  function cellMean(c) {
    return c.cos_n ? c.cos_sum / c.cos_n : null;
  }

  function topUses(cellMap, limit) {
    const total = new Map();
    cellMap.forEach((c) => {
      total.set(c.uso, (total.get(c.uso) || 0) + c.pixels);
    });
    return [...total.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit || 12)
      .map(([uso]) => uso);
  }

  function allUses(cellMap) {
    const total = new Map();
    cellMap.forEach((c) => {
      if (HEATMAP_HIDDEN_USES.has(Number(c.uso))) return;
      total.set(c.uso, (total.get(c.uso) || 0) + c.pixels);
    });
    return [...total.keys()].sort((a, b) => {
      const oa = useOrder.has(a) ? useOrder.get(a) : 1000 + a;
      const ob = useOrder.has(b) ? useOrder.get(b) : 1000 + b;
      return oa - ob;
    });
  }

  function allUseCodes() {
    const codes = new Set();
    (DATA.rows || []).forEach((r) => {
      if (Number(r.uso) > 0 && !HEATMAP_HIDDEN_USES.has(Number(r.uso))) codes.add(Number(r.uso));
    });
    return [...codes];
  }

  function compactToRows(rows) {
    return rows.map((a) => ({
      ano: Number(a[1]), tg: Number(a[2]), ts: Number(a[3]), uso: Number(a[4]),
      pixels: Number(a[5]), cos_n: Number(a[6]), cos_sum: Number(a[7]),
      area_ha: Number(a[8]), cos_area_ha: Number(a[9]), mass_t: Number(a[10]),
    }));
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const found = document.querySelector('script[data-ct-src="' + src + '"]');
      if (found) {
        resolve();
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.dataset.ctSrc = src;
      s.onload = () => resolve();
      s.onerror = () => {
        s.remove();
        reject(new Error("não foi possível carregar " + src));
      };
      document.head.appendChild(s);
    });
  }

  function ensureTerritorialData() {
    if (window.COS_TEXTURE_TERRITORIAL) return Promise.resolve(window.COS_TEXTURE_TERRITORIAL);
    if (!territorialLoad) {
      territorialLoad = loadScriptOnce("cos_texture_territorial.js").then(() => {
        if (!window.COS_TEXTURE_TERRITORIAL) throw new Error("cos_texture_territorial.js vazio");
        return window.COS_TEXTURE_TERRITORIAL;
      }).catch((e) => {
        territorialLoad = null;
        throw e;
      });
    }
    return territorialLoad;
  }

  function ensureMunicipioData(uf) {
    if (window.COS_TEXTURE_MUN_UF && window.COS_TEXTURE_MUN_UF[uf]) {
      return Promise.resolve(window.COS_TEXTURE_MUN_UF[uf]);
    }
    if (!municipioLoads[uf]) {
      municipioLoads[uf] = loadScriptOnce("cos_texture_municipio/" + uf + ".js").then(() => {
        const d = window.COS_TEXTURE_MUN_UF && window.COS_TEXTURE_MUN_UF[uf];
        if (!d) throw new Error("agregação municipal de " + uf + " ainda não existe");
        return d;
      }).catch((e) => {
        municipioLoads[uf] = null;
        throw e;
      });
    }
    return municipioLoads[uf];
  }

  function ufMeta() {
    return (D && D.meta && D.meta.ufs) || [];
  }

  function biomaMeta() {
    return ((D && D.meta && D.meta.biomas) || []).filter((b) => Number(b.v) > 0);
  }

  function biomaName(id) {
    const b = biomaMeta().find((x) => Number(x.v) === Number(id));
    return b ? b.nome : "Bioma " + id;
  }

  function municipiosForUf(sigla) {
    const u = ufMeta().find((x) => x.sigla === sigla);
    if (!u) return [];
    return ((D && D.meta && D.meta.municipios) || [])
      .filter((m) => Number(m.uf) === Number(u.v))
      .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  }

  function municipioName(code) {
    const m = ((D && D.meta && D.meta.municipios) || []).find((x) => Number(x.v) === Number(code));
    return m ? m.nome : "Município " + code;
  }

  function setRecorteHint(msg) {
    const el = $("#ctRecorteHint");
    if (el) el.textContent = msg;
  }

  function syncYearControls(years) {
    const sel = $("#ctAno");
    if (sel) {
      sel.innerHTML = years.map((y) => '<option value="' + y + '">' + y + "</option>").join("");
      sel.value = String(state.ano);
    }
    const ca = $("#ctChangeA"), cb = $("#ctChangeB");
    if (ca && cb) {
      const opts = years.map((y) => '<option value="' + y + '">' + y + "</option>").join("");
      ca.innerHTML = opts;
      cb.innerHTML = opts;
      ca.value = String(state.changeA);
      cb.value = String(state.changeB);
    }
  }

  function applyActiveRows(rows, label) {
    const years = [...new Set(rows.map((r) => Number(r.ano)))].sort((a, b) => a - b);
    const available = years.length ? years : (NATIONAL_DATA.meta.anos || []);
    DATA = Object.assign({}, NATIONAL_DATA, {
      meta: Object.assign({}, NATIONAL_DATA.meta, {
        anos: available,
        completo: true,
        recorte: label,
      }),
      rows,
    });
    state.recorteLabel = label;
    if (!available.includes(Number(state.ano))) state.ano = available[available.length - 1];
    if (!available.includes(Number(state.changeA))) state.changeA = available[0];
    if (!available.includes(Number(state.changeB))) state.changeB = available[available.length - 1];
    const codes = new Set(allUseCodes());
    if (state.selectedUses) {
      const kept = new Set([...state.selectedUses].filter((c) => codes.has(c)));
      state.selectedUses = kept.size ? kept : null;
    }
    syncYearControls(available);
    renderUseChecks();
    renderAll();
  }

  function toggleRecorteFields() {
    const ufField = $("#ctRecorteUfField");
    const bmField = $("#ctRecorteBiomaField");
    const munField = $("#ctRecorteMunField");
    const isUf = state.recorte === "uf" || state.recorte === "municipio";
    if (ufField) ufField.hidden = !isUf;
    if (bmField) bmField.hidden = state.recorte !== "bioma";
    if (munField) munField.hidden = state.recorte !== "municipio";
  }

  function populateMunicipios(sigla) {
    const sel = $("#ctRecorteMun");
    if (!sel) return;
    const list = municipiosForUf(sigla);
    sel.innerHTML = list.map((m) => '<option value="' + m.v + '">' + m.nome + "</option>").join("");
    if (!list.some((m) => Number(m.v) === Number(state.municipio))) {
      state.municipio = list.length ? Number(list[0].v) : null;
    }
    if (state.municipio != null) sel.value = String(state.municipio);
  }

  async function refreshRecorte() {
    const token = ++recorteToken;
    const recorte = state.recorte;
    try {
      if (recorte === "brasil") {
        state.uf = state.uf || (ufMeta()[0] && ufMeta()[0].sigla);
        applyActiveRows(NATIONAL_DATA.rows || [], "Brasil");
        if (token === recorteToken) setRecorteHint("Brasil: todos os pixels com textura válida no cruzamento nacional.");
        return;
      }
      setRecorteHint("Carregando agregação territorial...");
      const data = await ensureTerritorialData();
      if (token !== recorteToken) return;

      if (recorte === "uf") {
        const uf = state.uf || (ufMeta()[0] && ufMeta()[0].sigla);
        state.uf = uf;
        const rows = (data.uf_rows || []).filter((a) => a[0] === uf);
        if (!rows.length) throw new Error("sem linhas para a UF " + uf);
        applyActiveRows(compactToRows(rows), "UF " + uf);
        if (token === recorteToken) setRecorteHint("UF " + uf + ": mesma metodologia do Brasil, restrita aos pixels da UF.");
      } else if (recorte === "bioma") {
        const id = Number(state.bioma || (biomaMeta()[0] && biomaMeta()[0].v));
        state.bioma = id;
        const rows = (data.bioma_rows || []).filter((a) => Number(a[0]) === id);
        if (!rows.length) throw new Error("sem linhas para o bioma " + biomaName(id));
        applyActiveRows(compactToRows(rows), "Bioma " + biomaName(id));
        if (token === recorteToken) setRecorteHint("Bioma " + biomaName(id) + ": pixels do bioma, em todos os anos.");
      } else if (recorte === "municipio") {
        const uf = state.uf || (ufMeta()[0] && ufMeta()[0].sigla);
        state.uf = uf;
        if (state.municipio == null) populateMunicipios(uf);
        const mun = Number(state.municipio);
        if (!Number.isFinite(mun)) throw new Error("escolha um município");
        const md = await ensureMunicipioData(uf);
        if (token !== recorteToken) return;
        const rows = (md.rows || []).filter((a) => Number(a[0]) === mun);
        if (!rows.length) throw new Error("sem linhas para o município " + municipioName(mun));
        applyActiveRows(compactToRows(rows), municipioName(mun));
        if (token === recorteToken) setRecorteHint(municipioName(mun) + " (" + uf + "): pixels do município, em todos os anos.");
      }
    } catch (e) {
      if (token !== recorteToken) return;
      setRecorteHint("Agregação territorial ainda não disponível. " + e.message + ". Exibindo Brasil.");
      state.recorte = "brasil";
      const sel = $("#ctRecorte");
      if (sel) sel.value = "brasil";
      toggleRecorteFields();
      applyActiveRows(NATIONAL_DATA.rows || [], "Brasil");
    }
  }

  function initRecorteControls() {
    const sel = $("#ctRecorte");
    if (!sel || sel.dataset.bound) return;
    sel.dataset.bound = "1";

    const ufSel = $("#ctRecorteUf");
    if (ufSel) {
      ufSel.innerHTML = ufMeta()
        .map((u) => '<option value="' + u.sigla + '">' + u.sigla + " · " + u.nome + "</option>")
        .join("");
      state.uf = state.uf || (ufMeta()[0] && ufMeta()[0].sigla);
      ufSel.value = state.uf;
    }

    const bmSel = $("#ctRecorteBioma");
    if (bmSel) {
      bmSel.innerHTML = biomaMeta()
        .map((b) => '<option value="' + b.v + '">' + b.nome + "</option>")
        .join("");
      state.bioma = state.bioma || (biomaMeta()[0] && Number(biomaMeta()[0].v));
      bmSel.value = String(state.bioma);
    }

    if (state.uf) populateMunicipios(state.uf);

    sel.addEventListener("change", () => {
      state.recorte = sel.value;
      toggleRecorteFields();
      if (state.recorte === "municipio") populateMunicipios(state.uf);
      refreshRecorte();
    });
    if (ufSel) {
      ufSel.addEventListener("change", () => {
        state.uf = ufSel.value;
        populateMunicipios(state.uf);
        if (state.recorte === "uf" || state.recorte === "municipio") refreshRecorte();
      });
    }
    if (bmSel) {
      bmSel.addEventListener("change", () => {
        state.bioma = Number(bmSel.value);
        if (state.recorte === "bioma") refreshRecorte();
      });
    }
    const munSel = $("#ctRecorteMun");
    if (munSel) {
      munSel.addEventListener("change", () => {
        state.municipio = Number(munSel.value);
        if (state.recorte === "municipio") refreshRecorte();
      });
    }
    toggleRecorteFields();
  }

  function usePixelsForYear() {
    const totals = new Map();
    (DATA.rows || []).forEach((r) => {
      if (Number(r.ano) !== state.ano || Number(r.uso) <= 0) return;
      const u = Number(r.uso);
      totals.set(u, (totals.get(u) || 0) + (Number(r.pixels) || 0));
    });
    return totals;
  }

  function syncUseChecks() {
    const el = $("#ctUseChecks");
    if (!el) return;
    el.querySelectorAll("input[data-use]").forEach((cb) => {
      cb.checked = !state.selectedUses || state.selectedUses.has(Number(cb.dataset.use));
    });
  }

  function renderUseChecks() {
    const el = $("#ctUseChecks");
    if (!el) return;
    const codes = allUseCodes();
    codes.sort((a, b) => {
      const oa = useOrder.has(a) ? useOrder.get(a) : 1000 + a;
      const ob = useOrder.has(b) ? useOrder.get(b) : 1000 + b;
      return oa - ob;
    });
    if (!state.selectedUses) state.selectedUses = new Set(codes);
    el.innerHTML = codes
      .map((code) => {
        const checked = state.selectedUses.has(code) ? " checked" : "";
        return (
          '<label class="ct-use-item"><input type="checkbox" data-use="' + code + '"' + checked + ">" +
          '<i style="background:' + useColor(code, 0) + '"></i><span>' + useName(code) + "</span></label>"
        );
      })
      .join("");
    if (!el.dataset.bound) {
      el.dataset.bound = "1";
      el.addEventListener("change", (e) => {
        const cb = e.target.closest("input[data-use]");
        if (!cb) return;
        const code = Number(cb.dataset.use);
        if (!state.selectedUses) state.selectedUses = new Set(allUseCodes());
        if (cb.checked) state.selectedUses.add(code);
        else state.selectedUses.delete(code);
        renderHeat();
      });
    }
  }

  function baseAxisText() {
    return { text: cssVar("--text", "#191919"), text2: cssVar("--text-2", "#5f6b76"), grid: cssVar("--grid", "#e6eaee") };
  }

  function contrastColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
    if (!m) return "#ffffff";
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.58 ? "#111111" : "#ffffff";
  }

  function renderHeat() {
    const el = $("#ctHeat");
    if (!el) return;
    if (!charts.heat) charts.heat = echarts.init(el);
    const allLevels = levelList(allLevelRows());
    const cmap = cells(allLevelRows());
    const levels = allLevels;
    const uses = allUses(cmap).filter((u) => !state.selectedUses || state.selectedUses.has(Number(u)));
    const sel = triSel[state.level];
    const dimmed = !!sel && sel.size > 0 && sel.size < levels.length;
    const xs = levels.map((g) => g.label);
    const { text, text2, grid } = baseAxisText();
    const muted = echarts.color.modifyAlpha(text2, 0.45);
    const height = Math.max(620, uses.length * 30 + 150);
    el.style.height = height + "px";
    if (charts.heat) charts.heat.resize();
    const ys = uses.map((u) => useName(u));
    const values = [];
    uses.forEach((uso, yi) => {
      levels.forEach((g, xi) => {
        const c = cmap.get(g.id + "|" + uso);
        const mean = c ? cellMean(c) : null;
        if (mean == null) return;
        const item = { value: [xi, yi, mean], c };
        if (dimmed && !sel.has(g.id)) item.itemStyle = { opacity: 0.16 };
        values.push(item);
      });
    });
    const vals = values.map((v) => v.value[2]);
    const min = vals.length ? Math.min(...vals) : 0;
    const max = vals.length ? Math.max(...vals) : 1;
    const shortLabel = (s) => (String(s).length > 17 ? String(s).slice(0, 16) + "…" : String(s));
    try { charts.heat.dispatchAction({ type: "hideTip" }); } catch (_) { /* sem tooltip */ }
    charts.heat.setOption(
      {
        animation: false,
        tooltip: {
          trigger: "item",
          formatter: (p) => {
            if (!p.data) return "";
            const c = p.data.c;
            const mean = cellMean(c);
            return (
              "<b>" + useName(c.uso) + "</b><br>" +
              levelLabel(c.key) + "<br>" +
              "Estoque médio: <b>" + (mean == null ? "n/d" : nf1.format(mean) + " t/ha") + "</b><br>" +
              "Área real: " + nf2.format(cellAreaHa(c) / 1e6) + " Mha<br>" +
              "Pixels: " + nf0.format(c.pixels) +
              (dimmed ? "<br><i>Clique na coluna para incluir ou remover a classe do filtro.</i>" : "")
            );
          },
        },
        grid: { left: state.level === "subgroup" ? 160 : 150, right: 24, top: 24, bottom: 82 },
        xAxis: {
          type: "category",
          data: xs,
          triggerEvent: true,
          axisLabel: {
            color: dimmed ? muted : text2,
            fontSize: 10,
            rotate: 28,
            interval: 0,
            width: 95,
            overflow: "truncate",
            triggerEvent: true,
            formatter: (value, idx) => {
              if (!dimmed) return value;
              const on = sel.has(levels[idx].id);
              return (on ? "{on|" : "{off|") + shortLabel(value) + "}";
            },
            rich: {
              on: { color: text, fontSize: 10, fontWeight: 700 },
              off: { color: muted, fontSize: 10, fontWeight: 400 },
            },
          },
          axisLine: { lineStyle: { color: grid } },
          axisTick: { show: false },
          splitArea: { show: true, areaStyle: { color: ["transparent", "rgba(0,0,0,0.035)"] } },
        },
        yAxis: {
          type: "category",
          data: ys,
          axisLabel: { color: text2, fontSize: 10, width: 132, overflow: "truncate" },
          axisLine: { lineStyle: { color: grid } },
          axisTick: { show: false },
        },
        visualMap: {
          min,
          max,
          orient: "horizontal",
          left: "center",
          bottom: 18,
          itemWidth: 12,
          itemHeight: 120,
          text: [nf1.format(max) + " t/ha", nf1.format(min) + " t/ha"],
          textGap: 8,
          textStyle: { color: text2, fontSize: 10 },
          inRange: { color: ["#fff7bc", "#fee391", "#fe9929", "#cc4c02", "#662506"] },
          formatter: (v) => nf0.format(v),
        },
        series: [
          {
            name: "Estoque de Carbono Orgânico",
            type: "heatmap",
            data: values,
            label: { show: false },
            itemStyle: { borderColor: cssVar("--surface", "#fff"), borderWidth: 1 },
            emphasis: { itemStyle: { borderColor: text, borderWidth: 1 } },
          },
        ],
      },
      true
    );
    charts.heat._levelIds = levels.map((g) => g.id);
    charts.heat._levelLabels = xs;
    if (!heatBound) {
      heatBound = true;
      charts.heat.getZr().on("click", (e) => {
        const ids = charts.heat._levelIds || [];
        if (!ids.length) return;
        const box = el.getBoundingClientRect();
        const W = box.width, H = box.height;
        const left = state.level === "subgroup" ? 160 : 150;
        const right = 24, bottom = 82, top = 24;
        const x = e.offsetX, y = e.offsetY;
        if (x < left || x > W - right) return;
        const onLabels = y > H - bottom + 2 && y < H - 40;
        const onCells = y >= top && y <= H - bottom;
        if (!onLabels && !onCells) return;
        const step = (W - right - left) / ids.length;
        const idx = Math.floor((x - left) / step);
        if (idx < 0 || idx >= ids.length) return;
        toggleTextureLevel(ids[idx]);
      });
    }
    const title = $("#ctHeatTitle");
    const sub = $("#ctHeatSub");
    if (title) title.textContent = "Estoque de Carbono Orgânico médio por uso e " + levelName();
    if (sub) sub.textContent = "Cor = estoque de carbono orgânico médio (t/ha). Linhas: classes de uso e cobertura; colunas: " + (state.level === "subgroup" ? "subgrupos texturais." : "grupos texturais.") + " Clique em uma classe textural para filtrar toda a aba.";
  }

  function renderBarChart(elId, titleId, subId, isArea, key) {
    const el = $(elId);
    if (!el) return;
    if (!charts[key]) charts[key] = echarts.init(el);
    const cmap = cells(levelRows());
    const levels = levelList();
    const uses = topUses(cmap, 8);
    const unit = isArea ? "Mha" : "Gt";
    const scale = isArea ? 1e6 : 1e9;
    const series = uses.map((uso, i) => ({
      name: useName(uso),
      type: "bar",
      stack: "total",
      barMaxWidth: 64,
      itemStyle: { color: useColor(uso, i) },
      emphasis: { focus: "series" },
      data: levels.map((g) => {
        const c = cmap.get(g.id + "|" + uso);
        if (!c) return 0;
        return (isArea ? cellAreaHa(c) : cellMassT(c)) / scale;
      }),
    }));
    const { text2, grid } = baseAxisText();
    charts[key].setOption(
      {
        animation: false,
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          valueFormatter: (v) => nf2.format(v) + " " + unit,
        },
        legend: { type: "scroll", bottom: 0, textStyle: { color: text2, fontSize: 10 }, pageTextStyle: { color: text2 } },
        grid: { left: 54, right: 20, top: 24, bottom: 78 },
        xAxis: {
          type: "category",
          data: levels.map((g) => g.label),
          axisLabel: { color: text2, fontSize: 10, rotate: state.level === "subgroup" ? 30 : 18, interval: 0, width: 95, overflow: "truncate" },
          axisLine: { lineStyle: { color: grid } },
          axisTick: { show: false },
        },
        yAxis: {
          type: "value",
          name: unit,
          nameTextStyle: { color: text2, fontSize: 10 },
          axisLabel: { color: text2, fontSize: 10 },
          splitLine: { lineStyle: { color: grid } },
        },
        series,
      },
      true
    );
    const title = $(titleId);
    const sub = $(subId);
    if (title) title.textContent = (isArea ? "Área por textura e uso" : "Massa de COS por textura e uso");
    if (sub) sub.textContent = (isArea ? "Mha" : "Gt de massa de COS") + " por " + levelName() + ", empilhados pelas principais classes de uso.";
  }

  function renderBars() {
    renderBarChart("#ctBars", "#ctBarTitle", "#ctBarSub", true, "bars");
    renderBarChart("#ctBarsMass", "#ctBarMassTitle", "#ctBarMassSub", false, "barsMass");
  }

  function aggregateByLevel(rows) {
    const cmap = cells(rows);
    const levels = levelList();
    return levels.map((g) => {
      let pixels = 0, cosN = 0, cosSum = 0, areaHa = 0, cosAreaHa = 0, massT = 0;
      cmap.forEach((c) => {
        if (c.key !== Number(g.id)) return;
        pixels += c.pixels;
        cosN += c.cos_n;
        cosSum += c.cos_sum;
        areaHa += cellAreaHa(c);
        cosAreaHa += cellCosAreaHa(c);
        massT += cellMassT(c);
      });
      const mean = cosN ? cosSum / cosN : null;
      return {
        label: g.label,
        color: g.color,
        pixels,
        area: areaHa / 1e6,
        cosN,
        cosSum,
        cosArea: cosAreaHa / 1e6,
        mean,
        stock: massT / 1e9,
      };
    });
  }

  function renderScatter() {
    const el = $("#ctScatter");
    if (!el) return;
    if (!charts.scatter) charts.scatter = echarts.init(el);
    const totals = aggregateByLevel(levelRows()).filter((t) => t.area > 0 && t.mean != null);
    if (!totals.length) { charts.scatter.clear(); return; }
    const { text2, grid } = baseAxisText();
    charts.scatter.setOption({
      animation: false,
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const d = p.data || {};
          return "<b>" + d.name + "</b><br>Área: " + nf2.format(d.value[0]) + " Mha<br>" +
            "COS médio: " + nf1.format(d.value[1]) + " t/ha<br>" +
            "Massa de COS: " + nf2.format(d.value[2]) + " Gt";
        },
      },
      grid: { left: 58, right: 30, top: 28, bottom: 52, containLabel: true },
      xAxis: {
        type: "log",
        min: 0.5,
        name: "Mha (log)",
        nameTextStyle: { color: text2, fontSize: 10 },
        axisLabel: { color: text2, fontSize: 10 },
        splitLine: { lineStyle: { color: grid } },
      },
      yAxis: {
        type: "value",
        name: "t/ha",
        nameTextStyle: { color: text2, fontSize: 10 },
        axisLabel: { color: text2, fontSize: 10 },
        splitLine: { lineStyle: { color: grid } },
      },
      series: [{
        type: "scatter",
        data: totals.map((t) => ({
          name: t.label,
          value: [t.area, t.mean, t.stock],
          itemStyle: { color: t.color },
        })),
        symbolSize: (v) => 9 + Math.sqrt(Math.max(0, v[2])) * 3,
        label: {
          show: true,
          position: "right",
          formatter: (p) => p.name,
          fontSize: 9,
          color: text2,
          fontFamily: MONTSERRAT_FONT,
        },
        labelLayout: { hideOverlap: true },
        emphasis: { scale: 1.15 },
      }],
    }, true);
  }

  function renderMix() {
    const el = $("#ctMix");
    if (!el) return;
    if (!charts.mix) charts.mix = echarts.init(el);
    const cmap = cells(levelRows());
    const levels = levelList();
    const uses = topUses(cmap, 10);
    if (!levels.length || !uses.length) { charts.mix.clear(); return; }
    const totalByUse = new Map();
    cmap.forEach((c) => totalByUse.set(c.uso, (totalByUse.get(c.uso) || 0) + cellAreaHa(c)));
    const series = levels.map((g) => ({
      name: g.label,
      type: "bar",
      stack: "total",
      barMaxWidth: 27,
      itemStyle: { color: g.color },
      emphasis: { focus: "series" },
      label: {
        show: true,
        position: "inside",
        fontSize: 9,
        fontFamily: MONTSERRAT_FONT,
        color: contrastColor(g.color),
        formatter: (p) => (p.data && p.data.pct >= 5 ? fmt1(p.data.pct) + "%" : ""),
      },
      data: uses.map((u) => {
        const c = cmap.get(g.id + "|" + u);
        const area = c ? cellAreaHa(c) : 0;
        const total = totalByUse.get(u) || 0;
        return { value: total ? (100 * area) / total : 0, pct: total ? (100 * area) / total : 0 };
      }),
    }));
    el.style.height = Math.max(300, uses.length * 34 + 96) + "px";
    charts.mix.resize();
    const { text2, grid } = baseAxisText();
    charts.mix.setOption({
      animation: false,
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (ps) => {
          const i = ps && ps[0] ? ps[0].dataIndex : 0;
          return "<b>" + useName(uses[i]) + "</b><br>" +
            ps.filter((p) => p.data && p.data.pct > 0.05)
              .map((p) => p.marker + p.seriesName + ": " + fmt1(p.data.pct) + "%").join("<br>");
        },
      },
      legend: { bottom: 0, type: "scroll", textStyle: { color: text2, fontSize: 10 } },
      grid: { left: state.level === "subgroup" ? 186 : 168, right: 26, top: 24, bottom: 62, containLabel: true },
      xAxis: {
        type: "value",
        max: 100,
        axisLabel: { color: text2, fontSize: 10, formatter: "{value}%" },
        splitLine: { lineStyle: { color: grid } },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: uses.map((u) => useName(u)),
        axisLabel: { color: text2, fontSize: 10, width: 150, overflow: "truncate" },
        axisLine: { lineStyle: { color: grid } },
        axisTick: { show: false },
      },
      series,
    }, true);
    const sub = $("#ctMixSub");
    if (sub) sub.textContent = "Participação das texturas na área de cada uso, por " + levelName() + ", em " + state.ano + ".";
  }

  function renderChange() {
    const el = $("#ctChange");
    if (!el) return;
    if (!charts.change) charts.change = echarts.init(el);
    const a = Number(state.changeA), b = Number(state.changeB);
    if (!isFinite(a) || !isFinite(b)) { charts.change.clear(); return; }
    const totalsA = aggregateByLevel(rowsForYear(a));
    const totalsB = aggregateByLevel(rowsForYear(b));
    const levels = levelList();
    const val = (t) => (t ? t.stock : 0);
    const rows = levels.map((g) => {
      const A = totalsA.find((x) => x.label === g.label);
      const B = totalsB.find((x) => x.label === g.label);
      return { label: g.label, value: +(val(B) - val(A)).toFixed(2) };
    });
    el.style.height = Math.max(280, rows.length * 36 + 96) + "px";
    charts.change.resize();
    const { text2, grid } = baseAxisText();
    charts.change.setOption({
      animation: false,
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        valueFormatter: (v) => nf2.format(v) + " Gt",
      },
      grid: { left: state.level === "subgroup" ? 186 : 168, right: 62, top: 24, bottom: 42, containLabel: true },
      xAxis: {
        type: "value",
        name: "Gt",
        nameTextStyle: { color: text2, fontSize: 10 },
        axisLabel: { color: text2, fontSize: 10 },
        splitLine: { lineStyle: { color: grid } },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: rows.map((r) => r.label),
        axisLabel: { color: text2, fontSize: 10, width: 150, overflow: "truncate" },
        axisLine: { lineStyle: { color: grid } },
        axisTick: { show: false },
      },
      series: [{
        type: "bar",
        data: rows.map((r) => ({
          value: r.value,
          itemStyle: { color: r.value >= 0 ? "#1f8d49" : "#d4271e" },
          label: { position: r.value >= 0 ? "right" : "left" },
        })),
        label: {
          show: true,
          color: text2,
          fontSize: 9,
          fontFamily: MONTSERRAT_FONT,
          formatter: (p) => (p.value > 0 ? "+" : "") + nf2.format(p.value),
        },
      }],
    }, true);
    const sub = $("#ctChangeSub");
    if (sub) sub.textContent = "Variação da massa de COS (Gt) por " + levelName() + " entre " + a + " e " + b + ".";
    const insight = $("#ctChangeInsight");
    if (insight) {
      const sorted = rows.slice().sort((x, y) => y.value - x.value);
      const pos = sorted[0], neg = sorted[sorted.length - 1];
      const unit = "Gt";
      const parts = [];
      if (pos && pos.value > 0.005) parts.push("<b>" + pos.label + "</b> variou +" + nf2.format(pos.value) + " " + unit + ".");
      if (neg && neg.value < -0.005 && neg.label !== pos.label) parts.push("<b>" + neg.label + "</b> variou " + nf2.format(neg.value) + " " + unit + ".");
      insight.innerHTML = parts.length ? "Leitura: " + parts.join(" ") : "Leitura: sem mudança relevante entre os anos escolhidos.";
    }
  }

  function renderTable() {
    const el = $("#ctTable");
    if (!el) return;
    const totals = aggregateByLevel(levelRows());
    const totalArea = totals.reduce((a, t) => a + t.area, 0);
    const totalStock = totals.reduce((a, t) => a + t.stock, 0);
    const a = Number(state.changeA), b = Number(state.changeB);
    const totalsA = aggregateByLevel(rowsForYear(a));
    const totalsB = aggregateByLevel(rowsForYear(b));
    const label = state.level === "subgroup" ? "Subgrupo textural" : "Grupo textural";
    const delta = (t, key) => {
      const A = totalsA.find((x) => x.label === t.label);
      const B = totalsB.find((x) => x.label === t.label);
      return (B ? B[key] : 0) - (A ? A[key] : 0);
    };
    const colorDelta = (v) => (v > 0.005 ? "color:#1f8d49" : v < -0.005 ? "color:#d4271e" : "");
    el.innerHTML =
      "<thead><tr><th>" + label + "</th><th>Pixels</th><th>Área (Mha)</th><th>% área</th>" +
      "<th>COS médio (t/ha)</th><th>Massa (Gt)</th><th>% massa</th>" +
      "<th>Δ massa " + a + "→" + b + "</th></tr></thead><tbody>" +
      totals.map((t) => {
        const dM = delta(t, "stock");
        return '<tr><td><span class="tr-tex-dot" style="background:' + t.color + '"></span>' + t.label + "</td>" +
          "<td>" + nf0.format(t.pixels) + "</td>" +
          "<td>" + nf2.format(t.area) + "</td>" +
          "<td>" + nf1.format(totalArea ? (100 * t.area) / totalArea : 0) + "%</td>" +
          "<td>" + (t.mean == null ? "n/d" : nf1.format(t.mean)) + "</td>" +
          "<td>" + nf2.format(t.stock) + "</td>" +
          "<td>" + nf1.format(totalStock ? (100 * t.stock) / totalStock : 0) + "%</td>" +
          '<td style="' + colorDelta(dM) + '">' + (dM > 0 ? "+" : "") + nf2.format(dM) + "</td></tr>";
      }).join("") +
      "</tbody>";
    const title = $("#ctTableTitle");
    if (title) title.textContent = state.level === "subgroup" ? "Resumo por subgrupo textural" : "Resumo por grupo textural";
  }

  function renderKpis() {
    const totals = aggregateByLevel(levelRows());
    const set = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };
    const area = totals.reduce((a, t) => a + t.area, 0);
    const pixels = totals.reduce((a, t) => a + t.pixels, 0);
    const stock = totals.reduce((a, t) => a + t.stock, 0);
    const cosN = totals.reduce((a, t) => a + (t.cosN || 0), 0);
    const cosSum = totals.reduce((a, t) => a + (t.cosSum || 0), 0);
    const mean = cosN > 0 ? cosSum / cosN : null;
    const topMass = totals.reduce((best, t) => (!best || t.stock > best.stock ? t : best), null);
    const candidates = totals.filter((t) => t.mean != null && area > 0 && t.area / area >= 0.01);
    const topMean = (candidates.length ? candidates : totals.filter((t) => t.mean != null))
      .reduce((best, t) => (!best || t.mean > best.mean ? t : best), null);
    const massShare = topMass && stock > 0 ? (100 * topMass.stock) / stock : 0;
    const areaShare = topMean && area > 0 ? (100 * topMean.area) / area : 0;
    const unit = state.level === "subgroup" ? "Subgrupo" : "Grupo";

    set("ctKArea", nf1.format(area));
    set("ctKAreaSub", "Mha em " + state.ano + " · só textura válida");
    set("ctKMean", mean == null ? "n/d" : nf1.format(mean));
    set("ctKMass", nf2.format(stock));
    set("ctKMassSub", "Gt em " + state.ano);
    set("ctKPixels", nf2.format(pixels / 1e9));
    set("ctKTopMassLabel", unit + " com maior massa");
    set("ctKTopMass", topMass ? topMass.label : "n/d");
    set("ctKTopMassSub", topMass ? nf1.format(massShare) + "% da massa · " + nf1.format(topMass.area) + " Mha" : "sem dados");
    set("ctKTopMeanLabel", unit + " com maior estoque médio");
    set("ctKTopMean", topMean ? topMean.label : "n/d");
    set("ctKTopMeanSub", topMean ? nf1.format(topMean.mean) + " t/ha · " + nf1.format(areaShare) + "% da área" : "sem dados");
    const topMassEl = document.getElementById("ctKTopMass");
    const topMeanEl = document.getElementById("ctKTopMean");
    if (topMassEl) topMassEl.style.color = topMass && topMass.color ? topMass.color : "";
    if (topMeanEl) topMeanEl.style.color = topMean && topMean.color ? topMean.color : "";
    set("ctBadgeLevel", totals.length + (state.level === "subgroup" ? " subgrupos texturais" : " grupos texturais"));
  }

  function renderShare() {
    const el = $("#ctShare");
    if (!el) return;
    if (!charts.share) charts.share = echarts.init(el);
    const totals = aggregateByLevel(levelRows());
    const totalArea = totals.reduce((a, t) => a + t.area, 0);
    const totalStock = totals.reduce((a, t) => a + t.stock, 0);
    const areaPct = totals.map((t) => (totalArea ? (100 * t.area) / totalArea : 0));
    const massPct = totals.map((t) => (totalStock ? (100 * t.stock) / totalStock : 0));
    const { text2, grid } = baseAxisText();
    charts.share.setOption(
      {
        animation: false,
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          formatter: (params) => {
            const i = params && params[0] ? params[0].dataIndex : 0;
            const t = totals[i];
            if (!t) return "";
            const diff = massPct[i] - areaPct[i];
            return (
              "<b>" + t.label + "</b><br>" +
              "Área: <b>" + nf1.format(t.area) + " Mha</b> (" + nf1.format(areaPct[i]) + "%)<br>" +
              "Massa de COS: <b>" + nf2.format(t.stock) + " Gt</b> (" + nf1.format(massPct[i]) + "%)<br>" +
              "Estoque médio: " + (t.mean == null ? "n/d" : nf1.format(t.mean) + " t/ha") + "<br>" +
              "Massa menos área: <b>" + (diff >= 0 ? "+" : "") + nf1.format(diff) + " p.p.</b>"
            );
          },
        },
        legend: { bottom: 0, textStyle: { color: text2, fontSize: 10 } },
        grid: { left: state.level === "subgroup" ? 150 : 130, right: 34, top: 24, bottom: 62 },
        xAxis: {
          type: "value",
          max: 100,
          axisLabel: { color: text2, fontSize: 10, formatter: "{value}%" },
          splitLine: { lineStyle: { color: grid } },
        },
        yAxis: {
          type: "category",
          data: totals.map((t) => t.label),
          inverse: true,
          axisLabel: { color: text2, fontSize: 10, width: 130, overflow: "truncate" },
          axisLine: { lineStyle: { color: grid } },
          axisTick: { show: false },
        },
        series: [
          { name: "Área", type: "bar", data: areaPct, barMaxWidth: 16, itemStyle: { color: "#7fa88a" }, label: { show: true, position: "right", color: text2, fontSize: 9, formatter: (p) => nf1.format(p.value) + "%" } },
          { name: "Massa de COS", type: "bar", data: massPct, barMaxWidth: 16, itemStyle: { color: "#8c3b1e" }, label: { show: true, position: "right", color: text2, fontSize: 9, formatter: (p) => nf1.format(p.value) + "%" } },
        ],
      },
      true
    );
    const sub = $("#ctShareSub");
    if (sub) sub.textContent = "Participação na área e na massa de COS por " + levelName() + ". " +
      (DATA.meta.area_real ? "Área real por pixel. " : "Área calculada por pixels. ") +
      "Barra marrom maior que a verde indica mais carbono do que a área proporcional.";
    const insight = $("#ctShareInsight");
    if (insight) {
      const diffs = totals.map((t, i) => ({
        label: t.label,
        areaPct: areaPct[i],
        massPct: massPct[i],
        diff: massPct[i] - areaPct[i],
      }));
      const pos = diffs.slice().sort((a, b) => b.diff - a.diff)[0];
      const neg = diffs.slice().sort((a, b) => a.diff - b.diff)[0];
      const parts = [];
      if (pos && pos.diff > 0.05) {
        parts.push("<b>" + pos.label + "</b> ocupa " + nf1.format(pos.areaPct) + "% da área e concentra " + nf1.format(pos.massPct) + "% da massa (+" + nf1.format(pos.diff) + " p.p.).");
      }
      if (neg && neg.diff < -0.05 && neg.label !== pos.label) {
        parts.push("<b>" + neg.label + "</b> ocupa " + nf1.format(neg.areaPct) + "% da área e " + nf1.format(neg.massPct) + "% da massa (" + nf1.format(neg.diff) + " p.p.).");
      }
      insight.innerHTML = parts.length
        ? "Leitura: " + parts.join(" ")
        : "Leitura: a massa de COS acompanha aproximadamente a participação na área.";
    }
  }

  function renderTrend() {
    const el = $("#ctLine");
    if (!el) return;
    if (!charts.trend) charts.trend = echarts.init(el);
    const levels = levelList();
    const years = DATA.meta.anos || [];
    const byYear = years.map((y) => aggregateByLevel(rowsForYear(y)));
    const { text2, grid } = baseAxisText();
    const series = levels.map((g) => ({
      name: g.label,
      type: "line",
      showSymbol: false,
      connectNulls: false,
      lineStyle: { width: 2 },
      itemStyle: { color: g.color },
      data: byYear.map((totals) => {
        const t = totals.find((x) => x.label === g.label);
        return t && t.mean != null ? t.mean : null;
      }),
    }));
    charts.trend.setOption(
      {
        animation: false,
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "line" },
          valueFormatter: (v) => (v == null ? "n/d" : nf1.format(v) + " t/ha"),
        },
        legend: { bottom: 0, type: "scroll", textStyle: { color: text2, fontSize: 10 } },
        grid: { left: 54, right: 26, top: 26, bottom: 62, containLabel: true },
        xAxis: {
          type: "category",
          data: years,
          boundaryGap: false,
          axisLabel: { color: text2, fontSize: 10 },
          axisLine: { lineStyle: { color: grid } },
          axisTick: { show: false },
        },
        yAxis: {
          type: "value",
          name: "t/ha",
          nameTextStyle: { color: text2, fontSize: 10 },
          axisLabel: { color: text2, fontSize: 10 },
          splitLine: { lineStyle: { color: grid } },
        },
        series,
      },
      true
    );
    const sub = $("#ctLineSub");
    if (sub) sub.textContent = "Estoque de carbono orgânico médio por " + levelName() + ", de 1985 a 2025.";
  }

  function updateText() {
    const full = !!(DATA.meta && DATA.meta.completo);
    const badge = $("#ctBadgeAno");
    if (badge) badge.textContent = String(state.ano);
    const scope = $("#ctBadgeScope");
    if (scope) scope.textContent = state.recorteLabel || (full ? "Censo completo" : "Amostra inicial: 1 tile por UF");
    const note = $("#ctNote");
    if (note) {
      note.innerHTML =
        (state.recorteLabel && state.recorteLabel !== "Brasil"
          ? "<b>Recorte: " + state.recorteLabel + ".</b> "
          : "") +
        (DATA.meta.area_real
          ? "Área real por pixel (pixelArea, com correção de latitude e elipsoide); massa de COS = soma do estoque por pixel × área real do pixel."
          : "Área calculada a partir dos pixels (" + nf2.format(DATA.meta.pixel_ha) + " ha por pixel); massa de COS = soma do estoque por pixel × área do pixel.") +
        (full ? "" : " Os valores serão atualizados quando a agregação nacional completa for gerada.");
    }
  }

  function renderAll() {
    if (!DATA || !Array.isArray(DATA.rows)) {
      const note = $("#ctNote");
      if (note) note.textContent = "cos_texture_data.js não encontrado.";
      return;
    }
    updateText();
    renderKpis();
    renderTrend();
    renderBars();
    renderScatter();
    renderMix();
    renderChange();
    renderShare();
    renderHeat();
    renderTable();
  }

  function buildControls() {
    const sel = $("#ctAno");
    if (!sel) return;
    sel.innerHTML = (DATA.meta.anos || []).map((y) => '<option value="' + y + '">' + y + "</option>").join("");
    state.ano = Number((DATA.meta.anos || []).slice(-1)[0]);
    sel.value = String(state.ano);
    sel.addEventListener("change", () => {
      state.ano = Number(sel.value);
      renderAll();
    });
    const ca = $("#ctChangeA"), cb = $("#ctChangeB");
    const years = DATA.meta.anos || [];
    if (ca && cb) {
      [ca, cb].forEach((sel2) => {
        sel2.innerHTML = "";
        years.forEach((y) => sel2.add(new Option(String(y), String(y))));
      });
      state.changeA = years.includes(1985) ? 1985 : Number(years[0]);
      state.changeB = years.includes(2025) ? 2025 : Number(years[years.length - 1]);
      ca.value = String(state.changeA);
      cb.value = String(state.changeB);
      const rerenderChange = () => {
        state.changeA = Number(ca.value);
        state.changeB = Number(cb.value);
        renderChange();
        renderTable();
      };
      ca.addEventListener("change", rerenderChange);
      cb.addEventListener("change", rerenderChange);
    }
    const nivel = $("#ctNivel");
    if (nivel) {
      nivel.value = state.level;
      nivel.addEventListener("change", () => {
        const oldLevel = state.level;
        state.level = nivel.value === "subgroup" ? "subgroup" : "group";
        resetLevelSelection(oldLevel);
        syncTriLevelUI();
        renderAll();
      });
    }

    renderUseChecks();
    const all = $("#ctUsesAll");
    if (all) all.addEventListener("click", () => {
      state.selectedUses = new Set(allUseCodes());
      syncUseChecks();
      renderHeat();
    });
    const none = $("#ctUsesNone");
    if (none) none.addEventListener("click", () => {
      state.selectedUses = new Set();
      syncUseChecks();
      renderHeat();
    });
    const top = $("#ctUsesTop");
    if (top) top.addEventListener("click", () => {
      state.selectedUses = new Set(topUses(cells(levelRows()), 10).filter((u) => !HEATMAP_HIDDEN_USES.has(Number(u))));
      syncUseChecks();
      renderHeat();
    });
  }

  function resize() {
    Object.values(charts).forEach((c) => c && c.resize());
  }

  async function loadTriangle(elId, url, key) {
    const el = document.getElementById(elId);
    if (!el || el.dataset.loaded) return;
    el.dataset.loaded = "1";
    try {
      const embedded = window.TEXTURE_TRIANGLES && window.TEXTURE_TRIANGLES[key];
      if (embedded) {
        el.innerHTML = embedded;
      } else {
        const res = await fetch(url, { cache: "force-cache" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        el.innerHTML = await res.text();
      }
      const svg = el.querySelector("svg");
      if (!svg) throw new Error("SVG vazio");
      if (key === "class") {
        const colorByLabel = {
          "MUITO ARGILOSA": "#A83800",
          "ARGILA": "#AA8686",
          "FRANCO ARGILOSA": "#E9A9A9",
          "FRANCA": "#D7C5A5",
          "FRANCO SILTOSA": "#ABBA7C",
          "SILTE": "#298289",
          "FRANCO ARENOSA": "#F8D488",
          "AREIA": "#FFFE73",
          "AREIA FRANCA": "#E4B074",
          "FRANCO ARGILO ARENOSA": "#F4A582",
          "ARGILO ARENOSA": "#C994C7",
          "FRANCO ARGILO SILTOSA": "#80B1D3",
          "ARGILO SILTOSA": "#3481A7",
        };
        svg.querySelectorAll("foreignObject").forEach((fo) => {
          const label = (fo.textContent || "").replace(/\s+/g, " ").trim().toUpperCase();
          const color = colorByLabel[label];
          if (color) fo.dataset.tex = "tex-" + color.slice(1).toLowerCase();
        });
      }
      const paths = Array.from(svg.querySelectorAll("[data-tex]"));
      const valueOf = (p) => (p.dataset.id ? Number(p.dataset.id) : p.dataset.tex);
      const values = [...new Set(paths.map(valueOf))];
      if (!triSel[key]) triSel[key] = new Set(values);
      const apply = () => {
        paths.forEach((p) => p.classList.toggle("tri-dim", !triSel[key].has(valueOf(p))));
      };
      paths.forEach((p) => {
        p.addEventListener("click", () => {
          const v = valueOf(p);
          if (triSel[key].size === values.length) {
            triSel[key] = new Set([v]);
          } else if (triSel[key].size === 1 && triSel[key].has(v)) {
            triSel[key] = new Set(values);
          } else if (triSel[key].has(v)) {
            triSel[key].delete(v);
          } else {
            triSel[key].add(v);
          }
          apply();
          if (key === state.level) renderAll();
        });
      });
      el._triValues = values;
      el._triApply = apply;
      el._triReset = () => {
        triSel[key] = new Set(values);
        apply();
        if (key === state.level) renderAll();
      };
      apply();
    } catch (e) {
      el.dataset.loaded = "";
      el.innerHTML = '<div class="tex-tri-unavailable">Triângulo indisponível.</div>';
    }
  }

  function svgToImage(svg) {
    return new Promise((resolve, reject) => {
      const clone = svg.cloneNode(true);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", "510");
      clone.setAttribute("height", "442");
      const str = new XMLSerializer().serializeToString(clone);
      const blob = new Blob([str], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("SVG não rasterizou")); };
      img.src = url;
    });
  }

  function downloadTrianglesPng() {
    const defs = [
      ["ctTriGroup", "Grupo textural"],
      ["ctTriSub", "Subgrupo textural"],
      ["ctTriClass", "Classe textural"],
    ];
    const svgs = defs.map(([id]) => {
      const el = document.getElementById(id);
      return el && el.querySelector("svg");
    });
    if (svgs.some((s) => !s)) return;
    Promise.all(svgs.map(svgToImage)).then((imgs) => {
      const W = 1800, H = 720, margin = 24, gap = 18, header = 84;
      const pw = (W - margin * 2 - gap * 2) / 3;
      const ih = pw * 442 / 510;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#191919";
      ctx.font = "700 28px Montserrat, Arial, sans-serif";
      ctx.textBaseline = "top";
      ctx.fillText("Triângulos texturais", margin, 18);
      defs.forEach(([, label], i) => {
        const x = margin + i * (pw + gap);
        ctx.fillStyle = "#f1f4f7";
        ctx.fillRect(x - 6, header - 40, pw + 12, ih + 50);
        ctx.fillStyle = "#5f6b76";
        ctx.font = "700 16px Montserrat, Arial, sans-serif";
        ctx.fillText(label.toUpperCase(), x + 6, header - 31);
        ctx.drawImage(imgs[i], x, header, pw, ih);
      });
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "triangulos-texturais.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, "image/png");
    }).catch((e) => console.warn(e));
  }

  function triElForLevel(key) {
    return document.getElementById(key === "group" ? "ctTriGroup" : key === "subgroup" ? "ctTriSub" : "ctTriClass");
  }

  function resetLevelSelection(key) {
    const el = triElForLevel(key);
    if (el && el._triValues) {
      triSel[key] = new Set(el._triValues);
      el._triApply();
    }
  }

  function toggleTextureLevel(id) {
    const key = state.level;
    const el = triElForLevel(key);
    const values = el && el._triValues ? el._triValues : [id];
    if (!triSel[key]) triSel[key] = new Set(values);
    const current = triSel[key];
    if (current.size === values.length) {
      triSel[key] = new Set([id]);
    } else if (current.size === 1 && current.has(id)) {
      triSel[key] = new Set(values);
    } else if (current.has(id)) {
      current.delete(id);
    } else {
      current.add(id);
    }
    if (el && el._triApply) el._triApply();
    renderAll();
  }

  function syncTriLevelUI() {
    document.querySelectorAll(".tex-tri-panel[data-level]").forEach((panel) => {
      panel.classList.toggle("is-active", panel.dataset.level === state.level);
    });
  }

  function initTriangles() {
    loadTriangle("ctTriGroup", "texture_triangle_group.svg", "group");
    loadTriangle("ctTriSub", "texture_triangle_subgroup.svg", "subgroup");
    loadTriangle("ctTriClass", "texture_triangle_class.svg", "class");
    const png = $("#ctTriPng");
    if (png && !png.dataset.bound) {
      png.dataset.bound = "1";
      png.addEventListener("click", downloadTrianglesPng);
    }
    document.querySelectorAll(".tex-tri-panel[data-level]").forEach((panel) => {
      if (panel.dataset.bound) return;
      panel.dataset.bound = "1";
      panel.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        const lvl = panel.dataset.level;
        if (lvl === "class") return;
        const region = e.target.closest("[data-tex]");
        if (state.level !== lvl) {
          resetLevelSelection(state.level);
          state.level = lvl;
          const sel = $("#ctNivel");
          if (sel) sel.value = lvl;
          renderAll();
        } else if (!region) {
          resetLevelSelection(lvl);
          renderAll();
        }
        syncTriLevelUI();
      });
    });
    syncTriLevelUI();
    const reset = $("#ctTriReset");
    if (reset && !reset.dataset.bound) {
      reset.dataset.bound = "1";
      reset.addEventListener("click", () => {
        ["ctTriGroup", "ctTriSub", "ctTriClass"].forEach((id) => {
          const el = document.getElementById(id);
          if (el && el._triReset) el._triReset();
        });
      });
    }
  }

  function show() {
    if (!DATA) return;
    if (!state.ano) {
      buildControls();
      initRecorteControls();
    }
    initTriangles();
    refreshRecorte();
    requestAnimationFrame(resize);
  }

  new MutationObserver(() => {
    const app = $("#cosTextureApp");
    if (app && !app.hidden) {
      renderHeat();
      renderBars();
      renderShare();
      renderTrend();
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  window.addEventListener("resize", resize);
  window.COS_TEXTURE_APP = { show, resize };
})();
