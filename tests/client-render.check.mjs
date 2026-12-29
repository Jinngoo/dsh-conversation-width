/**
 * 离线检查：真实 client.js + 真实 React（从 DSH checkout 的 pnpm 虚拟仓解析）+ 假 ctx / 浏览器环境。
 * 运行：node tests/client-render.check.mjs
 *       DSH_CHECKOUT=<checkout 根目录> 可覆盖默认的 E:/Work/Git/deepseek-harness
 *
 * 针对 DSH 0.4.0-rc.1 的契约：
 *  - 模块装载：window.__ModuleLoader__.load({ id, factory })；plugin.inject = ['slots', 'locale']。
 *  - 槽位：conversation.composer.dock 的 register options（name/id/order）。
 *  - 本地化：locale.register(ns, 'zh'|'en', dict) 与 locale.bind(ns)。
 *  - 宽度轴：固定模式同时写 --dsh-chat-content-width-resolved 与 --dsh-chat-content-width（纯 px），
 *    并按 0.4 的新公式重设气泡上限 --dsh-chat-bubble-max-width（70.2% / content-width-min），
 *    并隐藏 [data-width-handle]；自动模式不输出任何轴规则。消息列重置变量后的真实级联结果见
 *    tests/width-axis.browser.check.mjs。
 *  - 偏好：localStorage 读写、滑杆域吸附、多个挂载实例共享同一份 store。
 *
 * 这里只做无浏览器检查；真实 Chromium 里的级联/宽度结果见 tests/width-axis.browser.check.mjs。
 */
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const here = dirname(fileURLToPath(import.meta.url))
const checkout = process.env.DSH_CHECKOUT ?? 'E:/Work/Git/deepseek-harness'
const pnpmStore = join(checkout, 'node_modules', '.pnpm')
const find = (pattern) => {
  const hit = readdirSync(pnpmStore).filter(name => pattern.test(name)).sort()[0]
  if (hit === undefined) throw new Error(`找不到匹配 ${pattern} 的包，检查 DSH_CHECKOUT`)
  return hit
}
// DSH 0.2.3-alpha.2 起 Web 外壳提供 React 19（升级指南 react-19-client-runtime），测试也跑 React 19。
const requireReact = createRequire(join(pnpmStore, find(/^react@19\./), 'node_modules/react/index.js'))
const requireReactDom = createRequire(join(pnpmStore, find(/^react-dom@19\./), 'node_modules/react-dom/index.js'))
const React = requireReact('react')
const { renderToStaticMarkup } = requireReactDom('react-dom/server')

const code = readFileSync(join(here, '..', 'client.js'), 'utf8')

const failures = []
const check = (ok, label, detail) => {
  if (ok) console.log('PASS', label)
  else { failures.push(label + (detail ? ` :: ${detail}` : '')); console.log('FAIL', label, detail ?? '') }
}

const makeStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    dump: () => Object.fromEntries(map),
  }
}

/** 在新沙箱里装载一次真实 client.js，返回插件对象与这次 activation 的登记项。 */
function boot({ storage = makeStorage() } = {}) {
  let captured = null
  const fakeWindow = { __ModuleLoader__: { load: (registration) => { captured = registration } }, localStorage: storage }
  const sandbox = { window: fakeWindow, console }
  sandbox.globalThis = sandbox
  vm.runInNewContext(code, sandbox, { filename: 'client.js' })

  const registry = { dict: {}, registrations: [], slotInjections: [], localeCalls: [], applyCtx: null, current: null }
  const ctx = {
    effect: (fn) => { const off = fn(); return () => { if (typeof off === 'function') off() } },
    locale: {
      register: (ns, localeId, dict) => {
        registry.localeCalls.push([ns, localeId])
        if (localeId === 'zh') Object.assign(registry.dict, dict)
        return () => {}
      },
      bind: (ns) => {
        registry.boundNs = ns
        return (key, params) => {
          const template = registry.dict[key]
          if (template === undefined) return `«${key}»`
          if (!params) return template
          return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
        }
      },
    },
    slots: {
      inject: (name, callback) => {
        registry.slotInjections.push(name)
        const off = callback()
        return typeof off === 'function' ? off : () => {}
      },
      register: (options, Component) => {
        registry.current = { options, Component }
        registry.registrations.push(registry.current)
        return () => {}
      },
    },
  }
  registry.applyCtx = ctx
  const plugin = captured.factory((specifier) => {
    if (specifier === 'react') return React
    throw new Error('unexpected require ' + specifier)
  })
  plugin.apply(ctx)
  return { plugin, captured, registry, storage }
}

