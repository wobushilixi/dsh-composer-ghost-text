# 验证记录

- 日期：2026-12-19（含 Claude Style 层叠修复复测、0.2.0 准确度调优、0.3.0 可配置模型与 0.4.0 稳定性补强）；2026-12-22 增补 0.5.0（旧会话 catch-up、历史前缀补全与逐词接受）、0.5.1（历史补全定位、附件可见性修复）、0.5.2（输入后删空恢复、IME 临时隐藏）、0.6.0（用量统计、独立模型预测开关、可调上下文与无人观看取消）、0.7.0（预测偏好、工具操作摘要、归一化与跨会话历史补全）、0.8.0（提示词优化按钮、对比预览与采用后填入）与 0.9.0（默认关闭的行内续写、`Alt+G` 重猜）；2026-12-23 增补 0.10.0（更完整的长预测、更早用户消息摘要、多行建议自动撑高输入区）、0.11.0（更早轮次成对摘要、头尾保留、写作长度提示与提示词重构）与 0.11.1（路由准入：`engines.dsh` 下界、清单去披露）；2026-12-24 增补 0.12.0（语义压缩早期对话、离线预测基准与可关闭设置）与 0.13.0（标准 / 扩展上下文预设、`expanded-semantic` 组合基准与 24 回合补充集）
- 运行环境：Windows；DeepSeek Harness 0.3.0-rc.4（桌面安装的 DSH 内核）
- 插件：`dsh-composer-ghost-text@0.13.0`（桌面 profile 链接的本目录；0.13.0 只新增客户端上下文预设与 `expanded-semantic` 组合基准、补充长对话用例，未改宿主预测逻辑；桌面 profile 已重新启用插件，运行内核为 DSH 0.3.0-rc.4）

## 安装状态

- 0.1.0–0.3.0 阶段以旧名 `dsh-composer-predictions` 安装在当前 `desktop` profile。0.4.0 为避免与 npm 上已被占用的同名包混淆，改用唯一包名 `dsh-composer-ghost-text`：先用 `dsh plugin --profile desktop remove dsh-composer-predictions` 移除旧链接，再用 `dsh plugin --profile desktop add link:...\dsh-composer-ghost-text` 重新链接。操作后 `desktop/package.json` 的 `dependencies` 中只有新链接，`dsh.profile.bundles` 也只含新名称。
- 首次安装（旧名）返回 `restart-required`。原因是当时桌面进程早于安装启动，宿主内的 bundle 解析快照不会就地替换；这不是插件加载报错。用户随后已自行重启 DSH；重启后确认 `include:composer-predictions` 为 `active`，客户端 overlay 插槽有本插件条目，宿主路由也已注册（未鉴权的 `/composer-predictions/events?sessionId=...` 返回 `401`，而不存在的 `/composer-predictions/...` 与 `/...` 返回 `404`）。
- 用户重启后反馈当前会话（Claude Style 主题）没有显示淡显提示；根因与修复见下文“Claude Style 兼容性修复与复测”。修复写入后，通过 `plugin_manager.set_plugin(target: "include:composer-predictions", enabled: true)` 触发重组，返回 `application: "applied"`；若已打开页面没有热更新到新的 `client.js`，刷新页面或重启一次 DSH 即可。
- 下方端到端验收在另起的临时隔离实例中完成：0.1.0/0.2.0 阶段从内置 `web` profile 复制出 `predictions-test`；0.3.0 阶段新建 `settings-test` 并链接同一份插件与 `dsh-claude-style`；两者都用独立端口启动，复用同一个 `DSH_HOME` 和模型账号。验收结束后，临时进程、测试 profile、测试会话与临时目录均已清理；真实 `desktop` profile 中保留安装与启用状态，未改动 DSH 本体文件。

官方行为参考（2026-12-19 查阅）：

