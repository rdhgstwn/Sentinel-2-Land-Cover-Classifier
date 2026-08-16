// GEE APP: LAND COVER CLASSIFICATION (RF, GTB, SVM)
// Author: Ridho Gustiawan (https://github.com/rdhgstwn)
// Update: Dual AOI Loader (FAO GAUL 2015 Public DB + User Asset Folder SHP), Minimalist UI, Right Panel Charts, Layer List Enabled, Bilingual.

var CFG = {
  startDate: '2024-01-01', endDate: '2024-12-31', cloudMax: 20, classProp: 'lc', seed: 42, scale: 10, maxPix: 1e13, splitRatio: 0.7,
  rf_numTrees: 500, rf_minLeaf: 1, rf_bagFraction: 0.5, gtb_numTrees: 200, gtb_shrinkage: 0.05, gtb_samplingRate: 0.7, gtb_maxNodes: 5,
  gtb_loss: 'LeastAbsoluteDeviation', svm_kernel: 'RBF', svm_gamma: 0.5, svm_cost: 10, svm_degree: 3, svm_coef: 0.0
};

var STATE = {
  roi: null, roiLayer: null, classes: [], classLayers: {}, compositeImg: null, classifiedImg: null, confMatrix: null, activeClass: null,
  isComputed: false, usedAlgo: 'RF', nextClassCode: 0, compositeLayers: [], importedTrainingData: null, importedLayer: null,
  hasManualSamples: false, hasAssetSamples: false,
  evalRes: null
};

var S2_BANDS = ['B2','B3','B4','B5','B6','B7','B8','B8A','B11','B12'];
var IDX_BACKEND = ['NDVI', 'EVI2', 'CAI', 'NDWI', 'GCVI', 'SAVI', 'PRI', 'HALL_COVER', 'IRECI', 'NDRE', 'MNDWI', 'NDMI', 'NDBI', 'NBR', 'GVS', 'NDFI'];
var ALL_BANDS = S2_BANDS.concat(IDX_BACKEND);

var VIZ_INDICES = {
  'NDVI': { min: -0.1, max: 0.9, palette: ['#d73027','#f46d43','#ffffbf','#74c476','#1a9850'], label: 'NDVI — Vegetation Density' },
  'NDWI': { min: -0.5, max: 0.5, palette: ['#8b4513','#f5f5dc','#4fc3f7','#0277bd','#01579b'], label: 'NDWI — Leaf Water Content' },
  'NDMI': { min: -0.6, max: 0.6, palette: ['#d73027','#ffffbf','#313695'], label: 'NDMI — Moisture Index' },
  'NDBI': { min: -0.5, max: 0.5, palette: ['#1a9850','#ffffbf','#d73027'], label: 'NDBI — Built-up Index' }
};

// PALETTE SCHEMES
var KLHK_PALETTE = [
  {id: 1, name: 'Primary Dryland Forest', color: '#60E663'}, {id: 2, name: 'Secondary Dryland Forest', color: '#72FF00'},
  {id: 3, name: 'Primary Mangrove Forest', color: '#8EA704'}, {id: 4, name: 'Secondary Mangrove Forest', color: '#C1A700'},
  {id: 5, name: 'Primary Swamp Forest', color: '#60E663'}, {id: 6, name: 'Secondary Swamp Forest', color: '#72FF00'},
  {id: 7, name: 'Plantation Forest', color: '#D3E598'}, {id: 8, name: 'Shrubland', color: '#EBC0A7'},
  {id: 9, name: 'Swamp Shrubland', color: '#EBC0A7'}, {id: 10, name: 'Dryland Agriculture', color: '#F6FFA7'},
  {id: 11, name: 'Mixed Dryland Agriculture', color: '#EDF500'}, {id: 12, name: 'Paddy Field', color: '#A8D6FF'},
  {id: 13, name: 'Aquaculture / Fish Pond', color: '#7AF4F4'}, {id: 14, name: 'Transmigration Settlement', color: '#728EA7'},
  {id: 15, name: 'Plantation', color: '#E5D298'}, {id: 16, name: 'Settlement', color: '#686868'},
  {id: 17, name: 'Airport / Port', color: '#D60073'}, {id: 18, name: 'Open / Bare Land', color: '#D60073'},
  {id: 19, name: 'Mining Area', color: '#A70400'}, {id: 20, name: 'Water Body', color: '#D4FCF7'},
  {id: 21, name: 'Swamp', color: '#98E5E5'}, {id: 22, name: 'Savanna / Grassland', color: '#D5FF02'}, {id: 23, name: 'Clouds', color: '#D1D1D1'}
];

var MAPBIOMAS_PALETTE = [
  {id: 3, name: 'Forest Formation', color: '#1f8d49'}, {id: 5, name: 'Mangrove', color: '#04381d'}, {id: 76, name: 'Peat Swamp Forest', color: '#2f7360'},
  {id: 13, name: 'Other Non-Forest Natural', color: '#d89f5c'}, {id: 40, name: 'Paddy Field', color: '#c71585'}, {id: 35, name: 'Oil Palm', color: '#9065d0'},
  {id: 9, name: 'Timber Plantation', color: '#7a5900'}, {id: 21, name: 'Other Agriculture', color: '#ffefc3'}, {id: 30, name: 'Mining', color: '#9c0027'},
  {id: 24, name: 'Urban Area', color: '#d4271e'}, {id: 25, name: 'Other Non-Vegetated', color: '#db4d4f'}, {id: 31, name: 'Aquaculture', color: '#091077'},
  {id: 33, name: 'River, Lake, Ocean', color: '#2532e4'}
];

var NLCD_PALETTE = [
  {id: 11, name: 'Open Water', color: '#466b9f'}, {id: 12, name: 'Perennial Ice/Snow', color: '#d1def8'}, {id: 21, name: 'Developed, Open Space', color: '#dec5c5'},
  {id: 22, name: 'Developed, Low Intensity', color: '#d99282'}, {id: 23, name: 'Developed, Medium Intensity', color: '#eb0000'}, {id: 24, name: 'Developed High Intensity', color: '#ab0000'},
  {id: 31, name: 'Barren Land', color: '#b3ac9f'}, {id: 41, name: 'Deciduous Forest', color: '#68ab5f'}, {id: 42, name: 'Evergreen Forest', color: '#1c5f2c'},
  {id: 43, name: 'Mixed Forest', color: '#b5c58f'}, {id: 51, name: 'Dwarf Scrub', color: '#af963c'}, {id: 52, name: 'Shrub/Scrub', color: '#ccb879'},
  {id: 71, name: 'Grassland/Herbaceous', color: '#dfdfc2'}, {id: 72, name: 'Sedge/Herbaceous', color: '#d1d182'}, {id: 73, name: 'Lichens', color: '#a3cc51'},
  {id: 74, name: 'Moss', color: '#82ba9e'}, {id: 81, name: 'Pasture/Hay', color: '#dcd939'}, {id: 82, name: 'Cultivated Crops', color: '#ab6c28'},
  {id: 90, name: 'Woody Wetlands', color: '#b8d9eb'}, {id: 95, name: 'Emergent Herbaceous Wetlands', color: '#6c9fb8'}
];

var ESA_WORLDCOVER_PALETTE = [
  {id: 10, name: 'Trees', color: '#006400'}, {id: 20, name: 'Shrubland', color: '#ffbb22'}, {id: 30, name: 'Grassland', color: '#ffff4c'},
  {id: 40, name: 'Cropland', color: '#f096ff'}, {id: 50, name: 'Built-up', color: '#fa0000'}, {id: 60, name: 'Bare / Sparse vegetation', color: '#b4b4b4'},
  {id: 70, name: 'Snow and Ice', color: '#f0f0f0'}, {id: 80, name: 'Permanent water bodies', color: '#0064c8'}, {id: 90, name: 'Herbaceous wetland', color: '#0096a0'},
  {id: 100, name: 'Mangroves', color: '#00cf75'}, {id: 110, name: 'Moss and lichen', color: '#fae6a0'}
];

var IGBP_PALETTE = [
  {id: 1, name: 'Evergreen Needleleaf', color: '#05450a'}, {id: 2, name: 'Evergreen Broadleaf', color: '#086a10'}, {id: 3, name: 'Deciduous Needleleaf', color: '#54a708'},
  {id: 4, name: 'Deciduous Broadleaf', color: '#78d203'}, {id: 5, name: 'Mixed Forest', color: '#009900'}, {id: 6, name: 'Closed Shrublands', color: '#c6b044'},
  {id: 7, name: 'Open Shrublands', color: '#dcd159'}, {id: 8, name: 'Woody Savannas', color: '#dade48'}, {id: 9, name: 'Savannas', color: '#fbff13'},
  {id: 10, name: 'Grasslands', color: '#b6ff05'}, {id: 11, name: 'Permanent Wetlands', color: '#27ff87'}, {id: 12, name: 'Croplands', color: '#c24f44'},
  {id: 13, name: 'Urban and Built-Up', color: '#a5a5a5'}, {id: 14, name: 'Cropland/Natural Mosaic', color: '#ff6d4c'}, {id: 15, name: 'Snow and Ice', color: '#69fff8'},
  {id: 16, name: 'Barren', color: '#f9ffa4'}, {id: 17, name: 'Water', color: '#1c0dff'}
];

var ACTIVE_PALETTE = KLHK_PALETTE;

