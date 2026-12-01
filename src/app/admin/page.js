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
  const initialUsers = supabaseConfigured ? await listUsers() : [];

  return (
    <AdminDashboard
      initialUsers={initialUsers}
      supabaseConfigured={supabaseConfigured}
    />
  );
}

