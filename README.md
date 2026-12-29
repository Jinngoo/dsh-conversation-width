# @jinngoo/dsh-conversation-width

DSH Web UI 插件：**把会话内容列加宽，并在输入框下方给出一个宽度滑杆**。
Widens the Harness Web conversation content column and adds a width slider under the composer.

![输入框下方的宽度控件：双向箭头图标 + 滑杆 + 当前宽度 1080px](docs/dock-width.png)

> 截图：暗色主题，dock 里的 `⇔ [滑杆] 1080px` 固定宽度状态（右侧是 Harness 自带的上下文计量）。

## 它做什么

- 把 Conversation 主体（`[data-conversation-content]` 的 `.body`）上的内容宽度轴固定为滑杆值（默认 `1600px`）：
  `--dsh-chat-content-width-resolved` 与 `--dsh-chat-content-width` 两个长度轴，以及 0.4 里用户气泡/提问回复
  改读的上限 `--dsh-chat-bubble-max-width`（按宿主公式跟随列宽）。正文列、输入框卡片、问题/审批/计划卡片一起变宽。
- 在输入框下方（`conversation.composer.dock`，即「Ambient entries below the composer card」）
  放一个扁平控件：`⇔ [滑杆] ⟨1600px / 自动⟩`（14px 图标 + 滑杆 + 当前值/模式）。
- 外观对齐宿主自己的 dock 条目规范（`ui-chat` 的耗时/用量胶囊、`ui-conversation` 的上下文计量）：
  透明底、`label-tertiary`、悬停才出 `interactive-bg-hover`、`--dsw-radius-sm`、
  `--dsh-content-font-size-secondary` 字号、等宽数字。控件名与操作说明放在滑杆的 `title` / 按钮的 `aria-label` 里。
- 模式按钮显示当前状态：固定时显示 `1600px`（`aria-pressed=true`，`label-primary`），自动时显示 `自动`。
  拖动滑杆 = 固定为该宽度；点模式按钮 = 两种模式互切。两种模式下控件都可操作，
  不存在「卡在某一态出不来」。
- `自动` 即回到 Harness 内置行为（默认 `clamp(680px, 列宽×0.64, 880px)`，正文两侧的拖拽手柄重新可用）。

## 兼容性

| 本仓库版本 | 声明兼容的 DSH | 说明 |
|---|---|---|
| **0.3.0（当前源码）** | `^0.4.0-rc.1` | 已对照 0.4.0-rc.1 源码与运行时核对；宽度轴仍注入 Conversation 主体，并按 0.4 新语义接管 `--dsh-chat-bubble-max-width` |
| 0.2.0（仅本地历史） | `^0.3.0-rc.2` | 只适用于 0.3.x；基于 0.3.0-rc.2 核对，面对 0.4.0 会被 `engines.dsh` 拒绝 |
| 0.1.x（npm 上已发布） | `^0.2.0-rc.1` | 只适用于 0.2.x；**不支持 0.3/0.4**，会被新版 `engines.dsh` 校验以 `incompatible-version` 拒绝 |

`engines.dsh` 是 DSH 判定插件兼容性的唯一依据（声明了它就不再检查 `@deepseek-ai/dsh*` peer）；
含预发布版本的匹配规则下 `^0.4.0-rc.1` = `>=0.4.0-rc.1 <0.5.0-0`：覆盖 0.4.0-rc.1、后续 0.4.0-rc.x、
正式版 0.4.0 与 0.4.x，排除 0.5.0。`engines.node` 同步为 `^24.22.3 || >=26.13.1`（与 DSH 0.4.0-rc.1 根 `package.json` 一致）。

## 安装（本地源码，DSH 0.4）

当前 0.3.0 只存在于本地源码；npm 上的 `@jinngoo/dsh-conversation-width@latest` 仍是 0.1.3（只兼容 0.2），
**不要**用 `dsh plugin add @jinngoo/dsh-conversation-width` 安装 npm 版本。请以本地目录 / `link:` 接入 profile：

```bash
# 克隆后从工作区目录安装；本地目录安装以 link: 方式直接跑工作区代码
git clone git@github.com:Jinngoo/dsh-conversation-width.git
dsh plugin --profile <profile> add <克隆目录的绝对路径>
```

或在 profile 的 `package.json` 里用 `link:` 指向本目录（本地目录安装直接链接工作区，`files` 不裁剪它）。
装完 / 改完源码后**刷新页面**（新的 Client 产物需要重新加载 Web 资产；只改了 `client.js` 也需刷新或重载插件）。
卸载：

