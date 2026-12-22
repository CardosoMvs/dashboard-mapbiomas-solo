/* Figura: distribuição espacial dos pontos de treinamento no Brasil. */
(() => {
  "use strict";

  const MAP_FILL = "#EEECE1";
  const POINT_COLOR = "#A8080D";
  const PAD = 26;
  let canvas = null;
  let ctx = null;
  let cssSize = 0;
  let dpr = 1;

  const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * (180 / Math.PI);
  const BR = { w: -74.25, s: -34.0, e: -34.55, n: 5.55 };

  function polygons(geom) {
    if (!geom) return [];
    if (geom.type === "Polygon") return [geom.coordinates];
    if (geom.type === "MultiPolygon") return geom.coordinates;
    return [];
  }

  function pathGeometry(c, geom, toXY) {
    const polys = polygons(geom);
    c.beginPath();
    polys.forEach((poly) => {
      poly.forEach((ring) => {
        ring.forEach((pt, i) => {
          const q = toXY(pt[0], pt[1]);
          if (i === 0) c.moveTo(q[0], q[1]);
          else c.lineTo(q[0], q[1]);
        });
        c.closePath();
      });
    });
  }

  const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const invMerc = (y) => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * (180 / Math.PI);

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

  function drawScaleNorth(c, size, scale) {
    const W = (BR.e - BR.w) * scale;
    const pad = Math.round(size * 0.035);
    const fs = Math.max(10, Math.round(size / 80));
    const lineW = Math.max(1.4, size / 600);
    const x = pad;
    const y = size - Math.round(fs * 1.4);
    const scaleLat = invMerc((merc(BR.n) + merc(BR.s)) / 2);
    const mPerPx =
      (6378137 * ((BR.e - BR.w) * Math.PI / 180) * Math.cos((scaleLat * Math.PI) / 180)) / W;
    const dist = niceDistance(W * 0.12 * mPerPx);
    const barW = Math.max(30, dist / mPerPx);

    c.save();
    c.font = "600 " + fs + "px system-ui, sans-serif";
    c.textBaseline = "alphabetic";
    const rightLabel = distLabel(dist);
    const r = Math.max(11, Math.round(size / 42));
    const cx = x + barW - c.measureText(rightLabel).width / 2;
    const cy = y - Math.round(fs * 2.6) - r;

    c.strokeStyle = "#4a4a4a";
    c.fillStyle = "#2f2f2f";
    c.lineWidth = lineW;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + barW, y);
    c.moveTo(x, y);
    c.lineTo(x, y + Math.round(fs * 0.55));
    c.moveTo(x + barW, y);
    c.lineTo(x + barW, y + Math.round(fs * 0.55));
    c.stroke();

    c.textAlign = "left";
    c.fillText("0", x, y - Math.round(fs * 0.85));
    c.textAlign = "right";
    c.fillText(rightLabel, x + barW, y - Math.round(fs * 0.85));

    c.strokeStyle = "#5c5c5c";
    c.lineWidth = Math.max(1.2, size / 550);
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();

    c.strokeStyle = "#2f2f2f";
    c.lineWidth = Math.max(2, size / 360);
    c.beginPath();
    c.moveTo(cx, cy + r * 0.5);
    c.lineTo(cx, cy - r * 0.72);
    c.stroke();
    c.restore();
  }

  function draw() {
    const box = document.getElementById("trainingMapFigure");
    const geo = window.TRAINING_MAP_GEO;
    const data = window.TRAINING_DATA;
    if (!box) return;
    if (!geo || !geo.brazil || !data || !Array.isArray(data.pontos)) {
      box.innerHTML = '<div class="tr-empty">Pontos de treinamento indisponíveis.</div>';
      return;
    }
    const avail = Math.max(300, Math.floor(box.clientWidth - 8));
    const size = Math.min(760, avail);
    if (size < 280) return;
    dpr = 2;
    if (!canvas || !box.contains(canvas)) {
      box.innerHTML = "";
      canvas = document.createElement("canvas");
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "Mapa dos pontos de treinamento no Brasil");
      box.appendChild(canvas);
    }
    cssSize = size;
    canvas.style.width = size + "px";
    canvas.style.height = size + "px";
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);

    const minX = BR.w;
    const maxX = BR.e;
    const minY = mercY(BR.s);
    const maxY = mercY(BR.n);
    const inner = size - PAD * 2;
    const scale = Math.min(inner / (maxX - minX), inner / (maxY - minY));
    const ox = (size - (maxX - minX) * scale) / 2;
    const oy = (size - (maxY - minY) * scale) / 2;
    const toXY = (lon, lat) => [ox + (lon - minX) * scale, oy + (maxY - mercY(lat)) * scale];

    // Fundo do território.
    pathGeometry(ctx, geo.brazil, toXY);
    ctx.fillStyle = MAP_FILL;
    ctx.fill("evenodd");

    // Limites estaduais (opcional).
    const cbStates = document.getElementById("trainMapStates");
    if (geo.states && cbStates && cbStates.checked && Array.isArray(geo.states.features)) {
      ctx.save();
      ctx.strokeStyle = "rgba(0,0,0,0.36)";
      ctx.lineWidth = 0.55;
      geo.states.features.forEach((f) => {
        pathGeometry(ctx, f.geometry, toXY);
        ctx.stroke();
      });
      ctx.restore();
    }

    // Limites dos biomas.
    const cbBiomes = document.getElementById("trainMapBiomes");
    if (geo.biomes && (!cbBiomes || cbBiomes.checked) && Array.isArray(geo.biomes.features)) {
      ctx.save();
      ctx.strokeStyle = "rgba(0,0,0,0.62)";
      ctx.lineWidth = 0.9;
      geo.biomes.features.forEach((f) => {
        pathGeometry(ctx, f.geometry, toXY);
        ctx.stroke();
      });
      ctx.restore();
    }

    // Pontos de treinamento: bolinhas abertas, recortadas pelo território.
    const pts = data.pontos;
    const r = size >= 640 ? 1.55 : size >= 520 ? 1.35 : 1.15;
    ctx.save();
    pathGeometry(ctx, geo.brazil, toXY);
    ctx.clip("evenodd");
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.lat == null || p.lon == null) continue;
      const q = toXY(p.lon, p.lat);
      ctx.moveTo(q[0] + r, q[1]);
      ctx.arc(q[0], q[1], r, 0, Math.PI * 2);
    }
    ctx.strokeStyle = POINT_COLOR;
    ctx.lineWidth = size >= 640 ? 0.9 : 0.8;
    ctx.globalAlpha = 0.82;
    ctx.stroke();
    ctx.restore();

    // Contorno do Brasil por cima.
    pathGeometry(ctx, geo.brazil, toXY);
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1.15;
    ctx.stroke();

    drawScaleNorth(ctx, size, scale);
  }

  function render() {
    const box = document.getElementById("trainingMapFigure");
    if (!box || box.offsetParent === null) return;
    clearTimeout(render._t);
    render._t = setTimeout(draw, 30);
  }

  function exportPng() {
    if (!canvas) draw();
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "pontos-treinamento.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  }

  window.TRAINING_MAP = { render, draw };

  function bind() {
    const btn = document.getElementById("trainingMapPng");
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.addEventListener("click", exportPng);
    }
    ["trainMapBiomes", "trainMapStates"].forEach((id) => {
      const cb = document.getElementById(id);
      if (cb && !cb.dataset.bound) {
        cb.dataset.bound = "1";
        cb.addEventListener("change", draw);
      }
    });
    render();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind);
  } else {
    bind();
  }
  window.addEventListener("resize", render);
})();
