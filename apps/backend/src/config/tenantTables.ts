/**
 * Every table and view that carries tenant_id, and so is read and written for
 * one client at a time through `supabaseAdmin` (see tenantScope.ts).
 *
 * Kept in step with the database by tests/isolation/tenant-data.test.mjs, which
 * reads this file and fails if a table gains or loses tenant_id without it.
 *
 * Shared by every client and therefore NOT listed: the permission and feature
 * catalogues, notification_types, notification_events, the platform and saas
 * tables, payment_webhook_events, referral_identity_marks,
 * retention_*, telematics_manual_runs, swap_stations,
 * swap_station_qis_ids.
 */
export const TENANT_TABLES: readonly string[] = [
    "attendance_records", "audit_logs", "billing_cycle_settings", "booking_cancellations", "bookings",
    "cancellation_tiers", "client_home_banners", "client_payment_settings", "consent_notices",
    "consent_records", "damage_disputes", "damages", "data_principal_requests", "deposits",
    "external_statement_lines", "external_statements", "finance_periods", "fleet_km_baseline", "fleet_km_settings",
    "gst_settings", "holidays", "hubs", "incidents", "invoice_items", "invoice_series", "invoices", "job_cards",
    "kyc_documents", "leave_requests", "leave_types", "legal_acceptances", "legal_documents",
    "maintenance_tickets", "notification_deliveries", "notification_messages",
    "notification_subscribers", "part_movements", "parts", "payment_allocations", "payment_claims",
    "payment_orders", "payment_transactions", "pii_access_log", "plans", "pre_bookings", "pricing_rules",
    "purchase_bill_lines", "purchase_bills", "referral_card_redemptions", "referral_programs",
    "referral_reward_cards", "referrals", "refunds", "rental_distance", "rental_feedback",
    "rental_original_documents", "rental_originals", "rental_returns", "rental_settlements",
    "rental_vehicle_assignments", "rentals", "return_recovery_settings", "rider_profiles",
    "staff_profiles", "subscription_adjustments", "subscription_pauses", "subscription_periods",
    "request_error_logs", "subscriptions", "support_ticket_messages", "support_tickets", "tax_documents", "user_addresses",
    "user_comments", "user_devices", "user_permission_overrides", "user_related_persons", "users",
    "vehicle_control_commands", "vehicle_daily_activity", "vehicle_damage_notes", "vehicle_disposals",
    "vehicle_distance_daily", "vehicle_documents", "vehicle_model_media", "vehicle_models",
    "vehicle_odometer_daily", "vehicle_telemetry", "vehicles", "vendors", "web_push_subscriptions",
];

/** Views that expose tenant_id (20261216110000). */
export const TENANT_VIEWS: readonly string[] = [
    "v_current_consents", "v_invoice_balances", "v_ledger_postings", "v_ledger_unbalanced",
    "v_razorpay_unsettled", "v_rental_current_vehicle", "v_subscription_current_period",
    "v_vehicle_availability",
];
