# Chrome Cookie 复制插件设计文档

## 一、概述

本项目要为“体验监测”平台提供一个 Chrome 浏览器插件。第一版只做一个功能：

1. 用户打开一个已经登录的网站页面。
2. 用户点击插件图标。
3. 插件读取“当前页面 URL 实际会携带的 Cookie”。
4. 插件将其复制为标准 `Cookie` 请求头字符串，例如 `a=1; b=2`。
5. 插件在弹窗中展示成功或失败状态。

这里的语义必须精确：

- 第一版复制的是“当前标签页 URL 会匹配到的 Cookie”
- 不是“当前主域名下存储的全部 Cookie”
- 不支持用户手动切换目标域名

第一版不提供 JSON 输出，但代码组织会让“读取 Cookie”和“格式化输出”分离，便于未来扩展其他输出格式。这里仅承诺代码边界可扩展，不承诺未来 UI 交互已经提前设计完成。

## 二、目标

- 用户通过一次点击完成 Cookie 复制。
- 第一版只输出标准 `Cookie` header 字符串。
- 安装后尽量减少额外交互和配置成本。
- 通过 `<all_urls>` 支持任意站点，因为 `chrome.cookies.getAll({ url })` 需要目标 URL 的 host permission。
- 提供自动化验证，不把人工点测作为默认验收路径。

## 三、非目标

- 不直接把 Cookie 发送到“体验监测”平台。
- 不支持多种输出格式切换。
- 不支持选择当前页面以外的域名或范围更大的 Cookie 集合。
- 不记录历史复制结果，不落库，不持久化。
- 不在第一版处理 Chrome Web Store 上架要求。
- 不在第一版支持隐身模式。

## 四、用户体验

用户在一个已登录网页中点击插件图标后，弹窗立即启动复制流程，不再要求第二次点击。

弹窗包含以下几种状态：

- 加载中：正在读取当前页面 Cookie 并准备复制内容
- 成功：复制成功，并显示复制到的 Cookie 数量
- 失败：复制失败，并显示简短原因

如果出现“Cookie 已读取成功，但剪贴板写入失败”的情况，弹窗还需要把已生成的 Cookie 字符串显示在一个可选中的文本区域中，便于用户手动复制。

## 五、架构设计

本插件使用 Manifest V3。

第一版明确采用“仅 popup 执行”的架构，不引入 background service worker。原因是当前需求只是一个由用户点击触发的前台复制动作，不需要在后台持续运行。

这也意味着：

- 整个复制流程都发生在 popup 生命周期中
- 如果 popup 提前关闭，当前操作视为取消
- 第一版不保证在 popup 关闭后继续完成复制

### 5.1 Popup UI

Popup 是第一版唯一的用户界面。

职责：

- 在打开时立即触发复制流程
- 展示加载中、成功、失败三类状态
- 在成功时展示复制数量
- 在失败时展示错误原因
- 在剪贴板写入失败时展示可手动复制的字符串

### 5.2 复制流程主单元

这一层建议直接命名为 `copyCurrentTabCookies` 或 `CookieCopyPipeline`，不要再抽象成含义模糊的“service”。

职责：

- 获取“当前窗口中的活动标签页”
- 读取并校验标签页 URL
- 调用 `chrome.cookies.getAll({ url })` 获取与该 URL 匹配的 Cookie
- 将 Cookie 格式化为标准 header 字符串
- 写入系统剪贴板
- 返回 UI 所需的成功或失败结果

### 5.3 浏览器 API 适配层

这一层只负责薄封装浏览器 API，避免业务流程直接散落在 UI 代码中。

职责：

- 通过 `chrome.tabs` 获取当前窗口活动标签页
- 通过 `chrome.cookies` 读取 Cookie
- 通过 `navigator.clipboard` 写入剪贴板

## 六、权限模型

第一版在 `manifest.json` 中声明以下权限：

- `cookies`
- `activeTab`

并声明以下 host permission：

- `<all_urls>`

说明如下：

- `cookies` 是读取浏览器 Cookie 的前提条件
- `activeTab` 用于获取当前窗口中的活动标签页信息
- `chrome.cookies.getAll({ url })` 仅有 `cookies` 权限还不够，还要求目标 URL 对应的 host permission
- 第一版目标是对任意用户当前访问的站点都可用，因此需要 `<all_urls>`

这里要明确一点：

- `<all_urls>` 不是为了“省去域名配置”这么简单
- 它首先是 `cookies` API 的技术要求
- 同时它也确实带来更高的权限敏感度和审核摩擦

第一版默认不声明 `clipboardWrite`。实现优先使用 popup 中的 `navigator.clipboard.writeText()`；只有在真实浏览器行为验证后确认必须补充时，才考虑追加该权限。

