// Read-only probe. Never log user IDs, file paths, signed URLs or access tokens.
import { client, valid } from "../src/service.ts";
import { inspectRun } from "../src/video.ts";
import { normalizeWorkspaceFiles } from "../src/fragment.ts";
import { base } from "../src/config.ts";
import { fetchMp4 } from "../src/preview.ts";

async function check() {
  const id = process.env.DOMERY_CONVERSATION_ID;
  const mid = process.env.DOMERY_MESSAGE_ID;
  if (!valid(id) || !valid(mid)) {
    console.error(
      "Set DOMERY_CONVERSATION_ID and DOMERY_MESSAGE_ID for an existing video.",
    );
    return false;
  }
  const api = await client();
  const run = await inspectRun(api, { id, mid }, base);
  if (run.state !== "located" || !run.path) {
    console.error("No confirmed video", run.state);
    return false;
  }
  const folder = run.path.replace(/[^/]+$/, "");
  const files = normalizeWorkspaceFiles(await api.workspaceFiles(id));
  const clip =
    files.find((f) => f.path === folder + "domery-preview.mp4") ??
    files.find((f) => f.path === folder + "mola-preview.mp4");
  if (!clip?.fileUrl) {
    console.error(
      "Cloud preview missing. Local transcoding deliberately skipped.",
    );
    return false;
  }
  const internal = new URL(clip.fileUrl).hostname.includes(".cos-internal.");
  if (internal)
    console.error("Internal COS endpoint. Public preview check cannot pass.");
  const bytes = await fetchMp4(clip.fileUrl, 5 * 1024 ** 2);
  console.log("Retrieved MP4 without FFmpeg:", bytes.length, "bytes");
  return !internal;
}

try {
  if (!(await check())) process.exitCode = 1;
} catch (error) {
  console.error("Preview check failed", error.kind || error.name);
  process.exitCode = 1;
}
