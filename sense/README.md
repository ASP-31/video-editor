# Sense

Sense is the editor's local FastAPI worker. It handles typed commands, searches the vault, extracts media frames, and runs a tool loop against DigitalOcean, Gemini, Vertex, or a local Gemma. Sense holds the cloud credentials.

Default bind: `127.0.0.1:8765`. Vite proxies `/api` to that port.

## Windows (PowerShell)

Follow the [Windows setup](../README.md#windows-powershell) to install the requirements and start Sense. `npm.cmd run sense` loads the optional planner and vault settings from the repository root's `.env`. Settings from the terminal take precedence. For Vertex, run `gcloud auth application-default login` and restart Sense. Google Cloud stores the default credential file under `%APPDATA%\gcloud`.

## macOS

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

In a second terminal, from the same repo:

```bash
npm install
npm run dev
```

The editor is [http://127.0.0.1:43123](http://127.0.0.1:43123).

Vertex uses Application Default Credentials. On the Mac:

```bash
gcloud auth application-default login
```

The credential file is `~/.config/gcloud/application_default_credentials.json`. If you keep it somewhere else, set `GOOGLE_APPLICATION_CREDENTIALS` to that file. Restart the worker after login. `SENSE_VERTEX=0` skips Vertex.

## Gemini API

Set `GEMINI_API_KEY` in the Sense environment. Sense also accepts `GOOGLE_API_KEY` or `SENSE_GEMINI_API_KEY`, in that order after `GEMINI_API_KEY`. `GEMINI_MODEL` overrides the default `gemini-3.5-flash-lite`. Set `SENSE_DO=0` to give Gemini priority or `SENSE_GEMINI=0` to skip it.

Sense uses HTTPX to call `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with the API key in the `x-goog-api-key` header. The request includes the typed command, project context, and function declarations for the planner tools. Sense executes the requested tools and can return results, such as an extracted image, to Gemini in the next turn. For `apply_ops`, Sense validates the edits and returns them to the browser as `ops` and `ops_label`.

For Find Similar, the active planner can produce a short description from library metadata and an available image or video frame. The MLX worker supplies EmbeddingGemma vectors, and Sense ranks the vault matches.

Command responses report `planner: "gemini"` when Gemini handles the request. On HTTP 402, 429, or 503, the command planner tries Vertex if configured, then local Gemma E4B as available. `GET /health` reports `gemini_configured` and `gemini_model` and omits the API key. These fields report Sense configuration. A command request exercises the configured provider.

## Models

Sense calls the external model worker over HTTP. The macOS example uses a checkout at `~/code/hackday-mlx`. You can set `SENSE_MLX_URL` to a compatible service. Media embedding requires access to the vault file at the path Sense sends. Text embeddings and local E4B chat use HTTP request data directly.

Planner order when each hop is configured: DigitalOcean Inference (`DO_MODEL_KEY`, model `SENSE_DO_MODEL`, default `gemma-4-31B-it`) → Gemini API → Vertex MaaS → local E4B. DigitalOcean uses OpenAI chat completions at `SENSE_DO_URL` (default `https://inference.do-ai.run/v1/chat/completions`) with the same tool list. `SENSE_DO=0` skips it. HTTP 401, 402, 403, 429, and 503 fall through. `GET /health` includes `do_configured` and `do_model` and never returns the key. Put `DO_MODEL_KEY` in gitignored `.do.env`.

| Env | Default | Body |
| --- | --- | --- |
| `SENSE_MLX_EMBED_URL` | `$SENSE_MLX_URL/v1/embeddings` | `{"model":"embeddinggemma","input":"text"}` |
| `SENSE_MLX_MEDIA_EMBED_URL` | `$SENSE_MLX_URL/v1/media/embed` | `{"model":"embeddinggemma","path":"...","modality":"video"}` |
| `SENSE_E4B_URL` | `$SENSE_MLX_URL/v1/chat/completions` | OpenAI chat completions with the same tool list |

Embedding responses may be `{"data":[{"embedding":[...]}]}` or `{"embedding":[...]}`.

If those routes differ in the MLX repo, point the env vars at the real ones. A missing route is reported as the model not loaded. Search then matches names and says so. The planner does not invent timeline ops when DigitalOcean, Gemini, Vertex, and the local model are all down.

`GET /health` includes `npz_keys` and `npz_error` when a `vault_index_*.npz` file is present but the arrays are not `ids` plus `embeddings` (also accepted: `vault_ids`, `names`, `vectors`, `emb`, `X`).

### Optional vault-file analysis

The internal `transcribe` tool can use Parakeet to analyze an existing audio or video file on disk. Sense can pass the resulting text to the planner while processing a typed command or use it as a hint when describing an audio clip for Find Similar.

`SENSE_MLX_TRANSCRIBE_URL` defaults to `$SENSE_MLX_URL/v1/audio/transcriptions`. The service receives `{"model":"parakeet","path":"...","start_s":0,"end_s":1}` and returns `{"text":"..."}` or `{"transcript":"..."}`. The service must be able to read the file at the supplied path.

## Vault

`SENSE_VAULT` defaults to `~/HackDayVault`.

- If `vault_index_*.json` exists, that file is the catalog. Each record needs an `id` or `vault_id` or `path`, and a kind or a known extension. Paths must stay inside the vault.
- Otherwise the worker scans media files and uses the path relative to the vault as the id.
- Embeddings, when the npz lines up with those ids, rank search and similar. The query vector still has to come from the MLX embed route. Search also ranks npz ids that the JSON catalog left out. A `modality` array value of `still` is image. When the query does not name a kind, video, audio, and image each keep their own top hits. Hits below `SENSE_MIN_SCORE` (default 0.50) are omitted. `GET /library` still stops at 300 items.

When the vault folder is missing or empty, search can still return `public/samples` (Flower, Bunny, Bed). Those ids are the filenames. They are not mixed into a non-empty vault. The Media panel does not list them on boot.

## HTTP

- `GET /health`
- `GET /library`
- `POST /v1/command` with `command`, `timeline`, `library`, and optional `selected_clip_ids` and `playhead_s`
- `POST /similar` with `vault_id`, `timeline`, and `library`
- `POST /search` with `query` and `library`
- `GET /media?id=` and `GET /thumb?id=` for vault files only

The browser applies the returned `ops` to its timeline as one undoable step.
