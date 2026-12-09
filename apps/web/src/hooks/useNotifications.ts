import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useQuery } from "@/lib/useQuery";
import * as api from "@/services/api/notifications";

export function useNotificationLog(filters: api.NotificationFilters, options?: { enabled?: boolean }) {
  return useQuery({ queryKey: ["notifications", filters], queryFn: () => api.fetchNotifications(filters), enabled: options?.enabled ?? true });
}

export function useBroadcastNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: api.BroadcastInput) => api.broadcastNotification(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}
