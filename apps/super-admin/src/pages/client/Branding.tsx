import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bike, ImageIcon, LayoutDashboard, Upload, Users } from "lucide-react";
import { BrandColorPicker } from "@/components/BrandColorPicker";
import { buttonClass, Field, Notice, Panel, Spinner } from "@/components/ui";
import { uploadBranding } from "@/lib/api";
import { brandShades } from "@/lib/brandShades";
import { cn } from "@/lib/format";
import { toastError, toastSuccess } from "@/lib/toast";
import { SaveBar, usePatch } from "./parts";
import type { Client, ClientDetail } from "@/lib/types";

const IMAGES = [
  { kind: "logo", title: "Logo", use: "Top of the admin app menu" },
  { kind: "icon", title: "Icon", use: "Browser tab and rider app" },
] as const;

export function Branding({ detail }: { detail: ClientDetail }) {
  const { client } = detail;
  const queryClient = useQueryClient();
  const [color, setColor] = useState(client.primary_color);
  const save = usePatch(client.id);
  const upload = useMutation({
    mutationFn: ({ kind, file }: { kind: "logo" | "icon"; file: File }) => uploadBranding(client.id, kind, file),
    onSuccess: () => {
      toastSuccess("Image uploaded");
      return queryClient.invalidateQueries();
    },
    onError: (err) => toastError(err, "Could not upload the image"),
  });

  return (
    <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
      <div className="space-y-4">
        <Panel title="Logo and icon" description="PNG, JPEG or WebP, up to 1 MB. A picture is saved as soon as you choose it.">
          <div className="grid gap-4 sm:grid-cols-2">
            {IMAGES.map(({ kind, title, use }) => {
              const url = client[`${kind}_url`];
              const busy = upload.isPending && upload.variables?.kind === kind;
              return (
                <div key={kind} className="flex items-center gap-4 rounded-lg border border-border p-3">
                  <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-dashed border-border bg-muted">
                    {busy ? <Spinner className="h-5 w-5" /> : url ? (
                      <img src={url} alt={`Current ${kind}`} className="max-h-16 max-w-16 object-contain" />
                    ) : (
                      <ImageIcon className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="mb-2 text-xs text-muted-foreground">{use}</p>
                    <label className={cn(buttonClass("soft", "cursor-pointer focus-within:ring-2 focus-within:ring-ring", "sm"), upload.isPending && "pointer-events-none opacity-50")}>
                      <Upload className="h-3.5 w-3.5" /> {url ? "Replace" : "Upload"}
                      <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" disabled={upload.isPending}
                        onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate({ kind, file }); e.target.value = ""; }} />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
          {upload.error && <div className="mt-4"><Notice tone="danger">{upload.error.message}</Notice></div>}
        </Panel>

        <Panel title="Colour" description="Used for the menu and main buttons in this client's apps.">
          <form onSubmit={(e) => { e.preventDefault(); save.mutate({ primary_color: color }); }} className="space-y-4">
            <Field label="Primary colour">
              {(p) => <BrandColorPicker {...p} value={color} onChange={setColor} preview={false} />}
            </Field>
            <SaveBar save={save} note={color.toLowerCase() === client.primary_color.toLowerCase() ? undefined : "Not saved yet"} />
          </form>
        </Panel>
      </div>

      <Preview client={client} color={color} />
    </div>
  );
}

/** A sketch of both apps with the chosen colour, saved or not. */
function Preview({ client, color }: { client: Client; color: string }) {
  const { gradient, text } = brandShades(color);
  const fill = { backgroundImage: gradient, color: text };
  const mark = client.icon_url ?? client.logo_url;
  const brand = (
    <div className="flex min-w-0 items-center gap-2">
      {mark ? <img src={mark} alt="" className="h-6 w-6 shrink-0 rounded-md object-contain" /> : <span className="h-6 w-6 shrink-0 rounded-md" style={fill} />}
      <span className="truncate text-xs font-semibold">{client.name}</span>
    </div>
  );

  return (
    <Panel title="Preview" description="How the apps will look.">
      <p className="mb-2 text-xs font-medium text-muted-foreground">Admin app</p>
      <div className="flex gap-2 rounded-xl bg-background p-2" aria-hidden>
        <div className="w-2/5 min-w-0 space-y-1.5 rounded-lg bg-card p-2">
          {brand}
          <div className="flex items-center gap-2 rounded-full px-2.5 py-1.5 text-xs font-semibold" style={fill}>
            <LayoutDashboard className="h-3.5 w-3.5" /> Dashboard
          </div>
          {[{ icon: Bike, label: "Vehicles" }, { icon: Users, label: "Riders" }].map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center gap-2 px-2.5 py-1 text-xs text-muted-foreground">
              <Icon className="h-3.5 w-3.5" /> {label}
            </div>
          ))}
        </div>
        <div className="min-w-0 flex-1 space-y-2 py-1">
          <div className="flex justify-end">
            <span className="rounded-full px-3 py-1 text-[0.6875rem] font-semibold" style={fill}>Add rider</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="h-12 rounded-lg bg-card" />
            <div className="h-12 rounded-lg bg-card" />
          </div>
          <div className="h-14 rounded-lg bg-card" />
        </div>
      </div>

      <p className="mb-2 mt-4 text-xs font-medium text-muted-foreground">Rider app</p>
      <div className="mx-auto max-w-[15rem] space-y-2 rounded-[1.75rem] border border-border bg-background p-3" aria-hidden>
        <div className="rounded-2xl bg-card p-2">{brand}</div>
        <div className="h-20 rounded-2xl bg-card" />
        <div className="rounded-full py-2 text-center text-xs font-semibold" style={fill}>Pay now</div>
      </div>
    </Panel>
  );
}
