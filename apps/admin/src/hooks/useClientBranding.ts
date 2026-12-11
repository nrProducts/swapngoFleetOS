import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";
import { useAuthStore } from "@/store/authStore";

export interface ClientBranding {
  name: string;
  logoUrl: string | null;
  iconUrl: string | null;
  color: string;
}

const publicUrl = (path: string | null) =>
  path ? supabase.storage.from("client-branding").getPublicUrl(path).data.publicUrl : null;

/**
 * The name, logo and colour set for this client in Super Admin, or null before
 * sign-in. The database works out the client from the login token.
 */
export function useClientBranding(): ClientBranding | null {
  const userId = useAuthStore((s) => s.user?.id);
  const { data } = useQuery({
    queryKey: ["client-branding", userId],
    enabled: !!userId,
    // So a change made in Super Admin shows on coming back to this tab.
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<ClientBranding | null> => {
      const { data, error } = await supabase.rpc("my_client_branding");
      if (error) throw error;
      const row = data?.[0];
      return row
        ? {
            name: row.name,
            logoUrl: publicUrl(row.logo_path),
            iconUrl: publicUrl(row.icon_path),
            color: row.primary_color,
          }
        : null;
    },
  });
  return userId ? (data ?? null) : null;
}
