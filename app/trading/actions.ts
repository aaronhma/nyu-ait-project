"use server";

import { getCurrentUser } from "@/lib/auth";
import {
  cancelPaperOrder,
  closePaperPosition,
  placePaperOrder,
  type TradeResult,
} from "@/lib/trading/paper";

const SIGN_IN: TradeResult = { error: "Sign in to trade." };

export async function placeOrder(order: unknown): Promise<TradeResult> {
  const user = await getCurrentUser();
  return user ? placePaperOrder(user.id, order) : SIGN_IN;
}

export async function closePosition(position: unknown): Promise<TradeResult> {
  const user = await getCurrentUser();
  return user ? closePaperPosition(user.id, position) : SIGN_IN;
}

export async function cancelOrder(orderId: unknown): Promise<TradeResult> {
  const user = await getCurrentUser();
  return user ? cancelPaperOrder(user.id, orderId) : SIGN_IN;
}
