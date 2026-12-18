/*
 * MAPBIOMAS SOLO — VISUALIZADOR DE PONTO (C4b)
 *
 * Como usar:
 * 1. Salve este arquivo em um repositório do Earth Engine Code Editor,
 *    por exemplo: users/cardosomvs/mapbiomas-solo:dashboard-mapbiomas-solo
 * 2. Abra com:
 *    https://code.earthengine.google.com/?scriptPath=users/cardosomvs/dashboard-mapbiomas-solo:link#lon=-48.5;lat=-27.5;zoom=15;ano=2025
 * 3. Troque apenas lon/lat/ano no fragmento da URL.
 *
 * O painel mostra as covariáveis C4b amostradas no ponto e adiciona
 * camadas de contexto (C4, Col3, elevação, argila e NDVI).
 * O carbono final da Coleção 4 vem do asset público C4_ASSET.
 */

var DEFAULTS = { lon: -47.9, lat: -15.8, zoom: 14, ano: 2025 };
var lon = Number(ui.url.get('lon', DEFAULTS.lon));
var lat = Number(ui.url.get('lat', DEFAULTS.lat));
var zoom = Number(ui.url.get('zoom', DEFAULTS.zoom));
var ano = Math.max(1985, Math.min(2025, Number(ui.url.get('ano', DEFAULTS.ano))));

// Carbono final da Coleção 4 (bandas carbon_1985..carbon_2025)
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

var lulc = ee.Image(
  'projects/mapbiomas-public/assets/brazil/lulc/collection11/' +
  'mapbiomas_brazil_collection11_coverage_v3'
);
var col3 = ee.Image(
  'projects/mapbiomas-public/assets/brazil/soil/collection3/' +
  'mapbiomas_brazil_collection3_soil_carbon_v1'
);
var c4 = ee.Image(C4_ASSET);

var stockPalette = require(
  'users/wallacesilva/mapbiomas-solos:COLECAO_01/tools/module_palettes.js'
).get('stock_cos');

// ---------------------------------------------------------------------------
// PAINEL
// ---------------------------------------------------------------------------
var panel = ui.Panel({
  style: {
    position: 'bottom-left',
    width: '390px',
    maxHeight: '560px',
    padding: '10px',
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
});
var title = ui.Label('Ponto — covariáveis C4b', {
  fontWeight: 'bold',
  fontSize: '14px',
  margin: '0 0 4px 0',
});
var coords = ui.Label('');
var body = ui.Label('Carregando…', {
  fontSize: '11px',
  whiteSpace: 'pre',
});
panel.add(title);
panel.add(coords);
panel.add(body);
Map.add(panel);

// ---------------------------------------------------------------------------
// AMOSTRAGEM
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
    tileScale: 4,
  }).first();
  return f.toDictionary().getInfo();
}

var STATIC_BANDS = [
  'profundidade',
  'sand_000_030cm', 'silt_000_030cm', 'clay_000_030cm',
  'Blacksoil_Prob_Corrigida',
  'slope', 'cti', 'spi', 'elevation', 'eastness', 'northness',
  'Distance_to_sand', 'Distance_to_rock', 'Distance_to_water',
  'IFN_FLAG', 'YEAR_OFFSET', 'PSEUDOROCK_FLAG', 'PSEUDOSAND_FLAG',
];
var DYN_BANDS = [
  'mb_ndvi_median_decay', 'mb_evi2_median_decay',
  'formacaoFlorestal', 'formacaoSavanica', 'formacaoCampestre',
  'campoAlagadoAreaPantanosa', 'restingas', 'afloramento',
  'vegNatural', 'lavouras', 'pastagem', 'silvicultura',
  'mosaicoDeUsos', 'agropecuaria', 'areia',
];

function updatePanel(lonNow, latNow) {
  point = ee.Geometry.Point([lonNow, latNow]);
  var staticAll = staticImg.bandNames().getInfo();
  var dynAll = dynImg.bandNames().getInfo();
  var staticUse = STATIC_BANDS.filter(function (b) { return staticAll.indexOf(b) >= 0; });
  var dynUse = DYN_BANDS.filter(function (b) { return dynAll.indexOf(b) >= 0; });

  var s = sampleBands(staticImg, staticUse);
  var d = sampleBands(dynImg, dynUse);

  var lulcBand = 'classification_' + ano;
  var lulcVal = lulc.select(lulcBand).reduceRegions({
    collection: ee.FeatureCollection([ee.Feature(point)]),
    reducer: ee.Reducer.first(),
    scale: 30,
    tileScale: 4,
  }).first().get(lulcBand).getInfo();

  var col3Year = Math.min(ano, 2024);
  var col3Band = 'carbon_' + col3Year;
  var col3Val = col3.select(col3Band).reduceRegions({
    collection: ee.FeatureCollection([ee.Feature(point)]),
    reducer: ee.Reducer.first(),
    scale: 30,
    tileScale: 4,
  }).first().get(col3Band).getInfo();

  var c4Band = 'carbon_' + ano;
  var c4Val = c4.select(c4Band).reduceRegions({
    collection: ee.FeatureCollection([ee.Feature(point)]),
    reducer: ee.Reducer.first(),
    scale: 30,
    tileScale: 4,
  }).first().get(c4Band).getInfo();

  var lines = [];
  lines.push('Lon: ' + lonNow.toFixed(6) + ' | Lat: ' + latNow.toFixed(6));
  lines.push('Ano: ' + ano);
  lines.push('');
  lines.push('C4b — estáticas');
  staticUse.forEach(function (b) { lines.push('  ' + b + ': ' + fmt(s[b])); });
  lines.push('');
  lines.push('C4b — dinâmicas (' + ano + ')');
  dynUse.forEach(function (b) { lines.push('  ' + b + ': ' + fmt(d[b])); });
  lines.push('');
  lines.push('Coleções');
  lines.push('  LULC ' + ano + ': ' + fmt(lulcVal));
  lines.push('  C4 ' + ano + ': ' + fmt(c4Val) + ' t/ha');
  lines.push('  Col3 ' + col3Year + ': ' + fmt(col3Val) + ' t/ha');

  coords.setValue('Lon ' + lonNow.toFixed(5) + ' · Lat ' + latNow.toFixed(5));
  body.setValue(lines.join('\n'));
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
  dynImg.select('mb_ndvi_median_decay'),
  { min: 0, max: 1, palette: ['#ffffe5', '#004529'] },
  'NDVI', false
);

// ---------------------------------------------------------------------------
// INTERAÇÃO
// ---------------------------------------------------------------------------
Map.onClick(function (coordsNow) {
  lon = coordsNow.lon;
  lat = coordsNow.lat;
  Map.layers().set(0, ui.Map.Layer(
    ee.Geometry.Point([lon, lat]), { color: 'red' }, 'Ponto'
  ));
  ui.url.set({
    lon: lon.toFixed(6),
    lat: lat.toFixed(6),
    zoom: Map.getZoom(),
    ano: ano,
  });
  updatePanel(lon, lat);
});

updatePanel(lon, lat);
