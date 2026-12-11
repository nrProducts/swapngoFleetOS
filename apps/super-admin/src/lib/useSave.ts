import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";
import { toastError, toastSuccess } from "./toast";

/**
 * A save that refreshes what is on screen, reports the outcome as a toast and
 * exposes per-field errors.
 */
export function useFormErrors<TInput, TResult>(
  work: (input: TInput) => Promise<TResult>,
  messages?: { failed: string; saved?: string },
) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: work,
    onSuccess: () => {
      if (messages?.saved) toastSuccess(messages.saved);
      return queryClient.invalidateQueries();
    },
    onError: (err) => toastError(err, messages?.failed ?? "Could not save"),
  });
  const fields: Record<string, string> = mutation.error instanceof ApiError ? mutation.error.fields : {};
  return Object.assign(mutation, { fields });
}
