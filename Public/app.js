const $ = id => document.getElementById(id);

// Background colour and cat colour change every 2 seconds.
const palettes = [["#1e3a8a", "#7c3aed"], ["#be185d", "#f97316"], ["#065f46", "#0ea5e9"], ["#7f1d1d", "#eab308"], ["#1e1b4b", "#22d3ee"]];
let step = 0;
function paint() {
  const [a, b] = palettes[step % palettes.length];
  const root = document.documentElement.style;
  root.setProperty("--a", a); root.setProperty("--b", b);
  root.setProperty("--hue", (step * 72 % 360) + "deg");
  step++;
}
paint();
setInterval(paint, 2000);

// Voice: the browser only allows sound after a tap, so the welcome plays on the first tap.
function speak(text) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-IN"; u.rate = 0.95; u.pitch = 1.05;
  speechSynthesis.speak(u);
}
const song = $("song");
song.volume = 0.35;
let started = false;
function begin() {
  if (started) return;
  started = true;
  $("intro").classList.add("gone");
  song.play().catch(() => {});
  speak("Welcome to RFKMD Pairing Code Section");
}
$("begin").onclick = begin;
$("mute").onclick = () => { song.muted = !song.muted; $("mute").textContent = song.muted ? "🔇" : "🔊"; };

function say(text, isError = false) {
  const m = $("msg");
  m.textContent = text;
  m.classList.toggle("err", isError);
}
function show(id, on) { $(id).classList.toggle("hidden", !on); }
function formatCode(c) { return c.length === 8 ? c.slice(0, 4) + "-" + c.slice(4) : c; }

async function copy(text, btn, label) {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = document.createElement("textarea"); t.value = text; document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); }
  btn.textContent = "Copied ✓";
  setTimeout(() => (btn.textContent = label), 1500);
}
$("copyCode").onclick = () => copy($("code").textContent.replace("-", ""), $("copyCode"), "Copy code");
$("copySid").onclick = () => copy($("sid").value, $("copySid"), "Copy session ID");

let timer = null;
$("form").onsubmit = async e => {
  e.preventDefault();
  const phone = $("phone").value.replace(/\D/g, "");
  if (!/^\d{8,15}$/.test(phone)) return say("Enter the number with country code, digits only. Example: 919876543210", true);
  $("go").disabled = true;
  show("codeBox", false); show("sessionBox", false);
  say("Asking WhatsApp for a code…");
  try {
    const r = await fetch("/api/pair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    poll(j.id);
  } catch (err) {
    say(err.message, true);
    $("go").disabled = false;
  }
};

function poll(id) {
  clearInterval(timer);
  const began = Date.now();
  let shown = false;
  timer = setInterval(async () => {
    try {
      const r = await fetch("/api/status?id=" + encodeURIComponent(id), { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (j.code && !shown) {
        shown = true;
        $("code").textContent = formatCode(j.code);
        show("codeBox", true);
        say("Type this code in WhatsApp within 2 minutes.");
      }
      if (j.status === "done") {
        clearInterval(timer);
        $("sid").value = j.session;
        show("codeBox", false); show("sessionBox", true);
        say("All done!");
        speak("Pairing complete");
        $("go").disabled = false;
      } else if (j.status === "error") {
        throw new Error(j.error);
      } else if (Date.now() - began > 5 * 60 * 1000) {
        throw new Error("Timed out. Try again.");
      }
    } catch (err) {
      clearInterval(timer);
      say(err.message, true);
      $("go").disabled = false;
    }
  }, 1500);
}
