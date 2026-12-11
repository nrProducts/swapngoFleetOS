import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useQuery } from "@/lib/useQuery";
import * as api from "@/services/api/clientOps";

/** A change that refreshes the lists it touches once it succeeds. */
function useChange<T>(fn: (input: T) => Promise<unknown>, keys: QueryKey[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => keys.forEach((queryKey) => qc.invalidateQueries({ queryKey })),
  });
}

export const usePaymentSettings = () =>
  useQuery({ queryKey: ["payment-settings"], queryFn: api.fetchPaymentSettings });
export const useSavePaymentSettings = () => useChange(api.savePaymentSettings, [["payment-settings"]]);

export const usePaymentClaims = (enabled = true) =>
  useQuery({ queryKey: ["payment-claims"], queryFn: api.fetchPaymentClaims, enabled });
const CLAIM_KEYS = [["payment-claims"], ["payments"], ["invoices"], ["bookings"], ["users"]];
export const useConfirmClaim = () => useChange(api.confirmPaymentClaim, CLAIM_KEYS);
export const useRejectClaim = () =>
  useChange(({ id, reason }: { id: string; reason: string }) => api.rejectPaymentClaim(id, reason), CLAIM_KEYS);

export const useParts = (enabled = true) => useQuery({ queryKey: ["parts"], queryFn: api.fetchParts, enabled });
export const useSavePart = () =>
  useChange(({ id, input }: { id?: string; input: api.PartInput }) => api.savePart(id, input), [["parts"]]);
export const useMoveStock = () =>
  useChange(({ partId, move }: { partId: string; move: api.StockMove }) => api.moveStock(partId, move),
    [["parts"], ["job-cards"]]);

export const useJobCards = () => useQuery({ queryKey: ["job-cards"], queryFn: api.fetchJobCards });
export const useCreateJobCard = () => useChange(api.createJobCard, [["job-cards"]]);
export const useJobCardStep = () =>
  useChange(
    ({ id, step, billRider }: { id: string; step: "approve" | "cancel" | "complete"; billRider?: boolean }) =>
      step === "approve" ? api.approveJobCard(id)
        : step === "cancel" ? api.cancelJobCard(id)
          : api.completeJobCard(id, !!billRider),
    [["job-cards"], ["payments"], ["invoices"], ["users"]],
  );

export const useBanners = () => useQuery({ queryKey: ["banners"], queryFn: api.fetchBanners });
export const useSaveBanner = () =>
  useChange(({ slot, file }: { slot: number; file: File }) => api.saveBanner(slot, file), [["banners"]]);
export const useRemoveBanner = () => useChange(api.removeBanner, [["banners"]]);

export const useReportSummary = (from: string, to: string) =>
  useQuery({ queryKey: ["client-report", from, to], queryFn: () => api.fetchReportSummary(from, to) });
