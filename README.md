# Frame Flow

Frame Flow is a browser video editor with a media library and timeline. Type commands to search for media or edit the timeline.

See the [prompt reference](#prompt-reference) for examples of every supported edit.

## Tech stack

| Layer | Technologies and roles |
| --- | --- |
| Editor | React and TypeScript power the UI, Vite serves and builds it, and `@elah/editor` provides the timeline and preview. |
| Media and storage | WebCodecs encodes MP4 in the browser, WebGL renders effects, and IndexedDB saves projects locally. Media search uses a filesystem vault with an optional NumPy embedding index. |
| Backend | Sense is a Python service built with FastAPI and Uvicorn. It calls model providers over HTTPX and uses FFmpeg for thumbnails and frame extraction. |
| AI | The planner uses DigitalOcean Gemma, Gemini, Vertex AI MaaS, or local Gemma E4B. An optional MLX service runs EmbeddingGemma for media search. |

## How Gemini is used

1. Type a command such as **“Trim the selected clip to 2 seconds”** and press **Enter**. The browser sends the command, timeline, media library, selection, and playhead to Sense via `POST /api/v1/command`.
2. When Gemini is the active planner, Sense sends the typed command, a compact timeline snapshot, a library summary, and the available tool definitions to Gemini’s `generateContent` endpoint. Gemini can ask Sense to search the vault or extract a frame for additional context. For **Find Similar**, Gemini can describe a still or video frame, and EmbeddingGemma can turn that description into a search vector.
3. For an edit, Gemini calls `apply_ops` with structured operations such as a trim or split. Sense validates the operations and returns them to the browser, where `TimelineEngine` applies them as one undoable step.

The code defaults to Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`). The planner order is **DigitalOcean Gemma → Gemini → Vertex AI MaaS → local Gemma E4B**, depending on configuration and provider availability. Set `GEMINI_API_KEY` in the Sense environment and `SENSE_DO=0` to give Gemini priority. The API key stays in Sense. See the [Sense guide](sense/README.md#gemini-api) for model overrides, fallback behavior, and health checks.

## Run

Use Node.js 22.12 or later, Python 3.10 or later, and a recent Chrome or Edge for WebCodecs MP4 export. Put FFmpeg on `PATH` if you want Sense to generate video thumbnails and extract frames.

### Windows (PowerShell)

From the repository root, install dependencies and start Sense:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r sense/requirements.txt
npm.cmd ci
npm.cmd run sense
```

In a second PowerShell terminal, also from the repository root:

```powershell
npm.cmd run dev
```

Open [http://127.0.0.1:43123](http://127.0.0.1:43123). Check Sense with `Invoke-RestMethod http://127.0.0.1:8765/health`. Both terminals can be stopped with Ctrl+C. `npm run sense` selects the repository's virtual environment when it exists. Set `SENSE_PYTHON` to use a different interpreter.

Manual editing, MP4 export, and filename search work without MLX. To configure AI commands, copy `.env.example` to `.env` if needed, then set your key in `.env`:

```dotenv
GEMINI_API_KEY=your-key
SENSE_VAULT="D:/Media/FrameFlow"
```

`npm.cmd run sense` loads the gitignored `.env` at startup. Restart Sense after changing it. Variables set in the terminal take precedence. `SENSE_VAULT` is optional. With `GEMINI_API_KEY` set, type an edit and press Enter to send it to the planner. If you also configure DigitalOcean, set `SENSE_DO=0` to give Gemini priority. Embedding search uses an external model service. See the [Sense guide](sense/README.md) for its HTTP contract.

### macOS

Run Sense and Vite on their fixed ports. The MLX service is optional.

1. **MLX** on `:8787`, from `~/code/hackday-mlx`. It serves local Gemma E4B and EmbeddingGemma one model at a time. Run `scripts/smoke_models.py` from the MLX repo to check the service. If MLX is down, search matches names and the planner skips E4B.

2. **sense** on `:8765`, from this repo:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r sense/requirements.txt

# Optional DigitalOcean first, then Gemini. Both env files are gitignored.
set -a && source .do.env && set +a
set -a && source .gemini.env && set +a

export SENSE_VAULT="$HOME/HackDayVault"
export SENSE_MLX_URL="http://127.0.0.1:8787"
export GOOGLE_CLOUD_PROJECT="hackathon1-512618"
export VERTEX_LOCATION="global"
export VERTEX_MODEL="gemma-4-26b-a4b-it-maas"

python -m uvicorn sense.app:app --host 127.0.0.1 --port 8765
```

`npm run sense` starts the same worker and uses `.venv/bin/python` when present.

3. **Vite** on `:43123`:

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:43123](http://127.0.0.1:43123). Vite proxies `/api` to `127.0.0.1:8765`.

Health check, once sense is up:

```bash
curl -s http://127.0.0.1:8765/health
```

Read `do_configured`, `do_model`, `gemini_configured`, `gemini_model`, `vertex_credentials`, `mlx_url`, `e4b_url`, `vault`, `vault_present`, `embeddings`, `npz_keys`, and `npz_error`. The response omits API keys.

Vertex needs Application Default Credentials on the machine that runs the worker:

```bash
gcloud auth application-default login
```

The default location is `%APPDATA%\gcloud\application_default_credentials.json` on Windows and `~/.config/gcloud/application_default_credentials.json` on macOS. Set `GOOGLE_APPLICATION_CREDENTIALS` to use a separate credentials file. Restart Sense after login. [Google Cloud ADC documentation](https://docs.cloud.google.com/docs/authentication/application-default-credentials)

DigitalOcean Inference is the first planner when `DO_MODEL_KEY` is set. It calls serverless Gemma 4 (`gemma-4-31B-it` by default) with OpenAI-compatible chat completions at `SENSE_DO_URL` (default `https://inference.do-ai.run/v1/chat/completions`). Keep the key in gitignored `.do.env`. `SENSE_DO=0` skips it. HTTP 401, 402, 403, 429, and 503 fall through to Gemini, then Vertex, then local E4B. `GET /health` reports `do_configured` and `do_model` and does not echo the key. The command result names this planner `do`.

`SENSE_GEMINI=0` skips the Gemini API. `SENSE_VERTEX=0` skips Vertex. Local E4B is `SENSE_E4B_URL` (default `http://127.0.0.1:8787/v1/chat/completions`). Tool schemas match the Gemini and Vertex declarations. See [sense/README.md](sense/README.md) for the MLX routes, vault index files, and phase-swap notes. Variable names are in [.env.example](.env.example).

## Verify

```bash
npm install
npm run build
python -m unittest sense/test_local_plan.py
```

`npm run build` is `tsc -b && vite build`.

## Start the Mac stack

After installing this repo's `.venv` and npm dependencies and the MLX checkout's
`.venv`, run:

```bash
bash scripts/demo-up.sh
```

The launcher uses `~/code/hackday-mlx/scripts/serve.sh` (or `start.sh`). If that
checkout uses another command, set `SENSE_MLX_START_CMD` to its server command.
Set `SENSE_MLX_DIR`, `SENSE_MLX_PYTHON`, or `SENSE_PYTHON` to override the checkout
or interpreters. The MLX command runs from its checkout with its venv on `PATH`
and must serve `/health` on port 8787.

It loads the local, gitignored `.do.env` and `.gemini.env` when those files are present, waits for MLX, Sense and Vite,
prints Sense health and the editor URL, and stays in the foreground. Ctrl-C
stops the processes it started. Missing dependencies, occupied ports and startup
timeouts fail explicitly; logs go into a temporary directory printed at startup.
`DEMO_START_TIMEOUT` sets the per-service timeout in seconds (default 120).

## Project aspect ratio

Use the **Project aspect ratio** selector beside Preview's **Fit** label to
choose 9:16, 16:9, 1:1, or 4:5. The project dimensions in the top bar, Preview,
command context and export follow the live Elah stage. Undo and redo include
format changes. Agent `set_stage` changes appear in the same control, including
sizes outside the presets. Reload resets the project to 1080 × 1920.

Export keeps the selected ratio with a 720-pixel short edge: 720 × 1280 for
9:16, 1280 × 720 for 16:9, 720 × 720 for 1:1, and 720 × 900 for 4:5.

With Vite running, `CHROME_PATH=/path/to/chrome node tests/aspect-ratios.mjs`
checks the stage, Preview geometry, real exported MP4 dimensions, agent sizes,
undo, redo and mobile layout. Omit `CHROME_PATH` when Playwright Chromium is
installed.

## Prompt reference

Type a prompt in the command box and press **Enter**. Timeline edits require a configured planner such as Gemini. Replace filenames, title text, and times in the examples with values from your project.

Select a clip on the **timeline** before saying “this clip.” If you select several clips, “first selected” and “second selected” refer to the order you selected them. “Here” means the playhead. Split, placement, and move times use seconds on the project timeline. Source in-points use seconds into the original file. Animation times count from the start of the clip. Each batch of edits is one undo step.

### Edit only part of a clip

| Timing | Example prompt |
| --- | --- |
| From the clip start | `Apply a 12-pixel blur to this clip for 5 seconds.` |
| Between timeline times | `Rotate this clip 90 degrees clockwise from 5 to 8 seconds on the timeline.` |
| From the playhead | `Mute this clip from the playhead for 3 seconds.` |
| Remove a section | `Delete the part of this clip from 5 to 8 seconds.` |
| Combine timed edits | `Zoom this clip to 150 percent and add 45 percent glow for the first 3 seconds.` |

The editor automatically splits at the range boundaries and applies the edit to the matching section. The split and edit undo together. A range can limit rotation, zoom, position, animation, visual effects, clip volume, title changes, moves, and removals. Titles and media placement also accept their own duration, and `Trim this clip to 5 seconds` shortens the clip to that length.

### Find and place media

| Action | Example prompt |
| --- | --- |
| Find a video by filename | `Find the video named beach.mp4.` |
| Find an audio file by filename | `Find the audio file named bed.m4a.` |
| Find an image by filename | `Find the image named sunset.jpg.` |
| Search by subject | `Find video footage of waves breaking on a beach.` |
| Find related media | `Find media similar to beach.mp4.` |
| Find and place a video | `Find beach.mp4 and place its first 3 seconds at 0 seconds on V1.` |
| Place an excerpt from a source | `Place beach.mp4 on V2 at timeline second 5, starting at source second 2, for 3 seconds.` |
| Add an audio bed | `Find bed.m4a and place it on A1 at the start for 5 seconds.` |

Use files that exist in your configured media vault or are already available to the planner. Ranking by similarity uses a compatible embedding service and a vault index. Filename search works without embeddings. **Find similar** also appears in the context menu for a vault clip. Place still images by clicking or dragging them from the Media panel.

### Cut, arrange, and mix clips

| Action | Example prompt |
| --- | --- |
| Shorten a clip | `Trim the selected clip to 3 seconds.` |
| Change the source in-point | `Trim the selected clip to use seconds 2 through 5 of the source, keeping its timeline position.` |
| Split at an exact time | `Split the selected clip at timeline second 5.` |
| Split at the playhead | `Split this clip here.` |
| Keep one side of a split | `Split the selected clip at the playhead and delete the right half.` |
| Move a clip on its track | `Move beach.mp4 to timeline second 10.` |
| Move a clip to another track | `Move beach.mp4 to V2 at timeline second 4.` |
| Remove a clip | `Remove the selected clip from the timeline.` |
| Set clip volume | `Set the volume of bed.m4a on A1 to 40 percent.` |
| Mute or restore clip volume | `Mute the audio on beach.mp4.` or `Set the volume of beach.mp4 to 100 percent.` |
| Crossfade two clips | `Crossfade beach.mp4 into sunset.mp4 over 0.5 seconds.` |
| Edit several selected clips | `Rotate the first selected clip 90 degrees clockwise and trim the second selected clip to 2 seconds.` |

Trim and placement stay within the source file. Move clips into open space on a compatible, unlocked track. Crossfades need two adjacent video clips on the same track. The default crossfade lasts 0.5 seconds, rounded to an even number of frames. Adding a crossfade preserves the clips' start and end times.

### Rotate, zoom, position, and animate

| Action | Example prompt |
| --- | --- |
| Set a rotation angle | `Set the selected clip's rotation to 90 degrees clockwise.` |
| Set a zoom level | `Set the selected clip's zoom to 150 percent.` |
| Set the position | `Put the selected clip in the center of the frame.` |
| Apply the same setting to several clips | `Rotate all selected clips 90 degrees clockwise.` |
| Split and edit both halves | `Split the selected clip in the middle and rotate both halves to 30 degrees clockwise.` |
| Animate rotation | `Animate the selected clip from 0 to 90 degrees clockwise over its first 3 seconds.` |
| Animate zoom | `Zoom the selected clip from 100 percent to 150 percent over its first 3 seconds.` |
| Animate horizontal position | `Pan the selected clip horizontally from x 0.25 to x 0.75 over 3 seconds.` |
| Animate vertical position | `Move the selected clip vertically from y 0.75 to y 0.25 over 3 seconds.` |
| Fade a clip in or out | `Animate opacity from 0 to 100 percent over the first second of this clip.` or `Animate opacity from 100 percent to 0 over 2 seconds.` |
| Use several keyframes | `Set this clip's zoom to 100 percent at its start, 150 percent at 2 seconds, then 100 percent at 4 seconds.` |
| Extend an existing animation | `Extend the selected clip's rotation animation to 8 seconds.` |

Rotation uses absolute clockwise angles. Position values run from 0 to 1 from left to right and top to bottom. Use a time range to limit a transform, such as `Set this clip's zoom to 150 percent from 5 to 8 seconds on the timeline.`

### Blur, glow, and color grading

| Action | Example prompt |
| --- | --- |
| Soften the picture | `Apply a 12-pixel blur to the selected clip.` |
| Bloom around bright areas | `Add 45 percent glow to the selected clip.` |
| Adjust the color grade | `Give the selected clip a warm cinematic grade with slightly more contrast and less saturation.` |
| Make a clip monochrome | `Set the selected clip's saturation to zero.` |
| Remove one effect | `Remove the blur from the selected clip.` |
| Reset the clip | `Clear all visual effects from the selected clip.` |

These effects apply to video and image clips in Preview and MP4 export. Include a time range to affect only that section. Blur ranges from 0 to 64 pixels relative to a 720-pixel short edge. Brightness, contrast, saturation, and warmth can be adjusted independently.

### Titles, captions, and project format

| Action | Example prompt |
| --- | --- |
| Add a title | `Add a title that says Welcome at the start for 3 seconds.` |
| Add a caption with supplied text | `Add the caption Meet me at the beach at timeline second 5 for 2 seconds.` |
| Update title text and timing | `Change the title Welcome to Summer Trip, start it at 1 second, and make it last 4 seconds.` |
| Style and position a title | `Make the Summer Trip title white at 64 pixels, with a black background at 60 percent opacity, centered near the bottom.` |
| Animate a new title | `Add a title that says Hello at the start for 4 seconds and zoom it from 100 to 150 percent over those 4 seconds.` |
| Remove a title | `Remove the Summer Trip title.` |
| Change the project aspect ratio | `Set the project to vertical 9:16.` Other presets are `16:9`, `1:1`, and `4:5`. |
| Set custom project dimensions | `Set the project size to 1600 by 900 pixels.` |

Titles and captions are timed text overlays on T1. Supply the text you want to see. Use the editor's **Undo**, **Redo**, and **Export** controls for those actions.

## Keyboard shortcuts

With Preview or Timeline focused: Space toggles playback; J/L or Left/Right
step one frame; Shift with those keys steps one second; Delete/Backspace removes
selected clips. Nudging pauses playback and stays within the project. Typing in
the command field and editing controls keeps their normal behavior.

Verify with `npm run build`, `npm run lint`, and
`python3 -m unittest discover -s sense -p 'test_*.py'`.
With Vite running, `node tests/browser.mjs` runs browser regression checks
(install Chromium with `npx playwright install chromium`, or set `CHROME_PATH`).
With the three service ports free,
`python3 -m unittest discover -s tests -p 'test_*.py'` checks launcher supervision
using local HTTP stand-ins. Run the launcher on the Mac to verify the real models.

## What a command does

The [command workflow](#how-gemini-is-used) is shared by all planners. Search results appear in the media panel by media type. A status line reports search or edit, then clears when the line is "Done". Planner-offline, timeout, and export failures stay on that line.

Right-click a clip and choose Find similar. Vault clips call `POST /similar`
with their library id. Browser uploads show an explicit unavailable message:
the existing MLX media embed endpoint needs a file on disk. They do not produce
fabricated similarity scores. Clips without a library id report that status.

Drag a hit onto a compatible track, or click it to place it at the playhead. Video tries V1, then V2. Audio goes to A1. Images use elah's media drop on a picture track.

Export writes `edit.mp4` (AVC + AAC, short edge 720) through `lazyExportVideo`. Chromium 108 or newer is required. Firefox can preview. The Export button stays enabled. A missing encoder, an empty timeline, an empty file, or an encoder rejection (including headless Chromium refusing AAC at 128 kbps, 44.1 kHz, stereo) shows on the status line as a short `Export failed: …` message, or the browser requirement when WebCodecs is missing. That line is not cleared.

`?debug=1` prints the timeline JSON. It is off unless you ask.

## Library ids

The worker does not invent ids.

- A `vault_index_*.json` under `~/HackDayVault` supplies ids, or a scan uses the file path relative to the vault.
- `vault_index_*.npz` is used only when it has an id array and an embedding matrix that line up. `GET /health` reports `npz_keys` and `npz_error`.
- The MLX worker supplies query embeddings. If it is down, search matches names and the status line says embeddings are offline.
- If DigitalOcean, Gemini, Vertex, and local E4B are all unavailable, `planner` is `offline`, `ops` stays empty, and the status line says the planner is not loaded. No edit ops are synthesized.
- The Media panel starts empty. Upload adds files. Search and find-similar show hits as results, and those hits can be placed. The panel does not list the vault on boot.
- `public/samples` still holds Flower (`flower.mp4`), Bunny (`bunny.mp4`), and Bed (`bed.m4a`) for the worker when the vault folder is missing or empty. A search can return them. They are not seeded into the panel.

Sample sources:

| File | Source |
| --- | --- |
| `public/samples/flower.mp4` | [MDN CC0 flower](https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4), center-cropped to 9:16 |
| `public/samples/bunny.mp4` | [Big Buck Bunny trailer](https://www.w3schools.com/html/mov_bbb.mp4), Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `public/samples/bed.m4a` | Audio from `bunny.mp4` |

## Ops

Seconds in, frames at the edge: `Math.round(seconds * fps)`. Track names are V1, V2, A1, and T1.

| Op | Engine call |
| --- | --- |
| `set_stage` | `setStage(width, height)` |
| `add_clip` | `importUrl`, then `addClip` for video or audio |
| `add_text` | `addClip({ type: 'text' })` on T1 |
| `trim` | `trimClip` |
| `split` | `splitClip` (`at_s` is a timeline time) |
| `move` | `moveClip` |
| `remove` | `removeClip` |
| `set_volume` | `updateClip({ volume })`, clip gain 0 to 1 |
| `update_text` | flat content/style fields and optional start/duration |
| `crossfade` | `addTransition({ kind: 'fade' })` between adjacent video clips |
| `set_transform` | `setClipRotation` with absolute degrees, stored as radians |
| `set_motion` | `setClipMotion` with keyframes for rotation, scale, x, y, or opacity |
| `set_effects` | `updateClip` with blur, glow, and color grade settings |

`clip_id` is a host alias so later ops can name a clip created in the same batch. `vault_id` must already be on the timeline or returned by search or similar. `set_transform` `rotation` is degrees clockwise. The host converts it to radians and applies it in the same undo step. Elah stores `transform.rotation` in radians.

`set_motion` lengthens an image when its last key runs past the clip. The host raises `sourceDurationFrames` with the timeline duration. A video or audio trim still stops at the file. Extending a rotation is that motion update. `Ctrl+Z` / `⌘Z` undoes a host edit when the command field is empty; `Ctrl+Shift+Z` / `⌘Shift+Z` and `Ctrl+Y` redo.

## Elah notes

`@elah/editor` 0.6.0, Apache-2.0. This repo does not fork it.

- `addClip` has no source in-point. The host sets `sourceStartFrame` and `sourceDurationFrames` with `updateClip` inside the same batch.
- `trimClip`, `splitClip`, `moveClip`, and `removeClip` can return without throwing. The host checks the project and throws, which rolls the batch back.
- Text style is nested only when creating a clip. Stored clips and `updateClip` use flat fields.
- `lazyExportVideo` has no `fps` and no `demuxerFactory`. Progress is `{ frame, totalFrames }`.
- Vite needs `worker.format: 'es'` and `optimizeDeps.exclude` for the export worker. Stylesheets load in `src/main.tsx`. The shell uses `.elah-root`.

## Mac model loads

This tree can run the UI and the worker without the models. These still have to be started on the Mac, and this environment cannot load them:

- `~/code/hackday-mlx` serves EmbeddingGemma and Gemma E4B one model at a time. Confirm the HTTP paths or set `SENSE_MLX_EMBED_URL`, `SENSE_MLX_MEDIA_EMBED_URL`, and `SENSE_E4B_URL`.
- `~/HackDayVault` must contain the real media and, if you built one, `vault_index_*.json` and `vault_index_*.npz`. If `/health` shows `embeddings: mismatch`, the npz keys are not the ones listed in `sense/README.md`.
- `.do.env` (gitignored) may set `DO_MODEL_KEY` for the first planner. `GET /health` reports `do_configured` and `do_model` and does not echo the key.
- `.gemini.env` (gitignored) may set `GEMINI_API_KEY`. `GET /health` reports `gemini_configured` and does not echo the key.
- `gcloud auth application-default login` for project `hackathon1-512618` before Vertex `gemma-4-26b-a4b-it-maas` will answer. Location is `global`.
- MP4 export needs desktop Chromium. A headless encoder may reject AAC.
