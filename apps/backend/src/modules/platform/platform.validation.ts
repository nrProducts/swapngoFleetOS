// Request shapes for the Super Admin API. Field names match the database so
// they pass straight through to the platform_* functions.
import { z } from "zod";

/** Optional text; an empty field means "none". */
const text = (max = 200) =>
    z.string().trim().max(max).nullish().transform((v) => (v === "" ? null : v));

const positiveInt = z.number().int().positive().max(1_000_000).nullish();
const price = z.number().nonnegative().max(1_000_000).multipleOf(0.01).nullish();
const date = z.iso.date();

const slug = z.string().trim().toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, "3 to 40 letters, numbers or hyphens.")
    .refine(
        (v) => !["admin", "api", "app", "www", "platform", "console", "auth", "static", "support"].includes(v),
        "This address is reserved.",
    );

const gstin = z.string().trim().toUpperCase()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Enter a 15-character GSTIN.")
    .or(z.literal("").transform(() => null))
    .nullish();

const profile = {
    name: z.string().trim().min(1, "Enter the business name.").max(120),
    legal_name: text(),
    gstin,
    contact_name: text(120),
    contact_email: z.email("Enter a valid email address.").max(200),
    contact_phone: text(20),
    address_line: text(300),
    city: text(80),
    state: text(80),
    pincode: text(12),
    primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #111111."),
};

const commercial = {
    plan_key: z.string().trim().min(1, "Choose a plan."),
    trial_ends_on: date.nullish(),
    billable_vehicles: z.number().int().nonnegative().max(1_000_000),
    custom_price_per_vehicle: price,
    max_vehicles_override: positiveInt,
    max_riders_override: positiveInt,
    max_staff_override: positiveInt,
    features: z.record(z.string(), z.boolean()),
};

const administrator = {
    admin_name: z.string().trim().min(1, "Enter the administrator's name.").max(120),
    admin_email: z.email("Enter a valid email address.").toLowerCase(),
};

export const addAdminSchema = z.object(administrator);

export const createClientSchema = z.object({
    ...profile,
    slug,
    status: z.enum(["trial", "active"]),
    ...commercial,
    primary_color: profile.primary_color.default("#111111"),
    billable_vehicles: commercial.billable_vehicles.default(0),
    features: commercial.features.default({}),
    ...administrator,
}).refine((v) => v.status !== "trial" || !!v.trial_ends_on, {
    path: ["trial_ends_on"],
    message: "Choose when the trial ends.",
});

export const updateClientSchema = z.object({
    ...profile,
    timezone: z.string().trim().min(1).max(60),
    status: z.literal("active"),
    ...commercial,
}).partial().strict();

export const suspendSchema = z.object({
    reason: z.string().trim().min(1, "Give a reason for suspending.").max(500),
});

export const planSchema = z.object({
    name: z.string().trim().min(1).max(60),
    description: text(500),
    price_per_vehicle: price,
    max_vehicles: positiveInt,
    max_riders: positiveInt,
    max_staff: positiveInt,
    features: z.array(z.string()),
}).partial().strict();

export const featureSchema = z.object({
    name: z.string().trim().min(1).max(80),
    description: text(500),
    is_available: z.boolean(),
}).partial().strict();

export const invoiceSchema = z.object({
    period_start: date,
    period_end: date,
    vehicle_count: z.number().int().positive().max(1_000_000),
}).refine((v) => v.period_end >= v.period_start, {
    path: ["period_end"],
    message: "The period must end on or after it starts.",
});

export const invoiceStatusSchema = z.object({
    status: z.enum(["paid", "void"]),
    paid_on: date.nullish(),
    payment_reference: text(120),
});

export const paymentSettingsSchema = z.object({
    upi_id: z.string().trim().max(100)
        .regex(/^[\w.-]{2,}@[A-Za-z][A-Za-z0-9.-]+$/, "Enter a UPI ID like name@bank.")
        .or(z.literal("").transform(() => null))
        .nullish(),
    payee_name: text(80),
    note: text(500),
}).partial().strict();

export const upgradeDecisionSchema = z.object({
    approve: z.boolean(),
    reason: text(300),
}).refine((v) => v.approve || !!v.reason, { path: ["reason"], message: "Give a reason for rejecting." });

const paging = {
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().positive().max(100).default(20),
};

export const clientListQuery = z.object({
    ...paging,
    search: z.string().trim().max(100).default(""),
    status: z.enum(["", "trial", "active", "suspended"]).default(""),
    plan: z.string().trim().max(40).default(""),
    sort: z.enum(["newest", "oldest", "name", "monthly"]).default("newest"),
});

export const invoiceListQuery = z.object({
    ...paging,
    status: z.enum(["", "issued", "paid", "void"]).default(""),
});

export const auditQuery = z.object(paging);

export const upgradeListQuery = z.object({
    ...paging,
    status: z.enum(["", "pending", "approved", "rejected"]).default(""),
});

export const slugQuery = z.object({ slug: z.string().trim().toLowerCase().min(1).max(40) });

export const idParams = z.object({ id: z.uuid("Not a valid id.") });

export const adminParams = z.object({ id: z.uuid("Not a valid id."), userId: z.uuid("Not a valid id.") });

export const brandingParams =z.object({ id: z.uuid("Not a valid id."), kind: z.enum(["logo", "icon"]) });

export const keyParams = z.object({ key: z.string().regex(/^[a-z0-9_]+$/) });

export type CreateClientInput = z.infer<typeof createClientSchema>;
export type AddAdminInput = z.infer<typeof addAdminSchema>;
