# AI Video Generator

[简体中文](https://github.com/data-ai-platform/dsh-ai-video-generator/blob/main/README.zh.md) · [Watch ZEST with sound](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/zest-preview.mp4) · [Watch NOVA with sound](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/nova-preview.mp4)

Turn a brief into a video in DeepSeek Harness. Preview the result in chat, then open the original conversation for edits or a full-resolution download.

[![ZEST sparkling soda. A turquoise can spins through a burst of sliced oranges.](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/zest-loop.webp)](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/zest-preview.mp4)

**ZEST · 8s · Product ad** — Generated with the cloud plugin.

> Create an 8-second spot for ZEST sparkling soda. Start close on a chilled turquoise can, then pull back as orange slices and green leaves burst outward. Hold the tilted can against bright orange with the label facing us. Add a crisp fizz and an upbeat electronic beat.

## Get started

Use DeepSeek Harness 0.3 with the browser and DSH host on the same computer. You need a Domery account. **Generation sends your brief to Domery and may spend credits.**

1. Search for `dsh-ai-video-generator` in your profile's plugin market, or install the npm package in the web profile with the command below. For a local build, see [Build from source](#build-from-source).
2. Open **Plugins → AI Video Generator → Sign in**. Complete authorization in your browser and return to DSH.
3. Send a brief. The card checks progress every 20 seconds while the chat is open. You can close the chat during rendering.
4. Choose **Play preview** or **View full video**. For a revision, ask in the linked conversation, for example “Keep the music and give the can one extra second on screen.”

```sh
dsh plugin --profile web add dsh-ai-video-generator
```

## From brief to preview

**NOVA · 6s · Brand reveal** — A cloud-generated clip in the chat preview card. Select the image to watch with sound.

[![NOVA video preview in DeepSeek Harness](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/nova-en.png)](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/nova-preview.mp4)

> Make a 6-second brand reveal for NOVA. On a deep navy background, glowing teal particles form a three-dimensional ring. Reveal NOVA inside the ring. Use a 16:9 frame and ambient music.

## Two more prompts

**Product demo** — Make a 12-second vertical demo for a fictional focus timer. Show a tap on Start, a countdown and a completed session. Use dark mode, large numerals and soft chimes.

**Animated explainer** — Explain a solar eclipse in a 15-second landscape animation. Label the Sun, Moon and Earth. Move the Moon between the other two and show the shadow reaching Earth. No narration.

## Troubleshooting

- **No preview?** Open the original conversation. Previews depend on network access to the video host. The plugin requests an MP4 up to 12 seconds, 640 pixels on its longest edge and under 5 MiB. If the preview file is missing, local FFmpeg can make a clip from a source up to 64 MiB. Rendering itself needs no local video tools.
- **Updates paused?** Progress is inferred from workspace files. Select Refresh after an hour or ask DSH to check the previous video. After a connection error, check your recent conversations before submitting again to avoid a second charge.
- **Sign-in stuck?** Use a browser on the DSH machine. The callback listens temporarily on 127.0.0.1. Reconnect in plugin settings if the authorization expires.

## Data and permissions

The plugin sends your brief and creation instructions to Domery. It reads the matching conversation and file list to find the result. Videos and project files stay in your Domery account. DSH receives task identifiers and a conversation link. A playable preview can be saved locally. The optional FFmpeg fallback uses temporary files and removes them after processing.

The OAuth token is stored in a local file at `~/.dsh/dsh-ai-mola-video/production/token` for compatibility with earlier versions. Profiles running under the same OS user share it. Use a trusted, single-user host. Never paste your token into chat or bug reports.

## Build from source

Use Node.js 22.18+ and npm. Run from the repository root with a local DSH CLI. Tests use fixtures and do not generate videos.

```sh
npm ci
npm test
npm run check:package
dsh plugin --profile web add "file:$PWD/dist/dsh-ai-video-generator-0.1.5.tgz"
```

For the Mac desktop installer, run `npm run pack:mac`. Quit DSH, unzip the Mac archive and run `bash install.command` in the extracted folder. The installer backs up the desktop profile configuration. Restart DSH to load the plugin.

API, OAuth and response parsing adapted from [dsh-ai-visual-data-report](https://github.com/data-ai-platform/dsh-ai-visual-data-report/tree/2b0faae).
