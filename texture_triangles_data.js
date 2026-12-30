(function () {
  const X = 50, Y = 392, L = 420, H = L * Math.sqrt(3) / 2;
  // (argila %, areia %) -> x, y
  const P = (c, s) => [X + L * (100 - s - c / 2) / 100, Y - H * c / 100];
  const n = v => +v.toFixed(2);
  const INK = '#2b2420', WHITE = '#ffffff', AXIS = '#3b3630', TICK = '#6b6e72';

  // Vértices em "argila,areia"
  const MA = '100,0 60,40 60,0', AR = '60,0 60,40 35,65 35,0', SI = '35,0 35,15 0,15 0,0';
  const FAA = '35,65 35,45 27,45 20,52 20,80';
  const MAR = '20,80 20,52 0,50 0,70 15,85';            // média-arenosa (subgrupo), sem perna
  const FAR = '20,80 20,52 4,52 4,46 0,50 0,70 15,85';  // franco arenosa (classe), perna de 4%
  const AF = '15,85 0,70 0,85 10,90', AA = '10,90 0,85 0,100';

  // [data-tex, id, cor, polígono, linhas do rótulo, x, y, opções]
  // opções: c = cor do texto, s = tamanho, r = rotação, call = ponto da linha de chamada
  const T = {
    group: ['Grupo textural', [
      ['very_clayey', 2, '#A83800', MA, ['Muito', 'argilosa'], 260, 128, { c: WHITE }],
      ['clayey', 3, '#AA8686', AR, ['Argilosa'], 260, 220, {}],
      ['medium', 6, '#D7C5A5', '35,15 35,65 15,85 0,70 0,15', ['Média'], 245, 330, {}],
      ['silty', 4, '#298289', SI, ['Siltosa'], 402, 334, { c: WHITE }],
      ['sandy', 5, '#FFFE73', '15,85 0,70 0,100', ['Arenosa'], 100, 379, {}]
    ]],
    subgroup: ['Subgrupo textural', [
      ['very_clayey', 2, '#A83800', MA, ['Muito', 'argilosa'], 260, 128, { c: WHITE }],
      ['clay', 3, '#AA8686', AR, ['Argilosa'], 260, 220, {}],
      ['medium_clayey', 4, '#F4A582', FAA, ['Média-', 'argilosa'], 160, 291, {}],
      ['medium_silty', 6, '#D7C5A5', '35,45 35,15 0,15 0,50 20,52 27,45', ['Média-siltosa'], 308, 332, {}],
      ['silty', 5, '#298289', SI, ['Siltosa'], 402, 334, { c: WHITE }],
      ['medium_sandy', 8, '#F8D488', MAR, ['Média-arenosa'], 172, 347, {}],               // MapBiomas col. 3: id 7
      ['sandy_medium', 7, '#E4B074', AF, ['Arenosa-média'], 109, 368.5, { r: 34, s: 9 }], // MapBiomas col. 3: id 8
      ['sandy', 9, '#FFFE73', AA, ['Muito', 'arenosa'], 40, 383, { call: [68, 383] }]
    ]],
    class: ['Classe textural', [
      ['tex-a83800', 2, '#A83800', MA, ['Muito', 'argilosa'], 260, 128, { c: WHITE }],
      ['tex-aa8686', 3, '#AA8686', '60,40 55,45 40,45 40,20 60,0', ['Argila'], 254, 212, {}],
      ['tex-3481a7', 4, '#3481A7', '60,0 40,20 40,0', ['Argilo', 'siltosa'], 344, 226, { c: WHITE }],
      ['tex-c994c7', 7, '#C994C7', '55,45 35,65 35,45', ['Argilo', 'arenosa'], 165.5, 241, {}],
      ['tex-e9a9a9', 5, '#E9A9A9', '40,45 40,20 27,20 27,45', ['Franco', 'argilosa'], 263, 270, {}],
      ['tex-80b1d3', 6, '#80B1D3', '40,20 40,0 27,0 27,20', ['Franco argilo', 'siltosa'], 355, 271, { s: 9.5 }],
      ['tex-f4a582', 8, '#F4A582', FAA, ['Franco argilo', 'arenosa'], 160, 291, {}],
      ['tex-d7c5a5', 9, '#D7C5A5', '27,45 27,23 4,46 4,52 20,52', ['Franca'], 258, 332, {}],
      ['tex-abba7c', 13, '#ABBA7C', '27,23 27,0 15,0 15,5 0,20 0,50', ['Franco', 'siltosa'], 346, 343, {}],
      ['tex-298289', 14, '#298289', '15,0 15,5 0,20 0,0', ['Silte'], 428, 371, { c: WHITE }],
      ['tex-f8d488', 10, '#F8D488', FAR, ['Franco', 'arenosa'], 172, 347, {}],
      ['tex-e4b074', 12, '#E4B074', AF, ['Areia franca'], 109, 368.5, { r: 34, s: 9.5 }],
      ['tex-fffe73', 11, '#FFFE73', AA, ['Areia'], 78, 382, { s: 9.5 }]
    ]]
  };

  const text = (x, y, s, w, fill, anchor, body, extra = '') =>
    `<text x="${n(x)}" y="${n(y)}" font-size="${s}" font-weight="${w}" fill="${fill}" text-anchor="${anchor}" ${extra}>${body}</text>`;
  const line = (a, b, stroke, w) =>
    `<path d="M${a.map(n)}L${b.map(n)}" stroke="${stroke}" stroke-width="${w}"/>`;

  function region(kind, [tex, id, fill, poly]) {
    const d = 'M' + poly.split(' ').map(q => P(...q.split(',').map(Number)).map(n).join(' ')).join('L') + 'Z';
    const attr = kind === 'class' ? `data-class-id="${id}"` : `data-id="${id}"`;
    return `<path d="${d}" fill="${fill}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round" data-tex="${tex}" ${attr}/>`;
  }

  function label([, , , , lines, x, y, o]) {
    const s = o.s || 10.5, lh = s * 1.15, y0 = y - (lines.length - 1) * lh / 2 + s * .35;
    const rot = o.r ? `transform="rotate(${o.r} ${x} ${y})"` : '';
    const body = lines.map((t, i) =>
      text(x, y0 + i * lh, s, 600, o.c || INK, o.call ? 'end' : 'middle', t, rot)).join('');
    if (!o.call) return body;
    return body + line([x + 4, y], o.call, AXIS, .8) +
      `<circle cx="${o.call[0]}" cy="${o.call[1]}" r="1.8" fill="${AXIS}"/>`;
  }

  function frame() {
    let grid = '', ticks = '';
    for (let v = 10; v < 100; v += 10) {
      grid += line(P(v, 0), P(v, 100 - v), '#fff', .7) +
        line(P(0, v), P(100 - v, v), '#fff', .7) +
        line(P(0, 100 - v), P(100 - v, 0), '#fff', .7);
      const a = P(v, 100 - v), b = P(0, v), c = P(100 - v, 0); // argila, areia, silte
      ticks += line(a, [a[0] - 6, a[1]], TICK, .8) + text(a[0] - 10, a[1] + 3.5, 10, 500, TICK, 'end', v);
      ticks += line(b, [b[0] + 3, b[1] + 5.2], TICK, .8) + text(b[0] + 8, b[1] + 17, 10, 500, TICK, 'middle', v);
      ticks += line(c, [c[0] + 3, c[1] - 5.2], TICK, .8) + text(c[0] + 6, c[1] - 8, 10, 500, TICK, 'start', v);
    }
    const title = (x, y, r, t) =>
      text(x, y, 12.5, 600, AXIS, 'middle', t, `transform="rotate(${r} ${x} ${y})"`);
    return [
      `<g opacity=".3" pointer-events="none">${grid}</g>`,
      ticks + title(117, 190, -60, 'Argila (%) →') + title(403, 190, 60, 'Silte (%) →') + title(260, 438, 0, '← Areia (%)')
    ];
  }

  const [grid, axes] = frame();
  window.TEXTURE_TRIANGLES = Object.fromEntries(Object.entries(T).map(([k, [name, rs]]) => [k,
    `<svg viewBox="-6 12 510 442" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${name}" font-family="Montserrat, Arial, sans-serif">` +
    rs.map(r => region(k, r)).join('') + grid +
    `<g pointer-events="none">${rs.map(label).join('')}${axes}</g></svg>`]));
})();