// PROCESSING FUNCTIONS
function computeIndices(img) {
  var B2 = img.select('B2'), B3 = img.select('B3'), B4 = img.select('B4'), B5 = img.select('B5'), B6 = img.select('B6'), B7 = img.select('B7');
  var B8 = img.select('B8'), B8A = img.select('B8A'), B11 = img.select('B11'), B12 = img.select('B12');
  var NDVI = B8.subtract(B4).divide(B8.add(B4)).rename('NDVI');
  var EVI2 = B8.subtract(B4).multiply(2.5).divide(B8.add(B4.multiply(2.4)).add(1)).rename('EVI2');
  var CAI = B12.divide(B11.max(1e-6)).rename('CAI');
  var NDWI = B8.subtract(B11).divide(B8.add(B11)).rename('NDWI');
  var GCVI = B8.divide(B3.max(1e-6)).subtract(1).rename('GCVI');
  var SAVI = B8.subtract(B4).multiply(1.5).divide(B8.add(B4.add(0.5)).rename('SAVI'));
  var PRI = B2.subtract(B3).divide(B2.add(B3)).rename('PRI');
  var HALL_COVER = B4.multiply(-0.017).add(B8.multiply(-0.007)).add(B12.multiply(-0.079)).add(5.22).rename('HALL_COVER');
  var IRECI = B7.subtract(B4).divide(B5.divide(B6.max(1e-6))).rename('IRECI');
  var NDRE = B8A.subtract(B5).divide(B8A.add(B5)).rename('NDRE');
  var MNDWI = B3.subtract(B11).divide(B3.add(B11)).rename('MNDWI');
  var NDMI = B8.subtract(B11).divide(B8.add(B11)).rename('NDMI');
  var NDBI = B11.subtract(B8).divide(B11.add(B8)).rename('NDBI');
  var NBR = B8.subtract(B12).divide(B8.add(B12)).rename('NBR');
  var GVS = NDVI.multiply(100).divide(NDVI.abs().multiply(100).add(NBR.abs().multiply(100)).add(1)).rename('GVS');
  var npvProxy = NDVI.multiply(-1).add(1);
  var NDFI = GVS.subtract(npvProxy).divide(GVS.add(npvProxy).max(1e-6)).rename('NDFI');
  return img.addBands([ NDVI, EVI2, CAI, NDWI, GCVI, SAVI, PRI, HALL_COVER, IRECI, NDRE, MNDWI, NDMI, NDBI, NBR, GVS, NDFI ]);
}

function maskByCSPlus(image) { return image.updateMask(image.select('cs_cdf').gte(0.60)); }
function maskBySCL(image) { var scl = image.select('SCL'); return image.updateMask(scl.neq(3).and(scl.neq(7)).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10)).and(scl.neq(11))); }
function maskByQA60(image) { var qa = image.select('QA60'); return image.updateMask(qa.bitwiseAnd(1 << 10).eq(0).and(qa.bitwiseAnd(1 << 11).eq(0))); }

function getRandomColor() {
  var letters = '0123456789ABCDEF', color = '#';
  for (var i = 0; i < 6; i++) { color += letters[Math.floor(Math.random() * 16)]; }
  return color;
}

// MULTILANGUAGE DICTIONARY
var LANG = 'EN';
var langElems = [];

var TXT = {
  EN: {
    t1: 'LAND COVER CLASSIFICATION',
    t2: 'Base: Sentinel-2A SR',
    t3: 'CLASSIFICATION UTILITY',
    t4: 'Uses Sentinel-2A imagery with RF, SVM, and GTB models.',
    t8: 'ACTIVE CLASS LEGEND',
    t9: 'CLASS PALETTE SCHEME',
    t11: '(Click a class name to auto-fill below)',
    t12: 'ACCURACY & AREA STATISTICS',
    t14: 'CONTROLS',
    t15: '1 — AREA OF INTEREST (AOI)',
    t15_src: 'AOI Source Method:',
    optPublic: '1. GEE Public Admin DB (FAO GAUL 2015)',
    optAsset: '2. My GEE Asset / Project SHP',
    t16: 'Select Admin Level (2015 Data):',
    t18: 'Search Region Name (FAO GAUL 2015):',
    t19: '🔍 Search & Load Boundary (2015)',
    phAdmin: 'e.g. Jawa Barat, Bogor, Indonesia',
    t16_asset: 'Account/Project Folder:',
    t17: '🔄 Refresh Assets',
    t18_asset: 'Select Boundary SHP (ROI):',
    t19_asset: '📥 Load Selected Asset',
    selEmpty: '-- Search folder first --',
    t20: '🖊 Draw Polygon',
    t20b: '⬛ Draw Rectangle',
    btnClear: '🗑 Clear AOI',
    t21: '2 — SENTINEL-2A ACQUISITION',
    t22: 'Start / End:',
    t23: 'Cloud threshold (%):',
    t24: 'Enable Cloud Masking',
    t25: 'Mask method:',
    t26: 'Composite method:',
    t27: '🛰 LOAD COMPOSITE',
    t28: '3 — CLASSIFICATION MODELS',
    t29: 'RANDOM FOREST',
    t30: 'Trees:',
    t31: 'Min Leaf:',
    t32: 'Bag Fraction:',
    t33: 'GRADIENT TREE BOOST',
    t34: 'Shrinkage:',
    t35: 'Sampling Rate:',
    t36: 'Max Nodes:',
    t37: 'Loss:',
    t38: 'SVM',
    t39: 'Kernel:',
    t40: 'Cost (C):',
    t41: 'Gamma:',
    t42: 'Degree:',
    t43: 'Coef0:',
    t44: 'Train/Test Split:',
    t45: '4 — ADD CLASSES & DIGITIZE',
    t46: 'LOAD SAMPLES FROM SHP (OPTIONAL)',
    t48: 'Attribute columns:',
    t49: '📖 Read Columns',
    t50: '🔍 Extract Unique Classes',
    t52: '📥 Save & Import',
    t53: 'Manual addition (custom color):',
    t54: '＋ ADD CLASS',
    t55: '🗑 CLEAR ALL',
    t56: 'Select active class → draw points/polygons',
    t57: '5 — RUN CLASSIFICATION',
    t58: '▶ RUN CLASSIFICATION',
    t60: '6 — EXPORT TO DRIVE / ASSET',
    t61: 'Resolution:',
    t62: '⬇ SUBMIT EXPORT',
    lblDest: 'Destination:',
    statusWait: '✔ Waiting for input...',
    lblOA: 'Overall Accuracy :  —',
    lblKappa: 'Kappa :  —',
    lblAlgo: 'Model Used :  —',
    lblNote: 'Note: -5% penalty applies if no field validation is loaded.',
    phClass: 'Class Name',
    phCode: 'Auto Code',
    phColor: 'Hex Color (e.g. #006400)',
    phAcc: 'Account / Project',
    phFolderOutput: 'Drive Folder / Asset Path',
    phFile: 'Filename',
    lblC: 'Code',
    lblN: 'Label',
    lblH: 'Color',
    noRender: 'Run classification to see statistics and charts.',
    calcProg: 'Calculating area & charts...',
    calcFailed: 'Calculation Failed',
    totalArea: 'Overall Total Area:',
    chartBarTitle: 'Area per Class (Ha)',
    chartPieTitle: 'Class Proportion',
    hAxisClass: 'Class',
    vAxisHa: 'Hectares',
    txtNoClass: 'No classes added.',
    txtSelClass: 'Select active class...',
    txtActive: 'Active Class: '
  },
  ID: {
    t1: 'KLASIFIKASI TUTUPAN LAHAN',
    t2: 'Citra: Sentinel-2A SR',
    t3: 'UTILITAS KLASIFIKASI',
    t4: 'Menggunakan citra Sentinel-2A dengan model RF, SVM, dan GTB.',
    t8: 'LEGENDA KELAS AKTIF',
    t9: 'PILIHAN PALET KELAS',
    t11: '(Klik nama kelas untuk isi otomatis di bawah)',
    t12: 'STATISTIK AKURASI & AREA',
    t14: 'KONTROL',
    t15: '1 — AREA OF INTEREST (AOI)',
    t15_src: 'Pilihan Sumber Batas (AOI):',
    optPublic: '1. Database Admin GEE Publik (FAO GAUL 2015)',
    optAsset: '2. Aset GEE Saya / SHP Proyek',
    t16: 'Pilih Tingkat Administrasi (Data 2015):',
    t18: 'Cari Nama Wilayah (FAO GAUL 2015):',
    t19: '🔍 Cari & Muat Batas Wilayah (2015)',
    phAdmin: 'cth: Jawa Barat, Bogor, Indonesia',
    t16_asset: 'Nama Akun / Folder Proyek & Refresh:',
    t17: '🔄 Refresh Aset',
    t18_asset: 'Pilih SHP Batas (ROI):',
    t19_asset: '📥 Muat Aset Terpilih',
    selEmpty: '-- Cari folder terlebih dahulu --',
    t20: '⬟ Gambar Poligon',
    t20b: '⬛ Gambar Kotak',
    btnClear: '🗑 Bersihkan Area',
    t21: '2 — AKUISISI SENTINEL-2A',
    t22: 'Mulai / Akhir:',
    t23: 'Ambang awan (%):',
    t24: 'Aktifkan Masking Awan',
    t25: 'Metode mask:',
    t26: 'Metode komposit:',
    t27: '🛰 MUAT KOMPOSIT',
    t28: '3 — MODEL KLASIFIKASI',
    t29: 'RANDOM FOREST',
    t30: 'Jumlah Pohon:',
    t31: 'Min Daun:',
    t32: 'Fraksi Bag:',
    t33: 'GRADIENT TREE BOOST',
    t34: 'Shrinkage:',
    t35: 'Tingkat Sampel:',
    t36: 'Max Node:',
    t37: 'Loss:',
    t38: 'SVM',
    t39: 'Kernel:',
    t40: 'Biaya (C):',
    t41: 'Gamma:',
    t42: 'Derajat:',
    t43: 'Coef0:',
    t44: 'Split Latih/Uji:',
    t45: '4 — TAMBAH KELAS & DIGITASI',
    t46: 'MUAT SAMPEL DARI SHP (OPSIONAL)',
    t48: 'Kolom atribut:',
    t49: '📖 Baca Kolom',
    t50: '🔍 Ekstrak Kelas Unik',
    t52: '📥 Simpan & Impor',
    t53: 'Tambah manual (warna kustom):',
    t54: '＋ TAMBAH KELAS',
    t55: '🗑 HAPUS SEMUA',
    t56: 'Pilih kelas aktif → gambar titik/poligon',
    t57: '5 — JALANKAN KLASIFIKASI',
    t58: '▶ JALANKAN KLASIFIKASI',
    t60: '6 — EKSPOR KE DRIVE / ASSET',
    t61: 'Resolusi:',
    t62: '⬇ SUBMIT EKSPOR',
    lblDest: 'Tujuan Ekspor:',
    statusWait: '✔ Menunggu input area (AOI)...',
    lblOA: 'Akurasi Keseluruhan :  —',
    lblKappa: 'Kappa :  —',
    lblAlgo: 'Model Digunakan :  —',
    lblNote: 'Catatan: Penalti -5% berlaku jika validasi lapangan tidak dimuat.',
    phClass: 'Nama Kelas',
    phCode: 'Kode Otomatis',
    phColor: 'Warna Hex (cth: #006400)',
    phAcc: 'Akun / Proyek',
    phFolderOutput: 'Folder Drive / Path Asset',
    phFile: 'Nama File',
    lblC: 'Kode',
    lblN: 'Label',
    lblH: 'Warna',
    noRender: 'Jalankan klasifikasi untuk melihat statistik dan grafik.',
    calcProg: 'Menghitung luas & menggambar grafik...',
    calcFailed: 'Kalkulasi Gagal',
    totalArea: 'Total Luas Keseluruhan:',
    chartBarTitle: 'Luas per Kelas (Ha)',
    chartPieTitle: 'Proporsi Kelas',
    hAxisClass: 'Kelas',
    vAxisHa: 'Hektar',
    txtNoClass: 'Belum ada kelas.',
    txtSelClass: 'Pilih kelas aktif...',
    txtActive: '🎯 Kelas Aktif: '
  }
};

