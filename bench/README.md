# 离线预测基准

这是一套用于检查 `dsh-composer-ghost-text` 上下文策略的**可复现文本基准**，位于 `bench/`，不参与插件运行时，也不需要重新构建 DSH。

它的目标是回答一个具体问题：**额外的语义压缩，是否让只在更早轮次出现、但后续仍然生效的约束，更容易进入下一条预测？** 0.13.0 起还回答第二个问题：**把 expanded 上下文窗口做成设置预设后，再叠加语义压缩，是否能进一步提高准确率？** 它不是“真实用户下一次会打什么”的准确率评测，也不应该被当作插件整体质量的唯一证据。

## 快速开始

在仓库根目录执行（Windows 上如果 `node` 不在 PATH，请使用 DSH 自带的 Node）：

```powershell
node bench/run.mjs --dry-run
node bench/run.mjs --modes baseline,semantic --repeats 3 --out bench/results-0.12.0.json
node bench/run.mjs --case hk-acceleration-redesign --modes semantic,semantic --repeats 1
node bench/run.mjs --modes expanded,expanded-semantic --cases-file bench/cases-long.json --repeats 3 --out bench/results-0.13.0-long.json
node bench/run.mjs --help
```

`--dry-run` 不需要凭证，也不会调用模型：它只按所选模式构造上下文并打印覆盖率，可用来确认 `bench/` 与当前 `index.js` 兼容。

### 参数

| 参数 | 说明 |
| --- | --- |
| `--modes A,B` | 要跑的模式，默认 `baseline,semantic,expanded,expanded-semantic`；顺序即执行顺序。 |
| `--case ID` | 只跑一个用例；`ID` 见所用用例文件（默认 `bench/cases.json`，可用 `--cases-file` 替换）的 `id`。 |
| `--cases-file PATH` | 用例文件路径，默认 `bench/cases.json`；`bench/cases-long.json` 是 0.13.0 的长对话补充集。 |
| `--repeats N` | 每个模式 × 用例重复次数，1–10，默认 1。**正式对比至少用 3**：同题温度 0 也有波动，单次几分的差异不稳定。 |
| `--out PATH` | 结果文件，默认 `bench/results.json`；写入目录不存在时自动创建。 |
| `--dry-run` | 只做上下文/检查项覆盖统计，不读凭证、不发请求。 |
| `--help` / `-h` | 打印用法。 |

### 凭证与模型

默认调用 `https://opencode.ai/zen/go/v1/chat/completions`，模型 `deepseek-v4.1-flash`，`temperature: 0`，`max_tokens: 2048`，每次请求最长 60 秒，失败最多重试两次（1.5 秒、4 秒）。这把模型固定下来是为了让重复运行可比较，不代表用户生产环境的模型选择。

脚本只读取 OpenCode Go 的账号密钥，**不会写进结果文件，也不会打印到 stdout**。查找顺序：

1. 环境变量中任意一个以 `DSH_OPENCODE_GO_ACCOUNT_` 开头的非空值；
2. `~/.dsh/.credentials.yaml` 中第一条匹配的 `DSH_OPENCODE_GO_ACCOUNT_*` 项；
3. 环境变量 `GHOST_BENCH_CREDENTIAL_FILE` 指向的 YAML 文件（覆盖路径，方便在别的机器上运行）。

找不到凭证时脚本在发请求前以退出码 2 结束并给出提示。没有凭证也可以正常跑 `--dry-run` 和 `node --test`。

## 文件

- `bench/cases.json`：7 个自写中文用例（6 长 + 1 短对照），含参考下一句、检查项与完整对话历史；
- `bench/cases-long.json`：0.13.0 长对话补充集，2 个 24 回合（48 条消息）用例，20 个检查项（其中 10 个 longRange）；
- `bench/run.mjs`：上下文装配、模型调用、评分与汇总；复用 `index.js` 导出的当前提示词与 `buildConversationContext` 等函数；
- `bench/score.mjs`：确定性评分（事实命中、二元组相似度、长度拟合）；
- `bench/results-0.12.0.json`：0.12.0 的最终结果快照（3 次重复，共 63 次预测）。
- `bench/results-0.13.0.json`：0.13.0 原始 7 用例、4 模式、3 次重复（84 次预测）。
- `bench/results-0.13.0-long.json`：0.13.0 24 回合补充集、4 模式、3 次重复（24 次预测）。
- `bench/results-0.13.0-long-focus.json`：0.13.0 24 回合补充集上 `expanded` 与 `expanded-semantic` 的 5 次重复聚焦对比（20 次预测）。

