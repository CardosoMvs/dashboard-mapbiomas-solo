/* Adiciona "Editar Gráfico" a todos os gráficos ECharts do dashboard.
   Os gráficos da pré-seleção de treinamento já têm botão próprio e são ignorados. */
(() => {
  "use strict";
  if (!window.echarts) return;

  const state = {
    theme: null,
  };

  function theme() {
    if (state.theme) return state.theme;
    const c = getComputedStyle(document.documentElement);
    const get = (k, fb) => c.getPropertyValue(k).trim() || fb;
    state.theme = {
      surface: get("--surface", "#ffffff"),
      panel: get("--surface-2", "#f7f4f1"),
      border: get("--border", "#e2ddd8"),
      text: get("--text", "#191919"),
      text2: get("--text-2", "#5f6b76"),
      grid: get("--grid", "#e6eaee"),
      brown: get("--ui-brown", "#8c3b1e"),
    };
    return state.theme;
  }

  function slug(s) {
    return String(s || "grafico")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "grafico";
  }

  function safeOption(inst) {
    const raw = inst.getOption();
    const pick = {};
    ["color", "textStyle", "title", "legend", "grid", "xAxis", "yAxis", "visualMap", "series", "dataset", "graphic", "tooltip"]
      .forEach((k) => { if (raw[k] != null) pick[k] = raw[k]; });
    try {
      return JSON.parse(JSON.stringify(pick, (k, v) => (typeof v === "function" ? undefined : v)));
    } catch (e) {
      return null;
    }
  }

  function openEditor(el) {
    const inst = echarts.getInstanceByDom(el);
    if (!inst) return;
    const option = safeOption(inst);
    if (!option) {
      window.alert("Não foi possível preparar este gráfico para edição.");
      return;
    }
    const card = el.closest("section.card") || el.parentElement;
    const title = (card && card.querySelector("h2") ? card.querySelector("h2").textContent : "") ||
      ("Gráfico " + (el.id || ""));
    const sub = (card && card.querySelector(".card-head p") ? card.querySelector(".card-head p").textContent : "") || "";
    const exportWidth = Number(el.dataset.exportWidth) || 0;
    const exportHeight = Number(el.dataset.exportHeight) || 0;
    const payload = {
      mode: "generic",
      title: title.trim(),
      subtitle: sub.trim(),
      option,
      chartType: option.series && option.series[0] ? option.series[0].type : "bar",
      fileBase: "grafico-" + slug(title),
      width: exportWidth || Math.round(el.clientWidth || 0),
      height: exportHeight || Math.round(el.clientHeight || 0),
      exportWidth,
      exportHeight,
      theme: theme(),
    };
    let enc;
    try {
      enc = encodeURIComponent(JSON.stringify(payload));
    } catch (e) {
      window.alert("Este gráfico é grande demais para abrir no editor.");
      return;
    }
    if (enc.length > 1600000) {
      window.alert("Este gráfico tem muitos dados para o editor. Tente novamente após filtrar.");
      return;
    }
    const url = new URL("chart_editor_generic.html", location.href).href + "#g=" + enc;
    const win = window.open(url, "_blank");
    if (!win) window.alert("O navegador bloqueou a nova aba. Permita pop-ups para este site.");
  }

  function scan() {
    document.querySelectorAll(".chart, .chart-box, .tr-series, .tr-texture").forEach((el) => {
      if (!el.id) return;
      if (el.id === "map" || el.id === "trMap" || el.classList.contains("map")) return;
      const card = el.closest("section.card");
      // A pré-seleção já tem o botão "Editar Gráfico" com dados estatísticos.
      if (card && card.querySelector("[data-edit]")) return;
      // Já adicionamos o botão no cabeçalho deste card.
      if (card && card.querySelector(".auto-edit-btn")) return;
      const inst = echarts.getInstanceByDom(el);
      if (!inst) return;
      const opt = inst.getOption();
      if (!opt.series || !opt.series.length) return;
      let group = card ? card.querySelector(".tr-export") : null;
      if (!group) {
        group = document.createElement("div");
        group.className = "tr-export";
        group.setAttribute("role", "group");
        group.setAttribute("aria-label", "Editar gráfico");
        const head = card ? card.querySelector(".card-head") : null;
        (head || el).appendChild(group);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tr-export-btn auto-edit-btn";
      btn.textContent = "Editar Gráfico";
      btn.title = "Abrir este gráfico num editor em nova aba";
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openEditor(el);
      });
      group.appendChild(btn);
    });
  }

  setInterval(scan, 900);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(scan, 300));
  } else {
    setTimeout(scan, 300);
  }
})();
