# RFK MD Pairing Code site (Render version)

## Deploy on Render
1. Put the files in a private GitHub repo, at the repo root (`package.json` and `server.js` must be at the top level, not inside a folder).
2. Render → New → **Web Service** (not Static Site) → connect the repo.
3. Runtime: Node. Build command: `npm install --omit=dev`. Start command: `npm start`. Plan: Free.
4. Deploy. Open `https://YOUR-URL/health`; it should show `{"ok":true}`.
5. Open the main URL, tap Begin, enter your WhatsApp number with country code, and type the code in WhatsApp (Linked devices → Link with phone number).
6. Copy the `RFKMD~...` ID into the bot's `SESSION_ID` variable.

## Notes
- Put your song at `public/audio/aeroplane.mp3`. Without it the page still works, just silent.
- Free Render services sleep after inactivity; the first load may take about a minute.
- Anyone who completes pairing on a public URL gets a session for that number. Keep the URL private.
