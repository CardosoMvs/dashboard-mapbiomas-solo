/* Aba "Análise por pixel" — usa window.PIXEL_DATA + window.DASH_DATA */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const root = document.documentElement;
  const P = window.PIXEL_DATA;
  const D = window.DASH_DATA;
  // Link base do visualizador GEE (scriptPath salvo ou App publicado).
  // Ex.: https://code.earthengine.google.com/?scriptPath=users/SEU_USUARIO/SEU_REPO:ponto_c4b
  // Deixe vazio para ocultar o botão.
  const GEE_BASE_URL = window.GEE_BASE_URL ||
    "https://code.earthengine.google.com/?scriptPath=users/cardosomvs/dashboard-mapbiomas-solo:link";

  const charts = {};
  const state = {
    tab: "overview",
    homePage: "home",
    guide: "inspetor",
    uf: "BR",
    classe: "all",
    limiar: 5,
    diagLimiar: 5,
    metric: "rate",
    heatDim: "uf",
    use: "todos",
    periodo: "1985-2025",
    eventLimit: 100,
    eventYear: null,
    event: null,
    mbTheme: "coverage",
    mbYear: 2025,
    bufferRadius: 300,
    mbOpacity: 0.75,
    mbClip: true,
    pointsMode: "events",
    pickerLimit: 40,
    round: false,
  };

  let pxMap = null;
  let pxMarker = null;
  let pxRect = null;

  const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
  const nfRateOff = new Intl.NumberFormat("pt-BR", { maximumSignificantDigits: 4 });
  const nfRateOn = new Intl.NumberFormat("pt-BR", { maximumSignificantDigits: 2 });
  const fmt0 = (v) => (v == null || !isFinite(v) ? "—" : nf0.format(v));
  const fmt1 = (v) => (v == null || !isFinite(v) ? "—" : state.round ? nf0.format(v) : nf1.format(v));
  const fmt2 = (v) => (v == null || !isFinite(v) ? "—" : state.round ? nf0.format(v) : nf2.format(v));
  const fmtPct = (v) => (v == null || !isFinite(v) ? "—" : fmt2(v) + "%");
  // Taxas do diagnóstico são porcentagens pequenas (ex.: 0,0039%). Arredondar
  // para inteiro as zeraria; por isso usamos precisão significativa.
  const fmtRate = (v) => {
    if (v == null || !isFinite(v)) return "—";
    if (v === 0) return "0%";
    if (v < 0.00005) return "<0,00005%";
    return (state.round ? nfRateOn : nfRateOff).format(v) + "%";
  };
  const roundRate = (v) => (v == null || !isFinite(v) ? v : state.round ? Number(v.toPrecision(2)) : v);
  const roundDelta = (v) => (v == null || !isFinite(v) ? v : state.round ? Math.round(v) : v);
  const fmtDelta = (v, dec = 2) => {
    if (v == null || !isFinite(v)) return "—";
    if (state.round) return fmt0(v);
    return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: dec }).format(v);
  };
  const fmtSignedDelta = (v, dec = 2) => {
    if (v == null || !isFinite(v)) return "—";
    return (v > 0 ? "+" : v < 0 ? "−" : "") + fmtDelta(Math.abs(v), dec);
  };
  const fmtSigned = (v, dec = 0) =>
    v == null || !isFinite(v) ? "—" : (v > 0 ? "+" : "") + (state.round || dec === 0 ? fmt0(v) : fmt1(v));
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
  function darkenHex(hex, factor = 0.55) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const ch = (v) => Math.max(0, Math.min(255, Math.round(v * factor)));
    return "rgb(" + ch((n >> 16) & 255) + "," + ch((n >> 8) & 255) + "," + ch(n & 255) + ")";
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

  function axisRounded(c) {
    const a = axis(c);
    if (state.round) a.axisLabel = Object.assign({}, a.axisLabel, { formatter: (v) => fmt0(v) });
    return a;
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
  // Série do diagnóstico para o recorte pedido. UF + classe só existe quando
  // o arquivo foi gerado com diag_uf_classe_ano; sem isso, cai para todas as
  // classes e a interface avisa.
  function diagSeriesFor(uf, code) {
    if (!P) return { rows: [], source: "none" };
    if (code === "all") return { rows: diagRows(uf), source: "all" };
    if (uf === "BR") {
      const rows = (P.diag_classe_ano && P.diag_classe_ano[String(code)]) || [];
      if (rows.length) return { rows, source: "classe" };
      return { rows: diagRows("BR"), source: "fallback-all" };
    }
    const joint =
      P.diag_uf_classe_ano &&
      P.diag_uf_classe_ano[uf] &&
      P.diag_uf_classe_ano[uf][String(code)];
    if (joint && joint.length) return { rows: joint, source: "uf-classe" };
    if (P.diag_uf_classe_ano) return { rows: diagRows(uf), source: "fallback-all" };
    return { rows: diagRows(uf), source: "fallback-nodata" };
  }
  function classMeta(code) {
    return usoByCod.get(Number(code));
  }
  function classLabel(code) {
    const u = classMeta(code);
    return u ? u.cod + " — " + u.nome : String(code);
  }
  function scopeText() {
    const uf = state.uf === "BR" ? "Brasil" : state.uf + " — " + ufName(state.uf);
    const cl = state.classe === "all" ? "todas as classes" : usoName(state.classe);
    return uf + " · " + cl;
  }
  function updateScopeBadge() {
    const el = $("#pxDiagScope");
    if (!el) return;
    const dim = { uf: "linhas UF", classe: "linhas classe", bioma: "linhas bioma" }[state.heatDim];
    const needsJoint =
      state.heatDim === "uf"
        ? state.classe !== "all"
        : state.heatDim === "classe"
          ? state.uf !== "BR"
          : false;
    const missing = needsJoint && !P.diag_uf_classe_ano;
    const missingBioma =
      state.heatDim === "bioma" &&
      state.classe !== "all" &&
      !P.diag_bioma_classe_ano;
    el.textContent =
      scopeText() + " · " + dim +
      (missing ? " · sem UF×classe" : missingBioma ? " · sem classe×bioma" : "");
    el.title = missing
      ? "Esta versão não tem o cruzamento UF×classe; o heatmap e a série usam todas as classes."
      : missingBioma
        ? "Esta versão não tem o cruzamento classe×bioma; o heatmap usa todas as classes."
        : "";
  }
  function rateIdx() {
    return state.diagLimiar === 3 ? 6 : state.diagLimiar === 5 ? 7 : 8;
  }
  function metricValue(row) {
    if (!row) return null;
    if (state.metric === "rate") return row[rateIdx()];
    if (state.metric === "med") return row[3];
    if (state.metric === "p90") return row[4];
    return row[2];
  }
  function metricLabel() {
    if (state.metric === "rate") return "Taxa de ganho Δ ≥ " + state.diagLimiar + " t/ha (%)";
    if (state.metric === "med") return "Mediana do Δ (t/ha) — negativo = perda";
    if (state.metric === "p90") return "p90 do Δ (t/ha)";
    return "Média do Δ (t/ha) — negativo = perda";
  }
  function heatTotal(rows) {
    return (rows || []).reduce((a, r) => a + (Number(r[1]) || 0), 0);
  }
  // Linhas do heatmap para o recorte efetivo (uf/código). Quando há
  // diag_uf_classe_ano, o cruzamento é usado; senão, a função chamadora
  // ajusta o recorte e avisa.
  function groupRowsFor(uf) {
    const src =
      uf === "BR"
        ? P.diag_grupo_ano
        : (P.diag_uf_grupo_ano && P.diag_uf_grupo_ano[uf]);
    const out = [];
    const scope = uf === "BR" ? "Brasil" : uf;
    if (src) {
      [["all", "Geral (todas)"], ["natural", "Natural (vegetação)"], ["anthropic", "Antrópico (usos)"]].forEach(
        ([key, label]) => {
          const rows = src[key];
          if (rows && rows.length) {
            out.push({
              key: "grupo-" + key,
              label,
              full: label + " · " + scope,
              rows,
              kind: "grupo",
              classSpecific: key !== "all",
            });
          }
        }
      );
    }
    if (!out.length) {
      const rows = diagRows(uf);
      if (rows.length) {
        out.push({
          key: "grupo-all",
          label: "Geral (todas)",
          full: "Geral (todas) · " + scope,
          rows,
          kind: "grupo",
          classSpecific: false,
        });
      }
    }
    return out;
  }
  function heatRows(code, uf) {
    if (!P) return [];
    if (state.heatDim === "classe") {
      const groups = groupRowsFor(uf);
      if (code !== "all") {
        const ds = diagSeriesFor(uf, code);
        if (ds.source !== "classe" && ds.source !== "uf-classe") {
          return groups;
        }
        return [
          {
            key: "sel",
            label: usoName(code),
            full: classLabel(code) + " · " + (uf === "BR" ? "Brasil" : uf),
            rows: ds.rows,
            kind: "classe",
            classSpecific: true,
          },
          ...groups,
        ];
      }
      const source =
        uf !== "BR" && P.diag_uf_classe_ano && P.diag_uf_classe_ano[uf]
          ? P.diag_uf_classe_ano[uf]
          : P.diag_classe_ano;
      if (!source) return groups;
      return groups.concat(
        classes
          .filter((u) => Number(u.cod) !== 0)
          .map((u) => {
            const rows = source[String(u.cod)] || [];
            return {
              key: String(u.cod),
              label: u.nome,
              full: u.cod + " — " + u.nome,
              rows,
              kind: "classe",
              classSpecific: true,
            };
          })
          .filter((x) => x.rows.length)
          .sort((a, b) => heatTotal(b.rows) - heatTotal(a.rows))
      );
    }
    if (state.heatDim === "uf") {
      return ufMeta
        .map((u) => {
          let rows = (P.diag_uf_ano && P.diag_uf_ano[u.sigla]) || [];
          if (code !== "all" && P.diag_uf_classe_ano) {
            const jr =
              P.diag_uf_classe_ano[u.sigla] &&
              P.diag_uf_classe_ano[u.sigla][code];
            rows = jr && jr.length ? jr : [];
          }
          return {
            key: u.sigla,
            label: u.sigla,
            full: u.sigla + " — " + u.nome,
            rows,
            kind: "uf",
            classSpecific: code !== "all",
          };
        })
        .sort((a, b) => a.label.localeCompare(b.label));
    }
    return Object.entries(P.diag_bioma_ano || {})
      .map(([k, v]) => {
        let rows = (v && v.serie) || [];
        if (code !== "all" && P.diag_bioma_classe_ano) {
          const jr =
            P.diag_bioma_classe_ano[k] &&
            P.diag_bioma_classe_ano[k][code];
          rows = jr && jr.length ? jr : [];
        }
        return {
          key: k,
          label: (v && v.nome) || "Bioma " + k,
          full: (v && v.nome) || "Bioma " + k,
          rows,
          kind: "bioma",
          classSpecific: code !== "all",
        };
      })
      .filter((x) => x.rows.length)
      .sort((a, b) => heatTotal(b.rows) - heatTotal(a.rows));
  }
  function quantile(values, q) {
    if (!values || !values.length) return 0;
    const a = values.slice().sort((x, y) => x - y);
    const i = Math.max(0, Math.min(a.length - 1, Math.ceil(q * a.length) - 1));
    return a[i];
  }

  // Estoque de COS médio por classe/ano a partir dos agregados oficiais (DASH_DATA).
  // "natural" = Floresta + Formação natural não florestal; "anthropic" =
  // Agropecuária + Área urbanizada, Mineração, Aquicultura e energia.
  const grupoMap = (P && P.meta && P.meta.grupo_map) || {};
  const NATURAL_CODES = new Set(
    classes
      .filter((c) => [1, 2].includes(Number(grupoMap[String(c.cod)])))
      .map((c) => Number(c.cod))
  );
  const ANTHROPIC_EXTRA = new Set([24, 30, 31, 75, 91]);
  const ANTHROPIC_CODES = new Set(
    classes
      .filter(
        (c) =>
          Number(grupoMap[String(c.cod)]) === 3 ||
          ANTHROPIC_EXTRA.has(Number(c.cod))
      )
      .map((c) => Number(c.cod))
  );
  const classCache = new Map();
  function aggregateClassSeries(uf, code) {
    if (!D) return [];
    const key = uf + ":" + code;
    if (classCache.has(key)) return classCache.get(key);
    const ufCode = uf === "BR" ? null : (ufBySigla.get(uf) || {}).v;
    const usoIdx = new Map(D.meta.usos.map((u, i) => [Number(u.cod), i]));
    let idxs;
    if (code === "all") {
      idxs = D.meta.usos
        .map((u, i) => (Number(u.cod) !== 0 ? i : -1))
        .filter((i) => i >= 0);
    } else if (code === "natural") {
      idxs = Array.from(NATURAL_CODES).map((c) => usoIdx.get(c)).filter((i) => i != null);
    } else if (code === "anthropic") {
      idxs = Array.from(ANTHROPIC_CODES).map((c) => usoIdx.get(c)).filter((i) => i != null);
    } else {
      const i = usoIdx.get(Number(code));
      idxs = i == null ? [] : [i];
    }
    const years = D.meta.anos.map(Number);
    const out = years.map((year) => [year, 0, 0]);
    for (const mm of D.meta.municipios) {
      if (ufCode != null && Number(mm.uf) !== Number(ufCode)) continue;
      const m = D.municipios[mm.v];
      if (!m) continue;
      for (let yi = 0; yi < years.length; yi++) {
        for (const ci of idxs) {
          out[yi][1] += m.s[yi][ci] || 0;
          out[yi][2] += m.n[yi][ci] || 0;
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
    diagnostico: [],
    eventos: ["uf", "limiar"],
    carbono: [],
    trajetorias: ["uf"],
    inspetor: [],
  };
  const FILTER_ELEMENTS = {
    uf: "#pxFieldUf",
    limiar: "#pxFieldLimiar",
  };
  const UF_LABELS = {
    diagnostico: "UF da série anual e da tabela",
    eventos: "UF dos eventos",
    trajetorias: "UF das trajetórias",
  };
  function updateFilterVisibility(name) {
    const show = FILTERS_BY_GUIDE[name] || [];
    Object.entries(FILTER_ELEMENTS).forEach(([key, sel]) => {
      const el = $(sel);
      if (el) el.hidden = !show.includes(key);
    });
    const ufLabel = $("#pxUfLabel");
    if (ufLabel) ufLabel.textContent = UF_LABELS[name] || "UF";
    const card = $("#pxFilterCard");
    if (card) card.hidden = show.length === 0;
  }
  function syncDiagFilters() {
    const us = $("#pxUf");
    if (us) us.value = state.uf;
    const du = $("#pxDiagUf");
    if (du) du.value = state.uf;
    const cl = $("#pxClasse");
    if (cl) cl.value = state.classe;
  }
  function showGuide(name) {
    state.guide = name;
    updateFilterVisibility(name);
    syncDiagFilters();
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
    const classSel = state.classe !== "all";
    const ufSel = state.uf !== "BR";
    let effCode = String(state.classe);
    let effUf = state.uf;
    let fallback = "";

    if (state.heatDim === "uf" && classSel && !P.diag_uf_classe_ano) {
      effCode = "all";
      fallback = "sem cruzamento UF×classe nesta versão; exibindo todas as classes por UF.";
    }
    if (state.heatDim === "classe" && ufSel && !P.diag_uf_classe_ano) {
      effUf = "BR";
      if (classSel) effCode = "all";
      fallback = "sem cruzamento UF×classe nesta versão; exibindo as classes do Brasil.";
    }
    if (state.heatDim === "bioma" && classSel && !P.diag_bioma_classe_ano) {
      effCode = "all";
      fallback = "sem cruzamento classe×bioma nesta versão; exibindo todas as classes por bioma.";
    }
    if (state.heatDim === "classe" && classSel) {
      const probe = diagSeriesFor(effUf, effCode);
      if (probe.source !== "classe" && probe.source !== "uf-classe") {
        effCode = "all";
        fallback = fallback || "a classe selecionada não tem linhas neste recorte; exibindo as referências agregadas.";
      }
    }

    const rowsMeta = heatRows(effCode, effUf);
    if (!rowsMeta.length) {
      empty("pxHeat", "Sem dados de diagnóstico para esta seleção.");
      updateScopeBadge();
      return;
    }
    // Se a classe escolhida não tem linhas neste recorte, cai para todas as
    // classes e avisa; não rotula dados gerais como se fossem da classe.
    if (classSel && !fallback && rowsMeta.length === 1 && rowsMeta[0].key === "all") {
      effCode = "all";
      fallback = "a classe selecionada não tem linhas neste recorte; exibindo todas as classes.";
    }

    const xIndex = new Map(heatYears.map((y, i) => [y, i]));
    const cells = [];
    const vals = [];
    rowsMeta.forEach((rm, yi) => {
      rm.rows.forEach((row) => {
        const xi = xIndex.get(Number(row[0]));
        if (xi == null) return;
        const raw = metricValue(row);
        if (raw == null || !isFinite(raw)) return;
        const v = state.metric === "rate" ? roundRate(raw) : roundDelta(raw);
        cells.push({ xi, yi, v, row, rm });
        vals.push(v);
      });
    });
    if (!cells.length) {
      empty("pxHeat", "Sem dados de diagnóstico para esta seleção.");
      updateScopeBadge();
      return;
    }
    let vmin = 0;
    let vmax = 0;
    let palette = ["#fff7bc", "#fee391", "#fec44f", "#fe9929", "#ec7014", "#cc4c02", "#662506"];
    if (state.metric === "rate") {
      // A escala linear até o máximo faria só 2006 aparecer. Limitamos a cor
      // ao p98 e mostramos o valor exato no tooltip.
      vmax = Math.max(0.0001, quantile(vals.filter((v) => v > 0), 0.98));
    } else {
      const cap = Math.max(1, quantile(vals.map((v) => Math.abs(v)), 0.98));
      vmin = -cap;
      vmax = cap;
      palette = ["#2166ac", "#67a9cf", "#f7f7f7", "#ef8a62", "#b2182b"];
    }
    const data = cells.map((x) => {
      const val = Math.max(vmin, Math.min(vmax, x.v));
      const selected =
        (state.heatDim === "uf" && x.rm.kind === "uf" && state.uf !== "BR" && x.rm.key === state.uf) ||
        (state.heatDim === "classe" && x.rm.key === "sel");
      return selected
        ? { value: [x.xi, x.yi, val], itemStyle: { borderColor: c.accent, borderWidth: 1.6 } }
        : [x.xi, x.yi, val];
    });

    let title;
    let sub;
    if (state.heatDim === "uf") {
      title = effCode === "all"
        ? "Quando e onde o Estoque de COS dá um salto — UF × ano"
        : "Quando e onde " + usoName(effCode) + " salta — UF × ano";
      sub = "Linha = UF · coluna = ano · cor = métrica escolhida. " +
        (effCode === "all" ? "Todas as classes juntas" : "Classe: " + usoName(effCode)) +
        "; pixels estáveis.";
    } else if (state.heatDim === "classe") {
      if (effCode === "all") {
        title = effUf === "BR"
          ? "Quando e em qual classe o Estoque de COS dá um salto — classe × ano"
          : "Classes em " + ufName(effUf) + " — classe × ano";
      } else {
        title = "Classe " + usoName(effCode) +
          (effUf === "BR" ? " — classe × ano" : " em " + ufName(effUf) + " — classe × ano");
      }
      sub = "Linha = classe · coluna = ano · cor = métrica escolhida. " +
        (effUf === "BR" ? "Brasil inteiro, todas as UFs juntas" : "UF: " + ufName(effUf)) +
        ". Inclui referências natural, antrópico e geral.";
    } else {
      title = effCode === "all"
        ? "Quando e em qual bioma o Estoque de COS dá um salto — bioma × ano"
        : "Classe " + usoName(effCode) + " por bioma — bioma × ano";
      sub = "Linha = bioma · coluna = ano · cor = métrica escolhida. Brasil inteiro" +
        (effCode === "all" ? ", todas as classes juntas" : ", classe " + usoName(effCode)) + ".";
    }
    if (state.heatDim === "uf" && state.uf !== "BR") {
      sub += " UF selecionada em destaque.";
    }

    const left = state.heatDim === "classe" ? 168 : state.heatDim === "bioma" ? 96 : 44;
    const yFormatter =
      state.heatDim === "classe"
        ? (v) => (String(v).length > 23 ? String(v).slice(0, 21) + "…" : v)
        : undefined;
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, {
          formatter: (p) => {
            const cell = cells[p.dataIndex];
            const row = cell.row;
            const rm = cell.rm;
            return (
              "<b>" + esc(rm.full) + "</b><br>" +
              "Ano " + row[0] + "<br>" +
              "Pixels estáveis: <b>" + fmt0(row[1]) + "</b><br>" +
              "Taxa de ganho ≥ " + state.diagLimiar + ": <b>" + fmtRate(row[rateIdx()]) + "</b><br>" +
              "Mediana Δ: <b>" + fmtSignedDelta(row[3], 1) + " t/ha</b><br>" +
              "p90 Δ: <b>" + fmtSignedDelta(row[4], 1) + " t/ha</b><br>" +
              "Média Δ: <b>" + fmtSignedDelta(row[2], 2) + " t/ha</b>" +
              (rm.classSpecific ? "" : "<br><i>todas as classes juntas</i>")
            );
          },
        }),
        grid: { left, right: 20, top: 10, bottom: 52 },
        xAxis: Object.assign(
          { type: "category", data: heatYears, splitArea: { show: true }, name: "Ano", nameLocation: "middle", nameGap: 30, nameTextStyle: { color: c.text2 } },
          axis(c)
        ),
        yAxis: Object.assign(
          { type: "category", data: rowsMeta.map((r) => r.label), splitArea: { show: true }, inverse: true },
          axis(c),
          { axisLabel: { color: c.text2, fontSize: 9, formatter: yFormatter } }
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
    ch.off("click");
    ch.on("click", (p) => {
      const cell = cells[p.dataIndex];
      if (!cell) return;
      const rm = cell.rm;
      if (rm.kind === "uf" && rm.key !== state.uf) {
        state.uf = rm.key;
      } else if (rm.kind === "classe" && rm.key !== "sel" && rm.key !== "all") {
        state.classe = rm.key;
      } else {
        return;
      }
      syncDiagFilters();
      renderHeat();
      renderClass();
      renderAnnual();
      renderYearsTable();
    });
    $("#pxHeatTitle").textContent = title;
    $("#pxHeatSub").textContent = sub;
    const hd = $("#pxHeatDim");
    if (hd) hd.value = state.heatDim;
    $("#pxHeatBadge").textContent = rowsMeta.length + " linhas × " + heatYears.length + " anos · amostra";
    $("#pxHeatLegend").textContent =
      metricLabel() + (state.metric === "rate" ? " · cor até o p98" : " · azul = perda, vermelho = ganho");
    const ramp = $("#pxHeatRamp");
    if (ramp) ramp.className = "ramp " + (state.metric === "rate" ? "rate" : "div");

    const isRate = state.metric === "rate";
    const top = cells
      .slice()
      .sort((a, b) => (isRate ? b.v - a.v : Math.abs(b.v) - Math.abs(a.v)))
      .slice(0, 5);
    const cellValue = (x) =>
      isRate ? fmtRate(x.row[rateIdx()]) : fmtSignedDelta(x.v, 1) + " t/ha";
    const top10 = cells
      .slice()
      .sort((a, b) => (isRate ? b.v - a.v : Math.abs(b.v) - Math.abs(a.v)))
      .slice(0, 10);
    const yearCount = new Map();
    top10.forEach((x) => yearCount.set(x.row[0], (yearCount.get(x.row[0]) || 0) + 1));
    const dominant = Array.from(yearCount.entries()).sort((a, b) => b[1] - a[1])[0];
    $("#pxHeatNote").innerHTML =
      "<b>Leitura:</b> " +
      (isRate
        ? "células escuras = maior % de pixels estáveis com ganho ≥ limiar. A taxa mede só ganhos; troque a métrica para média/mediana para ver perdas. Picos amplos em um único ano são candidatos a atualização do produto."
        : "azul = perda típica; vermelho = ganho típico. A taxa mede frequência; a mediana/média mede direção e tamanho.") +
      " <b>Maiores células:</b> " +
      top
        .map((x) => "<b>" + esc(x.rm.label) + " " + x.row[0] + "</b> (" + cellValue(x) + ")")
        .join(", ") +
      "." +
      (dominant && dominant[1] >= 3
        ? " <b>" + dominant[0] + "</b> aparece em " + dominant[1] + " das 10 maiores."
        : "") +
      (state.heatDim === "uf" && effCode === "all"
        ? ""
        : " Classes/biomas pequenos podem ter taxas instáveis; o tooltip mostra o n de pixels estáveis.") +
      (fallback ? " <b>Fallback:</b> " + fallback : "") +
      (state.heatDim === "uf" && state.uf !== "BR"
        ? " A UF selecionada está contornada; as demais ficam como comparação."
        : "") +
      (state.heatDim === "bioma" && state.uf !== "BR"
        ? " Bioma não usa o filtro de UF."
        : "") +
      " Pixels estáveis, 1986–2025. Amostra de 25%, não o censo.";
    updateScopeBadge();
  }

  function renderAnnual() {
    const c = colors();
    const ch = prep("pxAnnual");
    if (!ch) return;
    const ds = diagSeriesFor(state.uf, state.classe);
    const rows = ds.rows;
    if (!rows.length) {
      empty("pxAnnual", "Sem dados anuais para este recorte.");
      return;
    }
    const scopeBase =
      (state.uf === "BR" ? "Brasil" : state.uf + " — " + ufName(state.uf)) +
      " · " + (state.classe === "all" ? "todas as classes" : usoName(state.classe));
    const fallbackNote = ds.source.indexOf("fallback") === 0
      ? " Sem cruzamento para este recorte; exibindo todas as classes."
      : "";
    const years = rows.map((r) => r[0]);
    const rates = rows.map((r) => roundRate(r[rateIdx()]));
    const means = rows.map((r) => roundDelta(r[2]));
    const nAvg = rows.reduce((a, r) => a + r[1], 0) / rows.length;
    const meanAbs = Math.max(1, ...rows.map((r) => Math.abs(r[2])));
    const mark2014 = years.includes(2014) ? [{ xAxis: 2014 }] : [];
    const rateAxis = Object.assign(
      { type: "value", name: "Taxa de ganho (%)", nameTextStyle: { color: c.text2 }, nameGap: 10 },
      axis(c),
      { axisLabel: { color: c.text2, formatter: (v) => fmtRate(v) } }
    );
    const deltaAxis = Object.assign(
      { type: "value", name: "Δ t/ha", min: -meanAbs, max: meanAbs, nameTextStyle: { color: c.text2 }, nameGap: 10 },
      axis(c),
      { axisLabel: { color: c.text2, formatter: (v) => (state.round ? fmt0(v) : v) } }
    );
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, {
          trigger: "axis",
          formatter: (ps) => {
            const r = rows[ps[0].dataIndex];
            return (
              "<b>" + r[0] + "</b><br>" +
              "Pixels estáveis: <b>" + fmt0(r[1]) + "</b><br>" +
              "Taxa de ganho ≥ " + state.diagLimiar + ": <b>" + fmtRate(r[rateIdx()]) + "</b><br>" +
              "Média Δ: <b>" + fmtSignedDelta(r[2], 2) + " t/ha</b><br>" +
              "Mediana Δ: <b>" + fmtSignedDelta(r[3], 1) + " t/ha</b><br>" +
              "p90 Δ: <b>" + fmtSignedDelta(r[4], 1) + " t/ha</b>"
            );
          },
        }),
        legend: { bottom: 0, textStyle: { color: c.text2 } },
        grid: { left: 52, right: 52, top: 32, bottom: 52 },
        xAxis: Object.assign({ type: "category", data: years, boundaryGap: true }, axis(c)),
        yAxis: [rateAxis, deltaAxis],
        series: [
          {
            name: "Taxa de ganho ≥ " + state.diagLimiar,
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
            name: "Média Δ",
            type: "line",
            yAxisIndex: 1,
            data: means,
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
      "<b>" + esc(scopeBase) + "</b> · média de <b>" + fmt0(nAvg) +
      "</b> pixels estáveis por ano. Maior taxa em <b>" + maxRow[0] + "</b> (" +
      fmtRate(maxRow[rateIdx()]) + ")." + fallbackNote +
      " A linha tracejada marca 2014.";
  }

  function renderYearsTable() {
    const ds = diagSeriesFor(state.uf, state.classe);
    const rows = ds.rows.slice();
    const table = $("#pxYearsTable");
    if (!table) return;
    const scopeBase =
      (state.uf === "BR" ? "Brasil" : state.uf + " — " + ufName(state.uf)) +
      " · " + (state.classe === "all" ? "todas as classes" : usoName(state.classe));
    const sub = $("#pxYearsSub");
    if (sub) {
      sub.textContent =
        scopeBase +
        (ds.source.indexOf("fallback") === 0
          ? " · sem cruzamento para este recorte; exibindo todas as classes"
          : "") +
        ". A taxa conta apenas Δ ≥ limiar; perdas não entram nela.";
    }
    if (!rows.length) {
      table.innerHTML = '<tbody><tr><td class="muted">Sem dados.</td></tr></tbody>';
      return;
    }
    rows.sort((a, b) => b[rateIdx()] - a[rateIdx()]);
    const sel = rateIdx();
    const rateCell = (r, i) =>
      "<td class='num" + (i === sel ? " em" : "") + "'>" + fmtRate(r[i]) + "</td>";
    const head =
      "<thead><tr><th>Ano</th><th class='num'>Pixels estáveis</th>" +
      "<th class='num'>Ganho ≥ 3<br><small>t/ha · %</small></th>" +
      "<th class='num'>Ganho ≥ 5<br><small>t/ha · %</small></th>" +
      "<th class='num'>Ganho ≥ 10<br><small>t/ha · %</small></th>" +
      "<th class='num'>Mediana Δ<br><small>t/ha</small></th>" +
      "<th class='num'>p90 Δ<br><small>t/ha</small></th>" +
      "<th class='num'>Média Δ<br><small>t/ha</small></th></tr></thead>";
    const body = rows
      .slice(0, 12)
      .map(
        (r) =>
          "<tr><td><b>" + r[0] + "</b></td>" +
          "<td class='num'>" + fmt0(r[1]) + "</td>" +
          rateCell(r, 6) + rateCell(r, 7) + rateCell(r, 8) +
          "<td class='num'>" + fmtSignedDelta(r[3], 1) + "</td>" +
          "<td class='num'>" + fmtSignedDelta(r[4], 1) + "</td>" +
          "<td class='num'>" + fmtSignedDelta(r[2], 2) + "</td></tr>"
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
    const general = aggregateClassSeries(state.uf, "all");
    const natural = aggregateClassSeries(state.uf, "natural");
    const anthropic = aggregateClassSeries(state.uf, "anthropic");
    if (!general.length) {
      empty("pxClass", "Sem dados agregados para esta classe/UF.");
      return;
    }
    const toData = (s) => s.map((r) => (r[1] == null ? null : state.round ? Math.round(r[1]) : r[1]));
    const series = [];
    if (sel) {
      series.push({
        name: sel.nome,
        type: "line",
        data: toData(aggregateClassSeries(state.uf, code)),
        showSymbol: false,
        connectNulls: false,
        lineStyle: {
          width: 3.4,
          color: sel.cor,
          shadowColor: "rgba(17,24,39,.7)",
          shadowBlur: 3.5,
        },
        itemStyle: { color: sel.cor },
        emphasis: { focus: "series", lineStyle: { width: 4.2 } },
        z: 5,
      });
    }
    series.push(
      {
        name: "Natural (ref.)",
        type: "line",
        data: toData(natural),
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 2.4, type: [7, 4], color: "#1f8d49" },
        itemStyle: { color: "#1f8d49" },
        emphasis: { focus: "series", lineStyle: { width: 3.4 } },
        z: 3,
      },
      {
        name: "Antrópico (ref.)",
        type: "line",
        data: toData(anthropic),
        showSymbol: false,
        connectNulls: false,
        lineStyle: { width: 2.4, type: [3, 3], color: "#b45309" },
        itemStyle: { color: "#b45309" },
        emphasis: { focus: "series", lineStyle: { width: 3.4 } },
        z: 3,
      },
      {
        name: sel ? "Geral (ref.)" : "Geral",
        type: "line",
        data: toData(general),
        showSymbol: false,
        connectNulls: false,
        lineStyle: {
          width: sel ? 1.8 : 2.8,
          type: sel ? [1, 3] : "solid",
          color: sel ? "#6b7280" : c.accent,
        },
        itemStyle: { color: sel ? "#6b7280" : c.accent },
        emphasis: { focus: "series", lineStyle: { width: 3.4 } },
        z: sel ? 2 : 4,
      }
    );
    const allVals = series
      .flatMap((s) => s.data)
      .filter((v) => v != null && isFinite(v));
    let yMin;
    let yMax;
    if (allVals.length) {
      const lo = Math.min.apply(null, allVals);
      const hi = Math.max.apply(null, allVals);
      const pad = Math.max(0.5, (hi - lo) * 0.18);
      yMin = Math.floor(lo - pad);
      yMax = Math.ceil(hi + pad);
      if (yMax - yMin < 2) {
        yMin -= 1;
        yMax += 1;
      }
    }
    const opt = Object.assign(base(c), {
      tooltip: Object.assign(base(c).tooltip, {
        trigger: "axis",
        axisPointer: { type: "line" },
        valueFormatter: (v) => (v == null ? "—" : fmtDelta(v, 1) + " t/ha"),
      }),
      legend: {
        bottom: 0,
        type: "scroll",
        textStyle: { color: c.text2, fontSize: 10 },
        itemWidth: 12,
        itemHeight: 8,
        itemGap: 10,
      },
      grid: { left: 56, right: 20, top: 24, bottom: 58 },
      xAxis: Object.assign({ type: "category", data: anos, boundaryGap: false }, axis(c)),
      yAxis: Object.assign(
        {
          type: "value",
          name: "t/ha",
          nameGap: 12,
          nameTextStyle: { color: c.text2 },
          min: yMin,
          max: yMax,
        },
        axisRounded(c)
      ),
      series,
    });
    ch.setOption(opt, true);
    const ufLabel = state.uf === "BR" ? "Brasil" : state.uf + " — " + ufName(state.uf);
    const clsLabel = sel ? sel.cod + " — " + sel.nome : "Todas as classes";
    const badge = $("#pxClassLabel");
    if (badge) badge.textContent = clsLabel;
    $("#pxClassNote").innerHTML =
      "Agregado oficial (média municipal) · <b>" + esc(ufLabel) + "</b>. " +
      "<b>Linha cheia</b> = classe selecionada (na cor do uso) ou geral; <b>tracejadas</b> = referências agregadas. " +
      "<b>Natural</b> = Floresta + Formação natural não florestal; " +
      "<b>antrópico</b> = Agropecuária + Área urbanizada, Mineração, Aquicultura, Usina fotovoltaica e Parque eólico; " +
      "<b>geral</b> = todas as classes. Mistura composição: não é o Δ de pixels estáveis.";
  }

  /* ------------------------------ eventos ------------------------------ */
  let lastFilteredEvents = [];
  function filteredEvents(ignoreYear = false) {
    return (P.eventos || [])
      .filter((e) => state.uf === "BR" || e.uf === state.uf)
      .filter((e) => Math.abs(e.delta) >= state.limiar)
      .filter((e) =>
        state.use === "todos" ? true : state.use === "com" ? e.mudou_uso : !e.mudou_uso
      )
      .filter((e) => ignoreYear || state.eventYear == null || e.ano === state.eventYear)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  }
  function renderEventsBar() {
    const c = colors();
    const ch = prep("pxEventsBar");
    if (!ch) return;
    // As barras continuam mostrando todos os anos; o ano clicado só filtra
    // a tabela abaixo e fica destacado no gráfico.
    const evs = filteredEvents(true);
    if (!evs.length) {
      empty("pxEventsBar", "Nenhum evento com os filtros atuais.");
      const note = $("#pxEventsBarNote");
      if (note) note.textContent = "Nenhum evento com os filtros atuais.";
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
    const mark = state.eventYear == null
      ? []
      : [{ xAxis: state.eventYear }];
    const selIdx = state.eventYear == null ? -1 : yi.get(state.eventYear);
    const dimData = (arr) =>
      arr.map((v, i) =>
        i === selIdx ? v : { value: v, itemStyle: { opacity: 0.35 } }
      );
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, { trigger: "axis", axisPointer: { type: "shadow" } }),
        legend: { bottom: 0, textStyle: { color: c.text2 } },
        grid: { left: 44, right: 18, top: 24, bottom: 52 },
        xAxis: Object.assign({ type: "category", data: years }, axis(c)),
        yAxis: Object.assign({ type: "value", name: "eventos", nameTextStyle: { color: c.text2 } }, axis(c)),
        series: [
          {
            name: "Com mudança de uso",
            type: "bar",
            stack: "ev",
            data: dimData(com),
            itemStyle: { color: "#cc4c02" },
            barMaxWidth: 15,
            markLine: {
              symbol: "none",
              silent: true,
              lineStyle: { color: c.text2, type: "dashed" },
              label: { color: c.text2, formatter: state.eventYear == null ? "" : String(state.eventYear) },
              data: mark,
            },
          },
          { name: "Sem mudança de uso", type: "bar", stack: "ev", data: dimData(sem), itemStyle: { color: "#2166ac" }, barMaxWidth: 15 },
        ],
      }),
      true
    );
    ch.off("click");
    ch.on("click", (p) => {
      const y = years[p.dataIndex];
      if (y == null) return;
      state.eventYear = state.eventYear === Number(y) ? null : Number(y);
      state.eventLimit = 100;
      renderEventsBar();
      renderEventsTable();
    });
    const note = $("#pxEventsBarNote");
    if (note) {
      note.innerHTML = state.eventYear == null
        ? "Clique num ano para filtrar a tabela; clique de novo para limpar. Ranking ilustrativo: o top-k por UF privilegia os maiores |Δ Estoque de COS|, não uma amostra aleatória."
        : "Ano selecionado: <b>" + state.eventYear + "</b>. Clique no mesmo ano para voltar a todos. Ranking ilustrativo: o top-k por UF privilegia os maiores |Δ Estoque de COS|, não uma amostra aleatória.";
    }
  }
  function renderEventsTable() {
    const table = $("#pxEventsTable");
    if (!table) return;
    const evs = filteredEvents();
    lastFilteredEvents = evs;
    const count = $("#pxEventsCount");
    const more = $("#pxEventsMore");
    const all = $("#pxEventsAll");
    if (!evs.length) {
      table.innerHTML = '<tbody><tr><td class="muted">Nenhum evento com os filtros atuais.</td></tr></tbody>';
      if (count) count.textContent = "0 eventos com os filtros atuais.";
      if (more) more.hidden = true;
      if (all) all.hidden = true;
      return;
    }
    const shown = Math.min(evs.length, Math.max(1, state.eventLimit));
    const head =
      "<thead><tr><th>UF</th><th>Município</th><th>Ano</th><th>Transição</th>" +
      "<th class='num'>Δ Estoque de COS</th><th>Uso</th></tr></thead>";
    const body = evs
      .slice(0, shown)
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
    if (count) {
      count.textContent =
        "Mostrando " + fmt0(shown) + " de " + fmt0(evs.length) +
        " eventos dos filtros atuais.";
    }
    if (more) more.hidden = shown >= evs.length;
    if (all) all.hidden = shown >= evs.length;
  }
  function openEvent(e) {
    if (!e) return;
    state.event = e;
    if (e.ano) {
      state.mbYear = Number(e.ano);
      const y = $("#pxMbYear");
      if (y) y.value = String(state.mbYear);
    }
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
    const vals = rows.map((r) => (state.round ? Math.round(r[8]) : r[8]));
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
              "Estoque de COS antes: <b>" + fmt2(r[6]) + " t/ha</b><br>" +
              "Estoque de COS depois: <b>" + fmt2(r[7]) + " t/ha</b><br>" +
              "Δ Estoque de COS: <b>" + fmtSigned(r[8], 2) + " t/ha</b>"
            );
          },
        }),
        grid: { left: 250, right: 40, top: 12, bottom: 38 },
        xAxis: Object.assign({ type: "value", name: "Δ Estoque de COS (t/ha)", nameTextStyle: { color: c.text2 } }, axisRounded(c)),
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
              itemStyle: { color: v >= 0 ? "#d03535" : "#2166ac" },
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
        "<th class='num'>Estoque de COS antes</th><th class='num'>Estoque de COS depois</th><th class='num'>Δ Estoque de COS</th></tr></thead>";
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
      data: s.cos.map((v) => (v > 0 ? state.round ? Math.round(v) : v : null)),
      showSymbol: false,
      connectNulls: false,
      silent: true,
      lineStyle: { width: 1, opacity: 0.18, color: c.text2 },
      itemStyle: { color: c.text2 },
    }));
    const med = anos.map((_, yi) => {
      const m = median(samples.map((s) => s.cos[yi]));
      return state.round && m != null ? Math.round(m) : m;
    });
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
              "Séries com Estoque de COS: <b>" + vals.length + "</b>"
            );
          },
        }),
        grid: { left: 56, right: 20, top: 18, bottom: 38 },
        xAxis: Object.assign({ type: "category", data: anos, boundaryGap: false }, axis(c)),
        yAxis: Object.assign(
          { type: "value", name: "Estoque de COS (t/ha)", nameGap: 12, scale: true, nameTextStyle: { color: c.text2 } },
          axisRounded(c)
        ),
        series,
      }),
      true
    );
  }

  /* ------------------------------ mapa e MapBiomas ------------------------------ */
  const MB_API = "https://prd.plataforma.mapbiomas.org/api/v1/brazil/maps/map";
  const MB_THEMES = {
    coverage: {
      label: "Uso e cobertura",
      subthemeKey: "coverage_coverage-30m-droufo",
      legendKey: "coverage-bypu14",
      pixelValues: [3, 6, 4, 7, 5, 49, 12, 77, 11, 84, 50, 32, 29, 15, 39, 20, 40, 62, 41, 46, 47, 35, 48, 9, 21, 23, 24, 30, 75, 91, 25, 33, 31],
      opacity: 0.82,
    },
    soil: {
      label: "Estoque de COS",
      subthemeKey: "soil_soil_organic_carbon_stock",
      legendKey: "soil_soil_organic_carbon_stock_mapbiomas_soil_organic_carbon_stock",
      pixelValues: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      opacity: 0.62,
    },
  };
  let mbLayer = null;
  let mbCache = new Map();
  let mbSeq = 0;
  let pxBufferCircle = null;
  let pxNeighborCircle = null;
  let pointsLayer = null;
  let pointRenderer = null;
  let lastPickerEvents = [];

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
    pxMap.on("move zoom", applyMbClip);
    setTimeout(() => pxMap.invalidateSize(), 80);
    return true;
  }

  function applyMbClip() {
    if (!mbLayer || !pxMap) return;
    const el = mbLayer.getContainer();
    if (!el) return;
    const src = currentSource();
    if (!state.mbClip || !src || src.lon == null || src.lat == null) {
      el.style.clipPath = "";
      return;
    }
    const lat = Number(src.lat);
    const lon = Number(src.lon);
    const dLat = (Number(state.bufferRadius) || 300) / 111320;
    const mapRect = pxMap.getContainer().getBoundingClientRect();
    const layerRect = el.getBoundingClientRect();
    const center = pxMap.latLngToContainerPoint([lat, lon]);
    const edge = pxMap.latLngToContainerPoint([lat + dLat, lon]);
    const r = Math.abs(center.y - edge.y);
    const x = center.x - (layerRect.left - mapRect.left);
    const y = center.y - (layerRect.top - mapRect.top);
    el.style.clipPath = "circle(" + r + "px at " + x + "px " + y + "px)";
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function updateNeighbors() {
    const el = $("#pxNeighbors");
    if (!el) return;
    const e = currentSource();
    if (!e || e.lon == null || e.lat == null) {
      el.textContent = "—";
      return;
    }
    let n = 0;
    getFilteredEvents().forEach((x) => {
      if (x === e || x.lon == null || x.lat == null) return;
      if (haversineKm(Number(e.lat), Number(e.lon), Number(x.lat), Number(x.lon)) <= 5) n++;
    });
    el.textContent = fmt0(n) + " eventos em 5 km";
  }

  function renderPoints() {
    if (!ensureMap()) return;
    if (pointsLayer) {
      if (pxMap && pxMap.hasLayer(pointsLayer)) pxMap.removeLayer(pointsLayer);
      pointsLayer = null;
    }
    if (state.pointsMode === "none") return;
    pointsLayer = L.layerGroup();
    if (!pointRenderer) pointRenderer = L.canvas({ padding: 0.3 });
    const renderer = pointRenderer;
    const selected = currentSource();
    if (state.pointsMode === "events" || state.pointsMode === "both") {
      getFilteredEvents().forEach((e) => {
        if (e === selected || e.lon == null || e.lat == null) return;
        const m = L.circleMarker([Number(e.lat), Number(e.lon)], {
          renderer,
          radius: 3.4,
          color: "#ffffff",
          weight: 0.6,
          fillColor: e.delta >= 0 ? "#d03535" : "#2166ac",
          fillOpacity: 0.72,
        });
        m.bindTooltip(
          "<b>" + esc(e.uf) + " " + e.ano + "</b><br>" +
          "Δ " + fmtSigned(e.delta) + " t/ha · " +
          esc(usoName(e.de)) + " → " + esc(usoName(e.para)) +
          "<br><i>clique para abrir</i>"
        );
        m.on("click", () => openEvent(e));
        pointsLayer.addLayer(m);
      });
    }
    if (state.pointsMode === "samples" || state.pointsMode === "both") {
      const uf = pickerVal("pxPickUf");
      const bm = pickerVal("pxPickBm");
      (P.amostra || []).forEach((s) => {
        if (s.lon == null || s.lat == null) return;
        if (uf && s.uf !== uf) return;
        if (bm && Number(s.bm) !== Number(bm)) return;
        const m = L.circleMarker([Number(s.lat), Number(s.lon)], {
          renderer,
          radius: 2.2,
          color: "#ffffff",
          weight: 0.4,
          fillColor: "#8a949e",
          fillOpacity: 0.55,
        });
        m.bindTooltip(
          "<b>Amostra · " + esc(s.uf) + "</b><br>" +
          esc(munName(s.mun)) + "<br>" + esc(s.tipologia || "")
        );
        pointsLayer.addLayer(m);
      });
    }
    pointsLayer.addTo(pxMap);
    if (pxNeighborCircle) pxNeighborCircle.bringToFront();
    if (pxBufferCircle) pxBufferCircle.bringToFront();
    if (pxRect) pxRect.bringToFront();
    if (pxMarker) pxMarker.bringToFront();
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
          fillColor: "#6a4ce2",
          fillOpacity: 1,
        }).addTo(pxMap);
        const d = 0.000135;
        if (pxRect) pxMap.removeLayer(pxRect);
        pxRect = L.rectangle(
          [[lat - d, lon - d], [lat + d, lon + d]],
          { color: "#ffffff", weight: 1, fill: false, dashArray: "2,2" }
        ).addTo(pxMap);
        if (pxBufferCircle) pxMap.removeLayer(pxBufferCircle);
        pxBufferCircle = L.circle([lat, lon], {
          radius: Number(state.bufferRadius) || 300,
          color: "#ffffff",
          weight: 1.4,
          fill: false,
          dashArray: "5,4",
        }).addTo(pxMap);
        if (pxNeighborCircle) pxMap.removeLayer(pxNeighborCircle);
        pxNeighborCircle = L.circle([lat, lon], {
          radius: 5000,
          color: "#f0a35e",
          weight: 1,
          fill: false,
          dashArray: "2,4",
          opacity: 0.55,
          interactive: false,
        }).addTo(pxMap);
      }
    }
    setTimeout(() => {
      pxMap.invalidateSize();
      applyMbClip();
    }, 80);
  }

  function googleEarthUrl(lat, lon) {
    return "https://earth.google.com/web/@" +
      Number(lat).toFixed(6) + "," + Number(lon).toFixed(6) +
      ",0a,1200d,35y,0h,0t,0r";
  }

  function geePointUrl(lat, lon) {
    if (!GEE_BASE_URL) return null;
    const base = GEE_BASE_URL.split("#")[0];
    const ano = state.mbYear || 2025;
    return base + "#lon=" + Number(lon).toFixed(6) +
      ";lat=" + Number(lat).toFixed(6) +
      ";zoom=15;ano=" + ano;
  }

  function updateGeeLink() {
    const link = $("#pxGeeLink");
    if (!link) return;
    const src = currentSource();
    const href = src && src.lon != null && src.lat != null
      ? geePointUrl(src.lat, src.lon)
      : null;
    if (!href) {
      link.hidden = true;
      return;
    }
    link.hidden = false;
    link.href = href;
  }

  function updateEarthLink() {
    const link = $("#pxEarthLink");
    if (!link) return;
    const src = currentSource();
    if (!src || src.lon == null || src.lat == null) {
      link.hidden = true;
      return;
    }
    link.hidden = false;
    link.href = googleEarthUrl(src.lat, src.lon);
    updateGeeLink();
  }

  async function updateMapBiomas() {
    if (!ensureMap()) return;
    if (mbLayer && pxMap && pxMap.hasLayer(mbLayer)) {
      pxMap.removeLayer(mbLayer);
      mbLayer = null;
    }
    updateEarthLink();
    const theme = state.mbTheme;
    if (!theme || !MB_THEMES[theme]) return;
    const t = MB_THEMES[theme];
    const year = Number(state.mbYear);
    const key = theme + ":" + year;
    const token = ++mbSeq;
    let url = mbCache.get(key);
    try {
      if (!url) {
        const params = new URLSearchParams();
        params.set("subthemeKey", t.subthemeKey);
        params.set("legendKey", t.legendKey);
        params.set("year", String(year));
        params.set("propertyCode", "");
        params.set("view3D", "false");
        params.set("territoryCategoryId", "213");
        t.pixelValues.forEach((v) => params.append("pixelValue", String(v)));
        const r = await fetch(MB_API + "?" + params.toString(), {
          headers: { "tenant-id": "mapbiomas", accept: "application/json" },
        });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const d = await r.json();
        if (token !== mbSeq) return;
        if (!d.url) throw new Error("sem tile");
        url = d.url;
        mbCache.set(key, url);
      }
      if (token !== mbSeq) return;
      if (mbLayer && pxMap) pxMap.removeLayer(mbLayer);
      mbLayer = L.tileLayer(url, {
        opacity: state.mbOpacity,
        maxZoom: 18,
        attribution: "MapBiomas",
      });
      mbLayer.addTo(pxMap);
      mbLayer.on("load", applyMbClip);
      setTimeout(applyMbClip, 30);
    } catch (e) {
      console.warn("MapBiomas:", e);
    }
  }

  function buildMapBiomasControls() {
    const y = $("#pxMbYear");
    if (y) {
      if (!anos.includes(state.mbYear)) state.mbYear = anos[anos.length - 1];
      y.innerHTML = anos
        .slice()
        .reverse()
        .map((a) => "<option value='" + a + "'>" + a + "</option>")
        .join("");
      y.value = String(state.mbYear);
      y.addEventListener("change", (e) => {
        state.mbYear = Number(e.target.value);
        renderInspector();
      });
    }
    const theme = $("#pxMbTheme");
    if (theme) {
      theme.value = state.mbTheme;
      theme.addEventListener("change", (e) => {
        state.mbTheme = e.target.value;
        renderInspector();
      });
    }
    const radius = $("#pxRadius");
    if (radius) {
      radius.value = String(state.bufferRadius);
      radius.addEventListener("change", (e) => {
        state.bufferRadius = Number(e.target.value);
        renderInspector();
      });
    }
    const op = $("#pxMbOpacity");
    const opVal = $("#pxMbOpacityVal");
    if (op) {
      op.value = String(Math.round(state.mbOpacity * 100));
      if (opVal) opVal.textContent = op.value + "%";
      op.addEventListener("input", (e) => {
        state.mbOpacity = Number(e.target.value) / 100;
        if (opVal) opVal.textContent = e.target.value + "%";
        if (mbLayer) mbLayer.setOpacity(state.mbOpacity);
        const note = $("#pxInspectorNote");
        if (note) note.innerHTML = note.innerHTML.replace(/opacidade \d+%/, "opacidade " + e.target.value + "%");
      });
    }
    const clip = $("#pxMbClip");
    if (clip) {
      clip.checked = !!state.mbClip;
      clip.addEventListener("change", (e) => {
        state.mbClip = e.target.checked;
        applyMbClip();
        const note = $("#pxInspectorNote");
        if (note) {
          note.innerHTML = note.innerHTML.replace(
            /(recortada no buffer|no mapa todo)/,
            state.mbClip ? "recortada no buffer" : "no mapa todo"
          );
        }
      });
    }
    const points = $("#pxPointsMode");
    if (points) {
      points.value = state.pointsMode;
      points.addEventListener("change", (e) => {
        state.pointsMode = e.target.value;
        renderPoints();
      });
    }
    updateEarthLink();
  }

  function currentSource() {
    return state.event || (P.eventos && P.eventos[0]) || null;
  }

  /* ------------------------------ inspetor / seletor ------------------------------ */
  function pickerVal(id) {
    const el = document.getElementById(id);
    return el ? el.value : "";
  }

  function getFilteredEvents() {
    const uf = pickerVal("pxPickUf");
    const bm = pickerVal("pxPickBm");
    const use = pickerVal("pxPickUse");
    const behavior = pickerVal("pxPickBehavior") || "todos";
    const year = pickerVal("pxPickYear");
    const delta = Number(pickerVal("pxPickDelta") || 0);
    const search = (pickerVal("pxPickSearch") || "").trim().toLowerCase();
    const sort = pickerVal("pxPickSort") || "delta";
    const arr = (P.eventos || []).filter((e) => {
      if (uf && e.uf !== uf) return false;
      if (bm && Number(e.bm) !== Number(bm)) return false;
      if (use && Number(e.de) !== Number(use) && Number(e.para) !== Number(use)) return false;
      if (year && Number(e.ano) !== Number(year)) return false;
      if (Math.abs(e.delta) < delta) return false;
      if (behavior === "com_uso" && !e.mudou_uso) return false;
      if (behavior === "sem_uso" && e.mudou_uso) return false;
      if (behavior === "positivo" && e.delta <= 0) return false;
      if (behavior === "negativo" && e.delta >= 0) return false;
      if (behavior === "forte" && Math.abs(e.delta) < 10) return false;
      if (search) {
        const nm = (munName(e.mun) || "").toLowerCase();
        if (!nm.includes(search) && !e.uf.toLowerCase().includes(search)) return false;
      }
      return true;
    });
    if (sort === "delta") arr.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.ano - a.ano);
    else if (sort === "ano") arr.sort((a, b) => b.ano - a.ano || Math.abs(b.delta) - Math.abs(a.delta));
    else arr.sort((a, b) => munName(a.mun).localeCompare(munName(b.mun)) || b.ano - a.ano);
    return arr;
  }

  function renderPicker() {
    const arr = getFilteredEvents();
    lastPickerEvents = arr;
    const shown = Math.min(state.pickerLimit, arr.length);
    const count = $("#pxPickCount");
    if (count) {
      count.textContent =
        fmt0(arr.length) + " evento(s)" +
        (shown < arr.length ? " · exibindo " + fmt0(shown) : " · todos");
    }
    const more = $("#pxPickMore");
    const all = $("#pxPickAll");
    if (more) more.hidden = !arr.length || shown >= arr.length;
    if (all) all.hidden = !arr.length || shown >= arr.length;
    const table = $("#pxPickTable");
    if (!table) return;
    if (!arr.length) {
      table.innerHTML = '<tbody><tr><td class="muted">Nenhum evento com esses filtros.</td></tr></tbody>';
      return;
    }
    const head =
      "<thead><tr><th>UF</th><th>Município</th><th>Ano</th><th>Transição</th>" +
      "<th class='num'>Δ Estoque de COS</th><th>Uso</th></tr></thead>";
    const body = arr
      .slice(0, shown)
      .map(
        (e, i) =>
          "<tr data-idx='" + i + "' class='" + (e === state.event ? "sel" : "") + "'>" +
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

  function applyPickerFilters() {
    state.pickerLimit = 40;
    const arr = getFilteredEvents();
    if (arr.length && (!state.event || !arr.includes(state.event))) {
      state.event = arr[0];
      if (state.event.ano) {
        state.mbYear = Number(state.event.ano);
        const y = $("#pxMbYear");
        if (y) y.value = String(state.mbYear);
      }
      renderInspector();
      return;
    }
    renderPicker();
    renderPoints();
    updateNeighbors();
  }

  function buildPickerControls() {
    const uf = $("#pxPickUf");
    if (uf) {
      uf.innerHTML =
        "<option value=''>Todas as UFs</option>" +
        ufMeta
          .slice()
          .sort((a, b) => a.sigla.localeCompare(b.sigla))
          .map((u) => "<option value='" + esc(u.sigla) + "'>" + esc(u.sigla) + " — " + esc(u.nome) + "</option>")
          .join("");
      uf.value = "";
    }
    const bm = $("#pxPickBm");
    if (bm) {
      bm.innerHTML =
        "<option value=''>Todos os biomas</option>" +
        (P.meta.biomas || [])
          .map((b) => "<option value='" + b.v + "'>" + esc(b.nome) + "</option>")
          .join("");
      bm.value = "";
    }
    const use = $("#pxPickUse");
    if (use) {
      use.innerHTML =
        "<option value=''>Todas as classes</option>" +
        classes
          .slice()
          .sort((a, b) => Number(a.cod) - Number(b.cod))
          .map((u) => "<option value='" + u.cod + "'>" + esc(u.cod) + " — " + esc(u.nome) + "</option>")
          .join("");
      use.value = "";
    }
    const year = $("#pxPickYear");
    if (year) {
      year.innerHTML =
        "<option value=''>Todos os anos</option>" +
        anos
          .slice()
          .reverse()
          .map((a) => "<option value='" + a + "'>" + a + "</option>")
          .join("");
      year.value = "";
    }
    const behavior = $("#pxPickBehavior");
    if (behavior) behavior.value = "todos";
    const delta = $("#pxPickDelta");
    if (delta) delta.value = "0";
    const sort = $("#pxPickSort");
    if (sort) sort.value = "delta";

    ["pxPickUf", "pxPickBm", "pxPickUse", "pxPickBehavior", "pxPickYear", "pxPickDelta", "pxPickSort"].forEach((id) => {
      const el = $("#" + id);
      if (el)
        el.addEventListener("change", applyPickerFilters);
    });
    const search = $("#pxPickSearch");
    let searchTimer = null;
    if (search)
      search.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(applyPickerFilters, 180);
      });
    const clear = $("#pxPickClear");
    if (clear)
      clear.addEventListener("click", () => {
        ["pxPickUf", "pxPickBm", "pxPickUse", "pxPickBehavior", "pxPickYear", "pxPickDelta", "pxPickSort"].forEach((id) => {
          const el = $("#" + id);
          if (!el) return;
          el.value = id === "pxPickBehavior" ? "todos" : id === "pxPickDelta" ? "0" : id === "pxPickSort" ? "delta" : "";
        });
        if (search) search.value = "";
        applyPickerFilters();
      });
    const more = $("#pxPickMore");
    if (more)
      more.addEventListener("click", () => {
        state.pickerLimit += 100;
        renderPicker();
      });
    const all = $("#pxPickAll");
    if (all)
      all.addEventListener("click", () => {
        state.pickerLimit = lastPickerEvents.length;
        renderPicker();
      });
    const table = $("#pxPickTable");
    if (table)
      table.addEventListener("click", (e) => {
        const tr = e.target.closest("tr[data-idx]");
        if (!tr) return;
        const ev = lastPickerEvents[Number(tr.dataset.idx)];
        if (ev) openEvent(ev);
      });
    renderPicker();
  }

  function renderInspector() {
    if (!P) {
      empty("pxInspectorChart", "pixel_data.js não encontrado.");
      return;
    }
    if (!state.event) {
      const filtered = getFilteredEvents();
      state.event = filtered[0] || (P.eventos || [])[0] || null;
      if (!state.event) {
        empty("pxInspectorChart", "Nenhum evento disponível.");
        return;
      }
      state.mbYear = Number(state.event.ano) || state.mbYear;
      const y0 = $("#pxMbYear");
      if (y0) y0.value = String(state.mbYear);
    }
    const e = state.event;
    const c = colors();
    const carbonColor = cssVar("--cos-chart") || "#993404";
    const ch = prep("pxInspectorChart");
    if (!ch) return;
    const data = anos.map((year, i) => (e.cos[i] > 0 ? state.round ? Math.round(e.cos[i]) : e.cos[i] : null));
    ch.setOption(
      Object.assign(base(c), {
        tooltip: Object.assign(base(c).tooltip, {
          trigger: "axis",
          formatter: (ps) => {
            const i = ps[0].dataIndex;
            return (
              "<b>" + anos[i] + "</b><br>" +
              "Estoque de COS: <b>" + (e.cos[i] > 0 ? fmt2(e.cos[i]) + " t/ha" : "sem dado") + "</b><br>" +
              "Uso: <b>" + esc(usoName(e.use[i])) + "</b>"
            );
          },
        }),
        grid: { left: 56, right: 24, top: 28, bottom: 40 },
        xAxis: Object.assign({ type: "category", data: anos, boundaryGap: false }, axis(c)),
        yAxis: Object.assign(
          { type: "value", name: "Estoque de COS (t/ha)", nameGap: 12, scale: true, nameTextStyle: { color: c.text2 } },
          axisRounded(c)
        ),
        series: [
          {
            type: "line",
            data,
            showSymbol: true,
            symbolSize: 3,
            connectNulls: false,
            lineStyle: { width: 2, color: carbonColor },
            itemStyle: { color: carbonColor },
            areaStyle: { opacity: 0.1, color: carbonColor },
            markLine: {
              symbol: "none",
              lineStyle: { color: c.text2, type: "dashed" },
              label: { color: c.text2, formatter: "evento" },
              data: [{ xAxis: e.ano }],
            },
          },
        ],
      }),
      true
    );
    $("#pxInspectorTitle").textContent = "Série do pixel — " + e.uf + " · " + munName(e.mun);
    $("#pxInspectorSub").innerHTML =
      "Evento em <b>" + e.ano + "</b>: Estoque de COS " + fmt2(e.cos_antes) + " → " + fmt2(e.cos_depois) +
      " t/ha (Δ <b>" + fmtSigned(e.delta) + "</b>) · " +
      esc(usoName(e.de)) + " → " + esc(usoName(e.para)) +
      " · " + (e.mudou_uso ? "com" : "sem") + " mudança de uso";
    renderUseStrip(e);
    renderPicker();
    updateMap(e);
    renderPoints();
    updateNeighbors();
    updateMapBiomas();
    const themeLabel = MB_THEMES[state.mbTheme] ? MB_THEMES[state.mbTheme].label : "desligada";
    $("#pxInspectorNote").innerHTML =
      "Chave: <b>" + esc(e.uf) + " / " + esc(e.tile) + " / linha " + fmt0(e.row) +
      "</b>. Estoque de COS = 0 é tratado como ausente. A faixa mostra a classe C11 de cada ano. " +
      "Camada MapBiomas: <b>" + esc(themeLabel) + "</b> em " + state.mbYear +
      "; opacidade " + Math.round(state.mbOpacity * 100) + "%" +
      (state.mbClip ? "; recortada no buffer" : "; no mapa todo") +
      " · círculo = buffer de " + state.bufferRadius + " m.";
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
    const yearsBox = $("#pxUseYears");
    if (yearsBox) {
      const n = e.use.length;
      const changes = [];
      for (let i = 1; i < n - 1; i++) {
        if (e.use[i] !== e.use[i - 1]) changes.push(i);
      }
      const parts = ["<span class='edge start'>" + anos[0] + "</span>"];
      changes.forEach((i, k) => {
        const pct = (i / (n - 1)) * 100;
        const alt = k % 2 === 0 || i <= 2 || i >= n - 4 ? " alt" : "";
        parts.push(
          "<span class='change" + alt + "' style='left:" + pct.toFixed(3) + "%'" +
          " title='" + anos[i] + ": " + esc(usoName(e.use[i - 1])) +
          " → " + esc(usoName(e.use[i])) + "'>" + anos[i] + "</span>"
        );
      });
      parts.push("<span class='edge end'>" + anos[n - 1] + "</span>");
      yearsBox.innerHTML = parts.join("");
    }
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
    const ufOptions =
      "<option value='BR'>Brasil (amostra)</option>" +
      ufMeta
        .slice()
        .sort((a, b) => a.sigla.localeCompare(b.sigla))
        .map((u) => "<option value='" + esc(u.sigla) + "'>" + esc(u.sigla) + " — " + esc(u.nome) + "</option>")
        .join("");
    ["#pxUf", "#pxDiagUf"].forEach((sel) => {
      const el = $(sel);
      if (el) {
        el.innerHTML = ufOptions;
        el.value = state.uf;
      }
    });
    const clSel = $("#pxClasse");
    if (clSel) {
      const opts = classes
        .slice()
        .sort((a, b) => Number(a.cod) - Number(b.cod))
        .map((u) => "<option value='" + u.cod + "'>" + esc(u.cod) + " — " + esc(u.nome) + "</option>")
        .join("");
      clSel.innerHTML = "<option value='all'>Todas as classes</option>" + opts;
      if (state.classe !== "all" && !classes.some((u) => String(u.cod) === state.classe)) {
        state.classe = "all";
      }
      clSel.value = state.classe;
    }
    const diagLim = $("#pxDiagLimiar");
    if (diagLim) diagLim.value = String(state.diagLimiar);
    const perSel = $("#pxPeriodo");
    if (perSel) {
      const periods = Array.from(new Set((P.transicoes || []).map((r) => r[0])));
      const order = ["1985-2025", "2005-2025", "1985-1995", "1995-2005", "2005-2015", "2015-2025"];
      periods.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
      perSel.innerHTML = periods.map((p) => "<option value='" + esc(p) + "'>" + esc(p) + "</option>").join("");
      if (periods.length && !periods.includes(state.periodo)) state.periodo = periods[0];
      perSel.value = state.periodo;
    }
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
    const frac = Number(P.meta.tiles_fraction) || 0;
    const mode = $("#pxBadgeMode");
    if (mode) mode.textContent = frac ? "amostra ~" + fmt1(pct) + "% do país" : "1 tile por UF";
    const ksub = $("#pxKTilesSub");
    if (ksub) ksub.textContent = frac ? fmt1(pct) + "% do país" : "1 por UF";
    $("#pxSampleInfo").innerHTML =
      "<b>" + fmt0(tiles) + "</b> tiles, <b>" + compact(rows) + "</b> pixels (" +
      fmt1(pct) + "% dos 9,78 bi).<br>" +
      "<b>" + fmt0(events) + "</b> eventos no ranking e <b>" + fmt0(samples) + "</b> séries amostradas.<br>" +
      "Gerado em " + esc((P.meta.gerado_em || "").slice(0, 10)) + ".";
  }

  function updateTopNav() {
    $$(".nav [data-tab]").forEach((b) => {
      const on = state.tab === "overview" && state.homePage === "home";
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function themeConfig() {
    const cosTabs = [
      { id: "overview", label: "Cruzamento com o Uso e Cobertura C11" },
      { id: "crosstex", label: "Cruzamento com a Textura C04" },
      { id: "pixels", label: "Análise por pixel" },
      { id: "training", label: "Amostras de Treinamento" },
    ];
    if (state.tab === "pixels" || state.tab === "training" || state.tab === "crosstex") {
      return { kicker: "Módulo COS", title: "Estoque de Carbono Orgânico do Solo", active: state.tab, tabs: cosTabs };
    }
    if (state.tab === "overview" && state.homePage === "cos") {
      return { kicker: "Módulo COS", title: "Estoque de Carbono Orgânico do Solo", active: "overview", tabs: cosTabs };
    }
    if (state.tab === "overview" && state.homePage === "texture") {
      return {
        kicker: "Módulo textura",
        title: "Granulometria",
        active: "overview",
        tabs: [
          { id: "overview", label: "Visão geral" },
          { id: "pixels", label: "Análise por pixel", soon: true },
          { id: "training", label: "Amostras de Treinamento", soon: true },
        ],
      };
    }
    if (state.tab === "overview" && state.homePage === "tools") {
      const active = document.querySelector("#toolsApp .tool-tabs .tab-btn.active");
      return {
        kicker: "Módulo ferramentas",
        title: "Mapas e gráficos",
        active: active ? active.dataset.tooltab : "gen",
        tabs: [
          { id: "gen", label: "Gerador de mapas" },
          { id: "charts", label: "Gráficos gerais" },
        ],
      };
    }
    return null;
  }

  function updateThemeBar() {
    const bar = $("#themeBar");
    const tabsEl = $("#themeBarTabs");
    if (!bar || !tabsEl) return;
    const cfg = themeConfig();
    bar.hidden = !cfg;
    if (!cfg) {
      tabsEl.innerHTML = "";
      return;
    }
    const kicker = $("#themeBarKicker");
    const title = $("#themeBarTitle");
    if (kicker) kicker.textContent = cfg.kicker;
    if (title) title.textContent = cfg.title;
    tabsEl.innerHTML = cfg.tabs.map((t) => {
      const on = t.id === cfg.active;
      return '<button type="button" class="theme-tab' + (on ? " active" : "") + '"' +
        ' data-theme-tab="' + t.id + '" role="tab" aria-selected="' + (on ? "true" : "false") + '"' +
        (t.soon ? ' disabled aria-disabled="true" title="Em preparação"' : "") + ">" +
        t.label + (t.soon ? '<span class="soon">em breve</span>' : "") + "</button>";
    }).join("");
    requestAnimationFrame(centerThemeActive);
  }

  function centerThemeActive() {
    const tabsEl = $("#themeBarTabs");
    if (!tabsEl) return;
    const active = tabsEl.querySelector(".theme-tab.active");
    if (!active || tabsEl.scrollWidth <= tabsEl.clientWidth) return;
    tabsEl.scrollLeft = Math.max(0, active.offsetLeft - (tabsEl.clientWidth - active.offsetWidth) / 2);
  }

  function applyHomeView() {
    const isHome = state.tab === "overview";
    const pages = {
      home: $("#homeLanding"),
      cos: $("#overviewApp"),
      texture: $("#textureApp"),
      tools: $("#toolsApp"),
    };
    const ct = $("#cosTextureApp");
    if (ct) ct.hidden = true;
    Object.keys(pages).forEach((key) => {
      const el = pages[key];
      if (el) el.hidden = !isHome || state.homePage !== key;
    });
    document.body.classList.toggle("tools", isHome && state.homePage === "tools");
    if (isHome && state.homePage === "tools") {
      requestAnimationFrame(() => {
        if (window.TOOLS_APP) window.TOOLS_APP.show();
        updateThemeBar();
      });
    } else if (isHome && state.homePage === "cos") {
      requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    }
    updateTopNav();
    updateThemeBar();
    window.scrollTo(0, 0);
  }

  function switchHomePage(page) {
    const allowed = { home: 1, cos: 1, texture: 1, tools: 1 };
    state.homePage = allowed[page] ? page : "home";
    const px = $("#pixelApp");
    const tr = $("#trainingApp");
    if (state.tab !== "overview") {
      state.tab = "overview";
      if (px) px.hidden = true;
      if (tr) tr.hidden = true;
      document.body.classList.remove("pixels", "training", "crosstex");
    }
    applyHomeView();
    if (state.homePage === "home") {
      history.replaceState(null, "", location.pathname + location.search);
    } else if (location.hash !== "#" + state.homePage) {
      history.replaceState(null, "", "#" + state.homePage);
    }
  }

  function switchTab(tab) {
    state.tab = tab;
    const px = $("#pixelApp");
    const tr = $("#trainingApp");
    if (tab === "overview") {
      if (px) px.hidden = true;
      if (tr) tr.hidden = true;
      document.body.classList.remove("pixels", "training", "crosstex");
      applyHomeView();
      if (state.homePage === "home") {
        if (["#pixels", "#training", "#crosstex", "#tools", "#cos", "#texture"].indexOf(location.hash) >= 0) {
          history.replaceState(null, "", location.pathname + location.search);
        }
      } else if (state.homePage === "cos" && location.hash !== "#cos") {
        history.replaceState(null, "", "#cos");
      } else if (state.homePage === "texture" && location.hash !== "#texture") {
        history.replaceState(null, "", "#texture");
      }
      return;
    }
    if (tab === "pixels" || tab === "training" || tab === "crosstex") state.homePage = "cos";
    ["#homeLanding", "#overviewApp", "#textureApp", "#toolsApp", "#cosTextureApp"].forEach((sel) => {
      const el = $(sel);
      if (el) el.hidden = true;
    });
    const ct = $("#cosTextureApp");
    if (ct) ct.hidden = tab !== "crosstex";
    if (px) px.hidden = tab !== "pixels";
    if (tr) tr.hidden = tab !== "training";
    document.body.classList.toggle("pixels", tab === "pixels");
    document.body.classList.toggle("training", tab === "training");
    document.body.classList.toggle("crosstex", tab === "crosstex");
    document.body.classList.remove("tools");
    updateTopNav();
    updateThemeBar();
    window.scrollTo(0, 0);
    if (tab === "pixels") {
      if (location.hash !== "#pixels") history.replaceState(null, "", "#pixels");
      requestAnimationFrame(() => {
        showGuide(state.guide);
      });
    } else if (tab === "training") {
      if (location.hash !== "#training") history.replaceState(null, "", "#training");
      requestAnimationFrame(() => {
        if (window.TRAINING_APP) window.TRAINING_APP.show();
      });
    } else if (tab === "crosstex") {
      if (location.hash !== "#crosstex") history.replaceState(null, "", "#crosstex");
      requestAnimationFrame(() => {
        if (window.COS_TEXTURE_APP) window.COS_TEXTURE_APP.show();
      });
    }
  }

  function switchThemeTab(tab) {
    const cfg = themeConfig();
    if (!cfg) return;
    const item = cfg.tabs.find((t) => t.id === tab);
    if (!item || item.soon) return;
    if (state.homePage === "tools") {
      if (window.TOOLS_APP && window.TOOLS_APP.showView) {
        window.TOOLS_APP.showView(tab);
        updateThemeBar();
      }
      return;
    }
    if (state.homePage === "texture" && tab !== "overview") return;
    state.homePage = state.homePage === "texture" ? "texture" : "cos";
    switchTab(tab);
  }

  function init() {
    const themeTabs = $("#themeBarTabs");
    if (themeTabs) {
      themeTabs.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-theme-tab]");
        if (!btn || btn.disabled) return;
        switchThemeTab(btn.dataset.themeTab);
      });
    }
    if (!P) {
      const note = $("#pxSampleInfo");
      if (note) note.textContent = "pixel_data.js não encontrado. Rode scripts/pixel_amostra.py.";
      $$(".nav .tab-btn").forEach((b) => b.addEventListener("click", () => {
        if (b.dataset.tab === "overview") switchHomePage("home");
        else switchTab(b.dataset.tab);
      }));
      $$("[data-homepage]").forEach((b) => b.addEventListener("click", () => switchHomePage(b.dataset.homepage)));
      return;
    }
    buildSelects();
    buildPickerControls();
    buildMapBiomasControls();
    updateSampleInfo();

    $$(".nav .tab-btn").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.tab === "overview") switchHomePage("home");
      else switchTab(b.dataset.tab);
    }));
    $$("[data-homepage]").forEach((b) => b.addEventListener("click", () => switchHomePage(b.dataset.homepage)));
    $$(".guide-list button").forEach((b) => b.addEventListener("click", () => showGuide(b.dataset.guide)));

    const ufSel = $("#pxUf");
    if (ufSel)
      ufSel.addEventListener("change", (e) => {
        state.uf = e.target.value;
        state.eventLimit = 100;
        state.eventYear = null;
        syncDiagFilters();
        if (state.tab === "pixels") showGuide(state.guide);
      });
    const diagUf = $("#pxDiagUf");
    if (diagUf)
      diagUf.addEventListener("change", (e) => {
        state.uf = e.target.value;
        syncDiagFilters();
        if (state.guide === "diagnostico") {
          renderHeat();
          renderClass();
          renderAnnual();
          renderYearsTable();
        }
      });
    const clSel = $("#pxClasse");
    if (clSel)
      clSel.addEventListener("change", (e) => {
        state.classe = e.target.value;
        if (state.guide === "diagnostico") {
          renderHeat();
          renderClass();
          renderAnnual();
          renderYearsTable();
        }
      });
    const lim = $("#pxLimiar");
    if (lim)
      lim.addEventListener("change", (e) => {
        state.limiar = Number(e.target.value);
        state.eventLimit = 100;
        state.eventYear = null;
        if (state.guide === "eventos") {
          renderEventsBar();
          renderEventsTable();
        }
        renderPicker();
        renderPoints();
      });
    const diagLim = $("#pxDiagLimiar");
    if (diagLim)
      diagLim.addEventListener("change", (e) => {
        state.diagLimiar = Number(e.target.value);
        renderHeat();
        renderAnnual();
        renderYearsTable();
      });
    const heatDim = $("#pxHeatDim");
    if (heatDim)
      heatDim.addEventListener("change", (e) => {
        state.heatDim = e.target.value;
        renderHeat();
        updateScopeBadge();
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
        state.eventLimit = 100;
        state.eventYear = null;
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
    const evTable = $("#pxEventsTable");
    if (evTable)
      evTable.addEventListener("click", (e) => {
        const tr = e.target.closest("tr[data-index]");
        if (!tr) return;
        const item = lastFilteredEvents[Number(tr.dataset.index)];
        if (item) openEvent(item);
      });
    const evMore = $("#pxEventsMore");
    if (evMore)
      evMore.addEventListener("click", () => {
        state.eventLimit += 200;
        renderEventsTable();
      });
    const evAll = $("#pxEventsAll");
    if (evAll)
      evAll.addEventListener("click", () => {
        state.eventLimit = Math.max(1, lastFilteredEvents.length || filteredEvents().length);
        renderEventsTable();
      });

    const round = $("#pxRound");
    if (round) {
      round.checked = !!state.round;
      round.addEventListener("change", (e) => {
        state.round = e.target.checked;
        updateSampleInfo();
        renderGuide(state.guide);
        renderPicker();
        renderPoints();
      });
    }

    const expandBtn = $("#expandBtn");
    if (expandBtn)
      expandBtn.addEventListener("click", (ev) => {
        if (state.tab !== "pixels") return;
        ev.preventDefault();
        const q = new URLSearchParams({ aba: "pixels", guia: state.guide });
        const base = location.href.split("#")[0].split("?")[0];
        window.open(base + "?" + q.toString(), "_blank", "noopener");
      });

    window.addEventListener("resize", resizeAll);
    window.addEventListener("resize", centerThemeActive);
    new MutationObserver(() => {
      if (state.tab === "pixels") {
        renderGuide(state.guide);
        setTimeout(resizeAll, 30);
      }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const urlParams = new URLSearchParams(location.search);
    const requestedAba = urlParams.get("aba");
    if (requestedAba === "pixels") {
      const g = urlParams.get("guia");
      if (g && GUIDE_ID[g]) state.guide = g;
    }
    if (requestedAba === "pixels" || location.hash === "#pixels") {
      state.homePage = "cos";
      switchTab("pixels");
    } else if (requestedAba === "training" || location.hash === "#training") {
      state.homePage = "cos";
      switchTab("training");
    } else if (requestedAba === "crosstex" || location.hash === "#crosstex") {
      state.homePage = "cos";
      switchTab("crosstex");
    } else if (location.hash === "#cos" || location.hash === "#texture" || location.hash === "#tools" || requestedAba === "tools") {
      state.homePage = location.hash === "#texture" ? "texture"
        : location.hash === "#cos" ? "cos" : "tools";
      switchTab("overview");
    } else {
      state.homePage = "home";
      switchTab("overview");
    }
  }

  init();
})();
