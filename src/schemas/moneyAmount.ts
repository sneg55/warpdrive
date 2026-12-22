import { z } from "zod";
import { MONEY_MAX_VALUE } from "@/constants/fieldLimits";

export const moneyAmount = z.number().nonnegative().max(MONEY_MAX_VALUE).multipleOf(0.01);