// UI BUILDERS
function T(id, type, w) { langElems.push({id: id, type: type, w: w}); return w; }
function lbl(id, sz, col, bold) { return T(id, 'label', ui.Label(TXT[LANG][id] || id, { fontSize: sz || '11px', color: '#000000', margin: '3px 0', fontWeight: bold ? 'bold' : 'normal', backgroundColor: '#00000000' })); }
function lblD(text, sz, col, bold) { return ui.Label(text, { fontSize: sz || '11px', color: '#000000', margin: '3px 0', fontWeight: bold ? 'bold' : 'normal', backgroundColor: '#00000000' }); }
function btn(id, fn, col) { return T(id, 'button', ui.Button({ label: TXT[LANG][id] || id, style: {stretch:'horizontal', margin:'3px 0', fontSize:'11px', color: '#000000'}, onClick: fn })); }
function inp(id, val) { return T(id, 'textbox', ui.Textbox({ placeholder: TXT[LANG][id] || id, value: val || '', style: {stretch:'horizontal', margin:'2px 0', fontSize:'11px', color: '#000000'} })); }
function chk(id, val) { return T(id, 'checkbox', ui.Checkbox({ label: TXT[LANG][id] || id, value: val, style: {fontSize:'10px', margin:'2px 0', color:'#000000', fontWeight:'bold'} })); }
function sep() { return ui.Label('', { backgroundColor: '#cccccc', height: '1px', margin: '8px 0', stretch: 'horizontal', padding: '0' }); }
function hdr(id, col) { return T(id, 'label', ui.Label(TXT[LANG][id] || id, { fontSize: '12px', fontWeight: 'bold', color: '#000000', margin: '10px 0 4px 0', backgroundColor: '#00000000' })); }
function sldr(mn, mx, v, st) { return ui.Slider({ min: mn, max: mx, value: v, step: st, style: {stretch:'horizontal', margin:'2px 0'} }); }
function selBox(items, val) { return ui.Select({ items: items, value: val, style: {stretch:'horizontal', fontSize:'11px', margin:'2px 0'} }); }
function row2(a, b) { return ui.Panel([a, b], ui.Panel.Layout.flow('horizontal'), {stretch: 'horizontal', backgroundColor: '#00000000'}); }

var inpClassName  = inp('phClass');
var inpClassCode  = inp('phCode', '0'); inpClassCode.setDisabled(true); 
var inpClassColor = inp('phColor');

// LAYOUT SETUP
var mainMap = ui.root.widgets().get(0);
ui.root.clear(); ui.root.setLayout(ui.Panel.Layout.flow('horizontal'));

var leftPanel = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {width:'360px', padding:'10px 12px', backgroundColor:'#ffffff', border: '1px solid #cccccc'} });
var rightPanel = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {width:'360px', padding:'10px 12px', backgroundColor:'#ffffff', border: '1px solid #cccccc'} });

ui.root.add(leftPanel); ui.root.add(mainMap); ui.root.add(rightPanel);
Map.style().set({cursor: 'crosshair'});
Map.setOptions('HYBRID');
Map.setControlVisibility({ layerList: true, mapTypeControl: true, drawingToolsControl: false, scaleControl: true });
Map.setCenter(118.0, -2.5, 5);

var drawingTools = Map.drawingTools();
drawingTools.setShown(false);
while (drawingTools.layers().length() > 0) { drawingTools.layers().remove(drawingTools.layers().get(0)); }
drawingTools.layers().add(ui.Map.GeometryLayer({ geometries:[], name:'AOI', color:'#000000' }));

// LANGUAGE PANEL ON MAP
var langPanel = ui.Panel({ 
  layout: ui.Panel.Layout.flow('horizontal'), 
  style: { position: 'top-right', padding: '4px', backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: '4px', border: '1px solid #000000' } 
});
var btnEN = ui.Button({label: 'EN', style: {margin: '0 2px', padding: '0', color: '#000000'}, onClick: function(){ switchLang('EN'); }});
var btnID = ui.Button({label: 'ID', style: {margin: '0 2px', padding: '0', color: '#000000', fontWeight: 'bold'}, onClick: function(){ switchLang('ID'); }});
langPanel.add(btnEN); langPanel.add(btnID); mainMap.add(langPanel);

function switchLang(l) {
  LANG = l;
  btnEN.style().set('fontWeight', l === 'EN' ? 'bold' : 'normal');
  btnID.style().set('fontWeight', l === 'ID' ? 'bold' : 'normal');
  
  langElems.forEach(function(e) {
    var text = TXT[LANG][e.id]; if (!text) return;
    if (e.type === 'label') { e.w.setValue(text); } 
    else if (e.type === 'button' || e.type === 'checkbox') { e.w.setLabel(text); } 
    else if (e.type === 'textbox') { e.w.setPlaceholder(text); }
  });
  
  if (selRoiAsset.items().get(0) === TXT['ID']['selEmpty'] || selRoiAsset.items().get(0) === TXT['EN']['selEmpty']) {
     selRoiAsset.items().reset([TXT[LANG]['selEmpty']]);
     selRoiAsset.setValue(TXT[LANG]['selEmpty']);
  }
  
  statusBox(LANG === 'EN' ? '✔ Waiting for AOI input...' : '✔ Menunggu input area (AOI)...', false);

  refreshClassList();
  refreshClassSelect();

  if (STATE.evalRes) {
    drawResultsUI();
  } else {
    areaPanel.clear();
    areaPanel.add(lblD(TXT[LANG].noRender, '11px', '#000000', false));
    lblOA.setValue(TXT[LANG].lblOA);
    lblKappa.setValue(TXT[LANG].lblKappa);
    lblAlgo.setValue(TXT[LANG].lblAlgo);
  }
}

// FLOATING STATUS BOX
var statusLabel = ui.Label(TXT[LANG].statusWait, { 
  fontSize:'11px', fontWeight:'bold', color:'#000000', margin:'0', padding:'4px 8px', backgroundColor:'#00000000' 
});
var statusPanel = ui.Panel({
  widgets: [statusLabel],
  style: { position: 'top-left', padding: '2px', backgroundColor: 'rgba(255, 255, 255, 0.9)', border: '1px solid #000000', shown: true }
});
mainMap.add(statusPanel);

function statusBox(msg, warn) {
  statusLabel.setValue(String(msg));
  statusPanel.style().set('backgroundColor', warn ? 'rgba(255, 225, 225, 0.95)' : 'rgba(255, 255, 255, 0.95)');
}

// SCAN USER ASSET FUNCTION
function fetchAssetsToDropdown(inputName, dropdownWidget) {
  if (!inputName) { statusBox(LANG==='EN'?'⚠ Please enter an account or project name.':'⚠ Harap masukkan nama akun atau proyek.', true); return; }
  var loadTxt = LANG === 'ID' ? '⏳ Memuat...' : '⏳ Loading...';
  dropdownWidget.items().reset([loadTxt]); dropdownWidget.setValue(loadTxt);
  
  var possiblePaths = [];
  if (inputName.indexOf('/') > -1) {
    possiblePaths.push(inputName);
    if (inputName.indexOf('projects/') !== 0 && inputName.indexOf('users/') !== 0) {
      var parts = inputName.split('/'); var rootAcc = parts[0]; var subFolder = parts.slice(1).join('/');
      possiblePaths.push('projects/' + rootAcc + '/assets/' + subFolder); possiblePaths.push('users/' + inputName);
    }
  } else { 
    possiblePaths.push('projects/' + inputName + '/assets'); possiblePaths.push('users/' + inputName); 
  }

  function tryPath(index) {
    if (index >= possiblePaths.length) {
      statusBox(LANG==='EN'?'⚠ No SHP assets found. If inside a folder, type: account/folder_name':'⚠ Tidak ada aset SHP. Jika dalam folder, ketik: akun/nama_folder', true);
      dropdownWidget.items().reset([TXT[LANG].selEmpty]); dropdownWidget.setValue(TXT[LANG].selEmpty); return;
    }
    var currentPath = possiblePaths[index];
    statusBox((LANG==='EN'?'⏳ Scanning: ':'⏳ Memindai: ') + currentPath + '...', false);
    
    ee.data.getList({id: currentPath}, function(list, err) {
      if (err || !list) { tryPath(index + 1); } 
      else {
        var tables = [];
        list.forEach(function(asset) {
          var t = String(asset.type).toUpperCase();
          if (t === 'TABLE' || t === 'FEATURECOLLECTION' || t === 'FEATURE_COLLECTION') { tables.push(asset.id); }
        });
        if (tables.length === 0) { tryPath(index + 1); } 
        else {
          dropdownWidget.items().reset(tables); dropdownWidget.setValue(tables[0]);
          statusBox((LANG==='EN'?'✔ Found ':'✔ Ditemukan ') + tables.length + ' SHP assets.', false);
        }
      }
    });
  }
  tryPath(0);
}

// LEFT PANEL SETUP
leftPanel.add(lbl('t1', '14px', null, true));

// Widget Author tepat di bawah judul
var authorPanel = ui.Panel([
  ui.Label('👤 Author: ', {fontSize: '10px', color: '#555555', margin: '0 2px 2px 0', backgroundColor: '#00000000'}),
  ui.Label('Ridho Gustiawan', {fontSize: '10px', color: '#1a73e8', margin: '0', textDecoration: 'underline', fontWeight: 'bold', backgroundColor: '#00000000'}, 'https://github.com/rdhgstwn')
], ui.Panel.Layout.flow('horizontal'), {margin: '0 0 4px 0', backgroundColor: '#00000000'});
leftPanel.add(authorPanel);

leftPanel.add(lbl('t4', '10px'));
leftPanel.add(sep());

