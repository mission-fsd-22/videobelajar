import { readFile } from 'node:fs/promises';
import { OAuth2Client } from 'google-auth-library';
import { createAppServer } from './app.mjs';

const clientId = process.env.GOOGLE_WEB_CLIENT_ID;
if (!clientId?.trim()) throw new Error('GOOGLE_WEB_CLIENT_ID is required');
if (!/^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new Error('GOOGLE_WEB_CLIENT_ID is invalid');
const port = Number(process.env.APP_PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('APP_PORT must be between 1 and 65535');
const keyPath = process.env.TLS_KEY_FILE;
const certPath = process.env.TLS_CERT_FILE;
if (!!keyPath !== !!certPath) throw new Error('TLS_KEY_FILE and TLS_CERT_FILE must be configured together');
const tls = keyPath ? { key: await readFile(keyPath), cert: await readFile(certPath) } : undefined;
const google = new OAuth2Client(clientId);
const app = createAppServer({
  clientId,
  secure: !!tls,
  async verifyCredential(credential, audience) {
    const ticket = await google.verifyIdToken({ idToken: credential, audience });
    const payload = ticket.getPayload();
    if (!payload?.sub) throw new Error('Missing subject');
    return { sub: payload.sub };
  },
});
const { origin } = await app.listen({ host: process.env.APP_HOST || '127.0.0.1', port, tls });
console.log(`App listening at ${origin}`);
