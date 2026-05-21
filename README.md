# Enterprise Infographic Platform

> AI → Semantic Visual AST → Deterministic Renderer → Native Editable PPTX

Generate enterprise-grade infographics from plain-language prompts. Every diagram exports as fully editable PowerPoint native shapes — no images, no locked elements.

## Supported LLM Providers

| Provider | Key env var | Notes |
|---|---|---|
| **Claude** (recommended) | `ANTHROPIC_API_KEY` | Best JSON compliance |
| OpenAI GPT-4o | `OPENAI_API_KEY` | |
| Azure OpenAI | `AZURE_OPENAI_API_KEY` + `AZURE_OPENAI_ENDPOINT` | |
| Ollama (local) | `OLLAMA_URL` + `OLLAMA_MODEL` | Offline, no API key |

## Architecture

```
User Prompt + Provider
      ↓
Content Prompt Builder
      ↓
Rendering Contract (system prompt — forbids raw hex, SVG, prose)
      ↓
LLM Adapter (claude / openai / azure / ollama)
      ↓
Raw JSON output
      ↓
Schema Repair Layer (strips fences, fixes commas, injects missing IDs)
      ↓
Zod Validation (v2 schema — semanticColor enum, edges, canvas wrapper)
      ↓
Layout Engine (injects x/y/width/height for any unpositioned elements)
      ↓
┌─────────────┬──────────────────┐
│ SVG Renderer│  PPTX Renderer   │
│ (preview)   │  (download)      │
└─────────────┴──────────────────┘
```

## Quick Start

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env
# Edit .env — add your ANTHROPIC_API_KEY (or other provider keys)
npm run dev
# → http://localhost:3001
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
# → http://localhost:5173
```

### 3. Run Tests (no API key needed)

```bash
cd backend
npm install
node src/tests/index.test.js
```

## API

### POST /generate

```json
{
  "prompt": "Create an AI-augmented DevOps lifecycle diagram...",
  "provider": "claude"
}
```

Response:
```json
{
  "ast": { "canvas": {...}, "elements": [...] },
  "svg": "<svg>...</svg>",
  "provider": "claude"
}
```

### POST /export

```json
{
  "ast": { "canvas": {...}, "elements": [...] }
}
```

Response:
```json
{
  "pptx": "<base64-encoded PPTX>"
}
```

## Design Principles

**1. Renderer-Controlled**  
LLMs output semantic intent only — element types, titles, connections. The renderer owns all coordinates, colors, fonts, and layout. This guarantees identical output regardless of provider.

**2. Semantic Color Tokens**  
No raw hex values from LLMs. Elements use tokens (`pipeline`, `copilot`, `agent`, `human`, etc.) that the theme system maps to actual colors.

**3. Native PowerPoint Shapes**  
Every box, label, and connector is a separate editable shape. No image embeds. Double-click any element in PowerPoint to edit.

**4. Layout Engine**  
Missing coordinates are computed automatically. LLMs only need to describe structure, not pixel positions.

## Visual AST Schema

```json
{
  "canvas": {
    "width": 1400,
    "height": 1800,
    "themeId": "enterprise-default",
    "title": "My Diagram"
  },
  "elements": [
    {
      "id": "unique-id",
      "type": "pipeline-stage",
      "title": "Stage Name",
      "subtitle": "Optional detail",
      "semanticColor": "pipeline",
      "layoutGroup": "center-lane",
      "edges": [
        { "targetId": "next-id", "type": "flow", "style": "solid" }
      ]
    }
  ]
}
```

### Element types
`pipeline-stage` · `copilot-card` · `agent-card` · `human-gate` · `metric-card` · `section-header` · `label` · `feedback-loop` · `connector`

### Semantic colors
`pipeline` · `copilot` · `agent` · `human` · `auto` · `metric` · `background` · `border` · `section-header`

## Repository Structure

```
enterprise-infographic-platform/
├── backend/
│   └── src/
│       ├── llm/            # LLM adapters (claude, openai, azure, ollama) + index router
│       ├── prompts/        # Rendering contract + content prompt builder
│       ├── schema/         # Zod AST schema v2
│       ├── validator/      # Schema repair layer + Zod validator
│       ├── layout/         # Grid layout engine
│       ├── renderer/       # SVG renderer, PPTX renderer, connector router
│       ├── theme/          # Enterprise design token system
│       ├── routes/         # /generate and /export Express routes
│       ├── tests/          # Self-contained test suite
│       └── server.js
├── frontend/
│   └── src/
│       ├── components/     # LlmSelector, SvgPreview, DownloadButton
│       ├── App.jsx
│       └── styles.css
├── samples/               # Example AST JSON files
└── .github/workflows/     # CI pipelines
```
