import { buttonClass, cardClass } from "@/components/ui";
import { STARLING_SCOPES } from "@/data";
import type { ConnectionSummary } from "@/domain/connections";
import { ENABLE_BANKING_BANKS, enableBankingReady, monzoConfigFromEnv } from "../server/deps";
import { enableBankingStart, MONZO_START, STARLING_FORM } from "./labels";
import { StarlingConnectForm } from "./starling-connect-form";

const Code = ({ children }: { children: React.ReactNode }) => <code className="font-mono text-xs wrap-anywhere">{children}</code>;

/** A bank you sign in to on its own page. `setup` says what to do first when the app isn't ready for it. */
function SignInBank({ name, href, connected, setup, children }: { name: string; href: string; connected: boolean; setup: React.ReactNode | null; children: React.ReactNode }) {
  return (
    <li className="p-4 sm:px-5">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-sm font-medium">{name}</h3>
        {setup ? (
          <p className="text-sm text-muted">Needs setting up first</p>
        ) : (
          <a href={href} className={buttonClass({ variant: "secondary" })}>
            {connected ? "Sign in again" : `Connect ${name}`}
          </a>
        )}
      </div>
      <details className="mt-1 text-sm">
        <summary className="w-fit cursor-pointer py-1 text-xs text-secondary hover:text-ink">{setup ? "How to set it up" : "How it works"}</summary>
        <p className="mt-1 max-w-2xl text-muted">{setup ?? children}</p>
      </details>
    </li>
  );
}

/** Every bank the app can connect to, whether to add it or to sign in again. */
export function ConnectBanks({ connections }: { connections: ConnectionSummary[] }) {
  const live = connections.filter((c) => c.status !== "disabled");
  const starling = live.find((c) => c.integration === "starling_pat");
  const monzoSetup = monzoConfigFromEnv() ? null : (
    <>
      Create an OAuth client at developers.monzo.com (confidential, redirect URL <Code>http://localhost:3000/api/connect/monzo/callback</Code>), put its id and secret in{" "}
      <Code>.env</Code> as <Code>MONZO_CLIENT_ID</Code> and <Code>MONZO_CLIENT_SECRET</Code>, and restart the app.
    </>
  );
  const enableBankingSetup = enableBankingReady() ? null : (
    <>
      Run the app with <Code>npm run dev:https</Code> and <Code>APP_ORIGIN=https://localhost:3000</Code>, then register an application in the Enable Banking Control Panel (redirect
      URL <Code>https://localhost:3000/api/connect/enable-banking/callback</Code>). Put its id and the path to its <Code>.pem</Code> key in <Code>.env</Code> as{" "}
      <Code>ENABLE_BANKING_APP_ID</Code> and <Code>ENABLE_BANKING_PRIVATE_KEY_PATH</Code>, and restart the app. Until then, use CSV import for this bank.
    </>
  );

  return (
    <section aria-labelledby="connect">
      <h2 id="connect" className="text-base font-medium">
        Connect a bank
      </h2>
      <p className="mt-1 mb-3 text-sm text-muted">Access is read-only. The app can never move money or see your bank password.</p>
      <ul className={`divide-y divide-line ${cardClass}`}>
        <SignInBank name="Monzo" href={MONZO_START} connected={live.some((c) => c.integration === "monzo_api")} setup={monzoSetup}>
          You sign in on Monzo&rsquo;s own page, then approve access in the Monzo app. Accounts you already imported from Monzo CSVs are taken over, without duplicates.
        </SignInBank>
        {Object.entries(ENABLE_BANKING_BANKS).map(([id, { label }]) => (
          <SignInBank
            key={id}
            name={label}
            href={enableBankingStart(id)}
            connected={live.some((c) => c.integration === "enable_banking" && c.institutionId === id)}
            setup={enableBankingSetup}
          >
            You sign in on your bank&rsquo;s own page, through Enable Banking (Open Banking). Access lasts up to 90 days, then you sign in again. Your CSV history is kept, and the live
            connection takes over from the day after your last import.
          </SignInBank>
        ))}
        <li id={STARLING_FORM} className="scroll-mt-20 p-4 sm:px-5 md:scroll-mt-4">
          <h3 className="mb-3 text-sm font-medium">Starling</h3>
          <StarlingConnectForm scopes={STARLING_SCOPES} reconnect={Boolean(starling)} />
        </li>
      </ul>
    </section>
  );
}
