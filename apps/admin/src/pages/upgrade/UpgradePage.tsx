import { Card, CardContent } from "@/components/ui/card";
import { useSubscription } from "@/hooks/useSubscription";
import { standing, UpgradeContent } from "./UpgradeContent";

export default function UpgradePage() {
  const { data: sub, isLoading, isError } = useSubscription();

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (isError || !sub) {
    return (
      <Card>
        <CardContent className="pt-5 text-sm text-muted-foreground">Could not load your plan. Refresh the page to try again.</CardContent>
      </Card>
    );
  }

  return (
    <div className="max-w-4xl space-y-4">
      <p className="text-sm font-medium">{standing(sub)}</p>
      <UpgradeContent sub={sub} />
    </div>
  );
}