`bench/results.json`、临时输出和其它未提交文件不应提交；结果快照才用于文档引用。

## 四种模式

| 模式 | 提示词 | 最近上下文 | 语义压缩 | 用途 |
| --- | --- | --- | --- | --- |
| `baseline` | 0.12.0 | 默认 14 条 / 12,000 字符 | 关闭 | 确定性摘要（0.11.0 起的“早期轮次成对摘要”）的对照 |
| `semantic` | 0.12.0 | 默认 14 条 / 12,000 字符 | 开启 | 观察额外一次语义压缩是否带回更多更早约束 |
| `expanded` | 0.12.0 | 30 条 / 30,000 字符 | 关闭 | 0.13.0 起对应设置里的「扩展」预设，作为更宽上下文的参照 |
| `expanded-semantic` | 0.12.0 | 30 条 / 30,000 字符 | 开启 | 0.13.0 新增：扩展上下文上叠加语义压缩，仅在扩展后仍有更早轮次被截断时触发压缩 |

四种模式使用同一个模型、同一提示词与相同的参考下一句；0.13.0 没有改动预测提示词或宿主行为，只把 expanded 窗口做成设置预设并让语义压缩可在其上叠加。`baseline` 与 `semantic` **仅差** `semanticCompression`，所以是消融对比；`expanded` 与 `expanded-semantic` 也只差这一开关。`expanded` 是 0.13.0 设置里可选的非默认预设（不是 0.12.0 默认值）；扩展和语义压缩同时在 `expanded-semantic` 模式下开启。注意：如果 expanded 的 30 条窗口已经装下全部更早轮次，就不会触发语义压缩，此时 `expanded-semantic` 与 `expanded` 的模型输入完全相同。

## 数据格式

`bench/cases.json` 是一个数组，每项：

```json
{
  "id": "hk-acceleration-redesign",
  "title": "香港节点测速与官网改版",
  "notes": "第 2 回合给出之后仍生效的约束，默认 14 条尾部看不到。",
  "reference": "……参考下一句完整文本……",
  "checks": [
    { "label": "不要改动现有支付/支付流程", "any": ["支付"], "longRange": true },
    { "label": "不要改动现有节点", "any": ["节点", "线路"], "longRange": true }
  ],
  "messages": [
    { "role": "user", "content": "……" },
    { "role": "assistant", "content": "……" }
  ]
}
```

- `messages` 按时间顺序排列，`role` 为 `user` 或 `assistant`；内容为纯文本句子。原始长用例 32 条消息（16 个回合），短对照 8 条消息（4 个回合）；`cases-long.json` 的两个补充用例均为 48 条消息（24 个回合）。
- `reference` 是“期望用户下一句”的参考文本；不要求预测逐字复现，用于 `bigramF1` 和长度拟合。
- `checks` 中每一项是一个**必须表达出的要点**，`any` 内是同义表达组（命中任一即算该要点命中）；`label` 用于结果里显示哪些要点命中/缺失。
- `longRange: true` 的检查项只依赖**更早轮次**（原始长用例为第 2 回合，不在默认最近 14 条尾部中）。短用例没有 long-range 检查，用于观察是否“不管有没有更早轮次都乱加长”。

长用例第 2 回合埋的是之后仍然生效的约束或决定，例如“不要改动现有支付流程”“保留暖白/藏蓝”“从旧库只读迁移”“不要泄露 token”“遵守轮换顺序”等；后面的 14 个回合都按这些约束继续工作。它们是自写的、非真实用户日志，**没有包含任何真实账号、密钥、域名或客户数据**。

