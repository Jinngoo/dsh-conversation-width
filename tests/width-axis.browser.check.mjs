/**
 * 真实 Chromium 级联检查（可选）：把 DSH 0.4.0-rc.1 的宿主宽度轴规则（直接从 checkout 的
 * ConversationRoot.module.css / ChatView.module.css / MessageItem.module.css / InputBar.module.css /
 * SessionPanel.module.css 提取，规则缺失会直接失败）与本插件 client.js 实际渲染出的 <style> 放进
 * 同一个页面，验证：
 *  - 固定 1600px 时正文列真的变宽到 1600px（宿主默认为 880px），输入卡片 max-width 同步变成 1632px；
 *  - `--dsh-chat-content-width-resolved` 与 `--dsh-chat-content-width` 同步固定，会话面板停靠让位
 *    （--dsh-chat-end-inset）算出的 296px 与面板探针读到的宽度一致，面板不再压住正文列；
 *  - 0.4 新语义：消息列直接子级的 `--dsh-chat-content-width` / `--dsh-composer-card-max-width` 被重置，
 *    但 `.column` 自己的 max-width 仍读主体继承值；用户气泡改读 `--dsh-chat-bubble-max-width`，在固定
 *    1600px 下按 70.2% 等比变宽为 1123.2px；内嵌 occurrence 的气泡上限也跟随被覆盖的列；
 *  - 自动模式去掉插件规则后恢复宿主默认宽度、气泡比例与拖拽手柄。
 *
 * 依赖（都不写入本包 package.json，只从 DSH checkout 解析）：
 *  - playwright-core：<DSH_CHECKOUT>/node_modules/.pnpm；
 *  - 本机 Chrome 或 Edge（或 CHROME_PATH 指定）。
 * 找不到时打印 SKIP 并以 0 退出；核心的注册/状态机检查在 tests/client-render.check.mjs。
 *
 * 运行：node tests/width-axis.browser.check.mjs
 *       DSH_CHECKOUT=<checkout 根目录>  CHROME_PATH=<浏览器 exe>
 */
import { createRequire } from 'node:module'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const here = dirname(fileURLToPath(import.meta.url))
const checkout = process.env.DSH_CHECKOUT ?? 'E:/Work/Git/deepseek-harness'
const pnpmStore = join(checkout, 'node_modules', '.pnpm')
const read = (rel) => readFileSync(join(checkout, rel), 'utf8')

const failures = []
const check = (ok, label, detail) => {
  if (ok) console.log('PASS', label)
  else { failures.push(label + (detail ? ` :: ${detail}` : '')); console.log('FAIL', label, detail ?? '') }
}
const skip = (reason) => { console.log(`SKIP 真实浏览器级联检查：${reason}`); process.exit(0) }

if (!existsSync(pnpmStore)) skip(`未找到 ${pnpmStore}`)
const findPkg = (pattern) => readdirSync(pnpmStore).filter(name => pattern.test(name)).sort()
const pwDir = findPkg(/^playwright-core@1\./)[0]
if (pwDir === undefined) skip('checkout 的 pnpm 仓里没有 playwright-core')
const requirePw = createRequire(join(pnpmStore, pwDir, 'node_modules/playwright-core/package.json'))
const findPkgDir = (pattern) => findPkg(pattern)[0]
const reactDir = findPkgDir(/^react@19\./)
const reactDomDir = findPkgDir(/^react-dom@19\./)
if (reactDir === undefined || reactDomDir === undefined) skip('checkout 的 pnpm 仓里没有 React 19')
const requireReact = createRequire(join(pnpmStore, reactDir, 'node_modules/react/index.js'))
const requireReactDom = createRequire(join(pnpmStore, reactDomDir, 'node_modules/react-dom/index.js'))
const React = requireReact('react')
const { renderToStaticMarkup } = requireReactDom('react-dom/server')

const browserCandidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)
const executablePath = browserCandidates.find(path => existsSync(path))
if (executablePath === undefined) skip('未找到 Chrome/Edge（可用 CHROME_PATH 指定）')

let browser
try {
  const { chromium } = requirePw('playwright-core')
  browser = await chromium.launch({ headless: true, executablePath })
} catch (error) {
  skip(`启动浏览器失败：${error instanceof Error ? error.message : String(error)}`)
}