```bash
dsh plugin --profile <profile> remove @jinngoo/dsh-conversation-width
```

## 机制（为什么这么写）

DSH 0.4.0-rc.1 的宽度轴仍由 Conversation 主体元素自己派生（`ui-conversation/src/client/skeleton/ConversationRoot.module.css:558-622`），
该元素同时带着 `data-conversation-content`（`skeleton/ConversationContent.tsx:202-211`）：

```css
/* 0.4.0-rc.1：先注册成不继承的 <length>，再给正文/输入卡片一个可继承别名 */
@property --dsh-chat-content-width-resolved { syntax: '<length>'; inherits: false; initial-value: 0px; }
@property --dsh-chat-content-width-min { syntax: '<length>'; inherits: false; initial-value: 0px; }

.body {
  --dsh-chat-content-width-resolved: var(
    --dsh-chat-user-width,
    clamp(680px, calc(var(--dsh-conversation-column-width) * 0.64), 880px)
  );
  --dsh-chat-content-width: var(--dsh-chat-content-width-resolved);
  --dsh-composer-card-max-width: calc(var(--dsh-chat-content-width) + 32px);
  --dsh-chat-content-width-min: clamp(640px, calc(680px - var(--dsh-chat-user-width, 0px)), 680px);
  --dsh-chat-bubble-max-width: max(70.2%, calc(var(--dsh-chat-content-width-min) * 0.702));
  /* end-reserve / 会话面板停靠让位只读 --…-resolved（同文件 :600-612） */
}
```

`--dsh-chat-user-width` 是宿主拖拽手柄写的行内偏好（`ConversationWidthControls.tsx:183-190,207-217`），
从 `:root` / `body` 继承下来的值压不过主体自己的声明。所以本插件用更高优先级的样式表规则直接改主体上的轴：

```css
html [data-conversation-content]{
  --dsh-chat-content-width-resolved:1600px;
  --dsh-chat-content-width:1600px;
  --dsh-chat-bubble-max-width:max(70.2%,calc(var(--dsh-chat-content-width-min) * 0.702))
}
html [data-width-handle]{display:none}
```

### 0.4 的消息列变量重置为什么不影响本插件

`v0.4.0-alpha.2/transcript-width-variables` 的破坏性变更：Chat 的消息列给列内内容重置两个内容宽度变量
（`ui-chat/src/client/chat/ChatView.module.css:89-95`）：

```css
.column { position: relative; max-width: var(--dsh-chat-content-width); width: 100%; margin: 0 auto; ... }
/* The column applies the width; nothing inside it reads the two lengths. */
.column > * {
  --dsh-chat-content-width: initial;
  --dsh-composer-card-max-width: initial;
}
```

因此在 `conversation.chat.node` 或消息内其他 slot 渲染的内容里，`var(--dsh-chat-content-width)` /
`var(--dsh-composer-card-max-width)` 只会取回退值（没有回退值的声明失效）。本插件两处都不在此列：

- 控件注册到 `conversation.composer.dock`（`ui-conversation/src/client/skeleton/InputBar.tsx:606-608`），
  不在消息列内；控件本身不读这两个变量。
- 宽度控制来自 `WidthDock` 输出的全局 `<style>`，规则选择器是 `html [data-conversation-content]`，
  命中主体 `.body` 本身（0-1-1），而宿主 `.body` / `.embeddedBody` 是 0-1-0；**靠优先级就赢，不需要
  `!important`**；也不写宿主行内 `--dsh-chat-user-width`，所以切回「自动」时宿主自己记着的拖拽宽度
  （`dsh.conversation.contentWidth`）原样恢复。
- `.column > *` 只重置列的子级，`.column` 自己的 `max-width: var(--dsh-chat-content-width)` 仍从主体继承
  被覆盖的 1600px；输入卡片在消息列之外（`InputBar.module.css:54-63`），`--dsh-composer-card-max-width`
  由主体上的 1600px 别名算出 1632px。0.4.0-rc.1 的 InputBar 还会在 `.card > …` 与 `.dock` 上重置这两个
  变量（`InputBar.module.css:95-105`），所以输入区/停靠区内部同样不能依赖继承——本插件在 dock 里也不读它们。

### 气泡上限：0.4 的新变量

