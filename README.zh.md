# AI 视频生成器

[English](https://github.com/data-ai-platform/dsh-ai-video-generator/blob/main/README.md) · [观看 3D 有声版](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/zest-3d.mp4) · [观看插件云端生成版](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/zest-preview.mp4)

在 DeepSeek Harness 里描述想法，直接在对话中预览短片。打开原会话，可以继续修改或下载完整视频。

[![青绿色 ZEST 罐身在橙片、绿叶和气泡间旋转](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/zest-3d.webp)](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/zest-3d.mp4)

**ZEST · 8 秒产品广告**　本地渲染的 3D 动效演示，配原创电子音乐。

> 为 ZEST 气泡饮料做一支 8 秒广告。从冰凉的青绿色罐身特写拉远，让橙片和绿叶从镜头前飞过。罐身跟着节拍旋转，商标朝向镜头停留，最后浮现品牌名。

## 开始使用

使用 DeepSeek Harness 0.3，浏览器和 DSH 需在同一台电脑上运行。**需要登录 Domery，生成时会将需求发送到云端，可能消耗账号额度。**

1. 上架后，在当前配置的插件市场搜索 `dsh-ai-video-generator`。使用 web 配置也可以运行下方命令。当前可按[源码构建说明](https://github.com/data-ai-platform/dsh-ai-video-generator/blob/main/README.md#build-from-source)安装本地包。
2. 打开「插件 → AI 视频生成器 → 登录账号」，在浏览器完成授权。
3. 发送需求。打开聊天时，卡片每 20 秒检查一次进度。关闭聊天后，云端会继续制作。
4. 播放预览，点击「查看完整视频」下载成片或修改。例如在原会话中说「保留音乐，让罐身在结尾多停留一秒」。

```sh
dsh plugin --profile web add dsh-ai-video-generator
```

## 对话中的视频预览

[![AI 视频生成器中的 ZEST 3D 短片预览卡片](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/zest-3d-zh.png)](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/zest-3d.mp4)

卡片展示的是本地 3D 演示片。也可以[对比插件在云端生成的版本](https://raw.githubusercontent.com/data-ai-platform/dsh-ai-video-generator/main/assets/zest-preview.mp4)。

## 再试两个例子

**产品演示**　为一款虚构的专注计时器制作 12 秒竖屏演示。依次展示点击开始、倒计时和完成提示。使用深色界面、大号数字和轻柔提示音。

**动画讲解**　做一支 15 秒的横屏日食科普动画。标出太阳、月球和地球，让月球移到太阳与地球之间，展示阴影落到地球的过程。无需旁白。

## 常见问题

- **没有预览**　可直接打开原会话。预览需要能访问视频存储服务。插件请求最长 12 秒、长边 640 像素、低于 5 MiB 的短片。缺少预览文件时，本机如有 FFmpeg，可读取不超过 64 MiB 的原片制作预览，并在处理后清理临时文件。云端生成无需本机安装视频工具。
- **进度暂停**　阶段根据工作区文件推断。一小时后可手动刷新，或请助手查询上次任务。连接异常时先检查最近的对话，避免重复生成和扣费。
- **登录失败**　授权会临时使用本机 127.0.0.1 回调。请在运行 DSH 的电脑上打开浏览器，授权过期后在插件设置中重新授权。

## 数据与权限

插件会将需求和创作指令发送给 Domery，查询对应会话和工作区文件列表来定位成片。视频和工程保存在 Domery 账号内。DSH 会收到任务标识和会话链接，预览片可在本地保存。

为兼容旧版本，授权令牌保存在本机 `~/.dsh/dsh-ai-mola-video/production/token`。同一系统用户下的 DSH 配置共享授权，请在可信的单用户设备上使用。请勿向聊天或问题反馈中粘贴令牌。

Mac 桌面版可用 `npm run pack:mac` 打包。退出 DSH，解压安装包，在解压目录运行 `bash install.command`。脚本会备份桌面配置，安装后重启 DSH。
