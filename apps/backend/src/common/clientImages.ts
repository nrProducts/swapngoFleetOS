/**
 * Pictures a company uploads: logo, icon, home banners and model photos. They
 * live in the public "client-branding" bucket under the company's own folder.
 */
import { randomUUID } from "node:crypto";
import multer from "multer";
import { supabaseAdmin } from "../config/supabase";
import { businessRule } from "./AppError";
import { keepTenant } from "../middleware/keepTenant";

export const BRANDING_BUCKET = "client-branding";

const images = multer({
    storage: multer.memoryStorage(),
    // Matches the bucket's file_size_limit.
    limits: { fileSize: 1024 * 1024, files: 1 },
});

export const imageUpload = { single: (field: string) => keepTenant(images.single(field)) };

/** The file's real type, from its first bytes; the browser's claim is not trusted. */
export function imageType(bytes: Buffer): { ext: string; mime: string } | null {
    if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        return { ext: "png", mime: "image/png" };
    }
    if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
        return { ext: "jpg", mime: "image/jpeg" };
    }
    if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") {
        return { ext: "webp", mime: "image/webp" };
    }
    return null;
}

export const publicImageUrl = (path: string | null) =>
    path ? supabaseAdmin.storage.from(BRANDING_BUCKET).getPublicUrl(path).data.publicUrl : null;

/** Stores an image under `clients/<id>/<folder>/` and returns its path. */
export async function storeClientImage(client: string, folder: string, name: string, file: Buffer) {
    const type = imageType(file);
    if (!type) throw businessRule("Upload a PNG, JPEG or WebP image.");
    const path = `clients/${client}/${folder}/${name}-${randomUUID()}.${type.ext}`;
    const { error } = await supabaseAdmin.storage.from(BRANDING_BUCKET).upload(path, file, { contentType: type.mime });
    if (error) throw error;
    return path;
}

export async function removeClientImage(path: string | null) {
    if (path) await supabaseAdmin.storage.from(BRANDING_BUCKET).remove([path]);
}