// ---- 1) 从 checkout 提取宿主规则（0.4.0-rc.1） ------------------------------------------------
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')
/** 把 CSS Modules 的 `:global(...)` 外壳去掉；内部允许再嵌一层括号（如 `:not(...)`）。 */
const stripGlobal = (css) => {
  let out = ''
  let i = 0
  for (;;) {
    const idx = css.indexOf(':global(', i)
    if (idx === -1) { out += css.slice(i); break }
    out += css.slice(i, idx)
    let depth = 1
    let j = idx + ':global('.length
    while (j < css.length && depth > 0) {
      if (css[j] === '(') depth++
      else if (css[j] === ')') depth--
      if (depth > 0) j++
    }
    out += css.slice(idx + ':global('.length, j)
    i = j + 1
  }
  return out
}

/** 把一份 CSS 拆成顶层规则（含 @property 等块级 at-rule）；不展开 @media/@container。 */
function topLevelRules(rawCss) {
  const css = stripGlobal(stripComments(rawCss))
  const rules = []
  let i = 0
  while (i < css.length) {
    while (i < css.length && /\s/.test(css[i])) i++
    if (i >= css.length) break
    if (css[i] === '@') {
      let j = i
      while (j < css.length && css[j] !== '{' && css[j] !== ';') j++
      if (css[j] === ';') { rules.push({ head: css.slice(i, j + 1).trim(), body: '' }); i = j + 1; continue }
    }
    let j = i
    while (j < css.length && css[j] !== '{') j++
    let depth = 0
    let k = j
    for (; k < css.length; k++) {
      if (css[k] === '{') depth++
      else if (css[k] === '}') { depth--; if (depth === 0) break }
    }
    rules.push({ head: css.slice(i, j).trim().replace(/\s+/g, ' '), body: css.slice(j + 1, k) })
    i = k + 1
  }
  return rules
}

const convCss = read('packages/client/ui-conversation/src/client/skeleton/ConversationRoot.module.css')
const chatCss = read('packages/client/ui-chat/src/client/chat/ChatView.module.css')
const messageCss = read('packages/client/ui-chat/src/client/chat/MessageItem.module.css')
const inputCss = read('packages/client/ui-conversation/src/client/skeleton/InputBar.module.css')
const panelCss = read('packages/client/ui-session-panel/src/client/SessionPanel.module.css')
const convRules = topLevelRules(convCss)
const chatRules = topLevelRules(chatCss)
const messageRules = topLevelRules(messageCss)
const inputRules = topLevelRules(inputCss)
const panelRules = topLevelRules(panelCss)

const pick = (rules, head, label) => {
  const rule = rules.find(entry => entry.head === head)
  if (rule === undefined) {
    failures.push(`宿主 CSS 中找不到规则 ${label ?? head}（检查 DSH_CHECKOUT 是否为 0.4.0-rc.1）`)
    console.log('FAIL 提取宿主规则', label ?? head)
    return ''
  }
  return `${rule.head} {${rule.body}}`
}