## 七、数据语义与数据流

### 7.1 产品语义

第一版复制的是“当前标签页 URL 会匹配到的 Cookie”，即浏览器对这个 URL 计算后会带上的 Cookie 集合。

这意味着：

- 会受到 URL 的 scheme、host、path 等因素影响
- 不等同于“整个主域名下的全部 Cookie”
- 可能包含父域 Cookie，例如当前页面是 `https://app.example.com/path`，结果中可能包含 `.example.com` 域的 Cookie

### 7.2 运行流程

运行时流程如下：

1. 用户点击插件图标
2. Chrome 打开 popup
3. popup 自动触发复制流程
4. 插件读取当前窗口中的活动标签页
5. 插件校验该标签页 URL 是否属于可处理网页
6. 插件调用 `chrome.cookies.getAll({ url })`
7. 插件将结果格式化为 `name=value; name2=value2`
8. 插件将格式化结果写入系统剪贴板
9. popup 渲染成功或失败状态

### 7.3 输出格式

第一版输出必须满足以下约束：

- 使用 Cookie 对的格式：`name=value`
- 多个 Cookie 之间使用 `; ` 分隔
- 不添加尾部分号
- 不额外做 URL 编码
- 不额外做值转义
- 直接使用 Chrome 返回的 `name` 和 `value`

第一版只输出 Cookie header 中真正会发送的 cookie-pair，不输出以下元信息：

- `domain`
- `path`
- `httpOnly`
- `secure`
- `sameSite`
- `expirationDate`
- 其他调试或存储字段

### 7.4 顺序约定

第一版保持 Chrome 返回的原始顺序，不按名称重新排序。

原因：

- 这更接近浏览器真实的 Cookie 匹配与发送顺序
- Chrome 文档已说明 `getAll()` 的返回顺序具有规则性
- 额外排序会让输出结果偏离浏览器行为

## 八、错误处理

第一版需要显式处理以下错误场景。

### 8.1 不支持的页面

例如：

- `chrome://`
- `edge://`
- `about:blank`
- 扩展页面
- 其他非标准网页 URL

此时停止流程，并提示：

`当前页面不支持读取 Cookie`

### 8.2 当前页面没有 Cookie

当 `chrome.cookies.getAll({ url })` 返回空数组时，不复制空字符串，直接提示：

`当前页面没有可复制的 Cookie`

### 8.3 Cookie 读取失败

如果 Cookie API 调用失败，需要展示读 Cookie 失败，而不是笼统写成复制失败。

### 8.4 当前标签页查询失败

如果插件无法读取当前窗口中的活动标签页，例如浏览器 API 查询失败、窗口状态异常或权限相关问题，则需要显示明确失败状态，而不是误标记为 Cookie 读取失败。

该类错误与“当前页面没有 URL”不同，也与“Cookie API 读取失败”不同，应单独建模。

### 8.5 剪贴板写入失败

如果 Cookie 已经读取成功，但 `navigator.clipboard.writeText()` 失败：

- 要明确提示“读取成功但复制失败”
- 要展示可手动复制的 Cookie 字符串

### 8.6 Popup 中途关闭

如果用户在异步流程完成前关闭 popup，例如点击了其他区域导致 popup 失焦关闭，则当前操作视为取消。

第一版不引入 background service worker 作为兜底，因此不要求该操作在 popup 销毁后继续执行。

## 九、安全与隐私边界

第一版必须明确 Cookie 属于敏感凭证数据，尤其可能包含 session token、登录态标识和其他认证信息。

### 9.1 剪贴板风险

复制到系统剪贴板后，内容可能被以下对象访问或保留：

- 操作系统剪贴板历史
- 第三方剪贴板管理工具
- 跨设备剪贴板同步能力
- 当前设备上的其他本地应用

因此文档必须明确提示：

- 用户应知晓复制出的 Cookie 具有敏感性
- 剪贴板内容可能在插件外部被保留

第一版不做自动清空剪贴板。原因是这会引入新的时序问题，也可能误清除用户之后主动复制的其他内容。

所以这是一条明确的已知风险，第一版不处理。

### 9.2 访问控制边界

第一版不增加插件内的二次认证，不做 PIN、密码或生物识别校验。

边界假设如下：

- 用户已经登录浏览器和目标站点
- 用户自行负责操作系统会话安全
- 共享电脑、离席未锁屏等场景不在第一版防护范围内

换句话说，点击插件图标本身就是唯一授权动作。

## 十、多窗口与隐身模式

### 10.1 多窗口语义

第一版的“当前标签页”明确指：

- 当前触发 popup 的那个浏览器窗口中的活动标签页

