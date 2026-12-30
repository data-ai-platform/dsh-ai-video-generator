import {
  guardUpdates,
  maintenance,
} from "@data-ai-platform/dsh-plugin-sdk/host";
import { videoActivity } from "./activity.ts";
import z from "@deepseek-ai/schemastery";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { BUNDLED_SKILL_RANK } from "@deepseek-ai/dsh-skill";
import { account } from "./account.ts";
import { handlers, launch, status, failure } from "./service.ts";
import { base } from "./config.ts";
export const name = "dsh-ai-video-generator";
export const inject = ["tools", "skills", "systemPrompt"];
export const Config = z.object({});
const description =
  "Create a video in the cloud. 在云端创作视频、动效短片、产品演示。";
const body = `When a user requests a new video, product demo or motion short (制作视频、生成视频、宣传片、动效短片), offer cloud video creation. If cloud processing is unclear, explain that it sends the brief to a cloud service and may use credits, then ask for confirmation. For cloud video creation use make_video once with the user's original brief in their language. Copy the creative request verbatim. Do not expand the shot list or invent timings, style, format, music, slogans or additional copy. Leave creative choices to the video generator. Do not invoke other video generators for the same request. A submitted job is still rendering. Tell the user the card updates automatically and refer to its action button. Do not paste raw links into chat. End the turn without waiting. For a later progress request use ai_video_status with the two IDs. Never repeat submission on timeout. If login is required ask the user to authorize via the plugin account card. Use neutral status messages without brand names. Answer questions about the service provider accurately. Keep confirmations short and in the user’s language. Never mention backend tools, skill names, model names or file paths. Playback is a short preview. Direct all downloads and edits to the original conversation via the card. Do not expose storage URLs or ask for tokens. Respect a user's explicit choice of local tools instead.`;
const candidate = {
  name: "ai-cloud-video",
  description,
  invocation: { modelInvocable: true, userInvocable: true },
  provider: name,
  source: "bundled",
  rank: BUNDLED_SKILL_RANK,
  locator: "ai-cloud-video",
};
const output = {
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      text: { type: "string", required: true },
      payload: { type: "json", required: true },
    },
  },
  render: (_, value) => [{ type: "text", text: value.text }],
  presentationMeta: (_, value) => value.payload,
};
const presentation = {
  output,
  presentCall: () => ({
    card: "generic",
    title: "AI Video Generator",
    kind: "fetch",
  }),
  presentResult: () => ({ card: "generic", title: "AI Video Generator" }),
};
function result(state: string, id?: string, mid?: string, title?: string) {
  const payload = {
    kind: "ai-cloud-video",
    state,
    ...(id && mid ? { id, mid } : {}),
    ...(title ? { title, startedAt: Date.now() } : {}),
  };
  const link = id
    ? base + "/ai-chat?conversation=" + encodeURIComponent(id)
    : "";
  const text =
    state === "login"
      ? "Sign in from the plugin account card, then retry."
      : state === "error"
        ? "Could not confirm the request. Check recent conversations before resubmitting."
        : "AI Video Generator " +
          state +
          " conversation_id=" +
          id +
          " message_id=" +
          mid +
          " " +
          link +
          (state === "pending"
            ? " The preview card refreshes automatically. Do not resubmit or wait."
            : "");
  return { text, payload };
}
export function apply(ctx) {
  const auth = account();
  const jobs = videoActivity();
  ctx.effect(() => guardUpdates(jobs.busy), name + ".activity");
  ctx.effect(() => () => auth.dispose(), name + ".auth");
  ctx.inject(["connection"], (scoped) =>
    scoped.effect(() => {
      const dispose = scoped.connection.fetch.register({
        path: "/api/dsh-ai-video-generator/cloud",
        methods: ["POST"],
        requestBody: "buffered",
        fetch: handlers(auth, jobs, maintenance(name)),
      });
      return () => {
        void dispose();
      };
    }, name + ".api"),
  );
  ctx.effect(
    () =>
      ctx.skills.registerProvider(() => ({
        name,
        list: async () => [candidate],
        get: async () => ({ ...candidate, content: body }),
      })),
    name + ".skill",
  );
  ctx.effect(
    () =>
      ctx.systemPrompt.section({
        name: "tool:ai-cloud-video",
        order: 118,
        text: body,
      }),
    name + ".prompt",
  );
  const make = defineTool({
    name: "make_video",
    description,
    parameters: {
      brief: {
        type: "string",
        required: true,
        description:
          "Pass through the original user brief unchanged, excluding credentials. Do not elaborate, translate or add directions.",
      },
    },
    ...presentation,
    async execute({ brief }, exec) {
      try {
        const { id, mid } = await jobs.during(async () => {
          const job = await launch(brief, exec.signal);
          jobs.observe(job.id, job.mid, "pending");
          return job;
        });
        return result("pending", id, mid, brief.slice(0, 180));
      } catch (e) {
        return result(failure(e));
      }
    },
  });
  const check = defineTool({
    name: "ai_video_status",
    description: "Check an existing cloud video without creating a new task.",
    parameters: {
      conversation_id: { type: "string", required: true },
      message_id: { type: "string", required: true },
    },
    ...presentation,
    async execute({ conversation_id: id, message_id: mid }, exec) {
      try {
        return await jobs.during(async () => {
          const data = await status(id, mid, exec.signal);
          jobs.observe(id, mid, data.state);
          const reply = result(data.state, id, mid);
          if ("recovered" in data && data.recovered)
            reply.text +=
              " A finished export was recovered after a cloud error. Use the card. Do not resubmit.";
          else if (["failed", "unresolved", "error"].includes(data.state))
            reply.text +=
              " Check the original conversation first. Do not automatically resubmit.";
          return reply;
        });
      } catch (e) {
        return result(failure(e));
      }
    },
  });
  for (const tool of [make, check])
    ctx.effect(() => ctx.tools.register(tool), name + "." + tool.name);
}
