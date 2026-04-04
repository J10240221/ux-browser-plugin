# Cookie 复制插件实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**目标：** 实现一个 Chrome MV3 插件，在用户点击图标后自动复制当前窗口活动标签页 URL 会匹配到的 Cookie header 字符串，并通过自动化测试完成验收。

**架构：** 采用 popup-only 的 MV3 架构，不引入 background service worker。核心流程拆成 popup UI、复制流程主单元、浏览器 API 适配层和自动化测试夹具，先用 Vitest 完成纯逻辑测试，再用 Playwright 打通真实浏览器扩展集成链路。

**技术栈：** TypeScript、Vite、Vitest、Chrome Extension Manifest V3、Playwright

---

## 文件规划

本计划默认创建或修改以下文件：

- 创建：`package.json`
- 创建：`tsconfig.json`
- 创建：`tsconfig.node.json`
- 创建：`vite.config.ts`
- 创建：`vitest.config.ts`
- 创建：`playwright.config.ts`
- 创建：`src/manifest.json`
- 创建：`src/popup/popup.html`
- 创建：`src/popup/popup.ts`
- 创建：`src/popup/popup.css`
- 创建：`src/core/copyCurrentTabCookies.ts`
- 创建：`src/core/formatters.ts`
- 创建：`src/core/errors.ts`
- 创建：`src/adapters/tabs.ts`
- 创建：`src/adapters/cookies.ts`
- 创建：`src/adapters/clipboard.ts`
- 创建：`tests/unit/formatters.test.ts`
- 创建：`tests/unit/copyCurrentTabCookies.test.ts`
- 创建：`tests/e2e/extension.spec.ts`
- 创建：`tests/fixtures/cookie-test-server.ts`

说明：

- 如果实现中确认不需要 `errors.ts`，可以在执行时删去该文件并同步收缩计划。
- `popup.ts` 负责驱动流程和渲染状态，但不直接编写 Chrome API 调用细节。
- `copyCurrentTabCookies.ts` 负责串联 URL 校验、Cookie 读取、格式化、写入剪贴板和结果返回。
- `copyCurrentTabCookies.ts` 必须把完整的 `tab.url` 原样传给 Cookie 读取层，不允许在第一版中裁剪为 `origin`。

### Task 1: 初始化工具链与脚本

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `tsconfig.node.json`
- Create: `vite.config.ts`
- Create: `vitest.config.ts`
- Create: `playwright.config.ts`

- [ ] **Step 1: 写出最小项目配置**

在 `package.json` 中定义最小依赖与脚本：

```json
{
  "name": "ux-browser-plugin-helper",
  "private": true,
  "type": "module",
  "devDependencies": {
    "@playwright/test": "<latest-compatible>",
    "@types/chrome": "<latest-compatible>",
    "@types/node": "<latest-compatible>",
    "typescript": "<latest-compatible>",
    "vite": "<latest-compatible>",
    "vitest": "<latest-compatible>"
  },
  "scripts": {
    "build": "vite build",
    "typecheck": "tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit",
    "test:unit": "vitest run",
    "test:e2e": "playwright test --project=e2e",
    "test": "vitest run && playwright test"
  }
}
```

- [ ] **Step 2: 运行依赖安装**

Run: `pnpm install`
Expected: 依赖安装成功，生成锁文件

- [ ] **Step 3: 写出 TypeScript 与 Vite 配置**

要求：

- `tsconfig.json` 只覆盖扩展源码和测试源码，不把 Node 配置环境与浏览器运行时混在一起
- `tsconfig.node.json` 单独覆盖 `vite.config.ts`、`vitest.config.ts`、`playwright.config.ts`
- `vite.config.ts` 明确面向 Chrome extension 的构建基线，而不是普通 Web App 默认入口
- `vitest.config.ts` 用于 `tests/unit`
- `playwright.config.ts` 为 `tests/e2e` 提供扩展测试基线

- [ ] **Step 4: 运行一次空构建验证配置可用**

Run: `pnpm build`
Expected: 构建命令可执行；如果因尚未创建 popup/manifest 源文件而失败，报错应明确指向缺失入口，而不是工具链配置错误

