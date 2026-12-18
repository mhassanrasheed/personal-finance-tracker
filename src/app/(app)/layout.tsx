import { AppShell } from "@/components/layout";
import { requireSession, SignOutButton } from "@/features/auth";

/** Everything inside (app) needs a signed-in user. */
export default async function SignedInLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return <AppShell footer={<SignOutButton />}>{children}</AppShell>;
}
