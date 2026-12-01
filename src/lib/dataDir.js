import os from 'os';
import path from 'path';

/**
 * Resolve writable data directory.
 * On serverless platforms (e.g. Vercel), process.cwd() is read-only (/var/task),
 * so non-Supabase fallback storage must use os.tmpdir().
 */
export function getDataRoot() {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(/*turbopackIgnore: true*/ os.tmpdir(), 'agent-ai-data');
  }
  return path.join(/*turbopackIgnore: true*/ process.cwd(), 'data');
}

export function getUserDataPath(userId = 'default', ...segments) {
  const root = getDataRoot();
  if (!userId || userId === 'default') {
    return path.join(/*turbopackIgnore: true*/ root, ...segments);
  }
  return path.join(/*turbopackIgnore: true*/ root, 'users', userId, ...segments);
}
