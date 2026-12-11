import { BarChart3, CreditCard, History, LayoutGrid, Palette, Settings, ToggleRight, Users } from "lucide-react";

// `name` is also the ?tab= value other screens link to. The page title and the
// line under it, in the top bar, come from here too.
export const CLIENT_TABS = [
  { name: "Overview", icon: LayoutGrid, about: "The client at a glance." },
  { name: "Branding", icon: Palette, about: "Their logo and colour in the admin and rider apps." },
  { name: "Subscription", icon: CreditCard, about: "Trial, plan, price, limits and invoices." },
  { name: "Features", icon: ToggleRight, about: "What this client can use." },
  { name: "Users and memberships", icon: Users, about: "Who can manage this client." },
  { name: "Usage analytics", icon: BarChart3, about: "How much of their limits they use." },
  { name: "Audit logs", icon: History, about: "Every change made to this client." },
  { name: "Settings", icon: Settings, about: "Business, contact and address details." },
];

export const clientTab = (name: string | null) => CLIENT_TABS.find((t) => t.name === name) ?? CLIENT_TABS[0]!;
