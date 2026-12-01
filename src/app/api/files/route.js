import { NextResponse } from 'next/server';
import { getAuthContext } from '../../../lib/auth.js';
import { listRecentAttachments } from '../../../lib/chatStore.js';

export async function GET() {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const files = await listRecentAttachments(auth.userId);
    return NextResponse.json({ files });
  } catch (error) {
    console.error('Failed to list recent files:', error);
    return NextResponse.json({ error: 'Failed to list files' }, { status: 500 });
  }
}

