"use server";

import { revalidatePath } from "next/cache";
import { requireManager } from "@/lib/session";
import { newPairCode } from "@/lib/robot";

const done = () => revalidatePath("/robot");

/** Sure orders entered by themselves, or every order waits in the POS. */
export async function setRobotAuto(form: FormData) {
  const { supabase } = await requireManager();
  const { error } = await supabase.from("cafe_settings").update({ robot_auto: form.get("on") === "1" }).eq("id", true);
  if (error) throw new Error(error.message);
  done();
}

/** A new tablet with a one-time 6-digit code (15 minutes) to type into Cups Robot. */
export async function pairTablet(form: FormData) {
  const { supabase } = await requireManager();
  const name = String(form.get("name") ?? "").trim().slice(0, 40) || "Tablet";
  // Codes that were never used are cleared, so a code can't be guessed for long.
  await supabase.from("robot_devices").delete().is("token_hash", null).lt("pair_expires", new Date().toISOString());
  for (let i = 0; i < 3; i++) {
    const { error } = await supabase
      .from("robot_devices")
      .insert({ name, pair_code: newPairCode(), pair_expires: new Date(Date.now() + 15 * 60_000).toISOString() });
    if (!error) return done();
    if (error.code !== "23505") throw new Error(error.message);
  }
  throw new Error("Try again");
}

/** The tablet stops sending orders (its token no longer works). */
export async function removeTablet(form: FormData) {
  const { supabase } = await requireManager();
  const { error } = await supabase.from("robot_devices").delete().eq("id", String(form.get("id")));
  if (error) throw new Error(error.message);
  done();
}

/** A name matched to the wrong item: the next order with it waits for a person again. */
export async function forgetAlias(form: FormData) {
  const { supabase } = await requireManager();
  const { error } = await supabase.from("delivery_aliases").delete().eq("id", String(form.get("id")));
  if (error) throw new Error(error.message);
  done();
}
