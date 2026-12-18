import { extractDocumentFromImage } from "@/lib/extract";
import {
  getDocumentsForUser,
  saveRecord,
  updateDocumentExtraction,
  updateDocumentFile,
} from "@/lib/data";
import { computeVerificationStatus } from "@/lib/verification";
import { resolveMemberForUser } from "@/lib/family";
import { getB2PresignedUrl, downloadFromB2, isB2Configured, uploadToB2 } from "@/lib/b2";
import { hashPassword, verifyPassword } from "@/lib/auth";
import {
  clearTelegramVerification,
  createUser,
  findUserByEmail,
  findUsersByTelegramUsername,
  findUserByUserId,
  setTelegramVerifiedUntil,
} from "@/lib/users";
import {
  ALLOWED_SHARE_MINUTES,
  createShareLink,
  validityLabel,
} from "@/lib/share";
import { generateQrPng } from "@/lib/qr";
import {
  telegramAnswerCallbackQuery,
  telegramDeleteMessage,
  telegramDownloadFile,
  telegramGetFile,
  telegramSendDocument,
  telegramSendMessage,
  telegramSendPhoto,
  telegramSetMyCommands,
} from "@/lib/telegram";
import {
  clearTelegramSession,
  getTelegramSession,
  saveTelegramSession,
  isSessionLive,
  touchSession,
  startSessionFields,
  type TelegramDraftRegistration,
  type TelegramPendingAction,
  type TelegramSessionState,
} from "@/lib/telegram-session";
import type { Document, DocumentType, ExtractedDocument } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VERIFICATION_MINUTES = 15;

interface TelegramPhoto {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  file_size?: number;
}

