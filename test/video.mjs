import test from "node:test";
import assert from "node:assert/strict";
import { requestVideo, start, inspectRun } from "../src/video.ts";
const run = { id: "1", mid: "2" },
  base = "https://domery.example";
test("new sends only content with the official tag", () => {
  const p = requestVideo("brief");
  assert.deepEqual(Object.keys(p), ["content"]);
  assert.ok(
    p.content.startsWith(
      '/skill/{{{"skillId":"ed2fc23c-4529-4998-883f-881e700945c1","name":"mola-video"}}}',
    ),
  );
  assert.ok(p.content.endsWith("\nbrief"));
});
test("new returns ids", async () =>
  assert.deepEqual(
    await start(
      {
        newConversation: async () => ({
          data: { conversation_id: "1", message_id: "2" },
        }),
      },
      "brief",
    ),
    run,
  ));
const api = (content, paths = []) => ({
  listMessages: async () => ({
    data: [
      { message_id: "0", status: 0, content: "old.mp4" },
      { message_id: "2", status: content ? 0 : 1, content },
    ],
  }),
  workspaceFiles: async () => ({
    data: paths.map((name) => ({
      name,
      fileUrl: "https://example.org/?secret",
    })),
  }),
});
test("ignore stale answer", async () =>
  assert.equal((await inspectRun(api(), run, base)).state, "pending"));
test("missing skill", async () =>
  assert.equal(
    (await inspectRun(api("missing skill"), run, base)).state,
    "no-video-reported",
  ));
test("matched file and no signed URL in result", async () => {
  const res = await inspectRun(
    api("new.mp4", ["new.mp4", "old.mp4"]),
    run,
    base,
  );
  assert.equal(res.state, "located");
  assert.ok(!JSON.stringify(res).includes("secret"));
});
test("ambiguous file", async () =>
  assert.equal(
    (await inspectRun(api("new.mp4", ["new.mp4", "new.mp4"]), run, base)).state,
    "unresolved",
  ));
test("do not match older suffix", async () =>
  assert.equal(
    (await inspectRun(api("new.mp4", ["ew.mp4"]), run, base)).state,
    "unresolved",
  ));
