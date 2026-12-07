// =============================================================================
// Sentinel-2 Land Cover Classifier (Google Earth Engine App)
// Author: Ridho Gustiawan (https://github.com/rdhgstwn)
// License: MIT
//
// Interactive land cover classification using Sentinel-2 SR Harmonized imagery
// with Random Forest (RF), Gradient Tree Boost (GTB), and SVM classifiers.
// Supports FAO GAUL 2015 boundaries, GEE Asset shapefiles, manual drawing,
// 16 spectral indices, 5 standard palette schemes, accuracy/area analytics,
// and GeoTIFF/Asset export (via GEE Code Editor).
// =============================================================================

// -----------------------------------------------------------------------------
// 1. CONFIGURATION & GLOBAL STATE
// -----------------------------------------------------------------------------
var CFG = {
  startDate: '2024-01-01',
  endDate: '2024-12-31',
  cloudMax: 20,
  classProp: 'lc',
  seed: 42,
  scale: 10,
  maxPix: 1e13,
  splitRatio: 0.7,
  rf_numTrees: 500,
  rf_minLeaf: 1,
  rf_bagFraction: 0.5,
  gtb_numTrees: 200,
  gtb_shrinkage: 0.05,
  gtb_samplingRate: 0.7,
  gtb_maxNodes: 5,
  gtb_loss: 'LeastAbsoluteDeviation',
  svm_kernel: 'RBF',
  svm_gamma: 0.5,
  svm_cost: 10,
  svm_degree: 3,
  svm_coef: 0.0
};

var STATE = {
  roi: null,
  roiLayer: null,
  classes: [],
  classLayers: {},
  compositeImg: null,
  compositeLayers: [],
  classifiedImg: null,
  classifiedLayer: null,
  confMatrix: null,
  activeClass: null,
  isComputed: false,
  usedAlgo: 'RF',
  nextClassCode: 0,
  importedTrainingData: null,
  importedLayer: null,
  hasManualSamples: false,
  hasAssetSamples: false,
  evalRes: null,
  rightPanelShown: true
};

// Design tokens (uses only GEE-supported ui.Widget.style() properties)
var THEME = {
  canvasBg:      '#F4F6F8',
  cardBg:        '#FFFFFF',
  subtleBg:      '#F8FAFC',
  headerBg:      '#0F172A',
  border:        '#E2E8F0',
  borderStrong:  '#CBD5E1',
  textPrimary:   '#0F172A',
  textSecondary: '#475569',
  textMuted:     '#64748B',
  textInverse:   '#FFFFFF',
  accent:        '#0F766E',
  accentDark:    '#115E59',
  accentSoft:    '#F0FDFA',
  accentPill:    '#CCFBF1',
  accentLink:    '#5EEAD4',
  successBg:     '#ECFDF5',
  successBorder: '#A7F3D0',
  successText:   '#065F46',
  warnBg:        '#FFFBEB',
  warnBorder:    '#FDE68A',
  warnText:      '#92400E',
  dangerBg:      '#FEF2F2',
  dangerBorder:  '#FECACA',
  dangerText:    '#B91C1C'
};

var S2_BANDS = ['B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B8A', 'B11', 'B12'];
var IDX_BACKEND = [
  'NDVI', 'EVI2', 'CAI', 'NDWI', 'GCVI', 'SAVI', 'PRI', 'HALL_COVER',
  'IRECI', 'NDRE', 'MNDWI', 'NDMI', 'NDBI', 'NBR', 'GVS', 'NDFI'
];
var ALL_BANDS = S2_BANDS.concat(IDX_BACKEND);

var VIZ_INDICES = {
  NDVI: {
    min: -0.1,
    max: 0.9,
    palette: ['#d73027', '#f46d43', '#ffffbf', '#74c476', '#1a9850'],
    label: 'NDVI — Vegetation Density'
  },
  NDWI: {
    min: -0.5,
    max: 0.5,
    palette: ['#8b4513', '#f5f5dc', '#4fc3f7', '#0277bd', '#01579b'],
    label: 'NDWI — Surface Water (McFeeters)'
  },
  NDMI: {
    min: -0.6,
    max: 0.6,
    palette: ['#d73027', '#ffffbf', '#313695'],
    label: 'NDMI — Vegetation Moisture'
  },
  NDBI: {
    min: -0.5,
    max: 0.5,
    palette: ['#1a9850', '#ffffbf', '#d73027'],
    label: 'NDBI — Built-up Index'
  }
};

// -----------------------------------------------------------------------------
// 2. STANDARD LAND COVER PALETTE SCHEMES
// -----------------------------------------------------------------------------
var KLHK_PALETTE = [
  {id: 1,  name: 'Primary Dryland Forest',     color: '#60E663'},
  {id: 2,  name: 'Secondary Dryland Forest',   color: '#72FF00'},
  {id: 3,  name: 'Primary Mangrove Forest',    color: '#8EA704'},
  {id: 4,  name: 'Secondary Mangrove Forest',  color: '#C1A700'},
  {id: 5,  name: 'Primary Swamp Forest',       color: '#60E663'},
  {id: 6,  name: 'Secondary Swamp Forest',     color: '#72FF00'},
  {id: 7,  name: 'Plantation Forest',          color: '#D3E598'},
  {id: 8,  name: 'Shrubland',                  color: '#EBC0A7'},
  {id: 9,  name: 'Swamp Shrubland',            color: '#EBC0A7'},
  {id: 10, name: 'Dryland Agriculture',        color: '#F6FFA7'},
  {id: 11, name: 'Mixed Dryland Agriculture',  color: '#EDF500'},
  {id: 12, name: 'Paddy Field',                color: '#A8D6FF'},
  {id: 13, name: 'Aquaculture / Fish Pond',    color: '#7AF4F4'},
  {id: 14, name: 'Transmigration Settlement',  color: '#728EA7'},
  {id: 15, name: 'Plantation',                 color: '#E5D298'},
  {id: 16, name: 'Settlement',                 color: '#686868'},
  {id: 17, name: 'Airport / Port',             color: '#D60073'},
  {id: 18, name: 'Open / Bare Land',           color: '#D60073'},
  {id: 19, name: 'Mining Area',                color: '#A70400'},
  {id: 20, name: 'Water Body',                 color: '#D4FCF7'},
  {id: 21, name: 'Swamp',                      color: '#98E5E5'},
  {id: 22, name: 'Savanna / Grassland',        color: '#D5FF02'},
  {id: 23, name: 'Clouds',                     color: '#D1D1D1'}
];

var MAPBIOMAS_PALETTE = [
  {id: 3,  name: 'Forest Formation',           color: '#1f8d49'},
  {id: 5,  name: 'Mangrove',                   color: '#04381d'},
  {id: 76, name: 'Peat Swamp Forest',          color: '#2f7360'},
  {id: 13, name: 'Other Non-Forest Natural',   color: '#d89f5c'},
  {id: 40, name: 'Paddy Field',                color: '#c71585'},
  {id: 35, name: 'Oil Palm',                   color: '#9065d0'},
  {id: 9,  name: 'Timber Plantation',          color: '#7a5900'},
  {id: 21, name: 'Other Agriculture',          color: '#ffefc3'},
  {id: 30, name: 'Mining',                     color: '#9c0027'},
  {id: 24, name: 'Urban Area',                 color: '#d4271e'},
  {id: 25, name: 'Other Non-Vegetated',        color: '#db4d4f'},
  {id: 31, name: 'Aquaculture',                color: '#091077'},
  {id: 33, name: 'River, Lake, Ocean',         color: '#2532e4'}
];

var NLCD_PALETTE = [
  {id: 11, name: 'Open Water',                    color: '#466b9f'},
  {id: 12, name: 'Perennial Ice/Snow',            color: '#d1def8'},
  {id: 21, name: 'Developed, Open Space',         color: '#dec5c5'},
  {id: 22, name: 'Developed, Low Intensity',      color: '#d99282'},
  {id: 23, name: 'Developed, Medium Intensity',   color: '#eb0000'},
  {id: 24, name: 'Developed, High Intensity',     color: '#ab0000'},
  {id: 31, name: 'Barren Land',                   color: '#b3ac9f'},
  {id: 41, name: 'Deciduous Forest',              color: '#68ab5f'},
  {id: 42, name: 'Evergreen Forest',              color: '#1c5f2c'},
  {id: 43, name: 'Mixed Forest',                  color: '#b5c58f'},
  {id: 51, name: 'Dwarf Scrub',                   color: '#af963c'},
  {id: 52, name: 'Shrub/Scrub',                   color: '#ccb879'},
  {id: 71, name: 'Grassland/Herbaceous',          color: '#dfdfc2'},
  {id: 72, name: 'Sedge/Herbaceous',              color: '#d1d182'},
  {id: 73, name: 'Lichens',                       color: '#a3cc51'},
  {id: 74, name: 'Moss',                          color: '#82ba9e'},
  {id: 81, name: 'Pasture/Hay',                   color: '#dcd939'},
  {id: 82, name: 'Cultivated Crops',              color: '#ab6c28'},
  {id: 90, name: 'Woody Wetlands',                color: '#b8d9eb'},
  {id: 95, name: 'Emergent Herbaceous Wetlands',  color: '#6c9fb8'}
];

var ESA_WORLDCOVER_PALETTE = [
  {id: 10,  name: 'Trees',                     color: '#006400'},
  {id: 20,  name: 'Shrubland',                 color: '#ffbb22'},
  {id: 30,  name: 'Grassland',                 color: '#ffff4c'},
  {id: 40,  name: 'Cropland',                  color: '#f096ff'},
  {id: 50,  name: 'Built-up',                  color: '#fa0000'},
  {id: 60,  name: 'Bare / Sparse vegetation',  color: '#b4b4b4'},
  {id: 70,  name: 'Snow and Ice',              color: '#f0f0f0'},
  {id: 80,  name: 'Permanent water bodies',    color: '#0064c8'},
  {id: 90,  name: 'Herbaceous wetland',        color: '#0096a0'},
  {id: 100, name: 'Mangroves',                 color: '#00cf75'},
  {id: 110, name: 'Moss and lichen',           color: '#fae6a0'}
];

var IGBP_PALETTE = [
  {id: 1,  name: 'Evergreen Needleleaf',       color: '#05450a'},
  {id: 2,  name: 'Evergreen Broadleaf',        color: '#086a10'},
  {id: 3,  name: 'Deciduous Needleleaf',       color: '#54a708'},
  {id: 4,  name: 'Deciduous Broadleaf',        color: '#78d203'},
  {id: 5,  name: 'Mixed Forest',               color: '#009900'},
  {id: 6,  name: 'Closed Shrublands',          color: '#c6b044'},
  {id: 7,  name: 'Open Shrublands',            color: '#dcd159'},
  {id: 8,  name: 'Woody Savannas',             color: '#dade48'},
  {id: 9,  name: 'Savannas',                   color: '#fbff13'},
  {id: 10, name: 'Grasslands',                 color: '#b6ff05'},
  {id: 11, name: 'Permanent Wetlands',         color: '#27ff87'},
  {id: 12, name: 'Croplands',                  color: '#c24f44'},
  {id: 13, name: 'Urban and Built-Up',         color: '#a5a5a5'},
  {id: 14, name: 'Cropland/Natural Mosaic',    color: '#ff6d4c'},
  {id: 15, name: 'Snow and Ice',               color: '#69fff8'},
  {id: 16, name: 'Barren',                     color: '#f9ffa4'},
  {id: 17, name: 'Water',                      color: '#1c0dff'}
];

var ACTIVE_PALETTE = KLHK_PALETTE;

// -----------------------------------------------------------------------------
// 3. SPECTRAL PROCESSING & CLOUD MASKING
// -----------------------------------------------------------------------------
function computeIndices(img) {
  var B2  = img.select('B2');
  var B3  = img.select('B3');
  var B4  = img.select('B4');
  var B5  = img.select('B5');
  var B6  = img.select('B6');
  var B7  = img.select('B7');
  var B8  = img.select('B8');
  var B8A = img.select('B8A');
  var B11 = img.select('B11');
  var B12 = img.select('B12');

  var NDVI       = B8.subtract(B4).divide(B8.add(B4)).rename('NDVI');
  var EVI2       = B8.subtract(B4).multiply(2.5).divide(B8.add(B4.multiply(2.4)).add(1)).rename('EVI2');
  var CAI        = B12.divide(B11.max(1e-6)).rename('CAI');
  // NDWI (McFeeters, 1996) for surface water; distinct from NDMI below
  var NDWI       = B3.subtract(B8).divide(B3.add(B8)).rename('NDWI');
  var GCVI       = B8.divide(B3.max(1e-6)).subtract(1).rename('GCVI');
  var SAVI       = B8.subtract(B4).multiply(1.5).divide(B8.add(B4).add(0.5)).rename('SAVI');
  // Broadband blue/green proxy for PRI
  var PRI        = B2.subtract(B3).divide(B2.add(B3)).rename('PRI');
  var HALL_COVER = B4.multiply(-0.017).add(B8.multiply(-0.007)).add(B12.multiply(-0.079)).add(5.22).rename('HALL_COVER');
  var IRECI      = B7.subtract(B4).divide(B5.divide(B6.max(1e-6)).max(1e-6)).rename('IRECI');
  var NDRE       = B8A.subtract(B5).divide(B8A.add(B5)).rename('NDRE');
  var MNDWI      = B3.subtract(B11).divide(B3.add(B11)).rename('MNDWI');
  // NDMI (Gao, 1996) for canopy/leaf water content
  var NDMI       = B8.subtract(B11).divide(B8.add(B11)).rename('NDMI');
  var NDBI       = B11.subtract(B8).divide(B11.add(B8)).rename('NDBI');
  var NBR        = B8.subtract(B12).divide(B8.add(B12)).rename('NBR');
  // Lightweight NDVI/NBR-based proxy for fractional greenness & NDFI
  var GVS        = NDVI.multiply(100).divide(NDVI.abs().multiply(100).add(NBR.abs().multiply(100)).add(1)).rename('GVS');
  var npvProxy   = NDVI.multiply(-1).add(1);
  var NDFI       = GVS.subtract(npvProxy).divide(GVS.add(npvProxy).max(1e-6)).rename('NDFI');

  return img.addBands([
    NDVI, EVI2, CAI, NDWI, GCVI, SAVI, PRI, HALL_COVER,
    IRECI, NDRE, MNDWI, NDMI, NDBI, NBR, GVS, NDFI
  ]);
}

