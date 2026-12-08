import { NextResponse } from 'next/server';
import { getAuthContext } from '../../../../lib/auth.js';
import { isSupabaseConfigured } from '../../../../lib/supabaseAdmin.js';
import { listUsers, createUser } from '../../../../lib/userStore.js';

export async function GET() {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (auth.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const supabaseConfigured = isSupabaseConfigured();
    const users = supabaseConfigured ? await listUsers() : [];
    return NextResponse.json({ users, supabaseConfigured });
  } catch (error) {
    console.error('Admin list users error:', error);
    return NextResponse.json({ error: error.message || 'Failed to load users' }, { status: 500 });
  }
}

export async function POST(request) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (auth.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Supabase is not configured in .env.local' },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const result = await createUser({
      name: body?.name,
      durationDays: body?.durationDays,
      expiresAt: body?.expiresAt,
      dailyLimit: body?.dailyLimit,
      storageLimitMb: body?.storageLimitMb,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Failed to create user' },
      { status: 400 }
    );
  }
}