const stylesOf = (html) => [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(match => match[1])
const axisRuleOf = (html) => stylesOf(html).find(style => style.includes('[data-conversation-content]')) ?? ''
const render = (registration) => renderToStaticMarkup(React.createElement(registration.Component))

// ---- 场景 1：默认固定宽度 1600px ------------------------------------------------------------
const first = boot()
const { plugin, captured, registry, storage } = first
check(captured !== null, 'client.js 通过 window.__ModuleLoader__.load 注册了模块工厂')
check(captured.id === '@jinngoo/dsh-conversation-width', '模块 id 与包名一致', captured.id)
check(typeof captured.factory === 'function', '注册项带 factory(require)')
check(plugin.inject.join(',') === 'slots,locale', 'inject 声明为 slots,locale', plugin.inject.join(','))
check(registry.slotInjections.join(',') === 'conversation.composer.dock', 'inject 的是 conversation.composer.dock', registry.slotInjections.join(','))
check(registry.current !== null, '在 conversation.composer.dock 注册了控件')

const options = registry.current.options
check(options.name === 'conversation.composer.dock', '槽位名=conversation.composer.dock', options.name)
check(options.id === 'conversation-width', '槽位 id 是自己的（不与宿主/其它插件冲突）', options.id)
check(options.order === 10, 'order=10（排在 activity/usage 之后、宿主 ContextMeter 之前）', String(options.order))
check(options.locale === undefined, '不声明槽位 locale：翻译由闭包里的 t 提供')
check(registry.localeCalls.map(([ns, locale]) => `${ns}:${locale}`).join(',') === 'dsh-conversation-width:zh,dsh-conversation-width:en', '注册 zh/en 两套字典', JSON.stringify(registry.localeCalls))
check(registry.boundNs === 'dsh-conversation-width', 'locale.bind 绑定自己的命名空间', String(registry.boundNs))

const html1 = render(registry.current)
const axis1 = axisRuleOf(html1)
check(html1.includes('data-dsh-conversation-width="pinned"'), '默认渲染为固定模式')
check(html1.includes('class="cw-dock"'), '渲染出 dock 控件')
check(html1.includes('type="range"') && html1.includes('min="720"') && html1.includes('max="2400"') && html1.includes('step="20"'), '滑杆域仍是 720–2400 / step 20')
check(html1.includes('value="1600"'), '默认滑杆值是 1600', html1.match(/value="[^"]*"/)?.[0])
check(html1.includes('aria-label="会话内容列宽度"'), '滑杆 aria-label 走本地化字典')
check(html1.includes('title="拖动即固定为该宽度，不必再拖正文两侧的手柄"'), '滑杆 title 走本地化字典')
check(html1.includes('aria-pressed="true"') && html1.includes('>1600px</button>'), '模式按钮显示当前固定宽度 1600px 且 aria-pressed=true')
check(/html \[data-conversation-content\]\{--dsh-chat-content-width-resolved:1600px;--dsh-chat-content-width:1600px;--dsh-chat-bubble-max-width:max\(70\.2%,calc\(var\(--dsh-chat-content-width-min\) \* 0\.702\)\)\}/.test(axis1), '固定模式同时写 resolved / content-width（纯 px）与 0.4 气泡上限公式', axis1)
check(axis1.includes('html [data-width-handle]{display:none}'), '固定模式隐藏 [data-width-handle]')
check(!/--dsh-chat-content-width(?:-resolved)?:[^;}]*[%]/.test(axis1) && !axis1.includes('min('), '两个注册长度轴不含百分比 / min()；只有气泡上限按宿主公式使用 70.2%', axis1)
check(axis1.includes('--dsh-chat-bubble-max-width:max(70.2%,calc(var(--dsh-chat-content-width-min) * 0.702))'), '气泡上限按宿主公式跟随列宽（max(70.2%, content-width-min × 0.702)）', axis1)

const dockEl = registry.current.Component()
const { store, t } = dockEl.props
check(typeof store.get === 'function' && typeof store.update === 'function' && typeof store.subscribe === 'function', '共享 store 由 activation 提供')
check(typeof t === 'function' && t('label') === '内容宽度', '闭包翻译 t 可读')

// ---- 场景 2：拖动滑杆 / 吸附 / 持久化 ----------------------------------------------------------
store.update({ value: 1080 })
check(store.get().value === 1080, 'store 更新到 1080')
check(storage.getItem('dsh.conversationWidth.value') === '1080' && storage.getItem('dsh.conversationWidth.enabled') === '1', 'localStorage 写入值和启用标志', JSON.stringify(storage.dump()))
const html2 = render(registry.current)
check(html2.includes('>1080px</button>') && /--dsh-chat-content-width-resolved:1080px;--dsh-chat-content-width:1080px;--dsh-chat-bubble-max-width:max\(70\.2%/.test(axisRuleOf(html2)), '重渲染后按钮与两个长度轴都是 1080px，气泡上限公式仍在')

// ---- 场景 2b：读取持久化偏好时吸附滑杆域 / 步长（与滑杆 onChange 共用 clampWidth） -------------------------
const clamped = (raw) => boot({ storage: makeStorage({ 'dsh.conversationWidth.value': raw }) }).registry.current.Component().props.store.get().value
check(clamped('5000') === 2400, '超过上限吸附到 2400', String(clamped('5000')))
check(clamped('100') === 720, '低于下限吸附到 720', String(clamped('100')))
check(clamped('1081') === 1080, '吸附到 20px 步长', String(clamped('1081')))
check(clamped('not-a-number') === 1600, '非法值回落到默认 1600', String(clamped('not-a-number')))

// ---- 场景 3：自动模式 ----------------------------------------------------------
store.update({ enabled: false })
const html3 = render(registry.current)
check(store.get().enabled === false, 'store 切到自动模式')
check(html3.includes('data-dsh-conversation-width="auto"'), '渲染 auto 状态')
check(html3.includes('aria-pressed="false"') && html3.includes('>自动</button>'), '按钮显示「自动」且 aria-pressed=false')
check(axisRuleOf(html3) === '', '自动模式不输出任何轴规则（恢复宿主默认宽度与手柄）', axisRuleOf(html3))
check(html3.includes('class="cw-range"') && html3.includes('class="cw-mode"'), '自动模式下控件仍可操作（滑杆可拖、按钮可切回）')
check(storage.getItem('dsh.conversationWidth.enabled') === '0', '自动模式写入 enabled=0')

// ---- 场景 4：从 localStorage 冷启动恢复；坏数据回落默认 ----------------------------------------------------------
const restored = boot({ storage: makeStorage({ 'dsh.conversationWidth.enabled': '0', 'dsh.conversationWidth.value': '900' }) })
const restoredHtml = render(restored.registry.current)
check(restoredHtml.includes('data-dsh-conversation-width="auto"') && restoredHtml.includes('value="900"'), '冷启动读取 localStorage 的 auto+900')
check(axisRuleOf(restoredHtml) === '', '冷启动为自动模式时不输出轴规则')

const corrupt = boot({ storage: makeStorage({ 'dsh.conversationWidth.value': 'not-a-number' }) })
check(corrupt.registry.current.Component().props.store.get().value === 1600, '损坏的存储值回落到默认 1600')

// ---- 场景 5：多个挂载实例共享同一份 store（槽位常驻但不保证单例） ----------------------------------------------------------
const secondDock = first.registry.current.Component()
check(secondDock.props.store === dockEl.props.store, '同一 activation 的多个 Dock 共享同一份 store')
let notified = 0
const unsubscribe = secondDock.props.store.subscribe(() => { notified += 1 })
secondDock.props.store.update({ enabled: true, value: 1400 })
check(notified === 1, 'store.update 通知订阅者', String(notified))
unsubscribe()
secondDock.props.store.update({ value: 1420 })
check(notified === 1, 'unsubscribe 后不再通知', String(notified))

if (failures.length > 0) {
  console.log(`\n${failures.length} 项失败:\n- ` + failures.join('\n- '))
  process.exitCode = 1
} else {
  console.log('\n全部通过')
}
