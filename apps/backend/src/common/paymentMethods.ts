import { supabaseAdmin } from "../config/supabase";
import { businessRule } from "./AppError";
import { clientOfRider } from "./clientScope";

/** Stops an online (Razorpay) order when the rider's company has turned it off. */
export async function assertOnlinePaymentAllowed(riderId: string): Promise<void> {
    const client = await clientOfRider(riderId);
    if (!client) return;
    const { data, error } = await supabaseAdmin
        .from("client_payment_settings")
        .select("razorpay_enabled")
        .eq("tenant_id", client)
        .maybeSingle();
    if (error) throw error;
    if (data && !data.razorpay_enabled) {
        throw businessRule("Online payment is not available. Choose another way to pay.");
    }
}
