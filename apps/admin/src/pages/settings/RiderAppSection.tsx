import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/common/CopyButton";
import { useBanners, useRemoveBanner, useSaveBanner } from "@/hooks/useClientOps";
import { riderAppUrl } from "@/lib/riderApp";
import { toastError, toastSuccess } from "@/lib/toastHelpers";
import { ApiError } from "@/services/api/httpClient";

export default function RiderAppSection() {
  const { data: banners = [] } = useBanners();
  const save = useSaveBanner();
  const remove = useRemoveBanner();

  const upload = (slot: number, file: File | undefined) => {
    if (!file) return;
    if (file.size > 1024 * 1024) {
      toastError(new ApiError("Choose an image under 1 MB.", 400), "Picture too large");
      return;
    }
    save.mutate({ slot, file }, {
      onSuccess: () => toastSuccess("Banner saved"),
      onError: (err) => toastError(err, "Could not save the banner"),
    });
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Share your rider app</CardTitle>
          <CardDescription>Add a rider under Users first; then send them this link.</CardDescription>
        </CardHeader>
        <CardContent>
          {riderAppUrl ? (
            <div className="flex items-center gap-2">
              <a className="truncate text-sm font-medium text-primary underline" href={riderAppUrl} target="_blank" rel="noreferrer">
                {riderAppUrl}
              </a>
              <CopyButton value={riderAppUrl} label="rider app link" />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">The rider app address is not set up for this site yet.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Home banners</CardTitle>
          <CardDescription>Up to 3 pictures at the top of your riders' home screen. PNG, JPEG or WebP, under 1 MB.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((slot) => {
            const banner = banners.find((b) => b.slot === slot);
            return (
              <div key={slot} className="space-y-2">
                <div className="flex aspect-[2/1] items-center justify-center overflow-hidden rounded-lg border border-dashed border-border">
                  {banner ? (
                    <img src={banner.url} alt={`Banner ${slot}`} className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-xs text-muted-foreground">Slot {slot} is empty</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <label className="cursor-pointer">
                      {banner ? "Change" : "Upload"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          upload(slot, e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </Button>
                  {banner && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(slot, { onError: (err) => toastError(err, "Could not remove the banner") })}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