// 1 - AOI (DUAL METHOD: FAO GAUL 2015 PUBLIC DB + USER ASSET SHP)
leftPanel.add(hdr('t15'));
leftPanel.add(lbl('t15_src', '10px', '#000000', true));

var selAoiMode = selBox([
  '1. Database Admin GEE Publik (FAO GAUL 2015)',
  '2. Aset GEE Saya / SHP Proyek'
], '1. Database Admin GEE Publik (FAO GAUL 2015)');
leftPanel.add(selAoiMode);

// Sub-Panel A: FAO GAUL 2015 Public Database
var panelPublicAoi = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {margin: '3px 0', padding: '0', backgroundColor: '#00000000'} });
var selAdminLevel = selBox([
  'Provinsi (Level 1)', 
  'Kabupaten / Kota (Level 2)', 
  'Negara (Level 0)'
], 'Provinsi (Level 1)');
var inpAdminName = inp('phAdmin', 'Jawa Barat');

function searchAndLoadAdminROI() {
  var query = inpAdminName.getValue();
  if (!query || query.trim() === '') {
    statusBox(LANG === 'EN' ? '⚠ Please enter a region name.' : '⚠ Masukkan nama wilayah.', true);
    return;
  }
  query = query.trim();
  var level = selAdminLevel.getValue();
  
  var assetPath = 'FAO/GAUL/2015/level1';
  var propName = 'ADM1_NAME';
  
  if (level.indexOf('Level 2') > -1 || level.indexOf('Kabupaten') > -1) {
    assetPath = 'FAO/GAUL/2015/level2';
    propName = 'ADM2_NAME';
  } else if (level.indexOf('Level 0') > -1 || level.indexOf('Negara') > -1) {
    assetPath = 'FAO/GAUL/2015/level0';
    propName = 'ADM0_NAME';
  }
  
  statusBox((LANG === 'EN' ? '⏳ Searching FAO GAUL 2015: "' : '⏳ Mencari di FAO GAUL 2015: "') + query + '"...', false);
  
  var fc = ee.FeatureCollection(assetPath);
  var filtered = fc.filter(ee.Filter.stringContains(propName, query));
  
  filtered.size().evaluate(function(sz, err) {
    if (err || sz === 0) {
      statusBox((LANG === 'EN' ? '⚠ Region "' : '⚠ Wilayah "') + query + (LANG === 'EN' ? '" not found in FAO GAUL 2015 (' : '" tidak ditemukan di FAO GAUL 2015 (') + level + ').', true);
      return;
    }
    
    var drawLayers = Map.drawingTools().layers(); 
    var classLayerNames = STATE.classes.map(function(c) { return '[Sample] ' + c.name; });
    for (var i = drawLayers.length() - 1; i >= 0; i--) { 
      var l = drawLayers.get(i); 
      if (classLayerNames.indexOf(l.getName()) === -1) { 
        drawLayers.remove(l); 
      } 
    }
    drawingTools.layers().add(ui.Map.GeometryLayer({ geometries:[], name:'AOI', color:'#000000' }));

    if (STATE.roiLayer) { 
      Map.remove(STATE.roiLayer); 
      STATE.roiLayer = null;
    }
    
    STATE.roi = filtered;
    Map.centerObject(filtered);
    STATE.roiLayer = Map.addLayer(filtered.style({color: '#e60000', fillColor: '#ff000015', width: 2}), {}, 'AOI [GAUL 2015]: ' + query, true);
    
    statusBox((LANG === 'EN' ? '✔ Loaded [GAUL 2015]: ' : '✔ Berhasil dimuat [GAUL 2015]: ') + query + ' (' + sz + (LANG === 'EN' ? ' features).' : ' wilayah).'), false);
  });
}

var btnSearchAdmin = btn('t19', searchAndLoadAdminROI);
panelPublicAoi.add(lbl('t16', '10px', '#000000'));
panelPublicAoi.add(selAdminLevel);
panelPublicAoi.add(lbl('t18', '10px', '#000000'));
panelPublicAoi.add(inpAdminName);
panelPublicAoi.add(btnSearchAdmin);
leftPanel.add(panelPublicAoi);

// Sub-Panel B: User GEE Asset SHP
var panelAssetAoi = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {margin: '3px 0', padding: '0', backgroundColor: '#00000000', shown: false} });
var inpRoiFolder = inp('phAcc', 'projects/ee-rdhgstwnn18/assets');
var selRoiAsset = selBox([TXT[LANG]['selEmpty']], TXT[LANG]['selEmpty']);
var btnRefreshRoi = btn('t17', function() { fetchAssetsToDropdown(inpRoiFolder.getValue().trim(), selRoiAsset); });

var btnLoadSelectedAsset = btn('t19_asset', function() {
  var assetId = selRoiAsset.getValue();
  if (!assetId || assetId.indexOf('--') > -1 || assetId.indexOf('⏳') > -1) { 
    statusBox(LANG === 'EN' ? '⚠ Please select a valid asset.' : '⚠ Pilih asset valid.', true); 
    return; 
  }
  statusBox(LANG === 'EN' ? '⏳ Loading asset...' : '⏳ Memuat asset...', false);
  try {
    var asset = ee.FeatureCollection(assetId);
    asset.size().evaluate(function(sz, err) {
      if (err) { statusBox(LANG === 'EN' ? '⚠ Failed to load asset.' : '⚠ Gagal memuat asset.', true); return; }
      
      var drawLayers = Map.drawingTools().layers(); 
      var classLayerNames = STATE.classes.map(function(c) { return '[Sample] ' + c.name; });
      for (var i = drawLayers.length() - 1; i >= 0; i--) { 
        var l = drawLayers.get(i); 
        if (classLayerNames.indexOf(l.getName()) === -1) { drawLayers.remove(l); } 
      }
      drawingTools.layers().add(ui.Map.GeometryLayer({ geometries:[], name:'AOI', color:'#000000' }));
      
      if (STATE.roiLayer) { Map.remove(STATE.roiLayer); STATE.roiLayer = null; }
      
      STATE.roi = asset;
      Map.centerObject(asset, 10);
      STATE.roiLayer = Map.addLayer(asset.style({color:'#e60000', fillColor:'#ff000015', width:2}), {}, 'ROI: ' + assetId, true);
      statusBox(LANG === 'EN' ? '✔ Asset loaded (' + sz + ' features).' : '✔ Asset dimuat (' + sz + ' fitur).', false);
    });
  } catch(e) { statusBox(LANG === 'EN' ? '⚠ Invalid asset.' : '⚠ Asset tidak valid.', true); }
});

panelAssetAoi.add(lbl('t16_asset', '10px', '#000000'));
panelAssetAoi.add(row2(inpRoiFolder, btnRefreshRoi));
panelAssetAoi.add(lbl('t18_asset', '10px', '#000000'));
panelAssetAoi.add(selRoiAsset);
panelAssetAoi.add(btnLoadSelectedAsset);
leftPanel.add(panelAssetAoi);

// Toggle between Public and Asset Mode
selAoiMode.onChange(function(mode) {
  var isPublic = (mode.indexOf('1') > -1 || mode.indexOf('GAUL') > -1 || mode.indexOf('Publik') > -1);
  panelPublicAoi.style().set('shown', isPublic);
  panelAssetAoi.style().set('shown', !isPublic);
});

// Manual Draw ROI
function clearGeometry() {
  var drawLayers = Map.drawingTools().layers(); 
  var classLayerNames = STATE.classes.map(function(c) { return '[Sample] ' + c.name; });
  for (var i = drawLayers.length() - 1; i >= 0; i--) { var l = drawLayers.get(i); if (classLayerNames.indexOf(l.getName()) === -1) { drawLayers.remove(l); } }
  STATE.roi = null;
  if (STATE.roiLayer) { Map.remove(STATE.roiLayer); STATE.roiLayer = null; }
  drawingTools.layers().add(ui.Map.GeometryLayer({ geometries:[], name:'AOI', color:'#000000' }));
  statusBox(LANG === 'EN' ? '✔ Area cleared. Please redraw.' : '✔ Area dibersihkan. Silakan gambar ulang.', false);
}
function drawPolygon()   { clearGeometry(); drawingTools.setShape('polygon');   drawingTools.draw(); statusBox(LANG === 'EN' ? '✏ Drawing Polygon...' : '✏ Mode Gambar Aktif...', false); }
function drawRectangle() { clearGeometry(); drawingTools.setShape('rectangle'); drawingTools.draw(); statusBox(LANG === 'EN' ? '✏ Drawing Rectangle...' : '✏ Mode Kotak Aktif...', false); }

var btnPolyWidget = btn('t20', drawPolygon);
var btnRectWidget = btn('t20b', drawRectangle);
var btnClearWidget = btn('btnClear', clearGeometry);
leftPanel.add(row2(btnPolyWidget, btnRectWidget));
leftPanel.add(btnClearWidget);

drawingTools.onDraw(ui.util.debounce(function() {
  var layers = drawingTools.layers();
  var classLayerNames = STATE.classes.map(function(c) { return '[Sample] ' + c.name; });
  var roiGeomLayer = null;
  for (var i = 0; i < layers.length(); i++) { if (classLayerNames.indexOf(layers.get(i).getName()) === -1) { roiGeomLayer = layers.get(i); break; } }
  
  if (roiGeomLayer && roiGeomLayer.geometries().length() > 0) {
    var geom = roiGeomLayer.geometries().get(0);
    STATE.roi = ee.FeatureCollection([ee.Feature(geom)]);
    roiGeomLayer.setShown(false);
    drawingTools.setShape(null);
    
    if (STATE.roiLayer) Map.remove(STATE.roiLayer);
    STATE.roiLayer = ui.Map.Layer(STATE.roi.style({color:'#000000', fillColor:'#00000000', width:2}), {}, 'AOI Boundary');
    Map.addLayer(STATE.roiLayer);
    statusBox(LANG === 'EN' ? '✔ AOI successfully created.' : '✔ AOI berhasil dibuat.', false);
  }
}, 500));
leftPanel.add(sep());