function maskByCSPlus(image) {
  return image.updateMask(image.select('cs_cdf').gte(0.60));
}

function maskBySCL(image) {
  var scl = image.select('SCL');
  return image.updateMask(
    scl.neq(3).and(scl.neq(7)).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10)).and(scl.neq(11))
  );
}

function maskByQA60(image) {
  var qa = image.select('QA60');
  return image.updateMask(
    qa.bitwiseAnd(1 << 10).eq(0).and(qa.bitwiseAnd(1 << 11).eq(0))
  );
}

function getRandomColor() {
  var palette = [
    '#0F766E', '#15803D', '#B45309', '#1D4ED8', '#B91C1C',
    '#7E22CE', '#0369A1', '#4D7C0F', '#BE123C', '#C2410C'
  ];
  return palette[Math.floor(Math.random() * palette.length)];
}

// -----------------------------------------------------------------------------
// 4. BILINGUAL DICTIONARY (EN / ID)
// -----------------------------------------------------------------------------
var LANG = 'EN';
var langElems = [];

var TXT = {
  EN: {
    appTitle:       'Sentinel-2 Land Cover Classifier',
    appSub:         'Interactive RF, GTB & SVM Classification',
    authorPrefix:   'Author:',
    secAoi:         'Area of Interest (AOI)',
    lblAoiSrc:      'Boundary Source',
    optPublic:      'Public Admin Boundaries (FAO GAUL 2015)',
    optAsset:       'GEE Asset / Project Shapefile',
    lblAdminLvl:    'Administrative Level',
    optLvl1:        'Province / State (Level 1)',
    optLvl2:        'District / City (Level 2)',
    optLvl0:        'Country (Level 0)',
    lblAdminSearch: 'Region Name',
    phAdmin:        'e.g. Jawa Barat, Bogor, Indonesia',
    btnSearchAdmin: 'Search & Load Boundary',
    lblAssetFolder: 'GEE Asset Folder / Project',
    phAssetFolder:  'projects/<your-project>/assets',
    btnRefresh:     'Refresh',
    lblSelectRoi:   'Boundary Asset (FeatureCollection)',
    btnLoadAsset:   'Load Selected Asset',
    selEmpty:       '-- Click Refresh to list assets --',
    lblManualDraw:  'Or Draw Custom Boundary',
    btnPoly:        'Draw Polygon',
    btnRect:        'Draw Rectangle',
    btnClearAoi:    'Clear AOI',

    secS2:          'Sentinel-2 Composite',
    lblDateRange:   'Date Range (YYYY-MM-DD)',
    lblCloudMax:    'Max Scene Cloud Cover',
    chkMask:        'Apply Pixel Cloud Masking',
    lblMaskMethod:  'Cloud Masking Algorithm',
    optMaskCS:      'Cloud Score+ (Pasquarella et al., 2023)',
    optMaskSCL:     'SCL — Scene Classification Layer (ESA)',
    optMaskQA:      'QA60 — Cloud & Cirrus Bitmask',
    lblCompMethod:  'Compositing Strategy',
    optCompMed:     'Annual Median (Default)',
    optCompDry:     'Dry Season (Lowest NDVI Quartile)',
    optCompWet:     'Wet Season (Highest NDVI Quartile)',
    btnLoadComp:    'Load Sentinel-2 Composite',

    secModel:       'Classifier & Hyperparameters',
    lblAlgo:        'Algorithm',
    lblRfTitle:     'Random Forest Parameters',
    lblTrees:       'Number of Trees',
    lblMinLeaf:     'Min Leaf Population',
    lblBagFrac:     'Bag Fraction',
    lblGtbTitle:    'Gradient Tree Boost Parameters',
    lblShrinkage:   'Shrinkage (Learning Rate)',
    lblSampRate:    'Sampling Rate',
    lblMaxNodes:    'Max Nodes',
    lblLoss:        'Loss Function',
    lblSvmTitle:    'Support Vector Machine Parameters',
    lblKernel:      'Kernel Type',
    lblCost:        'Cost (C)',
    lblGamma:       'Gamma',
    lblDegree:      'Polynomial Degree',
    lblCoef0:       'Coef0',
    lblSplit:       'Train / Validation Split',

    secClasses:     'Classes & Training Samples',
    chkImportShp:   'Import training samples from GEE Asset (optional)',
    lblSampleAsset: 'Sample Asset (FeatureCollection)',
    selSampleEmpty: '-- Refresh folder to select sample asset --',
    btnReadCols:    'Read Attribute Columns',
    selCodeEmpty:   '-- Code Column --',
    selNameEmpty:   '-- Label Column --',
    btnExtractCls:  'Extract Unique Classes',
    btnImportCls:   'Save & Import Samples',
    lblPalette:     'Preset Color Palette',
    lblPaletteHint: 'Click any preset class below to auto-fill Name & Hex color.',
    lblActiveLeg:   'Active Classes',
    lblManualAdd:   'Add Class Manually',
    phClass:        'Class name',
    phCode:         'Auto code',
    phColor:        'Hex color (e.g. #006400)',
    btnAddClass:    '+ Add Class',
    lblDigitizeTip: 'Select active class below, then draw points/polygons on the map:',
    btnClearAll:    'Clear All Classes & Samples',

    secRun:         'Run Classification',
    btnRun:         'Run Classification',

    secExport:      'Export Result (Code Editor)',
    lblExportNote:  'Requires running this script in GEE Code Editor (Tasks tab).',
    lblDest:        'Export Destination',
    optDrive:       'Google Drive (GeoTIFF)',
    optGeeAsset:    'GEE Asset',
    phOutFolder:    'Drive folder / Asset path',
    phOutFile:      'Filename',
    lblScale:       'Spatial Resolution',
    btnExport:      'Submit Export Task',

    resTitle:       'Analytics & Results',
    resSub:         'Validation metrics & class area breakdown',
    kpiOa:          'Overall Accuracy',
    kpiKappa:       'Kappa',
    kpiModel:       'Classifier',
    valInternalNote:'Internal train/validation split only (no external field-validation dataset loaded).',
    emptyTitle:     'Quick Start Guide',
    emptyStep1:     'Load an AOI boundary (FAO GAUL / Asset) or draw on the map.',
    emptyStep2:     'Set dates, cloud mask, and load the Sentinel-2 composite.',
    emptyStep3:     'Add at least 2 classes and digitize or import training samples.',
    emptyStep4:     'Run classification to view accuracy metrics and area charts.',
    calcProg:       'Computing accuracy metrics and class areas...',
    calcFailed:     'Calculation failed',
    totalArea:      'Total Classified Area',
    chartBarTitle:  'Area per Class (Ha)',
    chartPieTitle:  'Land Cover Proportion',
    hAxisClass:     'Class',
    vAxisHa:        'Hectares',
    lblC:           'Code',
    lblN:           'Class Label',
    lblH:           'Hex',
    txtNoClass:     'No classes defined yet.',
    txtSelClass:    'Select class to digitize...',
    txtActive:      'Active Drawing Class: ',
    btnToggleHide:  'Hide Analytics',
    btnToggleShow:  'Show Analytics',
    statusReady:    'Ready — select or draw an Area of Interest (AOI).'
  },
  ID: {
    appTitle:       'Klasifikasi Tutupan Lahan Sentinel-2',
    appSub:         'Klasifikasi Interaktif RF, GTB & SVM',
    authorPrefix:   'Penulis:',
    secAoi:         'Area of Interest (AOI)',
    lblAoiSrc:      'Sumber Batas Wilayah',
    optPublic:      'Batas Admin Publik (FAO GAUL 2015)',
    optAsset:       'Aset GEE / Shapefile Proyek',
    lblAdminLvl:    'Tingkat Administrasi',
    optLvl1:        'Provinsi (Level 1)',
    optLvl2:        'Kabupaten / Kota (Level 2)',
    optLvl0:        'Negara (Level 0)',
    lblAdminSearch: 'Nama Wilayah',
    phAdmin:        'cth: Jawa Barat, Bogor, Indonesia',
    btnSearchAdmin: 'Cari & Muat Batas Wilayah',
    lblAssetFolder: 'Folder Aset GEE / Proyek',
    phAssetFolder:  'projects/<proyek-anda>/assets',
    btnRefresh:     'Refresh',
    lblSelectRoi:   'Aset Batas (FeatureCollection)',
    btnLoadAsset:   'Muat Aset Terpilih',
    selEmpty:       '-- Klik Refresh untuk memuat aset --',
    lblManualDraw:  'Atau Gambar Batas Manual',
    btnPoly:        'Gambar Poligon',
    btnRect:        'Gambar Kotak',
    btnClearAoi:    'Bersihkan AOI',

    secS2:          'Komposit Citra Sentinel-2',
    lblDateRange:   'Rentang Tanggal (YYYY-MM-DD)',
    lblCloudMax:    'Batas Tutupan Awan Maks.',
    chkMask:        'Aktifkan Masking Awan Piksel',
    lblMaskMethod:  'Algoritma Masking Awan',
    optMaskCS:      'Cloud Score+ (Pasquarella et al., 2023)',
    optMaskSCL:     'SCL — Scene Classification Layer (ESA)',
    optMaskQA:      'QA60 — Bitmask Awan & Sirus',
    lblCompMethod:  'Strategi Komposit',
    optCompMed:     'Median Tahunan (Default)',
    optCompDry:     'Musim Kemarau (Kuartil NDVI Terendah)',
    optCompWet:     'Musim Hujan (Kuartil NDVI Tertinggi)',
    btnLoadComp:    'Muat Komposit Sentinel-2',

    secModel:       'Model & Hyperparameter',
    lblAlgo:        'Algoritma',
    lblRfTitle:     'Parameter Random Forest',
    lblTrees:       'Jumlah Pohon',
    lblMinLeaf:     'Min Sampel Daun',
    lblBagFrac:     'Fraksi Bag',
    lblGtbTitle:    'Parameter Gradient Tree Boost',
    lblShrinkage:   'Shrinkage (Laju Belajar)',
    lblSampRate:    'Rasio Sampel',
    lblMaxNodes:    'Maksimum Node',
    lblLoss:        'Fungsi Loss',
    lblSvmTitle:    'Parameter Support Vector Machine',
    lblKernel:      'Tipe Kernel',
    lblCost:        'Biaya (C)',
    lblGamma:       'Gamma',
    lblDegree:      'Derajat Polinomial',
    lblCoef0:       'Coef0',
    lblSplit:       'Rasio Latih / Validasi',

    secClasses:     'Kelas & Sampel Training',
    chkImportShp:   'Impor sampel training dari Aset GEE (opsional)',
    lblSampleAsset: 'Aset Sampel (FeatureCollection)',
    selSampleEmpty: '-- Refresh folder untuk memilih aset sampel --',
    btnReadCols:    'Baca Kolom Atribut',
    selCodeEmpty:   '-- Kolom Kode --',
    selNameEmpty:   '-- Kolom Label --',
    btnExtractCls:  'Ekstrak Kelas Unik',
    btnImportCls:   'Simpan & Impor Sampel',
    lblPalette:     'Skema Palet Warna',
    lblPaletteHint: 'Klik kelas di bawah untuk mengisi otomatis Nama & Warna Hex.',
    lblActiveLeg:   'Daftar Kelas Aktif',
    lblManualAdd:   'Tambah Kelas Manual',
    phClass:        'Nama kelas',
    phCode:         'Kode otomatis',
    phColor:        'Warna Hex (cth: #006400)',
    btnAddClass:    '+ Tambah Kelas',
    lblDigitizeTip: 'Pilih kelas aktif di bawah, lalu digitasi titik/poligon di peta:',
    btnClearAll:    'Hapus Semua Kelas & Sampel',

    secRun:         'Jalankan Klasifikasi',
    btnRun:         'Jalankan Klasifikasi',

    secExport:      'Ekspor Hasil (Code Editor)',
    lblExportNote:  'Memerlukan eksekusi script di GEE Code Editor (tab Tasks).',
    lblDest:        'Tujuan Ekspor',
    optDrive:       'Google Drive (GeoTIFF)',
    optGeeAsset:    'Aset GEE',
    phOutFolder:    'Folder Drive / Path Aset',
    phOutFile:      'Nama file',
    lblScale:       'Resolusi Spasial',
    btnExport:      'Kirim Tugas Ekspor',

    resTitle:       'Statistik & Hasil',
    resSub:         'Metrik validasi & rincian luas tutupan lahan',
    kpiOa:          'Akurasi Keseluruhan',
    kpiKappa:       'Kappa',
    kpiModel:       'Model',
    valInternalNote:'Validasi berbasis split internal (tanpa data validasi lapangan eksternal).',
    emptyTitle:     'Panduan Singkat',
    emptyStep1:     'Muat batas AOI (FAO GAUL / Aset) atau gambar manual di peta.',
    emptyStep2:     'Atur tanggal, cloud masking, lalu muat komposit Sentinel-2.',
    emptyStep3:     'Tambah minimal 2 kelas lalu digitasi atau impor sampel training.',
    emptyStep4:     'Jalankan klasifikasi untuk melihat akurasi dan grafik luas.',
    calcProg:       'Menghitung akurasi dan luas tiap kelas...',
    calcFailed:     'Perhitungan gagal',
    totalArea:      'Total Luas Terklasifikasi',
    chartBarTitle:  'Luas per Kelas (Ha)',
    chartPieTitle:  'Proporsi Tutupan Lahan',
    hAxisClass:     'Kelas',
    vAxisHa:        'Hektar',
    lblC:           'Kode',
    lblN:           'Label Kelas',
    lblH:           'Hex',
    txtNoClass:     'Belum ada kelas yang ditambahkan.',
    txtSelClass:    'Pilih kelas untuk digitasi...',
    txtActive:      'Kelas Digitasi Aktif: ',
    btnToggleHide:  'Sembunyikan Hasil',
    btnToggleShow:  'Tampilkan Hasil',
    statusReady:    'Siap — pilih atau gambar Area of Interest (AOI).'
  }
};

