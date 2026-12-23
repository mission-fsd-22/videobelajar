export const accountKey = 'videobelajar.demoAccount.v1';
export const markerKey = 'videobelajar.demoLoggedIn.v1';

export function readAccount() {
  try {
    const record = JSON.parse(localStorage.getItem(accountKey));
    if (!record || record.version !== 1 ||
        !['name', 'email', 'phone', 'password'].every(key =>
          typeof record[key] === 'string' && record[key].trim()) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email) ||
        !['Wanita', 'Pria'].includes(record.gender)) return null;
    return record;
  } catch {
    return null;
  }
}

export function isDemoLoggedIn() {
  try {
    const record = readAccount();
    const marker = JSON.parse(localStorage.getItem(markerKey));
    return !!record && !!marker && marker.version === 1 &&
      typeof marker.email === 'string' && marker.email === record.email;
  } catch {
    return false;
  }
}