// 2 - S2
leftPanel.add(hdr('t21'));
var inpStart = ui.Textbox({ value: CFG.startDate, style: {stretch:'horizontal', margin:'2px 0', fontSize:'11px', color:'#000000'} });
var inpEnd = ui.Textbox({ value: CFG.endDate, style: {stretch:'horizontal', margin:'2px 0', fontSize:'11px', color:'#000000'} });
leftPanel.add(lbl('t22', '10px')); leftPanel.add(row2(inpStart, inpEnd));
var cloudSlider = sldr(5, 100, CFG.cloudMax, 5); var cloudDisp = lblD(CFG.cloudMax + '%', '10px', null, true);
cloudSlider.onChange(function(v) { CFG.cloudMax = Math.round(v); cloudDisp.setValue(Math.round(v) + '%'); });
leftPanel.add(lbl('t23', '10px')); leftPanel.add(row2(cloudSlider, cloudDisp));
var chkMask = chk('t24', true);
var selMask = selBox([ 'Cloud Score+ (Pasquarella et al., 2023)', 'SCL — Scene Classification Layer (ESA)', 'QA60 — Bitmask Aerosol/Cirrus' ], 'Cloud Score+ (Pasquarella et al., 2023)');
chkMask.onChange(function(v) { selMask.setDisabled(!v); });
leftPanel.add(lbl('t25', '10px')); leftPanel.add(chkMask); leftPanel.add(selMask);
var selComposite = selBox([ 'Median (default — stable all year)', 'Median Dry Season (lowest NDVI quartile)', 'Median Wet Season (highest NDVI quartile)' ], 'Median (default — stable all year)');
leftPanel.add(lbl('t26', '10px')); leftPanel.add(selComposite);
leftPanel.add(btn('t27', loadComposite)); leftPanel.add(sep());

// 3 - CLASSIFICATION MODELS
leftPanel.add(hdr('t28'));
var selAlgo = selBox([ {label:'Random Forest (RF)', value:'RF'}, {label:'Gradient Tree Boost (GTB)', value:'GTB'}, {label:'Support Vector Machine (SVM)', value:'SVM'} ], 'RF');
leftPanel.add(selAlgo);

var paramRF = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {margin:'4px 0', padding:'8px', backgroundColor:'#f9f9f9', border:'1px solid #cccccc'} });
paramRF.add(lbl('t29', '10px', null, true));
var rfTreesSldr = sldr(50, 1000, CFG.rf_numTrees, 50); var rfTreesDisp = lblD(CFG.rf_numTrees + ' trees', '10px', null, true); rfTreesSldr.onChange(function(v) { CFG.rf_numTrees = Math.round(v); rfTreesDisp.setValue(Math.round(v) + ' trees'); });
paramRF.add(lbl('t30', '10px')); paramRF.add(row2(rfTreesSldr, rfTreesDisp));
var rfLeafSldr = sldr(1, 20, CFG.rf_minLeaf, 1); var rfLeafDisp = lblD(CFG.rf_minLeaf + ' samples', '10px', null, true); rfLeafSldr.onChange(function(v) { CFG.rf_minLeaf = Math.round(v); rfLeafDisp.setValue(Math.round(v) + ' samples'); });
paramRF.add(lbl('t31', '10px')); paramRF.add(row2(rfLeafSldr, rfLeafDisp));
var rfBagSldr = sldr(0.3, 1.0, CFG.rf_bagFraction, 0.05); var rfBagDisp = lblD((CFG.rf_bagFraction * 100).toFixed(0) + '%', '10px', null, true); rfBagSldr.onChange(function(v) { CFG.rf_bagFraction = v; rfBagDisp.setValue((v * 100).toFixed(0) + '%'); });
paramRF.add(lbl('t32', '10px')); paramRF.add(row2(rfBagSldr, rfBagDisp));

var paramGTB = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {margin:'4px 0', padding:'8px', backgroundColor:'#f9f9f9', border:'1px solid #cccccc', shown:false} });
paramGTB.add(lbl('t33', '10px', null, true));
var gtbTreesSldr = sldr(50, 500, CFG.gtb_numTrees, 25); var gtbTreesDisp = lblD(CFG.gtb_numTrees + ' trees', '10px', null, true); gtbTreesSldr.onChange(function(v) { CFG.gtb_numTrees = Math.round(v); gtbTreesDisp.setValue(Math.round(v) + ' trees'); });
paramGTB.add(lbl('t30', '10px')); paramGTB.add(row2(gtbTreesSldr, gtbTreesDisp));
var gtbShrinkSldr = sldr(0.01, 0.30, CFG.gtb_shrinkage, 0.01); var gtbShrinkDisp = lblD(CFG.gtb_shrinkage.toFixed(2), '10px', null, true); gtbShrinkSldr.onChange(function(v) { CFG.gtb_shrinkage = v; gtbShrinkDisp.setValue(v.toFixed(2)); });
paramGTB.add(lbl('t34', '10px')); paramGTB.add(row2(gtbShrinkSldr, gtbShrinkDisp));
var gtbSampSldr = sldr(0.30, 1.0, CFG.gtb_samplingRate, 0.05); var gtbSampDisp = lblD((CFG.gtb_samplingRate * 100).toFixed(0) + '%', '10px', null, true); gtbSampSldr.onChange(function(v) { CFG.gtb_samplingRate = v; gtbSampDisp.setValue((v * 100).toFixed(0) + '%'); });
paramGTB.add(lbl('t35', '10px')); paramGTB.add(row2(gtbSampSldr, gtbSampDisp));
var gtbNodeSldr = sldr(2, 10, CFG.gtb_maxNodes, 1); var gtbNodeDisp = lblD(CFG.gtb_maxNodes + ' nodes', '10px', null, true); gtbNodeSldr.onChange(function(v) { CFG.gtb_maxNodes = Math.round(v); gtbNodeDisp.setValue(Math.round(v) + ' nodes'); });
paramGTB.add(lbl('t36', '10px')); paramGTB.add(row2(gtbNodeSldr, gtbNodeDisp));
paramGTB.add(lbl('t37', '10px')); var gtbLossSel = selBox(['LeastAbsoluteDeviation', 'LeastSquares', 'Huber'], CFG.gtb_loss); gtbLossSel.onChange(function(v) { CFG.gtb_loss = v; }); paramGTB.add(gtbLossSel);

var paramSVM = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {margin:'4px 0', padding:'8px', backgroundColor:'#f9f9f9', border:'1px solid #cccccc', shown:false} });
paramSVM.add(lbl('t38', '10px', null, true));
paramSVM.add(lbl('t39', '10px')); var svmKernelSel = selBox(['RBF','LINEAR','POLY','SIGMOID'], CFG.svm_kernel); paramSVM.add(svmKernelSel);
var svmCostSldr = sldr(0.1, 100, CFG.svm_cost, 0.5); var svmCostDisp = lblD('C = ' + CFG.svm_cost.toFixed(1), '10px', null, true); svmCostSldr.onChange(function(v) { CFG.svm_cost = v; svmCostDisp.setValue('C = ' + v.toFixed(1)); });
paramSVM.add(lbl('t40', '10px')); paramSVM.add(row2(svmCostSldr, svmCostDisp));
var svmGammaSldr = sldr(0.001, 2.0, CFG.svm_gamma, 0.001); var svmGammaDisp = lblD('γ = ' + CFG.svm_gamma.toFixed(3), '10px', null, true); svmGammaSldr.onChange(function(v) { CFG.svm_gamma = v; svmGammaDisp.setValue('γ = ' + v.toFixed(3)); });
var svmGammaPanel = ui.Panel({layout: ui.Panel.Layout.flow('vertical')}); svmGammaPanel.add(lbl('t41', '10px')); svmGammaPanel.add(row2(svmGammaSldr, svmGammaDisp)); paramSVM.add(svmGammaPanel);
var svmDegreeSldr = sldr(1, 10, CFG.svm_degree, 1); var svmDegreeDisp = lblD('d = ' + CFG.svm_degree, '10px', null, true); svmDegreeSldr.onChange(function(v) { CFG.svm_degree = Math.round(v); svmDegreeDisp.setValue('d = ' + Math.round(v)); });
var svmDegreePanel = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {shown: false} }); svmDegreePanel.add(lbl('t42', '10px')); svmDegreePanel.add(row2(svmDegreeSldr, svmDegreeDisp)); paramSVM.add(svmDegreePanel);
var svmCoefSldr = sldr(0.0, 5.0, CFG.svm_coef, 0.1); var svmCoefDisp = lblD('r = ' + CFG.svm_coef.toFixed(1), '10px', null, true); svmCoefSldr.onChange(function(v) { CFG.svm_coef = v; svmCoefDisp.setValue('r = ' + v.toFixed(1)); });
var svmCoefPanel = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {shown: false} }); svmCoefPanel.add(lbl('t43', '10px')); svmCoefPanel.add(row2(svmCoefSldr, svmCoefDisp)); paramSVM.add(svmCoefPanel);

svmKernelSel.onChange(function(v) { CFG.svm_kernel = v; svmGammaPanel.style().set({shown: v==='RBF'||v==='POLY'||v==='SIGMOID'}); svmDegreePanel.style().set({shown: v==='POLY'}); svmCoefPanel.style().set({shown: v==='POLY'||v==='SIGMOID'}); });
leftPanel.add(paramRF); leftPanel.add(paramGTB); leftPanel.add(paramSVM);

selAlgo.onChange(function(v) {
  paramRF.style().set('shown', v==='RF');
  paramGTB.style().set('shown', v==='GTB');
  paramSVM.style().set('shown', v==='SVM');
});

var splitSldr = sldr(0.5, 0.9, CFG.splitRatio, 0.05); var splitDisp = lblD( Math.round(CFG.splitRatio * 100) + ' / ' + Math.round((1 - CFG.splitRatio) * 100), '10px', null, true );
splitSldr.onChange(function(v) { CFG.splitRatio = v; splitDisp.setValue(Math.round(v * 100) + ' / ' + Math.round((1 - v) * 100)); });
leftPanel.add(lbl('t44', '10px')); leftPanel.add(row2(splitSldr, splitDisp)); leftPanel.add(sep());

// 4 - ADD CLASSES & DIGITIZE
leftPanel.add(hdr('t45'));
var importSamplePanel = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {margin:'4px 0', padding:'8px', backgroundColor:'#f9f9f9', border:'1px solid #cccccc'} });
importSamplePanel.add(lbl('t46', '10px', null, true));

