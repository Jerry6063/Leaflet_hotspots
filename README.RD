# Final Project — Jogging Corridors (SF)
**Student:** Zhengrui Hao  
**Critics:** Meli / Lucien Wilson  
**Program:** CDP · **Semester:** S25

## 1) What this image is
**Final Image:** `CDP Meli ZhengruiHao S25 01 JoggingCorridors.png` (6000×4000)  
A single, stand‑alone high‑resolution image that shows **jogging route density and hotspots in San Francisco**, with on‑image panels for method and notes. The page follows the **Skimmers / Swimmers / Divers** hierarchy:

- **Skimmers (title + one‑sentence insight)**  
  Jogging concentrates along waterfronts and continuous green corridors.
- **Swimmers (Methods & Workflow panel)**  
  Data, pipeline, parameters (see §3), and reproducible web tooling.
- **Divers (bottom band)**  
  Top‑5 hotspots table, annotations, fine print, and legend note.

## 2) Motivation & Hypothesis
**Question:** Where do runners actually concentrate in the city? Do these corridors align with waterfront edges and continuous greenways?  
**Hypothesis:** High‑frequency running corridors **cluster along the waterfront and continuous green edges**; network continuity and edge accessibility are key drivers.

## 3) Methods (from this course) & Workflow
This project ports course methods into a **browser‑native, reproducible workflow** and bridges with the Mapping/GIS course.

- **Deriving Spatial Data**  
  GPS points → **2D histogram (800×800 bins)** → **Gaussian smoothing (σ=3 bins)** → **local maxima detection** (**Top‑K=5**, **min separation=40 bins**). Outputs: density surface and hotspot centroids.
- **Web Interoperability**  
  Custom **Leaflet + Canvas** tool for line overlay, heatmap, and animated “snake reveal”; exports **4K PNG, GIF**, and a **transparent callout overlay** (numbered labels) for layout.
- **Target View**  
  Fixed viewport and aspect ratio, ensuring **1:1 pixel alignment** among base map, density, and callouts; consistent batch export.
- **Type Families**  
  Skimmers/Swimmers/Divers hierarchy with controlled weights, sizes, and spacing for legibility.
- **Distance‑Based Walkability Metrics (extension)**  
  Prepared to join hotspots with waterfront/green‑corridor features for distance/continuity correlation in the slide deck.

**Data & Params**  
- Runkeeper routes (SF): **1,000 routes / 37,024 points**  
- Projection: Web Mercator (city scale)  
- Grid: 800×800 bins; Smoothing: σ=3; Top‑K: 5; Min separation: 40 bins

## 4) Results — Derived Spatial Dataset
- **Structure:** Hotspots align with **Crissy Field–Marina waterfront**, **Embarcadero promenade**, and **park‑edge continuous paths**; secondary clusters appear along neighborhood green corridors and the Market St spine.  
- **Anomalies:** Isolated highs tied to single long activities are attenuated by smoothing and separation constraints.  
- **Interpretation:** High‑use paths coincide with **long, continuous, signal‑free corridors**, supporting the waterfront/greenway hypothesis.

## 5) Why this satisfies the assignment
- **A design space (not tiled screenshots):** One image integrates *density field + route network + hotspot callouts + method/parameters*, with on‑image panels explaining process and insights.  
- **A new tool:** A browser‑native analyzer offering animation/heat/exports/transparent callouts; easy to reproduce (drop‑in CSV).  
- **Exploration of a derived dataset:** Density + hotspots derived from GPS; Top‑5 table and interpretations; ready to join with external datasets (waterfront lines, green corridors, POIs) for correlation.  
- **Insights & Conclusions:** One‑sentence thesis plus annotated hotspots communicate the core claim; layout follows **Skimmers–Swimmers–Divers** for concise legibility.  
- **Cross‑course evidence:** Direct tie‑in with **Mapping/GIS** (projection, gridding, spatial join, metrics, visualization).

## 6) Reproducibility — How to run
Two zero‑install pages included:

1. `leaflet.html` + `leaflet.js`  
   - Upload CSV → auto‑detect `latitude / longitude / route id` → draw routes/heat.  
   - `Play` a route (default speed 20); color picker for the moving dot.  
   - `Export PNG (4k)` renders base + overlays; `Export GIF` makes the animation.  
   - **Callouts:** Paste `lon,lat,label` → `Export overlay PNG` to get a **transparent annotation layer**.

2. `final_composer.html` (6000×4000 compositor)  
   - Upload **main map** (4K PNG), optional **density inset**, and optional **transparent overlay**.  
   - Edit title/methods/notes/table; everything is drawn **on top of the map**.  
   - One‑click **Export PNG (6000×4000)** with correct naming:  
     `CDP Meli ZhengruiHao S25 01 JoggingCorridors.png`.

## 7) Limitations & Assumptions
- **Sampling bias:** GPS frequency and runner self‑selection.  
- **Smoothing effects:** σ too large may merge narrow corridors; σ too small raises noise.  
- **Projection/scale:** Web Mercator acceptable at city scale; length measures need care at high latitudes.  
- **Temporal facets:** Not split by weekday/weekend or time‑of‑day yet (planned for slides).

## 8) Slide deck (5‑page suggested outline)
1. **Motivation / Hypothesis** — problem, scope, data.  
2. **Methods** — points→grid→smoothing→local maxima; parameters; web tool screenshots.  
3. **Design Space / Tool** — animation, heatmap, exports, transparent callouts; reproducibility.  
4. **Derived Dataset & Findings** — density/hotspots map + Top‑5 table; anomalies; interpretation.  
5. **Insights & Next** — conclusion; next steps (joins with waterfront/green corridors; distance/continuity metrics; temporal slices).

## 9) Files
- `CDP Meli ZhengruiHao S25 01 JoggingCorridors.png` — final submission image  
- `leaflet.html`, `leaflet.js` — browser‑based analysis/export tool  
- `final_composer.html` — high‑res compositor (6000×4000)  
- `runkeeper-routes-sf.csv` — sample/default dataset

---

**Contact:** zhengrui.hao@example.com — Available for a 1–2 minute live demo (CSV → final image).
