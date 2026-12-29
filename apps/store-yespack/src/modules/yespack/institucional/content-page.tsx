import type { ContentSection } from "../../../content/sobre"

/** Página de texto (Sobre, Políticas): título, aviso e seções. */
export default function ContentPage({
  title,
  intro,
  sections,
  children,
}: {
  title: string
  intro: string
  sections: ContentSection[]
  children?: React.ReactNode
}) {
  return (
    <article className="content-container flex max-w-3xl flex-col gap-8 py-8 sm:py-12">
      <header className="flex flex-col gap-3">
        <h1 className="font-heading text-2xl font-bold text-foreground sm:text-3xl">
          {title}
        </h1>
        <p className="text-sm text-muted-foreground">{intro}</p>
      </header>
      {sections.map((section) => (
        <section key={section.heading} className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-bold text-foreground">
            {section.heading}
          </h2>
          {section.body.map((paragraph) => (
            <p key={paragraph} className="text-base text-foreground">
              {paragraph}
            </p>
          ))}
        </section>
      ))}
      {children}
    </article>
  )
}
