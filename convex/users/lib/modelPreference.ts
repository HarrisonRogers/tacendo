import { z } from "zod";

// Shared by the settings form and users.mutations.preferences.setDefaultModel.
// An empty model clears the preference, so the app default is used.
export const defaultModelForm = z.object({
  model: z.string().trim().max(256, "Choose a model from the list."),
});
