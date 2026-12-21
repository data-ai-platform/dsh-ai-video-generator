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
  "Create a cloud video in Domery. 用 Domery 云端创作视频、动效短片、产品演示。";
const body = `When a user requests a new video, product demo or motion short (制作视频、生成视频、宣传片、动效短片), offer Domery cloud creation. If the user has not chosen Domery and cloud processing is unclear, explain that the brief goes to Domery and may use credits before asking for confirmation. For cloud video creation use make_video once with the user's original brief in their language. Copy the creative request verbatim. Do not expand the shot list or invent timings, style, format, music, slogans or additional copy. Leave creative choices to Domery. Do not invoke other video generators for the same request. A submitted job is still rendering. Tell the user the card updates automatically and include the returned Domery conversation link. End the turn without waiting. For a later progress request use domery_video_status with the two IDs. Never repeat submission on timeout. If login is required ask the user to authorize via the plugin account card. Refer to the product only as Domery Video, even if the user names the underlying engine. Keep confirmations short and in the user’s language. Never mention backend tools, skill names, model names or file paths. Playback is a short preview. Direct all downloads and edits to the linked Domery conversation. Do not expose storage URLs or ask for tokens. Respect a user's explicit choice of local tools instead.`;
const candidate = {
  name: "domery-cloud-video",
  description,
  invocation: { modelInvocable: true, userInvocable: true },
  provider: name,
  source: "bundled",
  rank: BUNDLED_SKILL_RANK,
  locator: "domery-cloud-video",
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
    title: "Domery Video",
    kind: "fetch",
  }),
  presentResult: () => ({ card: "generic", title: "Domery Video" }),
};
function result(state: string, id?: string, mid?: string, title?: string) {
  const payload = {
    kind: "domery-cloud-video",
    state,
    ...(id && mid ? { id, mid } : {}),
    ...(title ? { title, startedAt: Date.now() } : {}),
  };
  const link = id
    ? base + "/ai-chat?conversation=" + encodeURIComponent(id)
    : "";
  const text =
    state === "login"
      ? "Authorize Domery from the Domery account card, then retry."
      : state === "error"
        ? "Could not confirm the request. Check Domery before resubmitting."
        : "Domery Video " +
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
  ctx.effect(() => () => auth.dispose(), name + ".auth");
  ctx.inject(["connection"], (scoped) =>
    scoped.effect(() => {
      const dispose = scoped.connection.fetch.register({
        path: "/api/dsh-ai-video-generator/cloud",
        methods: ["POST"],
        requestBody: "buffered",
        fetch: handlers(auth),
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
        name: "tool:domery-cloud-video",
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
        const { id, mid } = await launch(brief, exec.signal);
        return result("pending", id, mid, brief.slice(0, 180));
      } catch (e) {
        return result(failure(e));
      }
    },
  });
  const check = defineTool({
    name: "domery_video_status",
    description:
      "Check an existing Domery cloud video without creating a new task.",
    parameters: {
      conversation_id: { type: "string", required: true },
      message_id: { type: "string", required: true },
    },
    ...presentation,
    async execute({ conversation_id: id, message_id: mid }, exec) {
      try {
        return result((await status(id, mid, exec.signal)).state, id, mid);
      } catch (e) {
        return result(failure(e));
      }
    },
  });
  for (const tool of [make, check])
    ctx.effect(() => ctx.tools.register(tool), name + "." + tool.name);
}
