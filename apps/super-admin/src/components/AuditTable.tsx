import { Link } from "react-router-dom";
import { Empty, Pagination, Table } from "./ui";
import { actionName, dayTime } from "@/lib/format";
import type { AuditEntry, Page } from "@/lib/types";

export function AuditTable({ page, onPage }: { page: Page<AuditEntry>; onPage: (page: number) => void }) {
  if (page.data.length === 0) return <Empty title="Nothing recorded yet" />;
  return (
    <>
      <Table head={["When", "Action", "Client", "By", "Details"]}>
        {page.data.map((entry) => (
          <tr key={entry.id}>
            <td className="whitespace-nowrap">{dayTime(entry.at)}</td>
            <td className="font-medium">{actionName(entry.action)}</td>
            <td>
              {entry.tenant_id ? <Link className="hover:underline" to={`/clients/${entry.tenant_id}`}>{entry.client_name}</Link> : "—"}
            </td>
            <td>{entry.actor_email}</td>
            <td>
              {Object.keys(entry.detail).length > 0 && (
                <details>
                  <summary className="cursor-pointer text-muted-foreground">Show</summary>
                  <pre className="mt-2 max-w-md overflow-x-auto whitespace-pre-wrap text-xs">{JSON.stringify(entry.detail, null, 2)}</pre>
                </details>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <Pagination page={page.pagination} onChange={onPage} />
    </>
  );
}
