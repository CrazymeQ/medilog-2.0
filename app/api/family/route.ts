import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { hashPassword, readSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getSupabase } from "@/lib/data";
import { resolveFamilyContext } from "@/lib/family-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface FamilyMemberRow {
  id: string;
  user_id: string;
  name: string;
  relation: string;
  dob: string | null;
  pin_hash: string | null;
  is_default: boolean;
  created_at: string;
}

// Never expose pin_hash to the client — only whether a PIN is set.
function toPublicMember(row: FamilyMemberRow) {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    relation: row.relation,
    dob: row.dob,
    is_default: row.is_default,
    created_at: row.created_at,
    has_pin: Boolean(row.pin_hash),
  };
}

async function sessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return readSessionToken(token)?.userId ?? null;
}

// GET /api/family — list the signed-in user's family profiles.
export async function GET(): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  const { data, error } = await supabase
    .from("family_members")
    .select("*")
    .eq("user_id", userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[MediLog] family_members list failed:", error);
    return NextResponse.json(
      { error: "Failed to load family members." },
      { status: 500 },
    );
  }

  let members = (data ?? []) as FamilyMemberRow[];

  // Respect self_only access scope: a member who claimed a Profile Key with
  // "Own Profile Only" sees only the profile linked to their login.
  const ctx = await resolveFamilyContext(userId);
  const familyCode = ctx?.familyCode ?? null;
  const accessScope = ctx?.accessScope ?? "family_member";

  if (accessScope === "self_only" && ctx?.linkedMemberId) {
    const { data: linked } = await supabase
      .from("family_members")
      .select("*")
      .eq("id", ctx.linkedMemberId)
      .maybeSingle();
    if (linked) {
      return NextResponse.json({
        members: [toPublicMember(linked as FamilyMemberRow)],
        familyCode,
        accessScope,
        selfOnly: true,
      });
    }
  }

  // First run: create a default "Self" profile and adopt existing records.
  if (members.length === 0) {
    const { data: created, error: createError } = await supabase
      .from("family_members")
      .insert({
        user_id: userId,
        name: "Self",
        relation: "Self",
        is_default: true,
      })
      .select("*")
      .single();

    if (createError || !created) {
      console.error("[MediLog] family_members default insert failed:", createError);
      return NextResponse.json(
        { error: "Failed to create default family profile." },
        { status: 500 },
      );
    }

    const self = created as FamilyMemberRow;
    members = [self];

    // Backfill the user's existing records onto the new Self profile.
    const { error: docBackfillError } = await supabase
      .from("documents")
      .update({ member_id: self.id })
      .eq("user_id", userId)
      .is("member_id", null);
    if (docBackfillError) {
      console.error("[MediLog] documents member_id backfill failed:", docBackfillError);
    }

    const { data: userDocs, error: docsError } = await supabase
      .from("documents")
      .select("id")
      .eq("user_id", userId);
    if (docsError) {
      console.error("[MediLog] documents lookup for backfill failed:", docsError);
    }
    const docIds = ((userDocs ?? []) as { id: string }[]).map((d) => d.id);

    // Manual medications belong directly to the user.
    const { error: medUserBackfillError } = await supabase
      .from("medications")
      .update({ member_id: self.id })
      .eq("user_id", userId)
      .is("member_id", null);
    if (medUserBackfillError) {
      console.error("[MediLog] medications member_id backfill failed:", medUserBackfillError);
    }

    if (docIds.length > 0) {
      const { error: medDocBackfillError } = await supabase
        .from("medications")
        .update({ member_id: self.id })
        .in("document_id", docIds)
        .is("member_id", null);
      if (medDocBackfillError) {
        console.error("[MediLog] medications document backfill failed:", medDocBackfillError);
      }

      const { error: labBackfillError } = await supabase
        .from("lab_results")
        .update({ member_id: self.id })
        .in("document_id", docIds)
        .is("member_id", null);
      if (labBackfillError) {
        console.error("[MediLog] lab_results member_id backfill failed:", labBackfillError);
      }
    }
  }

  return NextResponse.json({
    members: members.map(toPublicMember),
    familyCode,
    accessScope,
  });
}

// POST /api/family — create a new family profile.
export async function POST(request: Request): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const relation =
    typeof body.relation === "string" ? body.relation.trim() : "";

  if (!name) {
    return NextResponse.json({ error: "Name is required." }, { status: 400 });
  }
  if (!relation) {
    return NextResponse.json(
      { error: "Relation is required." },
      { status: 400 },
    );
  }

  let dob: string | null = null;
  if (body.dob !== undefined && body.dob !== null && body.dob !== "") {
    if (typeof body.dob !== "string") {
      return NextResponse.json(
        { error: "dob must be a date string (YYYY-MM-DD)." },
        { status: 400 },
      );
    }
    const trimmed = body.dob.trim();
    if (Number.isNaN(new Date(trimmed).getTime())) {
      return NextResponse.json(
        { error: "dob must be a valid date." },
        { status: 400 },
      );
    }
    dob = trimmed;
  }

  let pinHash: string | null = null;
  if (body.pin !== undefined && body.pin !== null && body.pin !== "") {
    const pin = String(body.pin).trim();
    if (!/^\d{4}$/.test(pin)) {
      return NextResponse.json(
        { error: "PIN must be exactly 4 digits." },
        { status: 400 },
      );
    }
    pinHash = hashPassword(pin);
  }

  const bloodGroup =
    typeof body.bloodGroup === "string" && body.bloodGroup.trim()
      ? body.bloodGroup.trim()
      : null;

  const baseRow = {
    user_id: userId,
    name,
    relation,
    dob,
    pin_hash: pinHash,
    is_default: false,
  };

  // Persist optional clinical baseline fields; retry without them if the
  // deployed family_members table does not have those columns yet.
  const payload: Record<string, unknown> = bloodGroup
    ? { ...baseRow, blood_group: bloodGroup }
    : baseRow;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = supabase as any;
  let inserted = await client
    .from("family_members")
    .insert(payload)
    .select("*")
    .single();
  if (inserted.error && bloodGroup) {
    inserted = await client
      .from("family_members")
      .insert(baseRow)
      .select("*")
      .single();
  }
  const { data, error } = inserted as {
    data: FamilyMemberRow | null;
    error: { message?: string } | null;
  };

  if (error || !data) {
    console.error("[MediLog] family_members insert failed:", error);
    return NextResponse.json(
      { error: error?.message ?? "Failed to create family member." },
      { status: 500 },
    );
  }

  return NextResponse.json(toPublicMember(data as FamilyMemberRow), {
    status: 201,
  });
}

// DELETE /api/family?id=<member_id> — remove a non-default family profile.
export async function DELETE(request: Request): Promise<NextResponse> {
  const userId = await sessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json(
      { error: "Query parameter id is required." },
      { status: 400 },
    );
  }

  const { data: member, error: fetchError } = await supabase
    .from("family_members")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError) {
    console.error("[MediLog] family_members lookup failed:", fetchError);
    return NextResponse.json(
      { error: "Failed to load family member." },
      { status: 500 },
    );
  }
  if (!member) {
    return NextResponse.json(
      { error: "Family member not found." },
      { status: 404 },
    );
  }
  if ((member as FamilyMemberRow).is_default) {
    return NextResponse.json(
      { error: "The default profile cannot be deleted." },
      { status: 400 },
    );
  }

  const { error: deleteError } = await supabase
    .from("family_members")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);

  if (deleteError) {
    console.error("[MediLog] family_members delete failed:", deleteError);
    return NextResponse.json(
      { error: "Failed to delete family member." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, id });
}
