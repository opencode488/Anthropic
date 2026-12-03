import { connection } from 'next/server';
import { cookies } from 'next/headers';
import { getAuthContext } from '@/lib/auth';
import { getModelsData } from '@/lib/models';
import { listChats, getChat } from '@/lib/chatStore';
import { getSettings } from '@/lib/settingsStore';
import { listMemories } from '@/lib/memoryStore';
import { getUserQuotaStatus } from '@/lib/quotaStore';
import ChatWorkspace from '@/components/ChatWorkspace';
import LoginGate from '@/components/LoginGate';

export default async function Home() {
  await connection();
  const auth = await getAuthContext();

  if (!auth.authenticated) {
    return <LoginGate />;
  }

  const cookieStore = await cookies();
  const activeChatId = cookieStore.get('agent_ai_chat_id')?.value || '';

  const [
    initialModelsData,
    initialChats,
    initialActiveChat,
    initialSettings,
    initialMemories,
    initialQuota,
  ] = await Promise.all([
    Promise.race([
      getModelsData(false),
      new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
    ]),
    listChats(auth.userId),
    activeChatId ? getChat(activeChatId, auth.userId) : Promise.resolve(null),
    getSettings(auth.userId),
    listMemories(auth.userId),
    getUserQuotaStatus(auth.userId, auth.dailyLimit, auth.role),
  ]);

  return (
    <ChatWorkspace
      initialModelsData={initialModelsData}
      initialChats={initialChats}
      initialActiveChat={initialActiveChat}
      initialSettings={initialSettings}
      initialMemories={initialMemories}
      initialQuota={initialQuota}
      authInfo={auth}
    />
  );
}