var inpSampleFolder = inp('phAcc', 'projects/ee-rdhgstwnn18/assets');
var selSampleAsset  = selBox(['-- Select Sample Asset --'], '-- Select Sample Asset --');
var btnRefreshSample = btn('t49', function() { 
  var fId = inpSampleFolder.getValue().replace(/['"]/g, '').trim();
  if(!fId) return;
  ee.data.getList({id: fId}, function(list, err) {
    if(err) return;
    if(list && list.length>0) {
      var itm = []; list.forEach(function(i){ var t=String(i.type).toUpperCase(); if(t==='TABLE'||t==='FEATURECOLLECTION'||t==='FEATURE_COLLECTION') itm.push(i.id); });
      if(itm.length>0) { selSampleAsset.items().reset(itm); selSampleAsset.setValue(itm[0]); }
    }
  });
});

importSamplePanel.add(lbl('t48', '10px'));
importSamplePanel.add(row2(inpSampleFolder, btnRefreshSample));
importSamplePanel.add(selSampleAsset);

var selCodeCol = selBox(['-- Code Column --'], '-- Code Column --');
var selNameCol = selBox(['-- Name/Label Column --'], '-- Name/Label Column --');
var btnReadCols = btn('t49', function() {
  var assetId = selSampleAsset.getValue();
  if (!assetId || assetId.indexOf('--') > -1 || assetId.indexOf('⏳') > -1) { statusBox(LANG==='EN'?'⚠ Please select a valid SHP asset first.':'⚠ Harap pilih aset SHP yang valid.', true); return; }
  selCodeCol.items().reset(['⏳']); selNameCol.items().reset(['⏳']);
  statusBox(LANG==='EN'?'⏳ Reading columns...':'⏳ Membaca kolom atribut...', false);
  ee.FeatureCollection(assetId).first().propertyNames().evaluate(function(props, err) {
    if (err || !props) { statusBox(LANG==='EN'?'⚠ Failed to read columns.':'⚠ Gagal membaca kolom.', true); return; }
    var cleanProps = props.filter(function(p) { return p !== 'system:index' && p !== 'Shape_Area' && p !== 'Shape_Leng'; });
    if (cleanProps.length === 0) { statusBox(LANG==='EN'?'⚠ No properties found.':'⚠ Tidak ada properti di SHP.', true); return; }
    selCodeCol.items().reset(cleanProps); selCodeCol.setValue(cleanProps[0]);
    selNameCol.items().reset(cleanProps); selNameCol.setValue(cleanProps[cleanProps.length > 1 ? 1 : 0]);
    statusBox(LANG==='EN'?'✔ Columns read successfully.':'✔ Kolom berhasil dibaca.', false);
  });
});

importSamplePanel.add(btnReadCols);
importSamplePanel.add(row2(selCodeCol, selNameCol));

var mappingContainer = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {margin: '5px 0', padding: '5px', backgroundColor: '#ffffff', border: '1px solid #cccccc', maxHeight: '180px'} });
var classMapInputs = {}; 

var btnExtractCodes = btn('t50', function() {
  var assetId = selSampleAsset.getValue(); var colCode = selCodeCol.getValue(); var colName = selNameCol.getValue();
  if (!colCode || colCode.indexOf('--') > -1) { statusBox(LANG==='EN'?'⚠ Please read and select columns first.':'⚠ Harap baca dan pilih kolom.', true); return; }
  statusBox(LANG==='EN'?'⏳ Scanning unique classes...':'⏳ Memindai kelas unik...', false);
  mappingContainer.clear(); classMapInputs = {};
  var headerRow = ui.Panel({layout: ui.Panel.Layout.flow('horizontal'), style: {margin: '0 0 4px 0'}});
  headerRow.add(T('lblC', 'label', ui.Label(TXT[LANG].lblC, {fontSize: '10px', fontWeight: 'bold', width: '30px', margin: '2px', color: '#000000'})));
  headerRow.add(T('lblN', 'label', ui.Label(TXT[LANG].lblN, {fontSize: '10px', fontWeight: 'bold', width: '100px', margin: '2px', color: '#000000'})));
  headerRow.add(T('lblH', 'label', ui.Label(TXT[LANG].lblH, {fontSize: '10px', fontWeight: 'bold', width: '70px', margin: '2px', color: '#000000'})));
  mappingContainer.add(headerRow);
  var fcFast = ee.FeatureCollection(assetId).select([colCode, colName], ['code_temp', 'name_temp'], false);
  fcFast.distinct(['code_temp']).toList(100).evaluate(function(res, err) {
    if (err) { statusBox(LANG==='EN'?'⚠ Failed to extract.':'⚠ Gagal mengekstrak.', true); return; }
    var added = 0;
    res.forEach(function(feat) {
      var code = parseInt(feat.properties.code_temp); var rawName = feat.properties.name_temp || ('Class ' + code);
      if (isNaN(code)) return; added++;
      var row = ui.Panel({layout: ui.Panel.Layout.flow('horizontal'), style: {margin: '2px 0'}});
      var codeLbl = ui.Label(code, {fontSize: '11px', fontWeight: 'bold', width: '30px', margin: '4px 2px'}); 
      var inpName = ui.Textbox({value: String(rawName), style: {width: '100px', margin: '0 2px', fontSize: '11px', color: '#000'}});
      var inpCol = ui.Textbox({value: getRandomColor(), style: {width: '70px', margin: '0 2px', fontSize: '11px', color: '#000'}});
      row.add(codeLbl); row.add(inpName); row.add(inpCol); mappingContainer.add(row);
      classMapInputs[code] = { nameWidget: inpName, colorWidget: inpCol };
    });
    if (added === 0) { statusBox(LANG==='EN'?'⚠ No valid codes found.':'⚠ Tidak ada kode valid.', true); } 
    else { statusBox((LANG==='EN'?'✔ Found ':'✔ Ditemukan ') + added + (LANG==='EN'?' unique classes.':' kelas unik.'), false); }
  });
});

importSamplePanel.add(btnExtractCodes); importSamplePanel.add(mappingContainer);

importSamplePanel.add(btn('t52', function() {
  var assetId = selSampleAsset.getValue(); var colCode = selCodeCol.getValue(); var keys = Object.keys(classMapInputs);
  if (keys.length === 0) { statusBox(LANG==='EN'?'⚠ Extract unique classes first.':'⚠ Ekstrak kelas unik dulu.', true); return; }
  var newCount = 0;
  keys.forEach(function(k) {
    var code = parseInt(k); var rawName = classMapInputs[k].nameWidget.getValue(); var name = rawName ? String(rawName).trim() : ('Class ' + code);
    var rawCol = classMapInputs[k].colorWidget.getValue(); var color = rawCol ? String(rawCol).trim() : '#000000'; 
    if (color.indexOf('#') !== 0) color = '#' + color;
    if (!STATE.classes.some(function(c) { return c.code === code; })) {
      STATE.classes.push({name: name, code: code, color: color});
      var geomLayer = ui.Map.GeometryLayer({ geometries: [], name: '[Sample] ' + name, color: color });
      Map.drawingTools().layers().add(geomLayer); STATE.classLayers[code] = geomLayer;
      if(code >= STATE.nextClassCode) { STATE.nextClassCode = code + 1; } newCount++;
    }
  });
  inpClassCode.setValue(String(STATE.nextClassCode));
  var formattedFC = ee.FeatureCollection(assetId).filter(ee.Filter.notNull([colCode])).map(function(f) {
    return ee.Feature(f.geometry(), { lc: ee.Number.parse(ee.String(f.get(colCode))).toInt() });
  });
  STATE.importedTrainingData = STATE.importedTrainingData ? STATE.importedTrainingData.merge(formattedFC) : formattedFC;
  if (STATE.importedLayer) { Map.remove(STATE.importedLayer); }
  STATE.importedLayer = Map.addLayer(STATE.importedTrainingData.style({color: '#000000', width: 2, fillColor: '#00000044'}), {}, 'Asset Samples', false);
  refreshClassList(); refreshClassSelect();
  statusBox((LANG==='EN'?'✔ Success! ':'✔ Sukses! ') + newCount + (LANG==='EN'?' classes imported.':' kelas diimpor.'), false);
}));

leftPanel.add(importSamplePanel);

// Pallet dan Legend
leftPanel.add(hdr('t9'));
var selPalette = selBox(['KLHK Scheme', 'ESA WorldCover Scheme', 'IGBP Scheme', 'MapBiomas Scheme', 'NLCD Scheme'], 'KLHK Scheme');
leftPanel.add(selPalette);
leftPanel.add(lbl('t11', '9px'));

var paletPanel = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {margin:'4px 0', padding:'8px', backgroundColor:'#f9f9f9', border:'1px solid #cccccc', height: '200px'} });
leftPanel.add(paletPanel); leftPanel.add(sep());

function renderPalette(scheme) {
  paletPanel.clear();
  if (scheme === 'KLHK Scheme') ACTIVE_PALETTE = KLHK_PALETTE; 
  else if (scheme === 'ESA WorldCover Scheme') ACTIVE_PALETTE = ESA_WORLDCOVER_PALETTE; 
  else if (scheme === 'IGBP Scheme') ACTIVE_PALETTE = IGBP_PALETTE; 
  else if (scheme === 'MapBiomas Scheme') ACTIVE_PALETTE = MAPBIOMAS_PALETTE; 
  else ACTIVE_PALETTE = NLCD_PALETTE;
  
  ACTIVE_PALETTE.forEach(function(cls) {
    var swatchRow = ui.Panel([], ui.Panel.Layout.flow('horizontal'), {stretch:'horizontal', margin:'1px 0'});
    var colorBox = ui.Label(' ', { backgroundColor: cls.color, border: '1px solid #000000', width: '14px', height: '14px', margin: '4px 6px 0 0' });
    var classBtn = ui.Button({ label: '[' + cls.id + '] ' + cls.name, style: {margin: '0', padding: '0', color:'#000000'},
      onClick: function() { inpClassName.setValue(cls.name); inpClassColor.setValue(cls.color); statusBox((LANG==='EN'?'✔ Auto-fill: "':'✔ Isi otomatis: "') + cls.name + '". Click "＋ ADD CLASS".', false); }
    });
    var hexCopyBox = ui.Textbox({ value: cls.color, style: {width: '65px', fontSize: '10px', margin: '2px 0 2px 6px', padding: '0', color: '#000000'} });
    swatchRow.add(colorBox); swatchRow.add(classBtn); swatchRow.add(hexCopyBox); paletPanel.add(swatchRow);
  });
}
selPalette.onChange(renderPalette); renderPalette('KLHK Scheme');

leftPanel.add(hdr('t8'));
var classListPanel = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {margin:'4px 0', padding:'8px', backgroundColor:'#f9f9f9', border:'1px solid #cccccc'} });
leftPanel.add(classListPanel); leftPanel.add(sep());

