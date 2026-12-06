import { NextResponse } from 'next/server';
import { getAuthContext } from '../../../lib/auth.js';
import { getModelsData } from '../../../lib/models.js';
import { getMemberModelsPayload } from '../../../lib/modelSelection.js';

export async function GET(request) {
  const auth = await getAuthContext();
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (auth.role !== 'admin') {
    return NextResponse.json(getMemberModelsPayload());
  }
  try {
    const url = new URL(request.url);
    const forceRefresh = url.searchParams.get('refresh') === 'true';
    const data = await getModelsData(forceRefresh);
    return NextResponse.json(data);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch models' },
      { status: 500 }
    );
  }
}
