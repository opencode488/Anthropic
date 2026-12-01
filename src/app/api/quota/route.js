import { NextResponse } from 'next/server';
import { getAuthContext } from '../../../lib/auth.js';
import { getUserQuotaStatus } from '../../../lib/quotaStore.js';

export async function GET() {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const quota = await getUserQuotaStatus(auth.userId, auth.dailyLimit, auth.role);
  return NextResponse.json({ quota });
}

