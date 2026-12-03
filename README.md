<div align="center">

# VID — Fast Video Editor

**A browser-based video editor for marketing teams: trim, format and brand social videos in minutes.**

[![Live demo](https://img.shields.io/badge/▶_Live_demo-GitHub_Pages-e4f54a?style=for-the-badge&labelColor=0a0a0b)](https://kimanhnguyenfr-cmd.github.io/VID-Video-Editor/)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/Vanilla_JS-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![FFmpeg](https://img.shields.io/badge/FFmpeg-007808?style=for-the-badge&logo=ffmpeg&logoColor=white)

<img src="docs/screenshots/tour.gif" alt="VID — animated tour of the editor" width="100%">

**[Open the editor →](https://kimanhnguyenfr-cmd.github.io/VID-Video-Editor/)**

</div>

---

## Table of contents

- [About the project](#about-the-project)
- [Preview](#preview)
- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Run locally](#run-locally)
- [API overview](#api-overview)
- [Deploy the editor with GitHub Pages](#deploy-the-editor-with-github-pages)
- [Roadmap](#roadmap)
- [Credits](#credits)

---

## About the project

Every new platform and format creates another demand for video, while marketing teams are asked to deliver more
with the same resources. Professional editing tools are powerful but slow to learn.

**VID** rethinks video editing from a marketer's point of view: instead of a complex timeline and filmmaking tools,
it focuses on what teams actually need — a fast, intuitive way to **trim, reformat and brand** videos that are ready to publish.

The repository contains two parts:

| Part | What it is |
|---|---|
| **`frontend/`** | The editor itself — a single static web app that runs entirely in the browser (editing, preview and export). Works without the backend. |
| **`backend/`** | An optional Node.js API: user accounts, 7-day free trial, MP4 conversion, Script to Video (Pixabay), music suggestions (Jamendo), templates and lead capture. |

> Status: working MVP / prototype. Pricing and company details shown in the app are demo content.

---

## Preview

> Screenshots are taken from the live editor at 1600 × 1000. Sample footage: 3D renders from [Peekaboo](https://github.com/kimanhnguyenfr-cmd/Peekaboo-Interface).

### 1 · Edit

| Load clips — set the target length | Editor — clips on the timeline, title & subtitle overlays |
|---|---|
| <img src="docs/screenshots/video-length.jpg" alt="Video length dialog after loading clips"> | <img src="docs/screenshots/editor.jpg" alt="Main editor with overlays and timeline"> |

### 2 · One video, every format

Switch the export ratio in one click — overlays stay in place. The safe-zone guide shows where platform UI will cover the frame.

| 9:16 — Stories, Reels, TikTok (with safe zone) | 1:1 — Feed posts |
|---|---|
| <img src="docs/screenshots/format-9-16.jpg" alt="Vertical 9:16 format with safe zone guide"> | <img src="docs/screenshots/format-1-1.jpg" alt="Square 1:1 format"> |

### 3 · Automate

| Automatic assembly — length & energy level | Script to Video — one sentence = one clip | Auto captions — Whisper, in the browser |
|---|---|---|
| <img src="docs/screenshots/auto-assembly.jpg" alt="Automatic assembly dialog"> | <img src="docs/screenshots/script-to-video.jpg" alt="Script to Video dialog"> | <img src="docs/screenshots/auto-captions.jpg" alt="Auto captions dialog"> |

### 4 · Product pages

| Pricing — Free, Premium, Premium Annual | About us |
|---|---|
| <img src="docs/screenshots/pricing.jpg" alt="Pricing page"> | <img src="docs/screenshots/about.jpg" alt="About page"> |

### 5 · Light & dark themes

| Light theme | Empty state (dark) |
|---|---|
| <img src="docs/screenshots/light-theme.jpg" alt="Editor in light theme"> | <img src="docs/screenshots/empty-state.jpg" alt="Editor empty state in dark theme"> |

<p align="center"><img src="docs/screenshots/workspace.jpg" alt="Workspace with a saved project" width="80%"><br><sub>Workspace — saved projects, stored in the browser</sub></p>

---

## Features

**Editing**
- Import several clips at once (any format, up to 60 s each) and add a music or voice-over track
- Timeline with **Overlays / Video / Audio** lanes, zoom, playhead, in/out handles
- **Split** at the playhead, drag clips to reorder, multi-select and delete
- Reposition the video inside the frame by dragging, crop images, per-clip volume
- **Undo / redo**, keyboard shortcuts (Space = play/pause, Delete = remove selection)

**Formats & branding**
- Export ratios **16:9 · 9:16 · 1:1 · 4:5**, with an optional safe-zone guide
- 6 text templates: **Simple, Classic, Creative, Playful, Bold, Modern**
- Overlays: colour background, title, subtitle, text block, logo (SVG/PNG/JPG), image — with colour, font, size and 9-point alignment
- Colour backgrounds can be added as an overlay or **inserted** as a clip

**Automation**
- **Automatic assembly** — picks the most dynamic moments across your clips (audio + motion analysed locally) for a chosen length and energy level; can suggest a free music track
- **Script to Video** — each sentence of your script becomes a clip matched from Pixabay's free library, with the line on screen *(needs the backend)*
- **Auto captions (beta)** — speech-to-text with OpenAI Whisper via Transformers.js, **fully in the browser**: no server, no account, no per-minute cost (EN, FR, VI, auto-detect)

**Product**
- **Export** rendered in the browser; converted to **MP4** by the backend when logged in
- **Workspace** — save and reopen projects (stored locally in the browser)
- Login (email/password or Google), 7-day free trial by email code, pricing page, about page
- **Dark / light** theme, built-in tutorial video

---

## How it works

```
┌──────────────────────── Browser ─────────────────────────┐
│  frontend/index.html                                      │
│  • Load clips → edit on timeline → preview                │
│  • Export: frames drawn on <canvas> → MediaRecorder → WebM│
│  • Auto captions: Whisper (Transformers.js) on-device     │
└───────────────┬───────────────────────────────────────────┘
                │  optional — when logged in
                ▼
┌──────────────────────── backend/ (Node.js) ──────────────┐
│  Express API  /api/...                                    │
│  • auth (JWT, bcrypt, Google) · 7-day trial (email code)  │
│  • exports: WebM → MP4 with FFmpeg (libx264 + aac)        │
│  • pixabay: script → matching stock clips                 │
│  • jamendo: free music suggestions                        │
│  • templates · leads (CSV)                                │
│  PostgreSQL · local storage/ (S3 / R2 in production)      │
└───────────────────────────────────────────────────────────┘
```

Without the backend, the editor still works for editing, automatic assembly, auto captions and WebM export.

---

## Tech stack

| Layer | Technology |
|---|---|
| Editor | HTML5, CSS3, vanilla JavaScript (no framework, no build step) · Canvas API · MediaRecorder API |
| AI in the browser | Transformers.js + OpenAI Whisper (speech-to-text) |
| Backend | Node.js, Express, PostgreSQL (`pg`), JWT, bcrypt, Multer, Nodemailer, Google Auth Library |
| Video processing | FFmpeg |
| External APIs | Pixabay (stock video), Jamendo (music) |
| Infra | Docker / Docker Compose · GitHub Pages (editor) |
| Fonts | Roboto, JetBrains Mono (Google Fonts) |

---

## Project structure

```
.
├── index.html                  # Redirects to frontend/ (so GitHub Pages opens the editor)
├── frontend/
│   ├── index.html              # Editor markup: top bar, sidebar steps, canvas, timeline, modals
│   ├── css/
│   │   └── style.css           # Design tokens, dark/light themes, layout, components
│   ├── js/
│   │   └── main.js             # All editor logic: timeline, overlays, templates, export, auth…
│   └── assets/
│       └── videos/
│           └── tutorial.mp4    # Built-in tutorial video
├── backend/
│   ├── src/
│   │   ├── server.js           # Entry point
│   │   ├── config/             # All environment variables in one place
│   │   ├── routes/             # auth, trial, templates, exports, analyzeHighlights, leads, pixabay, jamendo
│   │   ├── services/           # ffmpeg, email, autoclip, pixabay, scriptParser, csvLog
│   │   ├── middleware/         # JWT check
│   │   ├── db/                 # PostgreSQL pool + migration
│   │   └── utils/
│   ├── db/schema.sql           # Tables: users, templates, export_jobs
│   ├── storage/                # Runtime files (git-ignored)
│   ├── .env.example            # Copy to .env and fill in
│   ├── Dockerfile
│   ├── docker-compose.yml
│   └── README.md               # Detailed backend docs (French)
└── docs/
    └── screenshots/            # Images used in this README
```

---

## Run locally

### Editor only

```bash
cd frontend
python3 -m http.server 8000
# open http://localhost:8000
```

### Editor + backend (Docker)

```bash
cd backend
cp .env.example .env          # add your keys (Pixabay, Jamendo, SMTP, Google) — optional
docker compose up --build     # PostgreSQL + API on http://localhost:4000
docker compose exec api node src/db/migrate.js   # first run only
```

Then in the editor, click **Login** → server address `http://localhost:4000`.

### Backend without Docker

```bash
cd backend
npm install
cp .env.example .env          # point DATABASE_URL to your local PostgreSQL
npm run migrate
npm run dev
```

> Never commit your real `.env` — it is git-ignored. Only `.env.example` (no secrets) is in the repo.

---

## API overview

| Method | Route | Description |
|---|---|---|
| `POST` | `/api/auth/register` · `/api/auth/login` | Create account / log in (JWT) |
| `POST` | `/api/auth/google` | Google sign-in |
| `POST` | `/api/auth/trial/start` · `/verify` | 7-day free trial by email code |
| `GET` | `/api/templates` · `/api/templates/:id` | List / get templates |
| `POST` `DELETE` | `/api/templates` · `/:id` | Create / delete a template *(admin)* |
| `POST` | `/api/exports` | Upload a WebM export → MP4 conversion |
| `GET` | `/api/exports/:id` · `/:id/download` | Job status / download MP4 |
| `POST` | `/api/pixabay/generate-from-script` | Script → matching stock clips |
| `GET` | `/api/jamendo/search` | Free music suggestions |
| `POST` | `/api/leads/plan-interest` | Log interest in a pricing plan |
| `GET` | `/health` | Health check |

Full details in [`backend/README.md`](backend/README.md).

---

## Deploy the editor with GitHub Pages

1. **Settings → Pages**
2. **Build and deployment** → *Deploy from a branch* → branch `main`, folder `/ (root)` → **Save**
3. The editor is published at **https://kimanhnguyenfr-cmd.github.io/VID-Video-Editor/**

GitHub Pages only hosts the static editor. To use login, MP4 export, Script to Video and music suggestions online,
deploy `backend/` separately (e.g. Render, Railway, Fly.io) and enter its address in the editor's Login panel.

---

## Roadmap

- Move file storage to S3 / Cloudflare R2
- Render queue (BullMQ + Redis) for parallel exports, real export progress via `ffprobe`
- Payments (Stripe Checkout) on the pricing plans
- Brand kit: company colours and fonts pre-filled in the editor
- Templates loaded from the API instead of built-in

---

## Credits

**Product concept, UX/UI design & art direction:** Kym — [kym-design.com](https://kym-design.com)

Sample footage in screenshots: 3D renders from the Peekaboo project.
Stock video by [Pixabay](https://pixabay.com) · Music suggestions by [Jamendo](https://www.jamendo.com) (free tier = non-commercial use only) ·
Speech recognition: OpenAI Whisper via [Transformers.js](https://github.com/huggingface/transformers.js).

© 2026 VID. All rights reserved.