// -----------------------------------------------------------------------------
// 5. UI COMPONENT HELPERS
// -----------------------------------------------------------------------------
function T(id, type, widget) {
  langElems.push({id: id, type: type, w: widget});
  return widget;
}

function lbl(id, sz, col, bold, margin) {
  return T(id, 'label', ui.Label(TXT[LANG][id] || id, {
    fontSize: sz || '11px',
    color: col || THEME.textPrimary,
    fontWeight: bold ? 'bold' : 'normal',
    margin: margin || '4px 0 2px 0',
    backgroundColor: '#00000000'
  }));
}

function lblD(text, sz, col, bold, margin) {
  return ui.Label(text, {
    fontSize: sz || '11px',
    color: col || THEME.textPrimary,
    fontWeight: bold ? 'bold' : 'normal',
    margin: margin || '2px 0',
    backgroundColor: '#00000000'
  });
}

function fieldLbl(id) {
  return lbl(id, '10.5px', THEME.textSecondary, true, '7px 0 2px 0');
}

function btn(id, fn, variant, fixedWidth) {
  var style = {
    margin: '4px 0 2px 0',
    fontSize: '11px',
    fontWeight: 'bold',
    color: THEME.textPrimary
  };
  if (fixedWidth) {
    style.width = fixedWidth;
  } else {
    style.stretch = 'horizontal';
  }
  if (variant === 'primary') {
    style.color = THEME.accentDark;
    style.backgroundColor = THEME.accentSoft;
    style.border = '1px solid ' + THEME.accent;
    style.borderRadius = '5px';
    style.margin = '7px 0 2px 0';
  } else if (variant === 'danger') {
    style.color = THEME.dangerText;
    style.backgroundColor = THEME.dangerBg;
    style.border = '1px solid ' + THEME.dangerBorder;
    style.borderRadius = '5px';
    style.margin = '5px 0 2px 0';
  } else {
    style.fontWeight = 'normal';
    style.color = THEME.textPrimary;
  }
  return T(id, 'button', ui.Button({
    label: TXT[LANG][id] || id,
    style: style,
    onClick: fn
  }));
}

function inp(id, val, fixedWidth) {
  var style = {
    margin: '2px 0',
    fontSize: '11px',
    color: THEME.textPrimary
  };
  if (fixedWidth) {
    style.width = fixedWidth;
  } else {
    style.stretch = 'horizontal';
  }
  return T(id, 'textbox', ui.Textbox({
    placeholder: TXT[LANG][id] || id,
    value: val || '',
    style: style
  }));
}

function chk(id, val) {
  return T(id, 'checkbox', ui.Checkbox({
    label: TXT[LANG][id] || id,
    value: val,
    style: {
      fontSize: '11px',
      margin: '6px 0 2px 0',
      color: THEME.textPrimary,
      fontWeight: 'bold',
      backgroundColor: '#00000000'
    }
  }));
}

function sep(margin) {
  return ui.Label('', {
    backgroundColor: THEME.border,
    height: '1px',
    margin: margin || '8px 0',
    stretch: 'horizontal',
    padding: '0'
  });
}

function sldr(mn, mx, v, st) {
  return ui.Slider({
    min: mn,
    max: mx,
    value: v,
    step: st,
    style: {stretch: 'horizontal', margin: '1px 0 4px 0', backgroundColor: '#00000000'}
  });
}

function selBox(items, val) {
  return ui.Select({
    items: items,
    value: val,
    style: {stretch: 'horizontal', fontSize: '11px', margin: '2px 0'}
  });
}

function row2(a, b, gapMargin) {
  a.style().set('margin', gapMargin || '2px 4px 2px 0');
  b.style().set('margin', '2px 0 2px 4px');
  return ui.Panel([a, b], ui.Panel.Layout.flow('horizontal'), {
    stretch: 'horizontal',
    margin: '0',
    backgroundColor: '#00000000'
  });
}

function makeCard(stepNum, titleId) {
  var card = ui.Panel({
    layout: ui.Panel.Layout.flow('vertical'),
    style: {
      backgroundColor: THEME.cardBg,
      border: '1px solid ' + THEME.border,
      borderRadius: '8px',
      padding: '11px 12px',
      margin: '0 0 10px 0',
      stretch: 'horizontal'
    }
  });
  if (titleId) {
    var headerRow = ui.Panel({
      layout: ui.Panel.Layout.flow('horizontal'),
      style: {margin: '0 0 6px 0', backgroundColor: '#00000000'}
    });
    if (stepNum) {
      headerRow.add(ui.Label(String(stepNum), {
        fontSize: '10px',
        fontWeight: 'bold',
        color: THEME.accentDark,
        backgroundColor: THEME.accentPill,
        padding: '2px 7px',
        borderRadius: '10px',
        margin: '1px 7px 0 0'
      }));
    }
    headerRow.add(lbl(titleId, '12px', THEME.textPrimary, true, '1px 0 0 0'));
    card.add(headerRow);
  }
  return card;
}

function makeSliderRow(labelId, initValText, sliderWidget) {
  var container = ui.Panel({
    layout: ui.Panel.Layout.flow('vertical'),
    style: {margin: '4px 0 2px 0', backgroundColor: '#00000000'}
  });
  var topRow = ui.Panel({
    layout: ui.Panel.Layout.flow('horizontal'),
    style: {stretch: 'horizontal', margin: '0', backgroundColor: '#00000000'}
  });
  var titleLbl = lbl(labelId, '10.5px', THEME.textSecondary, true, '0 6px 0 0');
  var valLbl = ui.Label(initValText, {
    fontSize: '10.5px',
    fontWeight: 'bold',
    color: THEME.accentDark,
    margin: '0',
    backgroundColor: '#00000000'
  });
  topRow.add(titleLbl);
  topRow.add(valLbl);
  container.add(topRow);
  container.add(sliderWidget);
  return {panel: container, valueLabel: valLbl};
}

// Helper to keep bilingual select dropdowns synced by stable option values
function syncSelectLabels(selectWidget, optionsSpec) {
  var currentVal = selectWidget.getValue();
  var items = optionsSpec.map(function(opt) {
    return {label: TXT[LANG][opt.key], value: opt.value};
  });
  var nextVal = items.some(function(it) { return it.value === currentVal; })
    ? currentVal
    : items[0].value;
  selectWidget.setValue(null, false);
  selectWidget.items().reset(items);
  selectWidget.setValue(nextVal, false);
}

// -----------------------------------------------------------------------------
// 6. ROOT LAYOUT & MAP CONFIGURATION
// -----------------------------------------------------------------------------
var mainMap = ui.root.widgets().get(0);
ui.root.clear();
ui.root.setLayout(ui.Panel.Layout.flow('horizontal'));

var leftPanel = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    width: '350px',
    padding: '12px',
    backgroundColor: THEME.canvasBg,
    border: '1px solid ' + THEME.border
  }
});

var rightPanel = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    width: '330px',
    padding: '12px',
    backgroundColor: THEME.canvasBg,
    border: '1px solid ' + THEME.border
  }
});

ui.root.add(leftPanel);
ui.root.add(mainMap);
ui.root.add(rightPanel);

Map.style().set({cursor: 'crosshair'});
Map.setOptions('HYBRID');
Map.setControlVisibility({
  layerList: true,
  mapTypeControl: true,
  drawingToolsControl: true,
  scaleControl: true
});
Map.setCenter(118.0, -2.5, 5);

var drawingTools = Map.drawingTools();
drawingTools.setLinked(false);
while (drawingTools.layers().length() > 0) {
  drawingTools.layers().remove(drawingTools.layers().get(0));
}
drawingTools.layers().add(ui.Map.GeometryLayer({geometries: [], name: 'AOI', color: '#0F766E'}));

// Floating Map Status Banner (Top-Left)
var statusLabel = ui.Label(TXT[LANG].statusReady, {
  fontSize: '11px',
  fontWeight: 'bold',
  color: THEME.textPrimary,
  margin: '0',
  padding: '4px 8px',
  backgroundColor: '#00000000'
});

var statusPanel = ui.Panel({
  widgets: [statusLabel],
  style: {
    position: 'top-left',
    padding: '2px 4px',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    border: '1px solid ' + THEME.borderStrong,
    borderRadius: '8px',
    shown: true
  }
});
mainMap.add(statusPanel);

function statusBox(msg, level) {
  // level: false / 'info' | true / 'error' | 'success' | 'warn'
  statusLabel.setValue(String(msg));
  if (level === true || level === 'error') {
    statusPanel.style().set('backgroundColor', THEME.dangerBg);
    statusPanel.style().set('border', '1px solid ' + THEME.dangerBorder);
    statusLabel.style().set('color', THEME.dangerText);
  } else if (level === 'success') {
    statusPanel.style().set('backgroundColor', THEME.successBg);
    statusPanel.style().set('border', '1px solid ' + THEME.successBorder);
    statusLabel.style().set('color', THEME.successText);
  } else if (level === 'warn') {
    statusPanel.style().set('backgroundColor', THEME.warnBg);
    statusPanel.style().set('border', '1px solid ' + THEME.warnBorder);
    statusLabel.style().set('color', THEME.warnText);
  } else {
    statusPanel.style().set('backgroundColor', 'rgba(255, 255, 255, 0.96)');
    statusPanel.style().set('border', '1px solid ' + THEME.borderStrong);
    statusLabel.style().set('color', THEME.textPrimary);
  }
}

// Floating Map Toolbar (Top-Right: Language Switcher + Analytics Drawer Toggle)
var btnEN = ui.Button({
  label: 'EN',
  style: {margin: '0 2px', padding: '0', fontSize: '11px', fontWeight: 'bold', color: THEME.accentDark},
  onClick: function() { switchLang('EN'); }
});
var btnID = ui.Button({
  label: 'ID',
  style: {margin: '0 4px 0 2px', padding: '0', fontSize: '11px', fontWeight: 'normal', color: THEME.textSecondary},
  onClick: function() { switchLang('ID'); }
});
var btnToggleResults = ui.Button({
  label: TXT[LANG].btnToggleHide,
  style: {margin: '0 2px', padding: '0', fontSize: '11px', fontWeight: 'bold', color: THEME.textPrimary},
  onClick: function() {
    STATE.rightPanelShown = !STATE.rightPanelShown;
    rightPanel.style().set('shown', STATE.rightPanelShown);
    btnToggleResults.setLabel(STATE.rightPanelShown ? TXT[LANG].btnToggleHide : TXT[LANG].btnToggleShow);
  }
});

var mapToolbar = ui.Panel({
  widgets: [btnEN, btnID, btnToggleResults],
  layout: ui.Panel.Layout.flow('horizontal'),
  style: {
    position: 'top-right',
    padding: '4px 6px',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: '8px',
    border: '1px solid ' + THEME.borderStrong
  }
});
mainMap.add(mapToolbar);