> 数据是本项目自写的，不是 held-out；评分检查项、同义词与参考句在跑之前写定，后续修改必须记录。`cases.json` 的 `checks` 共 57 项（6 个长用例 52 项 + 短对照 4 项；其中 26 项为 long-range）。`cases-long.json` 的两个补充用例在原有约束之后插入 8 轮普通 QA，并把原 `checks` 原样保留（共 20 项，其中 10 项为 long-range）；长程检查仍只看原约束事实，不把插入的 QA 内容算作长程事实。补充集是 0.13.0 在看到原始 16 回合场景中 expanded 已覆盖全部 78/78 后构造的，属于事后设计的压力测试，不是预注册 held-out。

## 评分

`bench/score.mjs` 完全在本地计算，不调用裁判模型：

```text
composite = 0.7 × factRecall + 0.2 × bigramF1 + 0.1 × lengthFit
```

- `factRecall`：命中的检查项数 / 检查项总数。每个检查项用 `any` 中的同义词做归一化子串匹配（NFKC、小写、标点转空格）。它衡量“是否把关键意图讲出来”，不衡量 JSON、标点或句式是否与参考完全一致。
- `longRangeRecall`：只统计 `longRange: true` 的检查项。它单独汇总、不并入 composite；因为只存在于早期轮次的约束是这次实验的主要观察对象。
- `bigramF1`：把规范化文本切成中文单字与英文/数字 token，比较相邻二元组集合的 F1；给语序/措辞相似度一个较软的分数。
- `lengthFit`：`min(预测字数, 参考字数) / max(预测字数, 参考字数)`；防止“只写非常短的泛泛一句”或“写超长清单”拿到无代价高分。字数为 Unicode 码点计数。
- `valid` / `withinLimit`：`prediction` 清洗后非空为 valid；长度不超过 240 字符（`MAX_SUGGESTION_CHARS`）为 withinLimit。无建议计 0 分且不算 long-range 命中。

`aggregateScores` 对每个模式给出平均 `factRecall / bigramF1 / lengthFit / composite`、`avgChars`、`valid`、`complete`（全部检查项命中数）、`overLimit`，以及 long-range 的 `matched/total` 与整体召回。长用例的汇总另存为 `longCasesAggregate`。

## 0.12.0 的最终结果

运行日：2026-12-24；`bench/results-0.12.0.json` 的 `meta`: `pluginVersion=0.11.1`（基准在 `package.json` 升 0.12.0 前录制，运行代码已是 0.12.0 工作树）、`model=deepseek-v4.1-flash`、`temperature=0`、`maxTokens=2048`、`maxSuggestionChars=240`、`repeats=3`。共 63 次预测。

| 模式 | composite | 全部 factRecall | long-range 召回 | 平均字数 | 平均每次总 Token | 平均延迟 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 0.1335 | 11.53% | 0/78（0%） | 45 | 1,794 | 2.87 s |
| semantic | 0.2026 | 20.69% | 21/78（26.9%） | 42 | 2,811 | 6.89 s |
| expanded | 0.2482 | 25.53% | 25/78（32.1%） | 50 | 1,866 | 2.66 s |

长用例（n=6，每个模式 18 次预测）单独汇总：baseline composite `0.1359`，semantic `0.2291`。语义压缩在 21 次 semantic 预测里触发 18 次（6 个长用例 × 3 次；唯一的短用例不触发）。语义压缩每触发一次，会使该次运行多一次压缩请求，因此 semantic 模式 21 次预测共 39 次请求（18 次压缩）；平均每次总 Token 从 1,794 升到 2,811，平均延迟从 2.87 s 升到 6.89 s。

这些数字说明：在**这个自写基准**上，加一次语义压缩把只是早期出现过、后被默认上下文窗口丢弃的约束带回了建议里（长程召回 0→21/78），但代价是明显更多 token 与等待；直接把上下文窗口扩到 30 条 / 30,000 字符的 `expanded` 分数更高，但它不是默认配置，也不等同于语义压缩的效果。由于 baseline 与 expanded 都可能通过上下文裁剪变化影响事实召回，不能把这里的差距全部归因于“语义理解”。

### 0.12.0 结果的解读与限制

