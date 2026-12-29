// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { Alert } from "../components/alert"
import { Badge } from "../components/badge"
import { Button } from "../components/button"
import { Input } from "../components/input"
import { Label } from "../components/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select"
import { Skeleton } from "../components/skeleton"
import { toast, Toaster } from "../components/sonner"

afterEach(cleanup)

const classesOf = (element: Element) => element.className.split(/\s+/)

describe("Button", () => {
  it("renderiza um <button> com o padrao da marca", () => {
    render(<Button>Comprar</Button>)
    const button = screen.getByRole("button", { name: "Comprar" })

    expect(button.tagName).toBe("BUTTON")
    expect(classesOf(button)).toEqual(
      expect.arrayContaining([
        "bg-primary",
        "text-primary-foreground",
        "font-heading",
        "font-bold",
        "focus-visible:ring-ring",
      ])
    )
    expect(button.className).not.toMatch(/(^|\s)shadow/)
  })

  it("aplica disabled e mantem o anel de foco", () => {
    render(<Button disabled>Comprar</Button>)
    const button = screen.getByRole<HTMLButtonElement>("button")

    expect(button.disabled).toBe(true)
    expect(classesOf(button)).toContain("focus-visible:ring-ring")
  })

  it("com asChild renderiza um <a>", () => {
    render(
      <Button asChild>
        <a href="/produtos">Produtos</a>
      </Button>
    )
    const link = screen.getByRole("link", { name: "Produtos" })

    expect(link.tagName).toBe("A")
    expect(classesOf(link)).toContain("bg-primary")
    expect(screen.queryByRole("button")).toBeNull()
  })

  it.each([
    ["secondary", "bg-secondary"],
    ["outline", "border-border"],
    ["ghost", "hover:bg-accent"],
    ["link", "text-ring"],
    ["destructive", "bg-destructive"],
  ] as const)("variante %s usa %s", (variant, expected) => {
    render(<Button variant={variant}>x</Button>)

    expect(classesOf(screen.getByRole("button"))).toContain(expected)
  })

  it.each([
    ["sm", "h-8"],
    ["default", "h-10"],
    ["lg", "h-12"],
    ["icon", "size-10"],
  ] as const)("tamanho %s usa %s", (size, expected) => {
    render(<Button size={size}>x</Button>)

    expect(classesOf(screen.getByRole("button"))).toContain(expected)
  })
})

describe("Badge", () => {
  it.each([
    ["default", "bg-primary", "text-primary-foreground"],
    ["secondary", "bg-secondary", "text-secondary-foreground"],
    ["outline", "border-border", "text-foreground"],
    ["wholesale", "bg-wholesale", "text-wholesale-foreground"],
    ["success", "bg-success", "text-success-foreground"],
    ["warning", "bg-warning", "text-warning-foreground"],
    ["destructive", "bg-destructive", "text-destructive-foreground"],
  ] as const)("variante %s", (variant, background, text) => {
    render(<Badge variant={variant}>selo</Badge>)

    expect(classesOf(screen.getByText("selo"))).toEqual(
      expect.arrayContaining([background, text])
    )
  })
})

describe("icones", () => {
  it("Badge usa icone de 16px", () => {
    render(<Badge>selo</Badge>)

    expect(classesOf(screen.getByText("selo"))).toContain("[&>svg]:size-4")
  })
})

describe("campos", () => {
  it("Input invalido recebe a borda destrutiva", () => {
    render(<Input aria-invalid="true" aria-label="CEP" />)

    expect(classesOf(screen.getByRole("textbox"))).toContain(
      "aria-invalid:border-destructive"
    )
  })

  it("Label nomeia o Input", () => {
    render(
      <>
        <Label htmlFor="cep">CEP</Label>
        <Input id="cep" />
      </>
    )

    expect(screen.getByLabelText("CEP").tagName).toBe("INPUT")
  })

  it("Select mostra o valor escolhido no gatilho", () => {
    render(
      <Select defaultValue="p">
        <SelectTrigger aria-label="Tamanho">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="p">Pequena</SelectItem>
        </SelectContent>
      </Select>
    )

    expect(screen.getByRole("combobox").textContent).toContain("Pequena")
  })
})

describe("avisos", () => {
  it.each([
    ["default", "text-card-foreground"],
    ["destructive", "text-destructive"],
    ["success", "text-success"],
  ] as const)("Alert %s usa %s", (variant, expected) => {
    render(<Alert variant={variant}>aviso</Alert>)

    expect(classesOf(screen.getByRole("alert"))).toContain(expected)
  })

  it("Skeleton pulsa sobre superficie neutra", () => {
    const { container } = render(<Skeleton className="h-4" />)

    expect(classesOf(container.firstElementChild!)).toEqual(
      expect.arrayContaining(["animate-pulse", "bg-secondary", "h-4"])
    )
  })

  it("Toaster mostra o que toast() envia", async () => {
    render(<Toaster />)
    toast("Item adicionado")

    expect(await screen.findByText("Item adicionado")).toBeTruthy()
  })

  it("Toaster soma className e style aos do tema", async () => {
    render(<Toaster className="x" style={{ zIndex: 5 }} />)
    toast("Item atualizado")
    await screen.findByText("Item atualizado")
    const list = document.querySelector<HTMLElement>("[data-sonner-toaster]")!

    expect(classesOf(list)).toEqual(
      expect.arrayContaining(["toaster", "group", "x"])
    )
    expect(list.style.zIndex).toBe("5")
    expect(list.style.getPropertyValue("--normal-bg")).toBe("var(--popover)")
  })
})

describe("marca", () => {
  const root = path.resolve(__dirname, "../components")
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
    (file) => /\.(tsx?|css)$/.test(file)
  )

  it("ha componentes para varrer", () => {
    expect(files.length).toBeGreaterThanOrEqual(8)
  })

  it.each(files)("%s usa tokens semanticos e icones 16/20/24", (file) => {
    const source = readFileSync(path.join(root, file), "utf8")

    expect(source).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(source).not.toMatch(/(green|blue|neutral)-/)
    // icones so em 16/20/24px (size-4/5/6)
    expect(source).not.toMatch(/size-3(\.5)?(?![\w.])/)
  })
})
