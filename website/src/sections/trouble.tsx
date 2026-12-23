import { Shot } from "../components/shot";
import { useSite } from "../lib/site";
import { Section, SectionTitle } from "./section";
import { UndoDemo } from "./undo-demo";

const HEADING = "mb-3 text-(length:--h3) leading-[1.25] font-semibold tracking-[-0.02em]";

export function Trouble() {
  const { title, pipeline, conflict } = useSite().t.trouble;
  return (
    <Section id="trouble" tint>
      <SectionTitle>{title}</SectionTitle>
      <div className="mt-[clamp(36px,5vw,64px)] grid gap-[clamp(56px,7vw,96px)]">
        <article id="pipelines" className="grid items-center gap-x-14 gap-y-7 lg:grid-cols-[1fr_1.9fr]">
          <div>
            <h3 className={HEADING}>{pipeline.title}</h3>
            <p className="max-w-[58ch] text-muted">{pipeline.text}</p>
          </div>
          <Shot name="gitlab" alt={pipeline.alt} />
        </article>
        <article className="grid items-center gap-x-14 gap-y-7 lg:grid-cols-[1.9fr_1fr]">
          <div className="lg:order-2">
            <h3 className={HEADING}>{conflict.title}</h3>
            <p className="max-w-[58ch] text-muted">{conflict.text}</p>
          </div>
          <Shot name="conflict" alt={conflict.alt} />
        </article>
      </div>
      <UndoDemo />
    </Section>
  );
}
