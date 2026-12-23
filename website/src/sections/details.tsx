import { useSite } from "../lib/site";
import { Section, SectionTitle } from "./section";

export function Extras() {
  const { extras } = useSite().t;
  return (
    <Section>
      <SectionTitle>{extras.title}</SectionTitle>
      <dl className="mt-[clamp(32px,4vw,52px)] grid gap-x-14 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
        {extras.items.map(({ title, text, id }) => (
          <div key={title} id={id}>
            <dt className="mb-1 font-display text-(length:--h4) leading-snug font-semibold">{title}</dt>
            <dd className="text-muted">{text}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function YourData() {
  const { data } = useSite().t;
  const cell = "w-1/2 border-b border-line-strong/60 py-3.5 pr-4 align-top";
  return (
    <Section id="data" tint className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[1fr_1.4fr]">
      <div>
        <SectionTitle>{data.title}</SectionTitle>
        <p className="mt-4.5 max-w-[44ch]">{data.text}</p>
      </div>
      <table className="w-full text-left">
        <thead className="text-muted">
          <tr>
            <th scope="col" className={`${cell} pt-0 font-normal`}>
              {data.when}
            </th>
            <th scope="col" className={`${cell} pt-0 font-normal`}>
              {data.talksTo}
            </th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map(([task, target]) => (
            <tr key={task}>
              <th scope="row" className={`${cell} font-semibold`}>
                {task}
              </th>
              <td className={cell}>{target}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

export function Fit() {
  const { home, t } = useSite();
  return (
    <Section id="compare">
      <SectionTitle>{t.fit.title}</SectionTitle>
      <div className="mt-[clamp(28px,4vw,48px)] mb-6 grid gap-x-14 gap-y-8 sm:grid-cols-2">
        {t.fit.lists.map(({ title, items }) => (
          <div key={title}>
            <h3 className="text-(length:--h4) font-semibold">{title}</h3>
            <ul className="mt-2.5 grid list-disc gap-2 pl-5 marker:text-link">
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <a className="prose-link inline-block py-2 font-medium" href={`${home}compare/`}>
        {t.fit.compare}
      </a>
    </Section>
  );
}
