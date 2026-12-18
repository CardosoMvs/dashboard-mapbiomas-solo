/*
 * MAPBIOMAS SOLO — VISUALIZADOR COMPLETO DE PONTO (C4)
 *
 * Salvo em: users/cardosomvs/dashboard-mapbiomas-solo:link
 * Abra com:
 * https://code.earthengine.google.com/?scriptPath=users/cardosomvs/dashboard-mapbiomas-solo:link#lon=-48.5;lat=-27.5;zoom=15;ano=2025
 *
 * O que mostra:
 *  - C4 carbono (asset final da Coleção 4), Col3 e LULC C11;
 *  - todas as covariáveis C4b estáticas e dinâmicas no ponto (Console);
 *  - série temporal de carbono C4/Col3 e de LULC no ponto;
 *  - botão para exportar um CSV completo do ponto.
 */

var DEFAULTS = { lon: -47.9, lat: -15.8, zoom: 14, ano: 2025 };
var lon = Number(ui.url.get('lon', DEFAULTS.lon));
var lat = Number(ui.url.get('lat', DEFAULTS.lat));
var zoom = Number(ui.url.get('zoom', DEFAULTS.zoom));
var ano = Math.max(1985, Math.min(2025, Number(ui.url.get('ano', DEFAULTS.ano))));

var C4_ASSET =
  'projects/mapbiomas-public/assets/brazil/soil/collection4/' +
  'mapbiomas_brazil_collection4_soil_carbon_v1';

var point = ee.Geometry.Point([lon, lat]);

Map.setOptions('HYBRID');
Map.setCenter(lon, lat, zoom);

var markerLayer = ui.Map.Layer(point, { color: 'red' }, 'Ponto');
Map.layers().add(markerLayer);

// ---------------------------------------------------------------------------
// FONTES
// ---------------------------------------------------------------------------
var covModule = require(
  'users/taciaraz/mapbiomas_solo:collection4/carbon/0_covariate_source'
);
var staticImg = covModule.static_covariates();
var dynamicCol = covModule.dynamic_covariates();
var dynImg = dynamicCol.filter(ee.Filter.eq('year', ano)).first();

var c4 = ee.Image(C4_ASSET);
var col3 = ee.Image(
  'projects/mapbiomas-public/assets/brazil/soil/collection3/' +
  'mapbiomas_brazil_collection3_soil_carbon_v1'
);
var lulc = ee.Image(
  'projects/mapbiomas-public/assets/brazil/lulc/collection11/' +
  'mapbiomas_brazil_collection11_coverage_v3'
);

var stockPalette = require(
  'users/wallacesilva/mapbiomas-solos:COLECAO_01/tools/module_palettes.js'
).get('stock_cos');

// ---------------------------------------------------------------------------
// PAINEL DE RESUMO
// ---------------------------------------------------------------------------
var panel = ui.Panel({
  style: {
    position: 'bottom-left',
    width: '430px',
    maxHeight: '560px',
    padding: '10px',
    backgroundColor: 'rgba(255,255,255,0.95)',
  },
});
var title = ui.Label('Ponto — C4 e covariáveis C4b', {
  fontWeight: 'bold',
  fontSize: '14px',
  margin: '0 0 4px 0',
});
var coords = ui.Label('');
var summary = ui.Label('Carregando…', {
  fontSize: '11px',
  whiteSpace: 'pre',
});
var hint = ui.Label(
  'Altere lon/lat/ano na URL ou clique no mapa. ' +
  'O Console mostra todas as covariáveis; o botão exporta o CSV completo.',
  { fontSize: '10px', color: '#555555' }
);
var exportBtn = ui.Button('Exportar CSV completo do ponto', function () {
  exportPointCsv();
});
panel.add(title);
panel.add(coords);
panel.add(summary);
panel.add(hint);
panel.add(exportBtn);
Map.add(panel);