- [ ] **Step 5: 提交**

```bash
git add package.json tsconfig.json tsconfig.node.json vite.config.ts vitest.config.ts playwright.config.ts pnpm-lock.yaml
git commit -m "chore: initialize extension toolchain"
```

### Task 2: 写 Cookie 格式化与错误模型的失败测试

**Files:**
- Create: `src/core/formatters.ts`
- Create: `src/core/errors.ts`
- Test: `tests/unit/formatters.test.ts`

- [ ] **Step 1: 先写格式化测试**

```ts
import { describe, expect, it } from "vitest";
import { formatAsCookieHeader } from "../../src/core/formatters";

describe("formatAsCookieHeader", () => {
  it("formats cookie pairs with semicolon-space separators", () => {
    expect(
      formatAsCookieHeader([
        { name: "a", value: "1" },
        { name: "b", value: "2=3" }
      ])
    ).toBe("a=1; b=2=3");
  });

  it("returns empty string for empty cookie list", () => {
    expect(formatAsCookieHeader([])).toBe("");
  });
});
```

- [ ] **Step 2: 运行单测确认失败**

Run: `pnpm test:unit -- tests/unit/formatters.test.ts`
Expected: FAIL，提示目标模块或函数不存在

- [ ] **Step 3: 实现最小格式化逻辑**

```ts
export type CookieLike = { name: string; value: string };

export function formatAsCookieHeader(cookies: CookieLike[]): string {
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}
```

`errors.ts` 中只定义一组最小错误码或错误常量，不要再引入抛异常和返回状态混用的两套风格。推荐：

```ts
export type CopyErrorCode =
  | "unsupported-page"
  | "missing-tab-url"
  | "active-tab-query-failed"
  | "no-cookies"
  | "cookie-read-failed"
  | "clipboard-write-failed";
```

- [ ] **Step 4: 运行单测确认通过**

Run: `pnpm test:unit -- tests/unit/formatters.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/core/formatters.ts src/core/errors.ts tests/unit/formatters.test.ts
git commit -m "feat: add cookie header formatter"
```

### Task 3: 写复制流程主单元的失败测试

**Files:**
- Create: `src/core/copyCurrentTabCookies.ts`
- Test: `tests/unit/copyCurrentTabCookies.test.ts`

- [ ] **Step 1: 先写复制流程测试**

测试至少覆盖：

- 正常 URL + 多个 Cookie 时返回成功结果与 cookie 数量
- `tab.url` 缺失时返回明确错误
- 当前标签页查询失败时返回明确错误
- 非网页 URL 时返回明确错误
- 空 Cookie 列表时返回明确错误
- 剪贴板写入失败时返回可回填到 UI 的手动复制内容

示例：

```ts
it("copies cookies for the active tab url", async () => {
  const result = await copyCurrentTabCookies({
    getActiveTab: async () => ({ url: "https://example.com/app" }),
    getCookiesForUrl: async () => [
      { name: "sid", value: "abc" },
      { name: "token", value: "x=y" }
    ],
    writeText: async () => {}
  });

  expect(result.status).toBe("success");
  expect(result.text).toBe("sid=abc; token=x=y");
  expect(result.count).toBe(2);
});
```

- [ ] **Step 2: 运行单测确认失败**

Run: `pnpm test:unit -- tests/unit/copyCurrentTabCookies.test.ts`
Expected: FAIL，提示流程模块不存在

- [ ] **Step 3: 实现最小流程**

实现要求：

- 校验 URL 协议，仅允许 `http:` 与 `https:`
- 只接收当前窗口 active tab 的 `url`
- 必须把完整 `tab.url` 原样传给 `getCookiesForUrl(url)`，不能降级成 `origin`
- 使用注入依赖，而不是在单测里直接访问 `chrome`
- 成功结果至少包含 `status`、`text`、`count`
- 所有失败路径统一走 result object，至少包含 `status`、`errorCode`，剪贴板失败时还要返回 `text`

- [ ] **Step 4: 运行单测确认通过**

