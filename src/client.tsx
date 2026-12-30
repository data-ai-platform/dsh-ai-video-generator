import { createPluginUpdates } from "@data-ai-platform/dsh-plugin-sdk/client";
import {
  detectUi,
  locales,
  supported,
} from "@data-ai-platform/dsh-plugin-sdk/i18n";
import controls from "@data-ai-platform/dsh-plugin-sdk/controls";
import { version } from "../package.json";
import history from "../release-notes.json";
import translations from "./languages.json";
import icon from "../assets/video.png";
import { useState, useEffect, useRef } from "react";
import zh from "../locale/zh.json";
import en from "../locale/en.json";

export const name = "dsh-ai-video-generator";
export const inject = ["slots", "locale"];
const { startUpdates, registerHome, Preferences, Version, usePluginView } =
  createPluginUpdates({
    name,
    version,
    history,
    label: "AI Video Generator",
    icon,
  });

function useLanguage(host, question = "", scope = "") {
  const auto = question ? detectUi(question) : host("language");
  const key = name + ".display." + scope;
  const [choice, setChoice] = useState(() => {
    try {
      const value = scope && localStorage.getItem(key);
      return supported(value) ? value : "";
    } catch {
      return "";
    }
  });
  function select(value) {
    if (value && !supported(value)) return;
    setChoice(value);
    try {
      if (scope) localStorage.setItem(key, value);
    } catch {}
  }
  const lang = choice || (supported(auto) ? auto : "en");
  const messages =
    lang === "zh" ? zh.messages : translations[lang] || en.messages;
  const t = Object.assign(
    (key: string) => messages[key] || en.messages[key] || key,
    { lang, choice, select, host },
  );
  return t;
}
function Language({ t }) {
  return (
    <select
      data-display-language=""
      value={t.choice}
      title={controls[t.lang][5]}
      aria-label={controls[t.lang][5]}
      onChange={(e) => t.select(e.target.value)}
      style={{
        font: "inherit",
        fontSize: 12,
        maxWidth: 106,
        background: "transparent",
        color: "inherit",
        border: "1px solid #8e99ac44",
        borderRadius: 7,
        padding: 4,
      }}
    >
      <option value="">{controls[t.lang][9]}</option>
      {Object.entries(locales).map(([id, text]) => (
        <option value={id} key={id}>
          {text}
        </option>
      ))}
    </select>
  );
}
function Settings({ host }) {
  const t = useLanguage(host, "", "settings");
  return <Preferences t={t} Account={SettingsAccount} />;
}
function SettingsAccount({ t }) {
  return <Account t={t} />;
}
const route = "/api/dsh-ai-video-generator/cloud";
const link = (id: string) =>
  "https://axirow.ai/ai-chat?conversation=" + encodeURIComponent(id);
const call = (action: string, data = {}) =>
  fetch(route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...data }),
  });
