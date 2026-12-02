import { Icon } from "./icons";

/** The stamp card: one cup per stamp, filled up to the stamps on the current card. */
export default function StampDots({ filled, total, size = "md" }: { filled: number; total: number; size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "h-11 w-11" : size === "sm" ? "h-6 w-6" : "h-8 w-8";
  const icon = size === "lg" ? "h-6 w-6" : size === "sm" ? "h-3.5 w-3.5" : "h-4.5 w-4.5";
  return (
    <div className={`flex flex-wrap ${size === "lg" ? "gap-2" : "gap-1"}`} role="img" aria-label={`${filled} / ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`grid ${box} place-items-center rounded-full ${i < filled ? "bg-accent text-on-accent" : "border-2 border-dashed border-bean-200 text-bean-300"}`}
        >
          <Icon name="cup" className={icon} />
        </span>
      ))}
    </div>
  );
}
