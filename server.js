// RFK MD pairing site: asks WhatsApp for an 8-digit code, then returns an RFKMD~ session ID for the bot.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import pino from "pino";
import * as B from "@whiskeysockets/baileys";

const makeWASocket = B.makeWASocket || B.default;
const { useMultiFileAuthState, makeCacheableSignalKeyStore, fetchLatestBaileysVersion, Browsers, DisconnectReason } = B;

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// Render's disk is temporary, so login files go to the system temp folder, not the project folder.
const TMP = path.join(os.tmpdir(), "rfk-pairing");
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT) || 3000;
const TTL = 4 * 60 * 1000;
const log = pino({ level: "silent" });
const jobs = new Map();
const lastByIp = new Map();
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "application/javascript", ".mp3": "audio/mpeg", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

function cleanup(job) {
  try { job.sock?.end(undefined); } catch {}
  fs.rmSync(job.dir, { recursive: true, force: true });
}
function fail(job, message) {
  if (job.done) return;
  job.status = "error"; job.error = message; job.done = true;
  cleanup(job);
}

// One WhatsApp link attempt. Reconnects by itself after the restart WhatsApp asks for during pairing.
async function connect(job, phone, first) {
  if (job.done) return;
  const { state, saveCreds } = await useMultiFileAuthState(job.dir);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({}));
  const sock = makeWASocket({
    ...(version && { version }), logger: log, printQRInTerminal: false,
    browser: Browsers.ubuntu("Chrome"), markOnlineOnConnect: false,
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, log) },
  });
  job.sock = sock;
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", async ({ connection, lastDisconnect }) => {
    if (job.done) return;
    if (connection === "open") {
      await saveCreds();
      const raw = fs.readFileSync(path.join(job.dir, "creds.json"), "utf8");
      job.session = "RFKMD~" + Buffer.from(raw, "utf8").toString("base64");
      job.status = "done"; job.done = true;
      setTimeout(() => cleanup(job), 2000);
      return;
    }
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) return fail(job, "WhatsApp rejected this link. Try again with a new code.");
      if (job.retries++ < 6) setTimeout(() => connect(job, phone, false).catch(e => fail(job, e.message)), 2000);
      else fail(job, "The connection kept dropping. Try again.");
    }
  });
  if (first && !state.creds.registered) {
    setTimeout(async () => {
      try { job.code = await sock.requestPairingCode(phone); job.status = "code"; }
      catch (e) { fail(job, "Could not get a code: " + e.message); }
    }, 3000);
  }
}

const json = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };
async function readBody(req) {
  let s = "";
  for await (const c of req) { s += c; if (s.length > 2000) throw new Error("too big"); }
  return s ? JSON.parse(s) : {};
}

async function apiPair(req, res) {
  const ip = req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.socket.remoteAddress || "unknown";
  const body = await readBody(req).catch(() => null);
  const phone = String(body?.phone || "").replace(/\D/g, "");
  if (!/^\d{8,15}$/.test(phone)) return json(res, 400, { error: "Enter your number with country code, digits only. Example: 919876543210" });
  if (Date.now() - (lastByIp.get(ip) || 0) < 30000) return json(res, 429, { error: "Wait 30 seconds before asking for another code." });
  if ([...jobs.values()].filter(j => !j.done).length >= 20) return json(res, 503, { error: "Too busy right now. Try again in a minute." });
  lastByIp.set(ip, Date.now());
  const id = crypto.randomUUID();
  const job = { id, t: Date.now(), status: "starting", retries: 0, done: false, dir: path.join(TMP, id) };
  jobs.set(id, job);
  connect(job, phone, true).catch(e => fail(job, e.message));
  json(res, 200, { id });
}

function apiStatus(res, url) {
  const job = jobs.get(url.searchParams.get("id") || "");
  if (!job) return json(res, 404, { error: "This request expired. Start again." });
  json(res, 200, {
    status: job.status,
    code: job.code || null,
    session: job.status === "done" ? job.session : null,
    error: job.error || null,
  });
}

// Remove old requests so no session or login files stay on the server.
const sweeper = setInterval(() => {
  for (const [id, job] of jobs) {
    if (!job.done && Date.now() - job.t > TTL) fail(job, "Timed out. Try again.");
    if (job.done && Date.now() - job.t > TTL * 2) jobs.delete(id);
  }
}, 30000);
sweeper.unref();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (req.method === "POST" && url.pathname === "/api/pair") return await apiPair(req, res);
    if (req.method === "GET" && url.pathname === "/api/status") return apiStatus(res, url);
    if (url.pathname === "/health") return json(res, 200, { ok: true });
    const p = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    const data = fs.readFileSync(file);
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "public, max-age=3600" });
    res.end(data);
  } catch {
    if (!res.headersSent) res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  }
});

fs.mkdirSync(TMP, { recursive: true });
server.listen(PORT, "0.0.0.0", () => console.log(`Pairing site running on port ${PORT}`));

// Render sends SIGTERM when it restarts the service. Close cleanly.
process.on("SIGTERM", () => { server.close(() => process.exit(0)); });
