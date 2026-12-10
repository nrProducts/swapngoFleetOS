import { useQuery } from "@/lib/useQuery";
import * as api from "@/services/api/audit";

export function useAuditLogs(filters: api.AuditLogFilters, options?: { enabled?: boolean }) {
  return useQuery({ queryKey: ["audit-logs", filters], queryFn: () => api.fetchAuditLogs(filters), enabled: options?.enabled ?? true });
}
