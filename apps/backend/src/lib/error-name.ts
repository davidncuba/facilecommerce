/** Só o nome do erro, para o log: a mensagem pode ter dados pessoais. */
export const errorName = (error: unknown) => {
  const name = (error as { name?: unknown })?.name
  return typeof name === "string" && /^\w+$/.test(name) ? name : "Error"
}