const shell = {
  border: "1px solid #8e99ac42",
  borderRadius: 18,
  maxWidth: 560,
  margin: "12px 0",
  overflow: "hidden",
  fontSize: 14,
  lineHeight: 1.5,
  background: "rgba(127,142,168,.045)",
};
const row = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  padding: "14px 16px",
  flexWrap: "wrap",
} as const;
const button = {
  font: "inherit",
  fontWeight: 600,
  cursor: "pointer",
  color: "#fff",
  background: "#24282d",
  textDecoration: "none",
  border: 0,
  padding: "9px 15px",
  borderRadius: 10,
  display: "inline-flex",
  alignItems: "center",
  gap: 10,
};
const subtle = { fontSize: 12, opacity: 0.72 };
function VideoHeader({ t }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 9,
        fontWeight: 650,
        fontSize: 14,
      }}
    >
      <img src={icon} width={32} height={32} alt="" />
      <strong>{t("pluginTitle")}</strong>
      {t.select && <Language t={t} />}
    </span>
  );
}
function Account({ t, force = false, onDone }) {
  const [state, set] = useState("checking"),
    [url, setUrl] = useState("");
  useEffect(() => {
    let stop = false,
      timer;
    async function check() {
      try {
        const r = await call("account");
        if (!r.ok) throw Error();
        const s = await r.json();
        if (stop) return;
        if (s.status === "pending") {
          set("authorizing");
          timer = setTimeout(check, 2500);
        } else if (s.signedIn && (!force || url)) {
          set("connected");
          if (url) onDone?.();
        } else set("login");
      } catch {
        if (!stop) set("error");
      }
    }
    check();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [url]);
  async function begin() {
    try {
      set("checking");
      const r = await call("login", { locale: t.host("language") });
      const { authorizeUrl } = await r.json();
      if (!authorizeUrl?.startsWith("https://axirow.ai/connect/authorize?"))
        throw Error();
      setUrl(authorizeUrl);
      set("authorizing");
      window.open(authorizeUrl, "_blank", "noopener,noreferrer");
    } catch {
      set("error");
    }
  }
  return (
    <section style={shell} data-connected={state === "connected"}>
      <div style={row}>
        <VideoHeader t={t} />
        <span role="status">{t(state)}</span>
      </div>
      <div style={row}>
        <div style={{ maxWidth: 300, ...subtle }}>
          {t(state === "connected" ? "connectedHint" : "accountHint")}
        </div>
        {state === "authorizing" && url ? (
          <a href={url} style={button} target="_blank" rel="noreferrer">
            {t("authorize")} ↗
          </a>
        ) : (
          <button
            style={button}
            disabled={state === "checking"}
            onClick={begin}
          >
            {t(state === "connected" ? "reconnect" : "authorize")} ↗
          </button>
        )}
      </div>
    </section>
  );
}
function Film({ id, mid, t }) {
  const player = useRef<HTMLVideoElement>(null);
  const [playing, showControls] = useState(false);
  const [duration, setDuration] = useState(0);
  const [src, setSrc] = useState(""),
    [failed, fail] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true,
      url = "";
    fail(false);
    showControls(false);
    setDuration(0);
    setSrc("");
    call("preview", { id, mid })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.blob();
        if (!active) return;
        url = URL.createObjectURL(data);
        setSrc(url);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, mid, retry]);
  if (failed)
    return (
      <div style={row}>
        {t("unavailable")}{" "}
        <button style={button} onClick={() => setRetry((x) => x + 1)}>
          {t("retry")}
        </button>
      </div>
    );
  return src ? (
    <div
      style={{
        position: "relative",
        background: "#080f1d",
        overflow: "hidden",
        margin: "0 12px",
        borderRadius: 12,
      }}
    >
      <video
        ref={player}
        aria-label={t("previewLabel")}
        src={src}
        controls={playing}
        preload="auto"
        playsInline
        controlsList="nodownload"
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration)) {
            setDuration(v.duration);
            if (v.paused && !playing) v.currentTime = v.duration * 0.65;
          }
        }}
        onPlay={() => showControls(true)}
        onEnded={() => {
          showControls(false);
          if (player.current) player.current.currentTime = duration * 0.65;
        }}
        onError={() => fail(true)}
        style={{ display: "block", width: "100%", maxHeight: 400 }}
      />
      {!playing && (
        <button
          aria-label={t("play")}
          onClick={() => {
            const v = player.current;
            if (v) {
              v.currentTime = 0;
              showControls(true);
              v.play().catch(() => showControls(true));
            }
          }}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            border: 0,
            background: "linear-gradient(transparent 58%,rgba(0,0,0,.45))",
            cursor: "pointer",
            display: "flex",
            alignItems: "end",
            padding: 15,
            gap: 8,
            color: "white",
          }}
        >
          <span
            style={{
              width: 38,
              height: 38,
              borderRadius: "50%",
              background: "white",
              display: "grid",
              placeItems: "center",
            }}
          >
            <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true">
              <path fill="#1a2230" d="M5 2L18 10 5 18Z" />
            </svg>
          </span>
          <span style={{ fontSize: 13, fontWeight: 600, lineHeight: "38px" }}>
            {t("play")}
          </span>
          {duration > 0 && (
            <span
              style={{
                marginLeft: "auto",
                fontVariantNumeric: "tabular-nums",
                padding: "3px 7px",
                background: "#080d17aa",
                borderRadius: 6,
              }}
            >
              {clock(duration)}
            </span>
          )}
        </button>
      )}
    </div>
  ) : (
    <div style={{ ...row, minHeight: 112, justifyContent: "center" }}>
      {t("loading")}
    </div>
  );
}
function clock(n: number) {
  const s = Math.max(0, Math.floor(n));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
function Progress({ t, stage, startedAt, checkedAt }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!startedAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  const longWait =
    checkedAt && now - startedAt >= 120000 && stage === "submitted";
  const stages = ["submitted", "composing", "review", "packaging"];
  const index = Math.max(0, stages.indexOf(stage));
  return (
    <div style={{ padding: "2px 16px 18px" }}>
      <div style={{ ...row, padding: "0 0 10px" }}>
        <strong>{t(longWait ? "waiting" : stages[index])}</strong>
        {startedAt && (
          <span style={{ ...subtle, fontVariantNumeric: "tabular-nums" }}>
            {t("elapsed")} {clock((now - startedAt) / 1000)}
          </span>
        )}
      </div>
      <div style={{ display: "flex", gap: 5 }}>
        {stages.map((s, i) => (
          <span
            key={s}
            style={{
              height: 4,
              flex: 1,
              background:
                i < index
                  ? "#20ae89"
                  : i === index
                    ? "linear-gradient(90deg,#20ae89,#8adac3)"
                    : "#8e99ac40",
              borderRadius: 3,
            }}
          />
        ))}
      </div>
      <div style={{ ...subtle, marginTop: 9 }}>
        {t(longWait ? "longWait" : stages[index] + "Hint")}
      </div>
      {checkedAt && (
        <div style={{ ...subtle, marginTop: 5 }}>
          {t("checked")} · {new Date(checkedAt).toLocaleTimeString(t.lang)}
        </div>
      )}
    </div>
  );
}
function Card({ meta, t: host }) {
  const t = useLanguage(host, meta.title, meta.mid);
  const { id, mid } = meta;
  const [job, update] = useState<any>({
    state: meta.state === "located" ? "checking" : meta.state,
  });
  const [round, refresh] = useState(0);
  useEffect(() => {
    if (!id || !mid) return;
    let stop = false,
      timer,
      errors = 0,
      missing = 0;
    const since = Date.now();
    async function poll() {
      try {
        const res = await call("status", { id, mid });
        if (res.status >= 500 || res.status === 429) throw Error();
        const data = await res.json();
        if (stop) return;
        errors = 0;
        if (data.state === "unresolved" && missing++ < 3) {
          update({ state: "pending", stage: "packaging" });
          timer = setTimeout(poll, 10000);
          return;
        }
        update(
          data.state ? { ...data, checkedAt: Date.now() } : { state: "error" },
        );
        if (data.state === "pending") {
          if (Date.now() - since < 3600000) timer = setTimeout(poll, 20000);
          else update({ state: "paused" });
        }
      } catch {
        if (stop) return;
        if (++errors <= 3) {
          update({ state: "reconnecting" });
          timer = setTimeout(poll, 5000 * 2 ** (errors - 1));
        } else update({ state: "error" });
      }
    }
    poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id, mid, round]);
  const { state, info } = job;
  usePluginView(["pending", "checking", "reconnecting"].includes(state));
  if (state === "login")
    return (
      <Account
        t={t}
        force
        onDone={() => {
          update({ state: id ? "checking" : "authorized" });
          if (id) refresh((x) => x + 1);
        }}
      />
    );
  const ready = state === "located",
    busy = ["pending", "checking", "reconnecting"].includes(state);
  const title = (meta.title || "")
    .replace(/^(?:使用|用)?\s*Domm?ery\s*(?:云端\s*)?(?:Mola|Video)?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const specs = info
    ? [
        info.width + " × " + info.height,
        info.seconds + (t("language").startsWith("zh") ? " 秒" : "s"),
      ].join(" · ")
    : "";
  return (
    <>
      <section style={shell}>
        <div style={row}>
          <VideoHeader t={t} />
          <span
            role="status"
            style={{
              fontSize: 12,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span
              style={{
                height: 7,
                width: 7,
                borderRadius: 10,
                background: ready ? "#20b785" : busy ? "#daa135" : "#9299aa",
              }}
            />
            {t(job.recovered ? "recovered" : state)}
          </span>
        </div>
        {ready ? (
          <Film t={t} id={id} mid={mid} />
        ) : state === "pending" ? (
          <Progress
            stage={job.stage}
            t={t}
            startedAt={meta.startedAt}
            checkedAt={job.checkedAt}
          />
        ) : null}
        <div
          style={{
            ...row,
            borderTop: ready ? "none" : "1px solid #8e99ac30",
            gap: 12,
          }}
        >
          <div style={{ flex: "1 1 185px", minWidth: 0 }}>
            {ready ? (
              <>
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  {specs || t("videoTitle")}
                </div>
                <div style={{ ...subtle, marginTop: 3 }}>
                  {t(
                    job.recovered
                      ? "recoveredHint"
                      : job.project
                        ? "withProject"
                        : "preview",
                  )}
                </div>
              </>
            ) : (
              <>
                {title && (
                  <div
                    style={{
                      whiteSpace: "nowrap",
                      textOverflow: "ellipsis",
                      overflow: "hidden",
                      fontWeight: 500,
                      marginBottom: 4,
                    }}
                    title={title}
                  >
                    {title}
                  </div>
                )}
                <div style={subtle}>
                  {state === "authorized"
                    ? null
                    : t(
                        job.reason === "modelUnavailable"
                          ? "modelUnavailable"
                          : state === "failed" || state === "unresolved"
                            ? "failedHint"
                            : busy
                              ? "auto"
                              : id
                                ? "checkOnline"
                                : "checkSubmission",
                      )}
                </div>
              </>
            )}
          </div>
          {id && !ready && !busy && (
            <button
              style={{ ...button, fontSize: 12 }}
              onClick={() => {
                update({ state: "checking" });
                refresh((x) => x + 1);
              }}
            >
              {t("retry")}
            </button>
          )}
          <a
            target="_blank"
            rel="noopener noreferrer"
            href={id ? link(id) : "https://axirow.ai/ai-chat"}
            style={{
              ...button,
              justifyContent: "center",
              flex: ready ? "1 0 auto" : "0 0 auto",
              maxWidth: ready ? 310 : 220,
            }}
          >
            {t(ready ? "open" : "view")} ↗
          </a>
        </div>
      </section>
      {!busy && <Version t={t} />}
    </>
  );
}
function Tail({ turn, useChat, t }) {
  const serialized = useChat((snapshot) => {
    const items = new Map();
    for (const key of snapshot.locations.getTurn(turn.turn)) {
      const node = snapshot.nodes.get(key);
      const m = node?.kind === "tool-call" ? node.data?.root?.meta : null;
      if (
        m?.kind === "ai-cloud-video" ||
        m?.kind === "domery-cloud-video" ||
        m?.kind === "mola-cloud-video"
      )
        items.set(m.mid || key, m);
    }
    return JSON.stringify([...items.values()]);
  });
  return (
    <>
      {JSON.parse(serialized).map((meta, i) => (
        <Card key={meta.mid || i} t={t} meta={meta} />
      ))}
    </>
  );
}
export function apply(ctx) {
  ctx.effect(
    () => ctx.locale.register(name, { zh: zh.messages, en: en.messages }),
    name + ".locale",
  );
  registerHome(ctx);
  ctx.effect(startUpdates, name + ".updates");
  const slots = ctx.slots;
  const register = (slot, opts, component) =>
    slots.inject(slot, () =>
      slots.register({ name: slot, locale: name, ...opts }, component),
    );
  register("plugins.bundle.config", { key: name }, (props) => (
    <Settings host={props.t} />
  ));
  register("conversation.chat.turnTail", { id: name + "/video" }, Tail);
  for (const key of ["make_video", "ai_video_status", "domery_video_status"]) {
    register("tool.call.toolview", { key }, ({ block, t }) => (
      <div style={{ ...row, padding: "8px 0" }}>
        <VideoHeader t={t} />
        <span style={subtle}>
          {t(
            block.meta?.state === "pending"
              ? "submittedTool"
              : block.meta?.state || (block.isError ? "error" : "checking"),
          )}
        </span>
      </div>
    ));
  }
}
