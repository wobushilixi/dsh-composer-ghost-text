# 输入框预测 · Composer predictions for DeepSeek Harness

给 DeepSeek Harness 加上类似 Codex「输入框预测」的体验：一轮回答正常结束后，如果输入框还是空的，就在 HTML 编辑器里淡显一条**可能的下一条消息**。按 `Tab` 会把这条建议填进真实草稿——**只填入、不发送**，你可以继续修改、删掉，或者直接忽略它。

这不是自动续写，也不会在你打字时补全正在写的内容。

![输入框预测效果：助手回答结束后，空输入框中淡显一条建议，右侧提示「Tab 填入」](docs/composer-predictions.png)

> **0.4.0 更新**：可在 **设置 → 输入框预测** 中一键启用/关闭，或指定预测使用的模型与推理强度；默认仍跟随当前会话模型。0.4.0 重点补强稳定性：固定模型不可用时会自动回退当前会话模型，只展示正常结束的预测，模型目录单项失败不再拖垮整页，并改进了输入法、重连和重复请求的处理。
>
> 公开仓库：[wobushilixi/dsh-composer-ghost-text](https://github.com/wobushilixi/dsh-composer-ghost-text) · 插件市场收录申请：[awesome-dsh-plugin#24622](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24622)

## 官方功能参考

OpenAI 在 Codex 桌面应用中把这个功能称为 **Composer predictions**（中文帮助中心叫「输入框预测」）：

- 英文：[Composer predictions | OpenAI Help Center](https://help.openai.com/en/articles/20001601-composer-predictions)
- 中文：[输入框预测 | OpenAI Help Center](https://help.openai.com/zh-hans-cn/articles/20001601-composer-predictions)

官方说明里和这个插件直接对应的几条行为：

- 模型完成回复后，消息框中**可能**出现一条建议；也可以不出现。
- 在桌面应用或电脑网页版按 `Tab` 接受，接受只会把**可编辑文本**填入消息框，**不会发送**。
- 你可以编辑建议、忽略它，或随时开始输入自己的消息。
- 它不会在你输入时补全文本；新一轮回复后可以再次出现建议。
- 是否显示由「设置 → 通用 → 输入框 → 显示预测建议」控制。

本项目不是 OpenAI 官方实现，也不包含 Codex 的专有代码；它是一个按上述交互语义为 DeepSeek Harness 编写的本地插件。

## 在 DSH 里怎么用

1. 正常聊天，等助手完成一轮回复。
2. 输入框为空时，稍等片刻，会看到一条颜色比正文浅的提示。右侧有一个小小的 `Tab 填入` 提示。
3. 按 `Tab`：建议写入输入框，**仍是草稿**；光标停在结尾，可以继续编辑，按回车才会发送。
4. 不想要怎么办：
   - 直接开始输入自己的内容；建议会立刻消失，这一轮不会再弹回来（切换会话或刷新也不会）。
   - 按 `Esc` 关闭本次建议，同样不会在之后回来。
   - 不动它就好；发下一条消息或开启新一轮会让它消失。切到别的会话时它不会跟过去，回到原会话时未处理的建议仍在，等你决定。
5. 当前这一轮没有可靠建议时，什么也不会显示；输入框的原生 placeholder 和 `Tab` 行为完全照旧。

## 行为细节

| 场景 | 行为 |
| --- | --- |
| 助手正常完成一轮，agent 空闲 | 250ms 后发起一次很小的辅助预测；成功后淡显在空输入框中 |
| 建议为 `NONE`、模型没有给出可信内容、请求失败或超时 | 不显示任何东西，不影响正常聊天 |
| 输入框为空、且焦点在编辑器内时按 `Tab` | 只有在建议可见时才由本插件接管：填入建议，不发送 |
| `Shift+Tab` / `Ctrl+Tab` / `Alt+Tab` / 带修饰键的 `Tab` | 完全不拦截 |
| 正在用输入法组合文字（IME） | 不拦截；组合开始时会关闭本次建议 |
| 用户开始输入、粘贴、添加附件、提交或进入非普通输入状态 | 本次建议消失；即使随后删空，也不会再次弹出 |
| 建议可见时按 `Esc` | 关闭本次建议，不阻止其他默认行为 |
| 新一轮开始 / agent 变为运行中 / 用户消息出现 | 立即取消待生成或显示中的建议 |
| 切换会话 | 旧会话建议不会串到新会话；回到原会话时，尚未处理的建议仍可见，已接受或已忽略的不会再回来 |
| 按 `Tab` 填入、按 `Esc`、开始输入或添加附件 | 立即在本地隐藏，并通知宿主清除这一轮的建议；切换会话/刷新/重连后也不会复活 |
| 拿不到模型路由、没有会话上下文、或等待超过 20 秒 | 放弃本次预测，保持安静 |
| 设置里固定的模型或推理档不可用 | 回退到当前会话模型再试一次；仍失败则不显示建议，不影响正常聊天 |

说明：

- `Tab` 填入的是 **HTML 编辑器中的真实草稿**（通过宿主公开的 `InputActions.setDraft`），不是只画在屏幕上的假文字，也不会调用 `submit`。
- 原生 placeholder 只会在建议真正可显示时被临时隐藏，并用它的实际几何位置来对齐文字，因此侧栏宽度、输入框高度、字号、缩放变化时都能对齐；建议隐藏后 placeholder 立刻恢复。
- 主题兼容：淡显建议由 `z-index: 30` 的宿主层绘制，高于编辑器的输入面（例如 Claude Style 的 `input-scroll` 是 `z-index: 2` 的定位层并带不透明背景）；不会因为主题抬高输入层而出现“placeholder 已隐藏但建议被盖住”的情况。
- 目前主要面向桌面端和电脑网页版（有 `Tab` 键的场景）。触屏设备没有做「空格接受」，以免影响正常输入。

## 怎样让它猜得更准

预测是对“你接下来最可能打什么”的概率性猜测，不能读心。从 0.2.0 起，我们用三处改动提高了命中率：

- **看到更多上下文**：最多取最近 14 条文本消息，单条最多 2,400 字符，总计最多 12,000 字符（之前是 8 条 / 1,600 / 6,000）。长会话里仍优先保留最新的对话尾部。
- **更明确的预测任务**：提示词要求模型先识别你的目标、当前决策与写作风格，优先预测你对助手问题的回答或下一步具体动作，避免“再举个例子 / 详细说说”一类套话；没有靠谱猜测时直接返回 `NONE`。
- **打开轻量思考**：预测默认仍使用当前会话的模型，但优先选它声明的 `medium → low → high → max` 思考档，不再默认落在关闭思考的 `off`；输出上限加到 2,048 tokens、超时 20 秒。这会比之前多等一会儿、多消耗一点 token。

这些改动是为了让预测更有依据，不是保证命中率；实际提升取决于模型、对话内容和你的提问习惯。

想看这版的实测命中情况：见 [`docs/ACCURACY.md`](docs/ACCURACY.md)（7 个场景、11 条预先写好的下一句；小样本实测，不是基准测试）。

0.3.0 与 0.4.0 没有改动这套预测策略本身：0.3.0 让模型和推理强度可以在设置页里更换，0.4.0 补强了稳定性与设置体验；上面的实测数据仍代表 0.2.0 默认设置下的表现。

也可以从使用侧帮它：

- 助手回复末尾若给出明确选项或问题，预测通常最准；希望它继续时，可以在回复里给可选的具体下一步。
- 换任务时新开会话，别让当前目标被长会话尾部裁掉。
- 想回到“快而省”的旧策略：在 **设置 → 输入框预测 → 推理强度** 选 `Off` 即可；如果仍想改变“自动”时的偏好顺序，可在 `index.js` 顶部 `REASONING_EFFORT_PREFERENCE` 最前面加上 `"off"`，把 `high` / `max` 提前则更偏准确，延迟和 token 也更高。

## 配置预测模型（0.3.0 起）

设置入口：左下角头像 → **设置**（或按 `Ctrl+Alt+,`）→ **输入框预测**。在插件管理里打开“输入框预测”bundle 时也会看到同一张设置页。

| 选项 | 说明 |
| --- | --- |
| 启用输入框预测 | 关闭并保存后：当前建议立即清空，之后不再为任何会话发起预测调用。默认开启。 |
| 预测模型 | 默认“跟随当前会话模型”（与 0.2.0 相同）；也可以固定一个模型。列表来自当前 DSH 已配置好的 provider / model，不需要在这里填 API key。固定后即使当前会话用着别的模型，预测仍走这里选的模型。 |
| 推理强度 | “自动（推荐）”沿用 0.2.0 的 `medium → low → high → max` 选择；也可以固定某个模型声明的档位。固定档位在保存前会校验，不支持会直接提示而不保存。 |
| 保存设置 | 写入 DSH 的插件配置，下一轮预测立即生效，不需要重启；保存时会清空当前建议。若配置接口不可用，会提示保存失败，不会假装保存成功。 |

怎么选：

- **想省 token**：固定一个更轻、更便宜的模型，推理强度选 `Off` 或 `Low`；不看建议时直接取消“启用输入框预测”。
- **想更准**：固定一个更强的模型，推理强度选 `High` / `Max`（等待时间和 token 也会增加）。
- 如果配置的 provider/model 后来不可用（例如账号退出或模型下线），预测会先回退当前会话模型再试一次；仍不可用就保持安静。改回“跟随当前会话模型”即可。设置页会保留已保存但当前不在目录中的模型项，便于你看到并改回。
- 设置页查询模型目录时，每个 provider / model 的调用都有 2.5 秒上限；某个 provider 出错或超时不会影响其它选项，页面会给出提示并提供“重新加载”按钮。成功目录缓存 60 秒，有失败时只缓存 5 秒，避免一直显示旧错误。

配置由 DSH 的配置编辑接口写入当前 profile 的 `cordis.patch.yml` 插件项，不依赖手改文件。

## 安装

这是一个 DSH bundle 插件，位于本目录 `dsh-composer-ghost-text/`。在 DSH 的插件管理中把该目录作为本地 bundle 安装，或用 `plugin_manager` 的 `install_bundle` 指向这个目录即可。它会通过 `cordis.patch.yml` 加入 `composer-predictions` 项。

从 GitHub 安装（DSH CLI / web profile）：

```bash
dsh plugin add github:wobushilixi/dsh-composer-ghost-text
```

> **首次安装 / 启用后请重启一次 DSH。** 已经运行的桌面进程不会热重建新启用的 bundle；按插件管理给出的提示重启后，输入框预测才会生效。本插件在 DSH 0.3.0-rc.4 上验证，重启前的原会话不会丢失。
>
> **更新插件文件后：** 在插件管理里重新启用一次即可触发组件重组，尝试热加载新的浏览器端代码；若页面仍是旧表现，按 `Ctrl+R` 刷新页面或重启一次 DSH。

安装后不需要单独启动服务：宿主端注册同源 SSE（NDJSON）路由 `GET /composer-predictions/events?sessionId=...`、建议清除路由 `POST /composer-predictions/dismiss`，以及设置读写路由 `GET/POST /composer-predictions/settings`（均需通过 DSH 的同源鉴权）；浏览器端通过 `conversation.input.overlay` 插槽显示建议，通过 `settings.section` 插槽提供设置页。

卸载：在插件管理中移除这个 bundle，或停用它。不会改动任何会话记录。

## 它是怎么工作的

### 宿主端 `index.js`

- 监听会话的 `turn/end` 与 `agent/status` 事件。只有 `turn/end` 原因为 `completed` 且 agent 空闲时，才在 250ms 后开始预测；一旦出现新轮次、用户消息或 agent 开始运行，就取消计时器与在途请求。
- 只有在浏览器端有订阅时才调用模型，避免后台对每个会话无谓地发请求。
- 路由规则：设置里指定了 provider/model 时先尝试它；如果 `prepareCall` 失败，而且当前会话/默认路由与它不同，就回退到当前会话模型再试一次；否则使用当前会话的 provider/model。通过 `ctx.llm.prepareCall(...)` 准备调用；推理强度若为自动，则优先选该模型声明的 `medium → low → high → max`（不再默认取 `off`，也仍不继承 DSH 默认的 `max`）；输出上限 2,048 tokens，总超时 20 秒，不使用任何工具。
- 上下文只取 `session.deriveMessages()` 里最近的用户 / 助手文本：最多 14 条消息、每条最多 2,400 字符、总计最多 12,000 字符，只保留尾部。工具调用、推理块和图片不会进入预测请求。
- 对模型输出做轻量清洗：去掉代码围栏、列表前缀、引号、常见标签与多行，只保留一行，最长 120 字符；如果结果是 `NONE` 或清洗后为空，就不显示建议。只有预测流以 `stop` 正常结束才展示；截断（`max-tokens`）、被中断、失败或缺少结束块的半句话一律丢弃。
- 每个会话只保留一个内存状态；生成的建议**不写入会话记录**，也不会自动填到输入框。
- 通过同源、要求在 `webServer.register` 边界完成 DSH 鉴权（`auth: "required"`）的 `GET /composer-predictions/events`（`application/x-ndjson`）向当前页面的订阅者推送状态：`idle` / `pending` / `ready`，以及带序号 `turn` 的建议。20 秒心跳保活；断线后浏览器端按 1/2/4/8 秒退避重连。宿主最多跟踪 128 个会话，超过时先清理最老的、没有进行中预测和订阅者的空闲会话。
- 用户接受、按 `Esc`、开始输入、添加附件或开始发送时，浏览器端向同源 `POST /composer-predictions/dismiss` 发送 `{ sessionId, turn }`，宿主只清除与该轮次完全匹配的状态。因此已处理的建议不会在切换会话、刷新或重连后复活，迟到的请求也不会误清下一轮的新建议。
- 设置路由 `GET /composer-predictions/settings` 返回当前配置、可选的 provider/model/推理档与部分目录加载失败的告警；`POST /composer-predictions/settings` 校验并写入 `enabled`、`provider`、`model`、`reasoningEffort` 四个字段，固定模型不支持所选推理档时返回 400 而不会写入；校验通过后经 `ctx.get("configEditor").edit(...)` 持久化到插件配置，并清空当前建议与目录缓存。关闭 `enabled` 后不会再发起预测调用。三个 HTTP 路由都在 webServer 注册边界要求 DSH 鉴权；设置页的保存失败会明确显示错误，而不是静默当成成功。

### 浏览器端 `client.js`

- 作为 `conversation.input.overlay` 的一个会话级装饰注册（顺序 8，命名空间 `composerPredictions`，内置中英文，对于其他语言回退到英文）；同时注册 `settings.section` 设置页组件。
- 用 `useInput` 读取真实草稿、附件数与输入阶段，用宿主 `t` 及主题变量 `--dsw-alias-*` 配色；建议文字使用 caption 级弱化色，不新增按钮或面板。
- 仅当 `status=ready`、草稿为空、无附件、输入阶段为 `plain`、且当前会话与该轮次一致时才显示。
- 建议可见时用捕获阶段 `keydown` 监听 `Tab`，确认焦点在同一个 composer 的 `[data-composer-input]` 上、不是输入法组合、没有修饰键，再 `preventDefault + stopPropagation + stopImmediatePropagation` 并调用 `inputActions.setDraft(suggestion)`。
- 对同一个 `sessionId + turn` 的“忽略/接受”请求去重：正在发送或已经成功的不重复发，网络/服务器失败会稍后自动重试一次，避免切换会话或重连时旧建议复活。输入法组合结束后焦点移出输入框也会正确复位，不会让 `Tab` 永久失效。
- 定位优先使用原生 `[data-composer-placeholder]` 的实时 `getBoundingClientRect()`（回退到编辑器文本框的 computed padding / line-height），通过 `ResizeObserver` + 窗口尺寸 + 字体加载事件同步；因此不需要猜 CSS 像素。
- 可访问性：视觉建议标记 `aria-hidden`，另有一个视觉隐藏的 `role="status" aria-live="polite"` 区域，在建议出现时用当前语言读出建议和「按 Tab 填入」的说明。

### 语言

目前提供简体中文和英文两套界面。插件运行时的文案以中文 key 为基准；当所在语言没有对应翻译时，非中文环境回退为英文。如需要更多语言，可在 `client.js` 的 `MESSAGES` 中按相同 key 添加，并在 `locale/` 中补充插件管理页的 `meta`。

## 隐私与边界

- 生成建议会把**当前会话最近一段纯文本**（最多 12,000 字符）和预测提示词发送给预测模型提供方：默认是当前会话所用的模型，若在设置里固定了模型则是那个模型。属于一次额外模型调用，可能产生相应的 token 消耗；具体是多少取决于所选模型、上下文和推理档，无法预先给出固定数字。
- 不会调用工具，不会读取记忆或连接器，不会向会话日志写入建议，也不会自动发送任何内容。
- 预测基于历史文本，可能不准确或重复已经完成的步骤；它只是可编辑的草稿，请在发送前检查。
- 仅对正常完成的轮次尝试预测；被中断、出错、达到最大 token 的轮次不会触发。
- 这是一个本地插件。临时停用可在 **设置 → 输入框预测** 取消“启用输入框预测”，也可以在插件管理里禁用/卸载，或在本目录的 `cordis.patch.yml` 中停用对应项；设置页的更改通过 DSH 的配置编辑接口持久化。
- 从「每轮预测一次」的角度，它是 Codex 输入框预测的近似实现；它不会训练模型，也不保证每轮都有建议。

## 开发与验证

```powershell
# 语法检查（使用 DSH 运行时的 Node）
node --check index.js
node --check client.js

# 纯函数单元测试（清洗、上下文裁剪等）
node --test test/*.test.mjs
```

依赖的宿主接口来自当前 DeepSeek Harness（0.3.0-rc.4 profile）已公开的 `session/event`、`agent/status`、`llm.prepareCall`、`llm.listProviders` / `listModels` / `resolveModelInfo`、`webServer.register`、`configEditor`、`slots`、`locale` 与 `InputActions.setDraft`；没有修改 DSH 本体的任何文件。若未来 DSH 调整这些内部接口，可能需要同步适配。

当前 `test/index.test.mjs` 有 21 项测试，覆盖上下文裁剪、清洗、清单、层叠、鉴权要求、dismiss 路由竞争、模型目录失败隔离、设置读写与校验、固定路由回退、截断流拒收等路径。`node --test test/*.test.mjs` 与两个 `node --check` 已通过；需要说明的是，浏览器端目前以真实页面手工/脚本验收为主，没有 DOM 自动化测试框架。

实际安装与端到端验收结果（含修复的会话切换问题、Claude Style 输入层遮挡问题与已知边界）见 [`docs/VERIFICATION.md`](docs/VERIFICATION.md)。
0.2.0 的准确度小样本实测见 [`docs/ACCURACY.md`](docs/ACCURACY.md)。

## 文件

- `index.js` — 宿主端：事件监听、预测调用、清洗、同源状态流、配置校验与设置读写。
- `client.js` — 浏览器端：overlay 插槽组件、Tab 接受、本地隐藏并同步告知宿主忽略/接受、样式、设置页组件。
- `cordis.patch.yml` — 把插件插入 DSH profile bundle 层。
- `locale/en.json`、`locale/zh.json` — 插件管理里的标题与说明。
- `icon.svg` — 原创图标（透明底；36×36；淡紫色对话气泡 + 小 Tab 键）。
- `docs/VERIFICATION.md` — 实际验证记录、证据与已知边界。
- `docs/ACCURACY.md` — 0.2.0 准确度实测（方法、11 条预测、评分与限制）。
- `docs/composer-predictions.png` — 建议出现时的界面截图（仅裁剪出对话区与输入框）。
- `docs/claude-style-predictions.png` — 在 Claude Style 主题下复测修复后的界面截图（仅裁剪出对话区与输入框）。
- `docs/settings-config-prediction.png` — 设置页与配置模型后的预测效果截图。
- `screenshots.json` — 交给 DSH 插件市场的截图清单（图片托管在本仓库内）。
- `test/index.test.mjs` — 纯函数、清单与 dismiss 路由的单元测试。
