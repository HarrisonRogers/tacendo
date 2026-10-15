import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from 'convex/react'
import { api } from '@convex/_generated/api'
import type { FunctionReturnType } from 'convex/server'
import ModelProviderIcon from '../modelProviderIcon'
import type { ChatSession } from '../../../hooks/useChatSessions'
import { chatModel } from '../../../lib/historyMessages'
import { withReasoningControl, type ReasoningControl, type ReasoningValue } from '../../../lib/reasoning'

type ListedModel = NonNullable<FunctionReturnType<typeof api.models.queries.catalog.list>>['models'][number]
type CatalogModel = ListedModel & { reasoning: ReasoningControl | null }

const NO_EFFORTS: string[] = []

// The first of the models that's still offered, if any.
function offeredModel(catalog: { key: string }[], ...keys: (string | null | undefined)[]) {
  return keys.find(key => key && catalog.some(model => model.key === key)) ?? undefined
}

type ModelCatalogOptions = {
  // Visitors only get the models offered for free messages, with each model's
  // own reasoning setting.
  guestMode: boolean
  // The chat on screen, which opens on the model it last used.
  shown: ChatSession
  // The user's saved default model, if any.
  defaultModel?: string | null
}

// The models that can be chosen, the one selected, and its reasoning effort.
export function useModelCatalog({ guestMode, shown, defaultModel }: ModelCatalogOptions) {
  const defaultModelRef = useRef(defaultModel)
  defaultModelRef.current = defaultModel
  const shownRef = useRef(shown)
  shownRef.current = shown
  const [models, setModels] = useState<CatalogModel[]>([])
  // Shown to visitors, locked, so they can see what connecting a wallet unlocks.
  const [lockedModels, setLockedModels] = useState<CatalogModel[]>([])
  const [selectedModel, setSelectedModel] = useState('')
  const [appDefaultModel, setAppDefaultModel] = useState('')
  const [reasoningSelections, setReasoningSelections] = useState<Record<string, ReasoningValue>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // The stored catalog (convex/models): undefined while loading, null before
  // its first refresh. Convex pushes changes, so there's nothing to retry.
  const catalog = useQuery(api.models.queries.catalog.list)

  // The models as the composer lists them.
  const composerModels = useMemo(() => [
    ...models.map(model => ({
      ...model,
      // Free messages can't include images, whatever the model reads.
      tag: [model.privacy, ...(model.acceptsImages && !guestMode ? ['Images'] : [])].join(' · '),
      icon: <ModelProviderIcon modelId={model.key} />,
    })),
    ...lockedModels.map(model => ({
      ...model,
      locked: true,
      icon: <ModelProviderIcon modelId={model.key} />,
    })),
  ], [models, lockedModels, guestMode])

  // Reruns only when the stored catalog changes (convex/models), never per load.
  useEffect(() => {
    if (catalog === undefined) return
    const all = catalog?.models.map(withReasoningControl) ?? []
    // Visitors only see the models offered for free messages.
    const offered = guestMode ? all.filter(model => model.guestAllowed) : all
    // Visitors start on the cheapest, unless the app default is offered.
    const cheapest = offered.reduce<typeof offered[number] | undefined>((best, model) =>
      !best || model.inputPrice + model.outputPrice < best.inputPrice + best.outputPrice ? model : best, undefined)
    const fallback = offeredModel(offered, catalog?.defaultModel) ?? (guestMode ? cheapest : offered[0])?.key ?? ''
    setError(!all.length
      ? 'No chat models are currently available. They’ll appear here once they’re back.'
      : offered.length ? null : 'Free messages aren’t available right now. Connect your wallet to chat.')
    setModels(offered)
    setLockedModels(guestMode ? all.filter(model => !model.guestAllowed) : [])
    setAppDefaultModel(fallback)
    // The shown chat's last model, else the current choice, else the default.
    setSelectedModel(current => offeredModel(
      offered,
      chatModel(shownRef.current.chat.messages),
      current,
      defaultModelRef.current,
    ) ?? fallback)
    setLoading(false)
  }, [catalog, guestMode])

  // Each chat opens on the model it last used. A new chat, or one whose model
  // is no longer offered or was saved before models were recorded, opens on
  // the default. Before the catalog loads, its own effect picks the model.
  useEffect(() => {
    if (!models.length) return
    setSelectedModel(offeredModel(models, chatModel(shown.chat.messages), defaultModelRef.current) ?? appDefaultModel)
  }, [shown])

  // A default saved from settings applies to the composer straight away.
  const appliedDefaultRef = useRef(defaultModel)
  useEffect(() => {
    if (defaultModel === appliedDefaultRef.current) return
    appliedDefaultRef.current = defaultModel
    const preferred = defaultModel || appDefaultModel
    if (models.some(model => model.key === preferred)) setSelectedModel(preferred)
  }, [defaultModel, appDefaultModel, models])

  const selected = models.find(model => model.key === selectedModel)
  // Free messages use each model's own reasoning setting.
  const reasoning = guestMode ? undefined : selected?.reasoning
  const selectedReasoning = reasoning
    ? reasoning.options.find(option => option.value === reasoningSelections[selectedModel])
      ?? reasoning.options.find(option => option.value === reasoning.defaultValue)
    : undefined

  const selectEffort = (label: string) => {
    const option = reasoning?.options.find(option => option.label === label)
    if (option) setReasoningSelections(current => ({ ...current, [selectedModel]: option.value }))
  }

  // The request body for a reply from a model, at the effort chosen for it
  // (or the given one).
  const requestOptionsFor = (modelKey: string, label?: string) => {
    const model = models.find(model => model.key === modelKey)
    const control = guestMode ? undefined : model?.reasoning
    const option = control
      ? control.options.find(option => label !== undefined
        ? option.label === label : option.value === reasoningSelections[modelKey])
        ?? control.options.find(option => option.value === control.defaultValue)
      : undefined
    return {
      model: modelKey,
      ...(option ? { effort: option.value } : {}),
    }
  }

  return {
    models,
    composerModels,
    loading,
    error,
    selectedModel,
    selectModel: setSelectedModel,
    selected,
    efforts: reasoning?.options.map(option => option.label) ?? NO_EFFORTS,
    selectedEffort: selectedReasoning?.label,
    selectEffort,
    // The model reasons, but its effort can't be chosen.
    reasoningAutomatic: Boolean(selected?.reasons && !reasoning),
    requestOptionsFor,
  }
}

