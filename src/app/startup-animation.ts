// The splash never blocks repository restoration or captures input.
export function playStartupAnimation() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches || !Element.prototype.animate) return;
  const overlay = document.createElement("div");
  overlay.setAttribute("aria-hidden", "true");
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:#061e28;pointer-events:none";
  const part = (clip: string) => {
    const image = document.createElement("img");
    image.src = "/forktail-dark.svg";
    image.alt = "";
    image.style.cssText = `grid-area:1/1;width:min(54vw,340px);clip-path:inset(${clip});transform-origin:11% 50%`;
    overlay.append(image);
    return image;
  };
  const bird = part("0 76% 0 0");
  const letters = part("0 0 0 24%");
  const controller = new AbortController();
  const timeout = window.setTimeout(dismiss, 2000);
  function dismiss() {
    clearTimeout(timeout);
    controller.abort();
    overlay.remove();
  }
  const options = { capture: true, signal: controller.signal };
  window.addEventListener("pointerdown", dismiss, options);
  window.addEventListener("keydown", dismiss, options);
  reduced.addEventListener("change", dismiss, options);
  overlay.addEventListener("error", dismiss, options);
  document.body.append(overlay);
  letters.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, fill: "both" });
  const easing = "cubic-bezier(.25,.7,.3,1)";
  bird.animate(
    [
      { opacity: 0, transform: "translate(-38vw,12vh) rotate(18deg)", easing },
      { opacity: 1, offset: 0.25, easing },
      { transform: "translate(13px,-13px) rotate(-8deg)", offset: 0.72, easing },
      { opacity: 1, transform: "none" },
    ],
    { delay: 320, duration: 900, fill: "both" },
  );
  overlay.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 1290, duration: 200, fill: "forwards" }).onfinish =
    dismiss;
}