用户气泡的消息容器在 0.4 改为读 `--dsh-chat-bubble-max-width`（`ui-chat/src/client/chat/MessageItem.module.css:10-21`）：

```css
.userStack {
  max-width: min(var(--dsh-chat-bubble-max-width, calc(748px * 0.702)), 82%);
}
```

宿主在主会话上把它定义为 `max(70.2%, calc(var(--dsh-chat-content-width-min) * 0.702))`，其中 `70.2%` 在使用元素处
按消息列宽度解析，所以列被加宽后气泡会等比变宽。**但内嵌 occurrence 的 `.embeddedBody` 原本把它写死为
`calc(min(calc(100% - 32px), 880px) * 0.702)`**（`ConversationRoot.module.css:625-634`），不会跟随插件对
内容宽度的覆盖。本插件的规则用更高优先级按宿主主会话同一公式重设该变量：

- 主会话上与宿主声明等价（同样的 `70.2%` 比例与 `--dsh-chat-content-width-min` 下限）；
- 内嵌 occurrence 上覆盖 `.embeddedBody` 的旧上限，让气泡也跟随被加宽的列，而不是列变宽、气泡仍被旧 880px 上限卡住。

### 为什么两个长度轴都要写

0.4.0-rc.1 里正文列、输入卡片、审批/问题卡片等继承 `--dsh-chat-content-width`（如 `ChatView.module.css:80-87`
的 `.column`、`InputBar.module.css:54-63` 的卡片上限），而主体自己的 `--dsh-chat-end-reserve-max` /
`--dsh-chat-end-inset` 只读 `--…-resolved`（`ConversationRoot.module.css:600-612`）；会话面板的停靠探针
（`ui-session-panel/src/client/SessionPanel.module.css:44-50`）又用 `--dsh-chat-content-width` 镜像同一套算式。
只改别名会让两套算式看到不同宽度。实测（`tests/width-axis.browser.check.mjs`）2000px 视口固定 1600px 时，
旧规则算出 `resolved=880px`、让位 `0px`，且探针阶跃退化成 `0px`（面板无法停靠）；新规则让位 `296px`，
探针 `1px`，面板正常停靠且不压正文列。

- **为什么长度轴是纯 px 而不是 `min(<px>, 100%)`**：`--dsh-chat-content-width-resolved` 注册为 `<length>`，
  带百分比的 `min()` 对它无效（还会让引用它的探针阶跃退化成 `0px`）。固定值超过可用宽度时由消费方自己的
  上限兜底：正文列 / 输入卡片 / 审批卡片等是 `width:100%` + `max-width`；用户气泡由 0.4 的百分比上限兜底
  （固定 1600px、视口 1300px 时列宽铺满，气泡按列宽 × 70.2% 收缩）。实测 1300px 视口固定 1600px 时列宽
  等于内容区宽、无横向溢出、气泡比例保持 70.2%。
- 规则只在「固定」模式下存在（自动模式样式文本为空），所以「自动」一按就完全恢复内置行为。
- 固定模式下隐藏正文两侧的内置手柄：它们仍在写 `--dsh-chat-user-width`，但消费它的两个轴已被上面的规则覆盖，
  拖了没有反应，留着只会让人困惑。
- 已知范围限制（非本次升级引入）：选择器匹配所有 `[data-conversation-content]`，因此内嵌 occurrence
  （`data-conversation-variant="embedded"`，如子代理侧栏聊天，`ui-subagent/src/client/sidebar-chat/index.tsx:253`）
  也会被固定宽度覆盖，并盖过其 `.embeddedBody` 的 `min(100% - 32px, 880px)` 上限
  （`ConversationRoot.module.css:625-634`）。宿主现已提供 `data-conversation-variant`（main / embedded，
  `ConversationContent.tsx:207`）；主会话之外如需严格隔离，在 `axisCss()` 的选择器里限定
  `[data-conversation-variant='main']` 即可。

## 边界与取舍

- 偏好存在 `localStorage`：`dsh.conversationWidth.enabled` / `dsh.conversationWidth.value`，
  **按浏览器 profile 生效**（和 Harness 自己的 `dsh.conversation.contentWidth` 同一层级）。
  换浏览器或 Desktop 版需要各自设一次。
- 只作用于 conversation 这条轴：轨迹（Trajectory）视图的 `880px` 上限、设置页内容列的 `824px` 上限是各自
  写死的，不受影响（`ui-trajectory/src/client/TrajectoryTurn.module.css:13`；
  `ui-settings-general/src/client/SettingsRoot.module.css:118-120`）。
