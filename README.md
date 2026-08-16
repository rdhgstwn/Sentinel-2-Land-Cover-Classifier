# 🛰️ Sentinel-2 Land Cover Classifier

Aplikasi Google Earth Engine (GEE) untuk **klasifikasi tutupan lahan (land cover)** berbasis citra **Sentinel-2A Surface Reflectance**, dengan pilihan tiga algoritma machine learning: **Random Forest (RF)**, **Gradient Tree Boost (GTB)**, dan **Support Vector Machine (SVM)** — lengkap dengan penilaian akurasi dan statistik luas area otomatis.

🔗 **Live App:** *([Sentinel 2 Land Cover Classifier](https://ee-rdhgstwnn18.projects.earthengine.app/view/sentinel-2-land-cover-classifier))*

---

## 📌 Latar Belakang

Klasifikasi tutupan lahan biasanya membutuhkan proses panjang: unduh citra, masking awan, digitasi training sample, training model, hingga uji akurasi — semuanya lewat script. Aplikasi ini membungkus seluruh alur kerja tersebut ke dalam satu antarmuka interaktif berbasis GEE App, sehingga proses klasifikasi bisa dilakukan langsung dari browser tanpa menulis kode.

---

## ✨ Fitur Utama

- 🗺️ **AOI Fleksibel:** Dukungan Dual-Source AOI melalui pencarian otomatis batas administrasi global (FAO GAUL 2015 tingkat Negara, Provinsi, hingga Kabupaten/Kota), impor Shapefile langsung dari GEE Asset pribadi, serta fitur digitasi manual (gambar poligon/kotak) interaktif di peta.
- ☁️ **Akuisisi & Masking Awan:** filter tanggal & ambang batas awan, dengan 3 metode masking (Cloud Score+, SCL, QA60).
- 📈 **16 Indeks Spektral Otomatis:** NDVI, EVI2, NDWI, MNDWI, NDMI, NDBI, NBR, NDRE, GCVI, SAVI, dan lainnya — dihitung otomatis dari band Sentinel-2.
- 🤖 **3 Model Klasifikasi:** Random Forest, Gradient Tree Boost, dan SVM, dengan parameter yang bisa disesuaikan (jumlah pohon, kernel, shrinkage, dll).
- 🎨 **5 Skema Palet Kelas Siap Pakai:** KLHK, ESA WorldCover, IGBP, MapBiomas, dan NLCD — atau tambah kelas manual dengan warna kustom.
- ✏️ **Digitasi Training Sample Langsung di Peta**, atau impor sampel dari shapefile (GEE Asset) dengan pemetaan kolom otomatis.
- 📊 **Statistik & Grafik Otomatis:** Overall Accuracy, Kappa, serta luas area (Ha) per kelas lengkap dengan bar chart dan pie chart.
- ⬇️ **Ekspor Hasil Klasifikasi** ke Google Drive atau GEE Asset dengan resolusi pilihan (10/20/30m).
- 🌐 **Bilingual:** antarmuka Bahasa Inggris & Indonesia.

---

## 🛠️ Teknologi

- **Platform:** Google Earth Engine (GEE App / UI API)
- **Bahasa:** JavaScript (Earth Engine API)
- **Sumber Data:** `COPERNICUS/S2_SR_HARMONIZED` (Sentinel-2A/B Surface Reflectance)
- **Algoritma:** `ee.Classifier.smileRandomForest`, `ee.Classifier.smileGradientTreeBoost`, `ee.Classifier.libsvm`

---

## 🧭 Cara Penggunaan

1. Muat AOI (Pencarian Ketik batas administrasi global FAO GAUL 2015, gambar manual atau dari asset).
2. Atur rentang tanggal, ambang awan, dan metode masking, lalu klik **LOAD COMPOSITE**.
3. Pilih model klasifikasi & sesuaikan parameternya.
4. Tambah kelas tutupan lahan (manual atau impor dari shapefile), lalu digitasi sampel titik/poligon di peta untuk tiap kelas.
5. Klik **RUN CLASSIFICATION** — peta hasil, akurasi, dan statistik luas akan tampil otomatis.
6. Ekspor hasil klasifikasi ke Drive/Asset sesuai kebutuhan.

---

## 👤 Author

**Ridho Gustiawan** — GIS / Remote Sensing Analyst
[GitHub](https://github.com/rdhgstwn) · [LinkedIn](https://www.linkedin.com/in/rdhgstwn)