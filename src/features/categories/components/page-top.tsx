import { PageHeader, SwitchLinks } from "@/components/ui";

/** The heading and switch shared by the two pages. */
export function PageTop({ current }: { current: "categories" | "rules" }) {
  return (
    <>
      <PageHeader title="Categories" description="What payments are filed under, and the rules that file them." />
      <div className="mb-6">
        <SwitchLinks
          label="Categories or rules"
          options={[
            { href: "/categories", label: "Categories", current: current === "categories" },
            { href: "/categories/rules", label: "Rules", current: current === "rules" },
          ]}
        />
      </div>
    </>
  );
}
