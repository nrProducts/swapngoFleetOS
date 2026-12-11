import { useSearchParams } from "react-router-dom";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import PaymentsPage from "@/pages/payments/PaymentsPage";
import DepositsPage from "@/pages/deposits/DepositsPage";
import RefundsPage from "@/pages/refunds/RefundsPage";
import { useAuthStore } from "@/store/authStore";
import { hasModule } from "@/lib/permissions";

/** Money in, money held and money back, as three tabs of one page. */
const TABS = [
  { key: "payments", label: "Payments", module: "payments", Page: PaymentsPage },
  { key: "deposits", label: "Deposits", module: "refunds", Page: DepositsPage },
  { key: "refunds", label: "Refunds", module: "refunds", Page: RefundsPage },
] as const;

export default function MoneyPage() {
  const user = useAuthStore((s) => s.user);
  const [params, setParams] = useSearchParams();
  const allowed = TABS.filter((t) => user?.role === "admin" || (!!user && hasModule(user, t.module)));
  const active = allowed.find((t) => t.key === params.get("tab")) ?? allowed[0];
  if (!active) return null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {allowed.length > 1 && (
        <Tabs value={active.key} onValueChange={(tab) => setParams({ tab }, { replace: true })}>
          <TabsList>
            {allowed.map((t) => <TabsTrigger key={t.key} value={t.key}>{t.label}</TabsTrigger>)}
          </TabsList>
        </Tabs>
      )}
      <div className="min-h-0 flex-1">
        <active.Page />
      </div>
    </div>
  );
}