// ---------------------------------------------------------------------------
// PAINEL DE GRÁFICOS
// ---------------------------------------------------------------------------
var chartPanel = ui.Panel({
  style: {
    position: 'bottom-right',
    width: '440px',
    maxHeight: '520px',
    padding: '8px',
    backgroundColor: 'rgba(255,255,255,0.95)',
  },
});
Map.add(chartPanel);

// ---------------------------------------------------------------------------
// FUNÇÕES
// ---------------------------------------------------------------------------
function fmt(v) {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') {
    if (!isFinite(v)) return '—';
    return Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(3);
  }
  return String(v);
}

function sampleBands(img, bands) {
  if (!bands.length) return {};
  var fc = ee.FeatureCollection([ee.Feature(point)]);
  var f = img.select(bands).reduceRegions({
    collection: fc,
    reducer: ee.Reducer.first(),
    scale: 30,
    tileScale: 8,
  }).first();
  return f.toDictionary().getInfo();
}

function sampleBand(img, band) {
  var fc = ee.FeatureCollection([ee.Feature(point)]);
  return img.select(band).reduceRegions({
    collection: fc,
    reducer: ee.Reducer.first(),
    scale: 30,
    tileScale: 4,
  }).first().get(band).getInfo();
}

function buildAnnual() {
  var years = [];
  for (var y = 1985; y <= 2025; y++) { years.push(y); }
  return ee.ImageCollection(years.map(function (y) {
    var c4b = c4.select('carbon_' + y).rename('C4');
    var col3b = y <= 2024
      ? col3.select('carbon_' + y).rename('Col3')
      : ee.Image.constant(0).rename('Col3').updateMask(ee.Image(0));
    var lulcb = lulc.select('classification_' + y).rename('LULC');
    return ee.Image.cat([c4b, col3b, lulcb])
      .set('year', y)
      .set('system:time_start', ee.Date.fromYMD(y, 1, 1).millis());
  }));
}

function updateCharts() {
  chartPanel.clear();
  var annual = buildAnnual();
  var carbonChart = ui.Chart.image.series({
    imageCollection: annual.select(['C4', 'Col3']),
    region: point,
    reducer: ee.Reducer.first(),
    scale: 30,
    xProperty: 'system:time_start',
  }).setOptions({
    title: 'Carbono no solo no ponto (t/ha)',
    hAxis: { title: 'Ano', format: 'yyyy' },
    vAxis: { title: 't/ha' },
    lineWidth: 2,
    pointSize: 2,
    height: 190,
    legend: { position: 'bottom' },
  });
  var lulcChart = ui.Chart.image.series({
    imageCollection: annual.select(['LULC']),
    region: point,
    reducer: ee.Reducer.first(),
    scale: 30,
    xProperty: 'system:time_start',
  }).setOptions({
    title: 'Uso e cobertura (classe MapBiomas)',
    hAxis: { title: 'Ano', format: 'yyyy' },
    vAxis: { title: 'classe' },
    lineWidth: 1.5,
    pointSize: 2,
    height: 150,
    legend: { position: 'none' },
  });
  chartPanel.add(carbonChart);
  chartPanel.add(lulcChart);
}

function exportPointCsv() {
  var c4Band = 'carbon_' + ano;
  var col3Year = Math.min(ano, 2024);
  var allImg = staticImg
    .addBands(dynImg)
    .addBands(c4.select(c4Band).rename('C4_' + ano))
    .addBands(col3.select('carbon_' + col3Year).rename('Col3_' + col3Year))
    .addBands(lulc.select('classification_' + ano).rename('LULC_' + ano));
  var feature = allImg.reduceRegions({
    collection: ee.FeatureCollection([ee.Feature(point)]),
    reducer: ee.Reducer.first(),
    scale: 30,
    tileScale: 8,
  }).first();
  var tag = String(lon).replace('-', 'm').replace('.', '_') + '_' +
            String(lat).replace('-', 'm').replace('.', '_');
  Export.table.toDrive({
    collection: ee.FeatureCollection([feature]),
    description: 'ponto_c4b_' + tag,
    folder: 'mapbiomas_solo',
    fileNamePrefix: 'ponto_c4b_' + tag,
    fileFormat: 'CSV',
  });
  print('Exportação agendada: ponto_c4b_' + tag + ' (pasta mapbiomas_solo)');
}