- **小样本、自写**：只有 7 个用例、26 个 long-range 检查，且检查项/同义词由作者自己写，可能天然偏向同义表达清晰的输出；没有人工盲评。
- **自动评分不是语义理解**：事实命中是子串同义组匹配，可能漏掉换一种说法但意思正确的输出，也可能被关键词“刷分”；`bigramF1` 和 `lengthFit` 只是辅助信号。
- **不显著**：每个模式只有 3 次重复；temperature 0 也不能消除 provider 端的所有非确定性。分数的几分差不应被解读为统计显著。
- **模型和通道**：评分使用直连 OpenCode Go 的固定模型 `DeepSeek-V4.1-Flash`，与用户设置的模型、DSH 的 provider 路由/工具开关、生产日志上下文可能不同；时间测量只代表本机当时网络。
- **部分覆盖**：只在中文、6 个长场景和 1 个短场景上测过；没有验证 240 字符上限附近的边界表现（`withinLimit` 统计为 0 个超限），没有测真实 DSH 会话里的工具摘要/预测偏好/行内续写交互。
- **版本号记录**：结果里的 `meta.pluginVersion` 是 `0.11.1`，原因是最后几轮为了可读性微调了 `SYSTEM_PROMPT`/评分器与同义表达后，在升 `package.json` 之前完成了最终重跑；`meta.generatedAt` 是 2026-12-24。实际被测代码是 0.12.0 工作树。

如果修改了 `bench/cases.json`、提示词或 `score.mjs`，请把新结果写到新文件（例如 `bench/results-0.13.0.json`）并同步 README 中的数字，不要覆盖旧结果后继续引用旧数字。

## 0.13.0 的结果：expanded 与语义压缩的组合

0.13.0 不改变预测提示词、上下文预算或语义压缩实现；它把 30 条 / 30,000 字符的 expanded 窗口做成设置里可直接选的「扩展」预设。为了回答“和语义压缩组合后准确率能否更高”，`bench/run.mjs` 增加 `expanded-semantic` 模式，并加入 `cases-long.json` 两个 24 回合长对话压力用例（在早期约束后插入 8 轮普通 QA，使 30 条尾部仍会丢掉关键约束）。

### 原始 7 个 16 回合场景

`bench/results-0.13.0.json`：2026-12-24，`pluginVersion=0.13.0`，`deepseek-v4.1-flash`，`temperature=0`，`maxTokens=2048`，`maxSuggestionChars=240`，4 模式 × 7 用例 × 3 次 = 84 次预测。

| 模式 | composite | 全部 factRecall | long-range 召回 | 平均字数 | 平均每次总 Token | 平均延迟 | semanticCalls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 0.1322 | 11.91% | 0/78（0%） | 40 | 1,815 | 3.29 s | 0 |
| semantic | 0.2312 | 24.52% | 23/78（29.5%） | 48 | 2,810 | 8.37 s | 18 |
| expanded | 0.2279 | 23.22% | 24/78（30.8%） | 47 | 1,859 | 2.94 s | 0 |
| expanded-semantic | 0.2731 | 28.46% | 30/78（38.5%） | 56 | 1,888 | 3.11 s | 0 |

**关键读数**：16 回合 = 32 条消息，30 条尾部从第 2 回合开始，已经包含全部早期约束；`expanded` 与 `expanded-semantic` 的 promptLong 覆盖都是 **78/78**，后者 21 次预测的语义压缩调用数为 **0**。所以主表中 `expanded-semantic` 的 0.2731 只是相同模型输入的另一组独立调用（equivalent to another repeat of `expanded`），不能解释为“组合效果”。这也说明 0.13.0 的组合不会在 `expanded` 已经足够长的普通对话上白白多花一次模型调用。

### 24 回合补充场景

`bench/results-0.13.0-long.json`：4 模式 × 2 用例 × 3 次 = 24 次预测；每个用例 10 个 long-range 检查，所以 long-range 分母为 30。

| 模式 | composite | 全部 factRecall | long-range 召回 | 平均字数 | 平均每次总 Token | 平均延迟 | semanticCalls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 0.0802 | 7.57% | 0/30（0%） | 29 | 1,805 | 2.81 s | 0 |
| semantic | 0.0775 | 7.57% | 1/30（3.3%） | 25 | 2,721 | 5.90 s | 6 |
| expanded | 0.0820 | 7.57% | 0/30（0%） | 29 | 2,145 | 2.73 s | 0 |
| expanded-semantic | 0.2365 | 26.77% | 12/30（40.0%） | 43 | 3,313 | 6.70 s | 6 |

