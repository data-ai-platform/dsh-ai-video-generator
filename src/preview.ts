import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DomeryApi } from "./api.ts";
import { normalizeWorkspaceFiles } from "./fragment.ts";
import { inspectRun } from "./video.ts";
import { base } from "./config.ts";

async function fetchAsset(
  raw: string,
  limit: number,
  fetcher = fetch,
  timeout = 25000,
) {
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !/^(dola-singapore-1258344701\.cos(-internal)?\.ap-singapore\.(tencentcos\.cn|myqcloud\.com)|axirow\.ai)$/.test(
      u.hostname,
    )
  )
    throw Error("Unexpected asset origin");
  const response = await fetcher(u, {
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
  });
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("content-length")) > limit
  ) {
    await response.body?.cancel();
    throw Error("Asset unavailable");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw Error("Asset too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function fetchMp4(raw: string, limit: number, fetcher = fetch) {
  const bytes = await fetchAsset(raw, limit, fetcher);
  if (bytes.toString("ascii", 4, 8) !== "ftyp") throw Error("Invalid MP4");
  return bytes;
}

export async function transcode(input: Buffer) {
  const dir = await mkdtemp(join(tmpdir(), "domery-preview-"));
  try {
    const src = join(dir, "input.mp4"),
      dest = join(dir, "clip.mp4");
    await writeFile(src, input, { mode: 0o600 });
    let exe = "ffmpeg";
    if (process.platform === "darwin")
      for (const path of [
        "/opt/homebrew/bin/ffmpeg",
        "/usr/local/bin/ffmpeg",
      ]) {
        if (
          await access(path).then(
            () => true,
            () => false,
          )
        ) {
          exe = path;
          break;
        }
      }
    await promisify(execFile)(
      exe,
      [
        "-nostdin",
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-f",
        "mov",
        "-i",
        src,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-map_metadata",
        "-1",
        "-t",
        "12",
        "-vf",
        "scale=640:640:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=24",
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "veryfast",
        "-crf",
        "25",
        "-maxrate",
        "1600k",
        "-bufsize",
        "3200k",
        "-c:a",
        "aac",
        "-ac",
        "2",
        "-b:a",
        "96k",
        "-movflags",
        "+faststart",
        dest,
      ],
      { timeout: 30000 },
    );
    return await readFile(dest);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// A failed run can leave a partial export with a valid ftyp header.
export function completeExport(bytes: Buffer) {
  let movie = false,
    media = false;
  for (let pos = 0; pos < bytes.length; ) {
    if (bytes.length - pos < 8) return false;
    const size = bytes.readUInt32BE(pos);
    const type = bytes.toString("ascii", pos + 4, pos + 8);
    if (size < 8 || size > bytes.length - pos) return false;
    if (type === "moov" && size > 8) movie = true;
    if (type === "mdat" && size > 8) media = true;
    pos += size;
  }
  return movie && media;
}

export async function checkExport(url: string) {
  const bytes = await fetchMp4(url, 64 * 1024 ** 2);
  if (!completeExport(bytes)) throw Error("Incomplete export");
}

export async function preview(
  api: DomeryApi,
  run: { id: string; mid: string },
) {
  // Resolve again under the current account. The client never supplies a URL or a file path.
  let source: Buffer | undefined;
  const result = await inspectRun(api, run, base, readSpecs, async (url) => {
    source = await fetchMp4(url, 64 * 1024 ** 2);
    if (!completeExport(source)) throw Error("Incomplete export");
  });
  if (result.state !== "located" || !result.path)
    throw Error("No confirmed video");
  const files = normalizeWorkspaceFiles(await api.workspaceFiles(run.id));
  const dir = result.path.replace(/[^/]+$/, "");
  const clip =
    files.find((f) => f.path === dir + "domery-preview.mp4") ??
    files.find((f) => f.path === dir + "mola-preview.mp4");
  if (clip?.fileUrl) {
    try {
      return await fetchMp4(clip.fileUrl, 5 * 1024 ** 2);
    } catch (error) {
      if (!source) throw error;
    }
  }
  if (source) return transcode(source);
  const full = files.find((f) => f.path === result.path);
  if (!full?.fileUrl) throw Error("Missing source");
  return transcode(await fetchMp4(full.fileUrl, 64 * 1024 ** 2));
}

export async function readSpecs(url: string) {
  const bytes = await fetchAsset(url, 256 * 1024, fetch, 4000);
  const manifest = JSON.parse(bytes.toString());
  const v = manifest.probe?.streams?.find(
    (s: any) => s.codec_type === "video" || (s.width && s.height),
  );
  if (!v) return;
  const { width, height } = v,
    seconds = Number(v.duration);
  if (
    ![width, height].every((x) => Number.isInteger(x) && x > 0 && x <= 16384) ||
    !(seconds > 0 && seconds <= 86400)
  )
    return;
  return { width, height, seconds: Math.round(seconds * 10) / 10 };
}