// 宽度轴：ConversationRoot.module.css:450-634 —— 注册属性、.body 的轴 / 气泡上限 / end-reserve 算式、scrollport、嵌入覆盖。
const hostParts = [
  pick(convRules, '@property --dsh-conversation-column-width'),
  pick(convRules, '@property --dsh-conversation-viewport-width'),
  pick(convRules, '@property --dsh-chat-user-width'),
  pick(convRules, '@property --dsh-chat-content-width-resolved'),
  pick(convRules, '@property --dsh-chat-content-width-min'),
  pick(convRules, '@property --dsh-chat-end-reserve-max'),
  pick(convRules, '@property --dsh-chat-end-reserve'),
  pick(convRules, '@property --dsh-chat-end-inset-resolved'),
  pick(convRules, '@property --dsh-chat-end-inset'),
  pick(convRules, '.body'),
  pick(convRules, '.scrollBody'),
  pick(convRules, '.embeddedBody'),
  pick(convRules, '.widthHandle'),
  // 消费者：ChatView.module.css:80-95（正文列 + 0.4 对列内内容的变量重置）、
  // MessageItem.module.css:10-21（用户气泡上限）、InputBar.module.css:54-63（输入卡片）、
  // ChatView.module.css:449-463（aside gutter）。
  pick(chatRules, '.column'),
  pick(chatRules, '.column > *', '.column > *（列内重置两个宽度变量）'),
  pick(messageRules, '.userStack', 'MessageItem.userStack（气泡上限消费 --dsh-chat-bubble-max-width）'),
  pick(inputRules, '.card'),
  pick(chatRules, '.asideSlot'),
  // 会话面板停靠：SessionPanel.module.css:14-18 的尺寸常量（:root）、:23-27 的阶跃属性、:44-50 的探针阶跃、:58-60 的 reserve 请求、:138-150 的探针布局。
  pick(panelRules, ':root', 'SessionPanel 尺寸常量'),
  pick(panelRules, '@property --dsh-session-panel-reserve-room'),
  pick(panelRules, "[data-conversation-content]:not([data-conversation-variant='embedded']) .dockProbe", '面板探针阶跃'),
  pick(panelRules, '[data-conversation-content][data-session-panel-reserve]', '面板 reserve 请求'),
  pick(panelRules, '.dockProbe', '.dockProbe 布局规则'),
]
if (failures.length > 0) {
  console.log('\n宿主 CSS 契约不匹配，无法继续。请检查 DSH checkout 版本是否为 0.4.0-rc.1。')
  await browser.close()
  process.exit(1)
}
const HOST_CSS = hostParts.join('\n')
const HOST_LAYOUT_CSS = ''

