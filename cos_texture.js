/* Aba "Estoque de Carbono Orgânico x uso x textura" */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const DATA = window.COS_TEXTURE_DATA;
  const D = window.DASH_DATA;
  const charts = {};
  const state = { ano: null, metric: "area", level: "group", selectedUses: null };
  const triSel = { group: null, subgroup: null, class: null };

  const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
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

  function levelRows() {
    const sel = triSel[state.level];
    return (DATA.rows || []).filter(
      (r) => Number(r.ano) === state.ano && Number(r.uso) > 0 && levelKey(r) > 0 &&
        (!sel || sel.has(levelKey(r)))
    );
  }

  function levelList() {
    const present = new Set(levelRows().map(levelKey));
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

  function renderHeat() {
    const el = $("#ctHeat");
    if (!el) return;
    if (!charts.heat) charts.heat = echarts.init(el);
    const cmap = cells(levelRows());
    const levels = levelList();
    const uses = allUses(cmap).filter((u) => !state.selectedUses || state.selectedUses.has(Number(u)));
    const xs = levels.map((g) => g.label);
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
        values.push({ value: [xi, yi, mean], c });
      });
    });
    const vals = values.map((v) => v.value[2]);
    const min = vals.length ? Math.min(...vals) : 0;
    const max = vals.length ? Math.max(...vals) : 1;
    const { text, text2, grid } = baseAxisText();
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
              "Pixels: " + nf0.format(c.pixels)
            );
          },
        },
        grid: { left: state.level === "subgroup" ? 160 : 150, right: 24, top: 24, bottom: 82 },
        xAxis: {
          type: "category",
          data: xs,
          axisLabel: { color: text2, fontSize: 10, rotate: 28, interval: 0, width: 95, overflow: "truncate" },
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
    const title = $("#ctHeatTitle");
    const sub = $("#ctHeatSub");
    if (title) title.textContent = "Estoque de Carbono Orgânico médio por uso e " + levelName();
    if (sub) sub.textContent = "Cor = estoque de carbono orgânico médio (t/ha). Linhas: classes de uso e cobertura; colunas: " + (state.level === "subgroup" ? "subgrupos texturais." : "grupos texturais.");
  }

  function renderBars() {
    const el = $("#ctBars");
    if (!el) return;
    if (!charts.bars) charts.bars = echarts.init(el);
    const cmap = cells(levelRows());
    const levels = levelList();
    const uses = topUses(cmap, 8);
    const isArea = state.metric === "area";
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
        return isArea ? cellAreaHa(c) / 1e6 : cellMassT(c) / 1e9;
      }),
    }));
    const { text2, grid } = baseAxisText();
    charts.bars.setOption(
      {
        animation: false,
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          valueFormatter: (v) => (isArea ? nf2.format(v) + " Mha" : nf2.format(v) + " Gt"),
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
          name: isArea ? "Mha" : "Gt",
          nameTextStyle: { color: text2, fontSize: 10 },
          axisLabel: { color: text2, fontSize: 10 },
          splitLine: { lineStyle: { color: grid } },
        },
        series,
      },
      true
    );
    const title = $("#ctBarTitle");
    const sub = $("#ctBarSub");
    if (title) title.textContent = isArea ? "Área por textura e uso" : "Massa de COS por textura e uso";
    if (sub) sub.textContent = (isArea ? "Mha" : "Gt de massa de COS") + " por " + levelName() + ", empilhados pelas principais classes de uso.";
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

  function renderTable() {
    const el = $("#ctTable");
    if (!el) return;
    const totals = aggregateByLevel(levelRows());
    el.innerHTML =
      "<thead><tr><th>" + (state.level === "subgroup" ? "Subgrupo textural" : "Grupo textural") + "</th><th>Pixels</th><th>Área (Mha)</th><th>Estoque médio (t/ha)</th><th>Massa de COS (Gt)</th></tr></thead><tbody>" +
      totals
        .map(
          (t) =>
            '<tr><td><span class="tr-tex-dot" style="background:' + t.color + '"></span>' + t.label + "</td>" +
            "<td>" + nf0.format(t.pixels) + "</td>" +
            "<td>" + nf2.format(t.area) + "</td>" +
            "<td>" + (t.mean == null ? "n/d" : nf1.format(t.mean)) + "</td>" +
            "<td>" + nf2.format(t.stock) + "</td></tr>"
        )
        .join("") +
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

  function meanByLevelForYear(year) {
    const sel = triSel[state.level];
    const cmap = cells((DATA.rows || []).filter(
      (r) => Number(r.ano) === year && Number(r.uso) > 0 && levelKey(r) > 0 &&
        (!sel || sel.has(levelKey(r)))
    ));
    return levelList().map((g) => {
      let cosN = 0, cosSum = 0, cosAreaHa = 0, massT = 0;
      cmap.forEach((c) => {
        if (c.key !== Number(g.id)) return;
        cosN += c.cos_n;
        cosSum += c.cos_sum;
        cosAreaHa += cellCosAreaHa(c);
        massT += cellMassT(c);
      });
      return cosN ? cosSum / cosN : null;
    });
  }

  function renderTrend() {
    const el = $("#ctTrend");
    if (!el) return;
    if (!charts.trend) charts.trend = echarts.init(el);
    const years = DATA.meta.anos || [];
    const colors = ["#c7a17a", "#8c3b1e", "#257de0", "#1f8d49"];
    const series = years.map((y, i) => ({
      name: String(y),
      type: "bar",
      barMaxWidth: 22,
      itemStyle: { color: colors[i % colors.length] },
      data: meanByLevelForYear(y),
    }));
    const { text2, grid } = baseAxisText();
    charts.trend.setOption(
      {
        animation: false,
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          valueFormatter: (v) => (v == null ? "n/d" : nf1.format(v) + " t/ha"),
        },
        legend: { bottom: 0, textStyle: { color: text2, fontSize: 10 } },
        grid: { left: state.level === "subgroup" ? 150 : 130, right: 34, top: 24, bottom: 62 },
        xAxis: {
          type: "value",
          name: "t/ha",
          nameTextStyle: { color: text2, fontSize: 10 },
          axisLabel: { color: text2, fontSize: 10 },
          splitLine: { lineStyle: { color: grid } },
        },
        yAxis: {
          type: "category",
          data: levelList().map((g) => g.label),
          inverse: true,
          axisLabel: { color: text2, fontSize: 10, width: 130, overflow: "truncate" },
          axisLine: { lineStyle: { color: grid } },
          axisTick: { show: false },
        },
        series,
      },
      true
    );
    const sub = $("#ctTrendSub");
    if (sub) sub.textContent = "Estoque médio de carbono orgânico por " + levelName() + " em " + years.join(" e ") + ".";
  }

  function updateText() {
    const full = !!(DATA.meta && DATA.meta.completo);
    const pixels = (DATA.meta && (DATA.meta.pixels_cross || DATA.meta.pixels_lidos)) || 0;
    const badge = $("#ctBadgeAno");
    if (badge) badge.textContent = String(state.ano);
    const sample = $("#ctSample");
    if (sample && DATA.meta) {
      sample.textContent = full
        ? "Censo completo: " + nf0.format(DATA.meta.tiles) + " tiles, " + nf0.format(pixels) + " pixels no cruzamento."
        : "Amostra inicial: " + DATA.meta.tiles + " tiles, 1 por UF, com " + nf0.format(pixels) + " pixels lidos.";
    }
    const scope = $("#ctBadgeScope");
    if (scope) scope.textContent = full ? "Censo completo" : "Amostra inicial: 1 tile por UF";
    const note = $("#ctNote");
    if (note) {
      note.innerHTML =
        (full
          ? "<b>Censo completo.</b> Todos os 3.069 tiles e 27 UFs foram agregados. "
          : "<b>Recorte de amostra.</b> Esta primeira versão usa 1 tile por UF (" + nf0.format(pixels) + " pixels), não o censo completo. ") +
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
    renderHeat();
    renderBars();
    renderTable();
    renderShare();
    renderTrend();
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
    const metric = $("#ctMetric");
    if (metric) {
      metric.value = state.metric;
      metric.addEventListener("change", () => {
        state.metric = metric.value;
        renderBars();
      });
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
    if (!state.ano) buildControls();
    initTriangles();
    renderAll();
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
