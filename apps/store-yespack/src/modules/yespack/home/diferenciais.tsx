import { DIFERENCIAIS } from "../../../content/diferenciais"

export default function Diferenciais() {
  return (
    <section
      aria-labelledby="home-diferenciais"
      className="flex flex-col gap-4"
    >
      <h2
        id="home-diferenciais"
        className="font-heading text-xl font-bold text-foreground"
      >
        Por que a Yespack
      </h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {DIFERENCIAIS.map((item) => (
          <li
            key={item.title}
            className="flex flex-col gap-1 rounded-lg border border-border bg-muted p-4"
          >
            <h3 className="font-heading text-base font-bold text-foreground">
              {item.title}
            </h3>
            <p className="text-sm text-muted-foreground">{item.text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
