import { Chip } from "@/components/app/bits";
import { TIER } from "./ruleDisplay";

export const TierChip = ({ tier }: { tier: number }) => <Chip tone={TIER[tier].tone}><span title={TIER[tier].long}>{TIER[tier].short}</span></Chip>;
