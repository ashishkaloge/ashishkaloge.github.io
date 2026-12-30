import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { section } from "./section.mjs";

const require = createRequire(import.meta.url);
const { ADDRESS, FIELDS, HOISTED, LONGEST, afloat, askFor, filled, fit, hoist, mailFor, mailLink, orderOf, paints, ROW, site, stand } = require("../_landing/js/figures/bridge.js");

const near = (path) => fileURLToPath(new URL(path, import.meta.url));
const read = (path) => readFileSync(near(path), "utf8");
globalThis.window = { Site: { data: {} } };
require("../_landing/js/data/bridge.js");
const facts = { ...window.Site.data.bridge, lean: 0.017 };
delete globalThis.window;

const nothing = { name: "", topic: "", message: "" };
const close = (actual, expected, message, within = 1e-6) => assert.ok(Math.abs(actual - expected) < within, `${message} should be ${expected} but is ${actual}`);

describe("the email", () => {
  // Take the link apart the way a mail app does. Plus signs stay as they are.
  const open = (link) => {
    const [, address, , subject = "", , body = ""] = link.match(/^mailto:([^?]+)(\?subject=([^&]*))?([?&]body=([^&]*))?$/).map((x) => x ?? undefined);
    return { address, subject: decodeURIComponent(subject), body: decodeURIComponent(body) };
  };

  test("a plain message arrives as it was written", () => {
    assert.deepEqual(open(mailLink({ name: "Priya Nair", topic: "A map", message: "I liked the map of Mumbai." })), {
      address: ADDRESS, subject: "A map, from Priya Nair", body: "I liked the map of Mumbai.",
    });
  });

  test("quotes, ampersands and other signs with a meaning survive", () => {
    const message = "He said \"5 + 5 = 100% & more\"? It's #1 <b>now</b>; see a/b?c=d&e=f \\ `x`";
    const link = mailLink({ name: "Tom & \"Jerry\" O'Neil", topic: "Hello", message });
    assert.deepEqual(open(link), { address: ADDRESS, subject: "Hello, from Tom & \"Jerry\" O'Neil", body: message });
    assert.match(link, /^mailto:[\w.@]+\?subject=[^\s"&#+<>]*&body=[^\s"&#+<>]*$/, "nothing is left raw");
  });

  test("line ends become the ones that mail uses", () => {
    const link = mailLink({ name: "A", topic: "Hello", message: "one\ntwo\r\nthree\rfour\n\nfive\n" });
    assert.equal(open(link).body, "one\r\ntwo\r\nthree\r\nfour\r\n\r\nfive");
    assert.ok(link.endsWith("four%0D%0A%0D%0Afive"));
    // A line end in the name must not be able to add a header.
    assert.equal(open(mailLink({ name: " A\r\nBcc: b@example.com ", topic: "Hello", message: "one two" })).subject, "Hello, from A Bcc: b@example.com");
  });

  test("Indian scripts and emoji survive", () => {
    const words = {
      Marathi: "नमस्कार, पूल छान आहे", Tamil: "வணக்கம், பாலம் நன்று", Bengali: "নমস্কার, সেতু", Telugu: "నమస్కారం, వంతెన",
      Kannada: "ನಮಸ್ಕಾರ, ಸೇತುವೆ", Malayalam: "നമസ്കാരം, പാലം", Gujarati: "નમસ્તે, પુલ", Punjabi: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਪੁਲ", Odia: "ନମସ୍କାର, ପୋଲ", Urdu: "سلام، پل", emoji: "👷🏽‍♀️🌉",
    };
    for (const [language, text] of Object.entries(words)) {
      const { subject, body } = open(mailLink({ name: text, topic: "Hello", message: text }));
      assert.equal(subject, `Hello, from ${text}`, language);
      assert.equal(body, text, language);
    }
  });

  test("half an emoji does not break the link", () => {
    assert.equal(open(mailLink({ name: "A", topic: "Hello", message: "cut \ud83d off" })).body, "cut \ufffd off");
  });

  test("the button also works when fields are empty", () => {
    assert.equal(mailLink(nothing), `mailto:${ADDRESS}`);
    assert.equal(mailLink({}), `mailto:${ADDRESS}`);
    assert.equal(mailLink({ ...nothing, name: "  " }), `mailto:${ADDRESS}`);
    assert.equal(mailLink({ ...nothing, topic: "Velator" }), `mailto:${ADDRESS}?subject=Velator`);
    assert.equal(mailLink({ ...nothing, message: "Hi" }), `mailto:${ADDRESS}?body=Hi`);
    assert.equal(open(mailLink({ ...nothing, name: "Priya" })).subject, "Hello, from Priya");
  });

  test("a very long message arrives whole, and only Windows gets it by copy and paste", () => {
    const values = { name: "Priya", topic: "Velator", message: "A bridge & a map, é ñ अ. ".repeat(400).trim() };
    const { link, copied } = mailFor(values, false);
    assert.equal(copied, false);
    assert.equal(open(link).body, values.message);
    assert.deepEqual(mailFor(values, true), { link: `mailto:${ADDRESS}?subject=Velator%2C%20from%20Priya`, copied: true });
    const short = { ...values, message: "Hello" };
    assert.deepEqual(mailFor(short, true), { link: mailLink(short), copied: false });
    assert.ok(mailFor(short, true).link.length < LONGEST);
  });

  test("the page asks kindly for what is missing", () => {
    assert.equal(askFor(["name"]), "Your name is still missing. Please add it, or press the button again to write without it.");
    assert.equal(askFor(["name", "message"]), "Your name and your message are still missing. Please add them, or press the button again to write without them.");
    assert.match(askFor(FIELDS), /^Your name, your topic and your message are still missing\./);
  });
});

describe("the three pieces", () => {
  test("a field with only spaces is empty", () => {
    for (const text of ["", " ", "\n \t"]) assert.equal(filled(text), false);
    for (const text of ["O", "आशिष", " a "]) assert.equal(filled(text), true);
  });

  test("the pieces go up in the order in which the fields are filled", () => {
    let order = orderOf([], { ...nothing, message: "Hi" });
    assert.deepEqual(order, ["message"]);
    order = orderOf(order, { ...nothing, message: "Hi", topic: "A map" });
    assert.deepEqual(order, ["message", "topic"]);
    order = orderOf(order, { name: "Priya", topic: "A map", message: "Hi" });
    assert.deepEqual(order, ["message", "topic", "name"]);
    assert.deepEqual(orderOf(order, { name: "Priya", topic: "", message: "Hi" }), ["message", "name"], "an empty field takes its piece out");
  });

  test("a browser that fills everything at once gives the natural order", () => {
    assert.deepEqual(orderOf([], { name: "Priya", topic: "Velator", message: "Hi" }), FIELDS);
  });

  test("every piece always carries a word, and each word is there once", () => {
    assert.deepEqual(paints([], nothing).map(({ text }) => text), ["Name", "Topic", "Message"]);
    const values = { name: " Priya  Nair ", topic: "An open source tool", message: "Hello there" };
    assert.deepEqual(paints(["topic", "name"], values), [{ key: "topic", text: "Open source" }, { key: "name", text: "Priya Nair" }, { key: "message", text: "Message" }]);
    for (const order of [[], ["message"], ["message", "name"], ["topic", "message", "name"]]) {
      assert.deepEqual(paints(order, values).map(({ key }) => key).sort(), [...FIELDS].sort());
    }
  });
});

describe("the paint on the pieces", () => {
  const wide = (text) => [...text].length;

  test("a short name has the full size and a longer one gets smaller", () => {
    assert.deepEqual(fit("Asha", 12, wide), { text: "Asha", size: 1 });
    assert.deepEqual(fit("Meera Joshi Rao", 12, wide), { text: "Meera Joshi Rao", size: 0.8 });
  });

  test("a long name ends with a whole word and without a loose sign", () => {
    assert.equal(fit("Dr. Lakshmi Narayan Krishnamurthy", 12, wide).text, "Dr. Lakshmi");
    assert.equal(fit("Rao & Krishnamurthy", 5, wide).text, "Rao");
    assert.equal(fit("Meera, Asha and Lata", 5, wide).text, "Meera");
  });

  test("one long word is cut with three dots, and nothing gets too small or too long", () => {
    const { text, size } = fit("Venkatanarasimharajuvaripeta", 12, wide);
    assert.match(text, /^Venkatanara\w*…$/);
    for (const long of [text, "नमस्कारनमस्कारनमस्कारनमस्कार", "👷🏽‍♀️".repeat(12)]) {
      const made = fit(long, 12, wide);
      assert.ok(made.size >= 0.68 && made.size <= 1, `${long} has the size ${made.size}`);
      assert.ok(wide(made.text) * made.size <= 12.0001, `${long} has room`);
    }
    assert.ok(size >= 0.68);
  });

  test("a letter of several signs is never cut in its middle", () => {
    assert.equal(fit("👷🏽‍♀️👷🏽‍♀️👷🏽‍♀️👷🏽‍♀️", 8, wide).text, "👷🏽‍♀️👷🏽‍♀️…");
  });

  test("the capitals stand in the middle of the side, with a g or without", () => {
    assert.deepEqual(stand({ up: 70, down: 0, capital: 70 }, 160), { less: 1, under: 35 });
    assert.deepEqual(stand({ up: 70, down: 24, capital: 70 }, 160), { less: 1, under: 35 });
  });

  test("letters that reach far up or down stay whole and on the side", () => {
    assert.deepEqual(stand({ up: 70, down: 50, capital: 70 }, 160), { less: 1, under: 30 }, "a deep one moves up");
    assert.deepEqual(stand({ up: 130, down: 0, capital: 70 }, 160), { less: 1, under: 50 }, "a high one moves down");
    for (const ink of [{ up: 70, down: 25 }, { up: 105, down: 25 }, { up: 95, down: 80 }, { up: 400, down: 300 }, { up: 0, down: 0 }]) {
      const { less, under } = stand({ ...ink, capital: 70 }, 160);
      assert.ok(less > 0 && less <= 1 && under - ink.up * less >= -80.001 && under + ink.down * less <= 80.001, `${JSON.stringify(ink)} is on the side`);
    }
  });

  test("the words of two pieces never touch on their sheet", () => {
    // The picture reads the sheet down to a sixteenth of its size.
    const strip = ((ROW.tall - ROW.side) / 2) * ROW.fine;
    assert.ok(strip >= 2 * 16, `${strip} empty pixels at each side`);
    assert.equal((ROW.tall * ROW.fine) % 16, 0, "a row ends with a whole pixel at each size");
    assert.equal((ROW.long * ROW.fine) % 16, 0);
  });
});

describe("the building site", () => {
  const moments = Array.from({ length: 301 }, (_, i) => i / 100);

  test("a crane starts at 0, ends at 1, never goes back and arrives slowly", () => {
    assert.equal(hoist(0), 0);
    assert.equal(hoist(1), 1);
    for (let t = 0; t < 1; t += 0.01) assert.ok(hoist(t + 0.01) > hoist(t));
    assert.ok(hoist(0.05) < 0.02, "it starts softly");
    assert.ok(1 - hoist(0.9) < 0.02, "it slows down before it arrives");
  });

  test("the left piece goes up first, then the right one and the middle one last", () => {
    for (const count of [0, 1, 2, 3]) {
      const { pieces } = site(count, facts);
      pieces.forEach(({ x, z }, i) => {
        close(z, i < count ? facts.deck : facts.low + facts.float * count, `height of piece ${i} after ${count}`, 0.25);
        close(x, i < count ? facts.seat[i] : facts.rest[i], `place of piece ${i} after ${count}`);
      });
    }
    assert.deepEqual([...facts.seat].sort((a, b) => a - b), [facts.seat[0], facts.seat[2], facts.seat[1]]);
  });

  test("the three pieces fill the gap without a hole", () => {
    const { pieces } = site(3, facts);
    const ends = pieces.flatMap(({ x }) => [x - 6, x + 6]).sort((a, b) => a - b);
    assert.deepEqual(ends, [-facts.tip, -6, -6, 6, 6, facts.tip]);
  });

  test("nothing jumps, whatever moment it is", () => {
    for (let i = 1; i < moments.length; i++) {
      const [a, b] = [site(moments[i - 1], facts), site(moments[i], facts)];
      a.pieces.forEach((piece, k) => {
        assert.ok(Math.abs(piece.z - b.pieces[k].z) < 1.2, `piece ${k} jumps at ${moments[i]}`);
        assert.ok(Math.abs(piece.x - b.pieces[k].x) < 0.2);
      });
      a.hooks.forEach((hook, k) => {
        assert.ok(Math.abs(hook.z - b.hooks[k].z) < 4, `hook ${k} jumps at ${moments[i]}`);
        assert.ok(Math.abs(hook.x - b.hooks[k].x) < 0.9);
        assert.ok(Math.abs(hook.top - b.hooks[k].top) < 0.9);
      });
    }
  });

  test("a piece in the air hangs on two hooks", () => {
    for (const [i, step] of [[0, 0.3], [1, 1.3], [2, 2.3]]) {
      const { pieces, hooks } = site(step, facts);
      const { x, z } = pieces[i];
      assert.ok(z > facts.low + 1 && z < facts.deck - 1, `piece ${i} is in the air`);
      const holding = hooks.filter((hook) => Math.abs(hook.z - z) < 1e-6);
      assert.equal(holding.length, 2);
      close(holding.reduce((sum, hook) => sum + hook.x, 0) / 2, x, "the middle between the hooks", 0.2);
    }
  });

  test("the train may only go when the last piece is in", () => {
    for (const work of moments) assert.equal(site(work, facts).closed, work === 3, `at ${work}`);
    close(site(2 + HOISTED, facts).joined, 0, "the finished middle when the last piece arrives");
    assert.equal(site(2.7, facts).joined, 1);
  });

  test("the frames roll out over their pieces and are home again before the train goes", () => {
    const rolls = (work) => site(work, facts).rolls.map((metres) => Math.round(metres * 1000) / 1000 + 0);
    assert.deepEqual(rolls(0), [0, 0]);
    assert.deepEqual(rolls(1), [facts.roll, 0]);
    assert.deepEqual(rolls(2), [facts.roll, facts.roll]);
    assert.deepEqual(rolls(3), [0, 0]);
    assert.equal(site(3, facts).wire, 1, "the wire over the track is closed too");
  });

  test("a joint closes when its piece arrives and stays closed", () => {
    const seams = (work) => site(work, facts).seams.map((x) => Math.round(x * 1000) / 1000);
    assert.deepEqual(seams(0.5), [0, 0]);
    assert.deepEqual(seams(HOISTED), [1, 0]);
    assert.deepEqual(seams(1.5), [1, 0]);
    assert.deepEqual(seams(1 + HOISTED), [1, 1]);
    assert.deepEqual(seams(3), [1, 1]);
  });

  test("the barge comes up for every piece and leans only while one side is empty", () => {
    [0, 1, 2, 3].forEach((count) => {
      const { deck, tilt } = afloat(count, facts);
      close(deck, facts.float * count, `the barge after ${count}`);
      close(tilt, count === 1 ? facts.lean : 0, `the lean after ${count}`);
    });
  });
});

describe("the page", () => {
  // The section stands on the contact page. Before it is built in, it lies beside the site.
  const page = section("contact/index.html", "write");
  const style = read("../_landing/styles/bridge.css");
  const script = read("../_landing/js/figures/bridge.js");

  test("the form has the fields that the script reads", () => {
    for (const name of ["name", "subject", "body"]) assert.match(page, new RegExp(`<(input|select|textarea)[^>]* name="${name}"`));
    for (const id of ["write-name", "write-topic", "write-message"]) assert.ok(page.includes(`<label for="${id}"`) && page.includes(` id="${id}"`), id);
    assert.equal([...page.matchAll(/data-bridge-piece aria-hidden="true"/g)].length, 3);
    assert.deepEqual([...page.matchAll(/data-bridge-note="(\w+)"/g)].map(([, note]) => note), ["before", "missing", "long", "after", "empty"]);
    for (const mark of ["data-bridge-copy", "data-bridge-news", "data-bridge-next", "data-bridge-back"]) assert.equal(page.split(mark).length, 2, mark);
  });

  test("the topics keep their values", () => {
    const options = [...page.matchAll(/<option value="([^"]*)">([^<]*)</g)].map(([, value, label]) => [value, label]);
    assert.deepEqual(options, [["", "Pick one"], ["Velator", "Velator"], ["An open source tool", "An open source tool"], ["A map", "A map"], ["Working together", "Work with me"], ["Hello", "Something else"]]);
  });

  test("without JavaScript the address is a mail link and the form still writes an email", () => {
    assert.ok(page.includes(`href="mailto:${ADDRESS}">${ADDRESS}</a>`));
    assert.match(page, new RegExp(`<form[^>]* action="mailto:${ADDRESS}" method="get"`));
  });

  test("the still picture and the live one show the same part", () => {
    const still = [...style.matchAll(/--focus: (\d+)% (\d+)%/g)].map(([, x, y]) => [x / 100, y / 100]);
    const live = [...script.matchAll(/view\("\w+", .*?, \[([\d.]+), ([\d.]+)\]\)/g)].map(([, x, y]) => [Number(x), Number(y)]);
    assert.equal(still.length, 2);
    assert.deepEqual(still, live);
  });

  // The style holds the height of the frames over the lower edge of the picture, in
  // hundredths of the width. A low window loses 8 percent of what has no room from
  // the water, so the frames stand lower there.
  test("the words leave the room for the lifting frames free", () => {
    const [wide, tall] = [...style.matchAll(/--frames: calc\(([\d.]+)vw/g)].map(([, share]) => Number(share));
    const top = Math.min(facts.parts.left[5], facts.parts.right[5]);
    const over = ([, y, width, height]) => ((y + height - top) / width) * 100;
    assert.ok(wide >= (over([0, 0, ...facts.size]) - 0.08 * 50) / 0.92, `${wide}`);
    assert.ok(tall >= over(facts.tall), `${tall}`);
  });

  // Width and height stand at the start of a WebP file with transparency.
  const sizeOf = (file) => {
    const data = readFileSync(near(`../_landing/assets/bridge/${file}.webp`));
    if (data.toString("latin1", 12, 16) === "VP8X") return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
    return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
  };

  test("every picture is there and fits to the numbers of the script", () => {
    for (const [, file] of page.matchAll(/(?:src|srcset)="\.\.\/([^"]+)"/g)) assert.ok(existsSync(near(`../${file}`)), file);
    const full = { wide: facts.size, tall: facts.tall.slice(2), parts: facts.sheet };
    for (const [name, size] of Object.entries(full)) {
      for (const light of ["day", "night"]) {
        assert.deepEqual(sizeOf(`${name}-${light}`), size, `${name}-${light}`);
        assert.deepEqual(sizeOf(`${name}-${light}-half`), size.map((x) => x / 2), `${name}-${light}-half`);
      }
    }
    assert.ok(existsSync(near("../_landing/assets/bridge/map.webp")));
    for (const [name, [x, y, width, height]] of Object.entries(facts.parts)) assert.ok(x + width <= facts.sheet[0] && y + height <= facts.sheet[1], name);
  });
});
