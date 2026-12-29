// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "../components/sheet"

afterEach(cleanup)

const renderSheet = () =>
  render(
    <Sheet>
      <SheetTrigger>Filtrar</SheetTrigger>
      <SheetContent side="bottom">
        <SheetTitle>Filtros</SheetTitle>
        <SheetDescription>Escolha os filtros</SheetDescription>
        <SheetClose>Ver produtos</SheetClose>
      </SheetContent>
    </Sheet>
  )

describe("Sheet", () => {
  it("fica fechado até o gatilho", () => {
    renderSheet()

    expect(screen.queryByRole("dialog")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }))

    const dialog = screen.getByRole("dialog", { name: "Filtros" })
    expect(dialog.getAttribute("data-side")).toBe("bottom")
    expect(dialog.className).toContain("bottom-0")
  })

  it("fecha pelo X e pelo SheetClose", () => {
    renderSheet()

    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }))
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }))
    expect(screen.queryByRole("dialog")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }))
    fireEvent.click(screen.getByRole("button", { name: "Ver produtos" }))
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})
