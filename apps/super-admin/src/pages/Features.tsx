import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Dialog, DialogFooter, Field, Loaded, Notice, Panel, Table, Toggle } from "@/components/ui";
import { api } from "@/lib/api";
import { useFormErrors } from "@/lib/useSave";
import type { Feature } from "@/lib/types";

export default function Features() {
  const query = useQuery({ queryKey: ["features"], queryFn: () => api.get<Feature[]>("/features") });
  const [editing, setEditing] = useState<Feature | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const available = useFormErrors(
    (input: { key: string; is_available: boolean }) =>
      api.patch(`/features/${input.key}`, { is_available: input.is_available }),
    { failed: "Could not update the feature", saved: "Feature updated" },
  );
  const rename = useFormErrors(async () => {
    await api.patch(`/features/${editing!.key}`, { name, description });
    setEditing(null);
  }, { failed: "Could not update the feature", saved: "Feature updated" });

  return (
    <>
      {available.error && <div className="mb-3"><Notice tone="danger">{available.error.message}</Notice></div>}
      <Loaded query={query}>
        {(features) => (
          <Panel flush>
            <Table head={["Feature", "App", "In plans", "Clients with own choice", "Available", ""]}>
              {features.map((feature) => (
                <tr key={feature.key}>
                  <td>
                    <p className="font-medium">{feature.name}</p>
                    <p className="text-xs text-muted-foreground">{feature.description || feature.key}</p>
                  </td>
                  <td>{feature.app === "both" ? "Admin and rider" : feature.app === "admin" ? "Admin" : "Rider"}</td>
                  <td className="capitalize">{feature.is_core ? "All (core)" : feature.plans.join(", ") || "None"}</td>
                  <td>{feature.override_count}</td>
                  <td>
                    <Toggle
                      label={`${feature.name} available`}
                      checked={feature.is_available}
                      disabled={feature.is_core || available.isPending}
                      onChange={(on) => available.mutate({ key: feature.key, is_available: on })}
                    />
                  </td>
                  <td className="text-right">
                    <Button variant="ghost" size="sm" onClick={() => { rename.reset(); setName(feature.name); setDescription(feature.description ?? ""); setEditing(feature); }}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
              Switching a feature off here turns it off for every client. Their data is kept. A new feature is added with
              the code that provides it.
            </p>
          </Panel>
        )}
      </Loaded>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={`Edit ${editing?.name ?? ""}`}>
        <form onSubmit={(e) => { e.preventDefault(); rename.mutate(undefined); }} className="space-y-4">
          {rename.error && <Notice tone="danger">{rename.error.message}</Notice>}
          <Field label="Name">
            {(p) => <input {...p} className="field" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Field label="Description">
            {(p) => <textarea {...p} className="field h-24" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />}
          </Field>
          <DialogFooter>
            <Button variant="soft" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" busy={rename.isPending}>Save</Button>
          </DialogFooter>
        </form>
      </Dialog>
    </>
  );
}
