# VaultFlow.ai — Tech Stack Document

**Version:** v1.4 — Simplified Google Drive (Files Only) **Status:** In Review **Linked PRD:** VaultFlow_PRD_v1.3.md **Date:** March 2025

---

## Overview

This document defines the complete technology stack for VaultFlow.ai — a web-based academic learning roadmap generator. Every choice below is driven by three principles: **fast to build**, **easy to extend across phases**, and **well-suited for academic text processing workloads**.

### Changelog

|Version|Change|
|---|---|
|v1.0|Initial stack — React + Vite, Node/Express, BullMQ, local PostgreSQL|
|v1.1|Next.js, FastAPI, Supabase, Docker optional, FastAPI BackgroundTasks|
|v1.2|DOCX + PPTX parsers, YouTube + web link ingestion|
|v1.3|Google Drive integration via OAuth + Google Drive API; Google Picker UI|

---

## Stack at a Glance

| Layer                        | Technology              | Version                          |
| ---------------------------- | ----------------------- | -------------------------------- |
| Frontend Framework           | Next.js                 | 14 (App Router)                  |
| Styling                      | Tailwind CSS            | v3                               |
| Backend API                  | Python + FastAPI        | Python 3.11, FastAPI 0.111       |
| PDF Parsing                  | PyMuPDF                 | 1.24                             |
| DOCX Parsing                 | python-docx             | 1.1                              |
| PPTX Parsing                 | python-pptx             | 0.6                              |
| Caption Parsing              | webvtt-py               | 0.5                              |
| Markdown Parsing             | mistletoe               | 1.3                              |
| YouTube Ingestion            | youtube-transcript-api  | 0.6                              |
| Web Link Ingestion           | httpx + BeautifulSoup4  | httpx 0.27, bs4 4.12             |
| **Google Drive Auth**        | **Google OAuth 2.0**    | **via google-auth-oauthlib**     |
| **Google Drive Fetch**       | **Google Drive API v3** | **google-api-python-client 2.x** |
| **Drive File Picker**        | **Google Picker API**   | **browser-side JS widget**       |
| Background Tasks             | FastAPI BackgroundTasks | built-in                         |
| Database                     | Supabase (PostgreSQL)   | PostgreSQL 16                    |
| File Storage                 | Supabase Storage        | built-in                         |
| Containerization             | Docker + Compose        | Optional — learn after Phase 1   |
| Language (Backend + Workers) | Python                  | 3.11                             |
| Language (Frontend)          | TypeScript              | 5.x                              |

---

## Supported Input Types

|Input Type|Format|Source|Parser|Pointer Format|
|---|---|---|---|---|
|PDF document|`.pdf`|Upload or Google Drive|PyMuPDF|`filename.pdf — Page 4`|
|Word document|`.docx`|Upload or Google Drive|python-docx|`filename.docx — Page 3`|
|PowerPoint|`.pptx`|Upload or Google Drive|python-pptx|`filename.pptx — Slide 7`|
|Google Docs|Google format|Google Drive|Export → python-docx|`My Doc.gdoc — Section Name`|
|Google Slides|Google format|Google Drive|Export → python-pptx|`My Slides.gslides — Slide 5`|
|Video captions|`.vtt`, `.srt`|Upload|webvtt-py|`filename.vtt — [00:02:14]`|
|Markdown notes|`.md`|Upload or Google Drive|mistletoe|`filename.md — Section 2 > 2.3`|
|YouTube video|URL|Paste|youtube-transcript-api|`youtube.com/watch?v=xxx — [00:04:30]`|
|Web page / article|URL|Paste|httpx + BeautifulSoup4|`arxiv.org/abs/xxx — Section 2`|

---

## Scalability Note — Handling 5–10 Files + Links

| Scenario                           | Expected Time         | Notes                                       |
| ---------------------------------- | --------------------- | ------------------------------------------- |
| 5 PDFs (10–20 pages each)          | ~5–10 seconds         | Concurrent background tasks                 |
| 10 mixed files + 3 links           | ~30–60 seconds        | All dispatched in parallel                  |
| 10 Drive files (individual select) | ~20–50 seconds        | Download + parse runs concurrently per file |
| Google Docs export + parse         | ~5–10 seconds per doc | Export to DOCX adds ~1–2 seconds overhead   |

---

## 1. Frontend

### 1.1 Next.js 14

- **Role:** Core UI framework for the browser-based web app.
- **Version:** Next.js 14 with App Router
- **Why Next.js:** File-based routing, server components, and API routes that proxy to FastAPI without exposing the backend URL. Natural fit as VaultFlow grows across phases.

### 1.2 Tailwind CSS

- **Role:** Utility-first styling.
- **Version:** v3

