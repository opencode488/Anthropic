import { NextResponse } from 'next/server';
import { getAuthContext } from '../../../lib/auth.js';
import {
  listMemories,
  addMemory,
  deleteMemory,
  clearMemories,
} from '../../../lib/memoryStore.js';

export async function GET() {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const memories = await listMemories(auth.userId);
  return NextResponse.json({ memories });
}

export async function POST(request) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const result = await addMemory(body?.fact, auth.userId);
    return NextResponse.json({ item: result.item, memories: result.items }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Failed to save memory' },
      { status: 400 }
    );
  }
}

export async function DELETE(request) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  if (!id) {
    const memories = await clearMemories(auth.userId);
    return NextResponse.json({ memories });
  }
  const result = await deleteMemory(id, auth.userId);
  return NextResponse.json({ deleted: result.deleted, memories: result.items });
}

