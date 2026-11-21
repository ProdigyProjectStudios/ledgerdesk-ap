// Keep the selected navigation surface continuous across vertical and horizontal layouts.
export function followNavigation(nav) {
  const active = nav.querySelector('[aria-current="page"]');
  const marker = nav.querySelector(".nav-selection");
  if (!active || !marker || !active.offsetWidth) return;
  marker.style.width = active.offsetWidth + "px";
  marker.style.height = active.offsetHeight + "px";
  marker.style.transform = `translate3d(${active.offsetLeft}px,${active.offsetTop}px,0)`;
  nav.classList.add("has-selection");
}

export function prefersReducedMotion() {
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true
  );
}

export function installWorkspaceMotion(main, nav) {
  const updateSelection = () => followNavigation(nav);
  if (window.ResizeObserver) {
    const observer = new window.ResizeObserver(updateSelection);
    observer.observe(nav);
    nav
      .querySelectorAll("button")
      .forEach((button) => observer.observe(button));
  } else window.addEventListener("resize", updateSelection);
  document.fonts?.ready.then(updateSelection);

  const mouse = window.matchMedia?.(
    "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
  );
  let frame = 0,
    art,
    dx = 0,
    dy = 0;
  function resetArt() {
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    art?.style.removeProperty("--pan-x");
    art?.style.removeProperty("--pan-y");
    art = null;
  }
  // Only one paint update per frame, delegated because the desk can be re-rendered.
  main.addEventListener(
    "pointermove",
    (event) => {
      if (!mouse?.matches || event.pointerType !== "mouse") return;
      const hero = event.target.closest(".hero");
      if (!hero) {
        if (art) resetArt();
        return;
      }
      art = hero;
      const rect = hero.getBoundingClientRect();
      dx = ((2 * (event.clientX - rect.left)) / rect.width - 1) * 5;
      dy = ((2 * (event.clientY - rect.top)) / rect.height - 1) * 3;
      if (!frame)
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          art?.style.setProperty("--pan-x", dx.toFixed(1) + "px");
          art?.style.setProperty("--pan-y", dy.toFixed(1) + "px");
        });
    },
    { passive: true },
  );
  main.addEventListener("pointerleave", resetArt);
  mouse?.addEventListener?.("change", resetArt);
}
