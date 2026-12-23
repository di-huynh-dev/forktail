import { REPO_URL, useSite } from "../lib/site";
import { Section, SectionTitle } from "./section";

export function OpenSource() {
  const { title, text, links } = useSite().t.open;
  return (
    <Section id="open-source" tint className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[1fr_1.4fr]">
      <div>
        <SectionTitle>{title}</SectionTitle>
        <p className="mt-4.5 max-w-[44ch]">{text}</p>
      </div>
      <ul className="border-t border-line-strong/60">
        {links.map((link) => (
          <li
            key={link.title}
            className="grid items-baseline gap-x-4 border-b border-line-strong/60 py-2 sm:grid-cols-2"
          >
            <a className="prose-link py-1.5 font-semibold" href={`${REPO_URL}${link.path}`} rel="noopener">
              {link.title}
            </a>
            <p className="max-sm:pb-1.5">{link.text}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
