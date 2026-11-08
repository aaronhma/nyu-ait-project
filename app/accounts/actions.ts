"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { resetPaperAccount, type TradeResult } from "@/lib/trading/paper";

export async function resetPaper(accountId: unknown): Promise<TradeResult> {
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to manage your accounts." };
  const result = await resetPaperAccount(user.id, accountId);
  if ("ok" in result) {
    // Every page that shows cash, positions or the journal.
    revalidatePath("/accounts");
    revalidatePath("/portfolio");
  }
  return result;
}
