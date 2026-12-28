import { Componentes } from "./componentes"
import { Exemplo } from "./exemplo"
import { Espacamento, Icones, Tipografia } from "./fundamentos"
import { Atacado, Fotos, TomDeVoz } from "./guias"
import { Contraste, Cores, Logo } from "./marca"
import { logo, POSITIONING, SLOGAN } from "./shared"

const NAV = [
  ["logo", "Logo"],
  ["cores", "Cores"],
  ["contraste", "Contraste"],
  ["tipografia", "Tipografia"],
  ["espacamento", "Espaçamento"],
  ["icones", "Ícones"],
  ["componentes", "Componentes"],
  ["atacado", "Atacado"],
  ["fotos", "Fotos"],
  ["tom-de-voz", "Tom de voz"],
  ["exemplo", "Exemplo"],
] as const

export function Manual() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
      <header className="flex flex-col gap-4 border-b border-border py-10">
        <img src={logo("horizontal-slogan")} alt={`Yespack. ${SLOGAN}`} className="w-full max-w-sm" />
        <h1 className="text-4xl font-extrabold">Manual da marca</h1>
        <p className="max-w-2xl text-muted-foreground">
          Posicionamento: "{POSITIONING}". Público principal: pequeno
          empreendedor (doceria, loja, presente) que compra no varejo e no
          atacado. Uso no e-commerce.
        </p>
        <nav aria-label="Seções">
          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
            {NAV.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="text-ring underline-offset-4 hover:underline">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main>
        <Logo />
        <Cores />
        <Contraste />
        <Tipografia />
        <Espacamento />
        <Icones />
        <Componentes />
        <Atacado />
        <Fotos />
        <TomDeVoz />
        <Exemplo />
      </main>
    </div>
  )
}
