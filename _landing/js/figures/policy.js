// A register of which coding agent reads which rule file. The page holds the table, the rules and one
// sentence for each agent. The answers of Agent Policy Map before and after the added line are in
// data/policy.js. This file lets the visitor choose an agent and add the line.
(function () {
  "use strict";

  const LINE = "@AGENTS.md";

  // What the tool found for one agent and one file.
  function reading(policy, stage, agent, path) {
    const { state = "missing", reasons = [] } = policy[stage][agent][path] ?? {};
    return { state, reasons, imported: reasons.some((reason) => reason.includes(`"${LINE}"`)) };
  }

  function mount(host) {
    const { data: { policy }, element } = window.Site;
    const table = host.querySelector("table");
    const told = host.querySelector(".policy-told");
    const says = Object.fromEntries([...host.querySelectorAll(".policy-key li")].map((item) => [item.dataset.state, item.textContent.trim()]));
    const status = element("p", { class: "visually-hidden", role: "status" });
    const now = { agent: "claude", stage: "before" };

    const buttons = [...table.tHead.querySelectorAll("[data-agent]")].map((cell) => {
      const button = element("button", { class: "policy-agent", type: "button", text: cell.textContent });
      cell.replaceChildren(button);
      return button;
    });

    const toggle = element("button", { class: "policy-switch", type: "button", role: "switch", onclick: addLine },
      element("span", { class: "policy-track", "aria-hidden": "true" }),
      element("span", {}, "Add the line ", element("code", { text: LINE }), " to CLAUDE.md"));

    const rows = [...table.tBodies[0].rows].map((row) => ({ row, path: row.lastElementChild.dataset.row }));
    table.caption.firstElementChild.append(" Choose one to see what it is told.");
    host.append(toggle, status);

    function render() {
      const { agent, stage } = now;
      buttons.forEach((button) => button.setAttribute("aria-pressed", String(button.parentElement.dataset.agent === agent)));
      toggle.setAttribute("aria-checked", String(stage === "after"));

      for (const { row, path } of rows) {
        row.querySelectorAll("[data-agent]").forEach((cell) => {
          const { state, imported } = reading(policy, stage, cell.dataset.agent, path);
          cell.dataset.state = state;
          cell.toggleAttribute("data-imported", imported);
          cell.lastElementChild.textContent = says[state];
        });
      }

      host.querySelectorAll("[data-agent]").forEach((node) => {
        node.toggleAttribute("data-on", node.dataset.agent === agent && (node.dataset.stage ?? stage) === stage);
      });
      [...table.rows].forEach((row) => {
        row.toggleAttribute("data-told", row.querySelector("td[data-on]")?.dataset.state === "active");
      });
    }

    function say() {
      status.textContent = told.querySelector("[data-on]").textContent;
    }

    function choose(event) {
      const agent = event.target.closest("[data-agent]")?.dataset.agent;
      if (!agent || agent === now.agent) return;
      now.agent = agent;
      render();
      if (event.type !== "pointerover") say();
    }

    // The line changes what Claude Code reads, so the answer moves to that agent.
    function addLine() {
      now.stage = now.stage === "before" ? "after" : "before";
      now.agent = "claude";
      render();
      say();
    }

    table.addEventListener("pointerover", (event) => {
      if (event.pointerType === "mouse") choose(event);
    });
    table.addEventListener("focusin", choose);
    table.addEventListener("click", choose);
    render();
  }

  if (typeof window !== "undefined") window.Site.figure("policy", mount);
  if (typeof module !== "undefined") module.exports = { reading };
})();