// -----------------------------------------------------------------------------
// 7. SHARED ASSET SCANNER UTILITY
// -----------------------------------------------------------------------------
function fetchAssetsToDropdown(inputName, dropdownWidget, emptyTextKey) {
  var fallbackKey = emptyTextKey || 'selEmpty';
  if (!inputName) {
    statusBox(
      LANG === 'EN'
        ? 'Enter a GEE project or asset folder path first.'
        : 'Masukkan path proyek atau folder aset GEE terlebih dahulu.',
      'warn'
    );
    return;
  }
  var loadTxt = LANG === 'ID' ? 'Memuat aset...' : 'Loading assets...';
  dropdownWidget.items().reset([loadTxt]);
  dropdownWidget.setValue(loadTxt, false);

  var cleaned = inputName.replace(/['"]/g, '').trim().replace(/\/$/, '');
  var possiblePaths = [];
  if (cleaned.indexOf('/') > -1) {
    possiblePaths.push(cleaned);
    if (cleaned.indexOf('projects/') !== 0 && cleaned.indexOf('users/') !== 0) {
      var parts = cleaned.split('/');
      var rootAcc = parts[0];
      var subFolder = parts.slice(1).join('/');
      possiblePaths.push('projects/' + rootAcc + '/assets/' + subFolder);
      possiblePaths.push('users/' + cleaned);
    }
  } else {
    possiblePaths.push('projects/' + cleaned + '/assets');
    possiblePaths.push('users/' + cleaned);
  }

  function tryPath(index) {
    if (index >= possiblePaths.length) {
      statusBox(
        LANG === 'EN'
          ? 'No FeatureCollection assets found. In GEE Apps, private assets require GEE Code Editor.'
          : 'Aset FeatureCollection tidak ditemukan. Aset pribadi memerlukan GEE Code Editor.',
        'error'
      );
      dropdownWidget.items().reset([TXT[LANG][fallbackKey]]);
      dropdownWidget.setValue(TXT[LANG][fallbackKey], false);
      return;
    }
    var currentPath = possiblePaths[index];
    statusBox((LANG === 'EN' ? 'Scanning: ' : 'Memindai: ') + currentPath + '...', 'info');

    ee.data.getList({id: currentPath}, function(list, err) {
      if (err || !list) {
        tryPath(index + 1);
      } else {
        var tables = [];
        list.forEach(function(asset) {
          var t = String(asset.type).toUpperCase();
          if (t === 'TABLE' || t === 'FEATURECOLLECTION' || t === 'FEATURE_COLLECTION') {
            tables.push(asset.id);
          }
        });
        if (tables.length === 0) {
          tryPath(index + 1);
        } else {
          dropdownWidget.items().reset(tables);
          dropdownWidget.setValue(tables[0], false);
          statusBox(
            (LANG === 'EN' ? 'Found ' : 'Ditemukan ') + tables.length +
            (LANG === 'EN' ? ' vector assets.' : ' aset vektor.'),
            'success'
          );
        }
      }
    });
  }
  tryPath(0);
}

function resetAoiDrawingLayers() {
  var drawLayers = Map.drawingTools().layers();
  var classLayerNames = STATE.classes.map(function(c) { return '[Sample] ' + c.name; });
  for (var i = drawLayers.length() - 1; i >= 0; i--) {
    var l = drawLayers.get(i);
    if (classLayerNames.indexOf(l.getName()) === -1) {
      drawLayers.remove(l);
    }
  }
  drawingTools.layers().add(ui.Map.GeometryLayer({geometries: [], name: 'AOI', color: '#0F766E'}));
}

// -----------------------------------------------------------------------------
// 8. LEFT SIDEBAR — HEADER & WORKFLOW CARDS
// -----------------------------------------------------------------------------

// Brand Header Banner
var brandHeader = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    backgroundColor: THEME.headerBg,
    borderRadius: '8px',
    padding: '13px 14px',
    margin: '0 0 10px 0',
    stretch: 'horizontal'
  }
});
brandHeader.add(lbl('appTitle', '14px', THEME.textInverse, true, '0 0 2px 0'));
brandHeader.add(lbl('appSub', '10.5px', '#CBD5E1', false, '0 0 6px 0'));

var authorRow = ui.Panel([
  lbl('authorPrefix', '10px', '#94A3B8', false, '0 4px 0 0'),
  ui.Label(
    'Ridho Gustiawan',
    {
      fontSize: '10px',
      color: THEME.accentLink,
      fontWeight: 'bold',
      textDecoration: 'underline',
      margin: '0',
      backgroundColor: '#00000000'
    },
    'https://github.com/rdhgstwn'
  )
], ui.Panel.Layout.flow('horizontal'), {margin: '0', backgroundColor: '#00000000'});
brandHeader.add(authorRow);
leftPanel.add(brandHeader);

// --- CARD 1: AREA OF INTEREST (AOI) ---
var cardAoi = makeCard(1, 'secAoi');
cardAoi.add(fieldLbl('lblAoiSrc'));

var AOI_MODE_OPTS = [
  {key: 'optPublic', value: 'PUBLIC'},
  {key: 'optAsset',  value: 'ASSET'}
];
var selAoiMode = selBox(
  AOI_MODE_OPTS.map(function(o) { return {label: TXT[LANG][o.key], value: o.value}; }),
  'PUBLIC'
);
cardAoi.add(selAoiMode);

// Sub-panel A: FAO GAUL 2015 Public Boundaries
var panelPublicAoi = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {margin: '2px 0', padding: '0', backgroundColor: '#00000000'}
});

var ADMIN_LVL_OPTS = [
  {key: 'optLvl1', value: 'LEVEL1'},
  {key: 'optLvl2', value: 'LEVEL2'},
  {key: 'optLvl0', value: 'LEVEL0'}
];
var selAdminLevel = selBox(
  ADMIN_LVL_OPTS.map(function(o) { return {label: TXT[LANG][o.key], value: o.value}; }),
  'LEVEL1'
);
var inpAdminName = inp('phAdmin', 'Jawa Barat');

function searchAndLoadAdminROI() {
  var query = inpAdminName.getValue();
  if (!query || query.trim() === '') {
    statusBox(LANG === 'EN' ? 'Please enter a region name.' : 'Masukkan nama wilayah terlebih dahulu.', 'warn');
    return;
  }
  query = query.trim();
  var level = selAdminLevel.getValue();
  var assetPath = 'FAO/GAUL/2015/level1';
  var propName = 'ADM1_NAME';
  if (level === 'LEVEL2') {
    assetPath = 'FAO/GAUL/2015/level2';
    propName = 'ADM2_NAME';
  } else if (level === 'LEVEL0') {
    assetPath = 'FAO/GAUL/2015/level0';
    propName = 'ADM0_NAME';
  }

  statusBox(
    (LANG === 'EN' ? 'Searching FAO GAUL 2015 for "' : 'Mencari di FAO GAUL 2015: "') + query + '"...',
    'info'
  );

  var filtered = ee.FeatureCollection(assetPath).filter(ee.Filter.stringContains(propName, query));
  filtered.size().evaluate(function(sz, err) {
    if (err || !sz || sz === 0) {
      statusBox(
        (LANG === 'EN' ? 'Region "' : 'Wilayah "') + query +
        (LANG === 'EN' ? '" not found in FAO GAUL 2015.' : '" tidak ditemukan di FAO GAUL 2015.'),
        'error'
      );
      return;
    }

    resetAoiDrawingLayers();
    if (STATE.roiLayer) {
      Map.remove(STATE.roiLayer);
      STATE.roiLayer = null;
    }

    STATE.roi = filtered;
    Map.centerObject(filtered);
    STATE.roiLayer = Map.addLayer(
      filtered.style({color: '#DC2626', fillColor: '#DC262618', width: 2}),
      {},
      'AOI [GAUL 2015]: ' + query,
      true
    );
    statusBox(
      (LANG === 'EN' ? 'AOI loaded: ' : 'AOI dimuat: ') + query +
      ' (' + sz + (LANG === 'EN' ? ' feature' + (sz > 1 ? 's' : '') + ').' : ' fitur).'),
      'success'
    );
  });
}

panelPublicAoi.add(fieldLbl('lblAdminLvl'));
panelPublicAoi.add(selAdminLevel);
panelPublicAoi.add(fieldLbl('lblAdminSearch'));
panelPublicAoi.add(inpAdminName);
panelPublicAoi.add(btn('btnSearchAdmin', searchAndLoadAdminROI, 'primary'));
cardAoi.add(panelPublicAoi);

// Sub-panel B: User GEE Asset Shapefile
var panelAssetAoi = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {margin: '2px 0', padding: '0', backgroundColor: '#00000000', shown: false}
});
var inpRoiFolder = inp('phAssetFolder', '');
var selRoiAsset  = selBox([TXT[LANG].selEmpty], TXT[LANG].selEmpty);
var btnRefreshRoi = btn('btnRefresh', function() {
  fetchAssetsToDropdown(inpRoiFolder.getValue().trim(), selRoiAsset, 'selEmpty');
}, null, '86px');

var btnLoadSelectedAsset = btn('btnLoadAsset', function() {
  var assetId = selRoiAsset.getValue();
  if (!assetId || assetId.indexOf('--') > -1 || assetId.indexOf('...') > -1) {
    statusBox(LANG === 'EN' ? 'Select a valid boundary asset first.' : 'Pilih aset batas yang valid.', 'warn');
    return;
  }
  statusBox(LANG === 'EN' ? 'Loading boundary asset...' : 'Memuat aset batas...', 'info');
  try {
    var asset = ee.FeatureCollection(assetId);
    asset.size().evaluate(function(sz, err) {
      if (err || !sz) {
        statusBox(LANG === 'EN' ? 'Failed to load boundary asset.' : 'Gagal memuat aset batas.', 'error');
        return;
      }
      resetAoiDrawingLayers();
      if (STATE.roiLayer) {
        Map.remove(STATE.roiLayer);
        STATE.roiLayer = null;
      }
      STATE.roi = asset;
      Map.centerObject(asset);
      STATE.roiLayer = Map.addLayer(
        asset.style({color: '#DC2626', fillColor: '#DC262618', width: 2}),
        {},
        'AOI Asset: ' + assetId.split('/').pop(),
        true
      );
      statusBox(
        (LANG === 'EN' ? 'Asset loaded (' : 'Aset dimuat (') + sz +
        (LANG === 'EN' ? ' features).' : ' fitur).'),
        'success'
      );
    });
  } catch (e) {
    statusBox(LANG === 'EN' ? 'Invalid FeatureCollection asset.' : 'Aset FeatureCollection tidak valid.', 'error');
  }
}, 'primary');

panelAssetAoi.add(fieldLbl('lblAssetFolder'));
panelAssetAoi.add(row2(inpRoiFolder, btnRefreshRoi));
panelAssetAoi.add(fieldLbl('lblSelectRoi'));
panelAssetAoi.add(selRoiAsset);
panelAssetAoi.add(btnLoadSelectedAsset);
cardAoi.add(panelAssetAoi);

selAoiMode.onChange(function(mode) {
  var isPublic = (mode === 'PUBLIC');
  panelPublicAoi.style().set('shown', isPublic);
  panelAssetAoi.style().set('shown', !isPublic);
});

// Manual AOI Drawing
function clearGeometry() {
  resetAoiDrawingLayers();
  STATE.roi = null;
  if (STATE.roiLayer) {
    Map.remove(STATE.roiLayer);
    STATE.roiLayer = null;
  }
  statusBox(LANG === 'EN' ? 'AOI cleared. Search or draw a new area.' : 'AOI dibersihkan. Cari atau gambar area baru.', 'info');
}

function drawPolygon() {
  clearGeometry();
  drawingTools.setShape('polygon');
  drawingTools.draw();
  statusBox(LANG === 'EN' ? 'Draw a polygon on the map to define AOI...' : 'Gambar poligon di peta untuk menentukan AOI...', 'info');
}

function drawRectangle() {
  clearGeometry();
  drawingTools.setShape('rectangle');
  drawingTools.draw();
  statusBox(LANG === 'EN' ? 'Draw a rectangle on the map to define AOI...' : 'Gambar kotak di peta untuk menentukan AOI...', 'info');
}

cardAoi.add(sep('8px 0 4px 0'));
cardAoi.add(fieldLbl('lblManualDraw'));
cardAoi.add(row2(btn('btnPoly', drawPolygon), btn('btnRect', drawRectangle)));
cardAoi.add(btn('btnClearAoi', clearGeometry, 'danger'));

drawingTools.onDraw(ui.util.debounce(function() {
  var layers = drawingTools.layers();
  var classLayerNames = STATE.classes.map(function(c) { return '[Sample] ' + c.name; });
  var roiGeomLayer = null;
  for (var i = 0; i < layers.length(); i++) {
    if (classLayerNames.indexOf(layers.get(i).getName()) === -1) {
      roiGeomLayer = layers.get(i);
      break;
    }
  }
  if (roiGeomLayer && roiGeomLayer.geometries().length() > 0) {
    var geom = roiGeomLayer.geometries().get(0);
    STATE.roi = ee.FeatureCollection([ee.Feature(geom)]);
    roiGeomLayer.setShown(false);
    drawingTools.setShape(null);

    if (STATE.roiLayer) {
      Map.remove(STATE.roiLayer);
    }
    STATE.roiLayer = ui.Map.Layer(
      STATE.roi.style({color: '#0F766E', fillColor: '#0F766E18', width: 2}),
      {},
      'AOI Boundary'
    );
    Map.addLayer(STATE.roiLayer);
    statusBox(LANG === 'EN' ? 'Custom AOI created.' : 'AOI manual berhasil dibuat.', 'success');
  }
}, 400));

leftPanel.add(cardAoi);

// --- CARD 2: SENTINEL-2 COMPOSITE ---
var cardS2 = makeCard(2, 'secS2');
var inpStart = ui.Textbox({
  value: CFG.startDate,
  style: {stretch: 'horizontal', fontSize: '11px', color: THEME.textPrimary}
});
var inpEnd = ui.Textbox({
  value: CFG.endDate,
  style: {stretch: 'horizontal', fontSize: '11px', color: THEME.textPrimary}
});
cardS2.add(fieldLbl('lblDateRange'));
cardS2.add(row2(inpStart, inpEnd));

var cloudSlider = sldr(5, 100, CFG.cloudMax, 5);
var cloudRow = makeSliderRow('lblCloudMax', CFG.cloudMax + '%', cloudSlider);
cloudSlider.onChange(function(v) {
  CFG.cloudMax = Math.round(v);
  cloudRow.valueLabel.setValue(CFG.cloudMax + '%');
});
cardS2.add(cloudRow.panel);

