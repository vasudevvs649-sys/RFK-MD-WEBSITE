# RFK MD Pairing Code site

1. Put your song as `public/audio/aeroplane.mp3`.
2. Deploy to Render (New > Blueprint, or Web Service with `npm install` and `npm start`), Koyeb (Node, same commands) or Termux (`pkg install nodejs git`, then `npm install && npm start`, open http://localhost:3000).
3. Open the site, tap Begin, enter your WhatsApp number with country code, and type the 8-digit code in WhatsApp (Linked devices > Link with phone number).
4. Copy the `RFKMD~...` session ID into the bot's `SESSION_ID` variable (config.env or host dashboard).

Notes: keep the site private, since anyone who finishes pairing on it gets a session for that number. The server keeps nothing after a pairing finishes.
