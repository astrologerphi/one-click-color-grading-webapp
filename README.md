# CHROMA.RAW — One-Click AI Color Grading Studio

A darkroom-grade, static web application for grading Sony Alpha (**A7C II / ILCE-7CM2**) and other camera RAW photos using **[flashraw](https://github.com/ybouane/flashraw)** (WebAssembly) inside a dedicated Web Worker and **Google Gemini API** structured JSON output.

All RAW decoding, image grading, and JPEG encoding run **100% locally in your browser**. Only a compressed preview image (max 1024px JPEG), your prompt, and an optional style reference image are sent to the Gemini API.

---

## Features

- **In-Browser RAW Decoding (`flashraw` WASM)**
  - Runs inside a dedicated ES-module Web Worker (`src/workers/rawProcessor.worker.ts`) with SIMD128 acceleration so the UI never freezes.
  - Decodes Sony `.ARW` (plus `.DNG`, `.CR2`, `.CR3`, `.NEF`, `.RAF`, `.RW2`, `.ORF`, `.PEF`, `.SRW`, and standard `.JPG/.PNG/.WEBP`) into true **linear-light RGB** floating-point buffers with EXIF orientation handling.
  - Full-resolution non-destructive JPEG export (Original, 4K, or 2K, adjustable quality) computed in the Web Worker.
- **Gemini AI Structured Color Grading**
  - Sends the compressed target photo preview, your creative prompt, EXIF context, and optional reference image to Gemini's `generateContent` API using strict `responseSchema` JSON output.
  - Returns a named look, concise colorist reasoning, and full grading parameters across exposure, contrast, highlights/shadows/whites/blacks, white balance, vibrance/saturation, 5-point tone curve, 3-way split toning, 8-band HSL mixer, clarity, vignette, and film grain.
  - Live **Grade Strength** slider (0–100%), collapsible **Structured JSON** viewer, and copy/paste JSON preset support.
  - Built-in model selector with a **Fetch** button to discover active Gemini models for your API key.
- **Reference Image Library (`localStorage`)**
  - Upload (or drag-and-drop) style reference images directly into the main workspace.
  - Automatically resizes and compresses references (max 640px JPEG) before saving to `localStorage` with a live storage usage meter.
  - Click any thumbnail to toggle it as the active style reference for Gemini.
- **Single-RAW Cache (`IndexedDB`)**
  - Strictly caches **only one** active RAW photo in IndexedDB (`chroma-raw-cache-v1`). Uploading a new photo automatically clears and replaces the previous cached record so storage never grows.
- **Pro Darkroom UI**
  - Obsidian studio palette (`#09090B` / `#111114`) with Sony Alpha vermilion (`#E8642C`) accents, `Space Grotesk`, `Inter`, and tabular `JetBrains Mono` typography.
  - Draggable **Before / After Split Wipe** canvas, **Graded** and **Original** modes, hold-`Space` quick original preview, and live **RGB Histogram** HUD.
  - Interactive **Fine-Tune** panel with center-zero bidirectional precision sliders, live SVG 5-point tone curve preview, 3-way split toning, and 8-band HSL color mixer.

---

## Architecture

```text
public/
└── favicon.svg                # CHROMA.RAW SVG brand favicon
src/
├── components/
│   ├── AdjustmentsPanel.tsx   # Tone curve SVG, Light, WB, Split Tone, HSL, Finishing
│   ├── Histogram.tsx          # Real-time RGB histogram canvas HUD
│   ├── PhotoViewport.tsx      # Viewfinder dropzone, split-wipe canvas, floating bar
│   ├── PrecisionSlider.tsx    # Center-zero bidirectional slider (dbl-click reset)
│   ├── PromptPanel.tsx        # Prompt studio, Reference Library picker, AI Look Card
│   ├── SettingsModal.tsx      # Gemini API key, model fetcher, storage summary
│   └── TopBar.tsx             # Brand mark, EXIF pill, worker status, Export JPG
├── data/
│   └── presets.ts             # Creative film & editorial prompt chips
├── engine/
│   ├── colorGrading.ts        # Pure TS linear-light grading pipeline & LUTs
│   └── __tests__/
│       └── colorGrading.test.ts
├── services/
│   ├── geminiClient.ts        # Gemini REST API structured output client
│   ├── rawCache.ts            # IndexedDB single-RAW cache
│   ├── rawWorkerClient.ts     # Typed async worker facade with preview coalescing
│   ├── referenceLibrary.ts    # localStorage reference image library
│   └── __tests__/
│       └── geminiClient.test.ts
├── styles/
│   ├── tokens.css             # Darkroom color & typography tokens
│   └── app.css                # Complete studio layout & control styles
├── types/
│   └── grading.ts             # GradeParams, clamping, blending, Worker protocols
├── workers/
│   └── rawProcessor.worker.ts # Dedicated flashraw WASM & export worker
├── App.tsx
└── main.tsx
```

---

## Getting Started

### Prerequisites

- **Node.js ≥ 18** (verified on Node v26.15.0)
- A **Google Gemini API key** (configured in the in-app **Settings** modal and stored only in `localStorage`)

### Install & Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

> **Local Dev API Key (`secret.txt`)**: You can optionally place your Gemini API key in a git-ignored `secret.txt` file at the project root. The Vite **dev server only** exposes a helper endpoint (`/__dev/secret-key`) so the Settings modal can offer a one-click load button during local development. `secret.txt` is excluded in `.gitignore` and never bundled into `dist/`.

### Test & Build

```bash
# Run unit tests (grading engine + Gemini JSON parser)
npm test

# Type-check and build the static production bundle into dist/
npm run build

# Preview the production build locally
npm run preview
```

---

## Static Deployment

Because `CHROMA.RAW` is a purely static webapp, you can deploy the `dist/` folder to any static host (Vercel, Netlify, Cloudflare Pages, GitHub Pages). For optimal WebAssembly performance and MIME handling, ensure `.wasm` files are served as `application/wasm`.

---

## Changelog / Progress

- **Initial Release (`1.0.0`)**:
  - Scaffolded Vite + React + TypeScript project with `flashraw` (`0.7.0`) WASM in a dedicated ES module Web Worker.
  - Built pure TypeScript linear-light color grading engine (exposure, WB, highlights/shadows/whites/blacks, monotone cubic Hermite tone curve, 8-band raised-cosine HSL mixer, 3-way split toning, smart vibrance with skin protection, clarity, radial vignette, deterministic film grain, and RGB histogram).
  - Implemented Gemini API REST structured output client with strict `responseSchema`, parameter clamping, and dynamic model discovery.
  - Added single-RAW IndexedDB cache and `localStorage`-backed Reference Image Library with drag-and-drop upload and storage usage bar.
  - Crafted obsidian darkroom UI with Sony Alpha vermilion accents, split-wipe before/after preview, floating histogram HUD, and Settings modal.
  - Added 12 passing Vitest unit tests and verified clean production build (`dist/` with emitted worker and WASM assets).
- **Favicon & Theme Color**:
  - Added bespoke CHROMA.RAW SVG favicon ([public/favicon.svg](public/favicon.svg)) matching the Sony Alpha vermilion darkroom emblem.
  - Linked `/favicon.svg` and added `#09090b` `theme-color` meta tag in [index.html](index.html).
