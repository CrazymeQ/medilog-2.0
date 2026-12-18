import { getSupabase } from "./data";

export const MAX_SESSION_MS = 15 * 60 * 1000;
export const IDLE_TIMEOUT_MS = 3 * 60 * 1000;

export function isSessionLive(
  session: TelegramSessionState | null | undefined,
  now = Date.now(),
): boolean {
  if (!session || !session.userId) return false;
  if (typeof session.sessionStartedAt !== "number") return false;
  if (typeof session.lastActivityAt !== "number") return false;
  if (now - session.sessionStartedAt > MAX_SESSION_MS) return false;
  if (now - session.lastActivityAt > IDLE_TIMEOUT_MS) return false;
  return true;
}

export async function touchSession(
  chatId: number,
  session: TelegramSessionState,
): Promise<TelegramSessionState> {
  const updated: TelegramSessionState = {
    ...session,
    lastActivityAt: Date.now(),
  };
  await saveTelegramSession(chatId, updated);
  return updated;
}

export function startSessionFields(now = Date.now()) {
  return { sessionStartedAt: now, lastActivityAt: now };
}

export type TelegramPendingAction =
  | { type: "document"; fileId: string; mimeType: string; memberHint?: string }
  | { type: "share"; minutes?: number }
  | { type: "records" }
  | { type: "meds" }
  | { type: "labs" }
  | { type: "profile" }
  | { type: "doc"; docId: string };

export interface TelegramDraftRegistration {
  name?: string;
  age?: number | null;
  sex?: string | null;
  medical_conditions?: string | null;
  email?: string;
  mobile_no?: string;
  telegram_username?: string | null;
}

export type TelegramSessionMode =
  | "live"
  | "password"
  | "select_profile"
  | "share_validity"
  | "select_document"
  | "login_identifier"
  | "login_password"
  | "reg_name"
  | "reg_age"
  | "reg_sex"
  | "reg_conditions"
  | "reg_email"
  | "reg_mobile"
  | "reg_username"
  | "reg_password";

export interface TelegramSessionState {
  mode: TelegramSessionMode;
  userId?: string;
  userName?: string;
  sessionStartedAt?: number;
  lastActivityAt?: number;
  loginUserId?: string;
  loginUserName?: string;
  candidates?: { user_id: string; name: string }[];
  docList?: { id: string; title: string }[];
  pending?: TelegramPendingAction;
  draft?: TelegramDraftRegistration;
}

export async function getTelegramSession(
  chatId: number,
): Promise<TelegramSessionState | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("telegram_sessions")
    .select("state")
    .eq("chat_id", chatId)
    .maybeSingle();
  if (error || !data) return null;
  return (data.state as TelegramSessionState) ?? null;
}

export async function saveTelegramSession(
  chatId: number,
  state: TelegramSessionState,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  const { error } = await supabase.from("telegram_sessions").upsert({
    chat_id: chatId,
    state,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error("[MediLog] Could not save telegram session:", error.message);
  }
}

export async function clearTelegramSession(chatId: number): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  await supabase.from("telegram_sessions").delete().eq("chat_id", chatId);
}
