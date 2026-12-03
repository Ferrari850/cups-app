"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { haptic, toast } from "@/lib/feedback";

/**
 * A form's send button with clear states: a spinner while sending (and it can't be pressed
 * twice), then a brief tick when the save went through. `doneText` also shows a message.
 * If the save fails, the error page or the form's own message takes over.
 */
export default function SubmitButton({
  children,
  className = "btn-primary",
  pendingText,
  confirmText,
  doneText,
  label,
}: {
  children: React.ReactNode;
  /** Name for screen readers and a tooltip, for icon-only buttons. */
  label?: string;
  className?: string;
  pendingText?: string;
  confirmText?: string;
  doneText?: string;
}) {
  const { pending } = useFormStatus();
  const was = useRef(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (was.current && !pending) {
      setDone(true);
      if (doneText) toast(doneText);
      else haptic("success");
      const id = window.setTimeout(() => setDone(false), 1400);
      was.current = pending;
      return () => window.clearTimeout(id);
    }
    was.current = pending;
  }, [pending, doneText]);

  return (
    <button
      className={className}
      aria-label={label}
      data-tip={label}
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {pending ? (
        <>
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent opacity-70" aria-hidden />
          {pendingText ?? children}
        </>
      ) : done ? (
        <>
          <svg viewBox="0 0 24 24" className="h-4 w-4 animate-check" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
          {children}
        </>
      ) : (
        children
      )}
    </button>
  );
}
