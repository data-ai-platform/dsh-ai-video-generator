import { createActivity } from "@data-ai-platform/dsh-plugin-sdk/host";

// Keep protecting detached tasks for the same window as the progress card.
// No network polling, task details or credentials are added to the host.
export function videoActivity(now = Date.now) {
  const tasks = createActivity(now);
  function observe(id: string, mid: string, state: string) {
    const key = id + ":" + mid;
    if (state === "pending") tasks.hold(key, 3600000);
    else if (state === "unresolved") tasks.hold(key, 60000);
    else if (
      [
        "located",
        "failed",
        "stopped",
        "needs-input",
        "no-video-reported",
      ].includes(state)
    )
      tasks.release(key);
  }
  return { ...tasks, observe };
}
