export const reasoningValues = ['low', 'medium', 'high'] as const;
export type ReasoningValue = typeof reasoningValues[number];

export type ReasoningControl = {
  options: { value: ReasoningValue; label: string }[];
  defaultValue: ReasoningValue;
};

export const standardReasoningControl: ReasoningControl = {
  options: [
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
  ],
  defaultValue: 'low',
};

// Adds the effort control to a catalog model that advertises reasoning_effort.
export function withReasoningControl<T extends { supportsReasoningEffort: boolean }>(model: T) {
  return { ...model, reasoning: model.supportsReasoningEffort ? standardReasoningControl : null };
}
