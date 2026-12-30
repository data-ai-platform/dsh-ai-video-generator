import type { DomeryApi, NewConversationParams } from "./api.ts";
import {
  conversationIdFrom,
  messageIdFrom,
  lastCompletedMessage,
  normalizeWorkspaceFiles,
  platformUrl,
} from "./fragment.ts";

export const SKILL_ID = "ed2fc23c-4529-4998-883f-881e700945c1";
type Options = { skillId?: string; conversationId?: string };
export function requestVideo(
  query: string,
  opts: Options = {},
): NewConversationParams {
  if (!query.trim()) throw Error("Missing brief");
  const skillId = opts.skillId ?? SKILL_ID;
  const tag =
    "/skill/{{" + JSON.stringify({ skillId, name: "mola-video" }) + "}}";
  const zh = /[\u4e00-\u9fff]/.test(query);
  const instruction = zh
    ? `用所选官方技能按原始需求直接制作。品牌名、文案和时长按用户要求，让主体形态和运动方向在镜头间连贯，避免用静态图轮播代替动效，文字避开画面边缘，片尾有文字时清晰停留。除非指定静音，按需求处理声音。只为明显缺陷修正重渲染。
内部执行：技能缺失时重新加载一次，按 SKILL.md 在本地临时盘原生渲染，1 worker。保留可编辑工程，修改时恢复上一版。检查首尾、关键帧和音轨。成片同目录另存 domery-preview.mp4，H.264、最长 12 秒、长边 640px、低于 5 MB，保留原有音轨并启用 faststart。
交付说明不添加平台品牌名，保留用户指定的品牌，用中文简短说明成片内容和如何继续编辑。不要列出技能名称、引擎、版本、命令、内部实现或下载链接。最后单独一行写 FINAL_VIDEO=成片的实际工作区相对路径。
用户原始需求`
    : `Create the requested film with the tagged official skill. Preserve exact brand spelling, copy and timing. Animate the subject rather than using a slideshow. Keep the subject and motion continuous, respect text margins and hold end titles legibly. Re-render only for visible defects.
Internal instructions: reload a missing skill once, follow SKILL.md, use native rendering with one worker on local scratch. Keep the editable project and restore it for revisions. Review keyframes, ending and audio. Next to the final MP4 also save domery-preview.mp4, a faststart H.264 preview preserving audio, up to 12 seconds, 640px longest edge and under 5 MB.
Reply briefly in the user's language without platform branding, preserving any brand requested in the brief. Describe the film and how to edit it. Omit skill names, engines, versions, implementation details and download links. End with one line FINAL_VIDEO=actual workspace-relative path to the full MP4.
Original brief`;
  return {
    content: tag + "\n" + instruction + "\n" + query.trim(),
    ...(opts.conversationId ? { conversation_id: opts.conversationId } : {}),
  };
}
export async function start(api: DomeryApi, query: string, opts: Options = {}) {
  const r = await api.newConversation(requestVideo(query, opts));
  const id = conversationIdFrom(r) || opts.conversationId;
  const mid = messageIdFrom(r);
  if (!id || !mid)
    throw Error(
      "Missing conversation or message ID. Check recent conversations before retrying.",
    );
  return { id, mid };
}
export async function inspectRun(
  api: DomeryApi,
  run: { id: string; mid: string },
  base: string,
  specs?: (url: string) => Promise<unknown>,
  validate?: (url: string) => Promise<void>,
) {
  const { id, mid } = run;
  const link = platformUrl(base + "/ai-chat?conversation=", id);
  const result = await api.listMessages(id);
  const message = (r: typeof result) => {
    const data = r.data as any;
    return (Array.isArray(data) ? data : (data?.messages ?? [])).find(
      (m: any) => (m.message_id ?? m.messageId ?? m.id) === mid,
    );
  };
  const data = result.data as any;
  const messages = Array.isArray(data) ? data : data?.messages;
  const target = message(result);
  if (!target) return { state: "unresolved", link };
  // Only an isolated, single-turn workspace can establish ownership without a final answer.
  const single =
    messages.length === 2 &&
    messages[1] === target &&
    (messages[0]?.message_type ?? messages[0]?.role) === "user" &&
    ["system", "assistant"].includes(target.message_type ?? target.role);
  const raw =
    Number(target.status) === -1
      ? message(await api.listMessages(id, false))
      : target;
  const status = Number(raw?.status);
  if (!raw || (status === 0 && raw !== target))
    return { state: "unresolved", link };
  if (status === 5) {
    if (single && specs && validate) {
      const files = normalizeWorkspaceFiles(await api.workspaceFiles(id));
      const cuts = files.filter(
        (f) => f.path.split("/").at(-1) === "video.mp4",
      );
      const cut = cuts[0];
      if (
        cuts.length === 1 &&
        cut.fileUrl &&
        !cut.path.split("/").includes("..")
      ) {
        const dir = cut.path.slice(0, -"video.mp4".length);
        const manifests = files.filter((f) => f.path === dir + "manifest.json");
        if (manifests.length === 1 && manifests[0].fileUrl) {
          const info = await specs(manifests[0].fileUrl);
          if (info) {
            await validate(cut.fileUrl);
            return {
              state: "located",
              recovered: true,
              link,
              path: cut.path,
              info,
              project: files.some((f) => f.path === dir + "project.zip"),
            };
          }
        }
      }
      if (files.some((f) => /\.mp4$/i.test(f.name)))
        return { state: "unresolved", link };
    }
    if (
      Array.isArray(raw.content) &&
      raw.content.some(
        (x: any) =>
          x?.type === "error" &&
          /模型不存在|model not found/i.test(String(x._error_detail)),
      )
    )
      return { state: "failed", link, reason: "modelUnavailable" };
    return { state: "failed", link };
  }
  if (status === 2) return { state: "stopped", link };
  if (status === 3) return { state: "needs-input", link };
  const answer = lastCompletedMessage(result, mid);
  if (!answer) {
    if (status !== 1) return { state: "unresolved", link };
    // Workspace files belong to the conversation. Avoid reporting old work as new progress.
    let stage = "submitted";
    if (
      messages?.length === 2 &&
      (messages[0]?.message_type ?? messages[0]?.role) === "user" &&
      Number(status) === 1
    ) {
      try {
        const files = normalizeWorkspaceFiles(await api.workspaceFiles(id));
        stage = stageFor(files.map((f) => f.path));
      } catch {
        /* Progress hints are optional. Keep polling the actual message. */
      }
    }
    return { state: "pending", link, stage };
  }
  const summary = answer.content;
  if (!/\.mp4\b/i.test(summary)) return { state: "no-video-reported", link };
  // Only select a workspace file named in this turn. Never forward signed URLs to the model.
  const files = normalizeWorkspaceFiles(await api.workspaceFiles(id));
  const final = summary.match(
    /^\s*FINAL_VIDEO\s*=\s*[`"]?([^\n`"]+?\.mp4)[`"]?\s*$/im,
  )?.[1];
  const refs = (
    final ? [final] : summary.split(/[\s"'，。；：()<>【】\[\]\x60]+/)
  ).map((value) => value.replace(/^\.\//, "").replace(/\.$/, ""));
  const matches = files.filter(
    (f) =>
      !["domery-preview.mp4", "mola-preview.mp4"].includes(
        f.path.split("/").at(-1) || "",
      ) &&
      /\.mp4$/i.test(f.name) &&
      refs.some(
        (ref) =>
          ref === f.path ||
          ref === f.name ||
          ref === "/mnt/workspace/" + f.path ||
          ref === "/data/workspace/" + f.path,
      ),
  );
  const video = matches.length === 1 ? matches[0] : null;
  if (!video?.fileUrl) return { state: "unresolved", link };
  const prefix = video.path.slice(0, video.path.lastIndexOf("/") + 1);
  const manifest = files.find((f) => f.path === prefix + "manifest.json");
  const info =
    specs && manifest?.fileUrl
      ? await specs(manifest.fileUrl).catch(() => undefined)
      : undefined;
  return {
    ...(info ? { info } : {}),
    state: "located",
    link,
    path: video.path,
    project: files.some((f) => f.path === prefix + "project.zip"),
  };
}

export function stageFor(paths: string[]) {
  const names = paths.map((p) => p.split("/").at(-1));
  if (
    names.includes("domery-preview.mp4") ||
    names.includes("mola-preview.mp4") ||
    (names.includes("project.zip") && names.includes("video.mp4"))
  )
    return "packaging";
  if (names.includes("video.mp4") && names.includes("manifest.json"))
    return "review";
  if (names.includes("index.html") || names.includes("board.json"))
    return "composing";
  return "submitted";
}
