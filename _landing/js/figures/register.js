// The list on the work page. On a wide screen one line is always open beside the
// list. On a small one every line opens and closes below itself. The browser keeps
// a single line open, because all of them carry the same name.
(function () {
  "use strict";

  const NUMBERS = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];

  function verdict(count) {
    if (!count) return "None of these is true. Now do the rest of the checklist.";
    return `Do not launch. ${NUMBERS[count]} of these ${count === 1 ? "is" : "are"} true.`;
  }

  function start(register) {
    const entries = [...register.querySelectorAll("details")];
    const wide = window.matchMedia("(min-width: 64rem) and (min-height: 36rem)");
    const lineOf = (entry) => entry.querySelector("summary");
    const nameOf = (entry) => entry.querySelector(".entry__body").id;
    const open = () => entries.find((entry) => entry.open);

    // The picture beside the list takes what its words leave free.
    function measure() {
      const show = open()?.querySelector(".entry__show");
      if (!show) return;
      const body = show.parentElement;
      const caption = show.querySelector("figcaption");
      const words = body.lastElementChild.offsetHeight + (caption ? caption.offsetHeight + 10 : 0);
      body.style.setProperty("--words", `${words + parseFloat(getComputedStyle(body).rowGap) + 1}px`);
    }

    // An open line above it can close at the same time, so the line that was
    // pressed goes back to the top of a small screen.
    function show(entry) {
      if (!entry.open) entry.open = true;
      measure();
      if (!wide.matches) lineOf(entry).scrollIntoView({ block: "start", behavior: "instant" });
    }

    function readAddress() {
      const entry = entries.find((item) => `#${nameOf(item)}` === location.hash);
      if (!entry) return false;
      show(entry);
      if (wide.matches) window.scrollTo({ top: 0, behavior: "instant" });
      return true;
    }

    function fit() {
      if (wide.matches && !open()) entries[0].open = true;
    }

    register.addEventListener("click", (event) => {
      const line = event.target.closest("summary");
      if (!line) return;
      const entry = line.parentElement;
      if (entry.open) {
        // On a wide screen the place beside the list would be empty.
        if (wide.matches) event.preventDefault();
        else history.replaceState(null, "", location.pathname + location.search);
        return;
      }
      event.preventDefault();
      show(entry);
      history.replaceState(null, "", `#${nameOf(entry)}`);
    });

    register.addEventListener("keydown", (event) => {
      const at = entries.findIndex((entry) => lineOf(entry) === event.target);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: entries.length - 1 }[event.key];
      if (at < 0 || !entries[to]) return;
      event.preventDefault();
      lineOf(entries[to]).focus();
      if (wide.matches) lineOf(entries[to]).click();
    });

    new ResizeObserver(measure).observe(register);
    document.fonts?.ready.then(measure);
    window.addEventListener("hashchange", readAddress);
    wide.addEventListener("change", fit);
    if (!readAddress() && !wide.matches) open().open = false;
    register.dataset.started = "";

    const form = register.querySelector("[data-blockers]");
    const answer = form.querySelector("[data-blockers-answer]");
    const count = () => {
      const ticked = form.querySelectorAll("input:checked").length;
      if (ticked || form.dataset.used !== undefined) answer.textContent = verdict(ticked);
    };
    form.addEventListener("change", () => {
      form.dataset.used = "";
      count();
    });
    // The browser can bring ticks back after a reload.
    window.addEventListener("pageshow", count);
  }

  if (typeof document !== "undefined") {
    const register = document.querySelector("[data-register]");
    if (register) start(register);
  }
  if (typeof module !== "undefined") module.exports = { verdict };
})();
