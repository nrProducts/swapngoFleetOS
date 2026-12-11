import { useState } from "react";
import { Download } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useReportSummary } from "@/hooks/useClientOps";
import { usePageSubtitle } from "@/hooks/usePageSubtitle";
import { fetchReportList, type ReportList } from "@/services/api/clientOps";
import { toastError, toastSuccess } from "@/lib/toastHelpers";
import { toCsv } from "@/lib/csv";

/** Today in India, as YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const rupees = (n: number) => `₹${Number(n).toLocaleString("en-IN")}`;

const LISTS: { value: ReportList; label: string }[] = [
  { value: "riders", label: "Riders joined" },
  { value: "bookings", label: "Bookings" },
  { value: "payments", label: "Payments" },
];

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-2xl font-bold">{value}</p>
      </CardContent>
    </Card>
  );
}

export default function DailyReportPage() {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const { data, isError } = useReportSummary(from, to);

  usePageSubtitle("The day's summary, the rider journey and lists to download.");

  const download = async (list: ReportList) => {
    try {
      const rows = await fetchReportList(list, from, to);
      if (!rows.length) return toastSuccess("Nothing to download", "There is nothing in this list for these dates.");
      const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${list}_${from}_to_${to}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toastError(err, "Could not download the list");
    }
  };

  const funnel = data?.funnel;
  const steps = funnel
    ? [
        { label: "Signed up", count: funnel.signups },
        { label: "KYC verified", count: funnel.kyc_verified },
        { label: "Booked", count: funnel.booked },
        { label: "Renewed", count: funnel.renewed },
      ]
    : [];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5"><Label htmlFor="from">From</Label>
          <Input id="from" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="to">To</Label>
          <Input id="to" type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} /></div>
      </div>

      {isError && <p className="text-sm text-destructive">Could not load the report.</p>}

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="New riders" value={data?.new_riders ?? "—"} />
        <Stat label="Bookings" value={data?.bookings ?? "—"} />
        <Stat label="Handed over" value={data?.pickups ?? "—"} />
        <Stat label="Returned" value={data?.returns ?? "—"} />
        <Stat label="Money collected" value={data ? rupees(data.collected) : "—"} />
      </div>

      {data && Object.keys(data.collected_by_method).length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Collected by method</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            {Object.entries(data.collected_by_method).map(([method, amount]) => (
              <div key={method} className="flex justify-between text-sm"><span className="capitalize">{method}</span><span>{rupees(amount)}</span></div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Rider journey (all time)</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {steps.map((s) => (
            <div key={s.label}>
              <div className="flex justify-between text-sm"><span>{s.label}</span><span>{s.count}</span></div>
              <div className="h-2 rounded-full bg-secondary">
                <div className="h-2 rounded-full bg-primary"
                  style={{ width: `${funnel?.signups ? Math.min(100, (s.count / funnel.signups) * 100) : 0}%` }} />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Download for these dates</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {LISTS.map((l) => (
            <Button key={l.value} variant="outline" onClick={() => void download(l.value)}>
              <Download className="h-4 w-4" /> {l.label}
            </Button>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
