import { connection } from 'next/server';
import { getAuthContext } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabaseAdmin';
import { listUsers } from '@/lib/userStore';
import LoginGate from '@/components/LoginGate';
import AdminDashboard from '@/components/AdminDashboard';

export default async function AdminPage() {
  await connection();
  const auth = await getAuthContext();

  if (!auth.authenticated || auth.role !== 'admin') {
    return <LoginGate redirectPath="/admin" />;
  }

  const supabaseConfigured = isSupabaseConfigured();
  let initialUsers = [];
  let initialError = '';

  if (supabaseConfigured) {
    try {
      initialUsers = await listUsers();
    } catch (err) {
      initialError = err?.message || 'Gagal memuat data user dari Supabase';
    }
  }

  return (
    <AdminDashboard
      initialUsers={initialUsers}
      supabaseConfigured={supabaseConfigured}
      initialError={initialError}
    />
  );
}

