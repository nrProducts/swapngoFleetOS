import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { Empty, Loaded, Pagination, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { actionName, dayTime } from "@/lib/format";
import type { AuditEntry, Page } from "@/lib/types";

const text = (value: unknown) => (value === null ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value));

/** One client's audit log, newest first. */
export function Activity({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["audit", id, page],
    queryFn: () => api.get<Page<AuditEntry>>(`/clients/${id}/audit`, { page }),
  });
  return (
    <Loaded query={query}>
      {(data) => (
        <Panel flush>
          {data.data.length === 0 ? (
            <Empty title="Nothing recorded yet" />
          ) : (
            <>
              <ol className="p-5">
                {data.data.map((entry, index) => (
                  <li key={entry.id} className="relative flex gap-3 pb-5 last:pb-0">
                    {/* The line joins this entry to the one under it. */}
                    {index < data.data.length - 1 && <span className="absolute bottom-0 left-4 top-8 w-px bg-border" aria-hidden />}
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                      <History className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <p className="text-sm font-semibold">{actionName(entry.action)}</p>
                        <time className="text-xs text-muted-foreground">{dayTime(entry.at)}</time>
                      </div>
                      <p className="text-xs text-muted-foreground">by {entry.actor_email}</p>
                      {Object.keys(entry.detail).length > 0 && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Details</summary>
                          <dl className="mt-2 max-w-2xl space-y-1 rounded-lg bg-muted px-3 py-2 text-xs">
                            {Object.entries(entry.detail).map(([key, value]) => (
                              <div key={key} className="flex gap-3">
                                <dt className="w-40 shrink-0 text-muted-foreground">{key.replace(/_/g, " ")}</dt>
                                <dd className="min-w-0 break-words font-medium">{text(value)}</dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
              <Pagination page={data.pagination} onChange={setPage} />
            </>
          )}
        </Panel>
      )}
    </Loaded>
  );
}