var chkMask = chk('chkMask', true);
var MASK_OPTS = [
  {key: 'optMaskCS',  value: 'CSPLUS'},
  {key: 'optMaskSCL', value: 'SCL'},
  {key: 'optMaskQA',  value: 'QA60'}
];
var selMask = selBox(
  MASK_OPTS.map(function(o) { return {label: TXT[LANG][o.key], value: o.value}; }),
  'CSPLUS'
);
chkMask.onChange(function(v) { selMask.setDisabled(!v); });
cardS2.add(chkMask);
cardS2.add(fieldLbl('lblMaskMethod'));
cardS2.add(selMask);

var COMP_OPTS = [
  {key: 'optCompMed', value: 'MEDIAN'},
  {key: 'optCompDry', value: 'DRY'},
  {key: 'optCompWet', value: 'WET'}
];
var selComposite = selBox(
  COMP_OPTS.map(function(o) { return {label: TXT[LANG][o.key], value: o.value}; }),
  'MEDIAN'
);
cardS2.add(fieldLbl('lblCompMethod'));
cardS2.add(selComposite);
cardS2.add(btn('btnLoadComp', loadComposite, 'primary'));
leftPanel.add(cardS2);

// --- CARD 3: CLASSIFICATION MODELS ---
var cardModel = makeCard(3, 'secModel');
cardModel.add(fieldLbl('lblAlgo'));
var selAlgo = selBox([
  {label: 'Random Forest (RF)',          value: 'RF'},
  {label: 'Gradient Tree Boost (GTB)',   value: 'GTB'},
  {label: 'Support Vector Machine (SVM)',value: 'SVM'}
], 'RF');
cardModel.add(selAlgo);

function makeParamBox(shown) {
  return ui.Panel({
    layout: ui.Panel.Layout.flow('vertical'),
    style: {
      margin: '6px 0 4px 0',
      padding: '8px 10px',
      backgroundColor: THEME.subtleBg,
      border: '1px solid ' + THEME.border,
      borderRadius: '6px',
      shown: shown
    }
  });
}

// Random Forest Panel
var paramRF = makeParamBox(true);
paramRF.add(lbl('lblRfTitle', '10.5px', THEME.textPrimary, true, '0 0 4px 0'));

var rfTreesSldr = sldr(50, 1000, CFG.rf_numTrees, 50);
var rfTreesRow  = makeSliderRow('lblTrees', String(CFG.rf_numTrees), rfTreesSldr);
rfTreesSldr.onChange(function(v) { CFG.rf_numTrees = Math.round(v); rfTreesRow.valueLabel.setValue(String(CFG.rf_numTrees)); });
paramRF.add(rfTreesRow.panel);

var rfLeafSldr = sldr(1, 20, CFG.rf_minLeaf, 1);
var rfLeafRow  = makeSliderRow('lblMinLeaf', String(CFG.rf_minLeaf), rfLeafSldr);
rfLeafSldr.onChange(function(v) { CFG.rf_minLeaf = Math.round(v); rfLeafRow.valueLabel.setValue(String(CFG.rf_minLeaf)); });
paramRF.add(rfLeafRow.panel);

var rfBagSldr = sldr(0.3, 1.0, CFG.rf_bagFraction, 0.05);
var rfBagRow  = makeSliderRow('lblBagFrac', Math.round(CFG.rf_bagFraction * 100) + '%', rfBagSldr);
rfBagSldr.onChange(function(v) { CFG.rf_bagFraction = v; rfBagRow.valueLabel.setValue(Math.round(v * 100) + '%'); });
paramRF.add(rfBagRow.panel);

// Gradient Tree Boost Panel
var paramGTB = makeParamBox(false);
paramGTB.add(lbl('lblGtbTitle', '10.5px', THEME.textPrimary, true, '0 0 4px 0'));

var gtbTreesSldr = sldr(50, 500, CFG.gtb_numTrees, 25);
var gtbTreesRow  = makeSliderRow('lblTrees', String(CFG.gtb_numTrees), gtbTreesSldr);
gtbTreesSldr.onChange(function(v) { CFG.gtb_numTrees = Math.round(v); gtbTreesRow.valueLabel.setValue(String(CFG.gtb_numTrees)); });
paramGTB.add(gtbTreesRow.panel);

var gtbShrinkSldr = sldr(0.01, 0.30, CFG.gtb_shrinkage, 0.01);
var gtbShrinkRow  = makeSliderRow('lblShrinkage', CFG.gtb_shrinkage.toFixed(2), gtbShrinkSldr);
gtbShrinkSldr.onChange(function(v) { CFG.gtb_shrinkage = v; gtbShrinkRow.valueLabel.setValue(v.toFixed(2)); });
paramGTB.add(gtbShrinkRow.panel);

var gtbSampSldr = sldr(0.30, 1.0, CFG.gtb_samplingRate, 0.05);
var gtbSampRow  = makeSliderRow('lblSampRate', Math.round(CFG.gtb_samplingRate * 100) + '%', gtbSampSldr);
gtbSampSldr.onChange(function(v) { CFG.gtb_samplingRate = v; gtbSampRow.valueLabel.setValue(Math.round(v * 100) + '%'); });
paramGTB.add(gtbSampRow.panel);

var gtbNodeSldr = sldr(2, 10, CFG.gtb_maxNodes, 1);
var gtbNodeRow  = makeSliderRow('lblMaxNodes', String(CFG.gtb_maxNodes), gtbNodeSldr);
gtbNodeSldr.onChange(function(v) { CFG.gtb_maxNodes = Math.round(v); gtbNodeRow.valueLabel.setValue(String(CFG.gtb_maxNodes)); });
paramGTB.add(gtbNodeRow.panel);

paramGTB.add(fieldLbl('lblLoss'));
var gtbLossSel = selBox(['LeastAbsoluteDeviation', 'LeastSquares', 'Huber'], CFG.gtb_loss);
gtbLossSel.onChange(function(v) { CFG.gtb_loss = v; });
paramGTB.add(gtbLossSel);

// SVM Panel
var paramSVM = makeParamBox(false);
paramSVM.add(lbl('lblSvmTitle', '10.5px', THEME.textPrimary, true, '0 0 4px 0'));

paramSVM.add(fieldLbl('lblKernel'));
var svmKernelSel = selBox(['RBF', 'LINEAR', 'POLY', 'SIGMOID'], CFG.svm_kernel);
paramSVM.add(svmKernelSel);

var svmCostSldr = sldr(0.1, 100, CFG.svm_cost, 0.5);
var svmCostRow  = makeSliderRow('lblCost', CFG.svm_cost.toFixed(1), svmCostSldr);
svmCostSldr.onChange(function(v) { CFG.svm_cost = v; svmCostRow.valueLabel.setValue(v.toFixed(1)); });
paramSVM.add(svmCostRow.panel);

var svmGammaSldr = sldr(0.001, 2.0, CFG.svm_gamma, 0.001);
var svmGammaRow  = makeSliderRow('lblGamma', CFG.svm_gamma.toFixed(3), svmGammaSldr);
svmGammaSldr.onChange(function(v) { CFG.svm_gamma = v; svmGammaRow.valueLabel.setValue(v.toFixed(3)); });
paramSVM.add(svmGammaRow.panel);

var svmDegreeSldr = sldr(1, 10, CFG.svm_degree, 1);
var svmDegreeRow  = makeSliderRow('lblDegree', String(CFG.svm_degree), svmDegreeSldr);
svmDegreeRow.panel.style().set('shown', false);
svmDegreeSldr.onChange(function(v) { CFG.svm_degree = Math.round(v); svmDegreeRow.valueLabel.setValue(String(CFG.svm_degree)); });
paramSVM.add(svmDegreeRow.panel);

var svmCoefSldr = sldr(0.0, 5.0, CFG.svm_coef, 0.1);
var svmCoefRow  = makeSliderRow('lblCoef0', CFG.svm_coef.toFixed(1), svmCoefSldr);
svmCoefRow.panel.style().set('shown', false);
svmCoefSldr.onChange(function(v) { CFG.svm_coef = v; svmCoefRow.valueLabel.setValue(v.toFixed(1)); });
paramSVM.add(svmCoefRow.panel);

svmKernelSel.onChange(function(v) {
  CFG.svm_kernel = v;
  svmGammaRow.panel.style().set('shown', v === 'RBF' || v === 'POLY' || v === 'SIGMOID');
  svmDegreeRow.panel.style().set('shown', v === 'POLY');
  svmCoefRow.panel.style().set('shown', v === 'POLY' || v === 'SIGMOID');
});

selAlgo.onChange(function(v) {
  paramRF.style().set('shown', v === 'RF');
  paramGTB.style().set('shown', v === 'GTB');
  paramSVM.style().set('shown', v === 'SVM');
});

cardModel.add(paramRF);
cardModel.add(paramGTB);
cardModel.add(paramSVM);

var splitSldr = sldr(0.5, 0.9, CFG.splitRatio, 0.05);
var splitRow  = makeSliderRow(
  'lblSplit',
  Math.round(CFG.splitRatio * 100) + '% / ' + Math.round((1 - CFG.splitRatio) * 100) + '%',
  splitSldr
);
splitSldr.onChange(function(v) {
  CFG.splitRatio = v;
  splitRow.valueLabel.setValue(Math.round(v * 100) + '% / ' + Math.round((1 - v) * 100) + '%');
});
cardModel.add(splitRow.panel);
leftPanel.add(cardModel);

// --- CARD 4: CLASSES & TRAINING SAMPLES ---
var cardClasses = makeCard(4, 'secClasses');

// Optional SHP Sample Import (collapsible to reduce visual noise)
var chkImportShp = chk('chkImportShp', false);
var importSamplePanel = makeParamBox(false);
chkImportShp.onChange(function(v) { importSamplePanel.style().set('shown', v); });

var inpSampleFolder = inp('phAssetFolder', '');
var selSampleAsset  = selBox([TXT[LANG].selSampleEmpty], TXT[LANG].selSampleEmpty);
var btnRefreshSample = btn('btnRefresh', function() {
  fetchAssetsToDropdown(inpSampleFolder.getValue().trim(), selSampleAsset, 'selSampleEmpty');
}, null, '86px');

var selCodeCol = selBox([TXT[LANG].selCodeEmpty], TXT[LANG].selCodeEmpty);
var selNameCol = selBox([TXT[LANG].selNameEmpty], TXT[LANG].selNameEmpty);

var btnReadCols = btn('btnReadCols', function() {
  var assetId = selSampleAsset.getValue();
  if (!assetId || assetId.indexOf('--') > -1 || assetId.indexOf('...') > -1) {
    statusBox(LANG === 'EN' ? 'Select a valid sample asset first.' : 'Pilih aset sampel yang valid.', 'warn');
    return;
  }
  selCodeCol.items().reset(['...']);
  selNameCol.items().reset(['...']);
  statusBox(LANG === 'EN' ? 'Reading attribute columns...' : 'Membaca kolom atribut...', 'info');
  ee.FeatureCollection(assetId).first().propertyNames().evaluate(function(props, err) {
    if (err || !props) {
      statusBox(LANG === 'EN' ? 'Failed to read columns.' : 'Gagal membaca kolom.', 'error');
      return;
    }
    var cleanProps = props.filter(function(p) {
      return p !== 'system:index' && p !== 'Shape_Area' && p !== 'Shape_Leng';
    });
    if (cleanProps.length === 0) {
      statusBox(LANG === 'EN' ? 'No attribute columns found.' : 'Tidak ada kolom atribut.', 'warn');
      return;
    }
    selCodeCol.items().reset(cleanProps);
    selCodeCol.setValue(cleanProps[0], false);
    selNameCol.items().reset(cleanProps);
    selNameCol.setValue(cleanProps[cleanProps.length > 1 ? 1 : 0], false);
    statusBox(LANG === 'EN' ? 'Columns loaded.' : 'Kolom atribut berhasil dibaca.', 'success');
  });
});

var mappingContainer = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    margin: '6px 0',
    padding: '6px',
    backgroundColor: THEME.cardBg,
    border: '1px solid ' + THEME.border,
    borderRadius: '5px',
    maxHeight: '170px',
    shown: false
  }
});
var classMapInputs = {};

