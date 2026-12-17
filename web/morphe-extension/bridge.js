// Isolated world: relays between the page script (main.js) and the extension service worker.
window.addEventListener("message", (e) => {
  if (e.source !== window || !e.data || e.data.__ml !== "to_ext") return;
  const m = e.data.msg;
  chrome.runtime.sendMessage(m, (reply) => {
    void chrome.runtime.lastError;
    if (m.type === "hello") window.postMessage({ __ml: "from_ext", msg: { type: "hello_reply", ...(reply || {}) } }, "*");
  });
});
