import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AuditTable } from "@/components/AuditTable";
import { Loaded, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import type { AuditEntry, Page } from "@/lib/types";

export default function AuditLogs() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["audit", page],
    queryFn: () => api.get<Page<AuditEntry>>("/audit", { page }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <Loaded query={query}>
        {(data) => <Panel flush><AuditTable page={data} onPage={setPage} /></Panel>}
      </Loaded>
    </>
  );
}
