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
