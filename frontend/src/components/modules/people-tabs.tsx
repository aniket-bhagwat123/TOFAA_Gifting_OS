import { Building2, Users } from "lucide-react";
import { Tab, TabBar } from "@/components/ui/tab-bar";
import { cn } from "@/lib/utils";

// Phones (under 768px): an iPhone-style segmented control, the full width with two equal halves.
const SEGMENTED = "max-md:w-full max-md:!rounded-full max-md:[&_a]:min-h-10 max-md:[&_a]:flex-1 max-md:[&_a]:justify-center max-md:[&_a]:!rounded-full max-md:[&_a]:text-sm max-md:[&_a]:px-2";

/** People and Groups live under one sidebar entry; these tabs switch between them. */
export function PeopleTabs({ active, counts, className }: { active: string; counts?: { recipients?: number; groups?: number }; className?: string }) {
  return <TabBar label="People and groups" wrapperClassName="max-md:w-full" className={cn(className, SEGMENTED)}>
    <Tab variant="solid" href="/recipients" active={active === "recipients"} icon={<Users size={16} />} count={counts?.recipients}>Recipients</Tab>
    <Tab variant="solid" href="/recipient-groups" active={active === "recipient-groups"} icon={<Building2 size={16} />} count={counts?.groups}>Groups</Tab>
  </TabBar>;
}