- 滑杆域 `720–2400px`，步长 `20px`。值超过可用宽度即等于铺满。
- 宿主 UI 改版后，若 `data-conversation-content` / `--dsh-chat-content-width(-resolved)` /
  `--dsh-chat-bubble-max-width` / `--dsh-chat-content-width-min` 改名，插件会静默失效（不会崩，
  只会没有效果）——改 `client.js` 里的 `axisCss()` 即可。
- 只改 `client.js` 的样式文本不会改变布局算法；宿主若调整 `.body` 的轴声明，需要重跑
  `tests/width-axis.browser.check.mjs`（它会在宿主规则提取不到时直接失败提醒）。

## 验证（0.3.0 / DSH 0.4.0-rc.1）

- `node tests/client-render.check.mjs`：无浏览器离线检查（真实 `client.js` + checkout 里的 React 19 + 假 ctx/浏览器环境）。
  覆盖模块 id 与注册格式、`inject`/槽位/字典、固定与自动两态 markup、两个长度轴 + 0.4 气泡上限规则与
  `[data-width-handle]`、`localStorage` 持久化/冷启动、滑杆域吸附、多实例共享 store。**44 项全部通过**。
- `node tests/width-axis.browser.check.mjs`：真实 Chromium 级联检查（可选：用 checkout 的 `playwright-core`
  与本机 Chrome/Edge；离线构造的 DOM 夹具，**不是**实机 profile。宿主规则直接从 0.4.0-rc.1 的
  `ConversationRoot.module.css`、`ChatView.module.css`、`MessageItem.module.css`、`InputBar.module.css`、
  `SessionPanel.module.css` 提取，缺规则即失败；找不到浏览器/playwright 时打印 SKIP 并退出 0）。
  **34 项全部通过**：基线列宽 880px、气泡 617.76px；消息列直接子级读到被重置的两个宽度变量，而
  `--dsh-chat-bubble-max-width` 仍从主体继承；固定 1600px 时列 1600px、输入卡片 max-width 1632px、
  气泡 1123.2px、手柄 `display:none`；2000px 视口下 `--dsh-chat-end-inset` 实测 296px、scrollBody
  `padding-inline-end` 296px、面板探针 1px；2400px 视口不让位（0px）；1300px 视口铺满、无横向溢出、
  气泡按列宽 × 70.2% 收缩；内嵌 600px occurrence 列铺满且气泡上限吃 `680 × 0.702` 下限；自动模式与基线一致。
- 对照（仅测试里保留）：旧规则 `--dsh-chat-content-width:min(1600px,100%)` 在 2000px 视口下实测
  `resolved=880px`、`--dsh-chat-end-inset=0px`、探针阶跃 `0px`——这正是 0.2.0 修复的点。
- 运行环境：本机 Node v24.14.0 低于新 `engines.node`（`^24.22.3 || >=26.13.1`）。测试脚本只依赖 Node 内置模块与
  checkout 的 pnpm 依赖，仍可运行并通过；正式安装/运行请使用满足 engines 的 Node。
- 2026-12-29 已在本机真实 web profile 重载后确认 `include:conversation-width` 为 `active`；浏览器目视/交互仍未做，留待实机确认：
  固定/自动切换；拖滑杆时正文列、输入卡片、气泡同步；固定模式手柄隐藏、自动模式手柄恢复可拖；
  右侧会话面板停靠（约 2000px 宽窗口）时不与正文重叠；内嵌子代理侧栏的宽度与气泡行为符合预期。

## 变更记录

> 0.1.x 条目中的源码行号与验证针对当时的 0.2.x 版本，仅作历史记录。

### 0.3.0

- **兼容性**：`engines.dsh` `^0.3.0-rc.2` → `^0.4.0-rc.1`，`engines.node` `>=22` → `^24.22.3 || >=26.13.1`，
  版本 `0.2.0` → `0.3.0`；面向 DSH 0.4.0-rc.1。`dsh.client`（`platform: web` / `immediately: true` /
  `inject: ["@deepseek-ai/dsh-client-ui-conversation"]`）与 `exports` 经对照 0.4.0-rc.1 的
  `parseDshClient`（`packages/client/modules/src/protocol.ts:198-218`）与 `resolveClientManifest`
  （`packages/client/modules/src/index.ts:829-843`）无需改动；模块装载仍是 `window.__ModuleLoader__.load({ id, factory })`。
