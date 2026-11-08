"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import * as store from "@/lib/watchlists/store";

export type FormState = { error: string } | null;

const SIGN_IN: FormState = { error: "Sign in to save watchlists." };

export async function createWatchlist(_state: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return SIGN_IN;
  const result = await store.createWatchlist(user.id, form.get("name"));
  if ("error" in result) return result;
  redirect(`/watchlists/${result.slug}`);
}

export async function renameWatchlist(_state: FormState, form: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) return SIGN_IN;
  const result = await store.renameWatchlist(form.get("id"), form.get("name"));
  if ("error" in result) return result;
  redirect(`/watchlists/${result.slug}`);
}

export async function deleteWatchlist(_state: FormState, form: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) return SIGN_IN;
  const result = await store.deleteWatchlist(form.get("id"));
  if ("error" in result) return result;
  redirect("/watchlists");
}
