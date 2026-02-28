# YouTube AI Chat Assistant — Implementation Plan

## Required environment (.env)

Only **two** variables are required for the app to function (copy from `.env.example` to `.env` and fill in):
- **REACT_APP_GEMINI_API_KEY** — for chat
- **REACT_APP_MONGODB_URI** (or MONGODB_URI) — for user/session storage

YouTube video data is acquired by **dropping or pasting YouTube video URL(s)** in the "YouTube video data" tab; no YouTube API key is needed. Optional: `OPENAI_API_KEY` enables the generateImage tool; `YOUTUBE_API_KEY` enables channel-URL-based download (otherwise use video URLs).

## Repo inspection summary

- **Stack:** React (CRA) + Express, MongoDB, Gemini. No Next.js.
- **Auth:** `src/components/Auth.js` — single form (login/create). `POST /api/users` (create), `POST /api/users/login` (login). User stored in MongoDB `chatapp.users`: username, password, email, createdAt. Login returns `{ ok, username }`; client stores username in `localStorage` (`chatapp_user`). No JWT.
- **Chat context:** System prompt from `public/prompt_chat.txt`; loaded in `src/services/gemini.js` via `loadSystemPrompt()`, injected as first user message. Per-message context (CSV, etc.) built in `Chat.js`.
- **Static files:** `public/` (CRA). `prompt_chat.txt` lives there.
- **Tool output rendering:** `Chat.js` — `StructuredParts` (text/code/result/image), `m.charts` → `EngagementChart`, `m.toolCalls` → details list, `m.grounding` → sources.
- **API routes:** All in `server/index.js`: `/api/status`, `/api/users`, `/api/users/login`, `/api/sessions`, `/api/messages`.
- **Env:** `.env.example` has `REACT_APP_GEMINI_API_KEY`, `REACT_APP_MONGODB_URI`. Backend uses `dotenv`; frontend uses `REACT_APP_*`.

## Implementation plan

1. **Chat personalization (DB + UI + prompt)**  
   Add First Name / Last Name to Create Account form. Store `firstName`, `lastName` in `users` collection. Login returns them; client stores full user `{ username, firstName, lastName }` in localStorage. When building chat request, inject "User: {firstName} {lastName}" and system instruction to greet by first name. Validation on server and in form.

2. **YouTube Channel Download tab**  
   After login, add tab "YouTube Channel Download" (alongside Chat). Page: channel URL input, max videos (1–100, default 10), "Download Channel Data" button. Progress via SSE `/api/youtube/download/stream`. Server uses YouTube Data API v3 (YOUTUBE_API_KEY); resolve @handle and /channel/UC... to channel id → uploads playlist → list videos; fetch snippet + contentDetails (duration); transcripts via server-side lib or leave "". On completion: return JSON; client offers download. Save example to `public/veritasium_10_videos.json`.

3. **JSON chat input (drag/drop)**  
   In chat UI: accept drag/drop of JSON file; validate schema (array of videos or object with `videos`). Persist: store in state + POST to server → save to `data/uploads/<username>/latest.json`. Include uploaded JSON (or summary) in system/context so AI and tools can use it.

4. **public/prompt_chat.txt**  
   Rewrite as YouTube analysis assistant. Document JSON structure (title, description, transcript, duration, release_date, view_count, like_count, comment_count, video_url, video_id, thumbnail_url). Define the four tools: `generateImage`, `plot_metric_vs_time`, `play_video`, `compute_stats_json` with exact names and purposes.

5. **Tools (exact names)**  
   - **generateImage** — text prompt + optional anchor image; call OpenAI Images API on server; return image URL/base64; render in chat with enlarge modal + download.  
   - **plot_metric_vs_time** — numeric field vs release_date; return chart config + data; render with Recharts; enlarge + download PNG/SVG.  
   - **play_video** — match by title/ordinal/most viewed; return { title, thumbnail_url, video_url }; render clickable card opening YouTube in new tab.  
   - **compute_stats_json** — mean, median, std (sample), min, max for a numeric field; return structured object; render as table.

6. **Tool wiring**  
   New Gemini function-calling flow when YouTube JSON is loaded: tool declarations matching `prompt_chat.txt`; executor: generateImage → server API; others client-side on in-memory video array. Ensure tool list in app matches `prompt_chat.txt`.

7. **Deliverables**  
   Create account with first/last name; chat greets by first name. YouTube tab: URL + max videos, progress bar, downloadable JSON. `public/veritasium_10_videos.json` exists with the required schema (placeholder data; run the YouTube Channel Download tab with https://www.youtube.com/@veritasium and max 10 to generate real data). JSON drag/drop loads into context and persists to server at `data/uploads/<username>/latest.json`. All four tools (generateImage, plot_metric_vs_time, play_video, compute_stats_json) work from chat; prompt_chat.txt has system prompt + tool definitions.