var btnExtractCodes = btn('btnExtractCls', function() {
  var assetId = selSampleAsset.getValue();
  var colCode = selCodeCol.getValue();
  var colName = selNameCol.getValue();
  if (!colCode || colCode.indexOf('--') > -1 || colCode === '...') {
    statusBox(LANG === 'EN' ? 'Read and select attribute columns first.' : 'Baca dan pilih kolom atribut dulu.', 'warn');
    return;
  }
  statusBox(LANG === 'EN' ? 'Extracting unique classes...' : 'Mengekstrak kelas unik...', 'info');
  mappingContainer.clear();
  classMapInputs = {};

  var headerRow = ui.Panel({
    layout: ui.Panel.Layout.flow('horizontal'),
    style: {margin: '0 0 4px 0', backgroundColor: '#00000000'}
  });
  headerRow.add(ui.Label(TXT[LANG].lblC, {fontSize: '10px', fontWeight: 'bold', width: '34px', margin: '2px', color: THEME.textSecondary, backgroundColor: '#00000000'}));
  headerRow.add(ui.Label(TXT[LANG].lblN, {fontSize: '10px', fontWeight: 'bold', width: '110px', margin: '2px', color: THEME.textSecondary, backgroundColor: '#00000000'}));
  headerRow.add(ui.Label(TXT[LANG].lblH, {fontSize: '10px', fontWeight: 'bold', width: '70px', margin: '2px', color: THEME.textSecondary, backgroundColor: '#00000000'}));
  mappingContainer.add(headerRow);

  var fcFast = ee.FeatureCollection(assetId).select([colCode, colName], ['code_temp', 'name_temp'], false);
  fcFast.distinct(['code_temp']).toList(100).evaluate(function(res, err) {
    if (err || !res) {
      statusBox(LANG === 'EN' ? 'Failed to extract unique classes.' : 'Gagal mengekstrak kelas unik.', 'error');
      return;
    }
    var added = 0;
    res.forEach(function(feat) {
      var code = parseInt(feat.properties.code_temp, 10);
      var rawName = feat.properties.name_temp || ('Class ' + code);
      if (isNaN(code)) return;
      added++;
      var row = ui.Panel({layout: ui.Panel.Layout.flow('horizontal'), style: {margin: '2px 0', backgroundColor: '#00000000'}});
      var codeLbl = ui.Label(String(code), {fontSize: '11px', fontWeight: 'bold', width: '34px', margin: '4px 2px', color: THEME.textPrimary});
      var inpName = ui.Textbox({value: String(rawName), style: {width: '110px', margin: '0 2px', fontSize: '11px', color: THEME.textPrimary}});
      var inpCol  = ui.Textbox({value: getRandomColor(), style: {width: '70px', margin: '0 2px', fontSize: '11px', color: THEME.textPrimary}});
      row.add(codeLbl);
      row.add(inpName);
      row.add(inpCol);
      mappingContainer.add(row);
      classMapInputs[code] = {nameWidget: inpName, colorWidget: inpCol};
    });

    if (added === 0) {
      mappingContainer.style().set('shown', false);
      statusBox(LANG === 'EN' ? 'No numeric class codes found.' : 'Tidak ada kode kelas numerik valid.', 'warn');
    } else {
      mappingContainer.style().set('shown', true);
      statusBox(
        (LANG === 'EN' ? 'Found ' : 'Ditemukan ') + added +
        (LANG === 'EN' ? ' unique classes.' : ' kelas unik.'),
        'success'
      );
    }
  });
});

var btnImportSamples = btn('btnImportCls', function() {
  var assetId = selSampleAsset.getValue();
  var colCode = selCodeCol.getValue();
  var keys = Object.keys(classMapInputs);
  if (keys.length === 0) {
    statusBox(LANG === 'EN' ? 'Extract unique classes first.' : 'Ekstrak kelas unik terlebih dahulu.', 'warn');
    return;
  }
  var newCount = 0;
  keys.forEach(function(k) {
    var code = parseInt(k, 10);
    var rawName = classMapInputs[k].nameWidget.getValue();
    var name = rawName ? String(rawName).trim() : ('Class ' + code);
    var rawCol = classMapInputs[k].colorWidget.getValue();
    var color = rawCol ? String(rawCol).trim() : '#0F766E';
    if (color.indexOf('#') !== 0) { color = '#' + color; }

    if (!STATE.classes.some(function(c) { return c.code === code; })) {
      STATE.classes.push({name: name, code: code, color: color});
      var geomLayer = ui.Map.GeometryLayer({geometries: [], name: '[Sample] ' + name, color: color});
      Map.drawingTools().layers().add(geomLayer);
      STATE.classLayers[code] = geomLayer;
      if (code >= STATE.nextClassCode) { STATE.nextClassCode = code + 1; }
      newCount++;
    }
  });
  inpClassCode.setValue(String(STATE.nextClassCode));

  var formattedFC = ee.FeatureCollection(assetId).filter(ee.Filter.notNull([colCode])).map(function(f) {
    return ee.Feature(f.geometry(), {lc: ee.Number.parse(ee.String(f.get(colCode))).toInt()});
  });
  STATE.importedTrainingData = STATE.importedTrainingData
    ? STATE.importedTrainingData.merge(formattedFC)
    : formattedFC;
  if (STATE.importedLayer) { Map.remove(STATE.importedLayer); }
  STATE.importedLayer = Map.addLayer(
    STATE.importedTrainingData.style({color: '#0F172A', width: 2, fillColor: '#0F172A44'}),
    {},
    'Imported Asset Samples',
    false
  );
  refreshClassList();
  refreshClassSelect();
  statusBox(
    (LANG === 'EN' ? 'Imported ' : 'Berhasil mengimpor ') + newCount +
    (LANG === 'EN' ? ' classes from asset.' : ' kelas dari aset.'),
    'success'
  );
}, 'primary');

importSamplePanel.add(fieldLbl('lblAssetFolder'));
importSamplePanel.add(row2(inpSampleFolder, btnRefreshSample));
importSamplePanel.add(fieldLbl('lblSampleAsset'));
importSamplePanel.add(selSampleAsset);
importSamplePanel.add(btnReadCols);
importSamplePanel.add(row2(selCodeCol, selNameCol));
importSamplePanel.add(btnExtractCodes);
importSamplePanel.add(mappingContainer);
importSamplePanel.add(btnImportSamples);

cardClasses.add(chkImportShp);
cardClasses.add(importSamplePanel);
cardClasses.add(sep('6px 0'));

// Preset Palette Scheme Picker
cardClasses.add(fieldLbl('lblPalette'));
var selPalette = selBox([
  'KLHK Scheme',
  'ESA WorldCover Scheme',
  'IGBP Scheme',
  'MapBiomas Scheme',
  'NLCD Scheme'
], 'KLHK Scheme');
cardClasses.add(selPalette);
cardClasses.add(lbl('lblPaletteHint', '10px', THEME.textMuted, false, '2px 0 4px 0'));

var paletPanel = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    margin: '2px 0 6px 0',
    padding: '6px 8px',
    backgroundColor: THEME.subtleBg,
    border: '1px solid ' + THEME.border,
    borderRadius: '6px',
    height: '180px'
  }
});
cardClasses.add(paletPanel);

var inpClassName  = inp('phClass', '');
var inpClassCode  = inp('phCode', '0', '62px');
inpClassCode.setDisabled(true);
var inpClassColor = inp('phColor', '');

function renderPalette(scheme) {
  paletPanel.clear();
  if (scheme === 'KLHK Scheme') ACTIVE_PALETTE = KLHK_PALETTE;
  else if (scheme === 'ESA WorldCover Scheme') ACTIVE_PALETTE = ESA_WORLDCOVER_PALETTE;
  else if (scheme === 'IGBP Scheme') ACTIVE_PALETTE = IGBP_PALETTE;
  else if (scheme === 'MapBiomas Scheme') ACTIVE_PALETTE = MAPBIOMAS_PALETTE;
  else ACTIVE_PALETTE = NLCD_PALETTE;

  ACTIVE_PALETTE.forEach(function(cls) {
    var swatchRow = ui.Panel([], ui.Panel.Layout.flow('horizontal'), {
      stretch: 'horizontal',
      margin: '2px 0',
      backgroundColor: '#00000000'
    });
    var colorBox = ui.Label(' ', {
      backgroundColor: cls.color,
      border: '1px solid ' + THEME.borderStrong,
      borderRadius: '3px',
      width: '14px',
      height: '14px',
      margin: '5px 6px 0 0'
    });
    var classBtn = ui.Button({
      label: '[' + cls.id + '] ' + cls.name,
      style: {margin: '0', padding: '0', fontSize: '10.5px', color: THEME.textPrimary},
      onClick: function() {
        inpClassName.setValue(cls.name);
        inpClassColor.setValue(cls.color);
        statusBox(
          LANG === 'EN'
            ? 'Filled "' + cls.name + '". Click "+ Add Class" to register.'
            : 'Terisi "' + cls.name + '". Klik "+ Tambah Kelas" untuk mendaftarkan.',
          'info'
        );
      }
    });
    var hexBox = ui.Label(cls.color.toUpperCase(), {
      fontSize: '9.5px',
      fontFamily: 'monospace',
      color: THEME.textMuted,
      margin: '6px 0 0 6px',
      backgroundColor: '#00000000'
    });
    swatchRow.add(colorBox);
    swatchRow.add(classBtn);
    swatchRow.add(hexBox);
    paletPanel.add(swatchRow);
  });
}
selPalette.onChange(renderPalette);
renderPalette('KLHK Scheme');

// Manual Class Input
cardClasses.add(fieldLbl('lblManualAdd'));
cardClasses.add(row2(inpClassName, inpClassCode));
cardClasses.add(inpClassColor);
cardClasses.add(btn('btnAddClass', addClassEntry, 'primary'));

// Active Classes Legend
cardClasses.add(sep('8px 0 4px 0'));
cardClasses.add(fieldLbl('lblActiveLeg'));
var classListPanel = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    margin: '2px 0 6px 0',
    padding: '7px 8px',
    backgroundColor: THEME.subtleBg,
    border: '1px solid ' + THEME.border,
    borderRadius: '6px'
  }
});
cardClasses.add(classListPanel);

// Active Class Picker for Digitization
cardClasses.add(lbl('lblDigitizeTip', '10px', THEME.textMuted, false, '4px 0 2px 0'));
var activeClassLabel = lblD(TXT[LANG].txtActive + '—', '10.5px', THEME.accentDark, true, '2px 0');
cardClasses.add(activeClassLabel);
var classSelectPanel = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {backgroundColor: '#00000000', margin: '0'}
});
cardClasses.add(classSelectPanel);

cardClasses.add(btn('btnClearAll', function() {
  STATE.classes.forEach(function(cls) {
    var layer = STATE.classLayers[cls.code];
    if (layer) { layer.geometries().reset(); }
  });
  STATE.classes = [];
  STATE.activeClass = null;
  STATE.nextClassCode = 0;
  STATE.importedTrainingData = null;
  if (STATE.importedLayer) {
    Map.remove(STATE.importedLayer);
    STATE.importedLayer = null;
  }
  inpClassCode.setValue('0');
  refreshClassList();
  refreshClassSelect();
  mappingContainer.clear();
  mappingContainer.style().set('shown', false);
  classMapInputs = {};
  statusBox(LANG === 'EN' ? 'All classes and training samples cleared.' : 'Semua kelas dan sampel dihapus.', 'warn');
}, 'danger'));

leftPanel.add(cardClasses);

// --- CARD 5: RUN CLASSIFICATION ---
var cardRun = makeCard(5, 'secRun');
cardRun.add(btn('btnRun', runClassification, 'primary'));
leftPanel.add(cardRun);

// --- CARD 6: EXPORT ---
var cardExport = makeCard(6, 'secExport');
cardExport.add(lbl('lblExportNote', '10px', THEME.textMuted, false, '0 0 4px 0'));
cardExport.add(fieldLbl('lblDest'));

var DEST_OPTS = [
  {key: 'optDrive',    value: 'DRIVE'},
  {key: 'optGeeAsset', value: 'ASSET'}
];
var selExportDest = selBox(
  DEST_OPTS.map(function(o) { return {label: TXT[LANG][o.key], value: o.value}; }),
  'DRIVE'
);
cardExport.add(selExportDest);

var inpDriveFolder = inp('phOutFolder', 'GEE_Export');
var inpDriveFile   = inp('phOutFile', 'Sentinel2_LandCover');
cardExport.add(row2(inpDriveFolder, inpDriveFile));

cardExport.add(fieldLbl('lblScale'));
var selScale = selBox([
  {label: '10 m (Native Sentinel-2)', value: '10'},
  {label: '20 m', value: '20'},
  {label: '30 m', value: '30'}
], '10');
cardExport.add(selScale);
cardExport.add(btn('btnExport', exportResult, 'primary'));
leftPanel.add(cardExport);

// -----------------------------------------------------------------------------
// 9. RIGHT SIDEBAR — ANALYTICS & RESULTS
// -----------------------------------------------------------------------------
var rightHeaderCard = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    backgroundColor: THEME.cardBg,
    border: '1px solid ' + THEME.border,
    borderRadius: '8px',
    padding: '11px 12px',
    margin: '0 0 10px 0',
    stretch: 'horizontal'
  }
});
rightHeaderCard.add(lbl('resTitle', '13px', THEME.textPrimary, true, '0 0 2px 0'));
rightHeaderCard.add(lbl('resSub', '10.5px', THEME.textMuted, false, '0'));
rightPanel.add(rightHeaderCard);

// KPI Summary Row
var kpiCard = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    backgroundColor: THEME.cardBg,
    border: '1px solid ' + THEME.border,
    borderRadius: '8px',
    padding: '10px 12px',
    margin: '0 0 10px 0',
    stretch: 'horizontal'
  }
});

function makeKpiTile(labelKey) {
  var tile = ui.Panel({
    layout: ui.Panel.Layout.flow('vertical'),
    style: {
      backgroundColor: THEME.subtleBg,
      border: '1px solid ' + THEME.border,
      borderRadius: '6px',
      padding: '8px',
      stretch: 'horizontal'
    }
  });
  var title = lbl(labelKey, '9.5px', THEME.textMuted, true, '0 0 2px 0');
  var val = ui.Label('—', {
    fontSize: '15px',
    fontWeight: 'bold',
    color: THEME.textPrimary,
    margin: '0',
    backgroundColor: '#00000000'
  });
  tile.add(title);
  tile.add(val);
  return {panel: tile, valueLabel: val};
}

var kpiOA    = makeKpiTile('kpiOa');
var kpiKappa = makeKpiTile('kpiKappa');
kpiCard.add(row2(kpiOA.panel, kpiKappa.panel));

