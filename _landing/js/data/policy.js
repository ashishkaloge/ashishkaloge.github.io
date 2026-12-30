// Which rule files each agent finds in a small sample project. Copied by script from the JSON output of
// agent-policy-map 0.1.2 (https://github.com/ashishkaloge/agent-policy-map, MIT), run in the project folder.
//
//   agent-policy-map compare src/contours.ts --cwd . --root . --json
//
// "after" is the same command once @AGENTS.md was added as the first line of CLAUDE.md.
(function () {
  "use strict";

  const policy = {
    before: {
      codex: {
        "AGENTS.md": { state: "active", reasons: ["AGENTS.md discovered on the root→cwd path (./)"] },
      },
      claude: {
        "CLAUDE.md": { state: "active", reasons: ["CLAUDE.md on the root→cwd memory path"] },
      },
      cursor: {
        "AGENTS.md": { state: "active", reasons: ["AGENTS.md applies to its directory subtree (./)"] },
        "src/AGENTS.md": { state: "active", reasons: ["AGENTS.md applies to its directory subtree (./src)"] },
        ".cursor/rules/typescript.mdc": { state: "active", reasons: ["Auto Attached: target matches globs via \"src/**/*.ts\""] },
      },
      copilot: {
        "AGENTS.md": { state: "active", reasons: ["AGENTS.md found on the repository-root-to-target search path"] },
        "CLAUDE.md": { state: "active", reasons: ["CLAUDE.md found on the repository-root-to-target search path"] },
        "src/AGENTS.md": { state: "active", reasons: ["AGENTS.md found on the repository-root-to-target search path"] },
        ".github/instructions/py.instructions.md": { state: "excluded", reasons: ["applyTo (scripts/**/*.py) does not match the target"] },
      },
    },
    after: {
      codex: {
        "AGENTS.md": { state: "active", reasons: ["AGENTS.md discovered on the root→cwd path (./)"] },
      },
      claude: {
        "AGENTS.md": { state: "active", reasons: ["imported via \"@AGENTS.md\" from ./CLAUDE.md (hop 1)"] },
        "CLAUDE.md": { state: "active", reasons: ["CLAUDE.md on the root→cwd memory path"] },
      },
      cursor: {
        "AGENTS.md": { state: "active", reasons: ["AGENTS.md applies to its directory subtree (./)"] },
        "src/AGENTS.md": { state: "active", reasons: ["AGENTS.md applies to its directory subtree (./src)"] },
        ".cursor/rules/typescript.mdc": { state: "active", reasons: ["Auto Attached: target matches globs via \"src/**/*.ts\""] },
      },
      copilot: {
        "AGENTS.md": { state: "active", reasons: ["AGENTS.md found on the repository-root-to-target search path", "Imported via \"@AGENTS.md\" from ./CLAUDE.md (hop 1)"] },
        "CLAUDE.md": { state: "active", reasons: ["CLAUDE.md found on the repository-root-to-target search path"] },
        "src/AGENTS.md": { state: "active", reasons: ["AGENTS.md found on the repository-root-to-target search path"] },
        ".github/instructions/py.instructions.md": { state: "excluded", reasons: ["applyTo (scripts/**/*.py) does not match the target"] },
      },
    },
  };

  if (typeof window !== "undefined") window.Site.data.policy = policy;
  if (typeof module !== "undefined") module.exports = policy;
})();
