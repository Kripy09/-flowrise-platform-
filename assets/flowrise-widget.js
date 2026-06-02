/* Flowrise AI receptionist widget. Embed on any site:
   <script src="https://flowrise.cloud/assets/flowrise-widget.js"
           data-flowrise-business="Bright Dental"
           data-flowrise-api="https://flowrise.cloud" defer></script>
   On the Flowrise site itself, data-flowrise-api can be omitted (same origin). */
(function () {
  var script = document.currentScript;
  if (!script) return;
  var BUSINESS = script.getAttribute("data-flowrise-business") || "Flowrise";
  var API = (script.getAttribute("data-flowrise-api") || "").replace(/\/$/, "");
  var GREETING = script.getAttribute("data-greeting") || "Hi! 👋 How can I help you today?";

  var messages = [];
  var open = false;
  var busy = false;

  var css =
    "#flw-btn{position:fixed;bottom:20px;right:20px;width:60px;height:60px;border-radius:50%;background:#fff;color:#000;border:none;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.35);font-size:26px;z-index:2147483000}" +
    "#flw-panel{position:fixed;bottom:92px;right:20px;width:360px;max-width:calc(100vw - 32px);height:520px;max-height:calc(100vh - 120px);background:#0b0b0c;border:1px solid #26262b;border-radius:20px;display:none;flex-direction:column;overflow:hidden;z-index:2147483000;font-family:Inter,system-ui,-apple-system,sans-serif;box-shadow:0 30px 80px rgba(0,0,0,.55)}" +
    "#flw-panel.open{display:flex}" +
    "#flw-head{padding:16px 18px;border-bottom:1px solid #26262b;color:#fff;display:flex;align-items:center;gap:10px}" +
    "#flw-head .dot{width:8px;height:8px;border-radius:50%;background:#3ddc84;box-shadow:0 0 0 4px rgba(61,220,132,.18)}" +
    "#flw-head b{font-size:14px}#flw-head span{font-size:11px;color:#9aa0aa;display:block}" +
    "#flw-msgs{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;background:#000}" +
    ".flw-m{max-width:84%;padding:10px 13px;border-radius:14px;font-size:14px;line-height:1.45}" +
    ".flw-ai{background:#fff;color:#0a0a0a;border-bottom-left-radius:4px;align-self:flex-start}" +
    ".flw-u{background:#1f2024;color:#fff;border-bottom-right-radius:4px;align-self:flex-end}" +
    ".flw-note{align-self:center;font-size:11px;color:#9aa0aa}" +
    "#flw-form{display:flex;gap:8px;padding:12px;border-top:1px solid #26262b;background:#0b0b0c}" +
    "#flw-in{flex:1;background:#000;border:1px solid #26262b;border-radius:12px;padding:10px 12px;color:#fff;font-size:14px;outline:none}" +
    "#flw-in:focus{border-color:#fff}" +
    "#flw-send{background:#fff;color:#000;border:none;border-radius:12px;padding:0 16px;font-weight:700;cursor:pointer}" +
    "#flw-send:disabled{opacity:.5;cursor:default}";

  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstChild; }

  function mount() {
    var style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
    var btn = el('<button id="flw-btn" aria-label="Chat with us">💬</button>');
    var panel = el(
      '<div id="flw-panel" role="dialog" aria-label="Chat">' +
        '<div id="flw-head"><span class="dot"></span><div><b>Rise</b><span>AI receptionist · online</span></div></div>' +
        '<div id="flw-msgs"></div>' +
        '<form id="flw-form"><input id="flw-in" autocomplete="off" placeholder="Type your message…" /><button id="flw-send" type="submit">Send</button></form>' +
      "</div>"
    );
    document.body.appendChild(btn); document.body.appendChild(panel);
    btn.addEventListener("click", function () {
      open = !open; panel.classList.toggle("open", open);
      if (open && messages.length === 0) { addMsg("ai", GREETING); panel.querySelector("#flw-in").focus(); }
    });
    panel.querySelector("#flw-form").addEventListener("submit", function (e) { e.preventDefault(); send(); });
  }

  function addMsg(role, text) {
    var box = document.getElementById("flw-msgs");
    var m = document.createElement("div");
    m.className = "flw-m " + (role === "ai" ? "flw-ai" : "flw-u");
    m.textContent = text; box.appendChild(m); box.scrollTop = box.scrollHeight;
  }
  function addNote(text) {
    var box = document.getElementById("flw-msgs");
    var n = document.createElement("div"); n.className = "flw-note"; n.textContent = text;
    box.appendChild(n); box.scrollTop = box.scrollHeight;
  }

  function send() {
    if (busy) return;
    var input = document.getElementById("flw-in");
    var text = input.value.trim(); if (!text) return;
    input.value = ""; addMsg("u", text);
    messages.push({ role: "user", content: text });
    busy = true; document.getElementById("flw-send").disabled = true;
    fetch(API + "/.netlify/functions/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ business: BUSINESS, messages: messages }),
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (res.ok && res.j.reply) {
          addMsg("ai", res.j.reply);
          messages.push({ role: "assistant", content: res.j.reply });
          if (res.j.captured) addNote("✓ Thanks — the team will follow up shortly.");
        } else {
          addMsg("ai", "Sorry, I had trouble there. Please try again in a moment.");
        }
      })
      .catch(function () { addMsg("ai", "Connection issue — please try again."); })
      .finally(function () { busy = false; document.getElementById("flw-send").disabled = false; });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
