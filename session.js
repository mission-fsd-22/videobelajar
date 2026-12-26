export async function readSession() {
  const response = await fetch('/api/session', { cache: 'no-store' });
  if (!response.ok) throw new Error('session');
  const data = await response.json();
  if (typeof data?.authenticated !== 'boolean') throw new Error('session');
  return data.authenticated;
}
