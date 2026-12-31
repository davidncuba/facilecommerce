"use client"

import { useSyncExternalStore } from "react"

/**
 * Linhas do carrinho com quantidade alterada que o servidor ainda não tem
 * (esperando a pausa nos cliques ou salvando). Enquanto houver alguma, o frete
 * e os totais na tela são de antes.
 */
const pending = new Set<string>()
const listeners = new Set<() => void>()

const emit = () => {
  for (const listener of listeners) listener()
}

export function markLinePending(lineId: string) {
  if (pending.has(lineId)) return
  pending.add(lineId)
  emit()
}

export function clearLinePending(lineId: string) {
  if (!pending.delete(lineId)) return
  emit()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const snapshot = () => pending.size > 0

/** `true` enquanto alguma linha tem quantidade por salvar. */
export function useCartPending(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false)
}
