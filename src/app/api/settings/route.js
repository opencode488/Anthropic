import { NextResponse } from 'next/server';
import { getAuthContext } from '../../../lib/auth.js';
import { getSettings, saveSettings } from '../../../lib/settingsStore.js';

export async function GET() {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const settings = await getSettings(auth.userId);
  return NextResponse.json({ settings });
}

export async function PUT(request) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const settings = await saveSettings(
      {
        language: body?.language,
        memoryEnabled: body?.memoryEnabled,
      },
      auth.userId
    );
    return NextResponse.json({ settings });
  } catch (error) {
    console.error('Failed to save settings:', error);
    return NextResponse.json({ error: 'Failed to save settings' }, { status: 500 });
  }
}

