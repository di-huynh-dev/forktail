import * as m from "motion/react-m";
import { useSite } from "../lib/site";
import { Section, SectionTitle } from "./section";

export function Start() {
  const { title, steps } = useSite().t.start;
  return (
    <Section id="start">
      <SectionTitle>{title}</SectionTitle>
      <ol className="mt-[clamp(32px,4vw,52px)] grid gap-x-14 gap-y-9 lg:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="relative pl-15 lg:pt-15 lg:pl-0">
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className="absolute top-10 -bottom-9 left-[19px] w-0.5 bg-lane lg:top-[19px] lg:-right-14 lg:bottom-auto lg:left-10 lg:h-0.5 lg:w-auto"
              >
                <m.span
                  className="block size-full origin-top-left bg-action"
                  initial={{ scale: 0 }}
                  whileInView={{ scale: 1 }}
                  viewport={{ once: true, amount: 0.5 }}
                  transition={{ duration: 0.5, delay: 0.3 + index * 0.5, ease: [0.4, 0, 0.2, 1] }}
                />
              </span>
            )}
            <span
              aria-hidden="true"
              className="absolute top-0 left-0 grid size-10 place-items-center rounded-full border-2 border-action bg-page font-display text-lg font-semibold text-link"
            >
              {index + 1}
            </span>
            <h3 className="mb-1 text-(length:--h4) leading-snug font-semibold max-lg:pt-1.5">{step.title}</h3>
            <p className="max-w-[58ch] text-muted">{step.text}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}
