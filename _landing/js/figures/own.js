// The framed print on the Maps page. The visitor picks a style and types a place, and
// the sentence for the coding agent changes with them.
(() => {
  // The words a visitor pastes into Claude Code or Codex, as plain and strong parts.
  function askFor(place, style) {
    const name = place.replace(/\s+/g, " ").trim() || "Jaipur, India";
    return [["Make a street map poster of "], [name, true], [" in the "], [style, true], [" style."]];
  }

  function mount(host) {
    const part = (name) => host.querySelector(`[data-part="${name}"]`);
    const form = part("pick");
    const print = part("print");
    let style = form.elements.style.value;

    function say() {
      const parts = askFor(form.elements.place.value, form.elements.style.value);
      part("ask").replaceChildren(...parts.map(([text, strong]) => {
        if (!strong) return text;
        const node = document.createElement("b");
        node.textContent = text;
        return node;
      }));
      part("copy").dataset.copy = parts.map(([text]) => text).join("");
    }

    // The new print comes out over the one before it, which then goes away.
    async function hang() {
      const choice = form.querySelector("input:checked");
      if (choice.value === style) return;
      style = choice.value;
      const image = print.lastElementChild.cloneNode();
      image.loading = "eager";
      image.src = image.getAttribute("src").replace(/[a-z-]+(?=-960)/, choice.dataset.map);
      image.alt = `Street map poster of ${choice.dataset.city} in the ${style} style.`;
      await image.decode().catch(() => {});
      if (choice.value !== style) return;
      part("shown").textContent = `${choice.dataset.city} in the ${style} style.`;
      const old = [...print.children];
      print.append(image);
      const done = () => old.forEach((node) => node.remove());
      if (Site.still() || !image.animate) return done();
      image.animate([{ clipPath: "inset(0 0 100%)" }, { clipPath: "inset(0)" }], { duration: 900, easing: "cubic-bezier(.3, .1, .2, 1)" }).finished.then(done, done);
    }

    form.addEventListener("submit", (event) => event.preventDefault());
    form.addEventListener("input", () => { say(); hang(); });
    form.hidden = false;
    say();
  }

  if (typeof window !== "undefined") window.Site.figure("maps-own", mount);
  if (typeof module !== "undefined") module.exports = { askFor };
})();
