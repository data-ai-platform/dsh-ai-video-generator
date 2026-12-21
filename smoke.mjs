import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { makeDomeryApi } from "./src/api.ts";
import { start, inspectRun } from "./src/video.ts";
import { base, settings } from "./src/config.ts";
if (process.env.DOMERY_ENV !== "production")
  throw Error("Set DOMERY_ENV=production to access your Domery account");
const tokenFile = process.env.DOMERY_PROD_TOKEN_FILE ?? settings.tokenFile;
const api = makeDomeryApi({
  apiUrl: base + "/external/abi_shakespeare/openapi/open/skills",
  token: fs.readFileSync(tokenFile, "utf8").trim(),
  timeoutMs: 30000,
});
const label = process.argv[3] || "run";
if (!/^[a-zA-Z0-9_-]+$/.test(label)) throw Error("Invalid run name");
const file = ".local/" + "production-" + label + ".json";
fs.mkdirSync(".local", { recursive: true, mode: 0o700 });
try {
  if (process.argv[2] === "start") {
    const lock = fs.openSync(file, "wx", 0o600);
    const run = await start(
      api,
      "用 Motion Stage 和 HyperFrames 原生渲染 4 秒 16:9 原创动效短片，深蓝背景，青色声波，片尾英文 ECHO，带 ambient 配乐，30fps，1 worker，draft。保留可编辑工程。",
      { skillId: process.env.MOLA_SKILL_ID },
    );
    fs.writeFileSync(lock, JSON.stringify(run));
    fs.closeSync(lock);
  }
  const run = JSON.parse(fs.readFileSync(file));
  for (let i = 0; i < 180; i++) {
    const result = await inspectRun(api, run, base);
    console.log(result.state);
    if (result.state !== "pending" || process.argv[2] === "status") {
      if (result.state !== "located") process.exitCode = 2;
      break;
    }
    if (i === 179) throw Error("Timed out");
    await sleep(10000);
  }
} catch (e) {
  console.error(e.kind ?? e.name, e.httpStatus, e.traceId);
  process.exitCode = 1;
}
