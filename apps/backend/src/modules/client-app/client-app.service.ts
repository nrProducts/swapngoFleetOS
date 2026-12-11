import { supabaseAdmin } from "../../config/supabase";
import { publicImageUrl, removeClientImage, storeClientImage } from "../../common/clientImages";
import { clientOfUser, requireClient } from "../../common/clientScope";
import { AuthContext } from "../../types";

export async function listBanners(actor: AuthContext) {
    const client = await clientOfUser(actor);
    if (!client) return [];
    const { data, error } = await supabaseAdmin
        .from("client_home_banners")
        .select("slot, image_path")
        .eq("tenant_id", client)
        .order("slot");
    if (error) throw error;
    return (data ?? []).map((row) => ({ slot: row.slot, url: publicImageUrl(row.image_path)! }));
}

async function currentPath(client: string, slot: number) {
    const { data, error } = await supabaseAdmin
        .from("client_home_banners")
        .select("image_path")
        .eq("tenant_id", client)
        .eq("slot", slot)
        .maybeSingle();
    if (error) throw error;
    return data?.image_path ?? null;
}

export async function saveBanner(actor: AuthContext, slot: number, file: Buffer) {
    const client = await requireClient(actor);
    const previous = await currentPath(client, slot);
    const path = await storeClientImage(client, "banners", `slot-${slot}`, file);
    const { error } = await supabaseAdmin.from("client_home_banners").upsert(
        { tenant_id: client, slot, image_path: path, updated_at: new Date().toISOString() },
        { onConflict: "tenant_id,slot" },
    );
    if (error) throw error;
    await removeClientImage(previous);
    return { slot, url: publicImageUrl(path)! };
}

export async function removeBanner(actor: AuthContext, slot: number) {
    const client = await requireClient(actor);
    const previous = await currentPath(client, slot);
    const { error } = await supabaseAdmin
        .from("client_home_banners").delete().eq("tenant_id", client).eq("slot", slot);
    if (error) throw error;
    await removeClientImage(previous);
}
