/**
 * conversation-width bundle 的 Host 半边。
 *
 * 功能全在 Client 半边（`./client.js`，由 package.json 的 `dsh.client` 声明）：它持有
 * 一份宽度偏好，投影到 Conversation 主体上的内容宽度轴（`--dsh-chat-content-width(-resolved)`
 * 与跟随列宽的气泡上限 `--dsh-chat-bubble-max-width`），并在输入框下方提供一个编辑该偏好的条目。
 *
 * 这一行只为让 bundle 有一个已挂载的 Loader 条目、从而让 Web 外壳加载它的 Client
 * 半边；它不注册任何 Service、Event 或 Tool。
 */
export function apply() {}
