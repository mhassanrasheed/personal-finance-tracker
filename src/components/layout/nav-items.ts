import { ArrowLeftRight, CalendarRange, CreditCard, Gauge, PiggyBank, HandCoins, Split, Landmark, LayoutDashboard, ListChecks, Plane, Repeat, Send, Upload, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

/** Single list of top-level sections. Adding a feature = add a route file + one entry here. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/review", label: "Review", icon: ListChecks },
  { href: "/budgets", label: "Budgets", icon: Gauge },
  { href: "/subscriptions", label: "Subscriptions", icon: Repeat },
  { href: "/savings", label: "Savings", icon: PiggyBank },
  { href: "/tax-year", label: "Tax year", icon: CalendarRange },
  { href: "/trips", label: "Trips", icon: Plane },
  { href: "/remittances", label: "Remittances", icon: Send },
  { href: "/cards", label: "Cards", icon: CreditCard },
  { href: "/loans", label: "Loans", icon: HandCoins },
  { href: "/shared-bills", label: "Shared bills", icon: Split },
  { href: "/accounts", label: "Accounts", icon: Landmark },
  { href: "/import", label: "Import", icon: Upload },
];

export function isActive(href: string, pathname: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