var modelMetaRow = ui.Panel({
  layout: ui.Panel.Layout.flow('horizontal'),
  style: {margin: '8px 0 0 0', backgroundColor: '#00000000'}
});
modelMetaRow.add(lbl('kpiModel', '10.5px', THEME.textSecondary, true, '0 6px 0 0'));
var lblModelVal = ui.Label('—', {
  fontSize: '10.5px',
  fontWeight: 'bold',
  color: THEME.accentDark,
  margin: '0',
  backgroundColor: '#00000000'
});
modelMetaRow.add(lblModelVal);
kpiCard.add(modelMetaRow);

var validationNotice = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    backgroundColor: THEME.warnBg,
    border: '1px solid ' + THEME.warnBorder,
    borderRadius: '6px',
    padding: '6px 8px',
    margin: '8px 0 0 0',
    shown: false
  }
});
validationNotice.add(lbl('valInternalNote', '10px', THEME.warnText, false, '0'));
kpiCard.add(validationNotice);

rightPanel.add(kpiCard);

// Area Breakdown & Charts Container
var areaCard = ui.Panel({
  layout: ui.Panel.Layout.flow('vertical'),
  style: {
    backgroundColor: THEME.cardBg,
    border: '1px solid ' + THEME.border,
    borderRadius: '8px',
    padding: '11px 12px',
    margin: '0 0 10px 0',
    stretch: 'horizontal'
  }
});
rightPanel.add(areaCard);

function renderEmptyAnalytics() {
  areaCard.clear();
  areaCard.add(lblD(TXT[LANG].emptyTitle, '11.5px', THEME.textPrimary, true, '0 0 6px 0'));
  var steps = [
    TXT[LANG].emptyStep1,
    TXT[LANG].emptyStep2,
    TXT[LANG].emptyStep3,
    TXT[LANG].emptyStep4
  ];
  steps.forEach(function(stepText, idx) {
    var r = ui.Panel({
      layout: ui.Panel.Layout.flow('horizontal'),
      style: {margin: '4px 0', backgroundColor: '#00000000'}
    });
    r.add(ui.Label(String(idx + 1), {
      fontSize: '9.5px',
      fontWeight: 'bold',
      color: THEME.accentDark,
      backgroundColor: THEME.accentPill,
      padding: '1px 6px',
      borderRadius: '8px',
      margin: '2px 8px 0 0'
    }));
    r.add(ui.Label(stepText, {
      fontSize: '10.5px',
      color: THEME.textSecondary,
      width: '234px',
      margin: '1px 0',
      backgroundColor: '#00000000'
    }));
    areaCard.add(r);
  });
}

// -----------------------------------------------------------------------------
// 10. CORE WORKFLOW FUNCTIONS
// -----------------------------------------------------------------------------
function loadComposite() {
  if (!STATE.roi) {
    statusBox(LANG === 'EN' ? 'Load or draw an AOI first.' : 'Muat atau gambar AOI terlebih dahulu.', 'warn');
    return;
  }
  var ds = inpStart.getValue();
  var de = inpEnd.getValue();
  if (!ds || !de) {
    statusBox(LANG === 'EN' ? 'Enter start and end dates.' : 'Masukkan tanggal mulai dan akhir.', 'warn');
    return;
  }

  statusBox(LANG === 'EN' ? 'Loading Sentinel-2 collection...' : 'Memuat koleksi Sentinel-2...', 'info');

  var roiGeom     = STATE.roi.geometry();
  var maskEnabled = chkMask.getValue();
  var maskMethod  = selMask.getValue();
  var compMethod  = selComposite.getValue();

  var s2col = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterDate(ds, ee.Date(de).advance(1, 'day'))
    .filterBounds(roiGeom)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', CFG.cloudMax));

  s2col.size().evaluate(function(count, err) {
    if (err || !count || count === 0) {
      statusBox(
        LANG === 'EN'
          ? 'No Sentinel-2 scenes found. Expand date range or raise cloud threshold.'
          : 'Tidak ada citra Sentinel-2. Perluas rentang tanggal atau naikkan batas awan.',
        'error'
      );
      return;
    }

    var prepped;
    if (maskEnabled) {
      if (maskMethod === 'CSPLUS') {
        var csPlus = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
        prepped = s2col.linkCollection(csPlus, ['cs_cdf']).map(function(img) {
          return maskByCSPlus(img).select(S2_BANDS).divide(10000).copyProperties(img, ['system:time_start']);
        });
      } else if (maskMethod === 'SCL') {
        prepped = s2col.map(function(img) {
          return maskBySCL(img).select(S2_BANDS).divide(10000).copyProperties(img, ['system:time_start']);
        });
      } else {
        prepped = s2col.map(function(img) {
          return maskByQA60(img).select(S2_BANDS).divide(10000).copyProperties(img, ['system:time_start']);
        });
      }
    } else {
      prepped = s2col.map(function(img) {
        return img.select(S2_BANDS).divide(10000).copyProperties(img, ['system:time_start']);
      });
    }

    var composite;
    if (compMethod === 'DRY' || compMethod === 'WET') {
      var withNdvi = prepped.map(function(img) {
        var ndviMean = img.normalizedDifference(['B8', 'B4']).reduceRegion({
          reducer: ee.Reducer.mean(),
          geometry: roiGeom,
          scale: 30,
          bestEffort: true,
          maxPixels: 1e9
        }).get('nd');
        return img.set('ndvi_mean', ndviMean);
      }).filter(ee.Filter.notNull(['ndvi_mean']));
      var qCount = withNdvi.size().divide(4).int().max(1);
      var sorted = withNdvi.sort('ndvi_mean', compMethod === 'DRY');
      composite = ee.ImageCollection(sorted.toList(qCount)).median().clip(roiGeom);
    } else {
      composite = prepped.median().clip(roiGeom);
    }

    STATE.compositeImg = computeIndices(composite);
    Map.centerObject(STATE.roi);

    if (STATE.compositeLayers.length > 0) {
      STATE.compositeLayers.forEach(function(layer) { Map.remove(layer); });
      STATE.compositeLayers = [];
    }

    var layerTrueColor = Map.addLayer(
      composite.select(['B4', 'B3', 'B2']),
      {min: 0.0, max: 0.3, gamma: 1.4},
      'Sentinel-2 True Color (RGB)',
      true
    );
    var layerFalseColor = Map.addLayer(
      composite.select(['B11', 'B8', 'B4']),
      {min: 0.0, max: 0.35, gamma: 1.4},
      'Sentinel-2 False Color (SWIR-NIR-Red)',
      false
    );
    STATE.compositeLayers.push(layerTrueColor, layerFalseColor);

    Object.keys(VIZ_INDICES).forEach(function(idx) {
      var viz = VIZ_INDICES[idx];
      var layerIdx = Map.addLayer(
        STATE.compositeImg.select(idx),
        {min: viz.min, max: viz.max, palette: viz.palette},
        viz.label,
        false
      );
      STATE.compositeLayers.push(layerIdx);
    });

    statusBox(
      (LANG === 'EN' ? 'Composite loaded (' : 'Komposit dimuat (') + count +
      (LANG === 'EN' ? ' scenes).' : ' citra).'),
      'success'
    );
  });
}

function addClassEntry() {
  var name = inpClassName.getValue();
  name = name ? String(name).trim() : '';
  var code = STATE.nextClassCode;
  var color = inpClassColor.getValue();
  color = color ? String(color).trim() : '';

  if (!name || !color) {
    statusBox(
      LANG === 'EN' ? 'Provide both a class name and hex color.' : 'Isi nama kelas dan kode warna hex.',
      'warn'
    );
    return;
  }
  if (color.indexOf('#') !== 0) { color = '#' + color; }

  STATE.classes.push({name: name, code: code, color: color});
  var geomLayer = ui.Map.GeometryLayer({geometries: [], name: '[Sample] ' + name, color: color});
  Map.drawingTools().layers().add(geomLayer);
  STATE.classLayers[code] = geomLayer;

  STATE.nextClassCode++;
  inpClassCode.setValue(String(STATE.nextClassCode));
  inpClassName.setValue('');
  inpClassColor.setValue('');
  refreshClassList();
  refreshClassSelect();
  statusBox(
    (LANG === 'EN' ? 'Added class: ' : 'Kelas ditambahkan: ') + '[' + code + '] ' + name,
    'success'
  );
}

function refreshClassList() {
  classListPanel.clear();
  if (STATE.classes.length === 0) {
    classListPanel.add(lblD(TXT[LANG].txtNoClass, '10.5px', THEME.textMuted, false));
    return;
  }
  STATE.classes.forEach(function(cls) {
    var r = ui.Panel([], ui.Panel.Layout.flow('horizontal'), {
      stretch: 'horizontal',
      margin: '2px 0',
      backgroundColor: '#00000000'
    });
    r.add(ui.Label(' ', {
      backgroundColor: cls.color,
      border: '1px solid ' + THEME.borderStrong,
      borderRadius: '3px',
      width: '12px',
      height: '12px',
      margin: '3px 7px 0 0'
    }));
    r.add(ui.Label('[' + cls.code + '] ' + cls.name, {
      fontSize: '10.5px',
      color: THEME.textPrimary,
      fontWeight: 'bold',
      width: '245px',
      margin: '1px 0',
      backgroundColor: '#00000000'
    }));
    classListPanel.add(r);
  });
}

function refreshClassSelect() {
  classSelectPanel.clear();
  if (STATE.classes.length === 0) {
    activeClassLabel.setValue(TXT[LANG].txtActive + '—');
    return;
  }
  var sel = ui.Select({
    items: STATE.classes.map(function(c) {
      return {label: '[' + c.code + '] ' + c.name, value: String(c.code)};
    }),
    placeholder: TXT[LANG].txtSelClass,
    onChange: function(val) {
      var parsed = parseInt(val, 10);
      STATE.activeClass = parsed;
      var cls = STATE.classes.filter(function(c) { return c.code === parsed; })[0];
      if (cls) {
        activeClassLabel.setValue(TXT[LANG].txtActive + '[' + cls.code + '] ' + cls.name);
        Map.drawingTools().setSelected(STATE.classLayers[STATE.activeClass]);
      }
    },
    style: {stretch: 'horizontal', fontSize: '11px', margin: '2px 0'}
  });
  if (STATE.activeClass !== null) {
    var exists = STATE.classes.some(function(c) { return c.code === STATE.activeClass; });
    if (exists) { sel.setValue(String(STATE.activeClass), false); }
  }
  classSelectPanel.add(sel);
}

function buildClassifier() {
  var algo = selAlgo.getValue();
  if (algo === 'RF') {
    return ee.Classifier.smileRandomForest({
      numberOfTrees: CFG.rf_numTrees,
      minLeafPopulation: CFG.rf_minLeaf,
      bagFraction: CFG.rf_bagFraction,
      seed: CFG.seed
    });
  } else if (algo === 'GTB') {
    return ee.Classifier.smileGradientTreeBoost({
      numberOfTrees: CFG.gtb_numTrees,
      shrinkage: CFG.gtb_shrinkage,
      samplingRate: CFG.gtb_samplingRate,
      maxNodes: CFG.gtb_maxNodes,
      loss: CFG.gtb_loss,
      seed: CFG.seed
    });
  } else {
    return ee.Classifier.libsvm({
      kernelType: CFG.svm_kernel,
      gamma: CFG.svm_gamma,
      cost: CFG.svm_cost,
      degree: CFG.svm_degree,
      coef0: CFG.svm_coef
    });
  }
}

function runClassification() {
  if (!STATE.compositeImg) {
    statusBox(LANG === 'EN' ? 'Load Sentinel-2 composite first.' : 'Muat komposit Sentinel-2 terlebih dahulu.', 'warn');
    return;
  }
  if (STATE.classes.length < 2) {
    statusBox(LANG === 'EN' ? 'Add at least 2 land cover classes.' : 'Tambahkan minimal 2 kelas tutupan lahan.', 'warn');
    return;
  }

  var feats = [];
  STATE.classes.forEach(function(cls) {
    var layer = STATE.classLayers[cls.code];
    if (layer) {
      var geoms = layer.geometries();
      for (var i = 0; i < geoms.length(); i++) {
        feats.push(ee.Feature(geoms.get(i), {lc: cls.code}));
      }
    }
  });

  var manualFC = ee.FeatureCollection(feats);
  var combinedFC;
  STATE.hasManualSamples = (feats.length > 0);
  STATE.hasAssetSamples  = (STATE.importedTrainingData !== null);

  if (!STATE.hasManualSamples && !STATE.hasAssetSamples) {
    statusBox(
      LANG === 'EN'
        ? 'No training samples found. Digitize on the map or import from an asset.'
        : 'Tidak ada sampel training. Digitasi di peta atau impor dari aset.',
      'warn'
    );
    return;
  } else if (STATE.hasManualSamples && STATE.hasAssetSamples) {
    combinedFC = STATE.importedTrainingData.merge(manualFC);
  } else if (STATE.hasAssetSamples) {
    combinedFC = STATE.importedTrainingData;
  } else {
    combinedFC = manualFC;
  }

  // Ensure analytics panel is visible when running
  if (!STATE.rightPanelShown) {
    STATE.rightPanelShown = true;
    rightPanel.style().set('shown', true);
    btnToggleResults.setLabel(TXT[LANG].btnToggleHide);
  }

  var algo = selAlgo.getValue();
  statusBox((LANG === 'EN' ? 'Training ' : 'Melatih ') + algo + '...', 'info');

  var img = STATE.compositeImg.select(ALL_BANDS);
  var sampledPixels = img.sampleRegions({
    collection: combinedFC,
    properties: [CFG.classProp],
    scale: CFG.scale,
    tileScale: 4
  });
  var randomizedPixels = sampledPixels.randomColumn('rand', CFG.seed);
  var trainData = randomizedPixels.filter(ee.Filter.lt('rand', CFG.splitRatio));
  var valData   = randomizedPixels.filter(ee.Filter.gte('rand', CFG.splitRatio));

  var classifier = buildClassifier().train({
    features: trainData,
    classProperty: CFG.classProp,
    inputProperties: ALL_BANDS
  });

  STATE.classifiedImg = img.classify(classifier).rename('classification');
  STATE.confMatrix = valData.classify(classifier).errorMatrix(CFG.classProp, 'classification');
  STATE.usedAlgo = algo;
  STATE.isComputed = true;

  // Remap non-contiguous / arbitrary class codes to 0..N-1 for exact discrete color rendering
  var sortedClasses = STATE.classes.slice().sort(function(a, b) { return a.code - b.code; });
  var sortedCodes   = sortedClasses.map(function(c) { return c.code; });
  var seqIndices    = sortedClasses.map(function(_, idx) { return idx; });
  var sortedPalette = sortedClasses.map(function(c) { return c.color.replace('#', ''); });
  var displayImg    = STATE.classifiedImg.remap(sortedCodes, seqIndices);

  if (STATE.classifiedLayer) {
    Map.remove(STATE.classifiedLayer);
  }
  STATE.classifiedLayer = Map.addLayer(
    displayImg,
    {min: 0, max: Math.max(0, sortedCodes.length - 1), palette: sortedPalette},
    'Land Cover (' + algo + ')',
    true
  );

  statusBox(LANG === 'EN' ? 'Computing accuracy & area statistics...' : 'Menghitung akurasi & statistik luas...', 'info');
  calculateResults();
}

