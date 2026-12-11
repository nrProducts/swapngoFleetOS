import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchSubscription, sendUpgradePayment } from "@/services/api/subscription";
import { TRIAL_ENDED_EVENT } from "@/services/api/httpClient";
import { useAuthStore } from "@/store/authStore";

export function useSubscription() {
  const userId = useAuthStore((s) => s.user?.id);
  const query = useQuery({
    queryKey: ["subscription", userId],
    enabled: !!userId,
    queryFn: fetchSubscription,
    // So an approval or an ended trial shows without signing in again.
    refetchOnWindowFocus: true,
    refetchInterval: (q) => (q.state.data?.blocked || q.state.data?.request?.status === "pending" ? 60_000 : false),
  });

  // The trial can end while the app is open: the next refused request says so.
  const { refetch } = query;
  useEffect(() => {
    const check = () => void refetch();
    window.addEventListener(TRIAL_ENDED_EVENT, check);
    return () => window.removeEventListener(TRIAL_ENDED_EVENT, check);
  }, [refetch]);

  return query;
}

export function useSendUpgradePayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: sendUpgradePayment,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["subscription"] }),
  });
}
