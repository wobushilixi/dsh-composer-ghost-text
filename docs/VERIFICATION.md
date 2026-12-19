# 验证记录

- 日期：2026-12-19（含 Claude Style 层叠修复复测、0.2.0 准确度调优、0.3.0 可配置模型与 0.4.0 稳定性补强）
- 运行环境：Windows；DeepSeek Harness 0.3.0-rc.4（桌面安装的 DSH 内核）
- 插件：`dsh-composer-ghost-text@0.4.0`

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

本机 PATH 没有 Node，因此使用 DSH 自带的运行时 Node 可执行文件。结果：

- `index.js` 语法检查：通过
- `client.js` 语法检查：通过
- 单元测试：**21 项通过，0 项失败**（约 1.11 秒）

覆盖内容：

- `buildTranscript`：只取结尾的用户 / 助手文本，忽略非文本块；必须以便于续写的助手消息收尾；按 14 条消息、单条 2,400 字符与总计 12,000 字符的上限从尾部截断。
- `choosePredictionReasoning`：优先选 `medium → low → high → max` 等轻量思考档，不默认选择 `off`；只剩 `max` 或 `minimal` 时能正确回退，无可用档位时返回 `null`。
- `buildUserPrompt`：数据中的分隔符不会破坏提示词边界。
- `sanitizeSuggestion`：普通回答、代码围栏、`Suggested:` 等前缀、引号、列表符号、多行折叠、`NONE` / 空值、120 字符上限。
- 包清单：host、client、locale、icon 声明完整。
- 客户端层叠回归：`.dsh-cp-host` 的 `z-index` 为 30，且建议可见时隐藏原生 placeholder 的 CSS 规则存在。
- dismiss 路由：GET 返回 405；非法 JSON / 非法 `sessionId` / 负数 turn 返回 400；只清除匹配的 `(sessionId, turn)`；已清除的 pending 任务不会继续发起模型调用；已进入 pending 的不匹配 turn 不受旧请求影响。
- 可配置路由与推理（0.3.0）：`configurePrediction` / `activeRoute` 验证了固定路由、无效覆盖回退当前会话模型、显式推理档与自动档；`readPredictionSettings` / `validatePredictionSettingsInput` 验证了默认值、字段归一与非法设置拒绝；settings 路由测试通过真实 `configEditor.edit` 形状写回配置，并验证了某个 provider 的模型目录失败不会拖垮其他 provider。
- 稳定性补强（0.4.0）：新增断言验证三个 HTTP 路由都在 `webServer` 注册边界声明鉴权；固定预测路由无法准备时只回退当前会话模型一次（不会无限重试）；预测流被截断（`max-tokens`）时不产生建议；解构目录时的 provider/model 并发查询与失败隔离、显式推理档保存校验、dismiss 竞争与重试去重等逻辑与旧测试共同运行。

## 真实界面端到端验收

方式：通过真实浏览器打开隔离实例的 DSH Web UI，用真实模型（测试中使用 DeepSeek-V4.1-Flash）在标准主题下进行了 6 轮对话，并在浏览器里直接按 `Tab`、`Shift+Tab`、`Esc`、输入内容、切换会话。发现 Claude Style 层叠问题后，又在启用 `dsh-claude-style@0.23.4` 的隔离实例中额外进行了 2 轮对话；0.3.0 的设置页与配置后预测也在启用 `dsh-claude-style@0.23.4` 的隔离实例中单独验收。涉及建议可见性、草稿内容、placeholder、网络请求与 DOM 的断言均在页面内读取。**以下 E2E 证据来自 0.1.0–0.3.0；0.4.0 的改动以单元测试、语法检查与宿主热重载验证为主，未重跑整轮浏览器矩阵。**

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

修复方式是新增同源 `POST /composer-predictions/dismiss`，请求体为 `{ sessionId, turn }`；宿主只清除与当前轮次完全匹配的 `ready` / `pending` 状态，客户端在接受、`Esc`、开始输入/添加附件等隐藏场景通知宿主。修复后重新启动隔离实例并复测：`Esc`、输入忽略、`Tab` 接受三条路径都收到 `200 cleared:true`，清空草稿、切换会话再回来均不再复活；同时未处理的建议仍能跨会话保留。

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

## 已知边界与未覆盖项

- 本次 E2E 的窗口为 1430×789：标准主题 6 轮、Claude Style 浅色主题 2 轮。用户实际使用的深色桌面主题中已确认问题现象并据 Claude Style 样式完成修复，但修复后的深色界面没有逐项截图验收；其他缩放、窄窗口与更多主题依赖同一套 placeholder 几何及 `--dsw-alias-*` 变量，同样未逐项覆盖。
- `Ctrl+Tab`、`Alt+Tab`、`Meta+Tab`、输入法组合输入、添加附件三条“不要接管”的路径由 `keydown` / 输入阶段判断实现覆盖，未在真实浏览器中逐一触发；其中 `Shift+Tab` 已实测。
- 未在浏览器 E2E 中强制制造模型超时、HTTP 失败、`NONE` 回答或断线重连；这些路径有对应的服务端超时、状态清理、空值清洗与客户端退避重连实现，以及 0.4.0 新增的截断流拒绝、失败回退与鉴权单元测试，但没有做真实网络故障注入。0.4.0 的浏览器交互新分支（dismiss 重试、输入法复位、设置页部分目录失败提示）也没有重新做完整页面回归。
- 测试模型是 DeepSeek 账号下的 DeepSeek-V4.1-Flash；其他 provider / model 的路由兼容性未单独验证。0.3.0 的模型下拉来自当前 DSH 配置的 provider/model 目录；0.4.0 起固定模型如果在保存后变得不可用，预测会先回退当前会话模型一次，仍不可用就保持安静；模型目录里部分 provider 失败时，其余选项仍可选。选择“自动”推理时优先 `medium → low → high → max`；若拿不到路由或模型没有返回可用文本，则这一轮保持安静。
- 仅支持桌面 / 电脑网页版键盘操作；没有实现触屏“空格接受”。
- 预测是每轮最多一次的后台辅助调用，会把最近一段纯文本发给当前模型提供方，可能产生额外 token 消耗，也不保证每轮都有建议。
- 建议只保存在宿主内存中，不写入会话记录；重启宿主后旧建议消失属于预期行为。
