/**
 * Cloudflare Email Worker deployed by Relaynest. It forwards the raw MIME of
 * every routed message to the Relaynest webhook, signed with HMAC-SHA256.
 * If Relaynest answers with a 4xx (unknown recipient) the message is rejected;
 * on 5xx or network errors the worker throws so Cloudflare retries/defers.
 */
export const CLOUDFLARE_EMAIL_WORKER = `
export default {
  async email(message, env, ctx) {
    const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());
    const ts = Math.floor(Date.now() / 1000).toString();
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.RELAYNEST_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const prefix = new TextEncoder().encode(ts + '.');
    const payload = new Uint8Array(prefix.length + raw.length);
    payload.set(prefix, 0);
    payload.set(raw, prefix.length);
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, payload));
    const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
    const response = await fetch(env.RELAYNEST_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'content-type': 'message/rfc822',
        'x-relaynest-signature': 't=' + ts + ',v1=' + hex,
        'x-relaynest-recipients': message.to,
        'x-relaynest-sender': message.from,
      },
      body: raw,
    });
    if (response.status >= 400 && response.status < 500) {
      message.setReject('Recipient rejected by Relaynest');
      return;
    }
    if (!response.ok) throw new Error('Relaynest unavailable: ' + response.status);
  },
};
`
