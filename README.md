# ResumeAI 🤖

AI-powered resume screening & job match scoring — **zero npm dependencies**.

## Quick Start

```bash
node server.js
# or: npm start
```

Open → **http://localhost:3001**

## Features

- 🔐 **Auth** — Register / login with JWT (HMAC-SHA256)
- 📄 **Upload** — Drag-drop files or paste resume text
- 🔍 **Analyze** — TF-IDF cosine similarity + 85-skill dictionary
- 📊 **Results** — Score ring, skill gaps, AI suggestions
- 💾 **Local DB** — JSON file (`server/data.json`)

## File Structure

```
resume-ai-vscode/
├── server.js           ← Node.js HTTP server + AI engine
├── package.json        ← No dependencies needed!
├── server/
│   └── data.json       ← Local JSON database (auto-created)
└── public/
    ├── index.html      ← Full SPA (HTML + CSS)
    └── js/
        ├── api.js      ← API service layer
        └── app.js      ← Frontend application logic
```

## Requirements

- **Node.js ≥ 18** (uses built-ins: `http`, `fs`, `crypto`, `url`)
- No npm install needed!
