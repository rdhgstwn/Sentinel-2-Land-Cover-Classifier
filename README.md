# Sentinel-2 Land Cover Classifier

Interactive Google Earth Engine (GEE) application for supervised land cover classification using **Sentinel-2 Surface Reflectance (`COPERNICUS/S2_SR_HARMONIZED`)** imagery. Supports **Random Forest (RF)**, **Gradient Tree Boost (GTB)**, and **Support Vector Machine (SVM)** classifiers with built-in accuracy evaluation, area statistics, and GeoTIFF or GEE Asset export.

**Live App:** [Open Sentinel-2 Land Cover Classifier](https://ee-rdhgstwnn18.projects.earthengine.app/view/sentinel-2-land-cover-classifier)

![Sentinel-2 Land Cover Classifier Interface](assets/preview.png)

*Live GEE App interface showing the Jawa Barat administrative boundary (FAO GAUL 2015) with a 2024 Cloud Score+ Sentinel-2 True Color RGB median composite (226 scenes).*

---

## Features

- **Flexible Area of Interest (AOI):** Search global administrative boundaries (FAO GAUL 2015 at Country, Province/State, or District/City levels), load a `FeatureCollection` from your GEE Assets, or draw a custom polygon/rectangle on the map.
- **Sentinel-2 Cloud Masking & Compositing:** Filter by date range and scene cloud threshold, mask clouds with **Cloud Score+**, **ESA SCL**, or **QA60**, and generate annual median, dry-season (lowest NDVI quartile), or wet-season (highest NDVI quartile) composites.
- **26 Input Features (10 Bands + 16 Spectral Indices):** Combines 10 Sentinel-2 reflectance bands (`B2`–`B8A`, `B11`, `B12`) with 16 computed indices (`NDVI`, `EVI2`, `CAI`, `NDWI`, `GCVI`, `SAVI`, `PRI`, `HALL_COVER`, `IRECI`, `NDRE`, `MNDWI`, `NDMI`, `NDBI`, `NBR`, `GVS`, `NDFI`).
- **3 Configurable Classifiers:** Tune hyperparameters for `smileRandomForest`, `smileGradientTreeBoost`, or `libsvm`, along with a customizable train/validation split ratio.
- **5 Standard Color Schemes:** One-click class presets for **KLHK**, **ESA WorldCover**, **IGBP**, **MapBiomas**, and **NLCD**, plus custom manual class entry.
- **Flexible Training Samples:** Digitize point/polygon samples directly on the map or import labeled `FeatureCollection` assets with automatic attribute column detection and unique class extraction.
- **Accuracy & Area Analytics:** Displays Overall Accuracy (OA), Kappa coefficient, per-class area in hectares (`Ha`), percentage shares, total classified area (`Ha` and `km²`), column chart, and donut chart in a collapsible analytics panel.
- **Bilingual Interface:** Switch between **English (EN)** and **Bahasa Indonesia (ID)** at any time.

---

## Usage Modes: Live App vs. GEE Code Editor

Because Google Earth Engine Apps restrict private asset browsing and background export tasks, choose the mode that matches your workflow:

| Capability | Live GEE App | GEE Code Editor (`sentinel-2-land-cover-classifier.js`) |
|---|---|---|
| No Google Earth Engine account required | Yes | No (requires GEE account) |
| FAO GAUL 2015 boundaries & manual AOI drawing | Yes | Yes |
| Sentinel-2 compositing, spectral layers & classification | Yes | Yes |
| Manual training sample digitization & charts | Yes | Yes |
| Browse/import private GEE Asset shapefiles | Limited to public assets | Yes |
| Export GeoTIFF to Google Drive or GEE Asset | No (no Tasks tab in GEE Apps) | Yes (via **Tasks** tab) |

### Option 1: Use the Live App
Open the [Live App](https://ee-rdhgstwnn18.projects.earthengine.app/view/sentinel-2-land-cover-classifier) in your browser to run interactive classifications without writing code.

### Option 2: Run in GEE Code Editor (Full Features)
1. Sign in to [Google Earth Engine Code Editor](https://code.earthengine.google.com/).
2. Create a new script and copy the contents of [sentinel-2-land-cover-classifier.js](sentinel-2-land-cover-classifier.js).
3. Click **Run** to launch the interactive interface inside Code Editor.
4. Use **Tasks** on the right pane of Code Editor to start queued Google Drive or GEE Asset exports.

---

## Step-by-Step Workflow

1. **Define AOI:** Search an administrative region (FAO GAUL 2015), load a boundary from your GEE Assets, or draw a polygon/rectangle on the map.
2. **Load Sentinel-2 Composite:** Set start/end dates, cloud percentage threshold, cloud masking method, and compositing strategy, then click **Load Sentinel-2 Composite**.
3. **Configure Classifier:** Choose RF, GTB, or SVM, adjust hyperparameters, and set the train/validation split ratio.
4. **Add Classes & Training Samples:** Pick classes from a preset palette (or enter them manually) and click **+ Add Class**, or enable **Import training samples from GEE Asset**. Select an active class and digitize points or polygons on the map.
5. **Run Classification:** Click **Run Classification** to render the classified map layer, accuracy metrics, and area charts.
6. **Export Result (Code Editor):** Choose Google Drive (`GeoTIFF`) or GEE Asset, pick spatial resolution (`10 m`, `20 m`, or `30 m`), and click **Submit Export Task**.

---

## Spectral Features & Methodology Notes

- **Surface Reflectance Bands (10):** `B2`, `B3`, `B4`, `B5`, `B6`, `B7`, `B8`, `B8A`, `B11`, `B12` scaled by `0.0001`.
- **Spectral Indices (16):**
  - Standard indices: `NDVI`, `EVI2`, `CAI`, `NDWI` (McFeeters, `(B3 - B8) / (B3 + B8)`), `GCVI`, `SAVI`, `IRECI`, `NDRE`, `MNDWI`, `NDMI` (Gao, `(B8 - B11) / (B8 + B11)`), `NDBI`, and `NBR`.
  - Lightweight broadband proxies used as supplementary features: `PRI` (`(B2 - B3) / (B2 + B3)`), `HALL_COVER`, `GVS`, and `NDFI`.
- **Accuracy Reporting:** Overall Accuracy and Kappa come directly from the held-out validation split (`errorMatrix`) with no artificial penalty. When only manually digitized samples are used without an external validation dataset, the analytics panel displays an inline notice indicating internal split validation.

---

## Datasets & Stack

| Component | Source / API |
|---|---|
| Platform | Google Earth Engine JavaScript API & `ui.*` Widgets |
| Satellite Imagery | `COPERNICUS/S2_SR_HARMONIZED` (Sentinel-2A/2B/2C Surface Reflectance) |
| Cloud Masking | `GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED`, `SCL`, `QA60` |
| Admin Boundaries | `FAO/GAUL/2015/level0`, `level1`, `level2` |
| ML Classifiers | `ee.Classifier.smileRandomForest`, `ee.Classifier.smileGradientTreeBoost`, `ee.Classifier.libsvm` |

---

## Limitations

- **Administrative Boundaries:** FAO GAUL 2015 boundaries are historical and may differ from recent official national boundaries (for example, post-2015 provincial or district splits). Load your own GEE Asset shapefile for official boundaries.
- **Compute Limits:** Running 10 m classification and area reduction over country-scale or very large provincial AOIs may trigger GEE memory or timeout limits. Use smaller AOIs or export the classified raster for heavy analyses.
- **Exports & Private Assets:** Available only when running the script inside the GEE Code Editor.

---

## Repository Structure

```text
.
├── assets/
│   └── preview.png                        # App UI preview screenshot
├── sentinel-2-land-cover-classifier.js    # Self-contained GEE App / Code Editor script
├── LICENSE                                # MIT License
└── README.md
```

---

## License

This project is licensed under the [MIT License](LICENSE).

## Author

**Ridho Gustiawan** | GIS & Remote Sensing Analyst
[GitHub](https://github.com/rdhgstwn) · [LinkedIn](https://www.linkedin.com/in/rdhgstwn)