Run: `pnpm test:unit -- tests/unit/copyCurrentTabCookies.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/core/copyCurrentTabCookies.ts tests/unit/copyCurrentTabCookies.test.ts
git commit -m "feat: add cookie copy pipeline"
```

### Task 4: 实现浏览器 API 适配层

**Files:**
- Create: `src/adapters/tabs.ts`
- Create: `src/adapters/cookies.ts`
- Create: `src/adapters/clipboard.ts`
- Modify: `src/core/copyCurrentTabCookies.ts`

- [ ] **Step 1: 为适配层补充接口测试或契约注释**

至少明确这些函数签名：

```ts
export async function getCurrentWindowActiveTab(): Promise<{ url?: string }>;
export async function getCookiesForUrl(url: string): Promise<Array<{ name: string; value: string }>>;
export async function writeTextToClipboard(text: string): Promise<void>;
```

- [ ] **Step 2: 实现 `tabs.ts`**

要求：

- 使用 `chrome.tabs.query({ active: true, currentWindow: true })`
- 若没有 tab 或没有 URL，交由上层流程判定为错误
- 若浏览器 API 查询本身失败，需要向上层传播，由主流程映射为单独的标签页查询失败错误

- [ ] **Step 3: 实现 `cookies.ts` 与 `clipboard.ts`**

要求：

- `cookies.ts` 包装 `chrome.cookies.getAll({ url })`，其中 `url` 必须是完整 `tab.url`
- `clipboard.ts` 包装 `navigator.clipboard.writeText(text)`

- [ ] **Step 4: 将主流程接入真实适配层**

要求：

- 默认导出一个使用真实浏览器适配器的入口
- 保留注入依赖的测试入口，避免破坏单测

- [ ] **Step 5: 运行单元测试**

