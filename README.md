# 手势贪吃蛇

面向机构户外招生展示的手势互动贪吃蛇项目。首版仅使用 MacBook Air M1 的内置屏幕和 720p 摄像头，在遮阳环境下以亮色科技 HUD、全屏可调透明人像、全屏游戏区域、食指位置转向、自动巡航、双手安全隔离和本地隐私处理为核心。

## 项目文档

- [产品需求与功能模块说明书](docs/PRODUCT_REQUIREMENTS.md)

## 当前状态

手势与键盘可玩原型开发中。手部模型和 WASM 随 npm 依赖安装到本地，运行时不需要外部模型下载。

## 本地运行

```bash
npm install
npm run dev
```

在 Chrome 中打开终端显示的本地地址。首次启动手势追踪时需要允许摄像头权限；方向键可以随时作为备用控制。

界面右上角可以切换 LIGHT / DARK 主题；户外默认使用亮色模式，主题选择会保存在本机。

```bash
npm test
npm run build
```

## Git 工作约定

- `main` 保持可构建、可展示。
- 每个功能或修复从 `main` 创建独立 `codex/` 分支。
- 提交前检查差异、运行测试并完成 Review。
- 稳定展示版本使用 Git 标签，异常功能使用 `git revert` 回滚。

完整规范见[需求文档](docs/PRODUCT_REQUIREMENTS.md)第 13 节。