// ---- 2) 用真实 client.js + React 19 SSR 拿到插件实际输出的 <style> -----------------------------
const code = readFileSync(join(here, '..', 'client.js'), 'utf8')
const makeStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial))
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)) } }
}
const bootPlugin = (initialStorage) => {
  let captured = null
  const sandbox = {
    window: { __ModuleLoader__: { load: (registration) => { captured = registration } }, localStorage: makeStorage(initialStorage) },
    console,
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(code, sandbox, { filename: 'client.js' })
  let registration = null
  const dict = {}
  const ctx = {
    effect: (fn) => { const off = fn(); return () => { if (typeof off === 'function') off() } },
    locale: {
      register: (ns, localeId, d) => { if (localeId === 'zh') Object.assign(dict, d); return () => {} },
      bind: () => (key) => dict[key] ?? key,
    },
    slots: {
      inject: (name, callback) => { const off = callback(); return typeof off === 'function' ? off : () => {} },
      register: (options, Component) => { registration = { options, Component }; return () => {} },
    },
  }
  const plugin = captured.factory((specifier) => {
    if (specifier === 'react') return React
    throw new Error('unexpected require ' + specifier)
  })
  plugin.apply(ctx)
  const render = () => renderToStaticMarkup(React.createElement(registration.Component))
  return { registration, render }
}
const stylesOf = (html) => [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(match => match[1])
const axisOf = (html) => stylesOf(html).find(style => style.includes('[data-conversation-content]')) ?? ''

// 旧版规则只覆盖 `--dsh-chat-content-width:min(<px>,100%)`：只用于演示它为何不再够用。
const OLD_RULE = 'html [data-conversation-content]{--dsh-chat-content-width:min(1600px,100%)}html [data-width-handle]{display:none}'

const pinned = bootPlugin()
const auto = bootPlugin({ 'dsh.conversationWidth.enabled': '0', 'dsh.conversationWidth.value': '1600' })
const newRule = axisOf(pinned.render())
check(newRule.length > 0, '插件固定模式输出非空轴规则', newRule)
check(axisOf(auto.render()) === '', '插件自动模式不输出轴规则')

// ---- 3) 在真实 Chromium 里量 ------------------------------------------------------------------
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
const fixture = (rule, { width = 2000, reserve = true, variant = 'main' } = {}) => `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; padding: 0; }
  ${HOST_CSS}
  ${HOST_LAYOUT_CSS}
  .body { width: ${width}px; height: 800px; }
</style><style id="plugin">${rule}</style></head><body>
  <div class="body${variant === 'embedded' ? ' embeddedBody' : ''}" data-conversation-content data-conversation-variant="${variant}" ${reserve ? 'data-session-panel-reserve' : ''}
       style="--dsh-conversation-column-width:${width}px;--dsh-conversation-viewport-width:${width}px">
    <div class="scrollBody" data-conversation-scroll>
      <!-- 对应宿主 ChatView 的 frame：宽度 = scrollBody 内容盒（可视宽 - end inset），asideSlot 的负 margin
           把侧边层向外伸过 inset，所以 100cqw 等于滚动容器的 clientWidth（与真实布局的探针基准一致）。 -->
      <div id="frame" style="position: relative">
        <!-- #flow 是 .column 的直接子级：0.4 在这里重置两个宽度变量；气泡在它里面，仍继承 .body 的
             --dsh-chat-bubble-max-width，并按自己的 containing block（#flow）解析其中的 70.2%。 -->
        <div class="column" id="column">
          <div id="flow">
            <div class="userStack" id="bubble"><span style="white-space: nowrap">user bubble</span></div>
          </div>
        </div>
        <div class="card" id="card" style="height: 20px">card</div>
        <div class="asideSlot"><span class="dockProbe" data-session-panel-probe ${reserve ? 'data-session-panel-reserve' : ''}></span></div>
      </div>
    </div>
    <div class="widthHandle" data-side="left" data-width-handle="left"></div>
    <div class="widthHandle" data-side="right" data-width-handle="right"></div>
  </div>
</body></html>`

const measure = async (rule, opts) => {
  await page.setContent(fixture(rule, opts))
  return page.evaluate(() => {
    const body = document.querySelector('.body')
    const scroll = document.querySelector('.scrollBody')
    const column = document.querySelector('#column')
    const flow = document.querySelector('#flow')
    const bubble = document.querySelector('#bubble')
    const card = document.querySelector('#card')
    const probe = document.querySelector('.dockProbe')
    const handle = document.querySelector('[data-width-handle]')
    const cs = getComputedStyle(body)
    const num = (value) => Math.round(Number.parseFloat(value) * 100) / 100
    const aside = document.querySelector('.asideSlot')
    return {
      resolved: cs.getPropertyValue('--dsh-chat-content-width-resolved').trim(),
      contentWidth: cs.getPropertyValue('--dsh-chat-content-width').trim(),
      reserveMax: cs.getPropertyValue('--dsh-chat-end-reserve-max').trim(),
      bodyReserve: cs.getPropertyValue('--dsh-chat-end-reserve').trim(),
      endInset: cs.getPropertyValue('--dsh-chat-end-inset').trim(),
      columnWidth: num(column.getBoundingClientRect().width),
      columnMaxWidth: getComputedStyle(column).maxWidth,
      flowWidth: num(flow.getBoundingClientRect().width),
      flowContentWidth: getComputedStyle(flow).getPropertyValue('--dsh-chat-content-width').trim(),
      flowComposerMax: getComputedStyle(flow).getPropertyValue('--dsh-composer-card-max-width').trim(),
      flowBubbleMax: getComputedStyle(flow).getPropertyValue('--dsh-chat-bubble-max-width').trim(),
      bubbleWidth: num(bubble.getBoundingClientRect().width),
      bubbleMaxWidth: getComputedStyle(bubble).maxWidth,
      cardMaxWidth: getComputedStyle(card).maxWidth,
      scrollPaddingEnd: getComputedStyle(scroll).paddingInlineEnd,
      probeRoom: getComputedStyle(probe).getPropertyValue('--dsh-session-panel-reserve-room').trim(),
      probeWidth: num(probe.getBoundingClientRect().width),
      asideWidth: num(aside.getBoundingClientRect().width),
      scrollClientWidth: scroll.clientWidth,
      hasReserve: body.matches(':has(.dockProbe[data-session-panel-reserve])'),
      overflowX: scroll.scrollWidth - scroll.clientWidth,
      handleDisplay: getComputedStyle(handle).display,
    }
  })
}

// 3a) 宿主默认（无插件规则）：2000px 宽 body，无拖拽偏好 -> 自适应 880px。
const base = await measure('', { width: 2000 })
check(base.columnWidth === 880, '基线：正文列按宿主默认 880px', JSON.stringify(base))
check(base.cardMaxWidth === '912px', '基线：输入卡片 max-width = 880 + 32 = 912px', base.cardMaxWidth)
check(base.flowContentWidth === '' && base.flowComposerMax === '', '0.4 语义：消息列直接子级里两个宽度变量都被重置（列内 var() 只能取回退值）', JSON.stringify({ contentWidth: base.flowContentWidth, composerMax: base.flowComposerMax }))
check(base.flowBubbleMax.includes('70.2%'), '0.4 语义：气泡上限变量未被消息列重置，仍从主体继承', base.flowBubbleMax)
check(Math.abs(base.bubbleWidth - base.columnWidth * 0.702) <= 1, '基线：用户气泡按宿主 0.4 公式 = 列宽 × 70.2%（880 × 0.702 = 617.76px）', JSON.stringify({ bubbleWidth: base.bubbleWidth, bubbleMaxWidth: base.bubbleMaxWidth }))
check(base.handleDisplay !== 'none', '基线：拖拽手柄可见', base.handleDisplay)
check(base.endInset === '0px' && base.probeWidth === 1, '基线：面板能停靠且不需要正文让位（inset 0，探针 1px）', JSON.stringify({ endInset: base.endInset, probeWidth: base.probeWidth, probeRoom: base.probeRoom }))

// 3b) 新规则：两个轴一起钉到 1600px。
const fixed = await measure(newRule, { width: 2000 })
check(fixed.columnWidth === 1600, '固定模式：正文列实际宽 1600px', JSON.stringify(fixed))
check(fixed.cardMaxWidth === '1632px', '固定模式：输入卡片 max-width = 1600 + 32 = 1632px', fixed.cardMaxWidth)
check(fixed.handleDisplay === 'none', '固定模式：拖拽手柄隐藏', fixed.handleDisplay)
check(fixed.resolved === '1600px' && fixed.contentWidth === '1600px', '固定模式：resolved 与 content-width 两个轴都钉到 1600px', JSON.stringify({ resolved: fixed.resolved, contentWidth: fixed.contentWidth }))
check(fixed.flowWidth === fixed.columnWidth && fixed.flowContentWidth === '' && fixed.flowComposerMax === '', '固定模式：消息列子级仍被重置，但 #flow 实际占满 1600px 的列', JSON.stringify({ flowWidth: fixed.flowWidth, flowContentWidth: fixed.flowContentWidth, flowComposerMax: fixed.flowComposerMax }))
check(Math.abs(fixed.bubbleWidth - fixed.columnWidth * 0.702) <= 1, '固定模式：用户气泡改读 --dsh-chat-bubble-max-width 后仍随列等比变宽（1600 × 0.702 = 1123.2px）', JSON.stringify({ bubbleWidth: fixed.bubbleWidth, bubbleMaxWidth: fixed.bubbleMaxWidth, bubbleVar: fixed.flowBubbleMax }))
check(fixed.bubbleWidth > base.bubbleWidth + 400, '固定模式：气泡实际宽度比基线明显变宽（不只是正文列变宽）', JSON.stringify({ base: base.bubbleWidth, fixed: fixed.bubbleWidth }))
check(fixed.endInset === '296px', '固定模式：2000px 视口下面板让位 296px（2*(348-(2000-1600)/2)）', fixed.endInset)
check(fixed.scrollPaddingEnd === '296px', '固定模式：scrollBody 真的拿到 padding-inline-end 296px', fixed.scrollPaddingEnd)
check(fixed.probeRoom === '1px' && fixed.probeWidth === 1, '固定模式：面板探针认为可以停靠（与主体算式一致）', JSON.stringify({ probeRoom: fixed.probeRoom, probeWidth: fixed.probeWidth }))
check(
  fixed.hasReserve && fixed.asideWidth === fixed.scrollClientWidth && fixed.overflowX <= 0,
  '固定模式：aside 层仍与滚动容器的 clientWidth 同宽（探针的 100cqw 基准未漂移），且无横向溢出',
  JSON.stringify({ asideWidth: fixed.asideWidth, scrollClientWidth: fixed.scrollClientWidth, overflowX: fixed.overflowX }),
)
check(
  Number.parseFloat(fixed.resolved) === fixed.columnWidth && Number.parseFloat(fixed.endInset) > 0,
  '不变量：resolved == 实际列宽，且面板让位生效',
  JSON.stringify({ resolved: fixed.resolved, columnWidth: fixed.columnWidth, endInset: fixed.endInset }),
)

// 3c) 更宽视口 2400px：1600 列的自然留白 400px 已够放 348px 面板，不该再让位。
const wide = await measure(newRule, { width: 2400 })
check(wide.columnWidth === 1600 && wide.endInset === '0px' && wide.probeWidth === 1, '2400px 视口：列 1600px，留白足够，面板停靠但 inset 0', JSON.stringify(wide))

// 3d) 窄视口 1300px：固定值 1600 仍由 width:100% 兜底铺满，不横向溢出。
const narrow = await measure(newRule, { width: 1300 })
check(narrow.columnWidth > 1200 && narrow.columnWidth < 1300, '窄视口 1300px：固定 1600px 退化成铺满（列宽 ≈ 内容区宽，不撑破）', JSON.stringify(narrow))
check(Math.abs(narrow.bubbleWidth - narrow.columnWidth * 0.702) <= 1, '窄视口：气泡仍按列宽 × 70.2% 等比收缩', JSON.stringify({ bubbleWidth: narrow.bubbleWidth, columnWidth: narrow.columnWidth }))
check(narrow.overflowX <= 0, '窄视口：无横向溢出', String(narrow.overflowX))
check(narrow.probeRoom === '0px' && narrow.probeWidth === 0, '窄视口：面板探针判定无停靠空间（0px）', JSON.stringify({ probeRoom: narrow.probeRoom, probeWidth: narrow.probeWidth }))

// 3e) 内嵌 occurrence：.embeddedBody 原本把内容宽度 / 气泡上限按 880px 写死；插件的规则优先级更高，
// 两者都跟随被覆盖的列（气泡吃宿主公式的下限 680 × 0.702 = 477.36px）。
const embedded = await measure(newRule, { width: 600, variant: 'embedded', reserve: false })
check(embedded.columnMaxWidth === '1600px' && embedded.columnWidth > 570 && embedded.columnWidth < 600, '内嵌固定模式：内容列上限被覆盖为 1600px 并铺满 600px 嵌入容器（盖过 .embeddedBody 的 min(100%-32px,880px)）', JSON.stringify(embedded))
check(Math.abs(embedded.bubbleWidth - 680 * 0.702) <= 1, '内嵌固定模式：气泡上限跟随宿主主会话公式（600px 列下吃 680 × 0.702 下限，不被旧 880 上限卡住）', JSON.stringify({ bubbleWidth: embedded.bubbleWidth, bubbleMaxWidth: embedded.bubbleMaxWidth, bubbleVar: embedded.flowBubbleMax }))

// 3f) 自动模式：恢复宿主默认。
const restored = await measure(axisOf(auto.render()), { width: 2000 })
check(restored.columnWidth === 880 && restored.handleDisplay !== 'none', '自动模式：恢复宿主默认 880px 与手柄', JSON.stringify(restored))
check(restored.resolved === base.resolved && restored.endInset === base.endInset, '自动模式：轴数值与基线完全一致', JSON.stringify({ resolved: restored.resolved, base: base.resolved, endInset: restored.endInset }))
check(Math.abs(restored.bubbleWidth - base.bubbleWidth) <= 1, '自动模式：气泡上限与基线一致', JSON.stringify({ base: base.bubbleWidth, restored: restored.bubbleWidth }))

// 3g) 对照：旧规则（只覆盖 content-width）——两个轴不一致，resolved 仍为 880px，面板让位不生效。
const legacy = await measure(OLD_RULE, { width: 2000 })
console.log('INFO 旧规则测得：', JSON.stringify(legacy))
check(legacy.columnWidth === 1600, '对照：旧规则视觉上也能把正文列变宽到 1600px')
check(legacy.resolved !== legacy.contentWidth, '对照：旧规则两个轴不一致（resolved 仍是宿主 880px 自适应值），这正是 0.2.0 要修的点', JSON.stringify({ resolved: legacy.resolved, contentWidth: legacy.contentWidth }))
check(legacy.endInset !== '296px', '对照：旧规则下面板让位不是 296px，与实际的 1600px 列宽不匹配', legacy.endInset)

await browser.close()

if (failures.length > 0) {
  console.log(`\n${failures.length} 项失败:\n- ` + failures.join('\n- '))
  process.exitCode = 1
} else {
  console.log('\n全部通过')
}
