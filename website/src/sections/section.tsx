import type { ReactNode } from "react";

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="max-w-[34ch] text-(length:--h2) leading-[1.12] font-[650] tracking-[-0.03em]">{children}</h2>;
}

type Props = { id?: string; tint?: boolean; className?: string; children: ReactNode };

export function Section({ id, tint, className = "", children }: Props) {
  return (
    <section id={id} className={`py-[clamp(64px,9vw,120px)] ${tint ? "bg-tint" : ""}`}>
      <div className={`wrap ${className}`}>{children}</div>
    </section>
  );
}
