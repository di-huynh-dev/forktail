import type { ReactNode } from "react";
import { ButtonLink } from "../components/button";
import { Page } from "../components/page";
import { REPO_URL, type Site } from "../lib/site";
import { Section, SectionTitle } from "../sections/section";

const CLIENTS = ["Forktail", "GitKraken", "Fork", "Sourcetree", "GitHub Desktop", "Sublime Merge"];

function Reasons({ title, items }: { title: string; items: ReactNode[] }) {
  return (
    <div>
      <h3 className="text-(length:--h4) font-semibold">{title}</h3>
      <ul className="mt-2.5 grid list-disc gap-2 pl-5 marker:text-link">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function Compare({ site }: { site: Site }) {
  const { home } = site;
  const t = site.t.compare;
  const cell = "wrap-anywhere border-b border-line px-3 py-3 md:px-4 md:py-3.5 align-top group-last:border-b-0";
  const ours = "bg-action/9 text-text";
  return (
    <Page site={site}>
      <section className="pt-10">
        <div className="wrap">
          <nav aria-label={t.breadcrumb} className="mb-5 flex gap-2 text-muted">
            <a className="underline" href={home}>
              Forktail
            </a>
            <span aria-hidden="true">/</span>
            <span>{site.t.nav.compare}</span>
          </nav>
          <h1 className="max-w-[32ch] text-(length:--h2) leading-[1.12] font-[650] tracking-[-0.03em]">{t.title}</h1>
          <p className="mt-4.5 max-w-[68ch] text-muted">{t.lead}</p>
        </div>
      </section>
      <section className="pt-12 pb-[clamp(64px,9vw,120px)]">
        <div className="wrap">
          <div
            tabIndex={0}
            role="region"
            aria-label={t.table}
            className="overflow-x-auto rounded-[14px] border border-line bg-panel"
          >
            <table className="w-full table-fixed min-w-[62.5rem] text-left max-md:min-w-[51.875rem] text-base leading-[1.45]">
              <colgroup>
                <col className="w-[13%] max-md:w-28" />
                <col className="w-[22%] max-md:w-38" />
              </colgroup>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-1 border-b bg-panel border-line-strong px-3 py-3 md:px-4 md:py-3.5"
                  >
                    {t.criteria}
                  </th>
                  {CLIENTS.map((client, index) => (
                    <th
                      key={client}
                      scope="col"
                      className={`border-b border-line-strong px-3 py-3 md:px-4 md:py-3.5 ${index ? "" : ours}`}
                    >
                      {client}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.map(([criterion, ...values]) => (
                  <tr key={criterion} className="group">
                    <th scope="row" className={`${cell} sticky left-0 z-1 bg-panel`}>
                      {criterion}
                    </th>
                    {values.map((value, index) => (
                      <td key={CLIENTS[index]} className={`${cell} ${index ? "text-muted" : ours}`}>
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 max-w-[74ch] text-base text-muted">
            {t.note}{" "}
            <a className="prose-link" href={REPO_URL} rel="noopener">
              github.com/di-huynh-dev/forktail
            </a>
            .
          </p>
        </div>
      </section>
      <Section tint>
        <SectionTitle>{t.when}</SectionTitle>
        <p className="mt-3 text-lg text-muted">{t.honest}</p>
        <div className="mt-[clamp(28px,4vw,48px)] mb-8 grid gap-x-14 gap-y-8 md:grid-cols-2">
          <Reasons title={t.fits} items={t.fitItems} />
          <Reasons title={t.others} items={t.otherItems} />
        </div>
        <div className="flex flex-wrap gap-3">
          <ButtonLink look="primary" href={`${home}#download`}>
            {t.cta.download}
          </ButtonLink>
          <ButtonLink href={`${home}#features`}>{t.cta.features}</ButtonLink>
          <ButtonLink href={REPO_URL} rel="noopener">
            {t.cta.source}
          </ButtonLink>
        </div>
      </Section>
    </Page>
  );
}
