// App-user persistence over Supabase (multi-user).
// Auth requires Supabase; demo mode (Rajan) has no user accounts.
import crypto from "crypto";
import { getSupabase } from "./data";
import type { SafeUser } from "./types";

const ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

export function generateUserId(): string {
  let id = "";
  for (let i = 0; i < 8; i++) {
    id += ID_CHARS[crypto.randomInt(ID_CHARS.length)];
  }
  return `ML-${id}`;
}

// Full row including the secret hash (internal only).
export interface UserRow extends SafeUser {
  password_hash: string;
}

export function toSafeUser(row: UserRow): SafeUser {
  return {
    user_id: row.user_id,
    name: row.name,
    age: row.age,
    sex: row.sex,
    medical_conditions: row.medical_conditions,
    email: row.email,
    mobile_no: row.mobile_no,
    telegram_username: row.telegram_username,
    telegram_verified_until: row.telegram_verified_until,
    created_at: row.created_at,
  };
}

function normalizeTelegramUsername(username?: string | null): string | null {
  if (!username) return null;
  const trimmed = username.trim().replace(/^@/, "").toLowerCase();
  return trimmed || null;
}

export interface CreateUserInput {
  name: string;
  age: number | null;
  sex: string | null;
  medical_conditions: string | null;
  email: string;
  mobile_no: string;
  telegram_username: string | null;
  password_hash: string;
}

export async function createUser(input: CreateUserInput): Promise<SafeUser> {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Account creation requires Supabase.",
    );
  }

  const { data, error } = await supabase
    .from("app_users")
    .insert({
      user_id: generateUserId(),
      name: input.name,
      age: input.age,
      sex: input.sex,
      medical_conditions: input.medical_conditions,
      email: input.email.toLowerCase(),
      mobile_no: input.mobile_no,
      telegram_username: normalizeTelegramUsername(input.telegram_username),
      password_hash: input.password_hash,
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("An account with this email already exists.");
    }
    throw new Error(error.message);
  }

  return toSafeUser(data as UserRow);
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("app_users")
    .select("*")
    .eq("email", email.trim().toLowerCase())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as UserRow | null) ?? null;
}

export async function findUserByUserId(userId: string): Promise<UserRow | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("app_users")
    .select("*")
    .eq("user_id", userId.trim())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as UserRow | null) ?? null;
}

export async function getUserByUserId(
  userId: string,
): Promise<SafeUser | null> {
  const row = await findUserByUserId(userId);
  return row ? toSafeUser(row) : null;
}

export async function findUsersByTelegramUsername(
  username: string,
): Promise<UserRow[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const normalized = username.trim().replace(/^@/, "").toLowerCase();
  if (!normalized) return [];
  const { data, error } = await supabase
    .from("app_users")
    .select("*")
    .eq("telegram_username", normalized);
  if (error) throw new Error(error.message);
  return (data ?? []) as UserRow[];
}

export async function setTelegramVerifiedUntil(
  userId: string,
  untilIso: string,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }
  const { error } = await supabase
    .from("app_users")
    .update({ telegram_verified_until: untilIso })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

export async function clearTelegramVerification(
  userId: string,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  await supabase
    .from("app_users")
    .update({ telegram_verified_until: null })
    .eq("user_id", userId);
}
