# AI Bento Chat

A pure frontend AI chat web app built with Next.js App Router + TypeScript.

## Stack

- Next.js (App Router)
- TypeScript
- Tailwind CSS
- framer-motion
- Zustand
- shadcn-style UI components (Radix + Tailwind)
- IndexedDB (local history archive)

## Features

- Modern Minimalist / Apple Widget style with Bento cards
- Streaming chat output (`/v1/chat/completions`)
- Markdown rendering for assistant messages
- Multimodal input
- File upload (image + docs)
- Mobile camera capture (`input capture="environment"`)
- Settings panel for custom `Base URL` and `API Key`
- Auto model loading from `/v1/models`
- Local chat session archive in IndexedDB
- Session create/switch/delete
- Light/Dark theme toggle + system mode

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3000

## Notes

- This project calls OpenAI-compatible APIs directly in browser.
- Your API key is stored in local IndexedDB only.
- Some providers may need CORS enabled for frontend direct calls.
- For doc attachments, current version includes filename/mime as text hint in prompt.
