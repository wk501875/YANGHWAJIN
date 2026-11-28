// Server-side 깨사모 API helper. dev_name and tokenId come from function secrets and never leave the server.

export const JBCH_BASE = 'https://api.jbch.org';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

function creds() {
  const dev_name = Deno.env.get('JBCH_DEV_NAME');
  const tokenId = Deno.env.get('JBCH_TOKEN');
  if (!dev_name || !tokenId) throw new Error('JBCH_DEV_NAME / JBCH_TOKEN secrets are not set');
  return { dev_name, tokenId };
}

// deno-lint-ignore no-explicit-any
export async function jbch<T = any>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${JBCH_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...creds(), ...body }),
  });
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    // A few endpoints answer in "status@@ok@@..." text form.
    return { status: 'text', raw: text } as T;
  }
}

/** multipart upload (게시판 첨부). One file per call. */
export async function jbchUpload(hash: string, file: Blob, filename: string, chId?: string) {
  const form = new FormData();
  const c = creds();
  form.append('dev_name', c.dev_name);
  form.append('tokenId', c.tokenId);
  form.append('hash', hash);
  if (chId) form.append('chId', chId);
  form.append('file', file, filename);
  const res = await fetch(`${JBCH_BASE}/in/boardb_upload_json.php`, { method: 'POST', body: form });
  return await res.json() as { status: string; result: { fileId: string; fileName: string } };
}
