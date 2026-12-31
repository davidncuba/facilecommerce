import { defineRouteConfig } from "@medusajs/admin-sdk"
import { TruckFast } from "@medusajs/icons"
import {
  Button,
  Checkbox,
  Container,
  Heading,
  Input,
  Label,
  Switch,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import type { FreeShippingRule } from "../../../lib/shipping/free-shipping"
import { BR_REGIONS, BR_STATES } from "../../../lib/shipping/regions-br"
import { formatNumber, toastSaveError } from "../../lib/api"
import { parseNumber } from "../../lib/parse-number"
import { freeShippingFormKey } from "../../lib/queries"
import { sdk } from "../../lib/sdk"

const KEY = ["free-shipping"]

type Response = { rule: FreeShippingRule }

const RuleForm = ({ rule }: { rule: FreeShippingRule }) => {
  const queryClient = useQueryClient()
  const [enabled, setEnabled] = useState(rule.enabled)
  const [minimum, setMinimum] = useState(
    rule.min_subtotal === null ? "" : formatNumber(rule.min_subtotal)
  )
  const [startsOn, setStartsOn] = useState(rule.starts_on ?? "")
  const [endsOn, setEndsOn] = useState(rule.ends_on ?? "")
  const [states, setStates] = useState(rule.states)

  const save = useMutation({
    mutationFn: (body: FreeShippingRule) =>
      sdk.client.fetch<Response>("/admin/free-shipping", {
        method: "POST",
        body,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(KEY, data)
      toast.success("Regra de frete grátis salva.")
    },
    onError: (error) =>
      toastSaveError(error, "Não foi possível salvar a regra. Tente de novo."),
  })

  const submit = () => {
    const min_subtotal = parseNumber(minimum)
    if (Number.isNaN(min_subtotal)) {
      toast.error("Informe um valor mínimo válido.")
      return
    }
    save.mutate({
      enabled,
      min_subtotal,
      starts_on: startsOn || null,
      ends_on: endsOn || null,
      states,
    })
  }

  return (
    <form
      className="divide-y"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <div className="flex items-center gap-x-3 px-6 py-4">
        <Switch
          id="free-shipping-enabled"
          checked={enabled}
          onCheckedChange={setEnabled}
        />
        <Label htmlFor="free-shipping-enabled">Frete grátis ligado</Label>
      </div>
      <div className="grid gap-4 px-6 py-4 md:grid-cols-3">
        <div className="flex flex-col gap-y-1">
          <Label size="small" htmlFor="free-shipping-minimum">
            Valor mínimo (R$)
          </Label>
          <Input
            id="free-shipping-minimum"
            size="small"
            inputMode="decimal"
            placeholder="sem mínimo"
            value={minimum}
            onChange={(event) => setMinimum(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-y-1">
          <Label size="small" htmlFor="free-shipping-starts">
            Início
          </Label>
          <Input
            id="free-shipping-starts"
            size="small"
            type="date"
            value={startsOn}
            onChange={(event) => setStartsOn(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-y-1">
          <Label size="small" htmlFor="free-shipping-ends">
            Fim
          </Label>
          <Input
            id="free-shipping-ends"
            size="small"
            type="date"
            value={endsOn}
            onChange={(event) => setEndsOn(event.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-y-3 px-6 py-4">
        <div>
          <Heading level="h2">Estados</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Nenhum estado marcado vale para o Brasil todo.
          </Text>
        </div>
        <div className="flex flex-wrap gap-2">
          {Object.entries(BR_REGIONS).map(([region, ufs]) => (
            <Button
              key={region}
              size="small"
              variant="secondary"
              type="button"
              onClick={() => setStates([...new Set([...states, ...ufs])])}
            >
              {region}
            </Button>
          ))}
          <Button
            size="small"
            variant="transparent"
            type="button"
            onClick={() => setStates([])}
          >
            Limpar
          </Button>
        </div>
        <div className="grid grid-cols-4 gap-2 md:grid-cols-9">
          {[...BR_STATES].sort().map((uf) => (
            <div key={uf} className="flex items-center gap-x-2">
              <Checkbox
                id={`free-shipping-${uf}`}
                checked={states.includes(uf)}
                onCheckedChange={(checked) =>
                  setStates(
                    checked === true
                      ? [...states, uf]
                      : states.filter((state) => state !== uf)
                  )
                }
              />
              <Label size="small" htmlFor={`free-shipping-${uf}`}>
                {uf}
              </Label>
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-end px-6 py-4">
        <Button size="small" type="submit" isLoading={save.isPending}>
          Salvar
        </Button>
      </div>
    </form>
  )
}

const FreeShippingPage = () => {
  const { data, isError } = useQuery({
    queryKey: KEY,
    queryFn: () => sdk.client.fetch<Response>("/admin/free-shipping"),
  })

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h1">Frete grátis</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Com a regra valendo, a opção de entrega mais barata sai de graça. O
          valor mínimo compara o subtotal dos itens com desconto, sem o frete.
          As datas são inclusivas, no horário de São Paulo.
        </Text>
      </div>
      {data ? (
        <RuleForm key={freeShippingFormKey(data.rule)} rule={data.rule} />
      ) : (
        <Text size="small" className="text-ui-fg-subtle px-6 py-4">
          {isError ? "Não foi possível carregar a regra." : "Carregando..."}
        </Text>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Frete grátis",
  icon: TruckFast,
})

export default FreeShippingPage
