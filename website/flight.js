(() => {
  const one = (selector) => document.querySelector(selector);
  const all = (selector) => [...document.querySelectorAll(selector)];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const menu = one(".menu-toggle");
  const nav = one("#navigation");
  const setMenu = (open) => {
    menu.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("open", open);
  };
  menu.onclick = () => setMenu(!nav.classList.contains("open"));
  document.addEventListener("click", (event) => {
    if (!menu.contains(event.target)) setMenu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && nav.classList.contains("open")) {
      setMenu(false);
      menu.focus();
    }
  });

  const viewer = one("#viewer");
  const image = viewer.querySelector("img");
  const zoom = one("#zoom");
  function setZoom(active) {
    image.classList.toggle("large", active);
    zoom.textContent = active ? "Fit to screen" : "Zoom in";
  }
  function inspect(frame) {
    const source = frame.querySelector("img");
    image.src = source.src;
    image.alt = source.alt;
    setZoom(false);
    viewer.showModal();
    image.parentElement.scrollTo(0, 0);
  }
  zoom.onclick = image.onclick = () => setZoom(!image.classList.contains("large"));
  one(".expand").onclick = () => inspect(one("#hero-picture"));
  for (const frame of all(".feature-media .window-frame")) {
    const button = document.createElement("button");
    button.className = "inspect";
    button.setAttribute("aria-label", "Expand " + frame.querySelector("img").alt);
    button.textContent = "⤢";
    button.onclick = () => inspect(frame);
    frame.append(button);
  }
  for (const dialog of all("dialog")) {
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
  }
  const { gsap, ScrollTrigger } = window;
  function reveal(element) {
    if (gsap && !reduced.matches)
      gsap.fromTo(
        element,
        { opacity: 0.55, y: 7 },
        { opacity: 1, y: 0, duration: 0.28, overwrite: true, clearProps: "transform,opacity" },
      );
  }
  for (const step of all(".steps button")) {
    step.onclick = () => {
      for (const item of all(".steps button")) item.setAttribute("aria-pressed", String(item === step));
      const output = one(".simulation p");
      output.textContent = step.dataset.note;
      reveal(output);
    };
  }
  one("#hero-picture img").addEventListener("load", (event) => {
    reveal(event.target);
    ScrollTrigger?.refresh();
  });
  if (!gsap || !ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  for (const faq of all(".faq-item")) faq.addEventListener("toggle", () => ScrollTrigger.refresh());
  gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
    const intro = gsap.timeline({ defaults: { ease: "power3.out" } });
    intro
      .fromTo(
        "#lanes path",
        { strokeDasharray: 800, strokeDashoffset: 800 },
        { strokeDashoffset: 0, duration: 1.6, stagger: 0.1 },
        0,
      )
      .from(
        "#lanes circle",
        { scale: 0, transformOrigin: "center", stagger: 0.09, duration: 0.45, ease: "back.out(2)" },
        0.22,
      )
      .from(".hero h1 em", { y: 14, opacity: 0.4, duration: 0.7 }, 0)
      .from(".hero-showcase", { y: 22, duration: 0.75 }, 0);
    gsap.to(".read-progress", { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: true } });
    for (const row of all(".feature-row")) {
      gsap.from(row.querySelectorAll(".step-label,h3,.feature-media"), {
        scrollTrigger: { trigger: row, start: "top 88%", once: true },
        y: 32,
        opacity: 0.32,
        duration: 0.68,
        stagger: 0.09,
        ease: "power3.out",
        clearProps: "opacity,transform",
      });
    }
    for (const group of all(".extras-grid,.pillars-grid")) {
      gsap.from(group.children, {
        y: 18,
        stagger: 0.06,
        duration: 0.45,
        scrollTrigger: { trigger: group, start: "top 90%", once: true },
      });
    }
  });
})();
