// Telegram Bot API helpers (no external SDK — plain fetch).
const API_BASE = "https://api.telegram.org";

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
}

interface TelegramFile {
  file_id: string;
  file_unique_id: string;
  file_size?: number;
  file_path?: string;
}

export const BOT_COMMANDS = [
  { command: "start", description: "Open main menu" },
  { command: "register", description: "Create a MediLog account" },
  { command: "login", description: "Sign in to MediLog" },
  { command: "records", description: "View your saved records" },
  { command: "meds", description: "View your medicines" },
  { command: "labs", description: "View your lab results" },
  { command: "share", description: "Create a doctor-share QR" },
  { command: "profile", description: "View your profile" },
  { command: "logout", description: "Log out of this Telegram session" },
  { command: "help", description: "Show help" },
];

export async function telegramGetFile(
  token: string,
  fileId: string,
): Promise<TelegramApiResponse<TelegramFile>> {
  const url = `${API_BASE}/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`;
  const res = await fetch(url);
  return (await res.json()) as TelegramApiResponse<TelegramFile>;
}

export async function telegramDownloadFile(
  token: string,
  filePath: string,
): Promise<Buffer> {
  const url = `${API_BASE}/file/bot${token}/${encodeURIComponent(filePath)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Telegram file download failed (${res.status}).`);
  }
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function telegramSendMessage(
  token: string,
  chatId: number,
  text: string,
  opts?: {
    replyMarkup?: Record<string, unknown>;
    replyToMessageId?: number;
  },
): Promise<void> {
  const url = `${API_BASE}/bot${token}/sendMessage`;
  const payload: Record<string, unknown> = { chat_id: chatId, text };
  if (opts?.replyMarkup) payload.reply_markup = opts.replyMarkup;
  if (opts?.replyToMessageId) payload.reply_to_message_id = opts.replyToMessageId;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      description?: string;
    } | null;
    throw new Error(
      `Telegram sendMessage failed (${res.status}): ${body?.description ?? "unknown error"}`,
    );
  }
}

export async function telegramSendPhoto(
  token: string,
  chatId: number,
  photo: Buffer,
  caption?: string,
  opts?: { replyMarkup?: Record<string, unknown>; replyToMessageId?: number },
): Promise<void> {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append(
    "photo",
    new Blob([new Uint8Array(photo)], { type: "image/png" }),
    "qr.png",
  );
  if (caption) form.append("caption", caption);
  if (opts?.replyMarkup) form.append("reply_markup", JSON.stringify(opts.replyMarkup));
  if (opts?.replyToMessageId)
    form.append("reply_to_message_id", String(opts.replyToMessageId));

  const res = await fetch(`${API_BASE}/bot${token}/sendPhoto`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      description?: string;
    } | null;
    throw new Error(
      `Telegram sendPhoto failed (${res.status}): ${body?.description ?? "unknown error"}`,
    );
  }
}

export async function telegramSendDocument(
  token: string,
  chatId: number,
  file: Buffer,
  filename: string,
  caption?: string,
  opts?: { replyMarkup?: Record<string, unknown>; replyToMessageId?: number },
): Promise<void> {
  const cleaned = filename.replace(/[^a-zA-Z0-9._-]/g, "_") || "document";
  const safeName = cleaned.toLowerCase().endsWith(".pdf")
    ? cleaned
    : `${cleaned}.pdf`;
  const mimeType = safeName.toLowerCase().endsWith(".pdf")
    ? "application/pdf"
    : "application/octet-stream";

  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append(
    "document",
    new Blob([new Uint8Array(file)], { type: mimeType }),
    safeName,
  );
  if (caption) form.append("caption", caption);
  if (opts?.replyMarkup) form.append("reply_markup", JSON.stringify(opts.replyMarkup));
  if (opts?.replyToMessageId)
    form.append("reply_to_message_id", String(opts.replyToMessageId));

  const res = await fetch(`${API_BASE}/bot${token}/sendDocument`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      description?: string;
    } | null;
    const desc = body?.description ?? "unknown error";
    console.error(`[MediLog] Telegram sendDocument failed (${res.status}): ${desc}`);
    throw new Error(`Telegram sendDocument failed (${res.status}): ${desc}`);
  }
}

export async function telegramDeleteMessage(
  token: string,
  chatId: number,
  messageId: number,
): Promise<void> {
  const res = await fetch(`${API_BASE}/bot${token}/deleteMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, message_id: messageId }),
  });
  if (!res.ok) {
    throw new Error(`Telegram deleteMessage failed (${res.status}).`);
  }
}

export async function telegramAnswerCallbackQuery(
  token: string,
  callbackQueryId: string,
  text?: string,
): Promise<void> {
  const res = await fetch(`${API_BASE}/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      callback_query_id: callbackQueryId,
      ...(text ? { text } : {}),
    }),
  });
  if (!res.ok) {
    console.error(`[MediLog] answerCallbackQuery failed (${res.status})`);
  }
}

export async function telegramSetMyCommands(token: string): Promise<void> {
  const res = await fetch(`${API_BASE}/bot${token}/setMyCommands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ commands: BOT_COMMANDS }),
  });
  if (!res.ok) {
    console.error(`[MediLog] setMyCommands failed (${res.status})`);
  }
}