### 1.3 Upload UI — Files, Links, and Google Drive

The ingestion interface has three input methods in one session:

- **File zone:** Drag-and-drop for `.pdf`, `.docx`, `.pptx`, `.vtt`, `.srt`, `.md` — up to 10 files, 200 MB each
- **Link input:** Repeatable text input for YouTube and web page URLs — up to 10 links
- **Google Drive button:** Opens Google Picker → user selects files or a folder → VaultFlow fetches them automatically
- **Unified queue:** All items (manual uploads, links, Drive files) appear in the same processing list with individual status indicators

### 1.4 Google Picker API (Frontend)

- **Role:** Google's own file browser widget — lets users navigate and select files/folders from their Drive without VaultFlow ever seeing their full Drive contents.
- **Why Google Picker over building a custom file browser:** Google provides this widget officially. It handles OAuth consent, folder navigation, and multi-select out of the box. You embed it with a few lines of JavaScript — no need to build a Drive UI from scratch.
- **How it works on the frontend:**
    1. User clicks "Import from Google Drive"
    2. Google OAuth popup — user signs in and grants VaultFlow **read-only** access to Drive
    3. Google Picker widget opens — user browses and selects files or a folder
    4. Frontend receives the selected file IDs and OAuth access token
    5. Frontend sends file IDs + token to the FastAPI backend
    6. Backend fetches the actual file content using the Drive API

### 1.5 Key Frontend Libraries

|Library|Purpose|Version|
|---|---|---|
|`react-dropzone`|Drag-and-drop multi-file upload|14.x|
|`axios`|HTTP client for API calls|1.x|
|`zustand`|Global state for upload queue and per-item status|4.x|
|`@tanstack/react-query`|Polling for parse job status|5.x|
|`lucide-react`|Icon set|latest|
|Google Picker API|Drive file browser widget (loaded via script tag)|v3 (Google CDN)|

---

## 2. Backend API

### 2.1 Python + FastAPI

- **Role:** HTTP API gateway — handles file uploads, link submissions, Google Drive fetch requests, and exposes NIR data to the frontend.
- **Version:** Python 3.11, FastAPI 0.111

### 2.2 API Endpoints (Phase 1 — updated)

| Method | Endpoint                | Purpose                                                     |
| ------ | ----------------------- | ----------------------------------------------------------- |
| `POST` | `/upload/files`         | Accept multipart file upload (1–10 files)                   |
| `POST` | `/upload/links`         | Accept list of URLs (YouTube + web pages)                   |
| `POST` | `/upload/drive`         | Accept Google Drive file IDs + OAuth token; fetch and parse |
| `GET`  | `/status/{item_id}`     | Poll parse status for a single item                         |
| `GET`  | `/session/{session_id}` | Get all items and statuses for a session                    |
| `GET`  | `/nir/{session_id}`     | Retrieve all NIR chunks for a completed session             |

### 2.3 Key Backend Libraries

| Library                    | Purpose                                                 | Version |
| -------------------------- | ------------------------------------------------------- | ------- |
| `python-multipart`         | Multipart file upload handling                          | 0.0.9   |
| `pydantic`                 | Request/response schema validation                      | 2.x     |
| `supabase-py`              | Supabase DB and file storage client                     | 2.x     |
| `python-dotenv`            | Load `.env` config                                      | 1.x     |
| `httpx`                    | Async HTTP client (web page fetching + Drive downloads) | 0.27    |
| `google-auth-oauthlib`     | Google OAuth 2.0 token validation and refresh           | 1.x     |
| `google-api-python-client` | Google Drive API v3 client (file metadata + download)   | 2.x     |

---

## 3. Google Drive Integration (Detail)

### 3.1 Authentication Flow — Google OAuth 2.0

VaultFlow uses **OAuth 2.0 with read-only Drive scope** — it never asks for write access and never stores the user's Google credentials.

```
Scope requested: https://www.googleapis.com/auth/drive.readonly
```

**Step-by-step flow:**

1. Frontend loads Google Identity Services JS library
2. User clicks "Import from Google Drive"
3. Google OAuth consent screen appears — user approves read-only access
4. Google returns a short-lived **access token** to the frontend (valid for 1 hour)
5. User selects files via Google Picker
6. Frontend sends `{ access_token, file_ids[] }` to `POST /upload/drive`
7. Backend uses the token to call the Drive API — token is **never stored**, used once per request

**Why not store the token in Supabase?** For Phase 1 (no user accounts), there is nothing to associate a token with. The user re-authenticates each session. When user accounts are added in Phase 5, refresh tokens can be stored securely in Supabase with proper encryption.

### 3.2 Google Drive API v3 — File Fetching

- **Role:** Download file content from Google Drive using the OAuth access token.
- **Library:** `google-api-python-client` 2.x
- **How it works per file type:**