function calculateResults() {
  kpiOA.valueLabel.setValue('...');
  kpiKappa.valueLabel.setValue('...');
  lblModelVal.setValue(STATE.usedAlgo);
  areaCard.clear();
  areaCard.add(lblD(TXT[LANG].calcProg, '11px', THEME.textSecondary, false));

  var isInternalOnly = (STATE.hasManualSamples && !STATE.hasAssetSamples);
  validationNotice.style().set('shown', isInternalOnly);

  var dict = ee.Dictionary({
    oa: STATE.confMatrix.accuracy(),
    kappa: STATE.confMatrix.kappa(),
    area: ee.Image.pixelArea().addBands(STATE.classifiedImg).reduceRegion({
      reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'kelas'}),
      geometry: STATE.roi.geometry(),
      scale: CFG.scale,
      maxPixels: CFG.maxPix,
      bestEffort: true
    })
  });

  dict.evaluate(function(res, err) {
    if (err || !res) {
      STATE.evalRes = null;
      kpiOA.valueLabel.setValue('—');
      kpiKappa.valueLabel.setValue('—');
      areaCard.clear();
      areaCard.add(lblD(TXT[LANG].calcFailed, '11px', THEME.dangerText, true));
      if (err) {
        areaCard.add(lblD(String(err), '10px', THEME.textMuted, false));
      }
      statusBox(LANG === 'EN' ? 'Classification evaluation failed.' : 'Evaluasi klasifikasi gagal.', 'error');
      return;
    }
    STATE.evalRes = res;
    drawResultsUI();
    statusBox(LANG === 'EN' ? 'Classification complete.' : 'Klasifikasi selesai.', 'success');
  });
}

function drawResultsUI() {
  if (!STATE.evalRes) return;
  var res = STATE.evalRes;

  var oaVal = (typeof res.oa === 'number') ? (res.oa * 100).toFixed(2) + '%' : '—';
  var kpVal = (typeof res.kappa === 'number') ? res.kappa.toFixed(4) : '—';

  kpiOA.valueLabel.setValue(oaVal);
  kpiKappa.valueLabel.setValue(kpVal);
  lblModelVal.setValue(STATE.usedAlgo);
  validationNotice.style().set('shown', STATE.hasManualSamples && !STATE.hasAssetSamples);

  areaCard.clear();
  var groups = res.area && res.area.groups ? res.area.groups : null;
  if (!groups || groups.length === 0) {
    areaCard.add(lblD(TXT[LANG].calcFailed, '11px', THEME.dangerText, true));
    return;
  }

  var totalArea = 0;
  var parsedRows = groups.map(function(g) {
    var code = parseInt(g.kelas, 10);
    var ha = g.sum / 10000;
    totalArea += ha;
    var cls = STATE.classes.filter(function(c) { return c.code === code; })[0];
    return {
      code: code,
      ha: ha,
      name: cls ? cls.name : ('Class ' + code),
      color: cls ? cls.color : '#64748B'
    };
  });

  var dt = {
    cols: [
      {id: 'class', label: TXT[LANG].hAxisClass, type: 'string'},
      {id: 'area',  label: TXT[LANG].vAxisHa,    type: 'number'},
      {id: 'style', role: 'style',               type: 'string'}
    ],
    rows: []
  };
  var pieColors = [];

  parsedRows.forEach(function(item) {
    var pct = totalArea > 0 ? ((item.ha / totalArea) * 100).toFixed(1) : '0.0';
    var row = ui.Panel([], ui.Panel.Layout.flow('horizontal'), {
      stretch: 'horizontal',
      margin: '3px 0',
      backgroundColor: '#00000000'
    });
    row.add(ui.Label(' ', {
      backgroundColor: item.color,
      border: '1px solid ' + THEME.borderStrong,
      borderRadius: '3px',
      width: '12px',
      height: '12px',
      margin: '3px 7px 0 0'
    }));
    row.add(ui.Label(item.name + ': ' + item.ha.toFixed(2) + ' Ha (' + pct + '%)', {
      fontSize: '10.5px',
      color: THEME.textPrimary,
      width: '246px',
      margin: '1px 0',
      backgroundColor: '#00000000'
    }));
    areaCard.add(row);

    if (item.ha > 0) {
      dt.rows.push({c: [{v: item.name}, {v: item.ha}, {v: item.color}]});
      pieColors.push(item.color);
    }
  });

  areaCard.add(sep('8px 0'));
  var totalKm2 = totalArea / 100;
  areaCard.add(lblD(TXT[LANG].totalArea, '10px', THEME.textMuted, true, '0'));
  areaCard.add(lblD(
    totalArea.toFixed(2) + ' Ha  (' + totalKm2.toFixed(2) + ' km²)',
    '12px',
    THEME.textPrimary,
    true,
    '2px 0 4px 0'
  ));
  areaCard.add(sep('8px 0'));

  if (totalArea > 0) {
    var barChart = ui.Chart(dt, 'ColumnChart', {
      title: TXT[LANG].chartBarTitle,
      titleTextStyle: {color: THEME.textPrimary, fontSize: 12, bold: true},
      legend: {position: 'none'},
      vAxis: {
        title: TXT[LANG].vAxisHa,
        textStyle: {color: THEME.textSecondary, fontSize: 10},
        titleTextStyle: {color: THEME.textSecondary, fontSize: 10},
        gridlines: {color: THEME.border}
      },
      hAxis: {
        title: TXT[LANG].hAxisClass,
        textStyle: {color: THEME.textSecondary, fontSize: 10},
        titleTextStyle: {color: THEME.textSecondary, fontSize: 10}
      },
      backgroundColor: THEME.cardBg,
      chartArea: {backgroundColor: THEME.cardBg, width: '78%', height: '65%'}
    });
    barChart.style().set({stretch: 'horizontal', height: '210px', margin: '4px 0 8px 0'});

    var pieChart = ui.Chart(dt, 'PieChart', {
      title: TXT[LANG].chartPieTitle,
      titleTextStyle: {color: THEME.textPrimary, fontSize: 12, bold: true},
      colors: pieColors,
      pieHole: 0.35,
      backgroundColor: THEME.cardBg,
      legend: {position: 'bottom', textStyle: {color: THEME.textSecondary, fontSize: 10}},
      pieSliceTextStyle: {color: '#FFFFFF', fontSize: 10},
      chartArea: {backgroundColor: THEME.cardBg, width: '90%', height: '72%'}
    });
    pieChart.style().set({stretch: 'horizontal', height: '220px', margin: '4px 0'});

    areaCard.add(barChart);
    areaCard.add(pieChart);
  }
}

function exportResult() {
  if (!STATE.isComputed) {
    statusBox(LANG === 'EN' ? 'Run classification before exporting.' : 'Jalankan klasifikasi sebelum ekspor.', 'warn');
    return;
  }
  var folder = inpDriveFolder.getValue();
  folder = folder ? String(folder).trim() : 'GEE_Export';
  var fileName = inpDriveFile.getValue();
  fileName = fileName ? String(fileName).trim() : 'Sentinel2_LandCover';
  var scale = parseInt(selScale.getValue(), 10);
  var dest  = selExportDest.getValue();
  var geom  = STATE.roi.geometry().bounds();

  if (dest === 'DRIVE') {
    Export.image.toDrive({
      image: STATE.classifiedImg.toInt16(),
      description: fileName,
      folder: folder,
      fileNamePrefix: fileName,
      region: geom,
      scale: scale,
      crs: 'EPSG:4326',
      maxPixels: CFG.maxPix,
      fileFormat: 'GeoTIFF'
    });
    statusBox(
      LANG === 'EN'
        ? 'Export task queued in Code Editor Tasks tab (Google Drive).'
        : 'Tugas ekspor masuk ke tab Tasks Code Editor (Google Drive).',
      'success'
    );
  } else {
    var assetPath = folder.replace(/\/$/, '') + '/' + fileName;
    Export.image.toAsset({
      image: STATE.classifiedImg.toInt16(),
      description: fileName,
      assetId: assetPath,
      region: geom,
      scale: scale,
      crs: 'EPSG:4326',
      maxPixels: CFG.maxPix
    });
    statusBox(
      LANG === 'EN'
        ? 'Export task queued in Code Editor Tasks tab (GEE Asset).'
        : 'Tugas ekspor masuk ke tab Tasks Code Editor (Aset GEE).',
      'success'
    );
  }
}

// -----------------------------------------------------------------------------
// 11. LANGUAGE SWITCHER & INITIALIZATION
// -----------------------------------------------------------------------------
function switchLang(langCode) {
  LANG = langCode;
  btnEN.style().set('fontWeight', langCode === 'EN' ? 'bold' : 'normal');
  btnEN.style().set('color', langCode === 'EN' ? THEME.accentDark : THEME.textSecondary);
  btnID.style().set('fontWeight', langCode === 'ID' ? 'bold' : 'normal');
  btnID.style().set('color', langCode === 'ID' ? THEME.accentDark : THEME.textSecondary);
  btnToggleResults.setLabel(STATE.rightPanelShown ? TXT[LANG].btnToggleHide : TXT[LANG].btnToggleShow);

  langElems.forEach(function(e) {
    var text = TXT[LANG][e.id];
    if (!text) return;
    if (e.type === 'label') { e.w.setValue(text); }
    else if (e.type === 'button' || e.type === 'checkbox') { e.w.setLabel(text); }
    else if (e.type === 'textbox') { e.w.setPlaceholder(text); }
  });

  // Sync all translated dropdown menus
  syncSelectLabels(selAoiMode, AOI_MODE_OPTS);
  syncSelectLabels(selAdminLevel, ADMIN_LVL_OPTS);
  syncSelectLabels(selMask, MASK_OPTS);
  syncSelectLabels(selComposite, COMP_OPTS);
  syncSelectLabels(selExportDest, DEST_OPTS);

  if (selRoiAsset.items().get(0) === TXT.ID.selEmpty || selRoiAsset.items().get(0) === TXT.EN.selEmpty) {
    selRoiAsset.setValue(null, false);
    selRoiAsset.items().reset([TXT[LANG].selEmpty]);
    selRoiAsset.setValue(TXT[LANG].selEmpty, false);
  }
  if (selSampleAsset.items().get(0) === TXT.ID.selSampleEmpty || selSampleAsset.items().get(0) === TXT.EN.selSampleEmpty) {
    selSampleAsset.setValue(null, false);
    selSampleAsset.items().reset([TXT[LANG].selSampleEmpty]);
    selSampleAsset.setValue(TXT[LANG].selSampleEmpty, false);
  }
  if (selCodeCol.items().get(0) === TXT.ID.selCodeEmpty || selCodeCol.items().get(0) === TXT.EN.selCodeEmpty) {
    selCodeCol.setValue(null, false);
    selCodeCol.items().reset([TXT[LANG].selCodeEmpty]);
    selCodeCol.setValue(TXT[LANG].selCodeEmpty, false);
  }
  if (selNameCol.items().get(0) === TXT.ID.selNameEmpty || selNameCol.items().get(0) === TXT.EN.selNameEmpty) {
    selNameCol.setValue(null, false);
    selNameCol.items().reset([TXT[LANG].selNameEmpty]);
    selNameCol.setValue(TXT[LANG].selNameEmpty, false);
  }

  refreshClassList();
  refreshClassSelect();

  if (STATE.evalRes) {
    drawResultsUI();
  } else {
    renderEmptyAnalytics();
  }

  if (!STATE.roi && !STATE.isComputed) {
    statusBox(TXT[LANG].statusReady, 'info');
  }
}

// Initialize app (default EN — keep initial Select widget selections intact)
renderEmptyAnalytics();
refreshClassList();
refreshClassSelect();