- **宽度轴适配 0.4.0-rc.1**：`axisCss()` 仍把 `--dsh-chat-content-width-resolved` / `--dsh-chat-content-width`
  两个长度轴钉在 Conversation 主体（`[data-conversation-content]`）上（纯 px），并新增
  `--dsh-chat-bubble-max-width:max(70.2%,calc(var(--dsh-chat-content-width-min) * 0.702))`。
  原因：0.4 的消息列会为列内内容重置两个内容宽度变量（`ChatView.module.css:89-95`），而本插件的全局规则命中
  主体 `.body`，不受重置影响；`.column` 自己的 max-width 仍读主体继承的别名，输入卡片仍在消息列之外。
  用户气泡改读 `--dsh-chat-bubble-max-width`（`MessageItem.module.css:10-21`），宿主主会话按 `70.2%` 跟随列宽；
  但 `.embeddedBody` 把该上限写死为旧列宽（`ConversationRoot.module.css:625-634`），故按宿主同一公式重设，
  使内嵌 occurrence 的气泡也跟随加宽后的列。滑杆域 / 默认值 / localStorage 键 / 自动模式行为均未变。
- **测试**：`tests/client-render.check.mjs` 补气泡上限公式与纯 px 长度轴断言（43 → 44 项）；
  `tests/width-axis.browser.check.mjs` 的宿主规则提取与夹具按 0.4.0-rc.1 更新（SessionPanel 的 reserve 改为
  主体属性 `[data-conversation-content][data-session-panel-reserve]`、尺寸常量移到 `:root`，夹具显式给主体加
  reserve 属性；补 `.column > *` 重置、气泡上限、内嵌 occurrence 断言，24 → 34 项）。
- **README**：兼容性 / 安装 / 机制 / 验证按 0.4.0-rc.1 源码行号重写；历史条目保留。

### 0.2.0

- **兼容性**：`engines.dsh` `^0.2.0-rc.1` → `^0.3.0-rc.2`，版本 `0.1.3` → `0.2.0`；面向 DSH 0.3.0-rc.2。
  `dsh.client`（`platform: web` / `immediately: true` / `inject: ["@deepseek-ai/dsh-client-ui-conversation"]`）
  与 `exports` 经对照 0.3.0-rc.2 的 `parseDshClient`（`packages/client/modules/src/client/manifest.ts:238-258`）、
  `resolveMeta`（`packages/client/modules/src/index.ts:930-957`）与官方模板，无需改动。
- **宽度轴适配 0.3.0-rc.2**：`axisCss()` 不再写 `--dsh-chat-content-width: min(<px>, 100%)`，改为同时写
  `--dsh-chat-content-width-resolved: <px>` 与 `--dsh-chat-content-width: <px>`（纯 px）。原因：0.3.0-rc.2 的
  `-resolved` 是注册的 `<length>`、不继承，主体的 end-reserve 只读它，而会话面板探针读别名；只改别名会让
  面板停靠算式失配、百分比还会让探针阶跃变成 `0px`（面板只能浮层）。`[data-width-handle]` 隐藏规则、
  滑杆域 / 默认值 / localStorage 键、自动模式行为均未变。
- **测试**：新增 `tests/client-render.check.mjs`（43 项）与 `tests/width-axis.browser.check.mjs`（24 项，
  可选真实 Chromium）；旧规则作为对照留在浏览器检查里。
- **README**：安装说明改为本地源码 / `link:` 兼容 0.3；机制与验证按 0.3.0-rc.2 源码行号重写。

### 0.1.2

- **外观改为与宿主 dock 条目同一套规范**（`ui-chat` 的 `StatsPills.module.css` / `ui-conversation` 的
  `ContextMeter.module.css`）：透明底、`--dsw-alias-label-tertiary` 文字、悬停才出
  `--dsw-alias-interactive-bg-hover`、`--dsw-radius-sm` 圆角、`--dsh-content-font-size-secondary` 字号、
  行高 `calc(20px + --dsh-content-font-delta-secondary)`、`tabular-nums`。
- **控件结构收敛为「图标 + 当前值」**：新增 14px 前置图标（⇔），去掉可见的「内容宽度」文字，
  完整名称与操作说明放在滑杆 `title` 与模式按钮 `aria-label`；模式按钮由"描边小胶囊"改为扁平文本按钮。
