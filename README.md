# ux-browser-plugin
ux 体验监测平台的 浏览器插件

## 当前能力

第一版只提供一个功能：

- 点击插件图标后，复制当前窗口活动标签页 URL 会携带的 Cookie Header
- 成功时显示已复制的 Cookie 数量
- 剪贴板写入失败时，在 popup 中保留可手动复制的文本

## 本地开发

```bash
pnpm install
pnpm run typecheck
pnpm run test:unit
pnpm run test:e2e
pnpm run build
```

## Chrome 加载方式

1. 先执行 `pnpm run build`
2. 打开 Chrome 的 `chrome://extensions`
3. 打开右上角“开发者模式”
4. 点击“加载已解压的扩展程序”
5. 选择当前仓库下的 `dist` 目录

## 目录说明

- `src/`：扩展源码
- `tests/unit/`：纯逻辑单测
- `tests/e2e/`：扩展端到端测试
- `tests/fixtures/`：E2E 用到的本地测试服务与 Chromium 启动辅助
- `docs/superpowers/specs/`：设计文档
- `docs/superpowers/plans/`：实施计划