interface TelegramDocument {
  file_id: string;
  file_unique_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

interface TelegramFrom {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  username?: string;
}

interface TelegramChat {
  id: number;
}

interface TelegramMessage {
  message_id: number;
  chat: TelegramChat;
  from?: TelegramFrom;
  text?: string;
  caption?: string;
  photo?: TelegramPhoto[];
  document?: TelegramDocument;
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

interface TelegramCallbackQuery {
  id: string;
  from?: TelegramFrom;
  message?: TelegramMessage;
  data?: string;
}

const HELP_TEXT =
  "👋 Welcome to MediLog!\n\n" +
  "Tap a button below, or use commands:\n" +
  "• /register — create a MediLog account\n" +
  "• /login — sign in\n" +
  "• /records — view your saved records\n" +
  "• /meds — view your medicines\n" +
  "• /labs — view your lab results\n" +
  "• /share — create an expiring QR link\n" +
  "• /profile — view your profile\n" +
  "• /logout — log out\n\n" +
  "Send a photo or PDF of a prescription / lab report to add it to your record.";

function kbInline(rows: { text: string; callback_data: string }[][]) {
  return { inline_keyboard: rows };
}

function kbReply(rows: string[][]) {
  return {
    keyboard: rows.map((r) => r.map((t) => ({ text: t }))),
    resize_keyboard: true,
    is_persistent: true,
  };
}

const UNAUTH_INLINE_KB = kbInline([
  [
    { text: "🔐 Login", callback_data: "cb_login" },
    { text: "📝 Register", callback_data: "cb_register" },
  ],
  [{ text: "❓ Help", callback_data: "cb_help" }],
]);
const UNAUTH_REPLY_KB = kbReply([["Login", "Register", "Help"]]);
const MAIN_REPLY_KB = kbReply([
  ["Records", "Meds", "Labs"],
  ["Share", "Profile", "Logout"],
]);
const DOC_ACTIONS_KB = kbInline([
  [
    { text: "⬅️ Back to Records", callback_data: "cb_records" },
    { text: "🔗 Share QR", callback_data: "cb_share" },
  ],
]);

function docActionsKb(docId?: string) {
  const rows: { text: string; callback_data: string }[][] = [
    [
      { text: "⬅️ Back to Records", callback_data: "cb_records" },
      { text: "🔗 Share QR", callback_data: "cb_share" },
    ],
  ];
  if (docId) {
    rows.push([
      {
        text: "🔄 Retry AI Extraction",
        callback_data: `cb_retry_extract:${docId}`,
      },
    ]);
  }
  return kbInline(rows);
}
const HUB_ACTIONS_KB = (docs: Document[]) => {
  const rows: { text: string; callback_data: string }[][] = docs
    .slice(0, 8)
    .map((d) => [
      {
        text: `📄 ${d.title ?? d.documentType} (${d.documentDate ?? "no date"})`,
        callback_data: `cb_doc:${d.id}`,
      },
    ]);
  rows.push([
    { text: "💊 Meds", callback_data: "cb_meds" },
    { text: "🧪 Labs", callback_data: "cb_labs" },
    { text: "🔗 Share QR", callback_data: "cb_share" },
  ]);
  rows.push([
    { text: "➕ Add Med", callback_data: "cb_add_med" },
    { text: "👤 Profile", callback_data: "cb_profile" },
    { text: "🚪 Logout", callback_data: "cb_logout" },
  ]);
  return kbInline(rows);
};
const REG_SKIP_KB = kbInline([[{ text: "Skip", callback_data: "cb_skip" }]]);
const REG_SEX_KB = kbInline([
  [
    { text: "Male", callback_data: "cb_sex:Male" },
    { text: "Female", callback_data: "cb_sex:Female" },
    { text: "Other", callback_data: "cb_sex:Other" },
  ],
  [{ text: "Skip", callback_data: "cb_skip" }],
]);

function deriveTitle(t: DocumentType): string {
  if (t === "prescription") return "Prescription";
  if (t === "lab_report") return "Lab Report";
  return "Document";
}

function extFromMime(mimeType: string): string {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "application/pdf") return "pdf";
  return "jpg";
}

function statusLabel(verificationStatus: string): string {
  return verificationStatus === "verified" ? "✅ Verified" : "⚠️ Unverified";
}

function formatSummary(
  doc: ExtractedDocument,
  verificationStatus: string,
  userName?: string | null,
): string {
  const lines: string[] = [
    userName
      ? `✅ Record added to MediLog for ${userName}!`
      : "✅ Record added to MediLog!",
    "",
  ];
  lines.push(
    `📄 ${doc.document_type.replace("_", " ")} · ${doc.document_date ?? "no date"}`,
  );
  if (doc.doctor_or_lab_name) lines.push(`👨‍⚕️ ${doc.doctor_or_lab_name}`);
  if (doc.diagnosis_or_summary) lines.push(`🩺 ${doc.diagnosis_or_summary}`);
  lines.push(`🔖 Status: ${statusLabel(verificationStatus)}`);

  if (doc.medications.length > 0) {
    lines.push("", "💊 Medicines:");
    for (const m of doc.medications) {
      const detail = [m.dosage, m.frequency].filter(Boolean).join(" · ");
      lines.push(`• ${m.name}${detail ? ` — ${detail}` : ""}`);
    }
  }

  if (doc.lab_results.length > 0) {
    lines.push("", "🧪 Lab results:");
    for (const l of doc.lab_results) {
      lines.push(
        `• ${l.test_name}: ${l.value}${l.unit ? ` ${l.unit}` : ""} (${l.status})`,
      );
    }
  }

  lines.push(
    "",
    "⚠️ Please review this in the app. This is an informational summary, not medical advice.",
  );
  return lines.join("\n");
}

function memberHintFromCaption(caption?: string): string | undefined {
  const text = caption?.trim();
  if (!text) return undefined;
  // Supports "#Papa" hashtag or "Papa:" / "Papa -" prefix (case-insensitive).
  const hash = /(?:^|\s)#([A-Za-z][\w.-]{0,40})/.exec(text);
  if (hash) return hash[1];
  const prefix = /^([A-Za-z][\w.-]{0,40})\s*[:\-–—]/.exec(text);
  if (prefix) return prefix[1];
  return undefined;
}

function extractPendingAction(
  message: TelegramMessage,
): TelegramPendingAction | null {
  const text = message.text?.trim() ?? message.caption?.trim() ?? "";
  const command = text.split(/\s+/)[0]?.toLowerCase();
  const memberHint = memberHintFromCaption(message.caption);

  if (command === "/share") return { type: "share" };

  if (message.photo && message.photo.length > 0) {
    const largest = message.photo.reduce((acc, p) =>
      p.width * p.height > acc.width * acc.height ? p : acc,
    );
    return {
      type: "document",
      fileId: largest.file_id,
      mimeType: "image/jpeg",
      memberHint,
    };
  }

  if (message.document && message.document.mime_type) {
    const mime = message.document.mime_type;
    if (mime.startsWith("image/") || mime === "application/pdf") {
      return {
        type: "document",
        fileId: message.document.file_id,
        mimeType: mime,
        memberHint,
      };
    }
  }

  return null;
}

async function startRegistration(
  token: string,
  chatId: number,
  message: TelegramMessage,
  pending?: TelegramPendingAction,
): Promise<void> {
  const defaultUsername = message.from?.username
    ? message.from.username.trim().replace(/^@/, "").toLowerCase()
    : null;

  await saveTelegramSession(chatId, {
    mode: "reg_name",
    draft: {
      name: message.from?.first_name?.trim() || undefined,
      telegram_username: defaultUsername,
    },
    pending,
  });

  await telegramSendMessage(
    token,
    chatId,
    "📝 Let's create your MediLog account.\n\n" +
      (message.from?.first_name
        ? `What is your full name? (Send \`.\` to use "${message.from.first_name}")`
        : "What is your full name?"),
  );
}

async function handleRegistrationStep(
  token: string,
  message: TelegramMessage,
  session: TelegramSessionState,
): Promise<void> {
  const chatId = message.chat.id;
  const text = message.text?.trim() ?? "";
  const draft: TelegramDraftRegistration = { ...(session.draft ?? {}) };
  const pending = session.pending;

  if (session.mode === "reg_name") {
    const name = text === "." && draft.name ? draft.name : text;
    if (!name) {
      await telegramSendMessage(token, chatId, "Please enter your full name.");
      return;
    }
    draft.name = name;
    await saveTelegramSession(chatId, {
      mode: "reg_age",
      draft,
      pending,
    });
    await telegramSendMessage(
      token,
      chatId,
      "What is your age? (Send a number, or tap Skip)",
      { replyMarkup: REG_SKIP_KB },
    );
    return;
  }

  if (session.mode === "reg_age") {
    if (text.toLowerCase() === "skip") {
      draft.age = null;
    } else {
      const n = Number(text);
      if (Number.isNaN(n) || n <= 0 || n > 130) {
        await telegramSendMessage(
          token,
          chatId,
          "Please enter a valid age (e.g. 24) or type `skip`.",
        );
        return;
      }
      draft.age = Math.floor(n);
    }
    await saveTelegramSession(chatId, {
      mode: "reg_sex",
      draft,
      pending,
    });
    await telegramSendMessage(
      token,
      chatId,
      "What is your sex? (Tap an option or type it)",
      { replyMarkup: REG_SEX_KB },
    );
    return;
  }

  if (session.mode === "reg_sex") {
    draft.sex = text.toLowerCase() === "skip" || !text ? null : text;
    await saveTelegramSession(chatId, {
      mode: "reg_conditions",
      draft,
      pending,
    });
    await telegramSendMessage(
      token,
      chatId,
      "Any ongoing medical conditions? (e.g. Diabetes, Hypertension — tap Skip/None or type it)",
      { replyMarkup: kbInline([[{ text: "Skip", callback_data: "cb_skip" }, { text: "None", callback_data: "cb_skip" }]]) },
    );
    return;
  }

  if (session.mode === "reg_conditions") {
    const lower = text.toLowerCase();
    draft.medical_conditions =
      lower === "skip" || lower === "none" || !text ? null : text;
    await saveTelegramSession(chatId, {
      mode: "reg_email",
      draft,
      pending,
    });
    await telegramSendMessage(
      token,
      chatId,
      "What is your email address? (Used for login & account lookup)",
    );
    return;
  }

  if (session.mode === "reg_email") {
    const email = text.toLowerCase();
    if (!email || !email.includes("@")) {
      await telegramSendMessage(
        token,
        chatId,
        "Please enter a valid email address.",
      );
      return;
    }
    const existing = await findUserByEmail(email);
    if (existing) {
      await telegramSendMessage(
        token,
        chatId,
        "An account with this email already exists. Send `/login` to sign in or enter another email:",
      );
      return;
    }
    draft.email = email;
    await saveTelegramSession(chatId, {
      mode: "reg_mobile",
      draft,
      pending,
    });
    await telegramSendMessage(
      token,
      chatId,
      "What is your mobile number?",
    );
    return;
  }

  if (session.mode === "reg_mobile") {
    if (!text) {
      await telegramSendMessage(token, chatId, "Please enter your mobile number.");
      return;
    }
    draft.mobile_no = text;
    const suggested =
      draft.telegram_username ||
      message.from?.username?.trim().replace(/^@/, "").toLowerCase() ||
      null;
    await saveTelegramSession(chatId, {
      mode: "reg_username",
      draft,
      pending,
    });
    await telegramSendMessage(
      token,
      chatId,
      suggested
        ? `Choose your Telegram username (without @). Tap below or type it:`
        : "Choose your Telegram username (without @), or tap Skip:",
      {
        replyMarkup: suggested
          ? kbInline([
              [{ text: `Use @${suggested}`, callback_data: "cb_useusername" }],
              [{ text: "Skip", callback_data: "cb_skip" }],
            ])
          : REG_SKIP_KB,
      },
    );
    return;
  }

  if (session.mode === "reg_username") {
    const lower = text.toLowerCase();
    if (lower === "none" || lower === "skip") {
      draft.telegram_username = null;
    } else if (text === "." && draft.telegram_username) {
      draft.telegram_username = draft.telegram_username;
    } else {
      const cleaned = text.replace(/^@/, "").trim().toLowerCase();
      if (!cleaned) {
        await telegramSendMessage(
          token,
          chatId,
          "Please enter a username (without @) or type `none`.",
        );
        return;
      }
      draft.telegram_username = cleaned;
    }
    await saveTelegramSession(chatId, {
      mode: "reg_password",
      draft,
      pending,
    });
    await telegramSendMessage(
      token,
      chatId,
      "Set your password (at least 8 characters). Your message will be deleted right after:",
    );
    return;
  }

  if (session.mode === "reg_password") {
    try {
      await telegramDeleteMessage(token, chatId, message.message_id);
    } catch (err) {
      console.error("[MediLog] deleteMessage failed:", err);
    }

    if (text.length < 8) {
      await telegramSendMessage(
        token,
        chatId,
        "Password must be at least 8 characters. Please try again:",
      );
      return;
    }

    if (!draft.name || !draft.email || !draft.mobile_no) {
      await clearTelegramSession(chatId);
      await telegramSendMessage(
        token,
        chatId,
        "Registration details were incomplete. Please send `/register` to start again.",
      );
      return;
    }

    const created = await createUser({
      name: draft.name,
      age: draft.age ?? null,
      sex: draft.sex ?? null,
      medical_conditions: draft.medical_conditions ?? null,
      email: draft.email,
      mobile_no: draft.mobile_no,
      telegram_username: draft.telegram_username ?? null,
      password_hash: hashPassword(text),
    });

    const until = new Date(
      Date.now() + VERIFICATION_MINUTES * 60_000,
    ).toISOString();
    await setTelegramVerifiedUntil(created.user_id, until);
    await saveTelegramSession(chatId, {
      mode: "live",
      userId: created.user_id,
      userName: created.name,
      ...startSessionFields(),
      pending,
    });

    await telegramSendMessage(
      token,
      chatId,
      `✅ Account created for ${created.name} (${created.user_id}). You're signed in for 15 minutes.`,
    );

    if (pending) {
      await runPendingAction(token, chatId, created.user_id, pending, created.name);
    }
  }
}

async function handleLoginIdentifier(
  token: string,
  message: TelegramMessage,
  pending?: TelegramPendingAction,
): Promise<void> {
  const chatId = message.chat.id;
  const raw = (message.text?.trim() ?? "")
    .replace(/^\/login\b/i, "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();

  if (!raw) {
    await saveTelegramSession(chatId, {
      mode: "login_identifier",
      pending,
    });
    await telegramSendMessage(
      token,
      chatId,
      "Enter your registered email or Telegram username to log in, or send `/register` to create an account:",
    );
    return;
  }

  let matchedUser = null;
  if (raw.includes("@")) {
    matchedUser = await findUserByEmail(raw);
  } else {
    const byUsername = await findUsersByTelegramUsername(raw);
    if (byUsername.length > 1) {
      await saveTelegramSession(chatId, {
        mode: "select_profile",
        candidates: byUsername.map((u) => ({
          user_id: u.user_id,
          name: u.name,
        })),
        pending,
      });
      const list = byUsername
        .map((u, i) => `${i + 1}. ${u.name} (${u.user_id})`)
        .join("\n");
      await telegramSendMessage(
        token,
        chatId,
        `Multiple profiles match "${raw}":\n${list}\n\nReply with the number of the profile to use.`,
      );
      return;
    }
    matchedUser = byUsername[0] ?? null;
  }

  if (!matchedUser) {
    await saveTelegramSession(chatId, {
      mode: "login_identifier",
      pending,
    });
    await telegramSendMessage(
      token,
      chatId,
      `No account found for "${raw}". Try another email/username, or send \`/register\` to create a new account.`,
    );
    return;
  }

  await saveTelegramSession(chatId, {
    mode: "login_password",
    loginUserId: matchedUser.user_id,
    loginUserName: matchedUser.name,
    pending,
  });
  await telegramSendMessage(
    token,
    chatId,
    `🔒 Enter password for ${matchedUser.name} (your password message will be deleted automatically):`,
  );
}

const SHARE_KB = kbInline([
  [
    { text: "15 min", callback_data: "cb_share_mins:15" },
    { text: "1 hr", callback_data: "cb_share_mins:60" },
  ],
  [
    { text: "24 hrs", callback_data: "cb_share_mins:1440" },
    { text: "7 days", callback_data: "cb_share_mins:10080" },
  ],
]);

function statusLabelSafe(s?: string | null) {
  return statusLabel(s ?? "unverified");
}

function formatDocReport(doc: Document): string {
  const lines: string[] = [`📄 ${doc.title ?? doc.documentType}`];
  lines.push(`Type: ${doc.documentType}`);
  lines.push(`Status: ${statusLabelSafe(doc.verificationStatus)}`);
  if (doc.documentDate) lines.push(`📅 Date: ${doc.documentDate}`);
  if (doc.doctorOrLabName) lines.push(`👨‍⚕️ Doctor/Lab: ${doc.doctorOrLabName}`);
  if (doc.diagnosisOrSummary) lines.push(`🩺 Summary: ${doc.diagnosisOrSummary}`);
  if (doc.confidenceNote) lines.push(`ℹ️ Confidence: ${doc.confidenceNote}`);
  if (doc.extractedJson && typeof doc.extractedJson === "object") {
    const ex = doc.extractedJson as Record<string, unknown>;
    const extra = Object.entries(ex).filter(
      ([k, v]) =>
        v != null &&
        v !== "" &&
        ![
          "medications",
          "lab_results",
          "document_type",
          "document_date",
          "doctor_or_lab_name",
          "diagnosis_or_summary",
          "confidence_note",
          "has_doctor_signature",
        ].includes(k),
    );
    if (extra.length) {
      lines.push("", "🗂 Other extracted values:");
      for (const [k, v] of extra) {
        lines.push(`• ${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
      }
    }
  }
  if (doc.medications.length) {
    lines.push("", `💊 Medications (${doc.medications.length}):`);
    for (const m of doc.medications) {
      lines.push(
        `• ${m.name}` +
          (m.dosage ? ` — ${m.dosage}` : "") +
          (m.frequency ? ` · ${m.frequency}` : "") +
          (m.duration ? ` · ${m.duration}` : "") +
          (m.isManual ? " · manual" : " · extracted") +
          (m.takenAt ? ` · taken ${new Date(m.takenAt).toLocaleString("en-IN")}` : "") +
          ` · ${statusLabelSafe(m.verificationStatus)}`,
      );
    }
  }
  if (doc.labResults.length) {
    lines.push("", `🧪 Lab results (${doc.labResults.length}):`);
    for (const l of doc.labResults) {
      lines.push(
        `• ${l.testName}: ${l.value ?? ""} ${l.unit ?? ""}` +
          (l.referenceRange ? ` [ref ${l.referenceRange}]` : "") +
          ` — ${l.status ?? "normal"}` +
          (l.testDate ? ` (${l.testDate})` : ""),
      );
    }
  }
  lines.push("", "⚠️ Informational summary, not medical advice.");
  return lines.join("\n");
}

function chunkText(text: string, max = 3800): string[] {
  if (text.length <= max) return [text];
  const chunks: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    if ((cur + "\n" + line).length > max && cur) {
      chunks.push(cur);
      cur = line;
    } else {
      cur = cur ? `${cur}\n${line}` : line;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

async function sendChunked(
  token: string,
  chatId: number,
  text: string,
  opts?: { replyMarkup?: Record<string, unknown> },
): Promise<void> {
  const chunks = chunkText(text);
  for (let i = 0; i < chunks.length; i++) {
    await telegramSendMessage(token, chatId, chunks[i], {
      replyMarkup: i === chunks.length - 1 ? opts?.replyMarkup : undefined,
    });
  }
}

async function unlinkedPrompt(
  token: string,
  chatId: number,
  text: string,
  replyToMessageId?: number,
): Promise<void> {
  await telegramSendMessage(token, chatId, text, {
    replyMarkup: UNAUTH_INLINE_KB,
    replyToMessageId,
  });
}

async function sendReplyKeyboard(
  token: string,
  chatId: number,
  authed: boolean,
): Promise<void> {
  await telegramSendMessage(
    token,
    chatId,
    authed ? "Use the menu below or tap a button above." : "Tap a button below.",
    { replyMarkup: authed ? MAIN_REPLY_KB : UNAUTH_REPLY_KB },
  );
}

async function sendHub(
  token: string,
  chatId: number,
  userId: string,
  userName?: string,
): Promise<void> {
  const docs = await getDocumentsForUser(userId);
  const header = `✅ Signed in${userName ? ` as ${userName}` : ""}.\n\nYour records (${docs.length}):`;
  await telegramSendMessage(token, chatId, header, {
    replyMarkup: HUB_ACTIONS_KB(docs),
  });
  await sendReplyKeyboard(token, chatId, true);
}

async function sendMeds(token: string, chatId: number, userId: string) {
  const docs = await getDocumentsForUser(userId);
  const meds = docs.flatMap((d) => d.medications);
  if (!meds.length) {
    await telegramSendMessage(token, chatId, "💊 No medications found in your records.");
    return;
  }
  const lines = ["💊 Your medications:"];
  for (const m of meds) {
    lines.push(`• ${m.name}${m.dosage ? ` — ${m.dosage}` : ""}${m.frequency ? ` (${m.frequency})` : ""}`);
  }
  await telegramSendMessage(token, chatId, lines.join("\n"), { replyMarkup: DOC_ACTIONS_KB });
}

async function sendLabs(token: string, chatId: number, userId: string) {
  const docs = await getDocumentsForUser(userId);
  const labs = docs.flatMap((d) => d.labResults);
  if (!labs.length) {
    await telegramSendMessage(token, chatId, "🧪 No lab results found in your records.");
    return;
  }
  const lines = ["🧪 Your lab results:"];
  for (const l of labs) {
    lines.push(`• ${l.testName}: ${l.value ?? ""} ${l.unit ?? ""}${l.referenceRange ? ` [ref ${l.referenceRange}]` : ""} — ${l.status ?? "normal"}`);
  }
  await telegramSendMessage(token, chatId, lines.join("\n"), { replyMarkup: DOC_ACTIONS_KB });
}

async function sendProfile(token: string, chatId: number, userId: string) {
  const user = await findUserByUserId(userId);
  if (!user) return;
  const lines = [
    "👤 Your profile:",
    `• Name: ${user.name}`,
    `• User ID: ${user.user_id}`,
    `• Email: ${user.email}`,
    ...(user.age != null ? [`• Age: ${user.age}`] : []),
    ...(user.sex ? [`• Sex: ${user.sex}`] : []),
    ...(user.medical_conditions ? [`• Conditions: ${user.medical_conditions}`] : []),
    ...(user.telegram_username ? [`• Telegram: @${user.telegram_username}`] : []),
  ];
  await telegramSendMessage(token, chatId, lines.join("\n"), { replyMarkup: DOC_ACTIONS_KB });
}

async function sendShareValidityPrompt(
  token: string,
  chatId: number,
  userId: string,
  userName?: string,
): Promise<void> {
  const cur = await getTelegramSession(chatId);
  const keepLive = cur && isSessionLive(cur);
  await saveTelegramSession(chatId, {
    ...(keepLive
      ? {
          sessionStartedAt: cur.sessionStartedAt,
          lastActivityAt: Date.now(),
        }
      : {}),
    mode: "share_validity",
    userId,
    userName,
  });
  await telegramSendMessage(
    token,
    chatId,
    "Choose how long the share link should stay valid:",
    { replyMarkup: SHARE_KB },
  );
}

async function handleShareMinutes(
  token: string,
  chatId: number,
  userId: string,
  minutes: number,
): Promise<void> {
  if (!ALLOWED_SHARE_MINUTES.includes(minutes)) {
    await telegramSendMessage(token, chatId, "Invalid validity.");
    return;
  }
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (!origin) {
    await telegramSendMessage(
      token,
      chatId,
      "⚠️ NEXT_PUBLIC_APP_URL is not configured, so I can't build the share link.",
    );
    return;
  }
  const link = await createShareLink({
    userId,
    expiresInMinutes: minutes,
    createdVia: "telegram",
  });
  const url = `${origin}/share/${link.token}`;
  try {
    const qr = await generateQrPng(url, 320);
    await telegramSendPhoto(
      token,
      chatId,
      qr,
      `🩺 MediLog share link (valid ${validityLabel(minutes)})`,
    );
  } catch (err) {
    console.error("[MediLog] QR generation/send failed:", err);
  }
  await telegramSendMessage(
    token,
    chatId,
    `🔗 ${url}\nExpires ${new Date(link.expires_at).toLocaleString("en-IN")}.`,
  );
  const curSession = await getTelegramSession(chatId);
  if (curSession && isSessionLive(curSession)) {
    await touchSession(chatId, curSession);
  } else {
    await clearTelegramSession(chatId);
  }
}

async function handleDocumentSelect(
  token: string,
  chatId: number,
  userId: string,
  docId: string,
): Promise<void> {
  const docs = await getDocumentsForUser(userId);
  const doc = docs.find((d) => d.id === docId);
  if (!doc) {
    await telegramSendMessage(token, chatId, "Document not found.");
    return;
  }

  let note = "";
  if (doc.b2ObjectKey) {
    try {
      const mime = doc.fileMimeType ?? "";
      const isPdf =
        mime === "application/pdf" ||
        doc.b2ObjectKey.toLowerCase().endsWith(".pdf");
      const buf = await downloadFromB2(doc.b2ObjectKey);
      if (!buf) {
        note = "ℹ️ Original file is not available from storage (B2 not configured or missing).";
        console.error(
          "[MediLog] document file missing from B2:",
          doc.b2ObjectKey,
        );
      } else if (isPdf) {
        await telegramSendDocument(
          token,
          chatId,
          buf,
          `${doc.title ?? "document"}.pdf`,
          "Original document",
        );
      } else if (mime.startsWith("image/")) {
        await telegramSendPhoto(token, chatId, buf, "Original document");
      } else {
        await telegramSendDocument(
          token,
          chatId,
          buf,
          doc.title ?? "document",
          "Original document",
        );
      }
    } catch (err) {
      console.error("[MediLog] Could not send B2 file:", err);
      note = "ℹ️ Could not attach the original file; showing the written report instead.";
    }
  } else {
    console.error("[MediLog] document has no b2_object_key:", doc.id);
  }

  const report = formatDocReport(doc) + (note ? `\n\n${note}` : "");
  await sendChunked(token, chatId, report, { replyMarkup: docActionsKb(doc.id) });

  const session = await getTelegramSession(chatId);
  if (session) await touchSession(chatId, session);
}

async function handleRetryExtraction(
  token: string,
  chatId: number,
  userId: string,
  docId: string,
): Promise<void> {
  const docs = await getDocumentsForUser(userId);
  const doc = docs.find((d) => d.id === docId);
  if (!doc) {
    await telegramSendMessage(token, chatId, "Document not found.");
    return;
  }
  if (!doc.b2ObjectKey) {
    await telegramSendMessage(
      token,
      chatId,
      "⚠️ No stored file to re-extract for this document.",
      { replyMarkup: docActionsKb(docId) },
    );
    return;
  }

  const buffer = await downloadFromB2(doc.b2ObjectKey);
  if (!buffer) {
    await telegramSendMessage(
      token,
      chatId,
      "⚠️ Could not download the stored file from B2. Please try again later.",
      { replyMarkup: docActionsKb(docId) },
    );
    return;
  }

  const mimeType = doc.fileMimeType ?? "image/jpeg";
  const base64 = buffer.toString("base64");

  try {
    const { document } = await extractDocumentFromImage(base64, mimeType);
    const verificationStatus = computeVerificationStatus(document);
    await updateDocumentExtraction(docId, {
      docFields: {
        documentType: document.document_type,
        title: deriveTitle(document.document_type),
        documentDate: document.document_date,
        doctorOrLabName: document.doctor_or_lab_name,
        diagnosisOrSummary: document.diagnosis_or_summary,
        extractedJson: document as unknown as Record<string, unknown>,
        confidenceNote: document.confidence_note,
        verificationStatus,
      },
      medications: document.medications.map((m) => ({
        name: m.name,
        dosage: m.dosage,
        frequency: m.frequency,
        duration: m.duration,
      })),
      labResults: document.lab_results.map((l) => ({
        testName: l.test_name,
        value: l.value,
        unit: l.unit,
        referenceRange: l.reference_range,
        status: l.status,
        testDate: document.document_date ?? null,
      })),
    });
    await telegramSendMessage(
      token,
      chatId,
      formatSummary(document, verificationStatus),
      { replyMarkup: docActionsKb(docId) },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[MediLog] Retry extraction failed:", msg);
    await telegramSendMessage(
      token,
      chatId,
      "⚠️ AI extraction still failed (rate limit or temporary error). Your file is safe in B2 — try again later.",
      { replyMarkup: docActionsKb(docId) },
    );
  }

  const session = await getTelegramSession(chatId);
  if (session) await touchSession(chatId, session);
}

async function sendProfilePick(
  token: string,
  chatId: number,
  candidates: { user_id: string; name: string }[],
): Promise<void> {
  const rows = candidates.map((c) => [
    { text: `${c.name} (${c.user_id})`, callback_data: `cb_profile_pick:${c.user_id}` },
  ]);
  await telegramSendMessage(token, chatId, "Multiple profiles match. Select one:", {
    replyMarkup: kbInline(rows),
  });
}

async function handleCallbackQuery(
  token: string,
  cb: TelegramCallbackQuery,
): Promise<void> {
  await telegramAnswerCallbackQuery(token, cb.id);
  const chatId = cb.message?.chat.id;
  if (!chatId || !cb.data) return;
  const data = cb.data;
  const session = await getTelegramSession(chatId);
  const fromUsername = cb.from?.username ?? null;

  // Keep a live session alive on every tap; never re-prompt for password.
  let liveSession = session;
  if (session && isSessionLive(session)) {
    liveSession = await touchSession(chatId, session);
  }

  let userId = liveSession?.userId ?? liveSession?.loginUserId ?? null;
  let userName = liveSession?.userName ?? liveSession?.loginUserName ?? null;
  if (!userId && fromUsername) {
    const cands = await findUsersByTelegramUsername(fromUsername);
    if (cands.length === 1) {
      userId = cands[0].user_id;
      userName = cands[0].name;
    }
  }
  const pending = session?.pending;

  if (data === "cb_register") {
    await startRegistration(
      token,
      chatId,
      {
        message_id: cb.message?.message_id ?? 0,
        chat: { id: chatId },
        from: cb.from,
      },
      pending,
    );
    return;
  }
  if (data === "cb_login") {
    await saveTelegramSession(chatId, { mode: "login_identifier", pending });
    await unlinkedPrompt(
      token,
      chatId,
      "Enter your registered email or Telegram username to log in:",
    );
    return;
  }
  if (data === "cb_help") {
    await telegramSendMessage(token, chatId, HELP_TEXT, {
      replyMarkup: UNAUTH_INLINE_KB,
    });
    return;
  }
  if (data === "cb_cancel") {
    await clearTelegramSession(chatId);
    await unlinkedPrompt(token, chatId, "Cancelled.");
    return;
  }

  if (data === "cb_skip" || data.startsWith("cb_sex:") || data === "cb_useusername") {
    if (!session) return;
    const text =
      data === "cb_skip"
        ? "skip"
        : data === "cb_useusername"
          ? "."
          : data.slice("cb_sex:".length);
    await handleRegistrationStep(
      token,
      {
        message_id: cb.message?.message_id ?? 0,
        chat: { id: chatId },
        from: cb.from,
        text,
      },
      session,
    );
    return;
  }

  if (data.startsWith("cb_share_mins:")) {
    const minutes = Number(data.slice("cb_share_mins:".length));
    if (!userId) {
      await unlinkedPrompt(token, chatId, "Please log in first.");
      return;
    }
    await handleShareMinutes(token, chatId, userId, minutes);
    return;
  }

  if (data.startsWith("cb_profile_pick:")) {
    const pickId = data.slice("cb_profile_pick:".length);
    const cands = session?.candidates ?? [];
    const chosen = cands.find((c) => c.user_id === pickId);
    await clearTelegramSession(chatId);
    if (!chosen) {
      await unlinkedPrompt(token, chatId, "Profile not found.");
      return;
    }
    if (session?.pending) {
      await ensureVerifiedAndRun(token, chatId, chosen.user_id, session.pending, chosen.name);
    } else {
      await sendHub(token, chatId, chosen.user_id, chosen.name);
    }
    return;
  }

  if (data.startsWith("cb_doc:")) {
    const docId = data.slice("cb_doc:".length);
    if (!userId) {
      await unlinkedPrompt(token, chatId, "Please log in first.");
      return;
    }
    await handleDocumentSelect(token, chatId, userId, docId);
    return;
  }

  if (data.startsWith("cb_retry_extract:")) {
    const docId = data.slice("cb_retry_extract:".length);
    if (!userId) {
      await unlinkedPrompt(token, chatId, "Please log in first.");
      return;
    }
    await handleRetryExtraction(token, chatId, userId, docId);
    return;
  }

  if (data === "cb_logout") {
    if (userId) await clearTelegramVerification(userId);
    await clearTelegramSession(chatId);
    await unlinkedPrompt(token, chatId, "🚪 Logged out. You can log in or register again.");
    await sendReplyKeyboard(token, chatId, false);
    return;
  }

  if (!userId) {
    await unlinkedPrompt(token, chatId, "Please log in or register first.");
    return;
  }

  if (data === "cb_records") {
    await sendHub(token, chatId, userId, userName ?? undefined);
    return;
  }
  if (data === "cb_meds") {
    await sendMeds(token, chatId, userId);
    return;
  }
  if (data === "cb_labs") {
    await sendLabs(token, chatId, userId);
    return;
  }
  if (data === "cb_profile") {
    await sendProfile(token, chatId, userId);
    return;
  }
  if (data === "cb_add_med") {
    await telegramSendMessage(
      token,
      chatId,
      "➕ Add a medicine manually from the MediLog web app (Dashboard → Log Medicine Taken).",
    );
    return;
  }
  if (data === "cb_share") {
    await ensureVerifiedAndRun(
      token,
      chatId,
      userId,
      { type: "share" },
      userName ?? undefined,
    );
    return;
  }
}

async function handleLiveSession(
  token: string,
  message: TelegramMessage,
  session: TelegramSessionState,
  pending: TelegramPendingAction | null,
  text: string,
): Promise<void> {
  const chatId = message.chat.id;
  const userId = session.userId as string;
  const userName = session.userName;

  const touched = await touchSession(chatId, session);
  const command = text.startsWith("/")
    ? text.split(/\s+/)[0].toLowerCase()
    : null;

  const isNumeric = /^\d+$/.test(text);

  if (command === "/logout") {
    await clearTelegramVerification(userId);
    await clearTelegramSession(chatId);
    await unlinkedPrompt(token, chatId, "🚪 Logged out.");
    await sendReplyKeyboard(token, chatId, false);
    return;
  }
  if (command === "/start" || command === "/help") {
    await telegramSendMessage(token, chatId, HELP_TEXT, { replyMarkup: UNAUTH_INLINE_KB });
    return;
  }
  if (command === "/records" || command === "/meds" || command === "/labs" || command === "/profile" || command === "/share") {
    if (command === "/records") return sendHub(token, chatId, userId, userName);
    if (command === "/meds") return sendMeds(token, chatId, userId);
    if (command === "/labs") return sendLabs(token, chatId, userId);
    if (command === "/profile") return sendProfile(token, chatId, userId);
    return sendShareValidityPrompt(token, chatId, userId, userName);
  }

  if (pending) {
    await runPendingAction(token, chatId, userId, pending, userName);
    return;
  }

  // Respect an active share-validity prompt for typed replies.
  if (session.mode === "share_validity" && /^\d+$/.test(text)) {
    await handleShareValidity(token, message, {
      ...touched,
      mode: "share_validity",
    });
    return;
  }

  if (isNumeric) {
    const n = Number(text);
    const docs = await getDocumentsForUser(userId);
    const target = docs[n - 1];
    if (target) {
      await handleDocumentSelect(token, chatId, userId, target.id);
      return;
    }
  }

  // Default: hub with documents + actions.
  await sendHub(token, chatId, userId, userName);
  void touched;
}

async function handleUpdate(
  token: string,
  message: TelegramMessage,
): Promise<void> {
  const chatId = message.chat.id;
  let text = message.text?.trim() ?? "";
  const fromUsername = message.from?.username ?? null;

  const buttonMap: Record<string, string> = {
    login: "/login",
    register: "/register",
    help: "/help",
    records: "/records",
    meds: "/meds",
    labs: "/labs",
    share: "/share",
    profile: "/profile",
    logout: "/logout",
  };
  const lower = text.toLowerCase();
  if (buttonMap[lower]) text = buttonMap[lower];

  const pending = extractPendingAction(message);

  // 0) Live session: stay verified (15-min cap, 3-min idle), no password re-prompt.
  const liveSession = await getTelegramSession(chatId);
  if (liveSession && isSessionLive(liveSession) && liveSession.userId) {
    await handleLiveSession(token, message, liveSession, pending, text);
    return;
  }

  // 1) Active conversation state.
  const session = await getTelegramSession(chatId);
  if (session) {
    const isRegStep = session.mode.startsWith("reg_");
    if (isRegStep) {
      if (text.toLowerCase() === "/cancel") {
        await clearTelegramSession(chatId);
        await telegramSendMessage(token, chatId, "Registration cancelled.", {
          replyMarkup: UNAUTH_INLINE_KB,
        });
        return;
      }
      if (text) {
        await handleRegistrationStep(token, { ...message, text }, session);
        return;
      }
      await telegramSendMessage(
        token,
        chatId,
        "Please reply with text for your registration step, or send `/cancel`.",
      );
      return;
    }

    if (session.mode === "login_identifier") {
      if (text && !text.startsWith("/")) {
        await handleLoginIdentifier(token, { ...message, text }, session.pending);
        return;
      }
      await clearTelegramSession(chatId);
    } else if (session.mode === "login_password") {
      if (text && !text.startsWith("/")) {
        await handleLoginPasswordVerify(token, message, session);
        return;
      }
      if (!text) {
        await telegramSendMessage(
          token,
          chatId,
          "Please send your MediLog account password as a text message.",
        );
        return;
      }
      await clearTelegramSession(chatId);
    } else if (session.mode === "password") {
      if (text && !text.startsWith("/")) {
        await handlePasswordVerify(token, message, session);
        return;
      }
      if (!text) {
        await telegramSendMessage(
          token,
          chatId,
          "Please send your MediLog account password as a text message.",
        );
        return;
      }
      await clearTelegramSession(chatId);
    } else if (session.mode === "select_profile") {
      await handleProfileSelection(token, { ...message, text }, session);
      return;
    } else if (session.mode === "share_validity") {
      await handleShareValidity(token, { ...message, text }, session);
      return;
    }
  }

  // 2) Explicit commands.
  const command = text.startsWith("/")
    ? text.split(/\s+/)[0].toLowerCase()
    : null;

  // Expired live session: preserve pending/action and re-prompt password.
  if (session && session.userId && session.mode === "live") {
    let expiredPending: TelegramPendingAction | null = pending;
    if (!expiredPending) {
      if (command === "/records") expiredPending = { type: "records" };
      else if (command === "/meds") expiredPending = { type: "meds" };
      else if (command === "/labs") expiredPending = { type: "labs" };
      else if (command === "/profile") expiredPending = { type: "profile" };
      else if (command === "/share") expiredPending = { type: "share" };
    }
    if (expiredPending) {
      await ensureVerifiedAndRun(token, chatId, session.userId, expiredPending, session.userName);
      return;
    }
  }

  if (command === "/start" || command === "/help") {
    await telegramSendMessage(token, chatId, HELP_TEXT, {
      replyMarkup: UNAUTH_INLINE_KB,
    });
    await sendReplyKeyboard(token, chatId, false);
    return;
  }

  if (command === "/register") {
    await startRegistration(token, chatId, message, pending ?? undefined);
    return;
  }

  if (command === "/login") {
    await handleLoginIdentifier(token, { ...message, text: "/login" }, pending ?? undefined);
    return;
  }

  // 3) Resolve linked user by Telegram username if present.
  const candidates = fromUsername
    ? await findUsersByTelegramUsername(fromUsername)
    : [];

  if (candidates.length === 0) {
    if (pending) {
      await saveTelegramSession(chatId, {
        mode: "login_identifier",
        pending,
      });
      await unlinkedPrompt(
        token,
        chatId,
        "📄 Document received! Log in or register to save it under your name.",
        message.message_id,
      );
      return;
    }

    await unlinkedPrompt(
      token,
      chatId,
      "No MediLog account is linked yet.\n\n• Tap Login to sign in\n• Tap Register to create an account\n• Or send a document/photo and I'll prompt you right below it.",
    );
    await sendReplyKeyboard(token, chatId, false);
    return;
  }

  if (candidates.length > 1) {
    await saveTelegramSession(chatId, {
      mode: "select_profile",
      candidates: candidates.map((c) => ({
        user_id: c.user_id,
        name: c.name,
      })),
      pending: pending ?? undefined,
    });
    await sendProfilePick(
      token,
      chatId,
      candidates.map((c) => ({ user_id: c.user_id, name: c.name })),
    );
    return;
  }

  const user = candidates[0];

  if (command === "/logout") {
    await clearTelegramVerification(user.user_id);
    await clearTelegramSession(chatId);
    await unlinkedPrompt(token, chatId, "🚪 Logged out.");
    await sendReplyKeyboard(token, chatId, false);
    return;
  }

  if (command === "/records") {
    await sendHub(token, chatId, user.user_id, user.name);
    return;
  }
  if (command === "/meds") {
    await ensureVerifiedAndRun(token, chatId, user.user_id, { type: "meds" }, user.name);
    return;
  }
  if (command === "/labs") {
    await ensureVerifiedAndRun(token, chatId, user.user_id, { type: "labs" }, user.name);
    return;
  }
  if (command === "/profile") {
    await ensureVerifiedAndRun(token, chatId, user.user_id, { type: "profile" }, user.name);
    return;
  }
  if (command === "/share") {
    await ensureVerifiedAndRun(token, chatId, user.user_id, { type: "share" }, user.name);
    return;
  }

  if (!pending) {
    await sendHub(token, chatId, user.user_id, user.name);
    return;
  }

  await ensureVerifiedAndRun(token, chatId, user.user_id, pending, user.name);
}

async function ensureVerifiedAndRun(
  token: string,
  chatId: number,
  userId: string,
  pending: TelegramPendingAction,
  userName?: string,
): Promise<void> {
  const user = await findUserByUserId(userId);
  if (!user) {
    await telegramSendMessage(token, chatId, "Account not found.");
    return;
  }

  const verifiedUntil = user.telegram_verified_until
    ? new Date(user.telegram_verified_until).getTime()
    : 0;

  const existing = await getTelegramSession(chatId);
  if (existing && isSessionLive(existing)) {
    await touchSession(chatId, existing);
    await runPendingAction(token, chatId, userId, pending, userName ?? user.name);
    return;
  }

  if (verifiedUntil > Date.now() && existing && typeof existing.sessionStartedAt === "number" && typeof existing.lastActivityAt === "number" && Date.now() - existing.sessionStartedAt <= 15 * 60 * 1000 && Date.now() - existing.lastActivityAt <= 3 * 60 * 1000) {
    await touchSession(chatId, existing);
    await runPendingAction(token, chatId, userId, pending, userName ?? user.name);
    return;
  }

  await saveTelegramSession(chatId, {
    mode: "password",
    userId,
    userName: user.name,
    pending,
  });
  await telegramSendMessage(
    token,
    chatId,
    `🔒 Please reply with your MediLog account password for ${user.name} to continue.\n` +
      "Your password message will be deleted automatically. Session lasts 15 minutes (3 minutes idle timeout).",
  );
}

async function handleLoginPasswordVerify(
  token: string,
  message: TelegramMessage,
  session: TelegramSessionState,
): Promise<void> {
  const chatId = message.chat.id;
  const text = message.text?.trim() ?? "";
  const userId = session.loginUserId;
  const pending = session.pending ?? null;

  try {
    await telegramDeleteMessage(token, chatId, message.message_id);
  } catch (err) {
    console.error("[MediLog] deleteMessage failed:", err);
  }

  if (!userId) {
    await clearTelegramSession(chatId);
    await telegramSendMessage(token, chatId, "Session expired. Please start again.");
    return;
  }

  const user = await findUserByUserId(userId);
  if (!user || !verifyPassword(text, user.password_hash)) {
    await telegramSendMessage(
      token,
      chatId,
      "❌ Incorrect password. Please try again:",
    );
    return;
  }

  const until = new Date(
    Date.now() + VERIFICATION_MINUTES * 60_000,
  ).toISOString();
  await setTelegramVerifiedUntil(userId, until);
  await saveTelegramSession(chatId, {
    mode: "live",
    userId,
    userName: user.name,
    ...startSessionFields(),
    pending: pending ?? undefined,
  });
  await telegramSendMessage(
    token,
    chatId,
    `✅ Verified as ${user.name} for 15 minutes.`,
  );

  if (pending) {
    await runPendingAction(token, chatId, userId, pending, user.name);
  }
}

async function handlePasswordVerify(
  token: string,
  message: TelegramMessage,
  session: TelegramSessionState,
): Promise<void> {
  const chatId = message.chat.id;
  const text = message.text?.trim() ?? "";
  const userId = session.userId;
  const pending = session.pending ?? null;

  try {
    await telegramDeleteMessage(token, chatId, message.message_id);
  } catch (err) {
    console.error("[MediLog] deleteMessage failed:", err);
  }

  if (!userId) {
    await clearTelegramSession(chatId);
    await telegramSendMessage(token, chatId, "Session expired. Please start again.");
    return;
  }

  const user = await findUserByUserId(userId);
  if (!user || !verifyPassword(text, user.password_hash)) {
    await telegramSendMessage(
      token,
      chatId,
      "❌ Incorrect password. Please try again.",
    );
    return;
  }

  const until = new Date(Date.now() + VERIFICATION_MINUTES * 60_000).toISOString();
  await setTelegramVerifiedUntil(userId, until);
  await saveTelegramSession(chatId, {
    mode: "live",
    userId,
    userName: user.name,
    ...startSessionFields(),
    pending: pending ?? undefined,
  });
  await telegramSendMessage(
    token,
    chatId,
    `✅ Verified for 15 minutes.`,
  );

  if (pending) {
    await runPendingAction(token, chatId, userId, pending, user.name);
  }
}

async function handleProfileSelection(
  token: string,
  message: TelegramMessage,
  session: TelegramSessionState,
): Promise<void> {
  const chatId = message.chat.id;
  const text = message.text?.trim() ?? "";
  const candidates = session.candidates ?? [];

  let chosen: { user_id: string; name: string } | undefined;
  const idx = Number(text);
  if (!Number.isNaN(idx) && idx >= 1 && idx <= candidates.length) {
    chosen = candidates[idx - 1];
  } else {
    chosen = candidates.find(
      (c) => c.user_id.toLowerCase() === text.toLowerCase(),
    );
  }

  if (!chosen) {
    await telegramSendMessage(
      token,
      chatId,
      "Please reply with a valid profile number.",
    );
    return;
  }

  await clearTelegramSession(chatId);

  const pending = session.pending ?? null;
  if (!pending) {
    await telegramSendMessage(
      token,
      chatId,
      `Selected ${chosen.name}. Send a photo/PDF or use /share.`,
    );
    return;
  }
  await ensureVerifiedAndRun(token, chatId, chosen.user_id, pending, chosen.name);
}

async function handleShareValidity(
  token: string,
  message: TelegramMessage,
  session: TelegramSessionState,
): Promise<void> {
  const chatId = message.chat.id;
  const text = message.text?.trim() ?? "";
  const userId = session.userId;

  if (!userId) {
    await clearTelegramSession(chatId);
    await telegramSendMessage(token, chatId, "Session expired. Please start again.");
    return;
  }

  if (session.sessionStartedAt && !isSessionLive(session)) {
    await ensureVerifiedAndRun(token, chatId, userId, { type: "share" }, session.userName);
    return;
  }

  const numbered: Record<string, number> = {
    "1": 15,
    "2": 60,
    "3": 1440,
    "4": 10080,
  };
  let minutes = numbered[text];
  if (!minutes) {
    const n = Number(text);
    if (!Number.isNaN(n) && n > 0) minutes = n;
  }

  if (!minutes || !ALLOWED_SHARE_MINUTES.includes(minutes)) {
    await telegramSendMessage(
      token,
      chatId,
      "Please reply with 1, 2, 3, or 4.",
    );
    return;
  }

  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (!origin) {
    await clearTelegramSession(chatId);
    await telegramSendMessage(
      token,
      chatId,
      "⚠️ NEXT_PUBLIC_APP_URL is not configured, so I can't build the share link.",
    );
    return;
  }

  const link = await createShareLink({
    userId,
    expiresInMinutes: minutes,
    createdVia: "telegram",
  });
  const url = `${origin}/share/${link.token}`;

  try {
    const qr = await generateQrPng(url, 320);
    await telegramSendPhoto(
      token,
      chatId,
      qr,
      `🩺 MediLog share link (valid ${validityLabel(minutes)})`,
    );
  } catch (err) {
    console.error("[MediLog] QR generation/send failed:", err);
  }

  await telegramSendMessage(
    token,
    chatId,
    `🔗 ${url}\nExpires ${new Date(link.expires_at).toLocaleString("en-IN")}.`,
  );
  if (isSessionLive(session)) {
    await touchSession(chatId, { ...session, mode: "live" });
  } else {
    await clearTelegramSession(chatId);
  }
}

async function runPendingAction(
  token: string,
  chatId: number,
  userId: string,
  pending: TelegramPendingAction,
  userName?: string,
): Promise<void> {
  if (pending.type === "document") {
    await processDocument(
      token,
      chatId,
      userId,
      pending.fileId,
      pending.mimeType,
      userName,
      pending.memberHint,
    );
    return;
  }
  if (pending.type === "records") {
    await sendHub(token, chatId, userId, userName);
    return;
  }
  if (pending.type === "meds") {
    await sendMeds(token, chatId, userId);
    return;
  }
  if (pending.type === "labs") {
    await sendLabs(token, chatId, userId);
    return;
  }
  if (pending.type === "profile") {
    await sendProfile(token, chatId, userId);
    return;
  }
  if (pending.type === "doc") {
    await handleDocumentSelect(token, chatId, userId, pending.docId);
    return;
  }
  if (pending.type === "share" && pending.minutes) {
    await handleShareMinutes(token, chatId, userId, pending.minutes);
    return;
  }

  await sendShareValidityPrompt(token, chatId, userId, userName);
}

async function processDocument(
  token: string,
  chatId: number,
  userId: string,
  fileId: string,
  mimeType: string,
  userName?: string,
  memberHint?: string,
): Promise<void> {
  // 0) Resolve which family member this document belongs to.
  //    Caption "#Papa" / "Papa:" picks a family member; otherwise the
  //    user's default Self member is used (and auto-created if missing).
  const member = await resolveMemberForUser(userId, null, memberHint);
  if (memberHint && member) {
    console.log("[MediLog] telegram document member:", {
      hint: memberHint,
      memberId: member.id,
      memberName: member.name,
    });
  }

  // 1) Download from Telegram first.
  const fileRes = await telegramGetFile(token, fileId);
  if (!fileRes.ok || !fileRes.result?.file_path) {
    throw new Error(
      `Telegram getFile failed: ${fileRes.description ?? "no file_path"}`,
    );
  }

  const buffer = await telegramDownloadFile(token, fileRes.result.file_path);
  const base64 = buffer.toString("base64");

  // 2) Create the document row up-front with safe placeholder fields so the
  //    file is persisted even if Gemini extraction fails.
  const saved = await saveRecord({
    documentType: "other",
    title: mimeType === "application/pdf" ? "Document (PDF)" : "Document (image)",
    documentDate: null,
    doctorOrLabName: null,
    diagnosisOrSummary: null,
    imageUrl: null,
    rawText: null,
    extractedJson: null,
    confidenceNote: "Pending AI extraction",
    source: "telegram",
    userId,
    memberId: member?.id ?? null,
    fileMimeType: mimeType,
    verificationStatus: "unverified",
    medications: [],
    labResults: [],
  });

  // 3) Upload to B2 immediately, in its own try/catch, and persist the key.
  let b2Stored = false;
  try {
    const objectKey = await uploadToB2({
      userId,
      recordId: saved.id,
      buffer,
      mimeType,
      ext: extFromMime(mimeType),
    });
    if (objectKey) {
      await updateDocumentFile(saved.id, {
        b2ObjectKey: objectKey,
        fileMimeType: mimeType,
      });
      b2Stored = true;
    } else {
      console.warn(
        "[MediLog] B2 not configured; saved document without b2_object_key:",
        saved.id,
      );
    }
  } catch (err) {
    console.error("[MediLog] B2 upload failed (telegram):", err);
  }

  // 4) Run Gemini extraction in its own try/catch — a 429 or any error must
  //    never lose the saved document or its B2 object key.
  let document: ExtractedDocument | null = null;
  let extractionError: string | null = null;
  try {
    const result = await extractDocumentFromImage(base64, mimeType);
    document = result.document;
  } catch (err) {
    extractionError = err instanceof Error ? err.message : String(err);
    console.error("[MediLog] Gemini extraction failed (telegram):", extractionError);
  }

  if (!document) {
    const savedNote = b2Stored
      ? "Your file was saved to private B2 storage, but AI extraction hit a rate limit or temporary error. You can view the document now and retry extraction later."
      : "Your file was saved, but AI extraction hit a rate limit or temporary error (and B2 storage is not configured). You can retry extraction later.";
    await telegramSendMessage(token, chatId, `⚠️ ${savedNote}`, {
      replyMarkup: DOC_ACTIONS_KB,
    });
    const session = await getTelegramSession(chatId);
    if (session) await touchSession(chatId, session);
    return;
  }

  // 5) Success: update the document with extracted fields (b2 key preserved).
  const verificationStatus = computeVerificationStatus(document);
  try {
    await updateDocumentExtraction(saved.id, {
      docFields: {
        documentType: document.document_type,
        title: deriveTitle(document.document_type),
        documentDate: document.document_date,
        doctorOrLabName: document.doctor_or_lab_name,
        diagnosisOrSummary: document.diagnosis_or_summary,
        extractedJson: document as unknown as Record<string, unknown>,
        confidenceNote: document.confidence_note,
        verificationStatus,
      },
      medications: document.medications.map((m) => ({
        name: m.name,
        dosage: m.dosage,
        frequency: m.frequency,
        duration: m.duration,
      })),
      labResults: document.lab_results.map((l) => ({
        testName: l.test_name,
        value: l.value,
        unit: l.unit,
        referenceRange: l.reference_range,
        status: l.status,
        testDate: document.document_date ?? null,
      })),
    });
  } catch (err) {
    console.error("[MediLog] Failed to update document after extraction:", err);
  }

  await telegramSendMessage(
    token,
    chatId,
    formatSummary(document, verificationStatus, member?.name ?? userName),
  );
}

export async function GET(): Promise<Response> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const configured = Boolean(token);
  if (token) {
    await telegramSetMyCommands(token).catch(() => {});
  }
  return Response.json({
    ok: true,
    name: "MediLog Telegram webhook",
    configured,
    usage: "POST Telegram updates to this endpoint after setting the webhook.",
  });
}

export async function POST(request: Request): Promise<Response> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return Response.json(
      { ok: false, error: "TELEGRAM_BOT_TOKEN is not configured." },
      { status: 500 },
    );
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return Response.json(
      { ok: false, error: "Invalid request body." },
      { status: 400 },
    );
  }

  const callback = update.callback_query;
  if (callback) {
    try {
      await handleCallbackQuery(token, callback);
      return Response.json({ ok: true });
    } catch (err) {
      console.error("[MediLog] Telegram callback error:", err);
      const msg = err instanceof Error ? err.message : String(err);
      return Response.json({ ok: false, error: msg }, { status: 500 });
    }
  }

  const message = update.message;
  if (!message) {
    return Response.json({ ok: true });
  }

  console.log("[MediLog] telegram update:", {
    from: message.from?.username ?? null,
    hasPhoto: Boolean(message.photo && message.photo.length > 0),
    hasDocument: Boolean(message.document),
    documentMime: message.document?.mime_type ?? null,
    hasText: Boolean(message.text),
  });

  try {
    await handleUpdate(token, message);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("[MediLog] Telegram webhook error:", err);
    try {
      await telegramSendMessage(
        token,
        message.chat.id,
        "⚠️ Something went wrong processing your message. Please try again.",
      );
    } catch {
      // ignore secondary send failure
    }
    const msg = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: msg }, { status: 500 });
  }
}
