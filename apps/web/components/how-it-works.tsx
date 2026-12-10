import { readClosedHelp } from "@/lib/guide";
import { HELP } from "./help-content";
import { HowItWorksBox } from "./how-it-works-box";

/** Quadro "Como funciona" da área, aberto até a pessoa recolher (lembrado por cookie, sem piscar). */
export async function HowItWorks({ area }: { area: string }) {
  const entry = HELP[area];
  if (!entry) return null;
  const closed = (await readClosedHelp()).includes(area);
  return <HowItWorksBox area={area} entry={entry} initialOpen={!closed} />;
}
