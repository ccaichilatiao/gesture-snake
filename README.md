# Gesture Snake / 手势贪吃蛇

一个使用摄像头手部追踪进行控制的实时互动贪吃蛇，专为 MacBook Air M1 和户外招生展示设计。

A real-time gesture-controlled Snake game built for the built-in camera on an Apple M1 MacBook Air and outdoor recruitment displays.

## 中文说明

### 项目概览

项目仅使用 MacBook Air 的内置屏幕和 720p 摄像头。玩家移动食指尖控制蛇的转向，蛇按照自身速度自动前进；吃到奖励后蛇会变长并加速。支持亮色/暗色主题、全屏半透明人像和键盘与手势同时使用。

主要特性：

- 本地实时手部关键点识别，不录制、不保存、不上传摄像头画面。
- 食指尖方向控制转向，蛇自动巡航，速度随得分提升。
- 键盘与手势可以在同一局内热切换；按住方向键时键盘临时优先，松开后手势接管。
- 全屏半透明人像，可在 0%～85% 范围内调整透明度。
- 亮色户外科技 HUD 与暗色室内主题，可切换并记住上次选择。
- 单手锁定、第二只手忽略、双手交叠保护和丢手恢复。
- 全屏游戏区域、实体边界、边缘接触即计分和失败后返回首页。

### 本地运行

环境要求：

- macOS
- Node.js 22 或兼容版本
- npm
- 支持 WebGL 的 Chrome 浏览器

```bash
npm install
npm run dev
```

打开终端显示的本地地址，例如：

```text
http://localhost:4173/
```

首次启动时允许浏览器访问摄像头。正式展示建议全屏运行。

常用命令：

```bash
npm test       # 运行自动化测试
npm run check  # TypeScript 类型检查
npm run build  # 生产构建
npm run preview
```

### 操作方式

| 输入 | 操作 |
| --- | --- |
| 手势 | 食指尖相对画面中心的位置控制蛇的转向 |
| 键盘 | 方向键控制方向，可随时与手势切换 |
| 暂停 | `Space` |
| 返回首页 | `R` |
| 切换主题 | 右上角主题按钮或 `T` |

规则：

- 蛇会持续自动前进。
- 蛇头碰到屏幕边界或自身时结束，并直接返回首页。
- 下一次游戏必须重新点击“开始游戏”，避免继承上一局状态。
- 手完全离开摄像头视场时，追踪会暂时丢失。

### 展示设置

- 默认使用亮色主题，适合遮阳棚和强环境光。
- 右上角可切换到暗色主题。
- 人像透明度会保存在本机。
- 即使有遮阳棚，也应避免阳光直射屏幕和摄像头，并保持电脑底部通风。

### 离线运行

运行时不依赖 CDN、远程字体或在线模型。

首次安装依赖和构建可能需要网络；完成后，手部模型、WASM、音效和应用资源都由本地提供。正式展示前建议断网启动一次进行确认。

### 技术栈

- TypeScript
- Vite
- Canvas 2D
- MediaPipe Hands
- Vitest

### 项目结构

```text
.
├── docs/                     # Product requirements
├── public/mediapipe-hands/   # Generated local hand-tracking assets
├── scripts/                  # Asset synchronization scripts
├── src/
│   ├── camera.ts             # Camera lifecycle
│   ├── hand-tracker.ts       # Hand tracking and overlay
│   ├── gesture-controller.ts # Hand locking and loss recovery
│   ├── finger-steering.ts    # Fingertip input mapping
│   ├── input-router.ts       # Keyboard/gesture handoff
│   ├── game.ts               # Snake game core
│   ├── renderer.ts           # Canvas renderer and themes
│   └── main.ts               # Application orchestration
├── index.html
└── package.json
```

### 隐私

摄像头帧仅在设备本地内存中处理：

- 不写入磁盘
- 不上传网络
- 不生成照片或录像
- 不需要账号

### 文档

- [产品需求与功能模块说明书](docs/PRODUCT_REQUIREMENTS.md)

---

## English

### Overview

Gesture Snake uses the built-in MacBook Air camera to track the player's index fingertip. The fingertip position steers the snake, while the snake moves automatically. Eating rewards increases both snake length and movement speed.

Key features:

- Fully local MediaPipe hand tracking with no recording or upload.
- Fingertip-position steering with automatic forward movement.
- Seamless keyboard and gesture handoff during the same round.
- Full-screen, adjustable-opacity camera portrait.
- Persistent light and dark technology HUD themes.
- Single active hand lock, ignored secondary hand and safe reacquisition.
- Full-screen playfield, solid boundaries and return-to-home after failure.

### Requirements

- macOS
- Node.js 22 or a compatible version
- npm
- A WebGL-capable Chrome browser
- Built-in or connected camera

### Getting Started

```bash
npm install
npm run dev
```

Open the local URL printed by Vite, then grant camera permission when prompted.

Useful commands:

```bash
npm test
npm run check
npm run build
npm run preview
```

### Controls

| Input | Action |
| --- | --- |
| Gesture | Move the index fingertip relative to the center to steer |
| Keyboard | Arrow keys; can take over at any time |
| Pause | `Space` |
| Return home | `R` |
| Theme | Top-right button or `T` |

The snake moves continuously. Hitting the screen boundary or its own trail ends the round and returns to the home screen. The next round must be started manually.

### Offline Use

The application does not request remote fonts, CDNs or online model files at runtime.

An internet connection may be required for the initial `npm install`. After that, the hand-tracking model, WASM runtime and application assets are served locally. Test one offline launch before an exhibition.

### Privacy

All camera processing happens locally in the browser. Frames are not stored, uploaded or used for analytics.

### Project Documentation

- [Product Requirements and Functional Modules](docs/PRODUCT_REQUIREMENTS.md)

## Git Workflow

- `main` contains reviewable, buildable versions.
- Features and fixes are developed on `codex/*` branches.
- Every change is tested, reviewed, committed and merged through Git.
- Stable demo versions should be tagged, for example `v0.1.0`.

## License

No license has been selected yet. Add an explicit license before accepting external contributions.