test("detect failure behind empty summary", async () => {
  const stub = {
    listMessages: async (id, summary = true) => ({
      data: [{ message_id: "2", status: summary ? -1 : 5 }],
    }),
  };
  assert.equal((await inspectRun(stub, run, base)).state, "failed");
});
import { fetchMp4 } from "../src/preview.ts";
import { handlers } from "../src/service.ts";
import { makeDomeryApi } from "../src/api.ts";
test("final path selects v2 not old draft or preview", async () => {
  const stub = api(
    "v1/video.mp4\nFINAL_VIDEO=v2/video.mp4\nv2/mola-preview.mp4",
  );
  stub.workspaceFiles = async () => ({
    data: ["v1", "v2"].map((name) => ({
      name,
      type: "folder",
      children: ["video.mp4", "project.zip", "mola-preview.mp4"].map(
        (name) => ({ name, fileUrl: "[redacted]" }),
      ),
    })),
  });
  const r = await inspectRun(stub, run, base);
  assert.equal(r.path, "v2/video.mp4");
  assert.ok(r.project);
});
test("no third party requests or binary oversize", async () => {
  let count = 0;
  const fake = async () => {
    count++;
    return new Response("1234ftypXX");
  };
  await assert.rejects(fetchMp4("https://evil.example/file", 200, fake));
  assert.equal(count, 0);
  await assert.rejects(fetchMp4("https://axirow.ai/file", 9, fake));
});
test("invalid ids fail before fetching any video", async () => {
  const f = handlers({});
  const req = new Request("http://localhost", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "preview", id: "../file", mid: "1" }),
  });
  assert.equal((await f(req)).status, 400);
});
test("new protocol verified at network boundary", async () => {
  const client = makeDomeryApi(
    { apiUrl: "https://axirow.ai", token: "mock", timeoutMs: 500 },
    async (url, init) => {
      assert.equal(init.redirect, "error");
      const p = JSON.parse(init.body);
      assert.deepEqual(p, { action: "new", params: requestVideo("test") });
      return Response.json({ data: { conversation_id: "1", message_id: "2" } });
    },
  );
  assert.deepEqual(await start(client, "test"), run);
});
test("ended empty summary does not keep polling forever", async () => {
  const stub = {
    listMessages: async (id, summary = true) => ({
      data: [{ message_id: "2", status: summary ? -1 : 0 }],
    }),
  };
  assert.equal((await inspectRun(stub, run, base)).state, "unresolved");
});
import { stageFor } from "../src/video.ts";
test("Chinese brief preserved with localized delivery", () => {
  const brief = "制作 6 秒 NOVA 品牌片。\n不要字幕，保持静音。";
  const r = requestVideo(brief);
  assert.ok(r.content.endsWith(brief));
  assert.match(r.content, /用中文简短说明/);
  assert.match(r.content, /FINAL_VIDEO=/);
});
test("workspace hints distinguish preparation from output", () => {
  assert.equal(stageFor(["source.mp4"]), "submitted");
  assert.equal(stageFor(["proj/board.json"]), "composing");
  assert.equal(stageFor(["v1/video.mp4", "v1/manifest.json"]), "review");
  assert.equal(stageFor(["v1/video.mp4", "v1/project.zip"]), "packaging");
});
test("older files never mark a new revision as ready", async () => {
  const r = await inspectRun(
    api("", ["video.mp4", "domery-preview.mp4"]),
    run,
    base,
  );
  assert.equal(r.state, "pending");
  assert.equal(r.stage, "submitted");
});
test("model failures use a safe reason without server details", async () => {
  const a = {
    listMessages: async (id, summary = true) => ({
      data: [
        {
          message_id: "2",
          status: summary ? -1 : 5,
          content: [{ type: "error", _error_detail: "模型不存在 secret" }],
        },
      ],
    }),
  };
  const result = await inspectRun(a, run, base);
  assert.equal(result.reason, "modelUnavailable");
  assert.ok(!JSON.stringify(result).includes("secret"));
});
test("specs match only the selected cut and are optional", async () => {
  const a = api("FINAL_VIDEO=v2/video.mp4", [
    "v1/manifest.json",
    "v2/manifest.json",
    "v2/video.mp4",
    "v2/domery-preview.mp4",
  ]);
  const r = await inspectRun(a, run, base, async () => ({ seconds: 6 }));
  assert.equal(r.info.seconds, 6);
  assert.equal(
    (
      await inspectRun(a, run, base, async () => {
        throw Error();
      })
    ).state,
    "located",
  );
});
test("workspace hints remain optional while generation is in progress", async () => {
  const a = {
    listMessages: async () => ({
      data: [{ message_type: "user" }, { message_id: "2", status: 1 }],
    }),
    workspaceFiles: async () => {
      throw Error();
    },
  };
  assert.equal((await inspectRun(a, run, base)).state, "pending");
});

test("API failures do not echo upstream response bodies", async () => {
  for (const response of [
    new Response("sensitive", { status: 403 }),
    new Response("sensitive"),
    Response.json({ code: 1, message: "sensitive" }),
  ]) {
    const client = makeDomeryApi(
      { apiUrl: base, token: "mock", timeoutMs: 500 },
      async () => response,
    );
    await assert.rejects(
      client.listMessages("1"),
      (e) => !!e.kind && !e.message.includes("sensitive"),
    );
  }
});
test("preview disallows redirects, unexpected ports, credentials and invalid MP4 data", async () => {
  let calls = 0;
  const fake = async (_, opts) => {
    calls++;
    assert.equal(opts.redirect, "error");
    return new Response("not a video");
  };
  for (const url of [
    "http://axirow.ai/a",
    "https://axirow.ai:8443/a",
    "https://name@axirow.ai/a",
    "https://axirow.ai.example/a",
  ]) {
    await assert.rejects(fetchMp4(url, 100, fake), /origin/);
  }
  assert.equal(calls, 0);
  await assert.rejects(
    fetchMp4("https://axirow.ai/a", 100, fake),
    /Invalid MP4/,
  );
  assert.equal(calls, 1);
});
test("account route never returns a stored token and rejects non-JSON requests", async () => {
  const handle = handlers({
    status: async () => ({ signedIn: false, status: "none" }),
  });
  const req = new Request("http://localhost", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "account" }),
  });
  const res = await handle(req);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), { signedIn: false, status: "none" });
  assert.equal((await handle(new Request("http://localhost"))).status, 415);
});