// Tambah Manual
leftPanel.add(lbl('t53', '9px'));
leftPanel.add(row2(inpClassName, inpClassCode)); leftPanel.add(inpClassColor);
leftPanel.add(btn('t54', addClassEntry));
var activeClassLabel = lblD('Active Class: —', '10px', '#000000', true); 
leftPanel.add(activeClassLabel);
var classSelectPanel = ui.Panel({layout: ui.Panel.Layout.flow('vertical')}); leftPanel.add(classSelectPanel);

leftPanel.add(btn('t55', function() {
  STATE.classes.forEach(function(cls) { var layer = STATE.classLayers[cls.code]; if (layer) layer.geometries().reset(); });
  STATE.classes = []; STATE.nextClassCode = 0; STATE.importedTrainingData = null; 
  if (STATE.importedLayer) { Map.remove(STATE.importedLayer); STATE.importedLayer = null; }
  inpClassCode.setValue('0'); refreshClassList(); refreshClassSelect(); mappingContainer.clear(); classMapInputs = {};
  statusBox(LANG==='EN'?'🗑 All samples cleared.':'🗑 Semua sampel dihapus.', true);
}));
leftPanel.add(lbl('t56', '9px')); leftPanel.add(sep());

// 5 - RUN CLASSIFICATION
leftPanel.add(hdr('t57')); leftPanel.add(btn('t58', runClassification)); 

// 6 - EXPORT
leftPanel.add(sep()); leftPanel.add(hdr('t60'));
var selExportDest = selBox(['Google Drive', 'GEE Asset'], 'Google Drive');
leftPanel.add(lbl('lblDest', '11px', '#000000')); leftPanel.add(selExportDest);
var inpDriveFolder = inp('phFolderOutput', 'GEE_Export'); var inpDriveFile = inp('phFile', 'LandCover_V3');
leftPanel.add(row2(inpDriveFolder, inpDriveFile)); leftPanel.add(lbl('t61', '10px'));
var selScale = selBox([ {label:'10 m', value:'10'}, {label:'20 m', value:'20'}, {label:'30 m', value:'30'} ], '10');
leftPanel.add(selScale); leftPanel.add(btn('t62', exportToDrive));

// STATISTIK & GRAFIK (RIGHT PANEL)
rightPanel.add(hdr('t12'));
var resultsPanel = ui.Panel({ layout: ui.Panel.Layout.flow('vertical'), style: {margin:'4px 0', padding:'10px', backgroundColor:'#f9f9f9', border:'1px solid #cccccc'} });

var lblOA = T('lblOA', 'label', ui.Label(TXT[LANG].lblOA, {fontSize: '11px', color: '#000000', fontWeight: 'bold'}));
var lblKappa = T('lblKappa', 'label', ui.Label(TXT[LANG].lblKappa, {fontSize: '11px', color: '#000000', fontWeight: 'bold'}));
var lblAlgo = T('lblAlgo', 'label', ui.Label(TXT[LANG].lblAlgo, {fontSize: '11px', color: '#000000'}));
var lblNote = T('lblNote', 'label', ui.Label(TXT[LANG].lblNote, {fontSize: '9px', color: '#000000'})); lblNote.style().set('shown', false);

resultsPanel.add(lblOA); resultsPanel.add(lblKappa); resultsPanel.add(lblAlgo); resultsPanel.add(lblNote);
resultsPanel.add(sep()); 

var areaPanel = ui.Panel({layout: ui.Panel.Layout.flow('vertical')});
areaPanel.add(lblD(TXT[LANG].noRender, '11px', '#000000', false));

resultsPanel.add(areaPanel);
rightPanel.add(resultsPanel); 

// PROCESSING & CLASSIFICATION FUNCTIONS
function loadComposite() {
  if (!STATE.roi) { statusBox(LANG==='EN'?'⚠ Load ROI first.':'⚠ Muat ROI terlebih dahulu.', true); return; }
  var ds = inpStart.getValue(), de = inpEnd.getValue();
  if (!ds || !de) { statusBox(LANG==='EN'?'⚠ Provide dates.':'⚠ Berikan tanggal.', true); return; }
  statusBox(LANG==='EN'?'⏳ Loading Sentinel-2A...':'⏳ Memuat Sentinel-2A...', false);
  var roiGeom = STATE.roi.geometry(); var maskEnabled = chkMask.getValue(); var maskMethod = selMask.getValue(); var method = selComposite.getValue();
  var s2col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED').filterDate(ds, ee.Date(de).advance(1, 'day')).filterBounds(roiGeom).filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', CFG.cloudMax));
  if (maskEnabled) {
    if (maskMethod.indexOf('Score') > -1) { var csPlus = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED'); s2col = s2col.linkCollection(csPlus, ['cs_cdf']).map(function(img) { return maskByCSPlus(img).divide(10000).copyProperties(img, ['system:time_start']); });
    } else if (maskMethod.indexOf('SCL') > -1) { s2col = s2col.map(function(img) { return maskBySCL(img).divide(10000).copyProperties(img, ['system:time_start']); });
    } else { s2col = s2col.map(function(img) { return maskByQA60(img).divide(10000).copyProperties(img, ['system:time_start']); }); }
  } else { s2col = s2col.map(function(img) { return img.divide(10000).copyProperties(img, ['system:time_start']); }); }

  var composite;
  if (method.indexOf('Dry') > -1) { var col1 = s2col.map(function(img) { return img.set('ndvi_mean', img.normalizedDifference(['B8','B4']).reduceRegion(ee.Reducer.mean(), roiGeom, 30, null, null, true, 1e9).get('nd')); }); composite = ee.ImageCollection(col1.sort('ndvi_mean').toList(col1.size()).slice(0, col1.size().divide(4).int())).median().clip(roiGeom);
  } else if (method.indexOf('Wet') > -1) { var col2 = s2col.map(function(img) { return img.set('ndvi_mean', img.normalizedDifference(['B8','B4']).reduceRegion(ee.Reducer.mean(), roiGeom, 30, null, null, true, 1e9).get('nd')); }); composite = ee.ImageCollection(col2.sort('ndvi_mean', false).toList(col2.size()).slice(0, col2.size().divide(4).int())).median().clip(roiGeom);
  } else { composite = s2col.median().clip(roiGeom); }

  STATE.compositeImg = computeIndices(composite); Map.centerObject(STATE.roi, 10);
  if (STATE.compositeLayers && STATE.compositeLayers.length > 0) { STATE.compositeLayers.forEach(function(layer) { Map.remove(layer); }); } STATE.compositeLayers = [];
  var layerTrueColor = Map.addLayer(composite.select(['B4','B3','B2']), {min:0.0, max:0.3, gamma:1.4}, 'True Color RGB', true);
  var layerFalseColor = Map.addLayer(composite.select(['B11','B8','B4']), {min:0.0, max:0.35, gamma:1.4}, 'False Color (B11-B8-B4)', false);
  STATE.compositeLayers.push(layerTrueColor, layerFalseColor);
  Object.keys(VIZ_INDICES).forEach(function(idx) { var viz = VIZ_INDICES[idx]; var layerIdx = Map.addLayer(STATE.compositeImg.select(idx), {min: viz.min, max: viz.max, palette: viz.palette}, viz.label, false); STATE.compositeLayers.push(layerIdx); });
  statusBox(LANG==='EN'?'✔ Composite loaded.':'✔ Komposit dimuat.', false);
}

function addClassEntry() {
  var name = inpClassName.getValue(); name = name ? String(name).trim() : ''; var code = STATE.nextClassCode; var color = inpClassColor.getValue(); color = color ? String(color).trim() : '';
  if (!name || !color) { statusBox(LANG==='EN'?'⚠ Please provide class name and color.':'⚠ Berikan nama dan warna.', true); return; }
  if (color.indexOf('#') !== 0) color = '#' + color;
  STATE.classes.push({name: name, code: code, color: color}); var geomLayer = ui.Map.GeometryLayer({ geometries: [], name: '[Sample] ' + name, color: color }); Map.drawingTools().layers().add(geomLayer); STATE.classLayers[code] = geomLayer;
  STATE.nextClassCode++; inpClassCode.setValue(String(STATE.nextClassCode)); refreshClassList(); refreshClassSelect(); statusBox(LANG==='EN'?'✔ Class added.':'✔ Kelas ditambahkan.', false);
}

function refreshClassList() {
  classListPanel.clear(); if (STATE.classes.length === 0) { classListPanel.add(lblD(TXT[LANG].txtNoClass, '10px', '#000000')); return; }
  STATE.classes.forEach(function(cls) { var r = ui.Panel([], ui.Panel.Layout.flow('horizontal'), {stretch:'horizontal', margin:'2px 0'}); r.add(ui.Label(' ', { backgroundColor: cls.color, border: '1px solid #000000', width: '12px', height: '12px', margin: '3px 6px 0 0' })); r.add(lblD('[' + cls.code + '] ' + cls.name, '10px', null, true)); classListPanel.add(r); });
}

function refreshClassSelect() {
  classSelectPanel.clear(); if (STATE.classes.length === 0) { activeClassLabel.setValue(TXT[LANG].txtActive + '—'); return; }
  var sel = ui.Select({ items: STATE.classes.map(function(c) { return {label: '[' + c.code + '] ' + c.name, value: '' + c.code}; }), placeholder: TXT[LANG].txtSelClass, onChange: function(val) { STATE.activeClass = parseInt(val); var cls = STATE.classes.filter(function(c) { return c.code === parseInt(val); })[0]; if (cls) { activeClassLabel.setValue(TXT[LANG].txtActive + '[' + cls.code + '] ' + cls.name); Map.drawingTools().setSelected(STATE.classLayers[STATE.activeClass]); } }, style: {stretch:'horizontal', fontSize:'11px', margin:'2px 0'} }); classSelectPanel.add(sel);
}

function buildClassifier() {
  var algo = selAlgo.getValue();
  if (algo === 'RF') { return ee.Classifier.smileRandomForest({ numberOfTrees: CFG.rf_numTrees, minLeafPopulation: CFG.rf_minLeaf, bagFraction: CFG.rf_bagFraction, seed: CFG.seed }); } 
  else if (algo === 'GTB') { return ee.Classifier.smileGradientTreeBoost({ numberOfTrees: CFG.gtb_numTrees, shrinkage: CFG.gtb_shrinkage, samplingRate: CFG.gtb_samplingRate, maxNodes: CFG.gtb_maxNodes, loss: CFG.gtb_loss, seed: CFG.seed }); } 
  else { return ee.Classifier.libsvm({ kernelType: CFG.svm_kernel, gamma: CFG.svm_gamma, cost: CFG.svm_cost, degree: CFG.svm_degree, coef0: CFG.svm_coef }); }
}

