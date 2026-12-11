import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { InvoiceTable } from "@/components/InvoiceTable";
import { UpgradePayments } from "@/components/UpgradePayments";
import { Loaded, Pagination, Panel, Select } from "@/components/ui";
import { api } from "@/lib/api";
import type { Invoice, Page } from "@/lib/types";

export default function Billing() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["invoices", status, page],
    queryFn: () => api.get<Page<Invoice>>("/invoices", { status, page }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-4">
      <UpgradePayments />
      <Panel
        title="Invoices"
        flush
        action={
          <Select
            aria-label="Status"
            className="w-40"
            value={status}
            onChange={(value) => { setStatus(value); setPage(1); }}
            options={[
              { value: "", label: "All" },
              { value: "issued", label: "Unpaid" },
              { value: "paid", label: "Paid" },
              { value: "void", label: "Void" },
            ]}
          />
        }
      >
        <Loaded query={query} bare>
          {(data) => (
            <>
              <InvoiceTable invoices={data.data} showClient />
              <Pagination page={data.pagination} onChange={setPage} />
            </>
          )}
        </Loaded>
      </Panel>
    </div>
  );
}