test("cloud instructions preserve the user's brand without adding a provider name", () => {
  for (const brief of ["Make an ad for NOVA", "给 NOVA 做一支宣传片"]) {
    const { content } = requestVideo(brief);
    assert.ok(content.endsWith(brief));
    assert.doesNotMatch(
      content.replaceAll("domery-preview.mp4", ""),
      /domm?ery/i,
    );
  }
});
test("plugin surfaces use independent names outside the account disclosure", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const language of ["zh", "en"]) {
    const { meta, messages } = JSON.parse(
      await readFile(
        new URL("../locale/" + language + ".json", import.meta.url),
        "utf8",
      ),
    );
    const { accountHint, ...display } = messages;
    assert.equal(meta.title, display.pluginTitle);
    assert.match(accountHint, /Axirow/);
    assert.doesNotMatch(JSON.stringify([meta, display]), /domm?ery|mola/i);
  }
});

import { completeExport } from "../src/preview.ts";
const isolated = (paths, turns = [], status = 5) => ({
  ...api("", paths),
  listMessages: async (_, summary = true) => ({
    data: [
      ...turns,
      { message_type: "user" },
      {
        message_type: "system",
        message_id: "2",
        status: summary ? -1 : status,
      },
    ],
  }),
});
const bundle = ["v1/video.mp4", "v1/manifest.json", "v1/domery-preview.mp4"];
const specs = async () => ({ width: 1920, height: 1080, seconds: 8 });
const validExport = async () => {};
test("recover one verified export following a failed final response", async () => {
  const a = isolated(bundle);
  const r = await inspectRun(a, run, base, specs, validExport);
  assert.equal(r.state, "located");
  assert.equal(r.recovered, true);
  assert.equal(r.path, bundle[0]);
  assert.ok(!JSON.stringify(r).includes("secret"));
  await assert.rejects(
    inspectRun(a, run, base, specs, async () => {
      throw Error("truncated");
    }),
    /truncated/,
  );
});
test("never recover another turn, an incomplete project, a stop or ambiguous exports", async () => {
  for (const a of [
    isolated(bundle, [{ message_type: "user" }]),
    isolated(bundle, [], 2),
    isolated(bundle, [], 3),
    isolated(bundle, [], 1),
    isolated(bundle.slice(1)),
    isolated([bundle[0], "v2/manifest.json"]),
    isolated([...bundle, "v2/video.mp4"]),
    isolated([]),
  ]) {
    assert.notEqual(
      (await inspectRun(a, run, base, specs, validExport)).state,
      "located",
    );
  }
  assert.notEqual(
    (
      await inspectRun(
        isolated(bundle),
        run,
        base,
        async () => undefined,
        validExport,
      )
    ).state,
    "located",
  );
});
test("incomplete MP4 exports cannot be recovered", () => {
  const atom = (name) =>
    Buffer.concat([
      Buffer.from([0, 0, 0, 9]),
      Buffer.from(name),
      Buffer.from([1]),
    ]);
  const good = Buffer.concat(["ftyp", "moov", "mdat"].map(atom));
  assert.ok(completeExport(good));
  for (const broken of [
    good.subarray(0, -1),
    good.subarray(0, 9),
    atom("mdat"),
    Buffer.alloc(10),
  ])
    assert.ok(!completeExport(broken));
});
