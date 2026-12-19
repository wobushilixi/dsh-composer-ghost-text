/* dsh-composer-ghost-text — browser half.
 *
 * Renders a whisper-quiet next-message suggestion inside the empty composer.
 * It is only a preview: pressing Tab writes the suggestion into the real
 * draft through InputActions.setDraft (editable, unsent), and every other key
 * path (typing, IME, attachments, Escape, a new turn) dismisses it for good,
 * including across session switches and reloads. With no suggestion, Tab and
 * the native placeholder behave as usual.
 */
window.__ModuleLoader__.load({
  id: "dsh-composer-ghost-text",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useEffect, useLayoutEffect, useRef, useState } = React;

    const NS = "composerPredictions";
    const ROUTE = "/composer-predictions/events";
    const DISMISS_ROUTE = "/composer-predictions/dismiss";
    const SETTINGS_ROUTE = "/composer-predictions/settings";
    const STYLE_ID = "dsh-composer-ghost-text-style";
    const CARD_ATTR = "data-dsh-composer-prediction";
    const RECONNECT_STEPS = [1000, 2000, 4000, 8000];

    const MESSAGES = {
      zh: {
        "填入": "填入",
        "建议的下一条消息：{text} 按 Tab 填入，或继续输入忽略。":
          "建议的下一条消息：{text} 按 Tab 填入，或继续输入忽略。",
        "输入框预测": "输入框预测",
        "预测模型": "预测模型",
        "跟随当前会话模型（默认）": "跟随当前会话模型（默认）",
        "每次回复结束后，会用这里选择的模型生成下一条提示词。切到更轻量的模型或降低推理强度，可以节省时间和 token。":
          "每次回复结束后，会用这里选择的模型生成下一条提示词。切到更轻量的模型或降低推理强度，可以节省时间和 token。",
        "推理强度": "推理强度",
        "自动（推荐）": "自动（推荐）",
        "启用输入框预测": "启用输入框预测",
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
      },
      en: {
        "填入": "Fill",
        "建议的下一条消息：{text} 按 Tab 填入，或继续输入忽略。":
          "Suggested next message: {text} Press Tab to fill it in, or keep typing to ignore.",
        "输入框预测": "Composer predictions",
        "预测模型": "Prediction model",
        "跟随当前会话模型（默认）": "Follow the current conversation model (default)",
        "每次回复结束后，会用这里选择的模型生成下一条提示词。切到更轻量的模型或降低推理强度，可以节省时间和 token。":
          "After each reply, this model generates the next-prompt suggestion. A lighter model or lower reasoning effort uses less time and fewer tokens.",
        "推理强度": "Reasoning effort",
        "自动（推荐）": "Auto (recommended)",
        "启用输入框预测": "Enable composer predictions",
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
.dsh-cp-check{display:flex;align-items:flex-start;gap:9px;font-size:13px;line-height:1.5;cursor:pointer}
.dsh-cp-check input{margin:3px 0 0;accent-color:var(--dsw-alias-interactive-bg-primary,#4d6bfe)}
.dsh-cp-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dsh-cp-button{box-sizing:border-box;height:32px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.4));border-radius:6px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:13px;font-weight:500;cursor:pointer}
.dsh-cp-button:hover:not(:disabled){border-color:var(--dsw-alias-label-tertiary,rgba(128,128,128,.7))}
.dsh-cp-button:disabled{opacity:.55;cursor:not-allowed}
.dsh-cp-status{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary,inherit)}
.dsh-cp-error{font-size:12px;line-height:1.5;color:var(--dsw-alias-state-error-primary,#e5484d)}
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
    function postDismiss(sessionId, turn) {
      if (!sessionId || typeof turn !== "number") return;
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
            body: JSON.stringify({ sessionId, turn }),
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
      const attachmentCount = typeof useInput === "function"
        ? useInput((state) => state?.attachmentIds?.length ?? 0)
        : 0;
      const phase = typeof useInput === "function" ? useInput((state) => state?.phase ?? "inert") : "inert";

      const hostRef = useRef({});
      const rootRef = useRef(null);
      const stateRef = useRef({ visible: false, suggestion: "", turn: null, sessionId: "" });
      const actionsRef = useRef(inputActions);
      actionsRef.current = inputActions;

      const [remote, setRemote] = useState({ sid: null, status: "idle", suggestion: null, turn: null });
      const [dismissedTurn, setDismissedTurn] = useState(null);
      const [geometry, setGeometry] = useState(null);
      const [styleReady, setStyleReady] = useState(false);
      const sessionIdRef = useRef(sessionId);
      sessionIdRef.current = sessionId;

      // The style tag is shared by every session; ensure it exists before the
      // first ghost can paint.
      useEffect(() => {
        ensureStyle();
        setStyleReady(true);
      }, []);

      // A new session starts with a clean slate. remote.sid makes an old
      // session's last snapshot invisible during the one render before this runs.
      useEffect(() => {
        setRemote({ sid: null, status: "idle", suggestion: null, turn: null });
        setDismissedTurn(null);
        setGeometry(null);
        if (!sessionId) return undefined;

        const controller = new AbortController();
        const signal = controller.signal;
        const received = (message) => {
          if (signal.aborted || sessionIdRef.current !== sessionId) return;
          if (!message || message.type !== "state") return;
          const turn = typeof message.turn === "number" ? message.turn : null;
          if (
            message.status === "ready" &&
            typeof message.suggestion === "string" &&
            message.suggestion.trim().length > 0
          ) {
            setRemote({ sid: sessionId, status: "ready", suggestion: message.suggestion, turn });
            return;
          }
          setRemote({
            sid: sessionId,
            status: message.status === "pending" ? "pending" : "idle",
            suggestion: null,
            turn,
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

      // A suggestion belongs to the turn that just completed. Anything the
      // user does to the composer before accepting it dismisses that turn's
      // suggestion for good, even if they later erase what they typed.
      useEffect(() => {
        if (remote.sid !== sessionId || remote.turn === null || remote.turn === undefined) return;
        if (draft !== "" || attachmentCount > 0 || phase !== "plain") {
          const turn = remote.turn;
          setDismissedTurn((previous) => (previous === turn ? previous : turn));
          postDismiss(sessionId, turn);
        }
      }, [draft, attachmentCount, phase, remote.sid, remote.turn, sessionId]);

      const ready = remote.sid === sessionId && remote.status === "ready" && typeof remote.suggestion === "string";
      const visible = Boolean(
        styleReady &&
        ready &&
        draft === "" &&
        attachmentCount === 0 &&
        phase === "plain" &&
        dismissedTurn !== remote.turn,
      );
      const shown = Boolean(visible && geometry);
      stateRef.current = {
        visible: shown,
        suggestion: shown ? remote.suggestion : "",
        turn: remote.turn,
        sessionId,
      };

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
        const sync = () => {
          const next = measureOverlay(host);
          setGeometry((previous) => (sameGeometry(previous, next) ? previous : next));
        };
        sync();
        if (card) card.setAttribute(CARD_ATTR, "visible");
        const observer = typeof ResizeObserver === "function" ? new ResizeObserver(sync) : null;
        if (observer) {
          observer.observe(card);
          const editor = card.querySelector("[data-composer-input]");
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
      }, [visible, sessionId, remote.suggestion, remote.turn, draft, attachmentCount, phase]);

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
          const current = stateRef.current;
          if (current.visible) {
            current.visible = false;
            if (current.turn !== null && current.turn !== undefined) {
              setDismissedTurn(current.turn);
              postDismiss(current.sessionId, current.turn);
            }
          }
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
            return;
          }
          if (compositionEndTimer !== null) clearTimeout(compositionEndTimer);
          // Safari can deliver the final keydown before compositionend; let
          // the composition settle first.
          compositionEndTimer = setTimeout(() => {
            compositionEndTimer = null;
            composing = false;
          }, 0);
        };

        const onKeyDown = (event) => {
          const current = stateRef.current;
          if (!current.visible) return;
          const key = typeof event.key === "string" ? event.key : "";
          if (key === "Escape") {
            if (!editorContext(rootRef.current, event)) return;
            current.visible = false;
            if (current.turn !== null && current.turn !== undefined) {
              setDismissedTurn(current.turn);
              postDismiss(current.sessionId, current.turn);
            }
            return;
          }
          if (key !== "Tab") return;
          if (event.defaultPrevented || event.repeat) return;
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (event.isComposing || event.keyCode === 229 || composing) return;
          if (!editorContext(rootRef.current, event)) return;
          const text = current.suggestion;
          if (typeof text !== "string" || text.length === 0) return;

          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();
          current.visible = false;
          if (current.turn !== null && current.turn !== undefined) {
            setDismissedTurn(current.turn);
            postDismiss(current.sessionId, current.turn);
          }
          try {
            actionsRef.current?.setDraft?.(text);
          } catch (error) {
            if (typeof console !== "undefined" && typeof console.warn === "function") {
              console.warn("[dsh-composer-ghost-text] could not fill the suggestion:", error);
            }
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
            height: `${geometry.height}px`,
          }
        : { display: "none" };

      let screenReaderText = "";
      if (shown) {
        const template = t("建议的下一条消息：{text} 按 Tab 填入，或继续输入忽略。");
        // A function replacement keeps `$&`, `$'` and similar sequences in a
        // prediction literal instead of letting String.replace expand them.
        screenReaderText = template.replace("{text}", () => forSpeech(remote.suggestion));
      }

      return h(
        "div",
        {
          ref: rootRef,
          className: "dsh-cp-host",
          "data-visible": shown ? "true" : "false",
          "data-session-id": sessionId,
          style: hostStyle,
        },
        shown
          ? [
              h(
                "div",
                { key: "ghost", className: "dsh-cp-ghost", "aria-hidden": "true" },
                h("span", { className: "dsh-cp-text" }, remote.suggestion),
                h(
                  "span",
                  { className: "dsh-cp-hint" },
                  h("kbd", null, "Tab"),
                  h("span", { className: "dsh-cp-hint-label" }, t("填入")),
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

    function predictionOptionValue(provider, model) {
      return provider && model ? `${provider}\u0000${model}` : "";
    }

    function SettingsSection(props) {
      ensureStyle();
      const t = makeTranslator(props.t);
      const [loading, setLoading] = useState(true);
      const [saving, setSaving] = useState(false);
      const [options, setOptions] = useState([]);
      const [loadFailed, setLoadFailed] = useState(false);
      const [catalogWarning, setCatalogWarning] = useState(0);
      const [reloadKey, setReloadKey] = useState(0);
      const [settings, setSettings] = useState({
        enabled: true,
        provider: "",
        model: "",
        reasoningEffort: "auto",
      });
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
            setSettings({
              enabled: next.enabled !== false,
              provider: typeof next.provider === "string" ? next.provider : "",
              model: typeof next.model === "string" ? next.model : "",
              reasoningEffort:
                typeof next.reasoningEffort === "string" ? next.reasoningEffort : "auto",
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
          if (!response.ok || !data?.ok) throw new Error(`settings save failed (${response.status})`);
          if (data.settings) {
            setSettings({
              enabled: data.settings.enabled !== false,
              provider: typeof data.settings.provider === "string" ? data.settings.provider : "",
              model: typeof data.settings.model === "string" ? data.settings.model : "",
              reasoningEffort:
                typeof data.settings.reasoningEffort === "string"
                  ? data.settings.reasoningEffort
                  : "auto",
            });
          }
          setNotice(t("已保存，下一条预测生效。"));
        } catch (saveError) {
          setError(
            t(
              saveError instanceof Error && saveError.message === "unsupported-reasoning-effort"
                ? "所选模型不支持该推理强度，请改选“自动”或其他档位。"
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
      },
    };
  },
});
