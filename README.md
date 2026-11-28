# MEMEBAZI 3D

A real-time 3D browser meme mimicry party game with live WebRTC bi-directional voice audio, user accounts, public/private invite rooms, real viral meme MP3 clips, Chaos Wheel sabotages, and 3D flying tomatoes.

## Features
- **3D Comedy Party Studio (`Three.js`):** Articulated 3D avatars with live voice-synced mouths, neon signs, pulsing speakers, dynamic zoom cameras, and 3D tomato splats.
- **Live Bi-Directional WebRTC Voice:** Players in a room hear each other live while chatting and while mimicking memes on the spotlight mic.
- **User Accounts & Security:** Sign up / Log in with `scrypt`-hashed passwords, HMAC-signed `HttpOnly` session cookies, strict static file allow-list, CSP headers, and rate limiting.
- **Rooms & Real-Time Chat:** Create Public or Passcode-protected Private rooms, share invite links (`/?room=CODE`), enter/exit notifications, and live room chat.
- **22 Authentic Meme Clips + BGM Slot:** Includes clean CID/Desi classics, Spicy 18+ roast pack, custom meme uploader, and auto-ducking BGM track slot (`assets/bgm.mp3` or browser upload).

## Run Locally
```bash
npm install
npm test
npm start
```
Open `http://127.0.0.1:3000`.

## Deploy to Vercel
1. Import the GitHub repository into Vercel (`Framework Preset: Other`).
2. Add Environment Variables in Vercel Project Settings:
   - `AUTH_SECRET`: random 32+ char string for session cookie signing
   - `KV_REST_API_URL` & `KV_REST_API_TOKEN` *(or `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN`)* for persistent multi-instance rooms, accounts, and WebRTC signaling across serverless invocations.
3. Deploy — static assets load from `/` (`vendor/three/`), and serverless routes run under `/api/*` (`auth.js`, `rooms.js`, `bgm.js`, `health.js`).
