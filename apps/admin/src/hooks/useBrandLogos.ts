import logoIcon from "@/assets/logo-icon.png";
import logoWordmarkGreen from "@/assets/logo-wordmark-green.svg";
import logoMark from "@/assets/logo-mark.svg";
import { useClientBranding } from "@/hooks/useClientBranding";

/**
 * The console's name and logos. Signed in, they are the client's own from Super
 * Admin; a null image means the client has not uploaded that one. Before
 * sign-in they are the brand-green SwapNgo originals, in BOTH themes: the night
 * variants (headlight on) are reserved for the rider app's Home hero card.
 */
export function useBrandLogos(): {
  name: string;
  icon: string | null;
  wordmark: string | null;
  mark: string | null;
} {
  const client = useClientBranding();
  if (!client) return { name: "Swapngo", icon: logoIcon, wordmark: logoWordmarkGreen, mark: logoMark };
  return { name: client.name, icon: client.iconUrl, wordmark: client.logoUrl, mark: client.iconUrl };
}
