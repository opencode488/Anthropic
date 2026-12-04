import { NextResponse } from 'next/server';
import {
  getAuthContext,
  verifyAdminCredentials,
  getAdminCredentials,
  signSessionToken,
  SESSION_COOKIE_NAME,
} from '../../../lib/auth.js';
import { authenticateUserCredentials } from '../../../lib/userStore.js';
import { isSupabaseConfigured } from '../../../lib/supabaseAdmin.js';
import { checkRateLimit, getClientIp } from '../../../lib/rateLimit.js';

export async function GET() {
  const ctx = await getAuthContext();
  return NextResponse.json({
    ...ctx,
    supabaseConfigured: isSupabaseConfigured(),
  });
}

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`auth:${ip}`, { limit: 15, windowMs: 60000 });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many login attempts. Try again in ${rate.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const body = await request.json();
    const username = String(body?.username || '').trim();
    const password = String(body?.password || body?.token || '').trim();

    if (!username || !password) {
      return NextResponse.json(
        { error: 'Username and password are required' },
        { status: 400 }
      );
    }

    // 1. Check Admin / Developer credentials first
    if (verifyAdminCredentials(username, password)) {
      const creds = getAdminCredentials();
      const adminName = creds.username || 'Admin';
      const sessionToken = signSessionToken({
        userId: 'admin',
        role: 'admin',
        userName: adminName,
      });
      const response = NextResponse.json({
        authenticated: true,
        role: 'admin',
        userId: 'admin',
        userName: adminName,
      });
      response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 30 * 24 * 60 * 60,
      });
      return response;
    }

    // 2. Otherwise authenticate tenant username + generated token password in Supabase
    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: 'Invalid username or password' },
        { status: 401 }
      );
    }

    const result = await authenticateUserCredentials(username, password);
    if (!result.ok) {
      return NextResponse.json({ error: result.reason }, { status: 401 });
    }

    const sessionToken = signSessionToken({
      userId: result.user.id,
      role: 'user',
      userName: result.user.name,
      sessionVersion: result.user.session_version ?? null,
    });
    const response = NextResponse.json({
      authenticated: true,
      role: 'user',
      userId: result.user.id,
      userName: result.user.name,
      expiresAt: result.user.expires_at,
    });
    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });
    return response;
  } catch (error) {
    console.error('Auth error:', error);
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  response.cookies.set('agent_ai_chat_id', '', {
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}
