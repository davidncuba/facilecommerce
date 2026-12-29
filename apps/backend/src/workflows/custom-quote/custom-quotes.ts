import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { CUSTOM_QUOTE_MODULE } from "../../modules/custom-quote"
import CustomQuoteModuleService from "../../modules/custom-quote/service"
import {
  CustomQuoteInput,
  CustomQuoteStatusInput,
} from "../../modules/custom-quote/validation"

type CreateInput = Omit<CustomQuoteInput, "website">

const createCustomQuoteStep = createStep(
  "create-custom-quote",
  async ({ desired_date, ...input }: CreateInput, { container }) => {
    const service =
      container.resolve<CustomQuoteModuleService>(CUSTOM_QUOTE_MODULE)
    const quote = await service.createCustomQuotes({
      ...input,
      desired_date: desired_date ? new Date(desired_date) : null,
    })
    return new StepResponse(quote, quote.id)
  },
  async (id, { container }) => {
    if (id) {
      await container
        .resolve<CustomQuoteModuleService>(CUSTOM_QUOTE_MODULE)
        .deleteCustomQuotes(id)
    }
  }
)

export const createCustomQuoteWorkflow = createWorkflow(
  "create-custom-quote",
  function (input: CreateInput) {
    return new WorkflowResponse(createCustomQuoteStep(input))
  }
)

type UpdateInput = CustomQuoteStatusInput & { id: string }

const updateCustomQuoteStatusStep = createStep(
  "update-custom-quote-status",
  async (input: UpdateInput, { container }) => {
    const service =
      container.resolve<CustomQuoteModuleService>(CUSTOM_QUOTE_MODULE)
    const { id, status } = await service.retrieveCustomQuote(input.id)
    const quote = await service.updateCustomQuotes(input)
    return new StepResponse(quote, { id, status })
  },
  async (previous, { container }) => {
    if (previous) {
      await container
        .resolve<CustomQuoteModuleService>(CUSTOM_QUOTE_MODULE)
        .updateCustomQuotes(previous)
    }
  }
)

export const updateCustomQuoteStatusWorkflow = createWorkflow(
  "update-custom-quote-status",
  function (input: UpdateInput) {
    return new WorkflowResponse(updateCustomQuoteStatusStep(input))
  }
)