提示词 long-range 覆盖率：baseline **6/30**、semantic **5/30**、expanded **6/30**、expanded-semantic **30/30**；语义压缩生成的简报对 long-range 的覆盖也为 **30/30**。原因：在 24 回合对话中，默认 14 条尾部之前有 17 个更早轮次；`semantic` 的压缩源最多只选 10 轮（原始请求 + 最近更早轮次），中段约束仍然进不了压缩源，所以单独 `semantic` 几乎没有收益。`expanded` 把尾部之外的更早轮次缩到 9 个，于是开启语义压缩后 9 轮都能进入压缩源，覆盖全部早期约束；该模式 6 次预测全部触发了语义压缩。**因此组合的收益成立的前提是：`expanded` 仍会丢轮；如果 `expanded` 已经覆盖全部更早轮次，语义压缩不会触发，也就没有额外增益。**

为确认这个组合收益不是 3 次重复的偶然，又跑了 `bench/results-0.13.0-long-focus.json`（仅 `expanded` vs `expanded-semantic`，2 用例 × 5 次 = 20 次预测）：

| 模式 | composite | 全部 factRecall | long-range 召回 | 平均字数 | 平均每次总 Token | 平均延迟 | semanticCalls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| expanded | 0.0645 | 5.45% | 0/50（0%） | 30 | 2,138 | 3.03 s | 0 |
| expanded-semantic | 0.2099 | 24.24% | 19/50（38.0%） | 36 | 3,329 | 7.34 s | 10 |

### 0.13.0 的限制

- 原始 7 例主表不能用来证明组合增益：`expanded-semantic` 与 `expanded` 输入相同，0.2731 vs 0.2279 是重复运行波动；`semantic` 的 0.2312 与 `expanded` 的 0.2279 也只差 0.0033，不能当成显著差异。
- 24 回合补充集只有 2 个自写场景，而且是在发现原始 16 回合上 expanded 已覆盖全部 long-range 之后才构造的（先构造 `cases-long.json` 再运行，但没有预注册与分析者盲法），不是 held-out；它证明“扩展仍丢轮时组合可以恢复早期约束”，不能给出真实用户准确率。
- 5 次聚焦重复仍不足以保证统计稳健；相同模型输入上的波动可以从主表 `expanded`（24/78）与 `expanded-semantic`（30/78）之间看出。绝对分和个位数差异都可能由提供方非确定性、自动同义匹配与参考句偏差造成。
- 组合的代价明确：在 24 回合补充集上，每次预测总 Token 约从 2,145 升到 3,313，延迟从 2.73 秒升到 6.70 秒；在 5 次聚焦对比中从 2,138 升到 3,329 Token、3.03 升到 7.34 秒。使用者若不需要更早历史，保持标准预设即可；`expanded` 本身也只在聊天里确实有早期约束需要带入时更划算。
- 没有在真实 DSH 设置页中逐项验证「上下文预设」的下拉选择、保存与“自定义”回退；本版仅新增客户端预设映射与静态回归，服务端设置校验/保存/预测代码未变，61 项单测通过。预设的实际效果等价于原先已有的 `contextMessages` / `contextChars` 可调字段。
- 其他限制（合成数据、自动评分、固定模型与通道、直连生产差异）同 0.12.0；0.13.0 的主基准同样在 `pluginVersion=0.13.0` 下录制，不覆盖此前 0.12 的旧结果。

## 隐私

- 基准完全使用合成的中文对话、虚构的项目名与标识符（如 `BLUEFIN-731`、`HK-2`、`inv_...` 等）；不含真实用户会话、账号、密钥或生产数据。
- 运行时会读取本机已有的 OpenCode Go 凭证并发送 `bench/cases.json` 中的合成文本；不会上传会话日志、插件用户统计或其它本地文件。
- 凭证仅保存在进程内，不写入 `bench/results-*.json`；结果文件只含模型文本、token 计数、延迟和评分。
- 没有新增运行时依赖；`bench/*.mjs` 只依赖 Node 内置模块与仓库内的 `index.js`。
