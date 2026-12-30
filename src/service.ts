import { videoActivity } from "./activity.ts";
import { readFile } from "node:fs/promises";
import { DomeryApiError, makeDomeryApi } from "./api.ts";
import { base, settings } from "./config.ts";
import { start, inspectRun } from "./video.ts";
import { preview, readSpecs, checkExport } from "./preview.ts";
import type { account } from "./account.ts";

export const valid = (value: unknown) =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
export function client(signal?: AbortSignal) {
  return readFile(settings.tokenFile, "utf8")
    .catch(() => "")
    .then((raw) => {
      const token = raw.trim();
      if (!token) throw new DomeryApiError("auth", "Missing credentials");
      return makeDomeryApi(
        {
          apiUrl: base + "/external/abi_shakespeare/openapi/open/skills",
          timeoutMs: 30000,
          token,
        },
        fetch,
        signal,
      );
    });
}
export function failure(e: unknown) {
  return e instanceof DomeryApiError && e.kind === "auth" ? "login" : "error";
}
export async function launch(brief: string, signal?: AbortSignal) {
  return start(await client(signal), brief);
}
export async function status(id: string, mid: string, signal?: AbortSignal) {
  if (!valid(id) || !valid(mid)) throw Error("Invalid IDs");
  return inspectRun(
    await client(signal),
    { id, mid },
    base,
    readSpecs,
    checkExport,
  );
}
function json(value: unknown, code = 200) {
  return Response.json(value, {
    status: code,
    headers: { "cache-control": "no-store" },
  });
}
export function handlers(
  auth: ReturnType<typeof account>,
  jobs = videoActivity(),
  maintain?: (input: unknown) => Promise<unknown>,
) {
  const clips = new Map<string, Promise<Buffer>>();
  return async (request: Request) => {
    if (
      request.method !== "POST" ||
      !request.headers.get("content-type")?.startsWith("application/json")
    )
      return json({}, 415);
    try {
      const input = await request.json();
      const { action, id, mid, locale } = input;
      if (action === "maintenance")
        return maintain ? json(await maintain(input)) : json({}, 503);
      if (action === "login") {
        const response = await jobs.during(() =>
          auth.login(locale === "zh" ? "zh" : "en"),
        );
        jobs.hold("login", 610000);
        return json(response);
      }
      if (action === "account") {
        const account = await auth.status();
        if (account.status !== "pending") jobs.release("login");
        return json(account);
      }
      if (!valid(id) || !valid(mid)) return json({}, 400);
      if (action === "status") {
        return await jobs.during(async () => {
          const data = await status(id, mid, request.signal);
          jobs.observe(id, mid, data.state);
          return json(data);
        });
      }
      if (action === "preview") {
        const key = id + ":" + mid;
        if (!clips.has(key)) {
          if (clips.size >= 2) return json({}, 429);
          clips.set(
            key,
            client()
              .then((api) => preview(api, { id, mid }))
              .finally(() => clips.delete(key)),
          );
        }
        const bytes = await jobs.during(() => clips.get(key)!);
        if (!bytes || bytes.length > 5 * 1024 ** 2) return json({}, 413);
        return new Response(new Uint8Array(bytes), {
          headers: {
            "content-type": "video/mp4",
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
          },
        });
      }
      return json({}, 400);
    } catch (e) {
      return json({ state: failure(e) }, failure(e) === "login" ? 401 : 502);
    }
  };
}
