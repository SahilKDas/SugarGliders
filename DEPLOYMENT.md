# Sugar Gliders Deployment Prep

This is a prep checklist only. Do not treat this file as a deploy script.

## Current Shape

- Desktop app: Electron + React + Vite.
- API server: Node HTTP server at `server/auth-server.cjs`.
- Default local API: `http://127.0.0.1:4100`.
- Default local frontend: `http://127.0.0.1:5173`.
- Local server data: `server/data/server-data.json`.

## Datacenter Checklist

- Put the API behind HTTPS with a reverse proxy.
- Set `SUGAR_AUTH_HOST=0.0.0.0` and a chosen `SUGAR_AUTH_PORT`.
- Point desktop builds at the hosted API with `VITE_API_BASE_URL=https://YOUR_API_HOST`.
- Move account/message/call metadata from JSON storage to a real database before public launch.
- Add automated backups and restore testing.
- Add API rate limiting for auth, messages, friend requests, reports, calls, and signaling.
- Add structured server logs with rotation.
- Add admin tools for reports, blocks, moderation review, and account support.
- Add a TURN server for voice calls so stricter networks can connect reliably.
- Add health checks for API, database, disk, memory, and TURN.
- Add secrets/config management outside the repository.
- Add monitoring alerts before inviting real users.

## Build Commands

Local development:

```powershell
npm run dev
```

Two-window voice-call demo:

```powershell
npm run dev:demo
```

Production build check:

```powershell
npm run build
```

Run only the API server:

```powershell
$env:SUGAR_AUTH_HOST="0.0.0.0"
$env:SUGAR_AUTH_PORT="4100"
npm run server
```

## Before Public Launch

The JSON data file is fine for local demos, but it is not the storage plan for public traffic. Move to a database first so your datacenter storage, backups, and migrations stay sane.
