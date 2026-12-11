import { useEffect } from "react";
import { useClientBranding } from "@/hooks/useClientBranding";
import { brandVariables, type ThemeMode } from "@/lib/brandTheme";

/** Puts the client's colour, page title and tab icon on the whole document. */
export function useApplyClientBranding(mode: ThemeMode) {
  const branding = useClientBranding();

  useEffect(() => {
    if (!branding) return;
    const root = document.documentElement;
    const vars = brandVariables(branding.color, mode);
    for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);

    const title = document.title;
    document.title = `${branding.name} — Admin Console`;

    const icons = [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')].map((link) => ({
      link,
      href: link.href,
      type: link.type,
    }));
    if (branding.iconUrl) {
      for (const { link } of icons) {
        link.removeAttribute("type");
        link.href = branding.iconUrl;
      }
    }

    // Signing out goes back to the platform's own look.
    return () => {
      for (const key of Object.keys(vars)) root.style.removeProperty(key);
      document.title = title;
      for (const { link, href, type } of icons) {
        link.href = href;
        link.type = type;
      }
    };
  }, [branding, mode]);
}