也就是说，若用户同时打开多个窗口，插件只处理当前窗口里的 active tab，而不是其他窗口的标签页。

### 10.2 隐身模式

第一版明确不支持隐身模式。

因此：

- 不需要在当前设计中引入 `incognito: "split"` 或 `incognito: "spanning"` 的决策
- 不需要处理隐身 Cookie store 的 `storeId`
- 不需要为隐身窗口单独设计测试路径

如果未来要支持隐身模式，再单独设计对应的 manifest、store 语义和测试方案。

## 十一、自动化测试策略

第一版默认验收方式是自动化验证，不把人工手动点测当作完成标准。

### 11.1 单元测试

单元测试覆盖纯逻辑部分：

- Cookie 数组格式化为标准 header 字符串
- 空 Cookie 列表的处理
- URL 支持性判断
- 错误类型到 UI 状态的映射

### 11.2 端到端测试

使用 Playwright 加载未打包扩展，并通过持久化 Chromium context 运行测试。

这里要明确：

- 不假定系统 Chrome 适合做 side-loaded extension 自动化
- 使用 Playwright 官方支持的扩展测试方式
- 剪贴板断言要作为早期 PoC 验证点，而不是最后才发现兼容性问题

### 11.3 测试服务器

测试目录中的 `cookie-test-server.ts` 不是手工辅助工具，而是自动化测试夹具的一部分。

它需要满足这些要求：

- 由测试 harness 在测试开始前自动启动
- 在测试结束后自动关闭
- 提供一个会设置多条确定性 Cookie 的页面
- 提供一个不会设置 Cookie 的页面
- 在需要时提供用于验证异常路径的页面

测试时优先使用独立 browser context，让 Cookie 状态随着 context 关闭自动清理，降低测试间污染风险。

### 11.4 E2E 验证范围

端到端测试至少覆盖：

- 有多个 Cookie 的成功复制路径
- 没有 Cookie 的失败路径
- 不支持页面的失败路径
- 剪贴板写入失败时的手动复制兜底展示

断言至少覆盖：

- popup 状态文本
- 成功场景下的剪贴板内容
- 失败场景下是否展示正确提示

## 十二、构建工具链

由于项目使用 TypeScript，第一版必须包含明确的构建步骤，不能直接把 `.ts` 文件原样交给 Chrome 加载。

推荐选择：

- `Vite`

原因：

- 对 popup 页面和静态资源的处理足够简单
- 输出未打包扩展目录比较直接
- 与 Playwright 联动成本较低

`esbuild` 也可以，但实现计划里必须先明确只选一种，不要在编码时再临时决定。

## 十三、建议目录结构

```text
src/
  manifest.json
  popup/
    popup.html
    popup.ts
    popup.css
  core/
    copyCurrentTabCookies.ts
    formatters.ts
    errors.ts
  adapters/
    tabs.ts
    cookies.ts
    clipboard.ts
tests/
  e2e/
    extension.spec.ts
  fixtures/
    cookie-test-server.ts
```

说明：

- 如果最终实现不采用 typed error，也可以移除 `errors.ts`
- 如果保留 `errors.ts`，建议只定义少量清晰的领域错误类型，例如：
  - `UnsupportedPageError`
  - `NoCookiesError`
  - `CookieReadError`
  - `ClipboardWriteError`

## 十四、未来扩展边界

第一版只保留“输出格式化逻辑可扩展”的代码边界，不提前承诺未来 UI 交互。

这意味着未来如果要支持 JSON 输出：

- 可以复用当前的 Cookie 读取流程
- 可以新增新的 formatter
- 但 popup 是否改成有格式选择器、是否仍然自动执行，需要单独做产品与交互设计

不在第一版中提前承诺这些 UI 方案。

## 十五、验收标准

当以下条件全部满足时，第一版视为完成：

- 点击插件图标后，能够对当前窗口中的活动标签页执行复制流程
- 在正常网页中，复制结果格式严格为 `name=value; name2=value2`
- 多个 Cookie 使用 `; ` 分隔
- 结果没有尾部分号
- 输出直接使用 Chrome 返回的 `name` 和 `value`，不做额外编码
- 插件声明 `cookies`、`activeTab` 和 `<all_urls>`
- popup 打开后自动执行复制，不要求第二次点击
- 成功状态显示复制到的 Cookie 数量
- 不支持页面会展示清晰失败状态
- 无 Cookie 页面会展示清晰失败状态
- 剪贴板写入失败时，popup 仍展示可手动复制的 Cookie 字符串
- 如果 popup 提前关闭，当前操作允许被取消，不要求后台继续完成
- 单元测试通过
- Playwright 端到端测试通过
