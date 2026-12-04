import { NextResponse } from 'next/server';
import { getAuthContext } from '../../../../lib/auth.js';
import { getWorkspaceConfig, saveWorkspaceConfig } from '../../../../lib/configStore.js';

export async function GET() {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const config = await getWorkspaceConfig();
  return NextResponse.json({ config });
}

export async function PUT(request) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (auth.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try {
    const body = await request.json();
    const config = await saveWorkspaceConfig(body || {});
    return NextResponse.json({ config });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Gagal menyimpan konfigurasi' },
      { status: 400 }
    );
  }
}