- [Composer predictions — OpenAI Help Center](https://help.openai.com/en/articles/20001601-composer-predictions)
- [输入框预测 — OpenAI Help Center（中文）](https://help.openai.com/zh-hans-cn/articles/20001601-composer-predictions)

## 自动化测试

在最终代码上重新运行：

```powershell
node --check index.js
node --check client.js
node --test test/index.test.mjs
```

本机 PATH 没有 Node，因此使用 DSH 自带的 Node 运行时（`resources/runtime/primary-runtime/dependencies/node/bin/node.exe`）。结果：

- `index.js` 语法检查：通过
- `client.js` 语法检查：通过
- 单元测试：**61 项通过，0 项失败**（约 9.8 秒，9797.9ms）

覆盖内容：

- `buildTranscript`：只取结尾的用户 / 助手文本，忽略非文本块；必须以便于续写的助手消息收尾；按 14 条消息、单条 2,400 字符与总计 12,000 字符的上限从尾部截断。
- `choosePredictionReasoning`：优先选 `medium → low → high → max` 等轻量思考档，不默认选择 `off`；只剩 `max` 或 `minimal` 时能正确回退，无可用档位时返回 `null`。
- `buildUserPrompt`：数据中的分隔符不会破坏提示词边界。
- `sanitizeSuggestion`：普通回答、代码围栏、`Suggested:` 等前缀、引号、列表符号、多行折叠、`NONE` / 空值、240 字符上限。
- 包清单：host、client、locale、icon 声明完整。
- 客户端层叠回归：`.dsh-cp-host` 的 `z-index` 为 30，且建议可见时隐藏原生 placeholder 的 CSS 规则存在。
- dismiss 路由：GET 返回 405；非法 JSON / 非法 `sessionId` / 负数 turn 返回 400；只清除匹配的 `(sessionId, turn)`；已清除的 pending 任务不会继续发起模型调用；已进入 pending 的不匹配 turn 不受旧请求影响。
- 可配置路由与推理（0.3.0）：`configurePrediction` / `activeRoute` 验证了固定路由、无效覆盖回退当前会话模型、显式推理档与自动档；`readPredictionSettings` / `validatePredictionSettingsInput` 验证了默认值、字段归一与非法设置拒绝；settings 路由测试通过真实 `configEditor.edit` 形状写回配置，并验证了某个 provider 的模型目录失败不会拖垮其他 provider。
- 稳定性补强（0.4.0）：新增断言验证三个 HTTP 路由都在 `webServer` 注册边界声明鉴权；固定预测路由无法准备时只回退当前会话模型一次（不会无限重试）；预测流被截断（`max-tokens`）时不产生建议；解构目录时的 provider/model 并发查询与失败隔离、显式推理档保存校验、dismiss 竞争与重试去重等逻辑与旧测试共同运行。
- 0.5.0：`extractUserHistory` 验证只保留近期用户文本、跳过系统提醒和超长消息；`findCatchUpTurn` 验证异步分块倒序扫描找到最新 completed turn；旧会话首次打开只 catch-up 一次且 dismiss 粘滞；ready 后重连只重放不重复调用模型；running agent 延后到 idle；会话尚在加载或事件日志为空时退避重试直到成功或终止。
- 0.5.1：新增静态回归测试「client anchors history completion after the last glyph and does not gate suggestions on attachments」，从 `client.js` 的 `measureCaretOverlay` 到 `measureOverlay` 之间断言定位使用 `rect.right - anchorRect.left` 且不含旧的 `rect.left - anchorRect.left`，并断言不再使用 `attachmentCount` 门控建议。
- 0.5.2：新增静态回归测试覆盖：`isBlankDraft` 将空白/换行视为空草稿；清除建议的 effect 不再依赖 `draft`，只在发送阶段触发；可见性改用 `blankDraft`；IME 组合只临时隐藏、不调用 `postDismiss`；`Escape` 与 `Tab` 仍显式结束建议。
- 0.6.0：验证 `llmEnabled` 独立开关（关闭后不启动模型调用，但仍下发本会话历史）、`contextMessages` / `contextChars` 的可调范围（2–30 / 1,000–30,000）、用量统计路由的鉴权、GET 与 POST 重置、非法值拒绝，统计中的 calls / token / outcome / accepted / dismissed、`buildTranscript` 尊重可调上限，以及最后一个 SSE 订阅断开时会取消在途调用、重连后可再次补发。
- 0.7.0：新增 `buildToolSummary` / `buildUserPrompt` 测试，验证工具摘要只统计最近一轮的 `tool-call`、按次数排序、文件名去重、错误计数、700 字符上限，且不泄露原始工具输出或旧轮次；验证带 `predictionPreference` 的 `<prediction_preference>` 段、带 `toolSummaryEnabled` 的 `<tool_activity>` 段仅在启用时出现且数据中的闭合标签会被转义。新增跨会话历史测试：只合并同 `cwd` 的 `delegationDepth === 0` 根会话、跳过其它工作区与子代理、去重、当前会话条目保持在后，并验证同工作区另一个会话发消息时会向已订阅会话重新广播 `history`。读取设置校验覆盖 `predictionPreference` 长度/控制字符、`toolSummaryEnabled` 与 `historyCrossSession`。
- 0.8.0：新增提示词优化 helpers 测试，验证上下文只取最近 6 条、合计 ≤4,000 字符且没有用户消息时为空，`buildOptimizeUserPrompt` 正确包裹草稿、上下文并转义闭合标签，`sanitizeOptimizedPrompt` 清理代码围栏、标签与多余空行并限制 24,000 字符；路由测试覆盖 POST 请求、请求校验（空/超长/非 JSON/GET）、总开关关闭、固定模型回退一次、截断/空结果拒收、优化返回不污染预测状态与统计；另加客户端静态断言确认按钮仅通过显式「采用」调用 `setDraft`、不会调用发送 API。
- 0.9.0：新增行内续写 `continue` 路由测试，覆盖请求校验、三开关门控、`inlineMinChars` 门槛、模型回退、截断/空结果拒收、12 秒超时、旧请求被新请求取代，以及结果不接入 `handledTurns` 或用量统计；新增 `regenerate` 路由测试，覆盖当前 ready/pending 轮次、从日志回退到最近 completed turn、无轮次与 agent busy 的 409、非法会话与总开关关闭；并更新设置校验与客户端静态回归，验证 `inlineEnabled`、`inlineDelayMs`、`inlineMinChars` 的默认值/范围/禁用态、行内续写不抢历史补全、`Tab`/`→`/`Alt+G` 的接线、不调用发送 API，以及空草稿后恢复 LLM 建议。
- 0.10.0：新增 `buildEarlierUserBrief` 测试（非数组/空输入、跳过 UUID 与系统提醒、每条 ≤360 字符且保留头尾、优先保留原始请求、按预算选最近较早消息、最多 8 条）；新增 `buildConversationContext` 预算测试（上下文 <2,000 时不生成摘要；默认 12,000 时摘要上限 2,400 且尾部预算相应减少；尾部优先）；`buildUserPrompt` 断言 `<earlier_user_messages>` 段仅在摘要存在时出现且闭合标签被转义；`sanitizeSuggestion` 断言多行折叠与 240 字符上限（200 保留、400 截到 240，按 Unicode 码点）；客户端静态回归断言空输入框建议使用 `white-space: pre-wrap`、测量高度后只在长建议需要时撑高 `[data-input-scroll]` 并在收起时恢复、保留 `Tab` / `Alt+G` 行为。测试计数 48 → 53。
- 0.11.0：新增 `buildEarlierConversationBrief` 测试（成对保留用户请求与对应的最近助手产出、原始请求优先、跳过系统提醒、逐条与总量预算、头尾保留及孤立开头裁剪）；新增 `buildUserStyleHint` 测试（只按长度统计、不泄露原文）；更新 `buildConversationContext` / `buildUserPrompt` 测试，断言更早对话摘要与写作长度作为独立不可信段注入并转义边界标签；新增 `clipMiddle` 头尾保留与孤立 assistant 开头裁剪回归、240 字符长预测集成测试，以及客户端对 0.11.0 提示词/多行能力的静态断言。测试计数 53 → 55。
- 0.11.1：新增清单测试，断言 `engines.dsh === "^0.3.0-rc.4"`，确保只允许支持 `webServer` 原生 `auth: "required"` 的 DSH 版本安装；既有路由静态测试继续断言七个 HTTP 路由全部显式声明鉴权。测试计数 55 → 56。
- 0.12.0：新增语义压缩单元/集成测试，覆盖更早轮次源选择（最多 10 轮、700/350/6,000 字符、原始请求优先、跳过提醒与不完整轮次）、`clipMiddle` 复用与预算、语义简报清洗（去围栏/前缀、保留多行标签、1,500 字符上限、空值）、`earlierLossy` 判定与不丢轮时不触发压缩、压缩成功时替换摘要并单独计入 `semanticCalls` / `semanticCompressed` / `semanticInputTokens` / `semanticOutputTokens`、压缩失败/空结果/路由准备失败时静默回退到确定性摘要且不污染 `calls`、关闭 `semanticCompression` 后不发起任何压缩调用、上下文预算与 `buildUserPrompt` 的 `<earlier_conversation>` 语义/来源说明，以及设置读写的 `semanticCompression` 默认开启与非法类型拒绝。另增加客户端静态断言，确认设置页存在语义压缩开关与语义统计。测试计数 56 → 60。
- 0.13.0：新增客户端与基准静态回归「client exposes context presets and the benchmark includes expanded-semantic」：设置页存在 `dsh-cp-context-preset` 下拉框、标准 / 扩展预设分别为 14 条 / 12,000 字符与 30 条 / 30,000 字符、手动修改任一数字回退为“自定义”、`changeContextPreset` 只作用于上下文数字，以及 `bench/run.mjs` 声明 `expanded-semantic` 模式与默认四模式顺序。宿主预测代码、设置校验与路由未改，旧测试全部保持通过。测试计数 60 → 61。

## 真实界面端到端验收

> 0.11.0 的浏览器验收见下文「更早轮次摘要与写作长度（0.11.0）」；0.12.0 只改宿主端语义压缩与设置页小改动、0.13.0 只新增客户端上下文预设与基准，均没有重跑真实浏览器 E2E，详见「语义压缩与离线基准（0.12.0）」与「上下文预设与组合基准（0.13.0）」；0.10.0 的浏览器验收见「更完整的长预测与多行布局（0.10.0）」；0.9.0 的浏览器验收见「行内续写与 Alt+G 重猜（0.9.0）」；0.8.0 的浏览器验收见「提示词优化（0.8.0）」；0.7.0 的浏览器验收见「预测偏好、工具操作摘要与跨会话历史（0.7.0）」；0.6.0 的浏览器验收见「用量统计、独立模型预测开关与可调上下文（0.6.0）」；0.5.2 的浏览器验收见「输入后删空恢复与 IME 处理修复（0.5.2）」；其余小节保留 0.5.0 / 0.5.1 及更早版本的原始记录。

方式：通过真实浏览器打开隔离实例的 DSH Web UI，用真实模型（测试中使用 DeepSeek-V4.1-Flash）在标准主题下进行了 6 轮对话，并在浏览器里直接按 `Tab`、`Shift+Tab`、`Esc`、输入内容、切换会话。发现 Claude Style 层叠问题后，又在启用 `dsh-claude-style@0.23.4` 的隔离实例中额外进行了 2 轮对话；0.3.0 的设置页与配置后预测也在启用 `dsh-claude-style@0.23.4` 的隔离实例中单独验收。涉及建议可见性、草稿内容、placeholder、网络请求与 DOM 的断言均在页面内读取。**0.1.0–0.3.0 的 E2E 证据见下文；0.4.0 的改动以单元测试、语法检查与宿主热重载验证为主，未重跑整轮浏览器矩阵；0.5.0 在清理掉调试日志的干净构建上重新做了真实页面 E2E，见“旧会话 catch-up 与历史前缀补全（0.5.0）”。**

### 通过的项目

| 检查项 | 观察结果 |
| --- | --- |
| 助手正常完成一轮后出现建议 | 第 4、5、6 轮均出现；从点击发送到建议出现分别约为 1.14 s、2.65 s、2.33 s（含模型回答耗时，仅为本机观察值） |
| 建议的显示形式 | 空输入框内出现一行淡化文字，右侧有 `Tab 填入` 提示；原生 placeholder 暂时隐藏。截图见 [composer-predictions.png](composer-predictions.png) |
| `Tab` 接受 | 按 `Tab` 后，真实可编辑草稿等于建议文本；没有发送、没有新增消息；光标在编辑器内，随后可继续编辑或全选删除 |
| 只填入、不发送 | 接受建议后页面仍停留在原轮次，没有新增用户消息或助手回复，草稿一直保留到用户自行处理；后续测试中只有点击发送按钮才提交消息 |
| 接受后可编辑 | 在填入的草稿末尾追加 ` 请用生活中的例子说明。` 成功；此时建议已隐藏；清空草稿后建议不复活 |
| `Shift+Tab` 不被接管 | 建议保持可见、草稿仍为空、焦点按浏览器默认行为移到下一个按钮；说明本插件只接管无修饰的 `Tab` |
| `Esc` 忽略 | 按 `Esc` 后建议立即隐藏、原生 placeholder 恢复；`POST /composer-predictions/dismiss` 返回 `200 {"ok":true,"cleared":true}`；切到新会话再切回原会话，建议不再出现 |
| 未处理的建议跨会话保持 | 不按任何键切到新会话：新会话不显示旧建议；切回原会话：同一条建议仍在、草稿仍为空 |
| 输入即忽略并持久 | 建议可见时输入 `先不问了，`：建议立刻消失，宿主收到 `cleared:true`；清空输入并切走再切回后仍不复活，placeholder 恢复 |
| 忽略后新一轮仍能预测 | 按 `Esc` 忽略一条建议后，发送下一条消息，新的建议正常出现；新一轮可再次按 `Tab` 接受或忽略 |
| 已接受不复活 | 按 `Tab` 填入一条建议后清空草稿、切走再切回：已接受的建议不再出现，placeholder 正常恢复 |
| 只对当前会话展示 | 建议的 SSE 状态按 `sessionId` 订阅；切走时不会把旧会话的建议带到新会话 |

### 验收中发现并修复的问题

第一轮验收时，“忽略”状态只保存在浏览器组件里，没有告诉宿主。于是按 `Esc` 后切到另一个会话再回来，组件重新挂载，从宿主仍为 `ready` 的状态里又把同一条已忽略建议显示出来；开始输入后清空草稿也有同样的复活风险。

修复方式是新增同源 `POST /composer-predictions/dismiss`，请求体为 `{ sessionId, turn }`；宿主只清除与当前轮次完全匹配的 `ready` / `pending` 状态，客户端在显式结束建议的场景通知宿主（0.1.0 阶段包括接受、`Esc` 与开始输入；0.5.1 起添加附件不再隐藏建议；0.5.2 起开始输入/IME 组合不再通知，只有 `Tab` 接受、`Esc` 与发送阶段会结束当轮建议）。修复后重新启动隔离实例并复测：`Esc`、输入忽略、`Tab` 接受三条路径都收到 `200 cleared:true`，清空草稿、切换会话再回来均不再复活；同时未处理的建议仍能跨会话保留。

### Claude Style 兼容性修复与复测

- 用户重启后反馈：当前会话助手已结束、输入框为空，却看不到下一条提示，原生 placeholder 也没有显示；该会话启用了 Claude Style 主题。
- 在隔离实例中加载 `dsh-claude-style@0.23.4` 与插件复现：发送“用一句话解释什么是递归。”后，宿主已生成建议且 `data-visible="true"`，但截图里输入框只有光标。ghost 自身的颜色、透明度、可见性计算样式均正常。
- 根因：Claude Style 的编辑器外层 `.GRgSLq_scroll`（`part=input-scroll`）是 `position: relative; z-index: 2` 且带不透明背景；`.dsh-cp-host` 原先也是 `position: absolute; z-index: 2`，overlay anchor 在 DOM 中位于该输入层之前，在同一个堆叠上下文里被输入层盖住。插件此前正确隐藏了 placeholder，因此表现为“placeholder 没了，建议也看不见”。
- 修复：把 `.dsh-cp-host` 的 `z-index` 提高到 `30`（`client.js` 顶部 CSS）。宿主仍在 composer card 的堆叠上下文内，不改变布局、不接管指针，并保留原有 placeholder 几何对齐。
- 修复后重启隔离 host 并再次完成一轮对话，新建议“再举个例子，用递归和循环分别实现阶乘。”可见（`rect = [335, 719, 716, 24]`，计算 `z-index` 为 30，原生 placeholder 隐藏），见 [claude-style-predictions.png](claude-style-predictions.png)。按 `Tab` 后草稿等于该文本、建议与 `Tab 填入` 提示隐藏、placeholder 恢复；页面仍为 2 轮、没有新增消息，即没有自动发送。
- 自动化回归：`test/index.test.mjs` 新增对 `.dsh-cp-host` `z-index: 30` 及 visible 时隐藏 placeholder 的 CSS 断言；最终 14 项测试全部通过。

### 预测准确度调优（0.2.0）

- 触发：用户确认 Claude Style 下建议已恢复显示后，提出“怎么才能更准确地猜出我下一条要发什么”。
- 旧行为：上下文最多 8 条消息、单条 1,600 字符、总计 6,000 字符；输出上限 768 tokens、超时 15 秒；推理档直接取 `model.reasoning.efforts[0]`。当前桌面使用的 `dsh-opencode-go@0.7.3` 在满足条件的 DeepSeek V4.1 Flash 路由上会把 `off` 插到候选列表首位，旧写法因此有落在“关闭思考”档的风险。
- 新行为（0.2.0）：上下文扩到 14 条、单条 2,400 字符、总计 12,000 字符；输出上限 2,048 tokens、超时 20 秒；新增 `choosePredictionReasoning`，优先选 `medium → low → high → max`，不再默认取最低档；重写系统提示，要求先识别用户目标和当前决策、在助手提问时预测用户回答、给出具体下一步并匹配语气，没有靠谱猜测时输出 `NONE`。
- 热加载：写入 0.2.0 后，通过 `plugin_manager.set_plugin(target: "include:composer-predictions", enabled: true)` 触发热重载；返回 `changed: false, application: "applied", warnings: []`。这表示宿主接受了本次组件重组，不等同于完成新一轮浏览器 E2E 验收。
- 验证范围：`index.js` / `client.js` 语法检查通过，单元测试 14/14 通过。Claude Style 下的真实浏览器 E2E 验证的是 0.1.0 的显示、`Tab` 接受与 dismiss 行为；0.2.0 只改了预测内容、上下文规模与推理档选择，没有重新执行完整浏览器 E2E，也没有做命中率基准测试。预测命中率受模型与对话影响，无法保证提升幅度；开启轻量思考后延迟与 token 消耗会增加。

### 可配置模型与设置页（0.3.0）

- 触发：用户询问预测是否会浪费 token，并明确要求“可以自由的配置，使用的模型”。
- 实现：`index.js` 新增 `Config`（`enabled`、`provider`、`model`、`reasoningEffort` 四个字段，均可热改）与 `GET/POST /composer-predictions/settings`；预测时优先使用设置中固定且仍被 DSH 配置的 provider/model，否则回退当前会话模型。`reasoningEffort: "auto"` 沿用 0.2.0 的 `medium → low → high → max` 轻量思考选择；显式档位不受欢迎时回退自动。客户端新增 `settings.section` 设置页（`dsh-composer-ghost-text`），可选择启用/关闭、预测模型、推理强度并在保存后读取新设置；保存会清空当前建议。关闭后不再发起预测调用。
- 真实宿主热加载：`plugin_manager.set_plugin(target: "include:composer-predictions", enabled: true)` 返回 `application: "applied"`；宿主 `Config.listConfigs()` 中该项由 `absent` 变为 `schema`，客户端 `settings.section` 出现了 order 50 且 active 的本插件条目，桌面 host 的 `/composer-predictions/settings` 从未注册时的 404 变为 401（确认新路由已注册，未鉴权请求被拒绝）。期间发现 link 插件所在的 workspace 不能直接解析 `@deepseek-ai/schemastery`，改为按 `createRequire(process.argv[1])` 从 DSH 运行时解析后二次 HMR 成功。
- 单元测试：18 项全部通过（约 0.43 秒）；新增 4 项覆盖固定路由/推理档、设置读取与校验、通过 `configEditor` 保存设置、模型目录单个 provider 失败隔离。
- 隔离 E2E：从 `web` 模板新建 `settings-test` profile，链接同一份插件与 `dsh-claude-style@0.23.4`，独立端口运行，模型为 DeepSeek 账号下的 DeepSeek-V4.1-Flash。经真实浏览器与真实设置 UI 验证：
  - 设置 dialog 左侧出现“输入框预测”；页面显示启用开关、“预测模型”和“推理强度”两个下拉框，以及“保存设置”按钮。通过 API 预先写入的 `deepseek-v4-pro` / `high` 能正确回显。
  - 在 UI 中选择 `DeepSeek-V4.1-Flash`、推理强度“自动（推荐）”并点击“保存设置”，页面显示“已保存，下一条预测生效。”；随后 `GET /composer-predictions/settings` 返回 `provider: "deepseek-account", model: "deepseek-flash", reasoningEffort: "auto", enabled: true`，profile 的 `cordis.patch.yml` 已持久化；关闭并重新打开设置仍显示这些值。
  - 在配置后的会话中发送“用一句话解释什么是递归。”：助手回答完成后，空输入框显示建议“再举一个代码例子”和 `Tab 填入`，原生 placeholder 隐藏；`data-visible="true"`、`cardAttr="visible"`，截图见 [settings-config-prediction.png](settings-config-prediction.png)。这证明设置中固定的模型和在“自动”档确实能生成建议。
  - 焦点在输入框内时按 `Tab`：真实草稿变为“再举一个代码例子”，建议与提示消失、`cardAttr` 清除，已完成回复数量仍为 2，没有自动发送。若设置 dialog 关闭后焦点尚未回到输入框，按 `Tab` 只执行正常焦点移动，不会抢键；点击/聚焦输入框后恢复正常接受。
  - 说明：设置页两次截图都遇到浏览器渲染帧延迟（JavaScript 与无障碍/DOM 快照均正常），因此没有设置页截图；设置项、保存和复读通过真实 UI 交互 + DOM/API 断言验证。0.3.0 没有改动 Tab 接受逻辑，之前的 Esc/输入忽略/会话切换/Claude Style 层叠回归仍由相同代码路径与自动化测试覆盖。

### 稳定性补强与上架准备（0.4.0）

- 触发：用户要求“完善这个插件，实现真正可用并且流畅”，随后要求协助上架 DSH 插件市场。
- 服务端变化：去掉不必要的 `connection` 注入，三个 HTTP 路由全部明确在 `webServer.register` 边界声明 `auth: "required"`；`listPredictionModelCatalog` 并发查询所有 provider/model 的模型目录和推理档，单 provider 失败/超时（2.5 秒）不影响其它选项，并返回告警；成功目录缓存 60 秒、有失败时只缓存 5 秒；保存设置后缓存与旧建议一起清除；固定路由 `prepareCall` 失败时最多回退当前会话路由一次；只有 `finish.kind === "stop"` 的完整输出才会变成建议，截断/失败/中断一律丢弃；最多跟踪 128 个会话，超过时清理最老且无任务、无订阅者的空闲项。
- 客户端变化：设置页加入“重新加载模型目录”、部分目录失败告警、加载失败态；保存会处理 `unsupported-reasoning-effort` 并在成功后给出明确反馈；切换模型时自动清理不再支持的推理强度。dismiss 对同一 `sessionId + turn` 做发送中/已成功去重，失败后自动重试一次；输入法组合结束但焦点已离开输入框时正确复位 `Tab` 捕获；屏幕阅读器播报使用安全的占位替换，避免建议中的 `$&` 等字符被 `String.replace` 当成替换模式。
- 自动化：`index.js` / `client.js` 语法检查通过；单元测试 **21 项通过，0 失败，约 1.11 秒**（含新增鉴权、回退次数、截断流测试）。
- 热重载：重命名并升级代码后，调用 `plugin_manager.set_plugin(target: "include:composer-predictions", enabled: true)`，返回 `changed: false, application: "applied", warnings: []`；目录查询路由已能在宿主注册（未鉴权请求返回 `401`）。这是应用层热重组成功的证据，不等同于完成了新一轮浏览器 UI 验收。
- 上架记录（2026-12-19）：包名与 npm 冲突排查后改用 `dsh-composer-ghost-text`（`dsh-composer-predictions` 已被 Stijnus 占用）；`package.json` 升到 `0.4.0`、去掉 `private`，补充 `screenshots.json` 与 `.gitignore`。公开仓库已创建：[wobushilixi/dsh-composer-ghost-text](https://github.com/wobushilixi/dsh-composer-ghost-text)（MIT，topic `dsh-plugin`）；已向 `awesome-dsh-plugin` 提交收录 PR [#24622](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24622)，仅新增 `data/plugins/wobushilixi__dsh-composer-ghost-text.yml`。提交时 PR 为 open、无冲突；CI `check` 在队列中，且市场要求仓库创建满 1 天（2026-12-20 09:01 UTC 后自动复检），最终收录以维护者审核为准。`dsh plugin add github:wobushilixi/dsh-composer-ghost-text` 已在新 profile 中实测安装成功。

### 旧会话 catch-up 与历史前缀补全（0.5.0）

- 触发：用户指出 Codex 在同一工作区的旧会话里也会出现待输入提示，要求研究并实现；随后提供 [dsh-suggest-ghost](https://github.com/dsh-plugin-collection/dsh-suggest-ghost)，要求学习并融合到本插件。官方帮助页仍只描述基于当前线程的预测；参考项目与 Codex 配置线索对应的行为是“每个会话各自缓存/补发”，不是跨会话共享上下文。
- Host：新增 `findCatchUpTurn`（异步分块倒序读取 `session.readEvents`，确认尾部是 completed turn 且其后没有更新的 turn/start 或 user/message）、`scheduleCatchUp` / `maybeCatchUp`（SSE 订阅和 agent idle 时触发）、`handledTurns`、2 秒读取上限与 100 / 250 / 500 / 1,000 / 1,500 / 2,000ms 退避重试；只在有订阅者且 agent 空闲时调用模型。新增 `extractUserHistory` 与 SSE `history` 消息（当前会话最近 50 条用户文本，单条 2,000、总计 24,000 字符，跳过系统提醒）。旧会话补发和实时预测共用同一 `schedulePrediction` / `generate` 流程。
- Client：新增纯本地历史前缀匹配、`Tab` 整句接受、`→` 逐词接受（`Intl.Segmenter("zh", { granularity: "word" })` + 回退）、光标不在末尾时不接管；LLM 建议与历史补全分别显示不同提示（`Tab 填入` / `Tab 填入 → 逐词`）。历史补全定位使用编辑器最后一个非空文本节点末字符的 rect；LLM 建议继续用 placeholder 几何。
- 路线选择：先尝试把参考项目整套重命名后作为候选（完整 fork），其 LLM 建议与历史补全在 rc.4 可运行，但“停顿后的行内 LLM 续写”在原始参考与重命名候选里都未被宿主消费（`_ops` complete 请求留在 settings row），暂停续写依赖的宿主设置事件在 rc.4 未生效；完整 fork 还会引入大量未验证配置和重复收录风险。最终未 fork，保留本插件轻量实现、PR #24622 与包身份，只移植并重写历史匹配 / 逐词接受等能力，其他参考功能（行内停顿续写、跨会话历史、热词排行等）未纳入。
- 真实浏览器 E2E（隔离 profile，DSH 0.3.0-rc.4，DeepSeek-V4.1-Flash，临时测试会话只用于验证，未改桌面设置）：
  - 冷启动旧会话：加载当前会话 568 后 3.16s 出现 LLM 建议“用 Python 举个例子。”；直接点击已完成旧会话 59d，2.11s 出现“用Python写个阶乘的递归例子”；点击 872，2.36s 出现“举个代码例子说明一下”；切回已 ready 的 568 时 0.27s 直接重放旧建议。打开旧会话没有自动发送 / 新增消息。
  - 历史前缀：草稿“请只用一句”时本地淡显“话回答：什么是递归？”并提示 `Tab 填入 → 逐词`；`Tab` 填入完整句、overlay 隐藏、未发送；清空后重输前缀可再次出现；`→` 依次为“请只用一句话”+“回答：什么是递归？”→“请只用一句话回答：”+“什么是递归？”。光标移到草稿中间时 `→` 只移光标、草稿不变；中间位置按 `Tab` 时草稿不变、焦点正常移到下一个按钮。截图见 [history-prefix-completion.png](history-prefix-completion.png)。
  - 修复的几何问题：首次实测发现历史补全逻辑命中但 overlay 不显示，原因是末尾 collapsed Range 在 Chromium contenteditable 返回空 rect；改为测最后非空文本节点的末字符 rect 后，以上 E2E 全部通过。
  - 调试期观察到：首次连上刚恢复 / 切换的旧会话时 catch-up 有时未立即出现；加入读取上限与退避重试并清理调试日志后，在干净构建上重复多次冷切换，2–3 秒内均出现。早期一次失败未保留可复现条件，因此重试与超时是防御性兜底，不宣称完全消除该根因。
- 自动化：`node --check index.js`、`node --check client.js` 通过；`node --test test/index.test.mjs` **28 项通过，0 项失败**（约 5.65 秒；0.5.1 新增 1 项后为 29 项）。浏览器验收覆盖标准主题、单会话；Claude Style 与深色主题未在 0.5.0 重跑，沿用 0.4.0 之前的兼容性证据。

### 历史补全定位与附件可见性修复（0.5.1）

- 触发：用户反馈两处问题——输入时历史补全与已输入文字重叠、看不到完整内容；以及同时带有文件与图片附件时不会再显示建议。
- 根因 1（重叠）：`measureCaretOverlay` 用最后一个字符的 Range 左边界（`rect.left - anchorRect.left`）作为历史补全起点，而宽度却从右边界计算。实测输入「这个」时末字「个」的 rect 为 `[346.7, 360.7]`，起点落在 346.7，ghost 的第一个字就压在「个」上，形成与用户截图一致的重叠。改为 `rect.right - anchorRect.left` 后，末尾字符之后的起点正确；干净构建上草稿「请用一句话」时 host rect `[402.7, 658, 664.3, 19]`、ghost rect `[402.7, 655.5, 98, 24]`，淡显「解释什么是栈。」紧接在草稿之后，无重叠。
- 根因 2（附件）：组件把 `attachmentCount === 0` 同时用于 LLM 建议、历史补全的可见性条件，并在 `attachmentCount > 0` 时向宿主发送 dismiss。结果只要输入框已有待发送文件或图片，建议就被隐藏且当轮被忽略。现在删除 `attachmentCount` 订阅及其可见性/自动忽略门控；添加附件不再隐藏或清除建议，显式 `Esc` / 开始输入 / 发送仍按原逻辑处理。
- 自动化：`node --check index.js`、`node --check client.js` 通过；`node --test test/index.test.mjs` **29 项通过，0 项失败**（约 5.61 秒）。
- 干净构建隔离 E2E（端口 39126；DeepSeek-V4.1-Flash；复用 `ghost-bug-e2e` profile 与测试会话）：重启清理完 debug 日志的宿主后，打开已完成会话，3 秒出现 catch-up LLM 建议「数组和链表有什么区别？请一句话说明。」；通过真实文件输入同时附着 `note.txt`（47B）与 96×64 图片后，LLM 建议仍为 `visible=true`；鼠标点击输入框并输入「请用一句话」后，历史补全显示「解释什么是栈。」、提示 `Tab 填入 → 逐词`，两个附件仍在；按 `Tab` 后草稿变为「请用一句话解释什么是栈。」、ghost 隐藏、附件仍为 2 个且没有自动发送。截图见 [attachments-prediction.png](attachments-prediction.png) 与 [history-prefix-completion.png](history-prefix-completion.png)。
- 调试期（同一逻辑、含 debug 日志的构建）也验证了：附件下按 `Tab` 接受 LLM 建议后草稿填入、附件不清空、不发送；点击发送后附件清空，下一轮 7 秒左右出现新 LLM 建议。清理 debug 后的最终构建未重复点击发送，仅验证以上静态/附件/Tab 路径。
- 说明：测试中一次截图调用遇到 `PageUnresponsive` 15 秒超时，但页面 JavaScript 与 DOM 正常，稍后重试成功；该现象不影响插件逻辑。另一次失败是最终脚本最初输入了当前会话历史里不存在的「请只用一句」（实际历史句为「请用一句话解释什么是栈。」），因此没有补全，属于预期行为；改回真实前缀后通过。

### 输入后删空恢复与 IME 处理修复（0.5.2）

- 触发：用户反馈在输入框输入文字后再删掉，预测内容就不显示了（同时附上 0.5.1 修复前的重叠截图）。
- 根因：客户端在 `draft !== ""` 时立即 `postDismiss` 并把当轮记为已忽略，删空后 `dismissedTurn` 仍挡住显示；另外 DSH 全选删除后草稿常残留 `"\n"`，旧的 `draft === ""` 可见性条件不成立。输入法组合开始也曾触发同一 dismiss。
- 修复：新增 `isBlankDraft(draft)` 把空白/换行视作空草稿；LLM 建议与历史匹配都改用该判断；移除“编辑即 dismiss”的 effect（只保留发送/非普通输入阶段），仅 `Tab` 接受、`Esc` 仍结束当轮建议；IME 的 `compositionstart` 只临时隐藏（不 POST dismiss），组合结束/取消/失焦后复位并重新显示。宿主在 catch-up 成功找到活跃 session 后补发一次 `history`，修复页面重载时首个 history 快照为空导致前缀补全不出现的问题。
- 自动化：`node --check index.js`、`node --check client.js` 通过；`node --test test/index.test.mjs` **30 项通过，0 项失败**（约 5.67 秒）。
- 隔离环境与真实浏览器 E2E：临时 profile `ghost-reentry-e2e`，端口 39127，DeepSeek-V4.1-Flash，测试会话 `session-a7162549-01de-46cf-aea9-5f938d6c6801`（“一句话解释什么是栈”）。干净构建重启宿主后：
  - 首次加载（未手动刷新）catch-up 出 LLM 建议 `那队列呢？也一句话解释下`；直接输入 `请用一句` 出现历史补全 `话解释什么是栈？`（`FIRST_LOAD_HISTORY_PASS=true`）。
  - 删除历史前缀（`Ctrl+A`/`Backspace`）后草稿为 `"\n"`，LLM 建议恢复且文本不变（`CLEAR_RESTORES_LLM_PASS=true`）。
  - 输入 `这个` 时建议暂时隐藏；清空后同一轮建议恢复，文本仍为 `那队列呢？也一句话解释下`（`TYPE_CLEAR_RESTORES_PASS=true`）。
  - 恢复后按 `Tab`：草稿变为该建议、overlay 隐藏；清空后不再出现（`TAB_SETTLES_PASS=true`）。`Esc` 仍按显式忽略处理。
  - 以上四项最终结果 `FINAL_RESULT={"p1":true,"p2":true,"p3":true,"p4":true}`。验证脚本与截图位于临时 `.ghost-research/`，不随仓库发布。
- 未做真实输入法按键级 E2E：IME 路径由 `compositionstart`/`compositionend` 处理与静态回归测试覆盖，组合开始后不再发 dismiss，组合中 `Tab`/`→` 不接管；真实中文输入法按键序列未在浏览器自动化中逐键模拟。

### 用量统计、独立模型预测开关与可调上下文（0.6.0）

- 触发：用户看完优化建议后回复“按推荐来”（m07857），确认采用 0.6.0 方案：本机用量统计、可调预测上下文、独立关闭模型预测而保留历史补全、无人观看时取消在途预测，并继续使用 30–50 条评测作为后续准确度/用量对比的基础。
- 实现：设置新增 `llmEnabled`（默认开启）、`contextMessages`（2–30，默认 14）与 `contextChars`（1,000–30,000，默认 12,000），并保持单条 2,400 字符上限；`buildTranscript` 按可调上限裁剪。`enabled` 仍是总开关，关闭后 LLM 与历史补全一起停用。统计只保存在宿主进程内存，经 `GET /composer-predictions/stats` 读取、`POST /composer-predictions/stats` 清零；模型流返回的 `usage` 被累计进 input / output / reasoning / cacheRead / cacheWrite token，`accepted` / `dismissed` 由 dismiss 的显式 outcome 更新。最后一个事件流订阅断开时，宿主取消该会话在途预测并清除该轮 handled 记录，让重新打开页面后可再次补发；统计记为已取消。
- 自动化：`node --check index.js`、`node --check client.js` 通过；`node --test test/index.test.mjs` **34 项通过，0 项失败**（约 8.6 秒）。覆盖了统计量累计与重置、LLM 关闭后仍下发历史且无模型调用、最后一个订阅断开取消在途调用并在重连后重试、设置范围校验与可调 transcript 上限等路径。
- 隔离环境与真实浏览器 E2E：临时 profile `ghost-0.6.0-e2e`（从 `web` 复制，链接本插件与 `dsh-opencode-go`，DeepSeek-V4.1-Flash / 推理 low），端口 39127。测试会话“一句话解释什么是栈”创建在工作区“李喜”（E:\）下；结束后随临时 profile 一起清理。
  - 助手完成第一轮后，空输入框出现 LLM 建议 `那队列呢？也用一句话。`；`/composer-predictions/settings` 返回默认上下文 14 / 12,000；stats 为 `calls=1, shown=1, accepted=0`、input 2691 / output 296 / reasoning 288 tokens、last `{outcome:"shown", latencyMs:5208}`。
  - 按 `Tab` 后真实草稿变为 `那队列呢？也用一句话。`、overlay 隐藏且没有发送；stats `accepted` 变为 1。
  - 打开设置页：把历史消息数改为 8、上下文字符数改为 5,000 并保存，API 返回 8 / 5,000；取消勾选“启用模型预测”并保存后 `llmEnabled=false`。关闭设置，全选删除到草稿 `"\n"` 后输入 `请用一句话`，本地历史补全照旧显示 `解释什么是栈。`（`kind=history`，提示 `Tab 填入 → 逐词`），同时 stats 的 `calls` 仍为 1（没有新增模型调用）。
  - 重新打开设置恢复 14 / 12,000，重新勾选“启用模型预测”并保存后 API 恢复默认；点“重置统计”后全部归零且页面出现“已重置”；点“刷新统计”读数保持一致。
  - 把焦点放回编辑器并把光标置于草稿末尾：按 `→` 后草稿变为 `请用一句话解释`、历史后缀变为 `什么是栈。`；按 `Tab` 后草稿变为 `请用一句话解释什么是栈。`、overlay 隐藏、没有发送。3 秒左右的 LLM 建议延迟、历史补全无网络请求、附件可见性等 0.5.x 已验收路径未出现回退。
- 说明：0.6.0 设置页的全屏截图多次遇到 `PageUnresponsiveError`（15 秒超时，未保存成功），但页面 JavaScript、设置保存、刷新/重置和 DOM 断言均正常；因此本版没有新增设置页截图。无人观看取消、`llmEnabled=false` 无模型调用和统计清零在自动化中验证，浏览器 E2E 未注入真实的网络失败或强制中断模型流。

### 预测偏好、工具操作摘要与跨会话历史（0.7.0）

- 触发：用户确认“继续做 0.7.0 吧”（m08388），按 0.6.0 后给出的 0.7.0 方案实现“更准 + 可解释”的三项能力：预测偏好、工具操作摘要，以及历史补全的归一化匹配与同工作区跨会话候选。模型上下文仍然只来自当前会话，跨会话只用于本地历史补全且默认关闭。
- 实现补充：新增 `predictionPreference`（默认空，0–600 字符，去掉首尾空白，拒绝控制字符）、`toolSummaryEnabled`（默认开启）、`historyCrossSession`（默认关闭）三个设置；`buildToolSummary` 只读最近一次真实用户消息之后的 `tool-call` 和 `tool` 消息的 `isError`，生成 ≤700 字符的确定性摘要（工具调用数、工具名 × 次数、错误数、最多 4 个文件名、最多 3 条 `description` 备注），不包含工具参数原文、工具结果或文件内容。摘要和偏好作为带标签的不可信上下文由 `buildUserPrompt` 加入同一个用户消息。Host 的 `historyEvent` 在开启跨会话时合并同工作区、`delegationDepth === 0` 的其它根会话（每个最多 30 条、合计最多 12,000 字符、去重），并保留当前会话条目在后；`broadcastWorkspaceHistory` 在任一同工作区根会话发出 `user/message` 时刷新其它已订阅会话的历史；子代理会话不参与。浏览器端 `normalizeHistoryText` 统一全角 ASCII、表意空格、大小写与连续空白后再做前缀匹配，`pickHistorySuggestion` 返回 `{ text, suffix }`。
- 自动化：`node --check index.js`、`node --check client.js` 通过；`node --test test/index.test.mjs` **38 项通过，0 项失败**（约 8.9 秒）。
- 隔离环境与真实浏览器 E2E：临时 profile `ghost-0.7.0-e2e`（从 `web` 复制，链接本插件与 `dsh-opencode-go`，DeepSeek-V4.1-Flash / 推理 low），端口 39127；测试会话位于默认工作区，`session-916ae16a-a73d-48e3-abbe-50825dde2afe`（“解释什么是栈”）与 `session-fb210abe-7e8b-49e0-a8e4-c0db5f641d79`（新建会话）。
  - 设置页通过真实页面打开：新增的“预测上下文”、预测偏好 textarea、工具操作摘要 checkbox、跨会话历史 checkbox 均显示；将偏好设为 `请尽量简短，直接给出结论。`，打开工具操作摘要和跨会话历史并保存，toast 显示 `已保存，下一条预测生效。`，`GET /composer-predictions/settings` 返回 `predictionPreference`、`toolSummaryEnabled: true`、`historyCrossSession: true`，其余字段保持默认（上下文 14 / 12,000）。
  - 在“解释什么是栈”会话发送 `请只用一句话解释：什么是栈？`，约 5 秒后空输入框出现 LLM 建议 `请只用一句话解释：什么是队列？`（`kind=llm`, `visible=true`）；按 `Tab` 后草稿变为该建议、overlay 隐藏且没有发送，stats 的 `accepted` 从 0 变为 1（`calls=1`, `shown=1`, input 1,433 / output 59 / reasoning 49 tokens）。全选删除并输入 `请只用一句` 后，本地历史补全显示 `话解释：什么是栈？`（`kind=history`）。
  - 点击“新建会话”切到 `session-fb210abe...`，在空草稿中输入 `请只用一句`，立即出现 `kind=history` 的 `话解释：什么是栈？`，证明跨会话历史补全在真实 UI 生效。截图已归档为 [cross-session-history.png](cross-session-history.png)。
- 说明：真实 E2E 验证了设置保存、带新设置的 LLM 建议生成、Tab 接受和跨会话历史补全；没有在真实对话中构造“上一轮调用工具后再预测”的场景来观察摘要效果，`buildToolSummary` 与提示词注入由单元测试覆盖。归一化匹配在真实 E2E 中只使用了精确前缀（`请只用一句`），全半角/大小写/空白等价与跨会话边界（其它工作区、子代理）由新增单测覆盖。设置页截图再次遇到 `PageUnresponsiveError`，但 DOM/API/保存均正常。测试结束后临时 profile、测试会话、宿主进程与 `.ghost-research` 均已清理。

### 提示词优化（0.8.0）

- 触发：用户要求做 0.8.0，并参考 [dsh-better-input](https://github.com/DIAG5/dsh-better-input)（v0.2.6，MIT）加入“输入一段很乱的草稿后，点击提示词优化按钮，把草稿整理成清晰提示词”的能力。调研其按钮位置、对比弹窗与「采用后才写入、不自动发送」的交互；本插件按现有宿主路由、`inputActions.setDraft` 与主题系统独立实现（README/第三方声明已记 attribution）。
- 实现：`index.js` 新增 `POST /composer-predictions/optimize`（`OPTIMIZE_ROUTE`）、`OPTIMIZE_SYSTEM_PROMPT`、`buildOptimizeContext`、`buildOptimizeUserPrompt`、`sanitizeOptimizedPrompt` 与 `handleOptimize`。没有新增独立设置字段：优化沿用现有预测模型、推理强度与固定路由回退，并只在「启用输入框预测」总开关开启时可用；不检查 `llmEnabled`，因为它是用户主动点击的单次请求。约束为草稿非空且 ≤12,000 字符、请求体 ≤64KB、当前会话上下文最多 6 条 / 合计 ≤4,000 字符、输出上限 4,096 tokens、模型调用 30 秒超时；只接受正常 `stop` 的完整流。输入与结果不写会话日志、不进入历史候选、不计入用量统计。
- 客户端：`client.js` 在 `conversation.input.right` 注册星标「优化提示词」按钮（`composer-predictions-optimize`）与 portal 对比弹窗（`原始输入` / `优化结果`，`取消` / `采用并填入`）。按钮仅在草稿非空时可用；等待期间显示处理中状态；请求超时 45 秒；错误提示 7 秒后自动消失。点「采用并填入」才调用 `setDraft(optimized)` 并聚焦编辑器；点「取消」、点击遮罩或按 `Tab` 焦点陷阱不会修改草稿。新增 `MESSAGES` 中英文条目、`.dsh-cp-opt-*` 样式和相应静态回归断言。
- 自动化：`index.js`、`client.js` 语法检查通过；`node --test test/index.test.mjs` **44 项通过，0 项失败**（约 8.9 秒）。
- 隔离环境与真实浏览器 E2E：临时 profile `ghost-0.8.0-e2e`（从 `web` 复制，链接本插件与 `dsh-opencode-go`，DeepSeek-V4.1-Flash / 推理 low），端口 39127。
  - 空草稿：输入区右侧出现「优化提示词」按钮（`[data-dsh-cp-optimize-button]`），`title`/`aria-label` 为「优化提示词」，按钮 `disabled=true`，没有弹窗。
  - 输入一段口语化草稿后按钮变为可用；点击后 `POST /composer-predictions/optimize` 成功，弹出对比弹窗，将草稿整理成含目标、约束和结构的多行提示词。点击「采用并填入」后弹窗关闭、真实草稿变为优化结果、没有出现新的用户消息气泡，网络日志只有 optimize 请求。
  - 再次打开优化弹窗，点「取消」后弹窗关闭，草稿与原文完全一致；随后清空编辑器，按钮恢复禁用。
  - 刷新页面后重新输入另一段口语化草稿，优化仍能返回可用结果。
- 说明：本版浏览器 E2E 未强制制造模型超时、空结果、HTTP 失败或总开关关闭时的错误提示；这些路径由服务端单元测试、客户端错误码映射和静态断言覆盖。多次 `page.screenshot` 遇 `PageUnresponsiveError`（15 秒超时，但 JS/DOM 与交互均正常），因此 0.8.0 没有新增界面截图；`.ghost-research` 中临时验证脚本不随仓库发布。

### 行内续写与 Alt+G 重猜（0.9.0）

- 触发：按用户确认的 0.9.0 推荐方案实现默认关闭的行内续写（输入停顿后从草稿末尾续写）与 `Alt+G` 重猜，并补上对应的真实页面验收、文档与发布。
- 实现：宿主端新增 `CONTINUE_ROUTE` / `REGENERATE_ROUTE`、`INLINE_SYSTEM_PROMPT`、`buildInlineUserPrompt`、`sanitizeInlineContinuation`、`handleContinue`、`handleRegenerate`，并在设置结构和校验中加入 `inlineEnabled`（默认 `false`）、`inlineDelayMs`（默认 700，300–2,000）、`inlineMinChars`（默认 4，2–20）。`continue` 要求三开关（`enabled && llmEnabled && inlineEnabled`），仅接受 `stop` 完整流，12 秒超时，每次新请求会 abort 同一会话上一笔请求，输出 ≤120 字符；`regenerate` 复用 `schedulePrediction`，优先当前轮，否则从日志找最近 completed turn。浏览器端继续沿用现有 overlay 与 `setDraft`，新增行内续写状态与防抖/取消（`continue` 不发统计），`Tab` 接受整段、`→` 逐词接受、`Alt+G` 重猜；历史补全始终优先于行内续写。设置页新增「行内续写」「停顿时间（毫秒，300–2000）」「最少触发字数（2–20）」三项，默认禁用，勾选后才可编辑。
- 自动化：`index.js`、`client.js` 语法检查通过；`node --test test/index.test.mjs` **48 项通过，0 项失败**（约 9.0 秒）。
- 隔离环境与真实浏览器 E2E：临时 profile `ghost-0.9.0-e2e`（从 `web` 复制，链接本插件与 `dsh-opencode-go`，DeepSeek-V4.1-Flash / 推理 low），端口 39127；会话 `session-625edbc9-ca37-49b8-9209-89eeafb27369`。
  - 实时空输入框建议：发送「请用一句话解释什么是栈。」后约 5.6 秒，空输入框出现 LLM 建议「请用一句话解释什么是队列。」（`data-visible=true`, `data-ghost-kind=llm`），右侧提示含 `Tab 填入` 与 `Alt G 重猜`；`GET /composer-predictions/stats` 显示 `calls=1, shown=1`。
  - `Alt+G`：在空草稿且编辑器聚焦时按下，建议重新生成；`calls` 从 1 变为 2，界面出现新的建议。
  - 设置页：真实打开「设置 → 输入框预测」，可见「行内续写」复选框、「停顿时间」「最少触发字数」输入框；未开启时两项数字输入禁用。勾选并设为 500ms / 4 后保存，toast 正常，`GET /composer-predictions/settings` 返回 `inlineEnabled: true, inlineDelayMs: 500, inlineMinChars: 4`；保存按既有逻辑清空旧建议。
  - 行内续写与最短字数：清空后先输入「递归」（2 字 <4），等待 1.3 秒无 ghost；补成「递归和迭代有什么区别」（9 字）后，在约 2.85 秒出现 `data-ghost-kind="inline"` 的后缀「？」与 `Tab 填入 → 逐词` 提示，真实草稿保持不变。按 `Tab` 后草稿变为「递归和迭代有什么区别？」、overlay 隐藏、未发送。
  - 逐词接受：清空后输入「递归和迭代的」，约 2.8 秒出现 `inline` 后缀「区别是什么？」；按一次 `→` 草稿变为「递归和迭代的区别」、后缀变为「是什么？」；再按 `Tab` 草稿变为完整句子，`sendDisabled=false`、没有用户消息气泡。
  - 说明：设置保存、`Alt+G` 重猜与行内续写均在真实页面验证；最小字数门控用「先 2 字等待、再补齐」验证。行内续写不计入用量统计（沿用“统计只覆盖空输入框预测调用”的口径），也不写会话日志或历史候选。行内续写失败/超时/新旧请求竞争由单元测试与客户端静态断言覆盖，未在浏览器做故障注入。文档截图来自本次成功浏览器会话的 `05-inline-before-word.png`，裁为 [inline-completion.png](inline-completion.png)。
- 清理：临时 profile、测试会话、宿主进程、ego 任务空间与 `.ghost-research` 已清理；本版未改 DSH 本体。

### 更完整的长预测与多行布局（0.10.0）

- 触发：用户贴出四张 Codex 截图：前两条用户消息合计约 128 字，Codex 几乎逐字预测出来，只有末尾「然后，这个页面还是不够高级，请你改一下，变得高级一点，像大厂一样，现在感觉就是太劣质了」是用户自己补的；用户要求“尽可能学习这种能力”。核对官方资料后确认：Codex 公开的 fallback prompt（[openai/codex PR #47911](https://github.com/openai/codex/pull/47911)，Apache-2.0）明确要求“考虑整段对话，而不是只看最后一条”，先考虑用户是否要修改/重做/继续已有产出，再考虑新问题；能写多长写多长，整条建议最多 240 字符（Codex TUI 的 UI 行高预留限制）。而本插件此前只有 120 字符、单行、“2–12 words / 4–24 汉字”的硬约束，长会话也只保留尾部 14 条，长而具体的下一步会被截断或失去上下文。
- 实现：`SYSTEM_PROMPT` 重写为官方结构的中文/多语言语境版本（先 transformation 再新问题、从整段对话推断、不编造、不重复、具体可执行、≤240 字符）；`MAX_SUGGESTION_CHARS` 120 → 240；新增 `MAX_EARLIER_USER_MESSAGES=8`、`MAX_EARLIER_USER_MESSAGE_CHARS=360`、`MAX_EARLIER_USER_BRIEF_CHARS=2_400`、`EARLIER_BRIEF_BUDGET_SHARE=0.2`；`buildEarlierUserBrief`、`buildConversationContext` 与 `buildUserPrompt` 的 `<earlier_user_messages>` 段；`generate` 改为两者一次性构建并传给 `buildUserPrompt`。客户端 `.dsh-cp-ghost` 去掉 `nowrap + ellipsis` 改为自然换行；当建议高度超过滚动区当前高度（且不是历史/行内补全）时，临时设置 `[data-input-scroll]` 的 `minHeight` 以容纳多行建议和固定提示条，并在建议消失/接受/切换轮次时恢复原值。无新增设置、无新增路由。
- 自动化：`node --check index.js`、`node --check client.js` 通过；`node --test test/index.test.mjs` **53 项通过，0 项失败**（约 9.2 秒）。
- 隔离环境与真实浏览器 E2E：临时 profile `ghost-0.10.0-e2e`（从 `web` 复制，链接本插件与 `dsh-opencode-go`，DeepSeek-V4.1-Flash / 推理 low），端口 39128；测试会话 `session-ad4f6c9e-ddad-424f-99d6-9058a9c4d53f`（先前误提交的“第一行内容重复测试”，仅用于本次 E2E）。
  - 首条长建议：发送“请不要调用任何工具…只回复一句确认”的测试背景（香港节点改版、三网实测、未完成的三项）后约 9 秒，空输入框出现 39 字建议：`收到。接下来先做移动端适配，改完把改动点说明一下，不要改动原有节点和支付系统。`；此时 host 高 24、scroll 高 36、card 高 100，单行无换行。
  - 第二条长建议：再发送一个多阶段、多约束的只读任务后约 9 秒，出现 **72 字**建议（`kind=llm`，`data-visible=true`）：`顺序没问题，现在只执行第一步移动端适配，先不要动缓存策略和部署文档，也不要改节点配置和支付相关代码；改完把检查结果列给我，等我确认后再做第二步。`。实测 host 高 24 → 48、scroll 高 36 → 60、card 高 100 → 124，`scrollMinHeight` 被临时设置后恢复为空；建议完整显示为两行，底部 `Tab 填入` / `Alt G 重猜` 仍完整、不遮挡发送栏。截图裁自 `.ghost-research/0100-long.png`，最终归档为 [long-prediction.png](long-prediction.png)（975×890，仅保留主对话区与输入框，已裁掉侧栏真实会话）。
  - `Tab` 接受：按 `Tab` 后真实草稿逐字等于这条 72 字建议；host 隐藏、`scrollMinHeight` 清空、card/scroll 回落到草稿自然高度，没有新增消息、没有发送。
  - `Alt+G` 重猜与输入/清空恢复：清空接受后的草稿（Ctrl+A → Backspace，编辑器残留 `"\n"`，`isBlankDraft` 视为空）不会让已被 `Tab` 接受的建议复活，这是 0.5.2 以来的有意语义；按 `Alt+G` 后重新生成 46 字建议；输入一段测试文字时建议隐藏，全选删除回到 `"\n"` 后同一轮建议重新出现，证明 0.5.2 的“输入后删空恢复”未被 0.10.0 的多行 effect 破坏。
  - 设置保持默认：没有新设置项，`inlineEnabled` 仍默认 `false`（本轮未开启行内续写）。
- 说明：真实 E2E 只覆盖了一轮 39 字和一轮 72 字（两行）建议；240 字符上限、4 行以上与窄屏/其它主题的行高、滚动条行为没有在真实浏览器中逐一覆盖（上限与布局撑高/恢复由单测和静态断言覆盖）。更早用户消息摘要对预测质量的实际贡献未做 A/B 或盲评：本次测试会话仅 2–3 轮，主要验证了 prompt 结构与多行显示；摘要选择/预算/转义由单测覆盖。截图首次调用 `page.screenshot` 遇 `PageUnresponsiveError`，重试后成功。发送任何消息前已确认这是本次 E2E 新建的会话，没有向用户真实会话发送测试内容。
- 清理：临时 profile、测试会话、宿主进程、ego 任务空间与 `.ghost-research` 已清理；本版未改 DSH 本体。

### 更早轮次摘要与写作长度（0.11.0）

- 触发：用户要求检查 PR 的 CI，并继续提升预测准确率、按推荐推进（m12180）。这一版不靠增加模型调用次数或读取 DSH 本体/私有数据，而是改进上下文选择、输出长度对齐与提示词本身。
- 实现：新增 `clipMiddle`（60% 头 + 40% 尾 + `…` 省略号），替代仅截尾；`buildTranscript` 现在保留超长消息头尾，并裁掉截断后可能出现的孤立 assistant 开头。`buildEarlierUserBrief` 升级为 `buildEarlierConversationBrief`：按轮次成对保留更早的用户请求与对应的最近助手产出（片段头尾保留），原始请求优先，最多 8 对、每对请求 ≤360 字符、助手产出 ≤240 字符、总量 ≤2,400 字符且不超过上下文预算的 20%，跳过系统提醒。新增 `buildUserStyleHint`：只统计最近 6 条真实用户消息的字符长度（≥2 条才给出；中位 ≥80 视为详尽型，否则简洁型），告诉模型匹配用户平时偏好的建议长度，不传入用户原文。`buildConversationContext` 返回 `{ transcript, earlierConversation, userStyle }`；`buildUserPrompt` 增加 `<earlier_conversation>` 与 `<user_style>` 两个独立不可信段（闭合标签转义），`generate` 将三者一次构建后传入。`SYSTEM_PROMPT` 重构为更接近官方的结构：先考虑对已有产出的继续/修改/重做，再考虑新问题；兼顾整段对话与最新请求；沿用上文约束、引用具体下一步，不编造、不重复、不堆更多选项；“不卡字数，值得写多长就写多长，但不超过 240 字符”。`MAX_SUGGESTION_CHARS=240` 保持 0.10.0 设置，未新增设置项或路由。
- 自动化：`node --check index.js`、`node --check client.js` 通过；`node --test test/index.test.mjs` **55 项通过，0 项失败**（9184.7ms）。
- 隔离环境与真实浏览器 E2E：临时 profile `ghost-0.11.0-e2e`（从 `web` 复制，链接本插件与 `dsh-opencode-go`，DeepSeek-V4.1-Flash），端口 39128；测试会话标题“BLUEFIN-731 网页改版会话”。为验证更早轮次摘要，把该 profile 的 `contextMessages` 设为 2（最小）。
  - 第 1 轮发送：「我们要做代号 BLUEFIN-731 的网页改版：最终目标是把页面改得像大厂一样高级，同时不要改动现有的支付流程和已有节点配置。请只回复「收到」，不要展开。」助手回复「收到」。该轮的下一步预测为空（`calls=1, empty=1`，output 33 tokens）——对“只回复收到”的封闭轮次，模型判断无具体下一步可预测，属于预期行为。
  - 第 2 轮发送：「记住视觉方向：保留暖白和藏蓝，橙色只用于主按钮。现在请只反问我一句『这次改版的项目代号是什么？』，不要给出其他内容。」助手反问「这次改版的项目代号是什么？」后，空输入框出现 0.11.0 建议：`BLUEFIN-731。视觉方向按刚才说的：暖白和藏蓝，橙色只用于主按钮；不要改动现有支付流程和已有节点配置。`。由于 `contextMessages=2` 只保留最近 2 条（第 2 轮 user/assistant），代号、视觉方向和“不要改支付/节点”来自更早轮次摘要，证明更早用户请求+助手产出成对进入提示词。
  - 此时 `GET /composer-predictions/stats`：`calls=2, shown=1, empty=1, failed=0`；累计 input 2,229 / output 369 / reasoning 0 / cacheRead 640 tokens；最后一次预测延迟 1,877ms，input 470 / output 336 tokens。建议单行完整显示：host 886×24、input scroll 908×36，未触发 `scrollMinHeight` 扩高，也没有多行 0.11.0 场景。
  - 按 `Tab`：真实草稿逐字变为该建议、overlay 隐藏（host `display:none`）、scroll 高度不变、没有新增消息、没有发送；随后用 `Ctrl+A`+`Backspace` 清空草稿，不复活已接受建议（沿用 0.5.2 语义）。0.11.0 未改 UI；无新界面截图。
- 说明：本版 E2E 只用 2 轮会话验证更早轮次信息与“原始约束出现在新建议里”，未做 A/B、盲评、精确率统计，也未逐一覆盖 240 字符上限、8 轮摘要上限、写作长度提示对风格的实际影响、流错误或工具摘要交互；这些由单元/集成测试覆盖，不能据此给出准确率提升百分比。`contextMessages=2` 仅是测试用配置，不改变默认 14。
- 清理：临时 profile、测试会话、宿主进程、ego 任务空间与 `.ghost-research` 已清理；本版未改 DSH 本体。

### 路由准入（0.11.1）

- 触发：用户询问“合并了吗、上架了吗、还有什么可以修改的”（m12807），并贴出维护者 fkysly 的合并复核意见：PR #24622 已合入，但插件经 `webServer` 注册了未接入 DSH 路由准入的 HTTP 路由；合入后已用 `3b286cde9f` 在清单补了披露说明，后续接入路由准入后可提 PR 移除。
- 调研：核对 DSH 0.3.0-rc.4 的 `WebRoute.auth`（`WebAuthPolicy` 含 `required`）与市场指南 [DSH 路由准入](https://awesome-dsh-plugin.com/guides/dsh-route-admission-and-023-migration/)：七个路由早已全部 `auth: "required"`；DSH 0.2.3+ 才真正执行该字段，0.2.2 会忽略，所以还需 `engines.dsh` 排除旧版本。按 DSH 版本规则使用运行版本 `^0.3.0-rc.4`（带 prerelease）。
- 改动：`package.json`：`version` 0.11.0 → 0.11.1，新增 `"engines": { "dsh": "^0.3.0-rc.4" }`；无运行时代码、设置或路由变化。README 增补 0.11.1 说明与安装版本限制；测试新增 1 项清单断言（55 → 56）。
- 自动化：`node --check index.js`、`node --check client.js` 通过；`node --test test/index.test.mjs` **56 项通过，0 项失败**（9171.3ms）。
- 真实环境：当前 DSH 0.3.0-rc.4 满足 `^0.3.0-rc.4`；桌面 profile 通过插件管理器重新启用 `include:composer-predictions`，重载状态已返回 `applied`。本版无 UI 行为改动，因此没有重跑浏览器 E2E；0.11.0 的浏览器验收仍是最终界面证据。
- 发布：main 推送 0.11.1；PR #25865 的清单分支已更新到 0.11.1，并移除中英文简介中的路由准入披露备注，PR 标题与正文同步更新。

### 语义压缩与离线基准（0.12.0）

- 触发：用户要求继续提升预测准确率（m12180）。前两版已经解决了“写得下、看得见”（0.10.0）和“更早摘要 + 写作长度”（0.11.0）；0.12.0 分析剩余短板：默认 14 条尾部与 8 轮 / 2,400 字符确定性早期摘要仍会在 16 轮左右的长对话里丢掉中间轮次的关键约束（例如首轮写的“不要动支付”、中间定下的协议）。本版先修正提示词自相矛盾（“Do not repeat what was already asked” 会抑制合理重述约束），再增加可开关的语义压缩，并用可复跑基准量化。
- 实现：新增 `semanticCompression`（默认 `true`）设置与设置页开关；新增 `collectEarlierTurns` / `selectEarlierTurns` / `buildSemanticCompressionSource`（最多 10 轮原始更早对话；用户请求 ≤700 字符、助手产出 ≤350 字符、总计 ≤6,000 字符；优先原始请求和最近更早轮次）、`earlierLossy` 判定（仅确定性摘要丢轮时触发）、`SEMANTIC_COMPRESSION_SYSTEM_PROMPT`、`buildSemanticCompressionUserPrompt`、`sanitizeSemanticDigest`（去除代码围栏/列表前缀，保留多行标签，≤1,500 字符）。`generate` 在语义压缩开启且丢轮时先调用 `semanticCompress`：沿用预测路由/推理强度/预测偏好，12 秒独立超时，成功后用语义简报替换本次预测的 `<earlier_conversation>`，否则回退确定性摘要；主预测仍保留 20 秒预算（总等待最多约 32 秒）。新增统计 `semanticCalls` / `semanticCompressed` / `semanticFailed` / `semanticInputTokens` / `semanticOutputTokens`，不计入主 `calls`。`SYSTEM_PROMPT` 把“不要重复已经问过的话”改为“不要重复已完成的请求”，并补充“推进、完成或修改已有交付物时，带回仍生效的具体约束；重述约束不是复读，但要简洁”。`MAX_SUGGESTION_CHARS=240`、14 条 / 12,000 字符尾部预算、七个路由均未变。
- 自动化：`node --check index.js`、`node --check client.js` 通过；`node --test test/index.test.mjs` **60 项通过，0 项失败**（9810.8ms）。
- 离线基准：自写 7 个中文场景（6 个长对话各 32 条消息、1 个短对话 8 条；57 个检查项，其中 26 个 longRange 早期约束事实，另含新事实/混淆 bigram/长度适配）。三种模式：`baseline`（0.12 提示词、关闭语义压缩、确定性早期摘要）、`semantic`（开启语义压缩）、`expanded`（关闭语义压缩，contextMessages=30 / contextChars=30,000 的上界对照）。直连 OpenCode Go 的 OpenAI 兼容端点，模型 DeepSeek-V4.1-Flash，temperature 0、max_tokens 2048，3 次重复 × 3 模式 × 7 用例 = 63 次预测；结果文件 `bench/results-0.12.0.json`（v1/v2 迭代保留）。综合分（factRecall .70 + bigramF1 .20 + lengthFit .10）：

  | 模式 | 综合分 | factRecall | longRange | 平均输出字符 | 总请求数 | 平均每次预测总 Token | 平均每例耗时 |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | baseline | 0.1335 | 0.1153 | 0/78 | 45 | 21 | 1,794 | 2,869 ms |
  | semantic | 0.2026 | 0.2069 | 21/78（26.9%） | 42 | 39（18 次额外压缩） | 2,811 | 6,894 ms |
  | expanded | 0.2482 | 0.2553 | 25/78（32.1%） | 50 | 21 | 1,866 | 2,663 ms |

  只看 6 个长用例：综合分 0.1359 / 0.2291 / 0.2806，longRange 命中 0/78 → 21/78 → 25/78。结论：在相同 0.12 提示词下，语义压缩把长程早期约束召回从 0 提到 21/78，综合分高于基线和“直接给更多上下文”的对照（对照仍高于语义，说明完整原文信息量更大，但每次目标 token 也更高）；语义压缩只在 21 个 case 中的 18 个触发（6 长用例 × 3 次），说明触发条件确实只在确定性摘要丢轮时生效。这是小样本、自写标准答案、规则/同义组匹配与 bigram 的内部基准，不是 held-out 或第三方评测，也没有 LLM/人工评审；`meta.pluginVersion` 记为 0.11.1（升版本/录制时序），运行时构建已是 0.12.0 工作树；绝对值与个位数差异不稳定，不能外推为真实用户下一次输入的准确率。方法、计分公式、局限与重跑命令见 `bench/README.md`。
- 浏览器/桌面验证：0.12.0 没有新增可见面板布局，浏览器端仅增加设置页的“语义压缩早期对话”开关与统计文案，未重跑真实浏览器 E2E；该 UI 及设置读写由设置路由/客户端静态断言与 60 项测试覆盖。桌面 profile 通过插件管理器重新启用 `include:composer-predictions`，返回 `applied`；无需重启 DSH。0.11.0 的真实浏览器 E2E 仍是最近一次完整界面验收。
- 清理：本版没有创建新的 E2E profile、任务空间或测试会话；临时基准运行文件在 `bench/results-0.12.0-v*.json` 中按计划保留，未改动 DSH 本体。

### 上下文预设与组合基准（0.13.0）

- 触发：用户 m14272 要求「把 expanded 做成可选预设，再和语义压缩组合起来测一下，看准确率能不能更高」。0.12.0 的基准中 `expanded`（30 条尾部）只是试验参数，没有独立 `expanded-semantic` 对照；本版把前者做成设置预设，并新增组合模式与 24 回合压力用例来回答组合是否有效。
- 实现（客户端与基准，无宿主预测/路由/设置校验改动）：`client.js` 增加 `CONTEXT_PRESETS`（标准 = 14 条 / 12,000 字符；扩展 = 30 条 / 30,000 字符）与 `contextPresetFor`；设置页「预测上下文」增加带 `dsh-cp-context-preset` id 的下拉框，选择预设只写入 `contextMessages` / `contextChars` 两项；手动改动任一数字后自动显示为“自定义”，`semanticCompression`、模型、推理、偏好等设置不受影响。`package.json` 版本 0.13.0、描述与关键词同步；设置页新增预设提示及中英文 meta 描述。
- 基准扩展：`bench/run.mjs` 新增第 4 种模式 `expanded-semantic`（30 条 / 30,000 字符且开启语义压缩）与 `--cases-file` 参数，把 `casesFile` 写入结果 `meta`，并把 `semanticCalls` 纳入汇总。新增 `bench/cases-long.json`：两个 24 回合 / 48 条消息的自写压力用例（`hk-acceleration-redesign-long24` 与 `secret-rotation-runbook-long24`），在早期约束后插入 8 轮普通 QA，使 `expanded` 的 30 条尾部仍丢掉早期约束；每个用例 10 个检查项、10 个 longRange，共 20 项 / 10 longRange。用例由 `cases.json` 的长对话扩展而来，**不是 held-out 或真实用户数据**。
- 自动化：`node --check index.js`、`node --check client.js` 通过；`node --test test/index.test.mjs` **61 项通过，0 项失败**（9797.9ms）。
- 主基准（`bench/results-0.13.0.json`，4 模式 × 7 例 × 3 次 = 84 次，`pluginVersion=0.13.0`，DeepSeek-V4.1-Flash，temperature 0，max_tokens 2048）：

  | 模式 | composite | factRecall | long-range | 平均字数 | 平均每次总 Token | 语义压缩调用 |
  | --- | --- | --- | --- | --- | --- | --- |
  | baseline | 0.1322 | 11.91% | 0/78（0%） | 40 | 1,815 | 0 |
  | semantic | 0.2312 | 24.52% | 23/78（29.5%） | 48 | 2,810 | 18 |
  | expanded | 0.2279 | 23.22% | 24/78（30.8%） | 47 | 1,859 | 0 |
  | expanded-semantic | 0.2731 | 28.46% | 30/78（38.5%） | 56 | 1,888 | 0 |

  关键读数：原始 16 回合用例的 30 条尾部已覆盖全部早期约束（`expanded` 与 `expanded-semantic` 的 promptLong 均为 78/78），后者 21 次预测的 `semanticCalls` 为 0；两者输入完全相同，0.2731 与 0.2279 的差异是重复运行波动，**主表不能证明组合增益**。
- 24 回合补充基准（`bench/results-0.13.0-long.json`，24 次）：baseline 0.0802 / 7.57% / long 0/30；semantic 0.0775 / 7.57% / 1/30；expanded 0.0820 / 7.57% / 0/30；expanded-semantic 0.2365 / 26.77% / 12/30（40.0%）。promptLong 覆盖分别为 6/30、5/30、6/30、**30/30**，语义简报的 longRange 覆盖为 30/30。只有 `expanded-semantic` 的 6 次预测全部触发语义压缩：24 回合的默认 14 条尾部之前有 17 个更早轮次，`semantic` 的压缩源最多只取 10 轮，仍看不到中段；`expanded` 把更早轮次缩到 9 个后，压缩源能覆盖全部早期约束。故组合收益只在 `expanded` 仍丢轮时成立；若 expanded 已覆盖全部更早轮次，则不会触发额外模型调用。
- 5 次聚焦重复（`bench/results-0.13.0-long-focus.json`，2 例 × 5 次）：expanded 0.0645 / long 0/50 / 2,138 Token / 3.03 s；expanded-semantic 0.2099 / long 19/50（38.0%）/ 3,329 Token / 7.34 s，语义压缩 10 次。结果为组合在压力用例上的召回提升提供重复性证据，但只有 2 个用例、20 次运行，仍不是统计稳健的准确率结论。
- 浏览器/桌面验证：本版未新增真实浏览器 E2E；上下文预设下拉与保存后的设置传递由客户端静态断言 + 既有设置读写测试覆盖；已通过插件管理器重新启用桌面 profile 的 `include:composer-predictions` 并确认 `applied`。0.11.0 的浏览器验收仍是最近一次完整 UI 验证。
- 清理：无新增 E2E profile、任务空间或测试会话；`bench/results-0.13.0*.json`、`bench/cases-long.json` 与 `bench/results-0.12.0.json` 按计划保留，临时脚本与草稿目录已清理；未改动 DSH 本体。

## 已知边界与未覆盖项

- 本次 E2E 的窗口为 1430×789：标准主题 6 轮、Claude Style 浅色主题 2 轮。用户实际使用的深色桌面主题中已确认问题现象并据 Claude Style 样式完成修复，但修复后的深色界面没有逐项截图验收；其他缩放、窄窗口与更多主题依赖同一套 placeholder 几何及 `--dsw-alias-*` 变量，同样未逐项覆盖。
- `Ctrl+Tab`、`Alt+Tab`、`Meta+Tab`、输入法组合输入三条“不要接管”的路径由 `keydown` / 输入阶段判断实现覆盖，未在真实浏览器中逐一触发；其中 `Shift+Tab` 已实测。添加文件 / 图片附件在 0.5.1 的真实浏览器 E2E 中已覆盖（见上文）。
- 未在浏览器 E2E 中强制制造模型超时、HTTP 失败、`NONE` 回答或断线重连；这些路径有对应的服务端超时、状态清理、空值清洗与客户端退避重连实现，以及 0.4.0 新增的截断流拒绝、失败回退与鉴权单元测试，但没有做真实网络故障注入。0.4.0 的浏览器交互新分支（dismiss 重试、输入法复位、设置页部分目录失败提示）也没有重新做完整页面回归。
- 测试模型是 DeepSeek 账号下的 DeepSeek-V4.1-Flash；其他 provider / model 的路由兼容性未单独验证。0.3.0 的模型下拉来自当前 DSH 配置的 provider/model 目录；0.4.0 起固定模型如果在保存后变得不可用，预测会先回退当前会话模型一次，仍不可用就保持安静；模型目录里部分 provider 失败时，其余选项仍可选。选择“自动”推理时优先 `medium → low → high → max`；若拿不到路由或模型没有返回可用文本，则这一轮保持安静。
- 仅支持桌面 / 电脑网页版键盘操作；没有实现触屏“空格接受”。
- 预测是每轮最多一次的后台辅助调用，会把最近一段纯文本发给当前模型提供方，可能产生额外 token 消耗，也不保证每轮都有建议。
- LLM 建议、`handledTurns`、catch-up 缓存与用量统计只保存在宿主内存中，不写入会话记录；重启宿主后旧建议文本与统计消失，但打开旧的 completed 会话时可能为同一 turn 再生成一次建议（“已处理”状态未持久化）。历史补全不是模型预测，默认只来自当前会话；0.7.0 开启跨会话后来自同工作区根会话的 `user/message`。
- 0.6.0 的用量统计中，token 数来自模型流返回的 `usage`，提供方不返回时为 0；`calls` 只在请求进入模型流后计数，准备阶段失败、没有路由或被开关跳过不增加 `calls`。统计只限当前插件进程，无法跨重启或跨设备汇总。
- 0.7.0 已纳入归一化匹配与可选的跨会话历史，0.9.0 已纳入默认关闭的行内续写与 `Alt+G` 重猜；热词排行、可自定义键位等仍未纳入，当前 `Tab`、`→`、`Alt+G` 为固定键位。跨会话历史仅覆盖同 `cwd` 且 `delegationDepth === 0` 的已加载根会话；尚未加载或仅存在于其它工作区的会话不会进入候选。行内续写只在页面内存在，不写日志、不计统计、不用于后续预测。
- 0.8.0 的提示词优化是显式操作，不会自动触发或自动发送；草稿与结果不会写入历史/用量统计。真实浏览器 E2E 覆盖了按钮禁用、成功生成、采用与取消，但未覆盖错误提示样式、总开关关闭的 UI 行为、输入法组合或超长草稿边界（这些由自动化测试与代码路径覆盖）；没有新增界面截图。优化没有独立模型设置，始终沿用当前预测模型与推理强度。
- 0.9.0 的用量统计仍不包含行内续写（`continue`）调用；`calls`/token 只统计空输入框预测流程。行内续写只在光标位于草稿末尾时触发，草稿变化或事件到达过期时会丢弃结果；没有做失败提示 UI（静默回退到无续写）。真实浏览器 E2E 使用 500ms 延迟验证了成功路径，未逐项重测 300/2,000ms 边界、IME 组合、切换会话时在途 abort 或超时错误。
- 0.10.0 的长预测是提示词、上下文预算与显示层的改进，不是“读心”：建议仍可能空、短、泛化或与用户下一步不一致；`240 字符` 只是输出上限，模型没有义务每次都写满。输入框最大仍为编辑器自身限制；当建议长度超过当前窗口高度时，多行建议会在输入区内增长并由 `scrollMinHeight` 撑高，但极窄窗口下可能受输入区最大高度限制；目前真实 E2E 只验证了 72 字、两行、单一 1920×968 视口。`Alt+G` 仍是普通预测调用，不保证得到不同类型或更长的建议。
- 0.10.0 的更早用户摘要只抽取**用户**消息；0.11.0 起升级为更早轮次成对摘要，保留用户请求与对应助手产出，仍是有损摘要，不是完整历史。更早的工具输出、中间步骤与更早助手回复的细节仍可能丢失；默认 14 条尾部保留仍是最主要的上下文来源。摘要上限、选取优先级与预算由单测覆盖；本次 E2E 只用 2 轮会话验证了更早轮次信息进入预测，未量化准确率提升。
- 0.11.0 的写作长度提示只统计最近 6 条真实用户消息的字符长度，不读取或复述它们的内容；它只影响预测风格，不保证每次都与用户长度相同。0.11.0 没有新增设置项；既有预测偏好、工具摘要、推理档与 240 字符上限继续生效。
- 0.10.0 仍沿用历史补全、行内续写与提示词优化的既有边界；预测/重猜/续写/优化共用同一套会话上下文和模型设置。真实 E2E 没有注入模型超时、断流、`max-tokens` 截断或解析失败；这些路径由 0.4.0 起的单测覆盖。
- 旧会话 catch-up 依赖宿主 `session.readEvents` 与当前 DSH 日志格式；不读取其他会话、不跨工作区共享内容。模型 / 服务不可达时静默跳过。
- 0.12.0 的语义压缩默认开启，因此在使用旧版 `contextMessages` 默认值的长对话里，只要确定性早期摘要丢轮，一轮最多会多一次 12 秒的模型调用；它仍沿用与预测相同的提供方与上下文发送范围（最多额外 6,000 字符的原始更早轮次 + 提示词 + 预测偏好），不是本地规则压缩。要严格保持 0.11.0 的调用次数，请在设置里关闭“语义压缩早期对话”。语义压缩失败、超时、空摘要、路由准备失败都会静默回退；模型返回被截断（`max-tokens`）或父请求取消时不会采用半份简报。
- 0.12.0 的离线基准是内部可复现实验，不是第三方准确率：只有 7 个自写场景（6 长 + 1 短），26 个 longRange 事实和自动规则/同义组匹配，3 次重复、temperature 0，直连 OpenCode Go 端点而非 DSH 生产调用；参考输出仍是单次模型生成。结果只能说明“多给语义压缩的早期约束更容易被写出来”，不能给出真实生产率或准确率百分比。`expanded` 对照（30 条 / 30,000 字符）综合分略高，平均每次预测 token 比语义压缩低约 33%，但需要一次性扩大尾部上下文，并丢失语义压缩“默认设置不变、只额外按需付费”的取舍；默认值仍是 14 条 / 12,000 字符 + 语义压缩开启。`bench/results-0.12.0-v1.json` 至 `v4` 是调参中间产物，不能当作最终结果引用。
- 0.12.0 没有新增真实浏览器 E2E；新增的设置页文案/开关、统计数字布局与 12 秒超时/回退路径仅由单元测试、静态断言和真实 DSH 插件热重载验证，未在浏览器中逐项操作验证。0.12.0 的工作树里 `bench/`、文档与测试为新增/修改；桌面 profile 已重新启用插件，无 DSH 本体修改。
- 0.13.0 的“上下文预设”只是对既有 `contextMessages` / `contextChars` 的客户端快捷填充，不是新的上下文算法；未在真实浏览器中逐项点击验证下拉框、保存与刷新后的值，仅由静态回归与既有设置路由测试覆盖。`expanded-semantic` 是基准专用模式名，产品设置里对应「扩展」预设 + 语义压缩开关，二者语义等价。
- 0.13.0 的 24 回合补充集只有 2 个自写场景，并且是在发现 16 回合原始集上 `expanded` 已覆盖全部 longRange 之后才构造的；没有 held-out 验证。主表不能证明组合增益；长补充集与聚焦重复只能说明“当 expanded 仍丢轮时，语义压缩能恢复部分早期约束”，并同时带来更高 token 与延迟。所有基准仍是自动规则/同义组匹配 + 单次参考输出，不是真实用户准确率或第三方评测。
