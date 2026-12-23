import { useSite } from "../lib/site";
import { Expand } from "./download";
import { Section, SectionTitle } from "./section";

export function Questions() {
  const { title, items } = useSite().t.questions;
  return (
    <Section id="faq" className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[1fr_1.4fr]">
      <SectionTitle>{title}</SectionTitle>
      <div className="border-b border-line">
        {items.map(([question, answer]) => (
          <Expand key={question} title={question} className="border-t border-line">
            <p className="max-w-[64ch] text-muted">{answer}</p>
          </Expand>
        ))}
      </div>
    </Section>
  );
}
