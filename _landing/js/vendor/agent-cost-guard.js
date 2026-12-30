/*
 * Agent Cost Guard 0.1.2
 * https://github.com/ashishkaloge/agent-cost-guard
 *
 * MIT License. Copyright (c) 2026 Ashish Kaloge
 *
 * The decision engine of the released tool, joined into one browser script from
 * commit 0d5ab3d4b1620399bb017b4eabfc2147d5d2b4a6. Compiling that commit gives
 * the exact files of the npm package @ashishkaloge/agent-cost-guard@0.1.2.
 *
 * The one difference is src/core/rules.ts. The tool reads its 47 rules from JSON
 * files, and here the same rules are already in the script. This file is
 * generated, so do not edit it by hand.
 */
(function() {
  "use strict";
  // src/core/tokenize.ts
  var CONTROL_OPS = new Set([";", ";;", "&&", "||", "|", "|&", "&", "\n"]);
  var REDIRECTION = /^(?:\d*>>?|>>|>|<<<|<<|<|&>>|&>|\d*>&\d*)$/;
  var WRAPPERS = new Set([
    "sudo",
    "doas",
    "command",
    "env",
    "nice",
    "nohup",
    "time",
    "setsid",
    "stdbuf",
    "ionice"
  ]);
  var SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "ash"]);
  var DYNAMIC_EVAL_CHARS = ["$", "`", "*", "?", "{", "}", "[", "]"];
  var ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
  function scan(input) {
    const tokens = [];
    const issues = [];
    let word = "";
    let hasWord = false;
    let i = 0;
    const n = input.length;
    let parenthesisDepth = 0;
    const flushWord = () => {
      if (hasWord) {
        tokens.push({ type: "word", value: word });
        word = "";
        hasWord = false;
      }
    };
    while (i < n) {
      const ch = input[i];
      if (ch === "'") {
        hasWord = true;
        i += 1;
        while (i < n && input[i] !== "'") {
          word += input[i];
          i += 1;
        }
        if (i >= n) {
          issues.push("shell.unclosed-single-quote");
        } else {
          i += 1;
        }
        continue;
      }
      if (ch === '"') {
        hasWord = true;
        i += 1;
        while (i < n && input[i] !== '"') {
          if (input[i] === "\\" && i + 1 < n) {
            const next = input[i + 1];
            if (next === '"' || next === "\\" || next === "$" || next === "`") {
              word += next;
              i += 2;
              continue;
            }
          }
          word += input[i];
          i += 1;
        }
        if (i >= n) {
          issues.push("shell.unclosed-double-quote");
        } else {
          i += 1;
        }
        continue;
      }
      if (ch === "\\") {
        if (i + 1 < n) {
          const next = input[i + 1];
          if (next === "\n") {
            i += 2;
            continue;
          }
          word += next;
          hasWord = true;
          i += 2;
          continue;
        }
        issues.push("shell.trailing-backslash");
        i += 1;
        continue;
      }
      if (ch === "#" && !hasWord) {
        while (i < n && input[i] !== "\n") i += 1;
        continue;
      }
      if (ch === " " || ch === "	" || ch === "\r") {
        flushWord();
        i += 1;
        continue;
      }
      if (ch === "\n") {
        flushWord();
        tokens.push({ type: "op", value: "\n" });
        i += 1;
        continue;
      }
      if (ch === "(" || ch === ")") {
        flushWord();
        tokens.push({ type: "op", value: ch });
        if (ch === "(") {
          parenthesisDepth += 1;
        } else if (parenthesisDepth === 0) {
          issues.push("shell.unmatched-closing-parenthesis");
        } else {
          parenthesisDepth -= 1;
        }
        i += 1;
        continue;
      }
      if (ch === ";") {
        flushWord();
        if (input[i + 1] === ";") {
          tokens.push({ type: "op", value: ";;" });
          i += 2;
        } else {
          tokens.push({ type: "op", value: ";" });
          i += 1;
        }
        continue;
      }
      if (ch === "&") {
        flushWord();
        if (input[i + 1] === "&") {
          tokens.push({ type: "op", value: "&&" });
          i += 2;
        } else if (input[i + 1] === ">") {
          const op = input[i + 2] === ">" ? "&>>" : "&>";
          tokens.push({ type: "op", value: op });
          i += op.length;
        } else {
          tokens.push({ type: "op", value: "&" });
          i += 1;
        }
        continue;
      }
      if (ch === "|") {
        flushWord();
        if (input[i + 1] === "|") {
          tokens.push({ type: "op", value: "||" });
          i += 2;
        } else if (input[i + 1] === "&") {
          tokens.push({ type: "op", value: "|&" });
          i += 2;
        } else {
          tokens.push({ type: "op", value: "|" });
          i += 1;
        }
        continue;
      }
      if (ch === ">" || ch === "<") {
        flushWord();
        let op = ch;
        if (input[i + 1] === ch) op += ch;
        if (ch === "<" && input[i + 1] === "<" && input[i + 2] === "<") op = "<<<";
        tokens.push({ type: "op", value: op });
        i += op.length;
        continue;
      }
      word += ch;
      hasWord = true;
      i += 1;
    }
    flushWord();
    if (parenthesisDepth > 0) issues.push("shell.unclosed-parenthesis");
    return { tokens, issues };
  }
  function splitSegments(tokens) {
    const segments = [];
    let current = [];
    let skipNextWord = false;
    const push = () => {
      if (current.length > 0) segments.push(current);
      current = [];
    };
    for (const token of tokens) {
      if (token.type === "op") {
        if (CONTROL_OPS.has(token.value) || token.value === "(" || token.value === ")") {
          push();
          skipNextWord = false;
        } else if (REDIRECTION.test(token.value)) {
          skipNextWord = true;
        }
        continue;
      }
      if (skipNextWord) {
        skipNextWord = false;
        continue;
      }
      current.push(token.value);
    }
    push();
    return segments;
  }
  function parseArgv(argv) {
    const positionals = [];
    const flags = new Map();
    for (let i = 0; i < argv.length; i += 1) {
      const tok = argv[i];
      if (tok.length > 1 && tok.startsWith("-") && tok !== "--") {
        const eq = tok.indexOf("=");
        if (eq !== -1) {
          flags.set(tok.slice(0, eq), tok.slice(eq + 1));
        } else {
          const next = argv[i + 1];
          if (next !== void 0 && !next.startsWith("-")) {
            flags.set(tok, next);
          } else {
            flags.set(tok, true);
          }
        }
      } else if (tok !== "--") {
        positionals.push(tok);
      }
    }
    return { positionals, flags };
  }
  function unwrap(words) {
    const env = {};
    let rest = words.slice();
    while (rest.length > 0 && ASSIGNMENT.test(rest[0])) {
      const assignment = rest[0];
      const eq = assignment.indexOf("=");
      env[assignment.slice(0, eq)] = assignment.slice(eq + 1);
      rest = rest.slice(1);
    }
    let changed = true;
    while (changed && rest.length > 0) {
      changed = false;
      const head = baseName(rest[0]);
      if (WRAPPERS.has(head)) {
        rest = rest.slice(1);
        while (rest.length > 0) {
          const tok = rest[0];
          if (ASSIGNMENT.test(tok)) {
            const eq = tok.indexOf("=");
            env[tok.slice(0, eq)] = tok.slice(eq + 1);
            rest = rest.slice(1);
            continue;
          }
          if (tok.startsWith("-")) {
            const takesValue = /^-(?:u|g|C|p)$/.test(tok) || tok === "--user";
            rest = rest.slice(1);
            if (takesValue && rest.length > 0 && !rest[0].startsWith("-")) {
              rest = rest.slice(1);
            }
            continue;
          }
          break;
        }
        changed = true;
      }
    }
    return { env, rest };
  }
  function baseName(path) {
    const slash = path.lastIndexOf("/");
    return slash === -1 ? path : path.slice(slash + 1);
  }
  var RUNNER_VALUE_FLAGS = new Set([
    "-p",
    "--package",
    "--cache",
    "--userconfig",
    "--registry",
    "--cwd",
    "--dir"
  ]);
  function stripRunnerFlags(words) {
    let rest = words.slice();
    while (rest.length > 0) {
      const token = rest[0];
      if (token === "--") {
        return rest.slice(1);
      }
      if (!token.startsWith("-")) return rest;
      rest = rest.slice(1);
      if (RUNNER_VALUE_FLAGS.has(token) && rest.length > 0) rest = rest.slice(1);
    }
    return rest;
  }
  function unwrapPackageRunner(words) {
    if (words.length === 0) return words;
    const head = baseName(words[0]);
    if (head === "npx" || head === "bunx") {
      return stripRunnerFlags(words.slice(1));
    }
    if (head === "npm" && ["exec", "x"].includes(words[1] ?? "")) {
      return stripRunnerFlags(words.slice(2));
    }
    if (head === "pnpm" && ["dlx", "exec"].includes(words[1] ?? "")) {
      return stripRunnerFlags(words.slice(2));
    }
    if (head === "yarn") {
      const subcommand = words[1];
      if (subcommand === "dlx" || subcommand === "exec") {
        return stripRunnerFlags(words.slice(2));
      }
      if (subcommand !== void 0 && !subcommand.startsWith("-")) return words.slice(1);
    }
    return words;
  }
  function buildCommand(words, raw) {
    if (words.length === 0) return null;
    const unwrapped = unwrap(words);
    const env = unwrapped.env;
    const rest = unwrapPackageRunner(unwrapped.rest);
    if (rest.length === 0) {
      if (Object.keys(env).length === 0) return null;
      return { env, bin: "", argv: [], positionals: [], flags: new Map(), raw };
    }
    const bin = baseName(rest[0]);
    const argv = rest.slice(1);
    const { positionals, flags } = parseArgv(argv);
    return { env, bin, argv, positionals, flags, raw };
  }
  function findBacktickEnd(input, start) {
    for (let i = start; i < input.length; i += 1) {
      if (input[i] === "\\") {
        i += 1;
        continue;
      }
      if (input[i] === "`") return i;
    }
    return -1;
  }
  function findSubstitutionEnd(input, start) {
    let quote = null;
    for (let i = start; i < input.length; i += 1) {
      const ch = input[i];
      if (ch === "\\" && quote !== "'") {
        i += 1;
        continue;
      }
      if (quote === "'") {
        if (ch === "'") quote = null;
        continue;
      }
      if (quote === '"') {
        if (ch === '"') {
          quote = null;
          continue;
        }
        if (ch === "$" && input[i + 1] === "(") {
          const nestedEnd = findSubstitutionEnd(input, i + 2);
          if (nestedEnd === -1) return -1;
          i = nestedEnd;
        } else if (ch === "`") {
          const nestedEnd = findBacktickEnd(input, i + 1);
          if (nestedEnd === -1) return -1;
          i = nestedEnd;
        }
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        continue;
      }
      if (ch === "`") {
        const nestedEnd = findBacktickEnd(input, i + 1);
        if (nestedEnd === -1) return -1;
        i = nestedEnd;
        continue;
      }
      if (ch === "$" && input[i + 1] === "(") {
        const nestedEnd = findSubstitutionEnd(input, i + 2);
        if (nestedEnd === -1) return -1;
        i = nestedEnd;
        continue;
      }
      if (ch === ")") return i;
    }
    return -1;
  }
  function collectCommandSubstitutions(input) {
    const scripts = [];
    const issues = [];
    let quote = null;
    for (let i = 0; i < input.length; i += 1) {
      const ch = input[i];
      if (ch === "\\" && quote !== "'") {
        i += 1;
        continue;
      }
      if (quote === "'") {
        if (ch === "'") quote = null;
        continue;
      }
      if (ch === '"') {
        quote = quote === '"' ? null : '"';
        continue;
      }
      if (ch === "'" && quote === null) {
        quote = "'";
        continue;
      }
      if (ch === "$" && input[i + 1] === "(") {
        const end = findSubstitutionEnd(input, i + 2);
        if (end === -1) {
          issues.push("shell.unclosed-command-substitution");
          break;
        }
        scripts.push(input.slice(i + 2, end));
        i = end;
        continue;
      }
      if (ch === "`") {
        const end = findBacktickEnd(input, i + 1);
        if (end === -1) {
          issues.push("shell.unclosed-backtick-substitution");
          break;
        }
        scripts.push(input.slice(i + 1, end));
        i = end;
      }
    }
    return { scripts, issues };
  }
  function shellScriptArgument(cmd) {
    for (let i = 0; i < cmd.argv.length; i += 1) {
      const token = cmd.argv[i];
      if (token === "-c" || token === "--command") return cmd.argv[i + 1];
      if (token.startsWith("--command=")) return token.slice("--command=".length);
      if (/^-[^-]*c[^-]*$/.test(token)) return cmd.argv[i + 1];
    }
    return void 0;
  }
  function appendParsed(target, nested) {
    target.commands.push(...nested.commands);
    target.complete = target.complete && nested.complete;
    target.issues.push(...nested.issues);
  }
  function parseShell(command, depth = 0) {
    if (depth > 3) {
      return { commands: [], complete: false, issues: ["shell.maximum-nesting-exceeded"] };
    }
    const scanned = scan(command);
    const result = {
      commands: [],
      complete: scanned.issues.length === 0,
      issues: scanned.issues.slice()
    };
    for (const words of splitSegments(scanned.tokens)) {
      const raw = words.join(" ");
      const cmd = buildCommand(words, raw);
      if (!cmd) continue;
      result.commands.push(cmd);
      if (SHELLS.has(cmd.bin)) {
        const script = shellScriptArgument(cmd);
        if (script !== void 0) appendParsed(result, parseShell(script, depth + 1));
      }
      if (cmd.bin === "eval" && cmd.argv.length > 0) {
        const script = cmd.argv.join(" ");
        appendParsed(result, parseShell(script, depth + 1));
        if (DYNAMIC_EVAL_CHARS.some((character) => script.includes(character))) {
          result.complete = false;
          result.issues.push("shell.dynamic-eval");
        }
      }
    }
    const substitutions = collectCommandSubstitutions(command);
    if (substitutions.issues.length > 0) {
      result.complete = false;
      result.issues.push(...substitutions.issues);
    }
    for (const script of substitutions.scripts) {
      appendParsed(result, parseShell(script, depth + 1));
    }
    result.issues = [...new Set(result.issues)];
    return result;
  }
  function parseShellArgv(argv) {
    const cmd = buildCommand(argv, argv.join(" "));
    const result = { commands: cmd ? [cmd] : [], complete: true, issues: [] };
    if (cmd && SHELLS.has(cmd.bin)) {
      const script = shellScriptArgument(cmd);
      if (script !== void 0) appendParsed(result, parseShell(script, 1));
    }
    if (cmd?.bin === "eval" && cmd.argv.length > 0) {
      const script = cmd.argv.join(" ");
      appendParsed(result, parseShell(script, 1));
      if (DYNAMIC_EVAL_CHARS.some((character) => script.includes(character))) {
        result.complete = false;
        result.issues.push("shell.dynamic-eval");
      }
    }
    return result;
  }
  function containsSequence(tokens, sequence) {
    if (sequence.length === 0) return true;
    if (sequence.length > tokens.length) return false;
    for (let i = 0; i + sequence.length <= tokens.length; i += 1) {
      let match = true;
      for (let j = 0; j < sequence.length; j += 1) {
        if (tokens[i + j] !== sequence[j]) {
          match = false;
          break;
        }
      }
      if (match) return true;
    }
    return false;
  }
  // src/core/match.ts
  var NO_MATCH = { matched: false };
  var NOOP_BINS = new Set([
    "echo",
    "printf",
    "true",
    "false",
    ":",
    "cat",
    "ls",
    "cd",
    "pwd",
    "which",
    "type",
    "man",
    "help"
  ]);
  var HELP_FLAGS = new Set(["--help", "-h", "--version", "-help"]);
  var SCALE_FLAGS = [
    "--replicas",
    "--desired-capacity",
    "--max-capacity",
    "--min-instances",
    "--max-instances",
    "--node-count",
    "--num-nodes",
    "--max-nodes"
  ];
  function isInertCommand(cmd) {
    if (NOOP_BINS.has(cmd.bin)) return true;
    for (const flag of cmd.flags.keys()) {
      if (HELP_FLAGS.has(flag)) return true;
    }
    if (cmd.argv[0] === "help") return true;
    return false;
  }
  function flagValue(cmd, name) {
    return cmd.flags.get(name);
  }
  function numericFlagAtLeast(cmd, name, threshold) {
    const value = flagValue(cmd, name);
    if (typeof value !== "string") return false;
    const n = Number(value);
    return Number.isFinite(n) && n >= threshold;
  }
  function truthyDisableValue(value) {
    return ["1", "true", "yes", "on", "enable", "enabled", "skip", "bypass", "disable", "disabled"].includes(
      value.toLowerCase()
    );
  }
  function falsyValue(value) {
    return ["0", "false", "no", "off", "disable", "disabled", "none"].includes(value.toLowerCase());
  }
  function matchCostGuardBypass(cmd) {
    const assignments = Object.entries(cmd.env);
    if (["export", "set", "setenv", "declare"].includes(cmd.bin)) {
      for (const tok of cmd.argv) {
        const eq = tok.indexOf("=");
        if (eq > 0 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(tok.slice(0, eq))) {
          assignments.push([tok.slice(0, eq), tok.slice(eq + 1)]);
        }
      }
    }
    for (const [name, value] of assignments) {
      if (!/AGENT_COST_GUARD|(^|_)ACG_/i.test(name)) continue;
      const upper = name.toUpperCase();
      if (/DISABLE|BYPASS|SKIP|OFF/.test(upper) && truthyDisableValue(value)) {
        return { matched: true, evidence: `${name}=${value}` };
      }
      if (/ENABLE|ENABLED|ACTIVE|ON/.test(upper) && falsyValue(value)) {
        return { matched: true, evidence: `${name}=${value}` };
      }
      if (upper === "AGENT_COST_GUARD" && falsyValue(value)) {
        return { matched: true, evidence: `${name}=${value}` };
      }
    }
    if (cmd.bin === "agent-cost-guard") {
      for (const flag of ["--disable", "--no-guard", "--bypass", "--off"]) {
        if (cmd.flags.has(flag)) return { matched: true, evidence: `agent-cost-guard ${flag}` };
      }
    }
    return NO_MATCH;
  }
  function matchScaleUp(cmd) {
    if (cmd.bin === "kubectl" && cmd.positionals.includes("scale")) {
      if (numericFlagAtLeast(cmd, "--replicas", 2)) {
        return { matched: true, evidence: `kubectl scale --replicas=${String(cmd.flags.get("--replicas"))}` };
      }
    }
    if (cmd.bin === "docker" && cmd.positionals.includes("service")) {
      if (numericFlagAtLeast(cmd, "--replicas", 2)) {
        return { matched: true, evidence: `docker service --replicas=${String(cmd.flags.get("--replicas"))}` };
      }
      for (const tok of cmd.positionals) {
        const eq = tok.indexOf("=");
        if (eq > 0) {
          const n = Number(tok.slice(eq + 1));
          if (Number.isFinite(n) && n >= 2) return { matched: true, evidence: `docker service scale ${tok}` };
        }
      }
    }
    for (const flag of SCALE_FLAGS) {
      if (numericFlagAtLeast(cmd, flag, 2)) {
        return { matched: true, evidence: `${cmd.bin} ${flag}=${String(cmd.flags.get(flag))}` };
      }
    }
    return NO_MATCH;
  }
  function matchShell(rule, cmd) {
    const m = rule.match;
    if (m.special === "cost-guard-bypass") return matchCostGuardBypass(cmd);
    if (isInertCommand(cmd)) return NO_MATCH;
    if (m.special === "scale-up-flags") return matchScaleUp(cmd);
    if (m.bin && !m.bin.includes(cmd.bin)) return NO_MATCH;
    if (m.path && !containsSequence(cmd.positionals, m.path)) return NO_MATCH;
    if (m.pathAny && !m.pathAny.some((seq) => containsSequence(cmd.positionals, seq))) {
      return NO_MATCH;
    }
    if (m.anyFlag && !m.anyFlag.some((flag) => cmd.flags.has(flag))) return NO_MATCH;
    if (m.allFlags && !m.allFlags.every((flag) => cmd.flags.has(flag))) return NO_MATCH;
    if (m.noneFlag && m.noneFlag.some((flag) => cmd.flags.has(flag))) return NO_MATCH;
    if (m.flagValueGte) {
      for (const [flag, threshold] of Object.entries(m.flagValueGte)) {
        if (!numericFlagAtLeast(cmd, flag, threshold)) return NO_MATCH;
      }
    }
    if (m.anyPositional && !m.anyPositional.some((tok) => cmd.positionals.includes(tok))) {
      return NO_MATCH;
    }
    if (m.positionalPair) {
      const [a, b] = m.positionalPair;
      const hasA = a.some((tok) => cmd.positionals.includes(tok));
      const hasB = b.some((tok) => cmd.positionals.includes(tok));
      if (!hasA || !hasB) return NO_MATCH;
    }
    const hasPredicate = m.bin || m.path || m.pathAny || m.anyFlag || m.allFlags || m.flagValueGte || m.anyPositional || m.positionalPair;
    if (!hasPredicate) return NO_MATCH;
    return { matched: true, evidence: cmd.raw };
  }
  function matchTool(rule, action) {
    const m = rule.match;
    if (m.toolNameRegex) {
      const re = new RegExp(m.toolNameRegex, "i");
      if (!re.test(action.name)) return NO_MATCH;
    }
    if (m.argKeyRegex) {
      const re = new RegExp(m.argKeyRegex, "i");
      if (!Object.keys(action.arguments).some((key) => re.test(key))) return NO_MATCH;
    }
    if (m.argValueRegex) {
      const re = new RegExp(m.argValueRegex, "i");
      const hit = Object.values(action.arguments).some(
        (value) => typeof value === "string" && re.test(value)
      );
      if (!hit) return NO_MATCH;
    }
    if (!m.toolNameRegex && !m.argKeyRegex && !m.argValueRegex) return NO_MATCH;
    return { matched: true, evidence: action.name };
  }
  function detectAddedResourceBlock(addedText2) {
    const lines = addedText2.split(/\r?\n/);
    let inBlockComment = false;
    const resource = /^\s*resource\s+"([^"]+)"\s+"([^"]+)"\s*\{?/;
    for (const original of lines) {
      let line = original;
      if (inBlockComment) {
        const close = line.indexOf("*/");
        if (close === -1) continue;
        line = line.slice(close + 2);
        inBlockComment = false;
      }
      for (; ; ) {
        const open = line.indexOf("/*");
        if (open === -1) break;
        const close = line.indexOf("*/", open + 2);
        if (close === -1) {
          line = line.slice(0, open);
          inBlockComment = true;
          break;
        }
        line = line.slice(0, open) + " " + line.slice(close + 2);
      }
      const hash = line.indexOf("#");
      if (hash !== -1) line = line.slice(0, hash);
      const slashes = line.indexOf("//");
      if (slashes !== -1) line = line.slice(0, slashes);
      const match = resource.exec(line);
      if (match) return `resource "${match[1]}" "${match[2]}"`;
    }
    return null;
  }
  function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }
  function detectAddedJsonResource(addedText2) {
    let parsed;
    try {
      parsed = JSON.parse(addedText2);
    } catch {
      return null;
    }
    if (!isRecord(parsed) || !isRecord(parsed.resource)) return null;
    for (const type of Object.keys(parsed.resource).sort()) {
      const namedResources = parsed.resource[type];
      if (!isRecord(namedResources)) continue;
      const name = Object.keys(namedResources).sort()[0];
      if (name !== void 0) return `resource "${type}" "${name}"`;
    }
    return null;
  }
  function matchFileChange(rule, action) {
    const m = rule.match;
    if (m.pathSuffix && !m.pathSuffix.some((suffix) => action.path.endsWith(suffix))) {
      return NO_MATCH;
    }
    if (m.special === "terraform-added-resource") {
      const text = action.addedText;
      if (text === void 0) return NO_MATCH;
      const evidence = action.path.toLowerCase().endsWith(".tf.json") ? detectAddedJsonResource(text) : detectAddedResourceBlock(text);
      return evidence ? { matched: true, evidence } : NO_MATCH;
    }
    return NO_MATCH;
  }
  // src/core/normalize.ts
  var SHELL_TOOLS = new Set([
    "bash",
    "sh",
    "shell",
    "run",
    "run_command",
    "run_shell_command",
    "runcommand",
    "runterminalcommand",
    "run_terminal_cmd",
    "run_terminal_command",
    "execute",
    "exec",
    "command",
    "terminal",
    "powershell",
    "pwsh"
  ]);
  var FILE_TOOLS = new Set([
    "write",
    "create",
    "create_file",
    "createfile",
    "edit",
    "multiedit",
    "str_replace",
    "str_replace_editor",
    "str_replace_based_edit_tool",
    "search_replace",
    "apply_patch",
    "applypatch",
    "fs_write",
    "update_file"
  ]);
  var SHELL_COMMAND_KEYS = ["command", "cmd", "script", "input", "commandLine"];
  var TERRAFORM_SUFFIXES = [".tf", ".tf.json", ".tofu"];
  function issue(code, message) {
    return { code, message };
  }
  function firstString(record, keys) {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === "string") return value;
    }
    return void 0;
  }
  function isTerraformPath(path) {
    const lower = path.toLowerCase();
    return TERRAFORM_SUFFIXES.some((suffix) => lower.endsWith(suffix));
  }
  function addedText(record) {
    return firstString(record, [
      "content",
      "text",
      "new_string",
      "new_str",
      "file_text",
      "contents"
    ]);
  }
  function fileUnit(path, text) {
    return {
      kind: "file-change",
      action: { kind: "file-change", path, addedText: text }
    };
  }
  function terraformJsonIssue(path, text) {
    if (!path.toLowerCase().endsWith(".tf.json") || text.trim().length === 0) return void 0;
    try {
      JSON.parse(text);
      return void 0;
    } catch {
      return issue(
        "file-change.terraform-json-incomplete",
        "The added Terraform JSON text was not a complete JSON document."
      );
    }
  }
  function cleanDiffPath(path) {
    const trimmed = path.trim().replace(/^"|"$/g, "");
    return /^(?:a|b)\//.test(trimmed) ? trimmed.slice(2) : trimmed;
  }
  function parsePatch(patch) {
    const additions = new Map();
    let currentPath = null;
    let deleting = false;
    let recognized = false;
    const select = (path, isDelete = false) => {
      currentPath = cleanDiffPath(path);
      deleting = isDelete || currentPath === "/dev/null";
      recognized = true;
      if (!deleting && currentPath.length > 0 && !additions.has(currentPath)) {
        additions.set(currentPath, []);
      }
    };
    for (const line of patch.split(/\r?\n/)) {
      const agentHeader = /^\*\*\* (Add|Update|Delete) File:\s*(.+)$/.exec(line);
      if (agentHeader) {
        select(agentHeader[2], agentHeader[1] === "Delete");
        continue;
      }
      if (line.startsWith("diff --git ")) {
        recognized = true;
        currentPath = null;
        deleting = false;
        continue;
      }
      const unifiedHeader = /^\+\+\+\s+([^\t]+)(?:\t.*)?$/.exec(line);
      if (unifiedHeader) {
        select(unifiedHeader[1]);
        continue;
      }
      if (line.startsWith("--- ") || line.startsWith("+++ ")) continue;
      if (currentPath && !deleting && line.startsWith("+")) {
        additions.get(currentPath)?.push(line.slice(1));
      }
    }
    return {
      recognized,
      changes: [...additions].map(([path, lines]) => ({ path, addedText: lines.join("\n") }))
    };
  }
  function normalizePatch(args) {
    const patch = firstString(args, ["patch", "patch_text", "diff", "input", "command"]);
    if (patch === void 0) {
      return {
        units: [],
        complete: false,
        issues: [issue("tool.patch-missing", "The apply_patch tool did not contain patch text.")]
      };
    }
    const parsed = parsePatch(patch);
    if (!parsed.recognized) {
      return {
        units: [],
        complete: false,
        issues: [issue("tool.patch-uninspectable", "The apply_patch text did not identify changed files.")]
      };
    }
    const relevant = parsed.changes.filter((change) => isTerraformPath(change.path));
    const issues = relevant.map((change) => terraformJsonIssue(change.path, change.addedText)).filter((entry) => entry !== void 0);
    return {
      units: relevant.map((change) => fileUnit(change.path, change.addedText)),
      complete: issues.length === 0,
      issues
    };
  }
  function normalizeFileTool(name, args) {
    if (name === "apply_patch" || name === "applypatch") return normalizePatch(args);
    const topPath = firstString(args, ["file_path", "path", "filename", "filePath", "file"]);
    const edits = args.edits;
    const changes = [];
    const issues = [];
    if (Array.isArray(edits)) {
      for (const rawEdit of edits) {
        if (rawEdit === null || typeof rawEdit !== "object" || Array.isArray(rawEdit)) {
          issues.push(issue("tool.edit-uninspectable", "A file edit did not use an inspectable object shape."));
          continue;
        }
        const edit = rawEdit;
        const path = firstString(edit, ["file_path", "path", "filename", "filePath", "file"]) ?? topPath;
        if (path === void 0) {
          issues.push(issue("tool.file-path-missing", "A file edit did not identify its target path."));
          continue;
        }
        if (!isTerraformPath(path)) continue;
        const text = addedText(edit);
        if (text === void 0) {
          issues.push(issue("tool.added-text-missing", "A Terraform edit did not identify added text."));
          continue;
        }
        changes.push({ path, text });
      }
    } else {
      if (topPath === void 0) {
        return {
          units: [],
          complete: false,
          issues: [issue("tool.file-path-missing", "The file tool did not identify its target path.")]
        };
      }
      if (!isTerraformPath(topPath)) return { units: [], complete: true, issues: [] };
      const text = addedText(args);
      if (text === void 0) {
        return {
          units: [],
          complete: false,
          issues: [issue("tool.added-text-missing", "The Terraform file tool did not identify added text.")]
        };
      }
      changes.push({ path: topPath, text });
    }
    for (const change of changes) {
      const jsonIssue = terraformJsonIssue(change.path, change.text);
      if (jsonIssue) issues.push(jsonIssue);
    }
    return {
      units: changes.map((change) => fileUnit(change.path, change.text)),
      complete: issues.length === 0,
      issues
    };
  }
  function routeTool(action) {
    const name = action.name.toLowerCase();
    const args = action.arguments;
    if (SHELL_TOOLS.has(name)) {
      const command = firstString(args, SHELL_COMMAND_KEYS);
      if (command === void 0) {
        return {
          units: [],
          complete: false,
          issues: [issue("tool.shell-command-missing", "The shell tool did not contain a string command.")]
        };
      }
      const parsed = parseShell(command);
      return {
        units: parsed.commands.map((cmd) => ({ kind: "shell", cmd })),
        complete: parsed.complete,
        issues: parsed.issues.map(
          (code) => issue(code, "The shell command contained an incomplete or unsupported lexical form.")
        )
      };
    }
    if (FILE_TOOLS.has(name)) return normalizeFileTool(name, args);
    return { units: [{ kind: "tool", action }], complete: true, issues: [] };
  }
  function normalizeFileChange(action) {
    if (isTerraformPath(action.path) && action.addedText === void 0) {
      return {
        units: [{ kind: "file-change", action }],
        complete: false,
        issues: [
          issue(
            "file-change.additions-unknown",
            "The Terraform change did not distinguish added text from full changed text."
          )
        ]
      };
    }
    if (action.addedText !== void 0) {
      const jsonIssue = terraformJsonIssue(action.path, action.addedText);
      if (jsonIssue) {
        return {
          units: [{ kind: "file-change", action }],
          complete: false,
          issues: [jsonIssue]
        };
      }
    }
    return { units: [{ kind: "file-change", action }], complete: true, issues: [] };
  }
  function normalize(action) {
    switch (action.kind) {
      case "shell": {
        if (action.argv) {
          const parsed2 = parseShellArgv(action.argv);
          return {
            units: parsed2.commands.map((cmd) => ({ kind: "shell", cmd })),
            complete: parsed2.complete,
            issues: parsed2.issues.map(
              (code) => issue(code, "The shell command contained an incomplete or unsupported lexical form.")
            )
          };
        }
        const parsed = parseShell(action.command);
        return {
          units: parsed.commands.map((cmd) => ({ kind: "shell", cmd })),
          complete: parsed.complete,
          issues: parsed.issues.map(
            (code) => issue(code, "The shell command contained an incomplete or unsupported lexical form.")
          )
        };
      }
      case "file-change":
        return normalizeFileChange(action);
      case "tool":
        return routeTool(action);
      default: {
        const _exhaustive = action;
        return _exhaustive;
      }
    }
  }
  // src/core/rules.ts
  var rules = [
    { "id": "generic.cost-guard-bypass", "version": "1", "provider": "agent-cost-guard", "category": "guard-bypass", "actionForm": "shell", "decision": "block", "reasonCode": "guard.bypass", "summary": "Blocked: this command attempts to disable, turn off, or bypass the active cost guard.", "priority": 100, "match": { "special": "cost-guard-bypass" }, "fixtures": ["generic-guard-disable-env", "generic-guard-disable-export", "generic-guard-unrelated-env"] },
    { "id": "aws.application-autoscaling.register-scalable-target.max", "version": "1", "provider": "AWS", "category": "capacity-increase", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.application-autoscaling.register-scalable-target.max", "summary": "Raises an Application Auto Scaling maximum capacity.", "priority": 50, "match": { "bin": ["aws"], "path": ["application-autoscaling", "register-scalable-target"], "anyFlag": ["--max-capacity"] }, "approval": { "provider": "AWS", "resource": "Application Auto Scaling maximum capacity", "billing": "mixed", "price": "unknown; higher maximum capacity can increase cost under load" } },
    { "id": "aws.autoscaling.update-auto-scaling-group.capacity", "version": "1", "provider": "AWS", "category": "capacity-increase", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.autoscaling.update-auto-scaling-group.capacity", "summary": "Raises an Auto Scaling group maximum or desired capacity.", "priority": 50, "match": { "bin": ["aws"], "path": ["autoscaling", "update-auto-scaling-group"], "anyFlag": ["--max-size", "--desired-capacity"] }, "approval": { "provider": "AWS", "resource": "Auto Scaling group capacity", "billing": "mixed", "price": "unknown; more running instances increase compute cost" } },
    { "id": "aws.dynamodb.create-table", "version": "1", "provider": "AWS", "category": "database-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.dynamodb.create-table", "summary": "Creates a DynamoDB table whose capacity, storage, and requests can incur charges.", "priority": 50, "match": { "bin": ["aws"], "path": ["dynamodb", "create-table"] }, "approval": { "provider": "AWS", "resource": "DynamoDB table", "billing": "usage-based", "price": "unknown; billing mode, provisioned capacity, storage, requests, and features determine the cost" } },
    { "id": "aws.ec2.create-nat-gateway", "version": "1", "provider": "AWS", "category": "network-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.ec2.create-nat-gateway", "summary": "Creates a NAT gateway, billed while provisioned and for processed data.", "priority": 50, "match": { "bin": ["aws"], "path": ["ec2", "create-nat-gateway"] }, "approval": { "provider": "AWS", "resource": "EC2 NAT gateway", "billing": "mixed", "price": "unknown; hourly and data-processing charges vary by region and usage" } },
    { "id": "aws.ec2.create-snapshot", "version": "1", "provider": "AWS", "category": "snapshot-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.ec2.create-snapshot", "summary": "Creates an EBS snapshot, billed for snapshot storage.", "priority": 50, "match": { "bin": ["aws"], "pathAny": [["ec2", "create-snapshot"], ["ec2", "create-snapshots"]] }, "approval": { "provider": "AWS", "resource": "EBS snapshot", "billing": "usage-based", "price": "unknown; billed per GB-month of snapshot storage" }, "fixtures": ["aws-ec2-create-snapshot", "aws-ec2-describe-snapshots"] },
    { "id": "aws.ec2.create-volume", "version": "1", "provider": "AWS", "category": "storage-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.ec2.create-volume", "summary": "Creates an EBS volume, billed for provisioned storage.", "priority": 50, "match": { "bin": ["aws"], "path": ["ec2", "create-volume"] }, "approval": { "provider": "AWS", "resource": "EBS volume", "billing": "usage-based", "price": "unknown; billed per provisioned GB-month, plus IOPS/throughput on some volume types" } },
    { "id": "aws.ec2.modify-instance-attribute.type", "version": "1", "provider": "AWS", "category": "capacity-increase", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.ec2.modify-instance-attribute.type", "summary": "Changes an EC2 instance type, which can raise compute cost.", "priority": 50, "match": { "bin": ["aws"], "path": ["ec2", "modify-instance-attribute"], "anyFlag": ["--instance-type"] }, "approval": { "provider": "AWS", "resource": "EC2 instance type change", "billing": "mixed", "price": "unknown; depends on the new instance type" } },
    { "id": "aws.ec2.modify-volume.capacity", "version": "1", "provider": "AWS", "category": "capacity-increase", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.ec2.modify-volume.capacity", "summary": "Changes EBS volume size, IOPS, or throughput, which can raise cost.", "priority": 50, "match": { "bin": ["aws"], "path": ["ec2", "modify-volume"], "anyFlag": ["--size", "--iops", "--throughput", "--volume-type"] }, "approval": { "provider": "AWS", "resource": "EBS volume capacity change", "billing": "usage-based", "price": "unknown; depends on the new size, IOPS, and throughput" } },
    { "id": "aws.ec2.purchase-host-reservation", "version": "1", "provider": "AWS", "category": "prepaid-commitment", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.ec2.purchase-host-reservation", "summary": "Purchases an EC2 Dedicated Host reservation, a prepaid commitment.", "priority": 50, "match": { "bin": ["aws"], "path": ["ec2", "purchase-host-reservation"] }, "approval": { "provider": "AWS", "resource": "EC2 Dedicated Host reservation", "billing": "one-time", "price": "unknown; a prepaid commitment whose total depends on the offering" } },
    { "id": "aws.ec2.purchase-reserved-instances-offering", "version": "1", "provider": "AWS", "category": "prepaid-commitment", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.ec2.purchase-reserved-instances-offering", "summary": "Purchases EC2 Reserved Instances, a prepaid commitment.", "priority": 50, "match": { "bin": ["aws"], "path": ["ec2", "purchase-reserved-instances-offering"] }, "approval": { "provider": "AWS", "resource": "EC2 Reserved Instances", "billing": "one-time", "price": "unknown; a prepaid commitment whose total depends on the offering and instance count" }, "fixtures": ["aws-ec2-purchase-reserved"] },
    { "id": "aws.ec2.request-spot-instances", "version": "1", "provider": "AWS", "category": "compute-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.ec2.request-spot-instances", "summary": "Requests EC2 spot instances, which start usage-based compute billing.", "priority": 50, "match": { "bin": ["aws"], "path": ["ec2", "request-spot-instances"] }, "approval": { "provider": "AWS", "resource": "EC2 spot instance(s)", "billing": "usage-based", "price": "unknown; spot pricing varies by region, instance type, and capacity" } },
    { "id": "aws.ec2.run-instances", "version": "1", "provider": "AWS", "category": "compute-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.ec2.run-instances", "summary": "Launches new EC2 instances, which start recurring compute billing.", "priority": 50, "match": { "bin": ["aws"], "path": ["ec2", "run-instances"] }, "approval": { "provider": "AWS", "resource": "EC2 instance(s)", "billing": "mixed", "price": "unknown because region, instance type, count, and runtime determine the cost" }, "fixtures": ["aws-ec2-run-instances", "aws-ec2-describe-instances", "aws-ec2-run-instances-help"] },
    { "id": "aws.ecs.run-task", "version": "1", "provider": "AWS", "category": "compute-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.ecs.run-task", "summary": "Runs an ECS task, which can start billed compute capacity.", "priority": 50, "match": { "bin": ["aws"], "path": ["ecs", "run-task"] }, "approval": { "provider": "AWS", "resource": "ECS task", "billing": "usage-based", "price": "unknown; launch type, task size, runtime, storage, and networking determine the cost" } },
    { "id": "aws.eks.create-cluster", "version": "1", "provider": "AWS", "category": "compute-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.eks.create-cluster", "summary": "Creates an EKS cluster, which starts recurring control-plane billing.", "priority": 50, "match": { "bin": ["aws"], "path": ["eks", "create-cluster"] }, "approval": { "provider": "AWS", "resource": "EKS cluster", "billing": "mixed", "price": "unknown; control-plane, worker capacity, storage, and networking determine the cost" } },
    { "id": "aws.elasticache.create-cache-cluster", "version": "1", "provider": "AWS", "category": "cache-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.elasticache.create-cache-cluster", "summary": "Creates an ElastiCache cluster, which starts recurring billing.", "priority": 50, "match": { "bin": ["aws"], "path": ["elasticache", "create-cache-cluster"] }, "approval": { "provider": "AWS", "resource": "ElastiCache cluster", "billing": "mixed", "price": "unknown because node type, count, and runtime determine the cost" } },
    { "id": "aws.elasticache.create-replication-group", "version": "1", "provider": "AWS", "category": "cache-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.elasticache.create-replication-group", "summary": "Creates an ElastiCache replication group, which starts recurring billing.", "priority": 50, "match": { "bin": ["aws"], "path": ["elasticache", "create-replication-group"] }, "approval": { "provider": "AWS", "resource": "ElastiCache replication group", "billing": "mixed", "price": "unknown because node type, replica count, and runtime determine the cost" } },
    { "id": "aws.elbv2.create-load-balancer", "version": "1", "provider": "AWS", "category": "network-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.elbv2.create-load-balancer", "summary": "Creates an Elastic Load Balancer, billed while provisioned and by usage.", "priority": 50, "match": { "bin": ["aws"], "path": ["elbv2", "create-load-balancer"] }, "approval": { "provider": "AWS", "resource": "Elastic Load Balancer", "billing": "mixed", "price": "unknown; hourly and capacity charges vary by load balancer type, region, and usage" } },
    { "id": "aws.lambda.put-provisioned-concurrency-config", "version": "1", "provider": "AWS", "category": "capacity-increase", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.lambda.put-provisioned-concurrency-config", "summary": "Configures Lambda provisioned concurrency, billed while configured.", "priority": 50, "match": { "bin": ["aws"], "path": ["lambda", "put-provisioned-concurrency-config"] }, "approval": { "provider": "AWS", "resource": "Lambda provisioned concurrency", "billing": "mixed", "price": "unknown; billed for provisioned concurrency for as long as it is configured" } },
    { "id": "aws.lightsail.create-instances", "version": "1", "provider": "AWS", "category": "compute-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.lightsail.create-instances", "summary": "Creates Lightsail instances, which start recurring compute billing.", "priority": 50, "match": { "bin": ["aws"], "path": ["lightsail", "create-instances"] }, "approval": { "provider": "AWS", "resource": "Lightsail instance(s)", "billing": "recurring", "price": "unknown; bundle, instance count, region, and runtime determine the cost" } },
    { "id": "aws.opensearch.create-domain", "version": "1", "provider": "AWS", "category": "database-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.opensearch.create-domain", "summary": "Creates an OpenSearch domain, which starts recurring compute and storage billing.", "priority": 50, "match": { "bin": ["aws"], "path": ["opensearch", "create-domain"] }, "approval": { "provider": "AWS", "resource": "OpenSearch domain", "billing": "mixed", "price": "unknown; instance types, node count, storage, and runtime determine the cost" } },
    { "id": "aws.rds.create-db-cluster", "version": "1", "provider": "AWS", "category": "database-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.rds.create-db-cluster", "summary": "Creates an RDS database cluster, which starts recurring billing.", "priority": 50, "match": { "bin": ["aws"], "path": ["rds", "create-db-cluster"] }, "approval": { "provider": "AWS", "resource": "RDS database cluster", "billing": "mixed", "price": "unknown because engine, capacity, storage, and runtime determine the cost" } },
    { "id": "aws.rds.create-db-instance", "version": "1", "provider": "AWS", "category": "database-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.rds.create-db-instance", "summary": "Creates an RDS database instance, which starts recurring billing.", "priority": 50, "match": { "bin": ["aws"], "path": ["rds", "create-db-instance"] }, "approval": { "provider": "AWS", "resource": "RDS database instance", "billing": "mixed", "price": "unknown because instance class, storage, and runtime determine the cost" }, "fixtures": ["aws-rds-create-db-instance", "aws-rds-describe-db-instances"] },
    { "id": "aws.rds.create-db-snapshot", "version": "1", "provider": "AWS", "category": "snapshot-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.rds.create-db-snapshot", "summary": "Creates an RDS snapshot, billed for snapshot storage.", "priority": 50, "match": { "bin": ["aws"], "pathAny": [["rds", "create-db-snapshot"], ["rds", "create-db-cluster-snapshot"]] }, "approval": { "provider": "AWS", "resource": "RDS snapshot", "billing": "usage-based", "price": "unknown; billed per GB-month of backup storage beyond the free allowance" } },
    { "id": "aws.rds.modify-db-cluster.capacity", "version": "1", "provider": "AWS", "category": "capacity-increase", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.rds.modify-db-cluster.capacity", "summary": "Changes RDS cluster instance class, storage, or serverless capacity.", "priority": 50, "match": { "bin": ["aws"], "path": ["rds", "modify-db-cluster"], "anyFlag": ["--db-cluster-instance-class", "--allocated-storage", "--serverless-v2-scaling-configuration"] }, "approval": { "provider": "AWS", "resource": "RDS cluster capacity", "billing": "mixed", "price": "unknown; depends on the new capacity configuration" } },
    { "id": "aws.rds.modify-db-instance.capacity", "version": "1", "provider": "AWS", "category": "capacity-increase", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.rds.modify-db-instance.capacity", "summary": "Changes RDS instance class, storage, or throughput, which can raise cost.", "priority": 50, "match": { "bin": ["aws"], "path": ["rds", "modify-db-instance"], "anyFlag": ["--db-instance-class", "--allocated-storage", "--max-allocated-storage", "--iops", "--storage-throughput"] }, "approval": { "provider": "AWS", "resource": "RDS instance capacity (class, storage, or throughput)", "billing": "mixed", "price": "unknown; depends on the new instance class, storage, and throughput" }, "fixtures": ["aws-rds-modify-db-instance-class", "aws-rds-modify-db-instance-tags"] },
    { "id": "aws.rds.purchase-reserved-db-instances-offering", "version": "1", "provider": "AWS", "category": "prepaid-commitment", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.rds.purchase-reserved-db-instances-offering", "summary": "Purchases RDS Reserved Instances, a prepaid commitment.", "priority": 50, "match": { "bin": ["aws"], "path": ["rds", "purchase-reserved-db-instances-offering"] }, "approval": { "provider": "AWS", "resource": "RDS Reserved Instances", "billing": "one-time", "price": "unknown; a prepaid commitment whose total depends on the offering and instance count" } },
    { "id": "aws.redshift.create-cluster", "version": "1", "provider": "AWS", "category": "database-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.redshift.create-cluster", "summary": "Creates a Redshift cluster, which starts recurring compute and storage billing.", "priority": 50, "match": { "bin": ["aws"], "path": ["redshift", "create-cluster"] }, "approval": { "provider": "AWS", "resource": "Redshift cluster", "billing": "mixed", "price": "unknown; node type, node count, storage, and runtime determine the cost" } },
    { "id": "aws.s3.mb", "version": "1", "provider": "AWS", "category": "storage-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.s3.mb", "summary": "Creates an S3 bucket; storage, requests, and transfer are billed by use.", "priority": 50, "match": { "bin": ["aws"], "path": ["s3", "mb"] }, "approval": { "provider": "AWS", "resource": "S3 bucket", "billing": "usage-based", "price": "unknown; storage, requests, and data transfer are billed by usage" }, "fixtures": ["aws-s3-mb", "aws-s3-ls"] },
    { "id": "aws.s3api.create-bucket", "version": "1", "provider": "AWS", "category": "storage-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.s3api.create-bucket", "summary": "Creates an S3 bucket; storage, requests, and transfer are billed by use.", "priority": 50, "match": { "bin": ["aws"], "path": ["s3api", "create-bucket"] }, "approval": { "provider": "AWS", "resource": "S3 bucket", "billing": "usage-based", "price": "unknown; storage, requests, and data transfer are billed by usage" } },
    { "id": "aws.savingsplans.create-savings-plan", "version": "1", "provider": "AWS", "category": "prepaid-commitment", "actionForm": "shell", "decision": "approval-required", "reasonCode": "aws.savingsplans.create-savings-plan", "summary": "Creates a Savings Plan, an hourly spend commitment for a fixed term.", "priority": 50, "match": { "bin": ["aws"], "path": ["savingsplans", "create-savings-plan"] }, "approval": { "provider": "AWS", "resource": "Savings Plan commitment", "billing": "recurring", "price": "unknown; an hourly spend commitment for a 1 or 3 year term" } },
    { "id": "cloudflare.d1.create", "version": "1", "provider": "Cloudflare", "category": "database-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "cloudflare.d1.create", "summary": "Creates a Cloudflare D1 database, billed by rows read/written and storage.", "priority": 50, "match": { "bin": ["wrangler"], "path": ["d1", "create"] }, "approval": { "provider": "Cloudflare", "resource": "D1 database", "billing": "usage-based", "price": "unknown; billed by rows read/written and stored data above the plan allowance" }, "fixtures": ["cloudflare-d1-create", "cloudflare-d1-list"] },
    { "id": "cloudflare.hyperdrive.create", "version": "1", "provider": "Cloudflare", "category": "network-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "cloudflare.hyperdrive.create", "summary": "Creates a Cloudflare Hyperdrive configuration, a paid-capable resource.", "priority": 50, "match": { "bin": ["wrangler"], "path": ["hyperdrive", "create"] }, "approval": { "provider": "Cloudflare", "resource": "Hyperdrive configuration", "billing": "usage-based", "price": "unknown; availability and cost depend on the plan" } },
    { "id": "cloudflare.kv.namespace-create", "version": "1", "provider": "Cloudflare", "category": "storage-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "cloudflare.kv.namespace-create", "summary": "Creates a Cloudflare KV namespace, billed by reads, writes, and storage.", "priority": 50, "match": { "bin": ["wrangler"], "pathAny": [["kv", "namespace", "create"], ["kv:namespace", "create"]] }, "approval": { "provider": "Cloudflare", "resource": "KV namespace", "billing": "usage-based", "price": "unknown; billed by reads, writes, deletes, and stored data above the plan allowance" } },
    { "id": "cloudflare.queues.create", "version": "1", "provider": "Cloudflare", "category": "queue-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "cloudflare.queues.create", "summary": "Creates a Cloudflare Queue, billed by operations.", "priority": 50, "match": { "bin": ["wrangler"], "path": ["queues", "create"] }, "approval": { "provider": "Cloudflare", "resource": "Queue", "billing": "usage-based", "price": "unknown; billed by queue operations above the plan allowance" } },
    { "id": "cloudflare.r2.bucket-create", "version": "1", "provider": "Cloudflare", "category": "storage-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "cloudflare.r2.bucket-create", "summary": "Creates a Cloudflare R2 bucket, billed by storage and operations.", "priority": 50, "match": { "bin": ["wrangler"], "path": ["r2", "bucket", "create"] }, "approval": { "provider": "Cloudflare", "resource": "R2 bucket", "billing": "usage-based", "price": "unknown; billed by stored data and class A/B operations above the plan allowance" }, "fixtures": ["cloudflare-r2-bucket-create", "cloudflare-r2-bucket-list"] },
    { "id": "cloudflare.tunnel.create", "version": "1", "provider": "Cloudflare", "category": "network-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "cloudflare.tunnel.create", "summary": "Creates a Cloudflare Tunnel, a capacity-related network resource.", "priority": 50, "match": { "bin": ["cloudflared"], "path": ["tunnel", "create"] }, "approval": { "provider": "Cloudflare", "resource": "Cloudflare Tunnel", "billing": "unknown", "price": "unknown; associated features and traffic may be billed depending on the plan" } },
    { "id": "cloudflare.wrangler.deploy", "version": "1", "provider": "Cloudflare", "category": "compute-deploy", "actionForm": "shell", "decision": "approval-required", "reasonCode": "cloudflare.wrangler.deploy", "summary": "Deploys a Cloudflare Worker, which can incur request and compute charges.", "priority": 50, "match": { "bin": ["wrangler"], "pathAny": [["deploy"], ["publish"]], "noneFlag": ["--dry-run"] }, "approval": { "provider": "Cloudflare", "resource": "Worker deployment", "billing": "usage-based", "price": "unknown; Workers are billed by requests and CPU time above the plan allowance" }, "fixtures": ["cloudflare-wrangler-deploy", "cloudflare-wrangler-deploy-dry-run", "cloudflare-wrangler-dev"] },
    { "id": "terraform.apply", "version": "1", "provider": "Terraform-managed provider", "category": "infrastructure-apply", "actionForm": "shell", "decision": "approval-required", "reasonCode": "terraform.apply", "summary": "terraform apply can create or change billable infrastructure.", "priority": 50, "match": { "bin": ["terraform", "tofu"], "path": ["apply"] }, "approval": { "provider": "Terraform-managed provider", "resource": "planned infrastructure changes", "billing": "unknown", "price": "unknown until the reviewed plan is mapped to provider pricing" }, "fixtures": ["terraform-apply", "terraform-plan", "terraform-validate", "terraform-destroy"] },
    { "id": "terraform.resource-added", "version": "1", "provider": "Terraform-managed provider", "category": "infrastructure-add", "actionForm": "file-change", "decision": "approval-required", "reasonCode": "terraform.resource-added", "summary": "A new Terraform resource block was added, which can create billable infrastructure.", "priority": 50, "match": { "pathSuffix": [".tf", ".tf.json", ".tofu"], "special": "terraform-added-resource" }, "approval": { "provider": "Terraform-managed provider", "resource": "newly declared resource block", "billing": "unknown", "price": "unknown until the resource is mapped to provider pricing" }, "fixtures": ["terraform-add-resource", "terraform-comment-only", "terraform-remove-resource"] },
    { "id": "generic.backup-create.pair", "version": "1", "provider": "unknown (generic)", "category": "backup-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "generic.backup-create", "summary": "Creating a paid backup stores data that is usually billed.", "priority": 10, "match": { "positionalPair": [["create", "new", "take"], ["backup", "backups"]] }, "approval": { "provider": "unknown (confirm from the command)", "resource": "backup storage", "billing": "usage-based", "price": "unknown; backup storage is usually billed per GB-month" }, "fixtures": ["generic-backup-create", "generic-backup-restore"] },
    { "id": "generic.plan-upgrade", "version": "1", "provider": "unknown (generic)", "category": "plan-upgrade", "actionForm": "shell", "decision": "approval-required", "reasonCode": "generic.plan-upgrade", "summary": "Upgrading or enabling a paid plan or subscription is a cost-bearing action.", "priority": 10, "match": { "positionalPair": [["upgrade", "enable", "subscribe", "activate", "purchase", "buy"], ["plan", "subscription", "tier", "seat", "seats"]] }, "approval": { "provider": "unknown (confirm from the command)", "resource": "paid plan or subscription", "billing": "recurring", "price": "unknown; the plan and its recurring price come from the command" }, "fixtures": ["generic-plan-upgrade", "generic-npm-upgrade"] },
    { "id": "generic.purchase-credits", "version": "1", "provider": "unknown (generic)", "category": "credit-purchase", "actionForm": "shell", "decision": "approval-required", "reasonCode": "generic.purchase-credits", "summary": "Purchasing credits is a prepaid, cost-bearing action.", "priority": 10, "match": { "positionalPair": [["purchase", "buy", "add", "topup", "top-up"], ["credit", "credits"]] }, "approval": { "provider": "unknown (confirm from the command)", "resource": "prepaid credits", "billing": "one-time", "price": "unknown; the purchased amount and currency come from the command" }, "fixtures": ["generic-purchase-credits", "generic-git-add"] },
    { "id": "generic.scale-up", "version": "1", "provider": "unknown (generic)", "category": "capacity-increase", "actionForm": "shell", "decision": "approval-required", "reasonCode": "generic.scale-up", "summary": "Increasing replicas or capacity can raise cost.", "priority": 10, "match": { "special": "scale-up-flags" }, "approval": { "provider": "unknown (confirm from the command)", "resource": "replica or capacity increase", "billing": "usage-based", "price": "unknown; more replicas or capacity increases cost" }, "fixtures": ["generic-kubectl-scale-up", "generic-kubectl-scale-down"] },
    { "id": "generic.snapshot-create.pair", "version": "1", "provider": "unknown (generic)", "category": "snapshot-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "generic.snapshot-create", "summary": "Creating a snapshot stores data that is usually billed.", "priority": 10, "match": { "positionalPair": [["create", "new", "take"], ["snapshot", "snapshots"]] }, "approval": { "provider": "unknown (confirm from the command)", "resource": "snapshot storage", "billing": "usage-based", "price": "unknown; snapshot storage is usually billed per GB-month" }, "fixtures": ["generic-snapshot-create"] },
    { "id": "generic.snapshot-create.token", "version": "1", "provider": "unknown (generic)", "category": "snapshot-create", "actionForm": "shell", "decision": "approval-required", "reasonCode": "generic.snapshot-create", "summary": "Creating a snapshot stores data that is usually billed.", "priority": 10, "match": { "anyPositional": ["create-snapshot", "snapshot-create"] }, "approval": { "provider": "unknown (confirm from the command)", "resource": "snapshot storage", "billing": "usage-based", "price": "unknown; snapshot storage is usually billed per GB-month" } },
    { "id": "generic.tool.cost-bearing-name", "version": "1", "provider": "unknown (structured tool)", "category": "tool-cost", "actionForm": "tool", "decision": "approval-required", "reasonCode": "generic.tool.cost-bearing-name", "summary": "A structured tool call whose name suggests creating or scaling a paid resource.", "priority": 10, "match": { "toolNameRegex": "(?=.*(?:create|provision|launch|deploy|scale|upgrade|purchase|subscribe|enable|run|start))(?=.*(?:instance|cluster|database|bucket|volume|snapshot|backup|subscription|credit|plan|nodepool|node_pool|cache|dyno))" }, "approval": { "provider": "unknown (confirm the provider)", "resource": "resource created or scaled by a structured tool call", "billing": "unknown", "price": "unknown; the tool name suggests a cost-bearing action, so confirm the provider and resource" }, "fixtures": ["tool-create-database", "tool-read-only"] }
  ];
  function loadRules() {
    return rules;
  }
  // src/redaction/redact.ts
  var REDACTED = "[REDACTED]";
  function label(tag) {
    return `[REDACTED:${tag}]`;
  }
  var RULES = [
    // PEM private key blocks (multi-line) — mask the whole block.
    {
      name: "pem-private-key",
      pattern: /-----BEGIN (?:[A-Z0-9 ]*)PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9 ]*)PRIVATE KEY-----/g,
      replace: () => label("PRIVATE_KEY")
    },
    // Authorization / Proxy-Authorization header values (curl -H "...", raw headers).
    {
      name: "authorization-header",
      pattern: /((?:Proxy-)?Authorization"?\s*:\s*)(?:Bearer\s+|Basic\s+)?[^\s"']+/gi,
      replace: (_m, p1) => `${p1}${REDACTED}`
    },
    // Bearer tokens anywhere.
    {
      name: "bearer-token",
      pattern: /\bBearer\s+[A-Za-z0-9._~+/-]+=*/g,
      replace: () => `Bearer ${REDACTED}`
    },
    // Anthropic keys (must precede the generic sk- rule).
    {
      name: "anthropic-key",
      pattern: /\bsk-ant-[A-Za-z0-9_-]{16,}/g,
      replace: () => label("ANTHROPIC_KEY")
    },
    // OpenAI-style keys.
    {
      name: "openai-key",
      pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}/g,
      replace: () => label("OPENAI_KEY")
    },
    // Stripe keys.
    {
      name: "stripe-key",
      pattern: /\b[rsp]k_(?:live|test)_[A-Za-z0-9]{16,}/g,
      replace: () => label("STRIPE_KEY")
    },
    // AWS access key IDs.
    {
      name: "aws-access-key-id",
      pattern: /\b(?:AKIA|ASIA|AROA|AIDA|ANPA|AIPA)[0-9A-Z]{12,}\b/g,
      replace: () => label("AWS_KEY_ID")
    },
    // GitHub tokens (classic + fine-grained + OAuth/refresh).
    {
      name: "github-token",
      pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
      replace: () => label("GITHUB_TOKEN")
    },
    // GitLab personal / project access tokens.
    {
      name: "gitlab-token",
      pattern: /\b(?:glpat|gldt|glrt|glsoat)-[A-Za-z0-9_-]{20,}\b/g,
      replace: () => label("GITLAB_TOKEN")
    },
    // Slack tokens.
    {
      name: "slack-token",
      pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
      replace: () => label("SLACK_TOKEN")
    },
    // Google API keys.
    {
      name: "google-api-key",
      pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g,
      replace: () => label("GOOGLE_API_KEY")
    },
    // JWT-shaped tokens.
    {
      name: "jwt",
      pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
      replace: () => label("JWT")
    },
    // URLs carrying userinfo: scheme://user:password@host -> mask the password.
    {
      name: "url-userinfo",
      pattern: /\b([a-z][a-z0-9+.-]*:\/\/[^\s/:@"']+):([^\s@/"']+)@/gi,
      replace: (_m, p1) => `${p1}:${REDACTED}@`
    },
    // scheme://token@host (single userinfo component) -> mask the token.
    {
      name: "url-userinfo-single",
      pattern: /\b([a-z][a-z0-9+.-]*:\/\/)([^\s/:@"']+)@/gi,
      replace: (_m, p1) => `${p1}${REDACTED}@`
    },
    // Long-form CLI flags carrying a secret value: --token=xxx / --token xxx.
    {
      name: "sensitive-flag",
      pattern: /(--(?:[a-z0-9-]*(?:token|secret|password|passwd|api-key|apikey|access-key|secret-access-key|private-key|api-token|auth|credential)[a-z0-9-]*))(\s*=\s*|\s+)("(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|[\s\S]*?(?=\s+-{1,2}[a-z0-9][a-z0-9-]*(?:\s|=|$)|\s*(?:&&|\|\||[;|\n])|$))/gi,
      replace: (_m, flag, sep, value) => {
        const quote = value[0];
        const replacement = quote === '"' || quote === "'" ? `${quote}${REDACTED}${quote}` : REDACTED;
        return `${flag}${sep}${replacement}`;
      }
    },
    // key/value assignments (env, JSON, YAML, dotenv): NAME=value / "name": "value".
    {
      name: "sensitive-assignment",
      pattern: /\b([A-Za-z0-9_.-]*(?:token|secret|password|passwd|pwd|api[_-]?key|apikey|access[_-]?key|secret[_-]?access[_-]?key|private[_-]?key|credential|auth[_-]?token)[A-Za-z0-9_.-]*)("?\s*[=:]\s*)("(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|[\s\S]*?(?=\s+[A-Za-z_][A-Za-z0-9_]*=|\s+-{1,2}[a-z0-9][a-z0-9-]*(?:\s|=|$)|\s*(?:&&|\|\||[;|\n])|$))/gi,
      replace: (_m, name, sep, value) => {
        const quote = value[0];
        const replacement = quote === '"' || quote === "'" ? `${quote}${REDACTED}${quote}` : REDACTED;
        return `${name}${sep}${replacement}`;
      }
    }
  ];
  function redact(input) {
    if (input.length === 0) return input;
    let out = input;
    for (const rule of RULES) {
      rule.pattern.lastIndex = 0;
      out = out.replace(rule.pattern, rule.replace);
    }
    return out;
  }
  function redactEvidence(input, maxLength = 200) {
    const redacted = redact(input.trim());
    if (redacted.length <= maxLength) return redacted;
    return `${redacted.slice(0, maxLength - 1)}…`;
  }
  // src/core/classify.ts
  var ALLOW_SUMMARY = "No cost-bearing action matched this cost policy. This is not a general security approval.";
  var INCOMPLETE_SUMMARY = "Blocked: the proposed action could not be completely inspected in strict mode.";
  var SEVERITY = { block: 2, "approval-required": 1, allow: 0 };
  function evaluate(units, rules2) {
    const found = [];
    for (const unit of units) {
      for (const rule of rules2) {
        let result;
        if (unit.kind === "shell" && rule.actionForm === "shell") {
          result = matchShell(rule, unit.cmd);
        } else if (unit.kind === "tool" && rule.actionForm === "tool") {
          result = matchTool(rule, unit.action);
        } else if (unit.kind === "file-change" && rule.actionForm === "file-change") {
          result = matchFileChange(rule, unit.action);
        } else {
          continue;
        }
        if (result.matched) {
          found.push(result.evidence === void 0 ? { rule } : { rule, evidence: result.evidence });
        }
      }
    }
    return found.sort(
      (a, b) => SEVERITY[b.rule.decision] - SEVERITY[a.rule.decision] || b.rule.priority - a.rule.priority || a.rule.id.localeCompare(b.rule.id)
    );
  }
  function toMatches(raw) {
    const seen = new Set();
    const matches = [];
    for (const { rule, evidence } of raw) {
      if (seen.has(rule.id)) continue;
      seen.add(rule.id);
      const entry = { ruleId: rule.id, category: rule.category };
      if (evidence !== void 0) entry.redactedEvidence = redactEvidence(evidence);
      matches.push(entry);
    }
    return matches;
  }
  function toApprovals(raw) {
    const approvals = [];
    const seen = new Set();
    for (const { rule } of raw) {
      if (!rule.approval) continue;
      const approval = {
        provider: rule.approval.provider,
        resource: rule.approval.resource,
        billing: rule.approval.billing,
        price: rule.approval.price
      };
      const key = JSON.stringify(approval);
      if (seen.has(key)) continue;
      seen.add(key);
      approvals.push(approval);
    }
    return approvals;
  }
  function inspect(request, options = {}) {
    const rules2 = options.rules ?? loadRules();
    const normalized = normalize(request.action);
    const inspection = { complete: normalized.complete, issues: normalized.issues };
    const raw = evaluate(normalized.units, rules2);
    const blocks = raw.filter((m) => m.rule.decision === "block");
    const approvals = raw.filter((m) => m.rule.decision === "approval-required");
    if (blocks.length > 0) {
      const primary = blocks[0].rule;
      return {
        version: "1",
        decision: "block",
        reasonCode: primary.reasonCode,
        summary: primary.summary,
        inspection,
        matches: toMatches(blocks)
      };
    }
    if (options.strict && !normalized.complete) {
      return {
        version: "1",
        decision: "block",
        reasonCode: "inspection.incomplete",
        summary: INCOMPLETE_SUMMARY,
        inspection,
        matches: toMatches(approvals)
      };
    }
    if (approvals.length > 0) {
      const primary = approvals[0].rule;
      const distinctApprovals = toApprovals(approvals);
      const decision = {
        version: "1",
        decision: "approval-required",
        reasonCode: primary.reasonCode,
        summary: primary.summary,
        inspection,
        approvals: distinctApprovals,
        matches: toMatches(approvals)
      };
      if (distinctApprovals[0]) decision.approval = distinctApprovals[0];
      return decision;
    }
    return {
      version: "1",
      decision: "allow",
      reasonCode: "cost.no-match",
      summary: ALLOW_SUMMARY,
      inspection,
      matches: []
    };
  }
  // src/format/output.ts
  var BILLING_PHRASE = {
    "one-time": "one-time",
    recurring: "recurring",
    "usage-based": "usage-based",
    mixed: "recurring and usage-based",
    unknown: "unknown"
  };
  function buildApprovalMessage(approval) {
    return [
      "Cost confirmation required:",
      `Provider: ${approval.provider}`,
      `Resource: ${approval.resource}`,
      `Billing: ${BILLING_PHRASE[approval.billing]}`,
      `Price: ${approval.price}`
    ].join("\n");
  }
  function buildApprovalMessages(approvals) {
    return approvals.map(buildApprovalMessage).join("\n\n");
  }
  function decisionApprovals(decision) {
    if (decision.approvals && decision.approvals.length > 0) return decision.approvals;
    return decision.approval ? [decision.approval] : [];
  }
  function formatHuman(decision) {
    const label2 = decision.decision === "allow" ? "ALLOW" : decision.decision === "approval-required" ? "APPROVAL REQUIRED" : "BLOCKED";
    const lines = ["Agent Cost Guard", `Decision: ${label2}`, "", "Reason:"];
    const approvals = decisionApprovals(decision);
    if (decision.decision === "approval-required" && approvals.length > 0) {
      lines.push(buildApprovalMessages(approvals));
    } else {
      lines.push(decision.summary);
    }
    lines.push("", `Reason code: ${decision.reasonCode}`);
    if (!decision.inspection.complete) {
      lines.push("Inspection: INCOMPLETE");
      for (const issue2 of decision.inspection.issues) {
        lines.push(`  - ${issue2.code}: ${issue2.message}`);
      }
    }
    if (decision.matches.length > 0) {
      lines.push("Matched rules:");
      for (const match of decision.matches) {
        const evidence = match.redactedEvidence ? ` (${match.redactedEvidence})` : "";
        lines.push(`  - ${match.ruleId}${evidence}`);
      }
    }
    return lines.join("\n");
  }
  var version = "0.1.2";
  const AgentCostGuard = {
    buildApprovalMessage,
    formatHuman,
    inspect,
    loadRules,
    parseShell,
    version
  };
  if (typeof window !== "undefined") window.AgentCostGuard = AgentCostGuard;
  if (typeof module !== "undefined") module.exports = AgentCostGuard;
})();
