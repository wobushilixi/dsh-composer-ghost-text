/* dsh-composer-ghost-text — browser half.
 *
 * Renders a whisper-quiet next-message suggestion inside the empty composer.
 * It is only a preview: pressing Tab writes the suggestion into the real
 * draft through InputActions.setDraft (editable, unsent). Typing or IME only
 * hides the preview temporarily: erasing the draft brings the same suggestion
 * back. Escape or submitting a new turn dismisses it for good. Attachments do
 * not hide it. With no suggestion, Tab and the native placeholder behave as
 * usual.
 */
window.__ModuleLoader__.load({
  id: "dsh-composer-ghost-text",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useEffect, useLayoutEffect, useRef, useState } = React;
    let createPortal = null;
    try {
      const reactDom = require("react-dom");
      if (reactDom && typeof reactDom.createPortal === "function") createPortal = reactDom.createPortal;
    } catch {
      createPortal = null;
    }

    const NS = "composerPredictions";
    const ROUTE = "/composer-predictions/events";
    const DISMISS_ROUTE = "/composer-predictions/dismiss";
    const SETTINGS_ROUTE = "/composer-predictions/settings";
    const STATS_ROUTE = "/composer-predictions/stats";
    const OPTIMIZE_ROUTE = "/composer-predictions/optimize";
    const OPTIMIZE_MAX_CHARS = 12_000;
    const CONTINUE_ROUTE = "/composer-predictions/continue";
    const REGENERATE_ROUTE = "/composer-predictions/regenerate";
    const INLINE_MAX_DRAFT_CHARS = 4_000;
    const STYLE_ID = "dsh-composer-ghost-text-style";
    const CARD_ATTR = "data-dsh-composer-prediction";
    const RECONNECT_STEPS = [1000, 2000, 4000, 8000];
    const HISTORY_MIN_CHARS = 2;
    const HISTORY_SUFFIX_WEIGHT_CAP = 60;
    const EDITOR_FONT_PROPERTIES = [
      "fontFamily",
      "fontSize",
      "fontWeight",
      "fontStyle",
      "letterSpacing",
      "lineHeight",
      "fontVariationSettings",
    ];

    const MESSAGES = {
      zh: {
        "填入": "填入",
        "建议的下一条消息：{text} 按 Tab 填入，或继续输入忽略。":
          "建议的下一条消息：{text} 按 Tab 填入，或继续输入忽略。",
        "输入补全：{text} 按 Tab 填入整句，按右方向键逐词填入，或继续输入忽略。":
          "输入补全：{text} 按 Tab 填入整句，按右方向键逐词填入，或继续输入忽略。",
        "逐词": "逐词",
        "输入框预测": "输入框预测",
        "预测模型": "预测模型",
        "跟随当前会话模型（默认）": "跟随当前会话模型（默认）",
        "每次回复结束后，会用这里选择的模型生成下一条提示词。切到更轻量的模型或降低推理强度，可以节省时间和 token。":
          "每次回复结束后，会用这里选择的模型生成下一条提示词。切到更轻量的模型或降低推理强度，可以节省时间和 token。",
        "推理强度": "推理强度",
        "自动（推荐）": "自动（推荐）",
        "启用输入框预测": "启用输入框预测",
        "预测模式": "预测模式",
        "启用模型预测（关闭后仅保留本地历史补全）": "启用模型预测（关闭后仅保留本地历史补全）",
        "关闭后不会为预测调用任何模型，只在你输入时从本会话历史中匹配补全。":
          "关闭后不会为预测调用任何模型，只在你输入时从本会话历史中匹配补全。",
        "预测上下文": "预测上下文",
        "上下文预设": "上下文预设",
        "标准（14 条 / 12,000 字符，默认）": "标准（14 条 / 12,000 字符，默认）",
        "扩展（30 条 / 30,000 字符）": "扩展（30 条 / 30,000 字符）",
        "自定义": "自定义",
        "预设只改变上下文窗口；语义压缩可独立开启并与「扩展」组合，扩展会使用更多 token。":
          "预设只改变上下文窗口；语义压缩可独立开启并与「扩展」组合，扩展会使用更多 token。",
        "历史消息数（2–30）": "历史消息数（2–30）",
        "上下文字符数（1000–30000）": "上下文字符数（1000–30000）",
        "这两项决定每次预测最多发送多少上下文；调低更省 token，调高更贴合长对话。":
          "这两项决定每次预测最多发送多少上下文；调低更省 token，调高更贴合长对话。",
        "语义压缩早期对话（推荐）": "语义压缩早期对话（推荐）",
        "更早的对话被截断时，额外调用一次模型把它压成要点，避免丢失原始目标与约束":
          "更早的对话被截断时，额外调用一次模型把它压成要点，避免丢失原始目标与约束",
        "仅当旧对话超出摘要上限时触发一次额外调用，失败会自动回退到确定性摘要；语义调用及其 token 单独统计，不计入预测次数。":
          "仅当旧对话超出摘要上限时触发一次额外调用，失败会自动回退到确定性摘要；语义调用及其 token 单独统计，不计入预测次数。",
        "预测偏好（可选）": "预测偏好（可选）",
        "例如：回答尽量简洁；优先给出结论；代码示例用 Python。":
          "例如：回答尽量简洁；优先给出结论；代码示例用 Python。",
        "会作为参考偏好加入预测提示词，不改变安全规则；最多 600 字符。":
          "会作为参考偏好加入预测提示词，不改变安全规则；最多 600 字符。",
        "工具操作摘要": "工具操作摘要",
        "让模型参考本轮工具调用摘要（文件、操作记录、失败）":
          "让模型参考本轮工具调用摘要（文件、操作记录、失败）",
        "只提取工具名、涉及文件、工作记录和失败数，不发送原始参数或输出；会增加少量 token。":
          "只提取工具名、涉及文件、工作记录和失败数，不发送原始参数或输出；会增加少量 token。",
        "跨会话历史补全": "跨会话历史补全",
        "同时参考同工作区的其他会话历史（仅本机）":
          "同时参考同工作区的其他会话历史（仅本机）",
        "开启后，输入补全会从同工作区其他会话的用户消息中查找相似前缀；只在本机读取，不发给模型。":
          "开启后，输入补全会从同工作区其他会话的用户消息中查找相似前缀；只在本机读取，不发给模型。",
        "行内续写": "行内续写",
        "输入停顿后由模型续写当前草稿（默认关闭，会增加 token 消耗）":
          "输入停顿后由模型续写当前草稿（默认关闭，会增加 token 消耗）",
        "停顿时会额外调用一次预测模型，从你的草稿末尾继续写；按 Tab 填入整段，按 → 逐词填入。":
          "停顿时会额外调用一次预测模型，从你的草稿末尾继续写；按 Tab 填入整段，按 → 逐词填入。",
        "停顿时间（毫秒，300–2000）": "停顿时间（毫秒，300–2000）",
        "最少触发字数（2–20）": "最少触发字数（2–20）",
        "续写最多 120 个字符；只在你停下输入时触发，继续输入或按 Esc 可忽略。":
          "续写最多 120 个字符；只在你停下输入时触发，继续输入或按 Esc 可忽略。",
        "重猜": "重猜",
        "本机用量统计": "本机用量统计",
        "统计从当前插件进程启动开始累计，仅保存在本机内存中；重启后清零。":
          "统计从当前插件进程启动开始累计，仅保存在本机内存中；重启后清零。",
        "已调用 {calls} 次 · 展示 {shown} 次 · 采纳 {accepted} 次 · 忽略/提交 {dismissed} 次":
          "已调用 {calls} 次 · 展示 {shown} 次 · 采纳 {accepted} 次 · 忽略/提交 {dismissed} 次",
        "Token：输入 {input} · 输出 {output} · 推理 {reasoning}":
          "Token：输入 {input} · 输出 {output} · 推理 {reasoning}",
        "缓存：读取 {read} · 写入 {write}": "缓存：读取 {read} · 写入 {write}",
        "语义压缩：调用 {calls} 次 · 成功 {compressed} 次 · 回退 {failed} 次 · Token：输入 {input} · 输出 {output}":
          "语义压缩：调用 {calls} 次 · 成功 {compressed} 次 · 回退 {failed} 次 · Token：输入 {input} · 输出 {output}",
        "最近一次预测：{outcome} · {ms} ms": "最近一次预测：{outcome} · {ms} ms",
        "刷新统计": "刷新统计",
        "重置统计": "重置统计",
        "已重置": "已重置",
        "设置值无效：请检查历史消息数（2–30）、上下文字符数（1000–30000）、预测偏好（不超过 600 字符）及行内续写参数（停顿 300–2000 毫秒，最少 2–20 字）。":
          "设置值无效：请检查历史消息数（2–30）、上下文字符数（1000–30000）、预测偏好（不超过 600 字符）及行内续写参数（停顿 300–2000 毫秒，最少 2–20 字）。",
        "已展示": "已展示",
        "空结果": "空结果",
        "失败": "失败",
        "已取消": "已取消",
        "保存设置": "保存设置",
        "保存中…": "保存中…",
        "已保存，下一条预测生效。": "已保存，下一条预测生效。",
        "加载设置失败，请重试。": "加载设置失败，请重试。",
        "加载中…": "加载中…",
        "保存失败，请稍后重试。": "保存失败，请稍后重试。",
        "所选模型不支持该推理强度，请改选“自动”或其他档位。":
          "所选模型不支持该推理强度，请改选“自动”或其他档位。",
        "重新加载": "重新加载",
        "部分模型列表暂时不可用（{count} 项），可重新加载；仍可先使用“跟随当前会话模型”。":
          "部分模型列表暂时不可用（{count} 项），可重新加载；仍可先使用“跟随当前会话模型”。",
        "当前配置": "当前配置",
        "自动：优先中档，其次低档，跳过关闭档；固定模型不支持所选档位时也会自动适配。":
          "自动：优先中档，其次低档，跳过关闭档；固定模型不支持所选档位时也会自动适配。",
        "优化提示词": "优化提示词",
        "正在优化提示词…": "正在优化提示词…",
        "把这段话整理成清晰的提示词，AI 更容易理解；采用后只填入输入框，不会自动发送。":
          "把这段话整理成清晰的提示词，AI 更容易理解；采用后只填入输入框，不会自动发送。",
        "原始输入": "原始输入",
        "优化结果": "优化结果",
        "采用并填入": "采用并填入",
        "取消": "取消",
        "关闭": "关闭",
        "请先输入要优化的内容。": "请先输入要优化的内容。",
        "内容太长，请控制在 12000 个字符以内。": "内容太长，请控制在 12000 个字符以内。",
        "输入框预测已停用，无法优化提示词。": "输入框预测已停用，无法优化提示词。",
        "没有可用的模型，请先检查“输入框预测”的模型设置。":
          "没有可用的模型，请先检查“输入框预测”的模型设置。",
        "优化超时，请稍后重试。": "优化超时，请稍后重试。",
        "模型没有返回可用的提示词，请重试。": "模型没有返回可用的提示词，请重试。",
        "优化失败，请稍后重试。": "优化失败，请稍后重试。",
      },
      en: {
        "填入": "Fill",
        "建议的下一条消息：{text} 按 Tab 填入，或继续输入忽略。":
          "Suggested next message: {text} Press Tab to fill it in, or keep typing to ignore.",
        "输入补全：{text} 按 Tab 填入整句，按右方向键逐词填入，或继续输入忽略。":
          "Inline completion: {text} Press Tab to accept all of it, or Right Arrow to accept the next word; keep typing to ignore.",
        "逐词": "Next word",
        "输入框预测": "Composer predictions",
        "预测模型": "Prediction model",
        "跟随当前会话模型（默认）": "Follow the current conversation model (default)",
        "每次回复结束后，会用这里选择的模型生成下一条提示词。切到更轻量的模型或降低推理强度，可以节省时间和 token。":
          "After each reply, this model generates the next-prompt suggestion. A lighter model or lower reasoning effort uses less time and fewer tokens.",
        "推理强度": "Reasoning effort",
        "自动（推荐）": "Auto (recommended)",
        "启用输入框预测": "Enable composer predictions",
        "预测模式": "Prediction mode",
        "启用模型预测（关闭后仅保留本地历史补全）": "Enable model prediction (off keeps local history completion only)",
        "关闭后不会为预测调用任何模型，只在你输入时从本会话历史中匹配补全。":
          "When off, no model is called for predictions; typing only matches completions from this session's history.",
        "预测上下文": "Prediction context",
        "上下文预设": "Context preset",
        "标准（14 条 / 12,000 字符，默认）": "Standard (14 messages / 12,000 chars, default)",
        "扩展（30 条 / 30,000 字符）": "Expanded (30 messages / 30,000 chars)",
        "自定义": "Custom",
        "预设只改变上下文窗口；语义压缩可独立开启并与「扩展」组合，扩展会使用更多 token。":
          "A preset only changes the context window; semantic compression is independent and can be combined with Expanded, which uses more tokens.",
        "历史消息数（2–30）": "History messages (2–30)",
        "上下文字符数（1000–30000）": "Context characters (1000–30000)",
        "这两项决定每次预测最多发送多少上下文；调低更省 token，调高更贴合长对话。":
          "These control how much context each prediction may send: lower saves tokens, higher fits long conversations.",
        "语义压缩早期对话（推荐）": "Semantically condense earlier conversation (recommended)",
        "更早的对话被截断时，额外调用一次模型把它压成要点，避免丢失原始目标与约束":
          "When earlier turns are truncated, one extra model call condenses them into key points so the original goal and constraints are not lost",
        "仅当旧对话超出摘要上限时触发一次额外调用，失败会自动回退到确定性摘要；语义调用及其 token 单独统计，不计入预测次数。":
          "Runs one extra call only when older turns exceed the excerpt limits; failures fall back to the deterministic excerpt. Semantic calls and tokens are tracked separately from prediction calls.",
        "预测偏好（可选）": "Prediction preference (optional)",
        "例如：回答尽量简洁；优先给出结论；代码示例用 Python。":
          "For example: keep answers concise; lead with the conclusion; use Python for code samples.",
        "会作为参考偏好加入预测提示词，不改变安全规则；最多 600 字符。":
          "Added to the prediction prompt as a preference without overriding safety rules; up to 600 characters.",
        "工具操作摘要": "Tool activity summary",
        "让模型参考本轮工具调用摘要（文件、操作记录、失败）":
          "Let the model see a summary of this turn's tool activity (files, work notes, errors)",
        "只提取工具名、涉及文件、工作记录和失败数，不发送原始参数或输出；会增加少量 token。":
          "Only tool names, touched files, work notes and error counts are extracted — no raw arguments or outputs; adds a few tokens.",
        "跨会话历史补全": "Cross-session history completion",
        "同时参考同工作区的其他会话历史（仅本机）":
          "Also use history from other sessions in this workspace (local only)",
        "开启后，输入补全会从同工作区其他会话的用户消息中查找相似前缀；只在本机读取，不发给模型。":
          "When on, typing matches similar prefixes from user messages in other sessions of the same workspace; read locally, never sent to a model.",
        "行内续写": "Inline continuation",
        "输入停顿后由模型续写当前草稿（默认关闭，会增加 token 消耗）":
          "After a typing pause, let the model continue the current draft (off by default; adds model calls)",
        "停顿时会额外调用一次预测模型，从你的草稿末尾继续写；按 Tab 填入整段，按 → 逐词填入。":
          "A pause makes one extra prediction-model call to continue your draft. Press Tab to fill it all or Right Arrow word by word.",
        "停顿时间（毫秒，300–2000）": "Pause before continuing (ms, 300–2000)",
        "最少触发字数（2–20）": "Minimum draft characters (2–20)",
        "续写最多 120 个字符；只在你停下输入时触发，继续输入或按 Esc 可忽略。":
          "At most 120 characters. It only runs after you pause typing; keep typing or press Esc to ignore it.",
        "重猜": "Redo",
        "本机用量统计": "Local usage",
        "统计从当前插件进程启动开始累计，仅保存在本机内存中；重启后清零。":
          "Counts accumulate from the current plugin process start, stay in local memory, and reset on restart.",
        "已调用 {calls} 次 · 展示 {shown} 次 · 采纳 {accepted} 次 · 忽略/提交 {dismissed} 次":
          "Calls {calls} · Shown {shown} · Accepted {accepted} · Dismissed/submitted {dismissed}",
        "Token：输入 {input} · 输出 {output} · 推理 {reasoning}":
          "Tokens: input {input} · output {output} · reasoning {reasoning}",
        "缓存：读取 {read} · 写入 {write}": "Cache: read {read} · write {write}",
        "语义压缩：调用 {calls} 次 · 成功 {compressed} 次 · 回退 {failed} 次 · Token：输入 {input} · 输出 {output}":
          "Semantic compression: calls {calls} · succeeded {compressed} · fell back {failed} · tokens: input {input} · output {output}",
        "最近一次预测：{outcome} · {ms} ms": "Last prediction: {outcome} · {ms} ms",
        "刷新统计": "Refresh stats",
        "重置统计": "Reset stats",
        "已重置": "Reset.",
        "设置值无效：请检查历史消息数（2–30）、上下文字符数（1000–30000）、预测偏好（不超过 600 字符）及行内续写参数（停顿 300–2000 毫秒，最少 2–20 字）。":
          "Invalid settings: check the history message count (2–30), context characters (1000–30000), prediction preference (up to 600 characters), and inline continuation values (pause 300–2000 ms, minimum 2–20 characters).",
        "已展示": "shown",
        "空结果": "empty",
        "失败": "failed",
        "已取消": "cancelled",
        "保存设置": "Save settings",
        "保存中…": "Saving…",
        "已保存，下一条预测生效。": "Saved. The next prediction uses these settings.",
        "加载设置失败，请重试。": "Could not load settings. Try again.",
        "加载中…": "Loading…",
        "保存失败，请稍后重试。": "Could not save settings. Try again.",
        "所选模型不支持该推理强度，请改选“自动”或其他档位。":
          "That model does not support this reasoning effort. Choose Auto or another level.",
        "重新加载": "Reload",
        "部分模型列表暂时不可用（{count} 项），可重新加载；仍可先使用“跟随当前会话模型”。":
          "Some model lists are temporarily unavailable ({count}). Reload to try again, or keep following the current conversation model.",
        "当前配置": "current setting",
        "自动：优先中档，其次低档，跳过关闭档；固定模型不支持所选档位时也会自动适配。":
          "Auto: prefer medium, then low; skip off. A fixed model also falls back to its supported effort.",
        "优化提示词": "Optimize prompt",
        "正在优化提示词…": "Optimizing prompt…",
        "把这段话整理成清晰的提示词，AI 更容易理解；采用后只填入输入框，不会自动发送。":
          "Rewrite this draft as a clear prompt the AI can understand. Adopting fills the composer only — it never sends.",
        "原始输入": "Original draft",
        "优化结果": "Optimized prompt",
        "采用并填入": "Use this version",
        "取消": "Cancel",
        "关闭": "Close",
        "请先输入要优化的内容。": "Type something to optimize first.",
        "内容太长，请控制在 12000 个字符以内。": "That draft is too long. Keep it within 12,000 characters.",
        "输入框预测已停用，无法优化提示词。": "Composer predictions are disabled, so the prompt cannot be optimized.",
        "没有可用的模型，请先检查“输入框预测”的模型设置。":
          "No model is available. Check the model settings for Composer predictions.",
        "优化超时，请稍后重试。": "Optimization timed out. Try again shortly.",
        "模型没有返回可用的提示词，请重试。": "The model returned no usable prompt. Try again.",
        "优化失败，请稍后重试。": "Optimization failed. Try again shortly.",
      },
    };

    const CSS = `
[data-composer-card][data-dsh-composer-prediction="visible"] [data-composer-placeholder]{visibility:hidden!important}
/* The input surface of Claude Style is itself a positioned layer (z-index: 2).
   Sit above such theme layers so the ghost text is never painted underneath;
   this host stays inside the composer card's own stacking context. */
.dsh-cp-host{position:absolute;z-index:30;display:flex;align-items:flex-start;box-sizing:border-box;pointer-events:none;-webkit-user-select:none;user-select:none;color:var(--dsw-alias-label-caption,var(--dsw-alias-label-tertiary));font-size:inherit;line-height:inherit}
.dsh-cp-ghost{display:flex;align-items:center;gap:8px;width:100%;height:100%;min-width:0;overflow:hidden;white-space:nowrap}
.dsh-cp-text{min-width:0;flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-caption,var(--dsw-alias-label-tertiary))}
.dsh-cp-host[data-ghost-kind="llm"] .dsh-cp-ghost{align-items:flex-end;height:auto;min-height:24px;overflow:visible;white-space:normal}
.dsh-cp-host[data-ghost-kind="llm"] .dsh-cp-text{flex:1 1 0%;overflow:visible;text-overflow:clip;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
.dsh-cp-hint{flex:none;display:inline-flex;align-items:center;gap:4px;margin-left:auto;padding-left:4px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1;letter-spacing:.01em;opacity:.9}
.dsh-cp-hint kbd{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:22px;height:18px;padding:0 5px;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font:inherit;font-size:10px;font-weight:500;line-height:1}
.dsh-cp-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:480px){.dsh-cp-hint-label{display:none}}
@media (prefers-reduced-motion:no-preference){.dsh-cp-ghost{animation:dsh-cp-in .18s ease-out}}
@keyframes dsh-cp-in{from{opacity:0}to{opacity:1}}
@media (forced-colors:active){.dsh-cp-hint kbd{border-color:CanvasText;background:Canvas}}
.dsh-cp-settings{display:flex;flex-direction:column;gap:16px;box-sizing:border-box;max-width:680px;padding:4px 0 12px;color:var(--dsw-alias-label-primary,inherit);font-size:13px}
.dsh-cp-settings h2{margin:0;font-size:16px;font-weight:600;line-height:1.4}
.dsh-cp-note{margin:0;color:var(--dsw-alias-label-secondary,inherit);font-size:12px;line-height:1.6;opacity:.85}
.dsh-cp-field{display:flex;flex-direction:column;gap:6px}
.dsh-cp-field-label{font-size:13px;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-primary,inherit)}
.dsh-cp-hintline{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary,inherit);opacity:.78}
.dsh-cp-select{box-sizing:border-box;width:100%;height:34px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.4));border-radius:6px;background:var(--dsw-alias-bg-layer-1,#f9f9f9);color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:13px}
.dsh-cp-select:disabled{opacity:.55;cursor:not-allowed}
.dsh-cp-textarea{box-sizing:border-box;width:100%;min-height:76px;padding:8px 10px;resize:vertical;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.4));border-radius:6px;background:var(--dsw-alias-bg-layer-1,#f9f9f9);color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:13px;line-height:1.5}
.dsh-cp-textarea:disabled{opacity:.55;cursor:not-allowed}
.dsh-cp-check{display:flex;align-items:flex-start;gap:9px;font-size:13px;line-height:1.5;cursor:pointer}
.dsh-cp-check input{margin:3px 0 0;accent-color:var(--dsw-alias-interactive-bg-primary,#4d6bfe)}
.dsh-cp-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dsh-cp-button{box-sizing:border-box;height:32px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.4));border-radius:6px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:13px;font-weight:500;cursor:pointer}
.dsh-cp-button:hover:not(:disabled){border-color:var(--dsw-alias-label-tertiary,rgba(128,128,128,.7))}
.dsh-cp-button:disabled{opacity:.55;cursor:not-allowed}
.dsh-cp-status{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary,inherit)}
.dsh-cp-error{font-size:12px;line-height:1.5;color:var(--dsw-alias-state-error-primary,#e5484d)}
.dsh-cp-number-row{display:flex;gap:12px;flex-wrap:wrap}
.dsh-cp-number{display:flex;flex:1 1 180px;flex-direction:column;gap:4px;min-width:0}
.dsh-cp-number input{box-sizing:border-box;width:100%;height:34px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.4));border-radius:6px;background:var(--dsw-alias-bg-layer-1,#f9f9f9);color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:13px}
.dsh-cp-number input:disabled{opacity:.55;cursor:not-allowed}
.dsh-cp-stats{display:flex;flex-direction:column;gap:7px;box-sizing:border-box;padding:12px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.25));border-radius:8px;background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.04))}
.dsh-cp-stats-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.dsh-cp-stats-title{font-size:13px;font-weight:600;line-height:1.5}
.dsh-cp-stats-line{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary,inherit);font-variant-numeric:tabular-nums}
.dsh-cp-opt-wrap{display:inline-flex;align-items:center;justify-content:center;flex:none;height:28px}
.dsh-cp-opt-button{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:28px;height:28px;padding:0;border:0;border-radius:999px;background:var(--dsw-specific-selector,var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14)));color:var(--dsw-alias-label-primary,inherit);cursor:pointer;font:inherit;line-height:1;transition:background .15s ease,color .15s ease,opacity .15s ease}
.dsh-cp-opt-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-solid,var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.24)))}
.dsh-cp-opt-button:focus-visible{outline:2px solid var(--dsw-alias-border-focus,#4d6bfe);outline-offset:2px}
.dsh-cp-opt-button:disabled{opacity:.45;cursor:not-allowed}
.dsh-cp-opt-button svg{display:block;width:16px;height:16px}
.dsh-cp-opt-spinner{box-sizing:border-box;width:14px;height:14px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:dsh-cp-spin .75s linear infinite}
@keyframes dsh-cp-spin{to{transform:rotate(360deg)}}
.dsh-cp-opt-backdrop{position:fixed;inset:0;z-index:99998;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:20px;background:rgba(0,0,0,.42);color:var(--dsw-alias-label-primary,#171717);font-size:13px;line-height:1.5}
.dsh-cp-opt-dialog{box-sizing:border-box;display:flex;flex-direction:column;gap:12px;width:min(820px,100%);max-height:min(84vh,760px);padding:18px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.35));border-radius:14px;background:var(--dsw-alias-bg-layer-2,#fff);box-shadow:0 20px 70px rgba(0,0,0,.28);color:var(--dsw-alias-label-primary,#171717);outline:none}
.dsh-cp-opt-head{display:flex;flex-direction:column;gap:4px;min-width:0}
.dsh-cp-opt-title{margin:0;font-size:16px;font-weight:600;line-height:1.4}
.dsh-cp-opt-sub{margin:0;color:var(--dsw-alias-label-secondary,inherit);font-size:12px;line-height:1.6}
.dsh-cp-opt-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;min-height:0;flex:1 1 auto;overflow:auto}
.dsh-cp-opt-col{display:flex;flex-direction:column;gap:6px;min-width:0}
.dsh-cp-opt-label{font-size:12px;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-secondary,inherit)}
.dsh-cp-opt-pre{margin:0;box-sizing:border-box;min-height:150px;max-height:330px;overflow:auto;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.35));border-radius:8px;background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.05));color:var(--dsw-alias-label-primary,inherit);white-space:pre-wrap;word-break:break-word;font:inherit;line-height:1.65}
.dsh-cp-opt-pre[data-optimized="true"]{border-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-cp-opt-pre:focus-visible{outline:2px solid var(--dsw-alias-border-focus,#4d6bfe);outline-offset:1px}
.dsh-cp-opt-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.dsh-cp-opt-primary,.dsh-cp-opt-secondary{box-sizing:border-box;height:32px;padding:0 14px;border-radius:8px;font:inherit;font-size:13px;font-weight:500;line-height:1;cursor:pointer}
.dsh-cp-opt-primary{border:1px solid var(--dsw-alias-interactive-bg-primary,#4d6bfe);background:var(--dsw-alias-interactive-bg-primary,#4d6bfe);color:#fff}
.dsh-cp-opt-secondary{border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.4));background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));color:var(--dsw-alias-label-primary,inherit)}
.dsh-cp-opt-primary:focus-visible,.dsh-cp-opt-secondary:focus-visible{outline:2px solid var(--dsw-alias-border-focus,#4d6bfe);outline-offset:2px}
.dsh-cp-opt-primary:hover{filter:brightness(1.06)}
.dsh-cp-opt-secondary:hover{border-color:var(--dsw-alias-label-tertiary,rgba(128,128,128,.7))}
.dsh-cp-opt-toast{position:fixed;left:50%;bottom:30px;z-index:99999;display:flex;align-items:center;gap:10px;box-sizing:border-box;max-width:min(560px,calc(100vw - 32px));padding:10px 12px 10px 14px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.4));border-radius:10px;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,inherit);box-shadow:0 10px 36px rgba(0,0,0,.22);font-size:13px;line-height:1.5;transform:translateX(-50%)}
.dsh-cp-opt-toast-close{flex:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary,inherit);cursor:pointer;font:inherit;padding:2px 4px;border-radius:4px}
.dsh-cp-opt-toast-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14))}
.dsh-cp-opt-toast-close:focus-visible{outline:2px solid var(--dsw-alias-border-focus,#4d6bfe);outline-offset:1px}
@media (max-width:640px){.dsh-cp-opt-backdrop{padding:12px}.dsh-cp-opt-dialog{padding:14px;max-height:88vh}.dsh-cp-opt-grid{grid-template-columns:minmax(0,1fr)}.dsh-cp-opt-pre{min-height:96px;max-height:220px}}
@media (prefers-reduced-motion:reduce){.dsh-cp-opt-spinner{animation-duration:2s}.dsh-cp-opt-button{transition:none}}
`;

    function ensureStyle() {
      if (typeof document === "undefined") return;
      let style = document.getElementById(STYLE_ID);
      if (!style) {
        style = document.createElement("style");
        style.id = STYLE_ID;
        (document.head || document.documentElement).appendChild(style);
      }
      if (style.textContent !== CSS) style.textContent = CSS;
    }

    /** Avoid leaking the host's language when the locale service is unavailable. */
    function makeTranslator(t) {
      const prefersChinese =
        typeof navigator !== "undefined" && /^zh(?:-|$)/i.test(navigator.language || "");
      return (key) => {
        if (typeof t === "function") {
          const value = t(key);
          if (typeof value === "string" && value.length > 0 && value !== key) return value;
        }
        if (!prefersChinese && Object.prototype.hasOwnProperty.call(MESSAGES.en, key)) return MESSAGES.en[key];
        return key;
      };
    }

    function sameGeometry(a, b) {
      if (a === b) return true;
      if (!a || !b) return false;
      return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
    }

    // Batched after a user gesture (Tab / Escape / typing), the dismiss POST is
    // idempotent but React effects can call it twice. Keep one in-flight or
    // completed request per turn and give a failed network call one retry.
    const dismissals = new Map();

    /**
     * Tell the host this turn's suggestion is settled. The local dismissed-turn
     * state already hides it immediately; clearing the host state keeps it gone
     * after a remount, reload, or reconnect.
     */
    function postDismiss(sessionId, turn, outcome = "dismissed") {
      if (!sessionId || typeof turn !== "number") return;
      const normalizedOutcome = outcome === "accepted" ? "accepted" : "dismissed";
      const key = `${sessionId}\u0000${turn}`;
      let entry = dismissals.get(key);
      if (entry && (entry.done || entry.inFlight)) return;
      if (!entry) {
        if (dismissals.size >= 64) {
          for (const [candidate, state] of dismissals) {
            if (state.done || (!state.inFlight && state.timer === null)) dismissals.delete(candidate);
          }
          if (dismissals.size >= 64) dismissals.delete(dismissals.keys().next().value);
        }
        entry = { attempts: 0, done: false, inFlight: false, timer: null };
        dismissals.set(key, entry);
      }
      const send = async () => {
        if (entry.done || entry.inFlight) return;
        entry.inFlight = true;
        entry.timer = null;
        entry.attempts += 1;
        let ok = false;
        try {
          const response = await fetch(DISMISS_ROUTE, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            credentials: "same-origin",
            cache: "no-store",
            keepalive: true,
            body: JSON.stringify({ sessionId, turn, outcome: normalizedOutcome }),
          });
          ok = response.ok;
        } catch {
          ok = false;
        }
        entry.inFlight = false;
        if (ok) {
          entry.done = true;
          return;
        }
        if (entry.attempts < 2) {
          entry.timer = setTimeout(() => {
            entry.timer = null;
            void send();
          }, 800);
        }
      };
      void send();
    }

    /** Keep screen-reader copy grammatical even when the model omits end punctuation. */
    function forSpeech(text) {
      const trimmed = String(text ?? "").trim();
      if (!trimmed) return "";
      if (/[.!?。！？…]$/.test(trimmed)) return trimmed;
      return `${trimmed}${/[\u3400-\u9fff\uf900-\ufaff]/.test(trimmed) ? "。" : "."}`;
    }

    /**
     * DSH's contenteditable editor can leave a newline (or other whitespace)
     * behind after Select All + Backspace. Treat that as an empty composer so
     * a previously shown prediction can return instead of staying hidden.
     */
    function isBlankDraft(draft) {
      return typeof draft !== "string" || draft.replace(/[\s\u200b-\u200d\ufeff]/g, "").length === 0;
    }

    /**
     * Normalize only for comparison: full-width/half-width forms, case,
     * zero-width marks and whitespace runs all compare equal. The ghost still
     * displays the original text, including its original punctuation/spacing.
     */
    function normalizeHistoryText(text) {
      if (typeof text !== "string") return "";
      return text
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[\u200b-\u200d\ufeff]/g, "")
        .replace(/\s+/g, " ")
        .trim();
    }

    // Cache normalized history records so each keystroke does not renormalize
    // the same entries. Each record also maps normalized prefix lengths back
    // to the original text boundary, so an expanded/collapsed normalized form
    // (for example "①" → "1") still yields the correct untouched suffix.
    const historyNormalizationCache = new Map();
    const HISTORY_NORMALIZATION_CACHE_LIMIT = 128;

    function historyRecordFor(item) {
      const cached = historyNormalizationCache.get(item);
      if (cached) return cached;
      let normalized = "";
      const endOffsets = [];
      const normalizedEnds = [];
      let offset = 0;
      for (const character of item) {
        offset += character.length;
        let piece;
        try {
          piece = character.normalize("NFKC").toLowerCase();
        } catch {
          piece = character.toLowerCase();
        }
        piece = piece.replace(/[\u200b-\u200d\ufeff]/g, "");
        for (const unit of piece) {
          if (/\s/u.test(unit)) {
            if (normalized.length === 0 || normalized.endsWith(" ")) continue;
            normalized += " ";
          } else {
            normalized += unit;
          }
          endOffsets.push(offset);
          normalizedEnds.push(normalized.length);
        }
      }
      if (normalized.endsWith(" ")) {
        normalized = normalized.slice(0, -1);
        endOffsets.pop();
        normalizedEnds.pop();
      }
      const record = { normalized, endOffsets, normalizedEnds };
      if (historyNormalizationCache.size >= HISTORY_NORMALIZATION_CACHE_LIMIT) {
        const oldest = historyNormalizationCache.keys().next().value;
        historyNormalizationCache.delete(oldest);
      }
      historyNormalizationCache.set(item, record);
      return record;
    }

    /**
     * Pick the best previous user message that starts with the current draft
     * after comparison normalization. Returns the full original message and
     * the original suffix to draw after the typed text. Recency wins; repeated
     * phrasing and a longer matched remainder break ties. Runs locally on every
     * keystroke (no model call, no latency).
     */
    function pickHistorySuggestion(history, draft) {
      if (!Array.isArray(history) || typeof draft !== "string") return null;
      if (isBlankDraft(draft)) return null;
      const normalizedDraft = normalizeHistoryText(draft);
      if (Array.from(normalizedDraft).length < HISTORY_MIN_CHARS) return null;
      const usable = [];
      const counts = new Map();
      let maxCount = 0;
      for (const item of history) {
        if (typeof item !== "string" || item.length === 0) continue;
        const record = historyRecordFor(item);
        if (!record.normalized) continue;
        usable.push({ item, record });
        const count = (counts.get(record.normalized) || 0) + 1;
        counts.set(record.normalized, count);
        if (count > maxCount) maxCount = count;
      }
      let best = null;
      let bestScore = -Infinity;
      const draftHasTrailingWhitespace = /\s$/.test(draft);
      for (let index = 0; index < usable.length; index += 1) {
        const { item, record } = usable[index];
        if (record.normalized.length <= normalizedDraft.length) continue;
        if (!record.normalized.startsWith(normalizedDraft)) continue;
        const boundaryIndex = record.normalizedEnds.indexOf(normalizedDraft.length);
        if (boundaryIndex < 0) continue;
        let suffixStart = record.endOffsets[boundaryIndex];
        // The user may already have typed trailing spaces that normalization
        // intentionally ignores. Consume them in the source too, otherwise the
        // overlay would paint a duplicate space after the draft.
        if (draftHasTrailingWhitespace) {
          while (suffixStart < item.length && /\s/.test(item[suffixStart])) suffixStart += 1;
        }
        const suffix = item.slice(suffixStart);
        if (!suffix) continue;
        const suffixLength = suffix.length;
        const recency = (index + 1) / usable.length;
        const localFrequency = (counts.get(record.normalized) || 1) / maxCount;
        const suffixScore =
          Math.min(suffixLength, HISTORY_SUFFIX_WEIGHT_CAP) / HISTORY_SUFFIX_WEIGHT_CAP;
        const score = recency + 0.45 * localFrequency + 0.1 * suffixScore;
        if (score > bestScore) {
          bestScore = score;
          best = { text: item, suffix };
        }
      }
      return best;
    }

    let wordSegmenter;
    try {
      const Segmenter = typeof Intl !== "undefined" ? Intl.Segmenter : undefined;
      wordSegmenter =
        typeof Segmenter === "function"
          ? new Segmenter("zh", { granularity: "word" })
          : undefined;
    } catch {
      wordSegmenter = undefined;
    }

    function charClassOf(character) {
      if (/\s/.test(character)) return "space";
      if (/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(character)) return "cjk";
      if (/[\w]/.test(character)) return "word";
      return "punct";
    }

    function nextAcceptChunkFallback(text) {
      if (text === "") return "";
      let index = 0;
      while (index < text.length && charClassOf(text[index]) === "space") index += 1;
      if (index < text.length) {
        const kind = charClassOf(text[index]);
        let run = 0;
        while (index < text.length && charClassOf(text[index]) === kind) {
          index += 1;
          run += 1;
          if (kind === "cjk" && run >= 2) break;
        }
        while (index < text.length && charClassOf(text[index]) === "space") index += 1;
      }
      return text.slice(0, Math.max(index, 1));
    }

    /**
     * Next word-sized chunk for ArrowRight acceptance. Intl.Segmenter gives
     * proper Chinese word boundaries; the fallback keeps CJK runs short and
     * attaches trailing spaces to the word before them. Stateless: each press
     * derives the chunk from the current ghost suffix, so mid-suggestion edits
     * can never desynchronise the draft.
     */
    function nextAcceptChunk(text) {
      if (text === "") return "";
      if (wordSegmenter === undefined) return nextAcceptChunkFallback(text);
      try {
        const parts = [...wordSegmenter.segment(text)];
        let firstWord = 0;
        while (firstWord < parts.length && !parts[firstWord].isWordLike) firstWord += 1;
        if (firstWord >= parts.length) return text;
        let end = firstWord + 1;
        while (end < parts.length && !parts[end].isWordLike) end += 1;
        return parts.slice(0, end).map((part) => part.segment).join("");
      } catch {
        return nextAcceptChunkFallback(text);
      }
    }

    /**
     * Place an in-draft completion directly after the text already in the
     * editor. The editor keeps rendering the typed prefix itself; only the
     * suffix is drawn here, in the remaining width of the last line. Anchoring
     * to the end of the content (instead of the caret) keeps the ghost stable
     * while the user moves the caret through the draft.
     */
    function measureCaretOverlay(host) {
      if (!host) return null;
      const card = host.closest("[data-composer-card]");
      if (!card) return null;
      const anchor = host.closest("[data-composer-overlay]") || card;
      const anchorRect = anchor.getBoundingClientRect();
      const editor = card.querySelector("[data-composer-input]");
      if (!editor) return null;
      const editorRect = editor.getBoundingClientRect();
      if (editorRect.width <= 0 || editorRect.height <= 0) return null;

      let rect = null;
      try {
        // A collapsed range at the end of a contenteditable often returns an
        // empty rect (or none at all) in Chromium. Measure the last visible
        // character instead and use its right edge as the insertion point.
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        let lastText = null;
        let node = walker.nextNode();
        while (node) {
          if (node.nodeValue && node.nodeValue.length > 0) lastText = node;
          node = walker.nextNode();
        }
        if (lastText) {
          const range = document.createRange();
          const end = lastText.nodeValue.length;
          range.setStart(lastText, end - 1);
          range.setEnd(lastText, end);
          const rects = range.getClientRects();
          for (let index = rects.length - 1; index >= 0; index -= 1) {
            if (rects[index] && rects[index].height > 0) {
              rect = rects[index];
              break;
            }
          }
        }
        if (!rect || rect.height <= 0) {
          const range = document.createRange();
          range.selectNodeContents(editor);
          range.collapse(false);
          const collapsed = range.getBoundingClientRect();
          if (collapsed && collapsed.height > 0) rect = collapsed;
        }
      } catch {
        rect = null;
      }
      if (!rect || rect.height <= 0) return null;
      const computed = window.getComputedStyle(editor);
      const paddingRight = Number.parseFloat(computed.paddingRight) || 0;
      const width = Math.max(0, editorRect.right - paddingRight - rect.right);
      if (width <= 0) return null;
      const lineHeight = Number.parseFloat(computed.lineHeight) || 24;
      const height = rect.height > 0 ? rect.height : lineHeight;
      const round = (value) => Math.round(value * 100) / 100;
      return {
        left: round(rect.right - anchorRect.left),
        top: round(rect.top - anchorRect.top),
        width: round(width),
        height: round(height),
      };
    }

    /**
     * ArrowRight and Tab accept a completion only while the caret is at the
     * end of the draft. Elsewhere those keys keep their native caret and focus
     * behaviour; filling the whole message would otherwise overwrite the
     * position the user deliberately moved to.
     */
    function caretAtEditorEnd(editor) {
      if (!editor) return false;
      try {
        const selection = window.getSelection ? window.getSelection() : null;
        if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return false;
        if (!editor.contains(selection.anchorNode)) return false;
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.setStart(selection.anchorNode, selection.anchorOffset);
        return range.toString().length === 0;
      } catch {
        return false;
      }
    }

    /**
     * Measure the built-in placeholder so the suggestion lands on exactly the
     * same text origin (font size, hero/docked layout, sidebar width, and
     * zoom are all handled by the browser's own layout).
     */
    function measureOverlay(host) {
      if (!host) return null;
      const card = host.closest("[data-composer-card]");
      if (!card) return null;
      const anchor = host.closest("[data-composer-overlay]") || card;
      const anchorRect = anchor.getBoundingClientRect();
      const placeholder = card.querySelector("[data-composer-placeholder]");
      const editor = card.querySelector("[data-composer-input]");
      let rect = placeholder ? placeholder.getBoundingClientRect() : null;
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        if (!editor) return null;
        const editorRect = editor.getBoundingClientRect();
        if (editorRect.width <= 0 || editorRect.height <= 0) return null;
        const computed = window.getComputedStyle(editor);
        const paddingLeft = Number.parseFloat(computed.paddingLeft) || 0;
        const paddingRight = Number.parseFloat(computed.paddingRight) || 0;
        const paddingTop = Number.parseFloat(computed.paddingTop) || 0;
        const lineHeight = Number.parseFloat(computed.lineHeight) || 24;
        rect = {
          left: editorRect.left + paddingLeft,
          top: editorRect.top + paddingTop,
          width: Math.max(0, editorRect.width - paddingLeft - paddingRight),
          height: lineHeight,
        };
      }
      if (rect.width <= 0 || rect.height <= 0) return null;
      const round = (value) => Math.round(value * 100) / 100;
      return {
        left: round(rect.left - anchorRect.left),
        top: round(rect.top - anchorRect.top),
        width: round(rect.width),
        height: round(rect.height),
      };
    }

    /** The focused editor in the same card as this overlay, if any. */
    function editorContext(host, event) {
      if (!host) return null;
      const card = host.closest("[data-composer-card]");
      if (!card) return null;
      const editor = card.querySelector("[data-composer-input]");
      if (!editor) return null;
      const active = document.activeElement;
      const focused = active === editor || editor.contains(active);
      if (!focused) return null;
      if (event && event.target !== editor && !editor.contains(event.target)) return null;
      if (editor.getAttribute("contenteditable") === "false") return null;
      if (editor.getAttribute("aria-disabled") === "true") return null;
      return { card, editor };
    }

    function ComposerPrediction(props) {
      ensureStyle();
      const t = makeTranslator(props.t);
      const sessionId = typeof props.sessionId === "string" ? props.sessionId : "";
      const inputActions = props.inputActions;
      const useInput = props.useInput;
      const draft = typeof useInput === "function" ? useInput((state) => state?.draft ?? "") : "";
      const phase = typeof useInput === "function" ? useInput((state) => state?.phase ?? "inert") : "inert";
      const [composing, setComposing] = useState(false);

      const hostRef = useRef({});
      const rootRef = useRef(null);
      const stateRef = useRef({
        visible: false,
        kind: "llm",
        accept: "",
        ghost: "",
        draft: "",
        turn: null,
        sessionId: "",
        phase: "inert",
        status: "idle",
      });
      const actionsRef = useRef(inputActions);
      actionsRef.current = inputActions;

      const [remote, setRemote] = useState({
        sid: null,
        status: "idle",
        suggestion: null,
        turn: null,
        inline: null,
      });
      const [historyState, setHistoryState] = useState({ sid: null, enabled: false, items: [] });
      const [dismissedTurn, setDismissedTurn] = useState(null);
      const [historyDismissedDraft, setHistoryDismissedDraft] = useState(null);
      const [inlineState, setInlineState] = useState({ sid: null, draft: "", text: "" });
      const [inlineDismissedDraft, setInlineDismissedDraft] = useState(null);
      const [geometry, setGeometry] = useState(null);
      const expandedScrollRef = useRef(null);
      const [styleReady, setStyleReady] = useState(false);
      const sessionIdRef = useRef(sessionId);
      sessionIdRef.current = sessionId;
      const inlineStateRef = useRef({ sid: null, draft: "", text: "" });
      const inlineAttemptedRef = useRef("");
      const updateInline = (next) => {
        inlineStateRef.current = next;
        setInlineState(next);
      };

      // The style tag is shared by every session; ensure it exists before the
      // first ghost can paint.
      useEffect(() => {
        ensureStyle();
        setStyleReady(true);
      }, []);

      // A new session starts with a clean slate. remote.sid makes an old
      // session's last snapshot invisible during the one render before this runs.
      useEffect(() => {
        setRemote({ sid: null, status: "idle", suggestion: null, turn: null, inline: null });
        setHistoryState({ sid: null, enabled: false, items: [] });
        setDismissedTurn(null);
        setHistoryDismissedDraft(null);
        setInlineDismissedDraft(null);
        inlineAttemptedRef.current = "";
        updateInline({ sid: null, draft: "", text: "" });
        setGeometry(null);
        if (!sessionId) return undefined;

        const controller = new AbortController();
        const signal = controller.signal;
        const received = (message) => {
          if (signal.aborted || sessionIdRef.current !== sessionId) return;
          if (message && message.type === "history") {
            if (typeof message.sessionId === "string" && message.sessionId !== sessionId) return;
            setHistoryState({
              sid: sessionId,
              enabled: message.enabled !== false,
              items: Array.isArray(message.items)
                ? message.items.filter((item) => typeof item === "string" && item.length > 0)
                : [],
            });
            return;
          }
          if (!message || message.type !== "state") return;
          const turn = typeof message.turn === "number" ? message.turn : null;
          const inlineInfo =
            message.inline && typeof message.inline === "object"
              ? {
                  enabled: message.inline.enabled === true,
                  delayMs: Number.isFinite(message.inline.delayMs) ? message.inline.delayMs : 700,
                  minChars: Number.isFinite(message.inline.minChars)
                    ? message.inline.minChars
                    : 4,
                }
              : null;
          if (
            message.status === "ready" &&
            typeof message.suggestion === "string" &&
            message.suggestion.trim().length > 0
          ) {
            setRemote({
              sid: sessionId,
              status: "ready",
              suggestion: message.suggestion,
              turn,
              inline: inlineInfo,
            });
            return;
          }
          setRemote({
            sid: sessionId,
            status: message.status === "pending" ? "pending" : "idle",
            suggestion: null,
            turn,
            inline: inlineInfo,
          });
        };
        const wait = (ms) => new Promise((resolve) => {
          const timer = setTimeout(resolve, ms);
          const onAbort = () => {
            clearTimeout(timer);
            resolve();
          };
          signal.addEventListener("abort", onAbort, { once: true });
        });

        let retry = 0;
        const connect = async () => {
          while (!signal.aborted && sessionIdRef.current === sessionId) {
            try {
              const response = await fetch(`${ROUTE}?sessionId=${encodeURIComponent(sessionId)}`, {
                method: "GET",
                headers: { accept: "application/x-ndjson" },
                credentials: "same-origin",
                cache: "no-store",
                signal,
              });
              if (response.ok && response.body) {
                retry = 0;
                const reader = response.body.getReader();
                const decoder = new TextDecoder();
                let buffer = "";
                while (!signal.aborted) {
                  const chunk = await reader.read();
                  if (chunk.done) break;
                  buffer += decoder.decode(chunk.value, { stream: true });
                  let newline = buffer.indexOf("\n");
                  while (newline >= 0) {
                    const line = buffer.slice(0, newline).trim();
                    buffer = buffer.slice(newline + 1);
                    if (line) {
                      try {
                        received(JSON.parse(line));
                      } catch {
                        // Ignore a malformed line; a later state snapshot wins.
                      }
                    }
                    newline = buffer.indexOf("\n");
                  }
                }
                if (buffer.trim()) {
                  try {
                    received(JSON.parse(buffer.trim()));
                  } catch {
                    // Ignore a truncated final line.
                  }
                }
              }
            } catch (error) {
              if (signal.aborted) return;
            }
            if (signal.aborted || sessionIdRef.current !== sessionId) return;
            const delay = RECONNECT_STEPS[Math.min(retry, RECONNECT_STEPS.length - 1)];
            retry += 1;
            await wait(delay);
          }
        };

        // fetch and wait both observe `signal`, so no listener bookkeeping is needed.
        void connect();
        return () => {
          controller.abort();
        };
      }, [sessionId]);

      // A suggestion belongs to the turn that just completed. Submitting the
      // draft settles that turn's suggestion for good. Merely editing the
      // draft must NOT dismiss it: if the user erases what they typed, the
      // same prediction should become visible again. Attachments deliberately
      // do not dismiss it either; a suggestion can still be useful for the
      // attached work.
      useEffect(() => {
        if (remote.sid !== sessionId || remote.turn === null || remote.turn === undefined) return;
        if (phase !== "plain" && phase !== "inert") {
          const turn = remote.turn;
          setDismissedTurn((previous) => (previous === turn ? previous : turn));
          postDismiss(sessionId, turn, "dismissed");
        }
      }, [phase, remote.sid, remote.turn, sessionId]);

      const ready = remote.sid === sessionId && remote.status === "ready" && typeof remote.suggestion === "string";
      const blankDraft = isBlankDraft(draft);
      const inlineSettings =
        remote.sid === sessionId && remote.inline && remote.inline.enabled === true
          ? remote.inline
          : null;
      const inlineReady = Boolean(
        inlineSettings &&
        styleReady &&
        inlineState.sid === sessionId &&
        inlineState.draft === draft &&
        typeof inlineState.text === "string" &&
        inlineState.text.length > 0 &&
        !blankDraft &&
        phase === "plain" &&
        !composing &&
        inlineDismissedDraft !== draft,
      );
      const llmVisible = Boolean(
        styleReady &&
        ready &&
        blankDraft &&
        phase === "plain" &&
        !composing &&
        dismissedTurn !== remote.turn,
      );
      const historyCandidate =
        styleReady &&
        !inlineReady &&
        historyState.sid === sessionId &&
        historyState.enabled &&
        phase === "plain" &&
        !composing &&
        !blankDraft &&
        draft !== historyDismissedDraft
          ? pickHistorySuggestion(historyState.items, draft)
          : null;
      const historyVisible = Boolean(historyCandidate && historyCandidate.suffix);
      const ghostKind = inlineReady ? "inline" : historyVisible ? "history" : "llm";
      const visible = inlineReady || historyVisible || llmVisible;
      const ghostText = inlineReady
        ? inlineState.text
        : historyVisible
          ? historyCandidate.suffix
          : llmVisible
            ? remote.suggestion
            : "";
      const acceptText = inlineReady
        ? draft + inlineState.text
        : historyVisible
          ? historyCandidate.text
          : llmVisible
            ? remote.suggestion
            : "";
      const inlineChars = Array.from(typeof draft === "string" ? draft.trim() : "").length;
      const inlineEligible = Boolean(
        inlineSettings &&
        styleReady &&
        !inlineReady &&
        !blankDraft &&
        phase === "plain" &&
        !composing &&
        inlineChars >= inlineSettings.minChars &&
        draft.length <= INLINE_MAX_DRAFT_CHARS &&
        inlineDismissedDraft !== draft &&
        inlineAttemptedRef.current !== `${sessionId}\u0000${draft}` &&
        !historyVisible,
      );
      const shown = Boolean(visible && geometry);
      stateRef.current = {
        visible: shown,
        kind: ghostKind,
        accept: shown ? acceptText : "",
        ghost: shown ? ghostText : "",
        draft,
        turn: remote.turn,
        sessionId,
        phase,
        status: remote.status,
      };

      // A continuation belongs to one exact draft. If that draft changes,
      // forget it immediately so returning to an earlier prefix can never
      // resurrect an old suffix. Returning to an empty composer also clears
      // the "already tried" latch, so a fresh draft can be tried again.
      useEffect(() => {
        const current = inlineStateRef.current;
        if (current.sid === sessionId && current.draft !== draft) {
          updateInline({ sid: sessionId, draft, text: "" });
        }
        if (isBlankDraft(draft)) inlineAttemptedRef.current = "";
      }, [draft, sessionId]);

      // Once history has nothing to offer and the user pauses, ask the host
      // for a short continuation. Local guards make a fast typist skip the
      // model entirely: only one request is in flight, and only for a stable,
      // unchanged draft with the caret still at the end.
      useEffect(() => {
        if (!inlineEligible) return undefined;
        const root = rootRef.current;
        const context = editorContext(root, null);
        if (!context || !caretAtEditorEnd(context.editor)) return undefined;
        const delayMs = Math.max(300, Math.min(2_000, Number(inlineSettings.delayMs) || 700));
        const attemptKey = `${sessionId}\u0000${draft}`;
        const controller = new AbortController();
        const timer = setTimeout(() => {
          if (controller.signal.aborted) return;
          const live = editorContext(rootRef.current, null);
          if (!live || !caretAtEditorEnd(live.editor)) return;
          inlineAttemptedRef.current = attemptKey;
          void (async () => {
            try {
              const response = await fetch(CONTINUE_ROUTE, {
                method: "POST",
                headers: { "content-type": "application/json", accept: "application/json" },
                credentials: "same-origin",
                cache: "no-store",
                signal: controller.signal,
                body: JSON.stringify({ sessionId, draft }),
              });
              const data = await response.json().catch(() => null);
              if (controller.signal.aborted || sessionIdRef.current !== sessionId) return;
              const continuation =
                response.ok && data && data.ok === true && typeof data.continuation === "string"
                  ? data.continuation
                  : "";
              updateInline({ sid: sessionId, draft, text: continuation });
            } catch {
              if (controller.signal.aborted) return;
              updateInline({ sid: sessionId, draft, text: "" });
            }
          })();
        }, delayMs);
        return () => {
          clearTimeout(timer);
          controller.abort();
        };
      }, [inlineEligible, inlineSettings?.delayMs, inlineSettings?.minChars, sessionId, draft]);

      // Position against the real placeholder (falling back to the editor's
      // text box), then hide the native placeholder with the card attribute.
      // Everything is done in a layout effect so no frame flashes both texts.
      useLayoutEffect(() => {
        const host = rootRef.current;
        if (!host) return undefined;
        const card = host.closest("[data-composer-card]");
        if (!visible) {
          if (card) card.removeAttribute(CARD_ATTR);
          setGeometry(null);
          return undefined;
        }
        if (!card) return undefined;
        const editor = card.querySelector("[data-composer-input]");
        if ((ghostKind === "history" || ghostKind === "inline") && editor) {
          // Inline completions must sit on exactly the same baseline as the
          // text the user typed. Copy the editor's resolved typography once
          // per mode/geometry change; the LLM placeholder path keeps the
          // inherited styles it was originally measured with.
          const computed = window.getComputedStyle(editor);
          for (const property of EDITOR_FONT_PROPERTIES) {
            host.style[property] = computed[property];
          }
        } else {
          for (const property of EDITOR_FONT_PROPERTIES) host.style[property] = "";
        }
        const sync = () => {
          const next =
            ghostKind === "history" || ghostKind === "inline"
              ? measureCaretOverlay(host)
              : measureOverlay(host);
          setGeometry((previous) => (sameGeometry(previous, next) ? previous : next));
        };
        sync();
        if (card) card.setAttribute(CARD_ATTR, "visible");
        const observer = typeof ResizeObserver === "function" ? new ResizeObserver(sync) : null;
        if (observer) {
          observer.observe(card);
          if (editor) observer.observe(editor);
          const placeholder = card.querySelector("[data-composer-placeholder]");
          if (placeholder) observer.observe(placeholder);
        }
        window.addEventListener("resize", sync);
        const fonts = document.fonts && document.fonts.ready;
        if (fonts && typeof fonts.then === "function") fonts.then(sync).catch(() => {});
        return () => {
          observer?.disconnect();
          window.removeEventListener("resize", sync);
          if (card) card.removeAttribute(CARD_ATTR);
        };
      }, [
        visible,
        ghostKind,
        sessionId,
        remote.suggestion,
        remote.turn,
        draft,
        historyCandidate,
        phase,
        composing,
      ]);

      // A long model prediction may wrap over several lines. The ghost layer
      // is absolutely positioned above the composer, so its height alone does
      // not grow the surrounding card. Reserve exactly the extra height the
      // wrapped text needs on the real input scroller, then restore the
      // scroller's own sizing as soon as the prediction changes or goes away.
      useLayoutEffect(() => {
        const previous = expandedScrollRef.current;
        if (previous) {
          previous.element.style.minHeight = previous.previous;
          expandedScrollRef.current = null;
        }
        if (!shown || ghostKind !== "llm") return undefined;
        const host = rootRef.current;
        const card = host && host.closest("[data-composer-card]");
        const scroll = card && card.querySelector("[data-input-scroll]");
        if (!host || !scroll) return undefined;
        const scrollRect = scroll.getBoundingClientRect();
        const hostRect = host.getBoundingClientRect();
        if (scrollRect.height <= 0 || hostRect.height <= 0) return undefined;
        const needed = Math.ceil(hostRect.bottom - scrollRect.top + 8);
        if (needed <= scrollRect.height + 0.5) return undefined;
        expandedScrollRef.current = { element: scroll, previous: scroll.style.minHeight };
        scroll.style.minHeight = `${needed}px`;
        return () => {
          const expanded = expandedScrollRef.current;
          if (expanded && expanded.element === scroll) {
            expanded.element.style.minHeight = expanded.previous;
            expandedScrollRef.current = null;
          }
        };
      }, [shown, ghostKind, geometry, ghostText]);

      // Tab is the only key that accepts. The capture-phase listener must run
      // before composer/editor shortcuts, and only when this overlay is both
      // ready and focused; otherwise Tab is left completely untouched.
      useEffect(() => {
        let composing = false;
        let compositionEndTimer = null;

        const onCompositionStart = (event) => {
          const target = event.target;
          const host = rootRef.current;
          const card = host && host.closest("[data-composer-card]");
          if (!card || !(target instanceof Node) || !card.contains(target)) return;
          composing = true;
          setComposing(true);
          const current = stateRef.current;
          // Hide the preview while the IME owns the text. This is a transient
          // guard only: cancelling or erasing the composition must not settle
          // the turn's suggestion for good.
          if (current.visible) current.visible = false;
        };
        const onCompositionEnd = (event) => {
          const target = event.target;
          const host = rootRef.current;
          const card = host && host.closest("[data-composer-card]");
          if (!card || !(target instanceof Node) || !card.contains(target)) {
            // A composition can end after focus moved to another element. It
            // must still release the guard, or every later Tab would look
            // like it was pressed mid-composition.
            if (compositionEndTimer !== null) {
              clearTimeout(compositionEndTimer);
              compositionEndTimer = null;
            }
            composing = false;
            setComposing(false);
            return;
          }
          if (compositionEndTimer !== null) clearTimeout(compositionEndTimer);
          // Safari can deliver the final keydown before compositionend; let
          // the composition settle first.
          compositionEndTimer = setTimeout(() => {
            compositionEndTimer = null;
            composing = false;
            setComposing(false);
          }, 0);
        };

        const onKeyDown = (event) => {
          const current = stateRef.current;
          const key = typeof event.key === "string" ? event.key : "";
          if (key === "Escape" && current.visible) {
            if (!editorContext(rootRef.current, event)) return;
            current.visible = false;
            if (current.kind === "history" || current.kind === "inline") {
              setHistoryDismissedDraft(current.draft);
              setInlineDismissedDraft(current.draft);
              if (current.kind === "inline") {
                updateInline({ sid: current.sessionId, draft: current.draft, text: "" });
              }
            }
            if (current.turn !== null && current.turn !== undefined) {
              setDismissedTurn(current.turn);
              postDismiss(current.sessionId, current.turn, "dismissed");
            }
            return;
          }

          // Alt+G asks for a different prediction after the turn. It is
          // intentionally still available when the preview is hidden (after
          // Escape or a failed/empty prediction), as long as the composer is
          // empty and the previous request has settled.
          if (
            !event.defaultPrevented &&
            !event.repeat &&
            event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey &&
            !event.isComposing &&
            event.keyCode !== 229 &&
            !composing &&
            (key.toLowerCase() === "g" || event.code === "KeyG")
          ) {
            const context = editorContext(rootRef.current, event);
            if (!context || !isBlankDraft(current.draft) || current.phase !== "plain") return;
            if (current.status === "pending") return;
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            setDismissedTurn(null);
            void (async () => {
              try {
                const response = await fetch(REGENERATE_ROUTE, {
                  method: "POST",
                  headers: { "content-type": "application/json", accept: "application/json" },
                  credentials: "same-origin",
                  cache: "no-store",
                  body: JSON.stringify({ sessionId: current.sessionId }),
                });
                if (!response.ok) {
                  const data = await response.json().catch(() => null);
                  if (typeof console !== "undefined" && typeof console.warn === "function") {
                    console.warn(
                      "[dsh-composer-ghost-text] could not regenerate a suggestion:",
                      data?.error || response.status,
                    );
                  }
                }
              } catch (error) {
                if (typeof console !== "undefined" && typeof console.warn === "function") {
                  console.warn(
                    "[dsh-composer-ghost-text] could not regenerate a suggestion:",
                    error,
                  );
                }
              }
            })();
            return;
          }

          if (!current.visible) return;
          if (
            event.defaultPrevented ||
            event.repeat ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            event.isComposing ||
            event.keyCode === 229 ||
            composing
          ) {
            return;
          }

          if (key === "Tab") {
            const context = editorContext(rootRef.current, event);
            if (!context) return;
            if (
              (current.kind === "history" || current.kind === "inline") &&
              !caretAtEditorEnd(context.editor)
            ) {
              return;
            }
            const text = current.accept;
            if (typeof text !== "string" || text.length === 0) return;
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            current.visible = false;
            setHistoryDismissedDraft(text);
            setInlineDismissedDraft(text);
            inlineAttemptedRef.current = `${current.sessionId}\u0000${text}`;
            if (current.kind === "inline") {
              updateInline({ sid: current.sessionId, draft: text, text: "" });
            }
            // Accepting a suggestion settles this turn: clearing the filled
            // draft later must not bring the accepted suggestion back.
            if (current.turn !== null && current.turn !== undefined) {
              setDismissedTurn(current.turn);
              // Only accepting the model's own suggestion counts as an
              // "accepted" prediction; filling a local history completion
              // clears the pending model suggestion as a dismissal.
              postDismiss(
                current.sessionId,
                current.turn,
                current.kind === "history" || current.kind === "inline"
                  ? "dismissed"
                  : "accepted",
              );
            }
            try {
              actionsRef.current?.setDraft?.(text);
            } catch (error) {
              if (typeof console !== "undefined" && typeof console.warn === "function") {
                console.warn("[dsh-composer-ghost-text] could not fill the suggestion:", error);
              }
            }
            return;
          }

          // In-draft history completions can be eaten word by word with
          // ArrowRight. Inline continuations use the same key. Empty-draft
          // LLM predictions keep ArrowRight's native caret behaviour.
          if (key === "ArrowRight" && (current.kind === "history" || current.kind === "inline")) {
            const context = editorContext(rootRef.current, event);
            if (!context || !caretAtEditorEnd(context.editor)) return;
            const base = typeof current.draft === "string" ? current.draft : "";
            const target = current.accept;
            const rest = typeof current.ghost === "string" ? current.ghost : "";
            if (typeof target !== "string" || target.length <= base.length || rest.length === 0) {
              return;
            }
            const chunk = nextAcceptChunk(rest);
            if (!chunk) return;
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const nextDraft = base + chunk;
            const remaining = rest.slice(chunk.length);
            // Keep the ref truthful until React re-renders with the new draft;
            // a second fast keypress must not advance from the stale prefix.
            current.draft = nextDraft;
            current.accept = target;
            current.ghost = remaining;
            current.visible = Boolean(remaining && nextDraft !== target);
            if (current.kind === "inline") {
              setHistoryDismissedDraft(nextDraft);
              if (remaining) {
                updateInline({ sid: current.sessionId, draft: nextDraft, text: remaining });
              } else {
                updateInline({ sid: current.sessionId, draft: nextDraft, text: "" });
                setInlineDismissedDraft(nextDraft);
                inlineAttemptedRef.current = `${current.sessionId}\u0000${nextDraft}`;
              }
            }
            try {
              actionsRef.current?.setDraft?.(nextDraft);
            } catch (error) {
              if (typeof console !== "undefined" && typeof console.warn === "function") {
                console.warn("[dsh-composer-ghost-text] could not fill the next word:", error);
              }
            }
            return;
          }
        };

        document.addEventListener("compositionstart", onCompositionStart, true);
        document.addEventListener("compositionend", onCompositionEnd, true);
        window.addEventListener("keydown", onKeyDown, true);
        return () => {
          document.removeEventListener("compositionstart", onCompositionStart, true);
          document.removeEventListener("compositionend", onCompositionEnd, true);
          window.removeEventListener("keydown", onKeyDown, true);
          if (compositionEndTimer !== null) clearTimeout(compositionEndTimer);
        };
      }, []);

      const hostStyle = shown
        ? {
            left: `${geometry.left}px`,
            top: `${geometry.top}px`,
            width: `${geometry.width}px`,
            ...(ghostKind === "llm" ? {} : { height: `${geometry.height}px` }),
          }
        : { display: "none" };

      let screenReaderText = "";
      if (shown) {
        const template = t(
          ghostKind === "history" || ghostKind === "inline"
            ? "输入补全：{text} 按 Tab 填入整句，按右方向键逐词填入，或继续输入忽略。"
            : "建议的下一条消息：{text} 按 Tab 填入，或继续输入忽略。",
        );
        // A function replacement keeps `$&`, `$'` and similar sequences in a
        // prediction literal instead of letting String.replace expand them.
        screenReaderText = template.replace("{text}", () => forSpeech(acceptText));
      }

      return h(
        "div",
        {
          ref: rootRef,
          className: "dsh-cp-host",
          "data-visible": shown ? "true" : "false",
          "data-ghost-kind": ghostKind,
          "data-session-id": sessionId,
          style: hostStyle,
        },
        shown
          ? [
              h(
                "div",
                { key: "ghost", className: "dsh-cp-ghost", "aria-hidden": "true" },
                h("span", { className: "dsh-cp-text" }, ghostText),
                h(
                  "span",
                  { className: "dsh-cp-hint" },
                  h("kbd", null, "Tab"),
                  h("span", { className: "dsh-cp-hint-label" }, t("填入")),
                  ghostKind === "history" || ghostKind === "inline"
                    ? [
                        h("kbd", { key: "word-key" }, "→"),
                        h("span", { key: "word-label", className: "dsh-cp-hint-label" }, t("逐词")),
                      ]
                    : [
                        h("kbd", { key: "regen-key" }, "Alt G"),
                        h(
                          "span",
                          { key: "regen-label", className: "dsh-cp-hint-label" },
                          t("重猜"),
                        ),
                      ],
                ),
              ),
              h(
                "span",
                {
                  key: "sr",
                  className: "dsh-cp-sr",
                  role: "status",
                  "aria-live": "polite",
                  "aria-atomic": "true",
                },
                screenReaderText,
              ),
            ]
          : null,
      );
    }

    const CONTEXT_PRESETS = {
      standard: { contextMessages: 14, contextChars: 12_000 },
      expanded: { contextMessages: 30, contextChars: 30_000 },
    };

    function contextPresetFor(settings) {
      for (const [name, preset] of Object.entries(CONTEXT_PRESETS)) {
        if (
          settings.contextMessages === preset.contextMessages &&
          settings.contextChars === preset.contextChars
        ) {
          return name;
        }
      }
      return "custom";
    }

    function predictionOptionValue(provider, model) {
      return provider && model ? `${provider}\u0000${model}` : "";
    }

    function fillTemplate(template, values) {
      let text = String(template);
      for (const [key, value] of Object.entries(values)) {
        text = text.split(`{${key}}`).join(String(value));
      }
      return text;
    }

    function statisticalNumber(value) {
      const number = Number(value);
      return Number.isFinite(number) && number > 0 ? Math.round(number).toLocaleString("en-US") : "0";
    }

    function SettingsSection(props) {
      ensureStyle();
      const t = makeTranslator(props.t);
      const [loading, setLoading] = useState(true);
      const [saving, setSaving] = useState(false);
      const [refreshingStats, setRefreshingStats] = useState(false);
      const [resettingStats, setResettingStats] = useState(false);
      const [options, setOptions] = useState([]);
      const [loadFailed, setLoadFailed] = useState(false);
      const [catalogWarning, setCatalogWarning] = useState(0);
      const [reloadKey, setReloadKey] = useState(0);
      const [settings, setSettings] = useState({
        enabled: true,
        llmEnabled: true,
        provider: "",
        model: "",
        reasoningEffort: "auto",
        contextMessages: 14,
        contextChars: 12_000,
        semanticCompression: true,
        predictionPreference: "",
        toolSummaryEnabled: true,
        historyCrossSession: false,
        inlineEnabled: false,
        inlineDelayMs: 700,
        inlineMinChars: 4,
      });
      const [stats, setStats] = useState(null);
      const [notice, setNotice] = useState("");
      const [error, setError] = useState("");

      useEffect(() => {
        let active = true;
        const controller = new AbortController();
        setLoading(true);
        (async () => {
          try {
            const response = await fetch(SETTINGS_ROUTE, {
              credentials: "same-origin",
              cache: "no-store",
              signal: controller.signal,
            });
            const data = await response.json().catch(() => null);
            if (!response.ok || !data?.ok) throw new Error(`settings request failed (${response.status})`);
            if (!active) return;
            setOptions(Array.isArray(data.options) ? data.options : []);
            setCatalogWarning(Number.isFinite(data.catalogWarning) ? data.catalogWarning : 0);
            const next = data.settings || {};
            setStats(data.stats && typeof data.stats === "object" ? data.stats : null);
            setSettings({
              enabled: next.enabled !== false,
              llmEnabled: next.llmEnabled !== false,
              provider: typeof next.provider === "string" ? next.provider : "",
              model: typeof next.model === "string" ? next.model : "",
              reasoningEffort:
                typeof next.reasoningEffort === "string" ? next.reasoningEffort : "auto",
              contextMessages: Number.isFinite(next.contextMessages) ? next.contextMessages : 14,
              contextChars: Number.isFinite(next.contextChars) ? next.contextChars : 12_000,
              semanticCompression: next.semanticCompression !== false,
              predictionPreference:
                typeof next.predictionPreference === "string" ? next.predictionPreference : "",
              toolSummaryEnabled: next.toolSummaryEnabled !== false,
              historyCrossSession: next.historyCrossSession === true,
              inlineEnabled: next.inlineEnabled === true,
              inlineDelayMs: Number.isFinite(next.inlineDelayMs) ? next.inlineDelayMs : 700,
              inlineMinChars: Number.isFinite(next.inlineMinChars) ? next.inlineMinChars : 4,
            });
            setLoadFailed(false);
            setError("");
            setLoading(false);
          } catch (loadError) {
            if (!active || loadError?.name === "AbortError") return;
            setLoadFailed(true);
            setError(t("加载设置失败，请重试。"));
            setLoading(false);
          }
        })();
        return () => {
          active = false;
          controller.abort();
        };
      }, [reloadKey]);

      const selectedValue = predictionOptionValue(settings.provider, settings.model);
      const selectedOption =
        options.find(
          (option) => option.provider === settings.provider && option.model === settings.model,
        ) || null;
      // "Follow the current conversation model" has no single fixed capability
      // list, so offer the union of available levels (or a safe fallback list)
      // instead of disabling the control. The Host still validates a fixed
      // model's choice before saving.
      const effortChoices = [];
      const seenEfforts = new Set();
      const addEffort = (effort) => {
        if (!effort || typeof effort.id !== "string" || !effort.id || seenEfforts.has(effort.id)) return;
        seenEfforts.add(effort.id);
        effortChoices.push({
          id: effort.id,
          name: typeof effort.name === "string" && effort.name ? effort.name : effort.id,
        });
      };
      for (const option of selectedOption ? [selectedOption] : options) {
        if (Array.isArray(option.efforts)) for (const effort of option.efforts) addEffort(effort);
      }
      if (effortChoices.length === 0) {
        for (const id of ["off", "minimal", "low", "medium", "high", "xhigh", "max"]) addEffort({ id });
      }
      if (settings.reasoningEffort !== "auto") {
        addEffort({ id: settings.reasoningEffort });
      }

      const reload = () => {
        if (loading || saving) return;
        setError("");
        setNotice("");
        setLoadFailed(false);
        setLoading(true);
        setReloadKey((value) => value + 1);
      };

      const groups = [];
      const groupIndex = new Map();
      for (const option of options) {
        let group = groupIndex.get(option.provider);
        if (!group) {
          group = {
            provider: option.provider,
            providerName: option.providerName || option.provider,
            items: [],
          };
          groupIndex.set(option.provider, group);
          groups.push(group);
        }
        group.items.push(option);
      }

      const changeEnabled = (event) => {
        setNotice("");
        setError("");
        setSettings((previous) => ({ ...previous, enabled: event.target.checked }));
      };

      const changeLlmEnabled = (event) => {
        setNotice("");
        setError("");
        setSettings((previous) => ({ ...previous, llmEnabled: event.target.checked }));
      };

      const changeOption = (field) => (event) => {
        setNotice("");
        setError("");
        setSettings((previous) => ({ ...previous, [field]: event.target.checked }));
      };

      const changePreference = (event) => {
        setNotice("");
        setError("");
        setSettings((previous) => ({ ...previous, predictionPreference: event.target.value }));
      };

      const changeContextNumber = (field) => (event) => {
        setNotice("");
        setError("");
        const value = Number(event.target.value);
        setSettings((previous) => ({
          ...previous,
          [field]: Number.isFinite(value) ? value : 0,
        }));
      };

      const changeContextPreset = (event) => {
        const preset = CONTEXT_PRESETS[event.target.value];
        if (!preset) return;
        setNotice("");
        setError("");
        setSettings((previous) => ({ ...previous, ...preset }));
      };

      const changeModel = (event) => {
        setNotice("");
        setError("");
        const value = event.target.value;
        const option = options.find(
          (candidate) => predictionOptionValue(candidate.provider, candidate.model) === value,
        );
        if (!option) {
          // Going back to "follow the current model" keeps the chosen effort:
          // it is a global preference that applies to whatever route is active.
          setSettings((previous) => ({ ...previous, provider: "", model: "" }));
          return;
        }
        setSettings((previous) => ({
          ...previous,
          provider: option.provider,
          model: option.model,
          reasoningEffort:
            !option.efforts?.length ||
            option.efforts.some((effort) => effort.id === previous.reasoningEffort)
              ? previous.reasoningEffort
              : "auto",
        }));
      };

      const changeEffort = (event) => {
        setNotice("");
        setError("");
        setSettings((previous) => ({ ...previous, reasoningEffort: event.target.value }));
      };

      const refreshStats = async () => {
        if (refreshingStats || resettingStats) return;
        setRefreshingStats(true);
        setError("");
        try {
          const response = await fetch(SETTINGS_ROUTE, {
            credentials: "same-origin",
            cache: "no-store",
          });
          const data = await response.json().catch(() => null);
          if (response.ok && data?.stats) setStats(data.stats);
        } catch {
          // Keep the last known numbers; the next settings reload retries.
        } finally {
          setRefreshingStats(false);
        }
      };

      const resetStats = async () => {
        if (resettingStats || refreshingStats) return;
        setResettingStats(true);
        setError("");
        try {
          const response = await fetch(STATS_ROUTE, {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
          });
          const data = await response.json().catch(() => null);
          if (!response.ok || !data?.stats) throw new Error(`stats reset failed (${response.status})`);
          setStats(data.stats);
          setNotice(t("已重置"));
        } catch {
          setError(t("保存失败，请稍后重试。"));
        } finally {
          setResettingStats(false);
        }
      };

      const save = async () => {
        if (saving) return;
        setSaving(true);
        setNotice("");
        setError("");
        try {
          const response = await fetch(SETTINGS_ROUTE, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            credentials: "same-origin",
            cache: "no-store",
            body: JSON.stringify(settings),
          });
          const data = await response.json().catch(() => null);
          if (response.status === 400 && data?.error === "unsupported-reasoning-effort") {
            throw new Error("unsupported-reasoning-effort");
          }
          if (response.status === 400 && data?.error === "invalid-settings") {
            throw new Error("invalid-settings");
          }
          if (!response.ok || !data?.ok) throw new Error(`settings save failed (${response.status})`);
          if (data.stats && typeof data.stats === "object") setStats(data.stats);
          if (data.settings) {
            setSettings({
              enabled: data.settings.enabled !== false,
              llmEnabled: data.settings.llmEnabled !== false,
              provider: typeof data.settings.provider === "string" ? data.settings.provider : "",
              model: typeof data.settings.model === "string" ? data.settings.model : "",
              reasoningEffort:
                typeof data.settings.reasoningEffort === "string"
                  ? data.settings.reasoningEffort
                  : "auto",
              contextMessages: Number.isFinite(data.settings.contextMessages)
                ? data.settings.contextMessages
                : 14,
              contextChars: Number.isFinite(data.settings.contextChars)
                ? data.settings.contextChars
                : 12_000,
              semanticCompression: data.settings.semanticCompression !== false,
              predictionPreference:
                typeof data.settings.predictionPreference === "string"
                  ? data.settings.predictionPreference
                  : "",
              toolSummaryEnabled: data.settings.toolSummaryEnabled !== false,
              historyCrossSession: data.settings.historyCrossSession === true,
              inlineEnabled: data.settings.inlineEnabled === true,
              inlineDelayMs: Number.isFinite(data.settings.inlineDelayMs)
                ? data.settings.inlineDelayMs
                : 700,
              inlineMinChars: Number.isFinite(data.settings.inlineMinChars)
                ? data.settings.inlineMinChars
                : 4,
            });
          }
          setNotice(t("已保存，下一条预测生效。"));
        } catch (saveError) {
          setError(
            t(
              saveError instanceof Error && saveError.message === "unsupported-reasoning-effort"
                ? "所选模型不支持该推理强度，请改选“自动”或其他档位。"
                : saveError instanceof Error && saveError.message === "invalid-settings"
                  ? "设置值无效：请检查历史消息数（2–30）、上下文字符数（1000–30000）、预测偏好（不超过 600 字符）及行内续写参数（停顿 300–2000 毫秒，最少 2–20 字）。"
                  : "保存失败，请稍后重试。",
            ),
          );
        } finally {
          setSaving(false);
        }
      };

      const header = h("h2", null, t("输入框预测"));
      if (loading) {
        return h(
          "div",
          { className: "dsh-cp-settings" },
          header,
          h("p", { className: "dsh-cp-note" }, t("加载中…")),
        );
      }
      if (loadFailed) {
        return h(
          "div",
          { className: "dsh-cp-settings" },
          header,
          h("p", { className: "dsh-cp-error", role: "alert" }, error),
          h(
            "div",
            { className: "dsh-cp-actions" },
            h(
              "button",
              { type: "button", className: "dsh-cp-button", onClick: reload },
              t("重新加载"),
            ),
          ),
        );
      }

      return h(
        "div",
        { className: "dsh-cp-settings" },
        header,
        h(
          "p",
          { className: "dsh-cp-note" },
          t(
            "每次回复结束后，会用这里选择的模型生成下一条提示词。切到更轻量的模型或降低推理强度，可以节省时间和 token。",
          ),
        ),
        catalogWarning > 0
          ? h(
              "div",
              { className: "dsh-cp-actions" },
              h(
                "span",
                { className: "dsh-cp-status", role: "status" },
                t(
                  "部分模型列表暂时不可用（{count} 项），可重新加载；仍可先使用“跟随当前会话模型”。",
                ).replace("{count}", String(catalogWarning)),
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dsh-cp-button",
                  onClick: reload,
                  disabled: saving || loading,
                },
                t("重新加载"),
              ),
            )
          : null,
        h(
          "label",
          { className: "dsh-cp-check" },
          h("input", {
            type: "checkbox",
            checked: settings.enabled,
            onChange: changeEnabled,
            disabled: saving,
          }),
          h("span", null, t("启用输入框预测")),
        ),
        h(
          "label",
          { className: "dsh-cp-check" },
          h("input", {
            type: "checkbox",
            checked: settings.llmEnabled,
            onChange: changeLlmEnabled,
            disabled: saving || !settings.enabled,
          }),
          h("span", null, t("启用模型预测（关闭后仅保留本地历史补全）")),
        ),
        h(
          "p",
          { className: "dsh-cp-hintline" },
          t("关闭后不会为预测调用任何模型，只在你输入时从本会话历史中匹配补全。"),
        ),
        h(
          "div",
          { className: "dsh-cp-field" },
          h("label", { className: "dsh-cp-field-label", htmlFor: "dsh-cp-model" }, t("预测模型")),
          h(
            "select",
            {
              id: "dsh-cp-model",
              className: "dsh-cp-select",
              value: selectedValue,
              onChange: changeModel,
              disabled: saving,
            },
            h("option", { value: "" }, t("跟随当前会话模型（默认）")),
            groups.map((group) =>
              h(
                "optgroup",
                { key: group.provider, label: group.providerName },
                group.items.map((option) => {
                  const modelName = option.modelName || option.model;
                  const showId = option.model && option.model !== modelName;
                  const suffix = option.unavailable ? ` · ${t("当前配置")}` : "";
                  return h(
                    "option",
                    {
                      key: predictionOptionValue(option.provider, option.model),
                      value: predictionOptionValue(option.provider, option.model),
                    },
                    `${modelName}${showId ? ` (${option.model})` : ""}${suffix}`,
                  );
                }),
              ),
            ),
          ),
        ),
        h(
          "div",
          { className: "dsh-cp-field" },
          h("label", { className: "dsh-cp-field-label", htmlFor: "dsh-cp-effort" }, t("推理强度")),
          h(
            "select",
            {
              id: "dsh-cp-effort",
              className: "dsh-cp-select",
              value: settings.reasoningEffort,
              onChange: changeEffort,
              disabled: saving || effortChoices.length === 0,
            },
            h("option", { value: "auto" }, t("自动（推荐）")),
            effortChoices.map((effort) =>
              h("option", { key: effort.id, value: effort.id }, effort.name || effort.id),
            ),
          ),
          h(
            "div",
            { className: "dsh-cp-hintline" },
            t("自动：优先中档，其次低档，跳过关闭档；固定模型不支持所选档位时也会自动适配。"),
          ),
        ),
        h(
          "div",
          { className: "dsh-cp-field" },
          h("div", { className: "dsh-cp-field-label" }, t("预测上下文")),
          h(
            "label",
            { className: "dsh-cp-number" },
            h("span", { className: "dsh-cp-hintline" }, t("上下文预设")),
            h(
              "select",
              {
                id: "dsh-cp-context-preset",
                className: "dsh-cp-select",
                value: contextPresetFor(settings),
                onChange: changeContextPreset,
                disabled: saving,
              },
              h("option", { value: "standard" }, t("标准（14 条 / 12,000 字符，默认）")),
              h("option", { value: "expanded" }, t("扩展（30 条 / 30,000 字符）")),
              h("option", { value: "custom" }, t("自定义")),
            ),
          ),
          h(
            "div",
            { className: "dsh-cp-number-row" },
            h(
              "label",
              { className: "dsh-cp-number" },
              h("span", { className: "dsh-cp-hintline" }, t("历史消息数（2–30）")),
              h("input", {
                id: "dsh-cp-context-messages",
                type: "number",
                min: 2,
                max: 30,
                step: 1,
                value: settings.contextMessages,
                onChange: changeContextNumber("contextMessages"),
                disabled: saving,
              }),
            ),
            h(
              "label",
              { className: "dsh-cp-number" },
              h("span", { className: "dsh-cp-hintline" }, t("上下文字符数（1000–30000）")),
              h("input", {
                id: "dsh-cp-context-chars",
                type: "number",
                min: 1000,
                max: 30000,
                step: 1000,
                value: settings.contextChars,
                onChange: changeContextNumber("contextChars"),
                disabled: saving,
              }),
            ),
          ),
          h(
            "div",
            { className: "dsh-cp-hintline" },
            t("这两项决定每次预测最多发送多少上下文；调低更省 token，调高更贴合长对话。"),
          ),
          h(
            "div",
            { className: "dsh-cp-hintline" },
            t("预设只改变上下文窗口；语义压缩可独立开启并与「扩展」组合，扩展会使用更多 token。"),
          ),
        ),
        h(
          "div",
          { className: "dsh-cp-field" },
          h("div", { className: "dsh-cp-field-label" }, t("语义压缩早期对话（推荐）")),
          h(
            "label",
            { className: "dsh-cp-check" },
            h("input", {
              id: "dsh-cp-semantic-compression",
              type: "checkbox",
              checked: settings.semanticCompression,
              onChange: changeOption("semanticCompression"),
              disabled: saving || !settings.enabled || !settings.llmEnabled,
            }),
            h(
              "span",
              null,
              t("更早的对话被截断时，额外调用一次模型把它压成要点，避免丢失原始目标与约束"),
            ),
          ),
          h(
            "div",
            { className: "dsh-cp-hintline" },
            t(
              "仅当旧对话超出摘要上限时触发一次额外调用，失败会自动回退到确定性摘要；语义调用及其 token 单独统计，不计入预测次数。",
            ),
          ),
        ),
        h(
          "div",
          { className: "dsh-cp-field" },
          h(
            "label",
            { className: "dsh-cp-field-label", htmlFor: "dsh-cp-preference" },
            t("预测偏好（可选）"),
          ),
          h("textarea", {
            id: "dsh-cp-preference",
            className: "dsh-cp-textarea",
            rows: 3,
            maxLength: 600,
            value: settings.predictionPreference,
            placeholder: t("例如：回答尽量简洁；优先给出结论；代码示例用 Python。"),
            onChange: changePreference,
            disabled: saving,
          }),
          h(
            "div",
            { className: "dsh-cp-hintline" },
            t("会作为参考偏好加入预测提示词，不改变安全规则；最多 600 字符。"),
          ),
        ),
        h(
          "div",
          { className: "dsh-cp-field" },
          h("div", { className: "dsh-cp-field-label" }, t("工具操作摘要")),
          h(
            "label",
            { className: "dsh-cp-check" },
            h("input", {
              type: "checkbox",
              checked: settings.toolSummaryEnabled,
              onChange: changeOption("toolSummaryEnabled"),
              disabled: saving,
            }),
            h("span", null, t("让模型参考本轮工具调用摘要（文件、操作记录、失败）")),
          ),
          h(
            "div",
            { className: "dsh-cp-hintline" },
            t(
              "只提取工具名、涉及文件、工作记录和失败数，不发送原始参数或输出；会增加少量 token。",
            ),
          ),
        ),
        h(
          "div",
          { className: "dsh-cp-field" },
          h("div", { className: "dsh-cp-field-label" }, t("跨会话历史补全")),
          h(
            "label",
            { className: "dsh-cp-check" },
            h("input", {
              type: "checkbox",
              checked: settings.historyCrossSession,
              onChange: changeOption("historyCrossSession"),
              disabled: saving,
            }),
            h("span", null, t("同时参考同工作区的其他会话历史（仅本机）")),
          ),
          h(
            "div",
            { className: "dsh-cp-hintline" },
            t(
              "开启后，输入补全会从同工作区其他会话的用户消息中查找相似前缀；只在本机读取，不发给模型。",
            ),
          ),
        ),
        h(
          "div",
          { className: "dsh-cp-field" },
          h("div", { className: "dsh-cp-field-label" }, t("行内续写")),
          h(
            "label",
            { className: "dsh-cp-check" },
            h("input", {
              type: "checkbox",
              checked: settings.inlineEnabled,
              onChange: changeOption("inlineEnabled"),
              disabled: saving || !settings.enabled || !settings.llmEnabled,
            }),
            h(
              "span",
              null,
              t("输入停顿后由模型续写当前草稿（默认关闭，会增加 token 消耗）"),
            ),
          ),
          h(
            "div",
            { className: "dsh-cp-hintline" },
            t(
              "停顿时会额外调用一次预测模型，从你的草稿末尾继续写；按 Tab 填入整段，按 → 逐词填入。",
            ),
          ),
          h(
            "div",
            { className: "dsh-cp-number-row" },
            h(
              "label",
              { className: "dsh-cp-number" },
              h("span", { className: "dsh-cp-hintline" }, t("停顿时间（毫秒，300–2000）")),
              h("input", {
                id: "dsh-cp-inline-delay",
                type: "number",
                min: 300,
                max: 2000,
                step: 100,
                value: settings.inlineDelayMs,
                onChange: changeContextNumber("inlineDelayMs"),
                disabled: saving || !settings.inlineEnabled,
              }),
            ),
            h(
              "label",
              { className: "dsh-cp-number" },
              h("span", { className: "dsh-cp-hintline" }, t("最少触发字数（2–20）")),
              h("input", {
                id: "dsh-cp-inline-min-chars",
                type: "number",
                min: 2,
                max: 20,
                step: 1,
                value: settings.inlineMinChars,
                onChange: changeContextNumber("inlineMinChars"),
                disabled: saving || !settings.inlineEnabled,
              }),
            ),
          ),
          h(
            "div",
            { className: "dsh-cp-hintline" },
            t("续写最多 120 个字符；只在你停下输入时触发，继续输入或按 Esc 可忽略。"),
          ),
        ),
        stats
          ? h(
              "div",
              { className: "dsh-cp-stats", role: "group", "aria-label": t("本机用量统计") },
              h(
                "div",
                { className: "dsh-cp-stats-head" },
                h("span", { className: "dsh-cp-stats-title" }, t("本机用量统计")),
                h(
                  "div",
                  { className: "dsh-cp-actions" },
                  h(
                    "button",
                    {
                      type: "button",
                      className: "dsh-cp-button",
                      onClick: refreshStats,
                      disabled: refreshingStats || resettingStats,
                    },
                    refreshingStats ? t("加载中…") : t("刷新统计"),
                  ),
                  h(
                    "button",
                    {
                      type: "button",
                      className: "dsh-cp-button",
                      onClick: resetStats,
                      disabled: refreshingStats || resettingStats,
                    },
                    resettingStats ? t("保存中…") : t("重置统计"),
                  ),
                ),
              ),
              h(
                "span",
                { className: "dsh-cp-stats-line" },
                fillTemplate(
                  t("已调用 {calls} 次 · 展示 {shown} 次 · 采纳 {accepted} 次 · 忽略/提交 {dismissed} 次"),
                  {
                    calls: statisticalNumber(stats.calls),
                    shown: statisticalNumber(stats.shown),
                    accepted: statisticalNumber(stats.accepted),
                    dismissed: statisticalNumber(stats.dismissed),
                  },
                ),
              ),
              h(
                "span",
                { className: "dsh-cp-stats-line" },
                fillTemplate(t("Token：输入 {input} · 输出 {output} · 推理 {reasoning}"), {
                  input: statisticalNumber(stats.inputTokens),
                  output: statisticalNumber(stats.outputTokens),
                  reasoning: statisticalNumber(stats.reasoningTokens),
                }),
              ),
              h(
                "span",
                { className: "dsh-cp-stats-line" },
                fillTemplate(t("缓存：读取 {read} · 写入 {write}"), {
                  read: statisticalNumber(stats.cacheReadTokens),
                  write: statisticalNumber(stats.cacheWriteTokens),
                }),
              ),
              stats.semanticCalls > 0
                ? h(
                    "span",
                    { className: "dsh-cp-stats-line" },
                    fillTemplate(
                      t(
                        "语义压缩：调用 {calls} 次 · 成功 {compressed} 次 · 回退 {failed} 次 · Token：输入 {input} · 输出 {output}",
                      ),
                      {
                        calls: statisticalNumber(stats.semanticCalls),
                        compressed: statisticalNumber(stats.semanticCompressed),
                        failed: statisticalNumber(stats.semanticFailed),
                        input: statisticalNumber(stats.semanticInputTokens),
                        output: statisticalNumber(stats.semanticOutputTokens),
                      },
                    ),
                  )
                : null,
              stats.last
                ? h(
                    "span",
                    { className: "dsh-cp-stats-line" },
                    fillTemplate(t("最近一次预测：{outcome} · {ms} ms"), {
                      outcome: {
                        shown: t("已展示"),
                        empty: t("空结果"),
                        failed: t("失败"),
                        cancelled: t("已取消"),
                      }[stats.last.outcome] || String(stats.last.outcome || "—"),
                      ms: statisticalNumber(stats.last.latencyMs),
                    }),
                  )
                : null,
              h(
                "span",
                { className: "dsh-cp-note" },
                t("统计从当前插件进程启动开始累计，仅保存在本机内存中；重启后清零。"),
              ),
            )
          : null,
        h(
          "div",
          { className: "dsh-cp-actions" },
          h(
            "button",
            { type: "button", className: "dsh-cp-button", onClick: save, disabled: saving },
            saving ? t("保存中…") : t("保存设置"),
          ),
          notice ? h("span", { className: "dsh-cp-status", role: "status" }, notice) : null,
          error ? h("span", { className: "dsh-cp-error", role: "alert" }, error) : null,
        ),
      );
    }

    function optimizeErrorMessage(code, t) {
      switch (code) {
        case "empty-text":
          return t("请先输入要优化的内容。");
        case "text-too-long":
        case "payload-too-large":
          return t("内容太长，请控制在 12000 个字符以内。");
        case "disabled":
          return t("输入框预测已停用，无法优化提示词。");
        case "model-unavailable":
          return t("没有可用的模型，请先检查“输入框预测”的模型设置。");
        case "timeout":
          return t("优化超时，请稍后重试。");
        case "empty-result":
          return t("模型没有返回可用的提示词，请重试。");
        default:
          return t("优化失败，请稍后重试。");
      }
    }

    function renderPortal(node) {
      if (createPortal && typeof document !== "undefined") return createPortal(node, document.body);
      return node;
    }

    function SparkleIcon() {
      return h(
        "svg",
        {
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.8,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          focusable: "false",
        },
        h("path", {
          d: "M12 3.2l1.9 5.1 5.1 1.9-5.1 1.9L12 17.2l-1.9-5.1L4.9 10.2l5.2-1.9L12 3.2Z",
        }),
        h("path", { d: "M18.6 15.4l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8.8-2.1Z" }),
      );
    }

    function optimizeFailure(message) {
      const error = new Error(message);
      error.userMessage = message;
      return error;
    }

    function focusComposerEditor(trigger) {
      if (typeof document === "undefined") return;
      const card = trigger && typeof trigger.closest === "function" ? trigger.closest("[data-composer-card]") : null;
      const editor = (card && card.querySelector("[data-composer-input]")) || document.querySelector("[data-composer-input]");
      if (!editor || typeof editor.focus !== "function") return;
      try {
        editor.focus({ preventScroll: true });
      } catch {
        try {
          editor.focus();
        } catch {
          return;
        }
      }
      try {
        const selection = window.getSelection();
        if (!selection) return;
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
      } catch {
        // Focus alone is still useful when the selection API is unavailable.
      }
    }

    function OptimizeDialog(props) {
      const { original, optimized, t, onAdopt, onCancel } = props;
      const dialogRef = useRef(null);
      const actionsRef = useRef({ onAdopt, onCancel });
      actionsRef.current = { onAdopt, onCancel };

      useEffect(() => {
        const dialog = dialogRef.current;
        if (dialog && typeof dialog.focus === "function") {
          try {
            dialog.focus({ preventScroll: true });
          } catch {
            dialog.focus();
          }
        }
        const onKeyDown = (event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            actionsRef.current.onCancel();
            return;
          }
          if (event.key !== "Tab" || !dialog) return;
          const items = Array.from(
            dialog.querySelectorAll(
              'button:not([disabled]), [href], pre[tabindex="0"], input:not([disabled]), textarea:not([disabled]), select:not([disabled])',
            ),
          ).filter((element) => typeof element.getClientRects !== "function" || element.getClientRects().length > 0);
          if (items.length === 0) return;
          const first = items[0];
          const last = items[items.length - 1];
          const active = document.activeElement;
          if (event.shiftKey && (active === first || active === dialog)) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
          }
        };
        document.addEventListener("keydown", onKeyDown, true);
        return () => document.removeEventListener("keydown", onKeyDown, true);
      }, []);

      const selectPre = (event) => {
        if (event.key.toLowerCase() !== "a" || !(event.ctrlKey || event.metaKey) || event.altKey) return;
        const selection = window.getSelection();
        if (!selection) return;
        event.preventDefault();
        event.stopPropagation();
        const range = document.createRange();
        range.selectNodeContents(event.currentTarget);
        selection.removeAllRanges();
        selection.addRange(range);
      };

      return renderPortal(
        h(
          "div",
          {
            className: "dsh-cp-opt-backdrop",
            onClick: (event) => {
              if (event.target === event.currentTarget) onCancel();
            },
          },
          h(
            "div",
            {
              ref: dialogRef,
              className: "dsh-cp-opt-dialog",
              role: "dialog",
              "aria-modal": "true",
              "aria-label": t("优化提示词"),
              tabIndex: -1,
              "data-dsh-cp-optimize-dialog": "true",
              onClick: (event) => event.stopPropagation(),
            },
            h(
              "div",
              { className: "dsh-cp-opt-head" },
              h("h2", { className: "dsh-cp-opt-title" }, t("优化提示词")),
              h(
                "p",
                { className: "dsh-cp-opt-sub" },
                t("把这段话整理成清晰的提示词，AI 更容易理解；采用后只填入输入框，不会自动发送。"),
              ),
            ),
            h(
              "div",
              { className: "dsh-cp-opt-grid" },
              h(
                "div",
                { className: "dsh-cp-opt-col" },
                h("span", { className: "dsh-cp-opt-label" }, t("原始输入")),
                h(
                  "pre",
                  {
                    className: "dsh-cp-opt-pre",
                    tabIndex: 0,
                    "aria-label": t("原始输入"),
                    onKeyDown: selectPre,
                  },
                  original,
                ),
              ),
              h(
                "div",
                { className: "dsh-cp-opt-col" },
                h("span", { className: "dsh-cp-opt-label" }, t("优化结果")),
                h(
                  "pre",
                  {
                    className: "dsh-cp-opt-pre",
                    "data-optimized": "true",
                    tabIndex: 0,
                    "aria-label": t("优化结果"),
                    onKeyDown: selectPre,
                  },
                  optimized,
                ),
              ),
            ),
            h(
              "div",
              { className: "dsh-cp-opt-actions" },
              h(
                "button",
                {
                  type: "button",
                  className: "dsh-cp-opt-secondary",
                  "data-dsh-cp-optimize-cancel": "true",
                  onClick: onCancel,
                },
                t("取消"),
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dsh-cp-opt-primary",
                  "data-dsh-cp-optimize-adopt": "true",
                  onClick: () => onAdopt(optimized),
                },
                t("采用并填入"),
              ),
            ),
          ),
        ),
      );
    }

    function OptimizeButton(props) {
      const t = makeTranslator(props.t);
      const draft = props.useInput((state) => (typeof state?.draft === "string" ? state.draft : ""));
      const inputActions = props.inputActions;
      const sessionId = typeof props.sessionId === "string" ? props.sessionId : "";
      const [busy, setBusy] = useState(false);
      const [result, setResult] = useState(null);
      const [error, setError] = useState("");
      const abortRef = useRef(null);
      const triggerRef = useRef(null);
      const trimmed = draft.trim();

      useEffect(() => {
        ensureStyle();
        return () => {
          if (abortRef.current) abortRef.current.abort();
        };
      }, []);

      useEffect(() => {
        if (!error) return undefined;
        const timer = setTimeout(() => setError(""), 7000);
        return () => clearTimeout(timer);
      }, [error]);

      const closeResult = (focusEditor) => {
        setResult(null);
        if (focusEditor) {
          setTimeout(() => focusComposerEditor(triggerRef.current), 0);
        } else {
          setTimeout(() => {
            if (triggerRef.current && typeof triggerRef.current.focus === "function") triggerRef.current.focus();
          }, 0);
        }
      };

      const adoptResult = (optimized) => {
        if (typeof optimized === "string" && optimized.length > 0 && inputActions && typeof inputActions.setDraft === "function") {
          inputActions.setDraft(optimized);
        }
        closeResult(true);
      };

      const runOptimize = async () => {
        if (busy) return;
        const text = draft.trim();
        if (!text) {
          setError(t("请先输入要优化的内容。"));
          return;
        }
        if (Array.from(text).length > OPTIMIZE_MAX_CHARS) {
          setError(t("内容太长，请控制在 12000 个字符以内。"));
          return;
        }
        if (abortRef.current) abortRef.current.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        setBusy(true);
        setError("");
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, 45_000);
        try {
          const response = await fetch(OPTIMIZE_ROUTE, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            credentials: "same-origin",
            cache: "no-store",
            body: JSON.stringify({ text, sessionId: sessionId || undefined }),
            signal: controller.signal,
          });
          let payload = null;
          try {
            payload = await response.json();
          } catch {
            payload = null;
          }
          if (!response.ok || !payload || typeof payload.optimized !== "string" || !payload.optimized.trim()) {
            const code = payload && typeof payload.error === "string" ? payload.error : "";
            throw optimizeFailure(optimizeErrorMessage(code, t));
          }
          setResult({ original: text, optimized: payload.optimized });
        } catch (error) {
          if (controller.signal.aborted && !timedOut) return;
          if (timedOut) {
            setError(t("优化超时，请稍后重试。"));
          } else if (error && typeof error.userMessage === "string") {
            setError(error.userMessage);
          } else {
            setError(t("优化失败，请稍后重试。"));
          }
        } finally {
          clearTimeout(timer);
          if (abortRef.current === controller) abortRef.current = null;
          setBusy(false);
        }
      };

      const title = busy ? t("正在优化提示词…") : t("优化提示词");
      const disabled = busy || trimmed.length === 0;
      const toast = error
        ? renderPortal(
            h(
              "div",
              {
                className: "dsh-cp-opt-toast",
                role: "alert",
                "data-dsh-cp-optimize-error": "true",
              },
              h("span", null, error),
              h(
                "button",
                {
                  type: "button",
                  className: "dsh-cp-opt-toast-close",
                  "aria-label": t("关闭"),
                  onClick: () => setError(""),
                },
                "×",
              ),
            ),
          )
        : null;

      return h(
        React.Fragment,
        null,
        h(
          "span",
          { className: "dsh-cp-opt-wrap" },
          h(
            "button",
            {
              ref: triggerRef,
              type: "button",
              className: "dsh-cp-opt-button",
              "data-dsh-cp-optimize-button": "true",
              "data-busy": busy ? "true" : undefined,
              disabled,
              title,
              "aria-label": title,
              "aria-busy": busy ? "true" : "false",
              onClick: runOptimize,
            },
            busy ? h("span", { className: "dsh-cp-opt-spinner", "aria-hidden": "true" }) : h(SparkleIcon),
          ),
        ),
        result
          ? h(OptimizeDialog, {
              original: result.original,
              optimized: result.optimized,
              t,
              onAdopt: adoptResult,
              onCancel: () => closeResult(false),
            })
          : null,
        toast,
      );
    }

    return {
      inject: ["slots", "locale"],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, MESSAGES), "composer-predictions: dictionaries");
        ctx.effect(
          () => ctx.slots.inject("conversation.input.overlay", () => ctx.slots.register({
            name: "conversation.input.overlay",
            id: "composer-predictions",
            order: 8,
            locale: NS,
          }, ComposerPrediction)),
          "composer-predictions: composer overlay",
        );
        ctx.effect(
          () => ctx.slots.inject("settings.section", () => ctx.slots.register({
            name: "settings.section",
            id: "dsh-composer-ghost-text",
            order: 50,
            label: () => ctx.locale.bind(NS)("输入框预测"),
            locale: NS,
          }, SettingsSection)),
          "composer-predictions: settings section",
        );
        ctx.effect(
          () => ctx.slots.inject("conversation.input.right", () => ctx.slots.register({
            name: "conversation.input.right",
            id: "composer-predictions-optimize",
            order: 9998,
            locale: NS,
          }, OptimizeButton)),
          "composer-predictions: prompt optimize button",
        );
      },
    };
  },
});
