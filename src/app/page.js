import { connection } from 'next/server';
import { cookies } from 'next/headers';
import { getAuthContext } from '@/lib/auth';
import { getModelsData } from '@/lib/models';
import { getMemberModelsPayload } from '@/lib/modelSelection';
import { listChats, getChat } from '@/lib/chatStore';
import { getSettings } from '@/lib/settingsStore';
import { listMemories } from '@/lib/memoryStore';
import { getUserQuotaStatus } from '@/lib/quotaStore';
import { getWorkspaceConfig } from '@/lib/configStore';
import ChatWorkspace from '@/components/ChatWorkspace';
import LoginGate from '@/components/LoginGate';

export default async function Home() {
  await connection();
  const auth = await getAuthContext();

  if (!auth.authenticated) {
    return <LoginGate />;
  }

  const cookieStore = await cookies();
  const activeChatCookie = cookieStore.get('agent_ai_chat_id')?.value || '';

  const isAdmin = auth.role === 'admin';

  const [
    initialModelsData,
    initialChats,
    requestedActiveChat,
    initialSettings,
    initialMemories,
    initialQuota,
    initialConfig,
  ] = await Promise.all([
    isAdmin
      ? Promise.race([
          getModelsData(false),
          new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
        ])
      : Promise.resolve(getMemberModelsPayload()),
    listChats(auth.userId),
    activeChatCookie && activeChatCookie !== 'new'
      ? getChat(activeChatCookie, auth.userId)
      : Promise.resolve(null),
    getSettings(auth.userId),
    listMemories(auth.userId),
    getUserQuotaStatus(auth.userId, auth.dailyLimit, auth.role),
    getWorkspaceConfig(),
  ]);

  let initialActiveChat = requestedActiveChat;
  if (!initialActiveChat && activeChatCookie !== 'new' && initialChats.length > 0) {
    initialActiveChat = await getChat(initialChats[0].id, auth.userId);
  }

  return (
    <ChatWorkspace
      initialModelsData={initialModelsData}
      initialChats={initialChats}
      initialActiveChat={initialActiveChat}
      initialSettings={initialSettings}
      initialMemories={initialMemories}
      initialQuota={initialQuota}
      initialConfig={initialConfig}
      authInfo={auth}
    />
  );
}