|Drive File Type|MIME Type|Action|Handed To|
|---|---|---|---|
|Regular PDF|`application/pdf`|Direct download|PyMuPDF parser|
|Regular DOCX|`application/vnd.openxmlformats-officedocument.wordprocessingml.document`|Direct download|python-docx parser|
|Regular PPTX|`application/vnd.openxmlformats-officedocument.presentationml.presentation`|Direct download|python-pptx parser|
|Regular MD|`text/markdown`|Direct download|mistletoe parser|
|**Google Docs**|`application/vnd.google-apps.document`|Export as DOCX|python-docx parser|
|**Google Slides**|`application/vnd.google-apps.presentation`|Export as PPTX|python-pptx parser|
|Google Sheets|`application/vnd.google-apps.spreadsheet`|⚠️ Skip + warn user|—|
|Other types|anything else|⚠️ Skip + warn user|—|

**Export logic (Google Docs → DOCX):**

python

```python
# Export Google Doc as DOCX in memory (no disk write needed)
request = drive_service.files().export_media(
    fileId=file_id,
    mimeType="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)
# Result passed directly to python-docx — same pipeline as manual DOCX upload
```

### 3.3 Files Only — No Folder Import (Phase 1)

Google Drive import supports individual file selection only. Folder import is explicitly out of scope for Phase 1 and can be added later if needed.

- User selects individual files via Google Picker (multi-select is supported)
- No folder browsing or folder-level import
- Selected files are queued as individual background tasks — same pipeline as manual uploads
- If folder import is needed later, it can be added as a single endpoint without changing any parser logic

### 3.4 Google Cloud Setup (Developer Steps)

To enable the Drive integration, you need to set up a Google Cloud project once:

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Create a new project → Enable **Google Drive API** and **Google Picker API**
3. Create OAuth 2.0 credentials (Web Application type)
4. Add your domain to the authorized origins (e.g., `http://localhost:3000` for dev)
5. Copy the **Client ID** and **API Key** to your `.env`

env

```env
GOOGLE_CLIENT_ID=your-oauth-client-id.apps.googleusercontent.com
GOOGLE_API_KEY=your-api-key
GOOGLE_DRIVE_SCOPE=https://www.googleapis.com/auth/drive.readonly
```

---

## 4. Parsing Workers (Python)

All parsers run as FastAPI BackgroundTasks. Drive-sourced files go through the exact same parsers as manually uploaded files — the only difference is how the file content arrives (downloaded from Drive vs. received via multipart upload).

### 4.1 PDF — PyMuPDF 1.24

- Pointer: `filename.pdf — Page N`
- Limitation: Scanned PDFs flagged; OCR is Phase 2.

### 4.2 DOCX — python-docx 1.1

- Handles both manual `.docx` uploads and Google Docs exports.
- Pointer: `filename.docx — Page N` or `filename.docx — Section Name`

### 4.3 PPTX — python-pptx 0.6

- Handles both manual `.pptx` uploads and Google Slides exports.
- Speaker notes extracted as supplementary content.
- Pointer: `filename.pptx — Slide N`

### 4.4 Video Captions — webvtt-py 0.5

- VTT and SRT files. Noise filtering + sentence merging.
- Pointer: `filename.vtt — [HH:MM:SS]`

### 4.5 Markdown — mistletoe 1.3

- Full GFM support. Section hierarchy preserved.
- Pointer: `filename.md — Section > Subsection`

### 4.6 YouTube — youtube-transcript-api 0.6

- Fetches captions without video download.
- Pointer: `youtube.com/watch?v=xxx — [HH:MM:SS]`

### 4.7 Web Pages — httpx + BeautifulSoup4

- Strips nav/ads/footer. Chunks by heading.
- Limitation: Paywalls and JS-rendered pages fail gracefully.
- Pointer: `domain.com/path — Section Name`

---

## 5. Background Tasks

### 5.1 FastAPI BackgroundTasks

- All items — whether from manual upload, link paste, or Google Drive — are dispatched as independent concurrent background tasks.
- Drive files: download + parse happen together inside the background task (no intermediate disk step needed for small files).
- Upgrade path to Celery + Redis remains the same when load demands it.

---

## 6. Database

### 6.1 Supabase (Hosted PostgreSQL 16)

**Updated schema — items table now tracks Drive-sourced files:**

sql