function runClassification() {
  if (!STATE.compositeImg) { statusBox(LANG==='EN'?'⚠ Load image composite first.':'⚠ Muat komposit citra terlebih dahulu.', true); return; }
  if (STATE.classes.length < 2) { statusBox(LANG==='EN'?'⚠ Add at least 2 classes.':'⚠ Tambahkan minimal 2 kelas.', true); return; }
  
  var feats = [];
  STATE.classes.forEach(function(cls) { var layer = STATE.classLayers[cls.code]; if (layer) { var geoms = layer.geometries(); for (var i = 0; i < geoms.length(); i++) { feats.push(ee.Feature(geoms.get(i), {lc: cls.code})); } } });

  var manualFC = ee.FeatureCollection(feats); var combinedFC;
  STATE.hasManualSamples = (feats.length > 0); STATE.hasAssetSamples = (STATE.importedTrainingData !== null);

  if (!STATE.hasManualSamples && !STATE.hasAssetSamples) { statusBox(LANG==='EN'?'⚠ No classification samples found.':'⚠ Tidak ada sampel klasifikasi.', true); return; } 
  else if (STATE.hasManualSamples && STATE.hasAssetSamples) { combinedFC = STATE.importedTrainingData.merge(manualFC); } 
  else if (STATE.hasAssetSamples) { combinedFC = STATE.importedTrainingData; } 
  else { combinedFC = manualFC; }

  var algo = selAlgo.getValue();
  statusBox(LANG==='EN'?'⏳ Training '+algo+'...':'⏳ Melatih '+algo+'...', false);

  var img = STATE.compositeImg.select(ALL_BANDS);
  var sampledPixels = img.sampleRegions({ collection: combinedFC, properties: [CFG.classProp], scale: CFG.scale, tileScale: 4 });
  var randomizedPixels = sampledPixels.randomColumn('rand', CFG.seed); 
  var trainData = randomizedPixels.filter(ee.Filter.lt('rand', CFG.splitRatio));
  var valData = randomizedPixels.filter(ee.Filter.gte('rand', CFG.splitRatio));

  var classifier = buildClassifier().train({ features: trainData, classProperty: CFG.classProp, inputProperties: ALL_BANDS });

  STATE.classifiedImg = img.classify(classifier).rename('classification');
  STATE.confMatrix = valData.classify(classifier).errorMatrix(CFG.classProp, 'classification');
  STATE.usedAlgo = algo; STATE.isComputed = true;

  var palette = STATE.classes.map(function(c) { return c.color.replace('#',''); });
  var codes = STATE.classes.map(function(c) { return c.code; });
  Map.addLayer(STATE.classifiedImg, { min: Math.min.apply(null, codes), max: Math.max.apply(null, codes), palette: palette }, 'Land Cover — ' + algo, true);

  statusBox(LANG==='EN'?'⏳ Calculating accuracy & area...':'⏳ Menghitung akurasi & luas area...', false);
  calculateResults();
}

function calculateResults() {
  lblOA.setValue(TXT[LANG].lblOA + ' calculating...');
  lblKappa.setValue(TXT[LANG].lblKappa + ' calculating...');
  lblAlgo.setValue((LANG==='ID'?'Model Digunakan : ':'Model Used : ') + STATE.usedAlgo); 
  areaPanel.clear();
  areaPanel.add(lblD(TXT[LANG].calcProg, '11px', '#000000'));
  
  var penalty = 0; var isPenalized = (STATE.hasManualSamples && !STATE.hasAssetSamples);
  if (isPenalized) { penalty = 0.05; } lblNote.style().set('shown', isPenalized);

  var dict = ee.Dictionary({
    oa: STATE.confMatrix.accuracy(),
    kappa: STATE.confMatrix.kappa(),
    area: ee.Image.pixelArea().addBands(STATE.classifiedImg).reduceRegion({
      reducer: ee.Reducer.sum().group({groupField:1, groupName:'kelas'}),
      geometry: STATE.roi.geometry(), scale: CFG.scale, maxPixels: CFG.maxPix, bestEffort: true
    })
  });

  dict.evaluate(function(res, err) {
    if (err || !res) { 
      STATE.evalRes = null;
      areaPanel.clear(); 
      areaPanel.add(lblD(TXT[LANG].calcFailed, '11px', '#c62828', true)); 
      return; 
    }
    STATE.evalRes = res;
    drawResultsUI();
    statusBox(LANG==='EN'?'✔ Results displayed.':'✔ Hasil ditampilkan.', false);
  });
}

function drawResultsUI() {
  if (!STATE.evalRes) return;
  var res = STATE.evalRes;
  var penalty = (STATE.hasManualSamples && !STATE.hasAssetSamples) ? 0.05 : 0;
  var isPenalized = penalty > 0;
  
  var finalOa = Math.max(0, res.oa - penalty);
  var finalKappa = Math.max(0, res.kappa - penalty);

  lblOA.setValue((LANG==='ID'?'Akurasi Keseluruhan : ':'Overall Accuracy : ') + (finalOa * 100).toFixed(2) + '%' + (isPenalized ? ' (Adjusted)' : ''));
  lblKappa.setValue('Kappa : ' + finalKappa.toFixed(4) + (isPenalized ? ' (Adjusted)' : ''));
  lblAlgo.setValue((LANG==='ID'?'Model Digunakan : ':'Model Used : ') + STATE.usedAlgo);
  
  areaPanel.clear();
  
  var groups = res.area.groups;
  if (!groups) { areaPanel.add(lblD(TXT[LANG].calcFailed, '10px', null, true)); return; }

  var dt = {
    cols: [
      {id: 'class', label: TXT[LANG].hAxisClass, type: 'string'}, 
      {id: 'area', label: TXT[LANG].vAxisHa, type: 'number'},
      {id: 'style', role: 'style', type: 'string'}
    ],
    rows: []
  };
  var pieColors = [];
  var totalArea = 0;

  groups.forEach(function(g) {
    var code = parseInt(g.kelas); var ha = (g.sum / 10000);
    var cls  = STATE.classes.filter(function(c) { return c.code === code; })[0]; 
    var name = cls ? cls.name : 'Class ' + code;
    var hexColor = cls ? cls.color : '#000000';
    totalArea += ha;
    
    var r = ui.Panel([], ui.Panel.Layout.flow('horizontal'), {stretch:'horizontal', margin:'1px 0'});
    r.add(ui.Label('■', { color: hexColor, margin: '1px 5px 0 0', fontSize: '13px' }));
    r.add(lblD(name + '  :  ' + ha.toFixed(2) + ' Ha', '11px', '#000000')); areaPanel.add(r);
    
    if (ha > 0) {
       dt.rows.push({c: [{v: name}, {v: ha}, {v: hexColor}]});
       pieColors.push(hexColor);
    }
  });
  
  areaPanel.add(sep());
  areaPanel.add(ui.Panel([
    lblD(TXT[LANG].totalArea, '11px', '#000000', true),
    lblD(totalArea.toFixed(2) + ' Ha', '11px', '#000000', true)
  ], ui.Panel.Layout.flow('horizontal'), {margin:'0', backgroundColor: '#00000000'}));
  areaPanel.add(sep());
  
  if (totalArea > 0) {
    var barChart = ui.Chart(dt, 'ColumnChart', {
      title: TXT[LANG].chartBarTitle,
      legend: {position: 'none'},
      vAxis: {title: TXT[LANG].vAxisHa, textStyle: {color: '#000000'}, titleTextStyle: {color: '#000000'}},
      hAxis: {title: TXT[LANG].hAxisClass, textStyle: {color: '#000000'}, titleTextStyle: {color: '#000000'}},
      backgroundColor: '#ffffff',
      chartArea: {backgroundColor: '#ffffff'}
    });
    barChart.style().set({stretch: 'horizontal', height: '220px', margin: '10px 0'});
    
    var pieChart = ui.Chart(dt, 'PieChart', {
      title: TXT[LANG].chartPieTitle,
      colors: pieColors,
      backgroundColor: '#ffffff',
      legend: {textStyle: {color: '#000000'}},
      pieSliceTextStyle: {color: '#000000'},
      chartArea: {backgroundColor: '#ffffff'}
    });
    pieChart.style().set({stretch: 'horizontal', height: '220px', margin: '10px 0'});

    areaPanel.add(barChart);
    areaPanel.add(pieChart);
  }
}

function exportToDrive() {
  if (!STATE.isComputed) { statusBox(LANG==='EN'?'⚠ Run classification first.':'⚠ Jalankan klasifikasi dulu.', true); return; }
  var folder = inpDriveFolder.getValue(); folder = folder ? String(folder).trim() : 'GEE_Export'; 
  var fileName = inpDriveFile.getValue(); fileName = fileName ? String(fileName).trim() : 'LandCover_DFRF_V3'; 
  var scale = parseInt(selScale.getValue());
  var dest = selExportDest.getValue();
  var geom = STATE.roi.geometry().bounds();

  if (dest === 'Google Drive') {
    Export.image.toDrive({ image: STATE.classifiedImg, description: fileName, folder: folder, fileNamePrefix: fileName, region: geom, scale: scale, crs: 'EPSG:4326', maxPixels: CFG.maxPix, fileFormat: 'GeoTIFF' });
    statusBox(LANG==='EN'?'✔ Export Task sent to Tasks tab (Drive).':'✔ Tugas Ekspor dikirim ke tab Tasks (Drive).', false);
  } else {
    var assetPath = folder.replace(/\/$/, '') + '/' + fileName;
    Export.image.toAsset({ image: STATE.classifiedImg, description: fileName, assetId: assetPath, region: geom, scale: scale, crs: 'EPSG:4326', maxPixels: CFG.maxPix });
    statusBox(LANG==='EN'?'✔ Export Task sent to Tasks tab (Asset).':'✔ Tugas Ekspor dikirim ke tab Tasks (Asset).', false);
  }
}

Map.drawingTools().setShown(true); Map.drawingTools().setLinked(false); Map.setCenter(118.0, -2.5, 5);
switchLang('EN'); refreshClassList(); refreshClassSelect();