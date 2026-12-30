import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
const require = createRequire(new URL("../package.json", import.meta.url));
const React = require("react"),
  { renderToStaticMarkup } = require("react-dom/server");
const slots = [];
let mod;
const context = {
  window: {
    __ModuleLoader__: { load: ({ factory }) => (mod = factory(require)) },
  },
  console,
  URL,
  AbortSignal,
  setTimeout,
  clearTimeout,
  document: { hidden: false },
};
const file = "lib/client.js";
runInNewContext(readFileSync(file, "utf8"), context);
mod.apply({
  effect() {},
  slots: { inject: (k, fn) => fn(), register: (o, v) => slots.push([o, v]) },
});
const Tail = slots.find(([o]) => o.name === "conversation.chat.turnTail")[1];
for (const [title, lang] of [
  ["请帮我做一段产品视频", "zh"],
  ["Create a short demo", "en"],
  ["紹介動画を作成してください", "ja"],
  ["제품 소개 영상을 만들어 주세요", "ko"],
  ["Crée une vidéo pour ce produit", "fr"],
]) {
  for (const state of ["pending", "failed", "stopped", "login", "located"]) {
    const html = renderToStaticMarkup(
      React.createElement(Tail, {
        turn: { turn: 1 },
        useChat: () =>
          JSON.stringify([{ state, title, id: "sample", mid: "sample2" }]),
        t: () => "en",
      }),
    );
    assert.ok(
      html.includes(
        'aria-label="' +
          require("@data-ai-platform/dsh-plugin-sdk/controls")[lang][5] +
          '"',
      ),
      lang,
    );
    assert.ok(
      html.includes(
        lang === "zh"
          ? require("./locale/zh.json").messages.pluginTitle
          : "AI Video Generator",
      ),
    );
    assert.ok(!html.includes("undefined"));
  }
  console.log(lang, "5 states rendered");
}