```sql
CREATE TABLE sessions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    UUID REFERENCES sessions(id),
  item_type     TEXT NOT NULL,  -- 'file' | 'youtube' | 'webpage' | 'drive_file' | 'drive_export'
  original_name TEXT,           -- filename, URL, or Drive file name
  file_type     TEXT,           -- 'pdf' | 'docx' | 'pptx' | 'vtt' | 'srt' | 'md' | null
  drive_file_id TEXT,           -- Google Drive file ID (null for non-Drive items)
  status        TEXT DEFAULT 'pending',
  error_message TEXT,
  submitted_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE nir_chunks (
  chunk_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id         UUID REFERENCES items(id),
  source_ref      TEXT NOT NULL,
  source_type     TEXT NOT NULL,  -- 'pdf'|'docx'|'pptx'|'vtt'|'md'|'youtube'|'webpage'|'gdoc'|'gslides'
  pointer         TEXT NOT NULL,
  text_content    TEXT NOT NULL,
  heading_level   SMALLINT,
  sequence_index  INTEGER NOT NULL,
  metadata        JSONB,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_nir_chunks_item_id ON nir_chunks(item_id);
CREATE INDEX idx_nir_chunks_metadata ON nir_chunks USING GIN(metadata);
```

---

## 7. File Storage

### 7.1 Supabase Storage

- Manual uploads: stored at `uploads/{session_id}/{item_id}/{filename}`
- Drive files: downloaded into memory for parsing, not stored in Supabase Storage (no need to persist a copy of a file the user already has in Drive)

---

## 8. Infrastructure & DevOps

### 8.1 Docker (Optional)

Run locally without Docker for Phase 1. Add Docker after Phase 1 is working.

### 8.2 Environment Configuration

env

```env
# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_KEY=your-service-key

# Next.js
NEXT_PUBLIC_API_URL=http://localhost:8000

# Google Drive
GOOGLE_CLIENT_ID=your-oauth-client-id.apps.googleusercontent.com
GOOGLE_API_KEY=your-api-key
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-oauth-client-id.apps.googleusercontent.com
NEXT_PUBLIC_GOOGLE_API_KEY=your-api-key

# Limits
MAX_FILE_SIZE_MB=200
MAX_ITEMS_PER_SESSION=20
SESSION_TTL_HOURS=1
```

---

## 9. Development Tooling

|Tool|Purpose|Priority|
|---|---|---|
|**Ruff**|Python linter + formatter|High — Day 1|
|**ESLint + Prettier**|TypeScript/JS style for Next.js|High — Day 1|
|**pytest**|Tests for Python parsers and Drive fetch logic|Medium|
|**Vitest**|Tests for Next.js components|Medium|
|**Husky**|Pre-commit linting hooks|Low|

---

## 10. Dependency Install Reference

### Frontend (Next.js)

bash

```bash
npx create-next-app@latest frontend --typescript --tailwind --app
cd frontend
npm install react-dropzone axios zustand @tanstack/react-query lucide-react
# Google Picker is loaded via script tag in the browser — no npm package needed
```

### Backend + All Workers (FastAPI + Python)

bash

```bash
mkdir backend && cd backend
python -m venv venv && source venv/bin/activate

# Core API
pip install fastapi uvicorn[standard] python-multipart pydantic supabase python-dotenv httpx

# File parsers
pip install PyMuPDF python-docx python-pptx webvtt-py mistletoe

# Link ingestion
pip install youtube-transcript-api beautifulsoup4

# Google Drive
pip install google-api-python-client google-auth-oauthlib

# Dev tools
pip install ruff pytest
```

### Run Locally

bash

```bash
# Terminal 1 — FastAPI
cd backend && uvicorn main:app --reload --port 8000

# Terminal 2 — Next.js
cd frontend && npm run dev
```

---

## 11. Phase-by-Phase Stack Evolution

|Phase|New Additions|
|---|---|
|**Phase 1** (current)|Next.js, FastAPI, all parsers, Supabase, Google Drive API|
|**Phase 2**|`spaCy` or `sentence-transformers` for concept extraction|
|**Phase 3**|`NetworkX` for prerequisite graph construction|
|**Phase 4**|LLM API (Claude / OpenAI) for roadmap synthesis; Google Drive MCP as optional enhancement for AI-driven file discovery|
|**Phase 5**|`React Flow` / `D3.js` for visualization; Supabase Auth + Drive refresh token storage; Celery + Redis if load demands; Playwright for JS-rendered pages|

---

## 12. Open Questions

1. **Token storage:** Phase 1 uses the access token once per session and discards it. Phase 5 (user accounts) will need to store refresh tokens — should the schema accommodate this now?
2. **Google Workspace sharing:** Some university Drive accounts restrict third-party OAuth apps. Should the app display a warning for `@university.edu` accounts that may face admin restrictions?
3. **Drive file limits:** Should Drive imports count toward the same 10-file session limit as manual uploads, or have a separate limit?

---

> _This document is aligned with VaultFlow_PRD_v1.2.md. Any changes to supported input types or the NIR schema should be reflected in both documents._