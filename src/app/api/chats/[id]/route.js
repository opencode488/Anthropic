import { NextResponse } from 'next/server';
import { getAuthContext } from '../../../../lib/auth.js';
import { getChat, saveChat, renameChat, pinChat, deleteChat } from '../../../../lib/chatStore.js';

export async function GET(_request, context) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const chat = await getChat(id, auth.userId);
    if (!chat) {
      return NextResponse.json({ error: 'Chat not found' }, { status: 404 });
    }
    return NextResponse.json({ chat });
  } catch (error) {
    console.error('Failed to get chat:', error);
    return NextResponse.json({ error: 'Failed to load chat' }, { status: 500 });
  }
}

export async function PUT(request, context) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > 35 * 1024 * 1024) {
      return NextResponse.json({ error: 'Chat payload too large (max 35 MB)' }, { status: 413 });
    }
    const { id } = await context.params;
    const body = await request.json();
    const chat = await saveChat({ ...(body || {}), id }, auth.userId);
    return NextResponse.json({ chat });
  } catch (error) {
    console.error('Failed to update chat:', error);
    return NextResponse.json({ error: 'Failed to update chat' }, { status: 500 });
  }
}

export async function PATCH(request, context) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const body = await request.json();
    let updated = null;

    if (typeof body?.title === 'string') {
      updated = await renameChat(id, body.title, auth.userId);
      if (!updated) {
        return NextResponse.json({ error: 'Chat not found' }, { status: 404 });
      }
    }

    if (typeof body?.isPinned === 'boolean') {
      const pinRes = await pinChat(id, body.isPinned, auth.userId);
      if (!pinRes) {
        return NextResponse.json({ error: 'Chat not found' }, { status: 404 });
      }
      updated = { ...(updated || {}), ...pinRes };
    }

    if (!updated) {
      return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
    }

    return NextResponse.json({ chat: updated });
  } catch (error) {
    console.error('Failed to update chat:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update chat' },
      { status: 400 }
    );
  }
}

export async function DELETE(_request, context) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const deleted = await deleteChat(id, auth.userId);
    if (!deleted) {
      return NextResponse.json({ error: 'Chat not found' }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('Failed to delete chat:', error);
    return NextResponse.json({ error: 'Failed to delete chat' }, { status: 500 });
  }
}
