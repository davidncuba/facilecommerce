"use client"

import {
  Dialog,
  DialogPanel,
  DialogTitle,
  Transition,
  TransitionChild,
} from "@headlessui/react"
import { Menu, X } from "lucide-react"
import { Fragment } from "react"

import useToggleState from "@lib/hooks/use-toggle-state"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { type NavItem, STORE_SECTIONS } from "@modules/layout/nav-items"

const MENU_ITEMS: NavItem[] = [
  { label: "Início", href: "/" },
  ...STORE_SECTIONS,
  { label: "Minha conta", href: "/account" },
  { label: "Carrinho", href: "/cart" },
]

const iconButton =
  "inline-flex size-10 items-center justify-center rounded-md text-foreground transition-colors hover:bg-accent outline-none focus-visible:ring-2 focus-visible:ring-ring"

const SideMenu = () => {
  const { state: isOpen, open, close } = useToggleState()

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Abrir menu"
        className={iconButton}
        data-testid="nav-menu-button"
      >
        <Menu className="size-6" aria-hidden />
      </button>

      <Transition show={isOpen} as={Fragment}>
        <Dialog as="div" className="relative z-[75]" onClose={close}>
          <TransitionChild
            as={Fragment}
            enter="ease-out duration-200"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-150"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div
              className="fixed inset-0 bg-foreground/40"
              data-testid="side-menu-backdrop"
            />
          </TransitionChild>

          <div className="fixed inset-y-0 left-0 flex w-full max-w-xs">
            <TransitionChild
              as={Fragment}
              enter="transform transition ease-out duration-200"
              enterFrom="-translate-x-full"
              enterTo="translate-x-0"
              leave="transform transition ease-in duration-150"
              leaveFrom="translate-x-0"
              leaveTo="-translate-x-full"
            >
              <DialogPanel
                className="flex h-full w-full flex-col border-r border-border bg-background shadow-md"
                data-testid="nav-menu-popup"
              >
                <div className="flex h-16 items-center justify-between border-b border-border px-4">
                  <DialogTitle className="font-heading text-lg font-bold">
                    Menu
                  </DialogTitle>
                  <button
                    type="button"
                    onClick={close}
                    aria-label="Fechar menu"
                    className={iconButton}
                    data-testid="close-menu-button"
                  >
                    <X className="size-6" aria-hidden />
                  </button>
                </div>
                <nav aria-label="Menu" className="flex-1 overflow-y-auto p-2">
                  <ul className="flex flex-col">
                    {MENU_ITEMS.map((item) => (
                      <li key={item.href}>
                        <LocalizedClientLink
                          href={item.href}
                          prefetch={item.prefetch}
                          onClick={close}
                          className="flex h-12 items-center rounded-md px-3 font-heading text-base font-semibold text-foreground transition-colors hover:bg-accent"
                          data-testid={`${item.href.replace("/", "") || "home"}-link`}
                        >
                          {item.label}
                        </LocalizedClientLink>
                      </li>
                    ))}
                  </ul>
                </nav>
              </DialogPanel>
            </TransitionChild>
          </div>
        </Dialog>
      </Transition>
    </>
  )
}

export default SideMenu
