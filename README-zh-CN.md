# pi-img-preview

[English](README.md) · [한국어](README-ko.md) · [日本語](README-ja.md) · **简体中文** · [Français](README-fr.md) · [Español](README-es.md) · [Português (Brasil)](README-pt-BR.md)

无需终端图形协议，即可在 [Pi 编程助手](https://pi.dev) 的编辑器上方预览本地图片。草稿中的图片路径会以标签的形式集中显示在一行。按 **F8** 打开预览，或在 Pi 的全屏模式下点击标签。

**状态：** 0.2.0 已发布到 npm。支持 macOS 和 Linux，需要 Node.js 22.19 或更新版本。基于 Pi 1.5.2 开发。本扩展不支持 Windows 原生路径格式。

## 安装

```sh
pi install npm:pi-img-preview
```

如需卸载，请运行 `pi remove npm:pi-img-preview`。

### 从源码试用

获取源码后，在源码目录中运行：

```sh
npm ci --ignore-scripts
npm run build
pi -e ./dist/index.js
```

`-e` 只在本次启动时加载扩展。若要长期使用从源码构建的扩展，请先构建，再运行 `pi install /absolute/path/to/checkout`。如需卸载，请运行 `pi remove /absolute/path/to/checkout`。重新构建或更新后请重启 Pi。测试所用的 Pi 版本执行 `/reload` 后，之前加载的模块可能仍留在内存中。

## 使用

1. 在 Pi 中按 **Ctrl+V** 粘贴图片，将本地图片文件拖放到终端，或直接输入图片路径。
2. 按 **F8** 打开第一张预览。再按一次切到下一张，最后一张之后再按一次则关闭。带媒体键的键盘可能需要 **Fn+F8**。
3. 在全屏模式（`pi --tui-mode fullscreen`）下，点击标签可以打开或关闭对应的预览。如果还有未显示的标签，点击行尾或行首的箭头 `→` 或 `←` 翻页。在普通模式下请使用 **F8**。

以下是省略图片区域的控件示意：

```text
[expanded image]
▾ landscape.png  ▸ portrait.png  ▸ with spaces.png  ▸ tiny.png
```

标签按路径在草稿中出现的顺序排列，始终只占一行。放不下的标签可翻页查看。一次只能打开一张预览：

```text
[expanded image]
← ▸ portrait.png  ▾ with spaces.png  →
```

最多为四张图片显示标签。用 **F8** 打开预览时，如果对应标签不在当前页，便会切换到该标签可见的页面。预览会适应可用宽度，并为编辑器和底栏留出空间。删除路径或提交草稿后，对应的预览会清除。本扩展**不会改写草稿或提交的内容**，也不会读取剪贴板或在发给模型的请求中附加图片。

### 路径示例

```text
./screenshot.png
@./photo.jpg
"/Users/me/Pictures/photo with spaces.png"
/Users/me/Pictures/photo\ with\ spaces.png
~/Pictures/animation.gif
file:///Users/me/Pictures/photo%20one.webp
Compare ./overview.png, then ./detail.png.
![overview](./overview.png)
--image=./photo.jpg
'./overview.png''./detail.png'
```

相对路径以会话的工作目录为基准。在句子中使用带空格的路径时，请用引号括住整个路径，或在每个空格前加上 `\`。从 Finder 拖入的绝对路径只要单独占一行，不加引号也能识别。本扩展不会执行 shell 命令，也不会展开变量或通配符。如果图片文件名以标点结尾，会先尝试原路径；只有原路径不存在时，才会尝试去掉末尾标点后的路径。

从 Finder 拖放时，路径中偶尔会出现 `comappleCloudDocs`。这种情况下，扩展可能改用 `com~apple~CloudDocs` 下已有的文件。此修正只影响预览。如果提交后 Pi 还需要读取该文件，请手动更正草稿中的路径。本扩展不会获取远程 URL。通过 SSH 使用时，路径必须存在于运行 Pi 的机器上。

### 预览没有出现？

先等待图片解码。如果有需要保留的草稿，请先另行保存，然后在空白编辑器里运行 `/img-preview-status`。该命令会报告扩展是否启用、已列出的图片数量，以及上一次解码的结果，包括是否用了备用路径。它不会显示本地路径或文件名。

图片格式根据文件内容判断。支持 PNG、JPEG（自动应用 EXIF 方向信息）、静态 WebP 和 GIF 的第一帧。SVG、HEIC、动态 WebP 等不支持的格式及无法读取的文件会被跳过。

## 渲染方式

预览由带颜色的文本组成。每个上半方块字符 `▀` 用前景色表示上方像素，用背景色表示下方像素。颜色组合变化时，渲染器通过 SGR 转义序列设置这两种颜色。90×50 像素的预览占 90 列、25 行。只需终端支持 SGR 颜色，字体包含 `▀`（U+2580），并且有足够的显示空间。

| 颜色模式 | 预览效果 |
| --- | --- |
| 24 位色（`COLORTERM=truecolor`、iTerm2、Kitty、WezTerm、Ghostty、VS Code、Windows Terminal 或 `PI_TRUE_COLOR=1`） | 色彩接近原图 |
| 256 色（Apple Terminal、未检测到真彩支持的 `screen`/`tmux`、无法识别的终端或 `PI_TRUE_COLOR=0`） | 色彩映射到 xterm 调色板，渐变处可能出现色阶 |
| 无颜色（`NO_COLOR` 或 `TERM=dumb`） | 禁用预览 |

## 颜色与透明度

| 变量 | 默认值 | 取值 |
| --- | --- | --- |
| `PI_IMG_PREVIEW_COLOR` | `auto` | `auto`、`truecolor`、`256` |
| `PI_IMG_PREVIEW_BACKGROUND` | `#1e1e1e` | `#RRGGBB` |

如果自动检测选错了模式，可以设置 `PI_IMG_PREVIEW_COLOR=truecolor` 或 `PI_IMG_PREVIEW_COLOR=256`。两者都优先于 Pi 的 `PI_TRUE_COLOR` 设置。如果透明区域显示异常，请将预览背景色设为终端的背景色，例如白色背景可用 `PI_IMG_PREVIEW_BACKGROUND='#ffffff'`。设置 `NO_COLOR` 或 `TERM=dumb` 后，无论选择哪种颜色模式，预览都会关闭。

## 限制与开发

- 仅在交互式 TUI 中运行。每 300 ms 检查一次草稿，解码还需要额外时间。不轮询剪贴板，也不监视文件变化。在输出、JSON 或 RPC 模式下，不会定期检查草稿。
- 仅处理不超过 10 MiB 且不超过 1,600 万像素的普通文件。每个会话同时最多运行一个 Photon WASM 工作线程，解码时限为 5 秒。以只读方式打开文件，处理期间发生变化的文件不会显示。这些限制是防护措施，并不是安全沙箱。
- 按路径和文件元数据分别缓存 8 张解码后的图片和最多 32 条解码失败记录。最多扫描 32 个候选路径，草稿长度不得超过 65,536 个 UTF-16 代码单元。

```sh
npm run check
npm test
npm run demo
npm pack --dry-run --ignore-scripts
```

`npm run demo` 会在 `.demo/` 中生成测试图片，并使用同一个渲染器输出控件，但不会启动 Pi。参见源码仓库中的[验证指南](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/verification.md)和[终端手动测试清单](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/manual-testing.md)。

[MIT](LICENSE)。图片解码使用 Apache-2.0 许可的 [Photon](https://github.com/silvia-odwyer/photon)。标签布局使用 Pi 自带的 TUI 宽度工具。