function updatePoint(lonNow, latNow) {
  lon = lonNow;
  lat = latNow;
  point = ee.Geometry.Point([lon, lat]);
  Map.layers().set(0, ui.Map.Layer(point, { color: 'red' }, 'Ponto'));

  var staticAll = staticImg.bandNames().getInfo();
  var dynAll = dynImg.bandNames().getInfo();
  var s = sampleBands(staticImg, staticAll);
  var d = sampleBands(dynImg, dynAll);
  var c4Val = sampleBand(c4, 'carbon_' + ano);
  var col3Year = Math.min(ano, 2024);
  var col3Val = sampleBand(col3, 'carbon_' + col3Year);
  var lulcVal = sampleBand(lulc, 'classification_' + ano);

  coords.setValue('Lon ' + lon.toFixed(6) + ' · Lat ' + lat.toFixed(6) + ' · Ano ' + ano);

  var lines = [];
  lines.push('C4 carbono ' + ano + ': ' + fmt(c4Val) + ' t/ha');
  lines.push('Col3 carbono ' + col3Year + ': ' + fmt(col3Val) + ' t/ha');
  lines.push('LULC ' + ano + ': ' + fmt(lulcVal));
  lines.push('');
  lines.push('Amostras-chave C4b');
  ['clay_000_030cm', 'sand_000_030cm', 'silt_000_030cm',
   'elevation', 'slope', 'cti', 'spi', 'Blacksoil_Prob_Corrigida',
   'mb_ndvi_median_decay', 'mb_evi2_median_decay',
   'vegNatural', 'pastagem', 'agropecuaria', 'areia'
  ].forEach(function (b) {
    if (Object.prototype.hasOwnProperty.call(s, b)) lines.push('  ' + b + ': ' + fmt(s[b]));
    else if (Object.prototype.hasOwnProperty.call(d, b)) lines.push('  ' + b + ': ' + fmt(d[b]));
  });
  summary.setValue(lines.join('\n'));

  print('PONTO', lon, lat, 'ANO', ano);
  print('C4b covariáveis estáticas (todas)', s);
  print('C4b covariáveis dinâmicas (todas, ' + ano + ')', d);
  print('C4/Col3/LULC', { C4: c4Val, Col3: col3Val, LULC: lulcVal });

  ui.url.set({
    lon: lon.toFixed(6),
    lat: lat.toFixed(6),
    zoom: Map.getZoom(),
    ano: ano,
  });

  updateCharts();
}

// ---------------------------------------------------------------------------
// CAMADAS
// ---------------------------------------------------------------------------
Map.addLayer(
  c4.select('carbon_' + ano),
  { min: 0, max: 100, palette: stockPalette },
  'C4 carbono ' + ano, true
);
Map.addLayer(
  col3.select('carbon_' + Math.min(ano, 2024)),
  { min: 0, max: 100, palette: stockPalette },
  'Col3 ' + Math.min(ano, 2024), false
);
Map.addLayer(
  staticImg.select('elevation'),
  { min: 0, max: 2000, palette: ['#ffffe5', '#004529'] },
  'Elevação', false
);
Map.addLayer(
  staticImg.select('clay_000_030cm'),
  { min: 0, max: 60, palette: ['#fff7bc', '#662506'] },
  'Argila 0–30 cm', false
);
Map.addLayer(
  staticImg.select('sand_000_030cm'),
  { min: 0, max: 100, palette: ['#fff7bc', '#662506'] },
  'Areia 0–30 cm', false
);

// ---------------------------------------------------------------------------
// INTERAÇÃO
// ---------------------------------------------------------------------------
Map.onClick(function (coordsNow) {
  updatePoint(coordsNow.lon, coordsNow.lat);
});

updatePoint(lon, lat);