Run: `pnpm test:unit`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add src/adapters/tabs.ts src/adapters/cookies.ts src/adapters/clipboard.ts src/core/copyCurrentTabCookies.ts
git commit -m "feat: add browser adapters"
```

### Task 5: 实现 popup 页面与状态渲染

**Files:**
- Create: `src/popup/popup.html`
- Create: `src/popup/popup.ts`
- Create: `src/popup/popup.css`

- [ ] **Step 1: 先写 popup 状态映射的小测试或最小 DOM 约定**

约定页面至少包含：

- 状态文本区域
- Cookie 数量区域
- 手动复制文本区域

- [ ] **Step 2: 写 popup HTML 与样式骨架**

要求：

- 页面加载后立即执行逻辑
- 默认只显示一个紧凑状态面板
- 手动复制文本区域默认隐藏

- [ ] **Step 3: 实现 popup.ts**

要求：

- 调用真实复制流程
- 根据结果渲染成功、失败、剪贴板失败状态
- 成功时显示 `已复制 N 个 Cookie`
- 剪贴板失败时显示文本区域
- 文案中提示 Cookie 含敏感信息

- [ ] **Step 4: 运行构建验证 popup 资源可打包**

Run: `pnpm build`
Expected: PASS，输出 `dist` 目录，包含 popup 页面和可加载的扩展文件

- [ ] **Step 5: 提交**

```bash
git add src/popup/popup.html src/popup/popup.ts src/popup/popup.css
git commit -m "feat: add popup ui"
```

### Task 6: 编写 Manifest V3 与扩展打包输出

**Files:**
- Create: `src/manifest.json`
- Modify: `vite.config.ts`

- [ ] **Step 1: 先写 manifest 内容**

必须包含：

- `manifest_version: 3`
- `name`
- `version`
- `action.default_popup`
- `permissions: ["cookies", "activeTab"]`
- `host_permissions: ["<all_urls>"]`
- 明确 `icons` 决策：要么提供占位 icon，要么在 manifest 中暂不设置并在实现说明里注明接受默认图标

- [ ] **Step 2: 配置构建输出把 manifest 一并复制到 dist**

要求：

- `dist/manifest.json` 可直接被 Chrome 加载
- popup 页面路径与 manifest 保持一致
- 明确采用哪种方案把 manifest 纳入产物：Vite 插件或最小自定义复制逻辑，不能留成隐含行为

- [ ] **Step 3: 运行构建并验证输出结构**

Run: `pnpm build`
Expected: PASS，`dist/manifest.json`、popup HTML、打包 JS/CSS 都存在

- [ ] **Step 4: 提交**

```bash
git add src/manifest.json vite.config.ts
git commit -m "feat: add extension manifest"
```

### Task 7: 搭建 E2E 测试夹具服务器

**Files:**
- Create: `tests/fixtures/cookie-test-server.ts`
- Modify: `playwright.config.ts`

- [ ] **Step 1: 先写夹具接口约定**

测试服务器至少要提供：

- `/with-cookies`：设置多条确定性 Cookie 并返回页面
- `/without-cookies`：不设置 Cookie
- 一个用于异常路径验证的页面或辅助方法

- [ ] **Step 2: 实现本地测试服务器**

要求：

- 使用 Node 原生 `http` 即可，保持最小依赖
- Cookie 值固定，方便断言
- 服务端口可配置，避免端口冲突

- [ ] **Step 3: 将测试服务器接入 Playwright 生命周期**

要求：

- 测试启动前自动启动
- 测试结束后自动关闭
- 在 E2E 运行前自动执行一次扩展构建，确保测试总是使用最新的 `dist/`
- 为扩展测试准备持久化 Chromium context 的夹具，而不是默认 `browser.newContext()`
- 在夹具中明确扩展加载参数：
  - `--disable-extensions-except=<dist>`
  - `--load-extension=<dist>`
- 明确 E2E 使用 headful 模式
- 明确在需要读取剪贴板的页面上授予 `clipboard-read` 权限，或在夹具层实现等价的稳定读取方案

- [ ] **Step 4: 单独运行测试夹具验证**

Run: `pnpm test:e2e -- --grep "fixture smoke"`
Expected: 至少能访问测试页面；如果此时测试文件尚未完成，可以先补一个最小 smoke case

- [ ] **Step 5: 提交**

```bash
git add tests/fixtures/cookie-test-server.ts playwright.config.ts
git commit -m "test: add cookie fixture server"
```

### Task 8: 编写扩展端到端测试

**Files:**
- Create: `tests/e2e/extension.spec.ts`

- [ ] **Step 1: 先写成功路径的失败测试**

测试步骤：

- 启动带扩展的持久化 Chromium context
- 使用最新构建出的 `dist/` 目录加载扩展
- 打开 `/with-cookies`
- 触发扩展 popup
- 断言 popup 显示成功状态
- 通过已授予权限的页面读取剪贴板，并断言内容等于预期字符串

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm test:e2e -- tests/e2e/extension.spec.ts -g "成功复制"`
Expected: FAIL，直到扩展完整可加载

- [ ] **Step 3: 补全失败路径测试**

至少补：

- 无 Cookie 页面
- 不支持页面
- `tab.url` 缺失路径
- 剪贴板失败后展示手动复制文本

- [ ] **Step 4: 运行完整 E2E**

Run: `pnpm test:e2e`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add tests/e2e/extension.spec.ts
git commit -m "test: add extension e2e coverage"
```

### Task 9: 收尾验证与文档同步

**Files:**
- Modify: `docs/superpowers/specs/2026-04-02-cookie-copy-extension-design.md`（仅在实现与设计有必要偏差时）

- [ ] **Step 1: 运行完整验证**

Run: `pnpm test`
Expected: 全部 PASS

- [ ] **Step 2: 运行最终构建**

Run: `pnpm build`
Expected: PASS

- [ ] **Step 3: 检查实现是否符合 spec**

核对点：

- popup-only 架构是否成立
- 是否未声明 `clipboardWrite`
- 是否未支持隐身模式
- 成功态是否显示 Cookie 数量
- 失败态是否暴露手动复制内容

- [ ] **Step 4: 如有必要，微调 spec 文案**

只允许修正实现中证明需要更精确表述的地方，不允许扩 scope。

- [ ] **Step 5: 提交**

```bash
git add .
git commit -m "feat: finish cookie copy extension"
```
