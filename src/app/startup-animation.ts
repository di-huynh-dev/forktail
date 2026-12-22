// The splash never blocks repository restoration or captures input.
export function playStartupAnimation() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches || !Element.prototype.animate) return;
  const overlay = document.createElement("div");
  overlay.setAttribute("aria-hidden", "true");
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:#061e28;pointer-events:none";
  const logo = document.createElement("img");
  logo.src = "/forktail-dark.svg";
  logo.alt = "";
  logo.style.width = "min(54vw,340px)";
  overlay.append(logo);
  const controller = new AbortController();
  const timeout = window.setTimeout(dismiss, 1050);
  function dismiss() {
    clearTimeout(timeout);
    controller.abort();
    overlay.remove();
  }
  const options = { capture: true, signal: controller.signal };
  window.addEventListener("pointerdown", dismiss, options);
  window.addEventListener("keydown", dismiss, options);
  reduced.addEventListener("change", dismiss, options);
  logo.addEventListener("error", dismiss, options);
  document.body.append(overlay);
  logo.animate(
    [
      { opacity: 0, transform: "translate(-16px,8px)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 360, easing: "cubic-bezier(.2,.75,.2,1)", fill: "both" },
  );
  overlay.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 570, duration: 200, fill: "forwards" }).onfinish = dismiss;
}
