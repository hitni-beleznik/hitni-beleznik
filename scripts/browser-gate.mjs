// Serialized into a classic script so it can run before any Next.js code.
function browserGate() {
  const agent = navigator.userAgent;
  const chrome = /(?:Chrome|Chromium)\/(\d+)/.exec(agent);
  const safari = /Version\/(\d+)(?:\.(\d+))?.*Safari\//.exec(agent);
  const ios = /(?:iPhone|iPad|iPod).*?OS (\d+)[_.](\d+)/.exec(agent);
  const webkit = ios || safari;
  const oldWebKit = webkit && (Number(webkit[1]) < 16 || (Number(webkit[1]) === 16 && Number(webkit[2] || 0) < 4));
  // crypto.randomUUID and service workers only exist in secure contexts; say so instead of "update your browser".
  const insecure = window.isSecureContext === false;
  if (insecure) document.documentElement.setAttribute("data-insecure", "");
  const unsupported = insecure || (ios || !chrome ? oldWebKit : Number(chrome[1]) < 111)
    || !("indexedDB" in window) || !window.crypto || !window.crypto.randomUUID || !Array.prototype.findLast;

  if (unsupported) {
    document.documentElement.setAttribute("data-unsupported", "");
    // The notice ships with the hidden attribute so it stays out of view even without CSS.
    document.addEventListener("DOMContentLoaded", function () {
      const notice = document.querySelector(".browser-notice");
      if (notice) notice.removeAttribute("hidden");
      const message = document.querySelector(insecure ? ".notice-insecure" : ".notice-old");
      if (message) message.removeAttribute("hidden");
    });
  }
  window.loadNotebookScript = function (src, legacy) {
    if (unsupported || (legacy && "noModule" in document.createElement("script"))) return;
    const script = document.createElement("script");
    script.async = !legacy;
    script.src = src;
    document.currentScript.after(script);
  };
}

export function gateBrowser(html) {
  if (html.includes('<script id="browser-gate">')) return html;
  const bootstrap = '<script id="browser-gate">(' + browserGate.toString() + ')();</script>';
  return html.replace(/<meta charset=[^>]+>/i, (charset) => charset + bootstrap)
    .replace(/<script src="([^"]+)"([^>]*)><\/script>/gi, (_, src, attributes) =>
      `<script>window.loadNotebookScript(${JSON.stringify(src)}, ${/\bnomodule\b/i.test(attributes)});</script>`);
}
