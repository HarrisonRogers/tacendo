import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from 'convex/react'
import { api } from '@convex/_generated/api'
import type { FunctionReturnType } from 'convex/server'
import ModelProviderIcon from '../modelProviderIcon'
import type { ChatSession } from '../../../hooks/useChatSessions'
import { chatModel } from '../../../lib/historyMessages'
import { withReasoningControl, type ReasoningControl, type ReasoningValue } from '../../../lib/reasoning'

export type ListedCatalog = FunctionReturnType<typeof api.models.queries.catalog.list>
type ListedModel = NonNullable<ListedCatalog>['models'][number]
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
  // The catalog the page loaded with, shown until the live query answers.
  // The live query waits for the Convex connection, which waits on sign-in.
  initialCatalog?: ListedCatalog
}

// What the composer offers from a catalog.
function offeredCatalog(catalog: ListedCatalog, guestMode: boolean) {
  const all: CatalogModel[] = catalog?.models.map(withReasoningControl) ?? []
  // Visitors only see the models offered for free messages.
  const models = guestMode ? all.filter(model => model.guestAllowed) : all
  // Visitors start on the cheapest, unless the app default is offered.
  const cheapest = models.reduce<CatalogModel | undefined>((best, model) =>
    !best || model.inputPrice + model.outputPrice < best.inputPrice + best.outputPrice ? model : best, undefined)
  return {
    models,
    // Shown to visitors, locked, so they can see what connecting a wallet unlocks.
    lockedModels: guestMode ? all.filter(model => !model.guestAllowed) : [],
    appDefaultModel: offeredModel(models, catalog?.defaultModel) ?? (guestMode ? cheapest : models[0])?.key ?? '',
    error: !all.length
      ? 'No chat models are currently available. They’ll appear here once they’re back.'
      : models.length ? null : 'Free messages aren’t available right now. Connect your wallet to chat.',
  }
}

const NO_MODELS: CatalogModel[] = []

// The models as the composer lists them.
function composerModelsFor({ models, lockedModels }: ReturnType<typeof offeredCatalog>, guestMode: boolean) {
  return [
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
  ]
}

// The signed-in user's saved default model, kept on this device so the
// skeleton can show it before the account loads.
const SAVED_DEFAULT_KEY = 'defaultModel'

function readSavedDefault() {
  try {
    return localStorage.getItem(SAVED_DEFAULT_KEY)
  } catch {
    return null
  }
}

function writeSavedDefault(model: string | null) {
  try {
    if (model) localStorage.setItem(SAVED_DEFAULT_KEY, model)
    else localStorage.removeItem(SAVED_DEFAULT_KEY)
  } catch {
    // Storage blocked; the skeleton shows the app default instead.
  }
}

// The model picker as a new chat first shows it, for the skeleton that
// covers the workspace while the session loads.
export function skeletonModelPicker(catalog: ListedCatalog, guestMode: boolean) {
  const offered = offeredCatalog(catalog, guestMode)
  const selectedModel = offeredModel(offered.models, guestMode ? null : readSavedDefault()) ?? offered.appDefaultModel
  const selected = offered.models.find(model => model.key === selectedModel)
  const reasoning = guestMode ? undefined : selected?.reasoning
  return {
    models: composerModelsFor(offered, guestMode),
    selectedModel,
    efforts: reasoning?.options.map(option => option.label) ?? NO_EFFORTS,
    selectedEffort: reasoning?.options.find(option => option.value === reasoning.defaultValue)?.label,
    reasoningAutomatic: Boolean(selected?.reasons && !reasoning),
  }
}

// The models that can be chosen, the one selected, and its reasoning effort.
export function useModelCatalog({ guestMode, shown, defaultModel, initialCatalog }: ModelCatalogOptions) {
  const defaultModelRef = useRef(defaultModel)
  defaultModelRef.current = defaultModel
  const shownRef = useRef(shown)
  shownRef.current = shown
  // The stored catalog (convex/models): undefined while loading, null before
  // its first refresh. Convex pushes changes, so there's nothing to retry.
  const liveCatalog = useQuery(api.models.queries.catalog.list)
  const catalog = liveCatalog === undefined ? initialCatalog : liveCatalog
  // Recomputed only when the catalog changes, never per render.
  const offered = useMemo(() => catalog === undefined ? undefined : offeredCatalog(catalog, guestMode), [catalog, guestMode])
  const models = offered?.models ?? NO_MODELS
  const appDefaultModel = offered?.appDefaultModel ?? ''
  const loading = offered === undefined
  const error = offered?.error ?? null
  // The shown chat's last model, else the current choice, else the default.
  const pickModel = (current?: string) => offered && (offeredModel(
    offered.models,
    chatModel(shownRef.current.chat.messages),
    current,
    defaultModelRef.current,
  ) ?? offered.appDefaultModel)
  const [selectedModel, setSelectedModel] = useState(() => pickModel() ?? '')
  const [reasoningSelections, setReasoningSelections] = useState<Record<string, ReasoningValue>>({})

  const composerModels = useMemo(() => offered ? composerModelsFor(offered, guestMode) : [], [offered, guestMode])

  // Undefined until the account loads.
  useEffect(() => {
    if (!guestMode && defaultModel !== undefined) writeSavedDefault(defaultModel)
  }, [guestMode, defaultModel])

  // Keeps the selection offered when the catalog changes (convex/models),
  // including when the live catalog replaces the one the page loaded with.
  useEffect(() => {
    if (offered) setSelectedModel(current => pickModel(current) ?? current)
  }, [offered])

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

