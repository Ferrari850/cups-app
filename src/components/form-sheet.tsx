"use client";

import { useState } from "react";
import Sheet from "./sheet";

/**
 * A button that opens a form in a sheet: full screen on a phone (room for the keyboard and every
 * field), a dialog on a tablet or computer. The form itself is rendered by the page, so its server
 * action and validation stay exactly as they are. Closes itself once the form is sent.
 */
export default function FormSheet({
  label,
  title,
  closeLabel,
  className = "btn-primary",
  children,
}: {
  label: React.ReactNode;
  title: string;
  closeLabel: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-haspopup="dialog">
        {label}
      </button>
      {open && (
        <Sheet full onClose={() => setOpen(false)} label={title} closeLabel={closeLabel}>
          <div
            onSubmitCapture={(e) => {
              if ((e.target as HTMLFormElement).checkValidity?.() !== false) window.setTimeout(() => setOpen(false), 400);
            }}
          >
            <h2 className="h2 mb-4 pe-10">{title}</h2>
            {children}
          </div>
        </Sheet>
      )}
    </>
  );
}