- **未改**：宽度轴规则、`localStorage` 键、滑杆域/步长、自动模式恢复内置行为。
- 原因：dock 里同时有宿主的两条扁平读数（耗时、用量）与上下文计量，
  两个插件原先的"填充胶囊"在其中显得突兀；统一到宿主规范后整行视觉同质。

### 0.1.1

- **新增** `engines.dsh: "^0.2.0-rc.1"`（`package.json`）。
  - 原因：DSH 0.2.1-alpha.3 起，安装与 profile 启动的插件兼容性判定改为「声明了
    `engines.dsh` 就由该范围单独决定，忽略 `@deepseek-ai/dsh*` peer」（`packages/boot/app-boot/src/plugin-compatibility.ts:57-61`；
    准入调用在 `packages/boot/app-boot/src/compatibility-preflight.ts:105`，安装在
    `packages/boot/plugin-manager/src/operations.ts:345`）。0.1.0 的 `engines` 只有 `node`、也没有
    DSH peer，因此任何 DSH 版本（包括将来的 0.3）都会被静默加载。
  - 范围按含预发布版本的判定：`semver.satisfies(v, range, { includePrerelease: true })`
    （`packages/boot/app-boot/src/plugin-compatibility.ts:51-53`），所以
    `^0.2.0-rc.1` = `>=0.2.0-rc.1 <0.3.0-0`：覆盖 `0.2.1-rc.2`，排除 `0.3.0-rc.1` 及以后。
  - 已用真实门禁函数核对（当时运行时 `0.2.1-rc.2`）：
    `evaluatePluginCompatibility(<本包 manifest>, {}, "0.2.1-rc.2")` → `undefined`（满足）；
    传 `"0.3.0"` → `requirements: { "engines.dsh": "^0.2.0-rc.1" }`（拒绝）。
- **未改** `client.js` / `index.js`：当时 0.2.1-rc.2 下逐项核对 Client 契约仍全部成立，不改代码。
  - 模块装载：`window.__ModuleLoader__.load({ id, factory })` 与 `dsh.client`
    （`platform` / `immediately` / `inject`）仍是当前协议（`packages/client/modules/src/client/manifest.ts:356-368,173-193`；
    `packages/client/modules/src/index.ts:858-875` 校验声明并要求 `./client` 导出），与官方插件模板
    `packages/preset/agent-preset/skills/cordis-plugin-development/templates/decoration/` 一致。
  - 槽位：`conversation.composer.dock` 仍是 list 槽（`packages/client/ui-conversation/src/client/contract/slots.ts:274`，
    声明于 `src/client/apply.ts:460`），选项 `id`/`order`/`label`/`priority` 全兼容
    （`packages/client/ui-slots/src/index.ts:778-784`）；本包用独立 id，不与宿主条目争用同一 cell，无需 `priority`。
  - 宽度轴与优先级：`.body` 仍以 0-1-0 声明 `--dsh-chat-content-width`
    （`src/client/skeleton/ConversationRoot.module.css:374,384-387`），声明元素同时带
    `data-conversation-content`（`src/client/skeleton/ConversationContent.tsx:190-197`）；本包
    `html [data-conversation-content]` 为 0-1-1，仍压过它；`[data-width-handle]`
    （`src/client/skeleton/ConversationWidthControls.tsx:120`）与宿主行内写的
    `--dsh-chat-user-width`（同文件 `:142-143`，写在 body 的父元素上）语义未变。
  - 主题 token：`--dsw-alias-bg-layer-2`、`--dsw-alias-label-secondary`
    （`packages/client/ui-theme/src/styles/design-platform.css:172,223,290,341`）、
    `--dsh-content-font-size-secondary`（`packages/client/ui-theme/src/styles/gradient-shadow-text.css:58`）均仍在。
  - 已知范围限制（非本次升级引入）：选择器匹配所有 `[data-conversation-content]`，因此内嵌 occurrence
    （如子代理侧栏聊天，`packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:145` 的
    `variant: 'embedded'`）也会被固定宽度覆盖，而不是保留其 `min(100% - 32px, 920px)`
    （`ConversationRoot.module.css:393-399`）。主会话之外的显示如需严格隔离，需要宿主提供区分主/内嵌的属性。

## 许可

[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](https://github.com/the-shop/mitnc/blob/v1.1/LICENSE)

本项目采用 **MIT + No Capture License（MITNC-1.1）**，属于 source-available（非 OSI 开源）许可证。完整条款见 [LICENSE](LICENSE)。
