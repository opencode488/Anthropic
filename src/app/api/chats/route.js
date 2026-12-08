import { NextResponse } from 'next/server';
import { getAuthContext } from '../../../lib/auth.js';
import { listChats, saveChat } from '../../../lib/chatStore.js';

export async function GET() {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const chats = await listChats(auth.userId);
    return NextResponse.json({ chats });
  } catch (error) {
    console.error('Failed to list chats:', error);
    return NextResponse.json({ error: 'Failed to list chats' }, { status: 500 });
  }
}

export async function POST(request) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > 35 * 1024 * 1024) {
      return NextResponse.json({ error: 'Chat payload too large (max 35 MB)' }, { status: 413 });
    }
    const body = await request.json();
    const chat = await saveChat(body || {}, auth.userId);
    return NextResponse.json({ chat }, { status: 201 });
  } catch (error) {
    console.error('Failed to save chat:', error);
    return NextResponse.json({ error: 'Failed to save chat' }, { status: 500 });
  }
}
