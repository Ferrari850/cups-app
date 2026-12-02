/** Each page fades in when it replaces the loading placeholder (no fade when motion is off). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animate-fade-in">{children}</div>;
}
