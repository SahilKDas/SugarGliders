# Sugar Gliders

Desktop-first private chat app for Minecrafters, built with Electron, React, TypeScript, Vite, and a separate auth/chat server.

## Run Locally

```bash
npm install
npm run dev
```

`npm run dev` starts the Node server on `127.0.0.1:4100`, starts Vite, then opens the Electron desktop app.

## Host The Server

Run the server on the machine you are hosting from:

```bash
$env:SUGAR_AUTH_HOST="0.0.0.0"
$env:SUGAR_AUTH_PORT="4100"
npm run server
```

Point the app at that server before launching Vite/Electron:

```bash
$env:VITE_API_BASE_URL="http://YOUR_SERVER_IP:4100"
npm run dev
```

## Features

- Username plus password #1 plus password #2 authentication.
- Server-side password hashing.
- Recovery codes for resetting both passwords.
- User profiles with Minecraft names, favorite mode, favorite biome, build style, status, and avatar color.
- Friends-only private 1 on 1 chat.
- Friends-only 1 on 1 voice calls with incoming ringtones.
- Party board for small Minecraft groups with mode, server card, player count, and party state.
- Friend presence with online/activity/looking-to-play status.
- Minecraft server cards with address, version, mode, status, visibility, and tags.
- Markdown messages with timestamps.
- Desktop notifications, local muting, reports, blocks, and friend requests.
- Safe chat blocks profanity, harassment, private info, IPs, and spam while still allowing links.

## Data

Server data is stored in `server/data/server-data.json`, which is ignored by git. Back this file up if you care about keeping accounts and messages.

## Deployment Prep

See `DEPLOYMENT.md` for the datacenter checklist. Nothing in this repo auto-deploys.
