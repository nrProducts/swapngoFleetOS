import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useQuery } from "@/lib/useQuery";
import * as api from "@/services/api/fleetSetup";

export function useHubs() {
  return useQuery({ queryKey: ["hubs"], queryFn: api.fetchHubs });
}

/** Adds a hub, or saves one when an id is given. The vehicle form's hub list is refreshed too. */
export function useSaveHub() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: api.HubInput }) =>
      id ? api.updateHub(id, input) : api.createHub(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hubs"] });
      qc.invalidateQueries({ queryKey: ["hub-options"] });
    },
  });
}

export function useFleetModels() {
  return useQuery({ queryKey: ["fleet-models"], queryFn: api.fetchFleetModels });
}

/** Adds a model, or saves one when an id is given. The vehicle form's model list is refreshed too. */
export function useSaveFleetModel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input, photo }: { id?: string; input: api.FleetModelInput; photo?: File | null }) => {
      const model = id ? await api.updateFleetModel(id, input) : await api.createFleetModel(input);
      if (photo) await api.uploadModelPhoto(model.id, photo);
      return model;
    },
    // Settled, not success: a model can be saved even when its photo is refused.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["fleet-models"] });
      qc.invalidateQueries({ queryKey: ["vehicle-model-options"] });
    },
  });
}
