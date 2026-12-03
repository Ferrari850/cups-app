"use client";

/** Opens the print dialog (choose A4; "Save as PDF" works too). */
export default function PrintNow({ label }: { label: string }) {
  return (
    <button type="button" className="btn-primary flex-1" onClick={() => window.print()}>
      {label}
    </button>
  );
}
