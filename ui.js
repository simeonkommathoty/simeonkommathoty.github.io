/* =========================================================
   Page behaviour that works with or without the 3D scene:
   case-study dialogs, card details, reveal-on-scroll, and
   deciding whether to load the three.js flight at all.
   The scene itself lives in main.js and is loaded on demand.
   ========================================================= */

const params = new URLSearchParams(location.search);
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const loader = document.getElementById("loader");
const sections = [...document.querySelectorAll("main section")];

/* ---------- 3D or plain? ---------- */
// Plain mode: no canvas, no HUD, just the content. Used when the visitor asks for it
// (?plain), when the browser has no WebGL, or when the scene fails to load.
function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function enterPlainMode() {
  document.body.classList.add("plain");
  loader?.remove();
  sections.forEach((s) => s.classList.add("in"));
}

const modeLink = document.getElementById("modeLink");
if (params.has("plain") || !hasWebGL()) {
  enterPlainMode();
  modeLink.href = location.pathname;
  modeLink.textContent = "View the 3D flight";
} else {
  // Never let the loader hide the content for long, even on a slow connection.
  const loaderTimeout = setTimeout(() => loader?.classList.add("done"), 6000);
  import("./main.js?v=16")
    .then(() => clearTimeout(loaderTimeout))
    .catch((err) => {
      console.warn("3D scene unavailable, showing the plain page instead.", err);
      clearTimeout(loaderTimeout);
      enterPlainMode();
    });
}

/* ---------- case-study dialogs ---------- */
// Each case study has its own URL (#case-athletics, #case-energy) so it can be linked to directly.
function openCase(id) {
  const d = document.getElementById(id);
  if (!d || d.open) return;
  d.showModal();
  history.replaceState(null, "", "#" + id);
}
document.querySelectorAll("[data-case]").forEach((b) => b.addEventListener("click", (e) => {
  e.preventDefault();
  openCase(b.dataset.case);
}));
document.querySelectorAll("dialog.case").forEach((d) => {
  d.querySelector(".close").addEventListener("click", () => d.close());
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); // backdrop
  d.addEventListener("close", () => {
    if (location.hash === "#" + d.id) history.replaceState(null, "", location.pathname + location.search);
  });
});
addEventListener("opencase", (e) => openCase(e.detail)); // sent by the 3D scene when a hologram is clicked
if (location.hash.startsWith("#case-")) openCase(location.hash.slice(1));

/* ---------- Home button: back to the start from any stop ---------- */
document.getElementById("homeBtn").addEventListener("click", (e) => {
  e.preventDefault();
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
});

/* ---------- phones: collapse card details so the scene stays visible ---------- */
document.querySelectorAll("main .card:not(.hero)").forEach((card) => {
  const list = card.querySelector("ul");
  if (!list) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "more mono";
  btn.textContent = "Show details ▾";
  btn.setAttribute("aria-expanded", "false");
  btn.addEventListener("click", () => {
    const open = card.classList.toggle("open");
    btn.textContent = open ? "Hide details ▴" : "Show details ▾";
    btn.setAttribute("aria-expanded", String(open));
  });
  list.before(btn);
});

/* ---------- reveal cards as they scroll into view ---------- */
const reveal = new IntersectionObserver((entries) => entries.forEach((en) => en.isIntersecting && en.target.classList.add("in")), { threshold: 0.3 });
sections.forEach((s) => reveal.observe(s));

// After landing the flight readout is done: hide it so it doesn't cover the debrief.
new IntersectionObserver(([en]) => document.body.classList.toggle("debriefing", en.isIntersecting), { rootMargin: "0px 0px -40% 0px" })
  .observe(document.getElementById("debrief"));

document.getElementById("yr").textContent = new Date().getFullYear();
