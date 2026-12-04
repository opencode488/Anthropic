import { connection } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabaseAdmin';
import { listUsers } from '@/lib/userStore';
import { getWorkspaceConfig } from '@/lib/configStore';
import LoginGate from '@/components/LoginGate';
import AdminDashboard from '@/components/AdminDashboard';

export default async function AdminPage() {
  await connection();
  const auth = await getAuthContext();

  if (!auth.authenticated || auth.role !== 'admin') {
    return <LoginGate redirectPath="/admin" />;
  }

  const supabaseConfigured = isSupabaseConfigured();
  const [initialUsers, initialConfig, initialError] = await (async () => {
    const cfgPromise = getWorkspaceConfig();
    if (!supabaseConfigured) {
      return [[], await cfgPromise, ''];
    }
    try {
      const [users, cfg] = await Promise.all([listUsers(), cfgPromise]);
      return [users, cfg, ''];
    } catch (err) {
      return [[], await cfgPromise, err?.message || 'Gagal memuat data user dari Supabase'];
    }
  })();

  return (
    <AdminDashboard
      initialUsers={initialUsers}
      initialConfig={initialConfig}
      supabaseConfigured={supabaseConfigured}
      initialError={initialError}
    />
  );
}

