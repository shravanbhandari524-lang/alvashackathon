"use client";

import { useLayoutEffect, useRef } from "react";
import { ArrowUp, AtSign } from "lucide-react";
import { BorderBeam } from "@/components/ui/border-beam";

const MAX_MESSAGE_CHARS = 1000;

export default function Composer({
  value,
  onChange,
  onSend,
  disabled = false,
  contextLabel = "Vendora AI",
}) {
  const textareaRef = useRef(null);
  const length = String(value || "").length;
  const overLimit = length > MAX_MESSAGE_CHARS;

  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(136, Math.max(44, ta.scrollHeight))}px`;
  }, [value]);

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      if (!disabled && !overLimit && String(value || "").trim()) {
        onSend();
      }
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!disabled && !overLimit && String(value || "").trim()) {
      onSend();
    }
  }

  return (
    <div className="sticky bottom-0 z-20 border-t border-outline-variant/60 bg-surface-container-lowest/90 py-3 backdrop-blur-md">
      <div className="mx-auto w-full max-w-3xl px-4">
        <BorderBeam
          size="md"
          colorVariant="colorful"
          theme="light"
          borderRadius={20}
          active={!disabled}
          strength={1}
          brightness={1.95}
          saturation={1.65}
          glowSize={1.3}
          className="w-full"
        >
          <form
            onSubmit={handleSubmit}
            className="relative w-full overflow-hidden rounded-[20px] bg-white p-3 shadow-[inset_0_0_0_1px_rgba(20,32,42,0.12)]"
          >
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-slate-100 px-2.5 text-[11.5px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200/80">
                  <AtSign size={13} aria-hidden="true" />
                  <span className="max-w-[200px] truncate">{contextLabel}</span>
                </span>
                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  Enter to send · Shift+Enter for new line
                </span>
              </div>

              <textarea
                ref={textareaRef}
                rows={2}
                maxLength={MAX_MESSAGE_CHARS}
                value={value}
                disabled={disabled}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={handleKeyDown}
                aria-label="Message input"
                placeholder="Type in English, Hinglish, ಕನ್ನಡ, or हिंदी... (Enter to send, Shift+Enter for newline)"
                className="min-h-[44px] max-h-[136px] w-full resize-none bg-transparent px-1 py-0.5 font-body text-[13.5px] leading-[1.45] text-slate-900 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed disabled:opacity-60"
              />

              <div className="flex items-center justify-between gap-2 pt-0.5">
                {length >= 800 ? (
                  <p
                    className={`text-[11px] tabular-nums ${
                      overLimit ? "font-medium text-error" : "text-slate-500"
                    }`}
                  >
                    {length} / {MAX_MESSAGE_CHARS} characters
                  </p>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    English · Hinglish · हिंदी
                  </span>
                )}

                <button
                  type="submit"
                  disabled={disabled || overLimit || !String(value || "").trim()}
                  aria-label={disabled ? "Sending message" : "Send message"}
                  className="ml-auto grid h-8 w-8 flex-none place-items-center rounded-full bg-slate-900 text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ArrowUp size={15} aria-hidden="true" className={disabled ? "animate-pulse" : ""} />
                </button>
              </div>
            </div>
          </form>
        </BorderBeam>
      </div>
    </div>
  );
}
