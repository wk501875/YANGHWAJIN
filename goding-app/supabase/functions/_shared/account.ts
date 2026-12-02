// Turns a verified 깨사모 member into a Supabase user + profile + session. Safe to run again after a partial failure:
// an auth user without a profile (left by an earlier crash) is picked up and completed instead of failing forever.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4';

export const emailOf = (userid: string) => `${userid.toLowerCase()}@kkaesamo.goding`;

/** Error that names the step it came from, so the screen can show a code and the logs show where it broke. */
export class StepError extends Error {
  constructor(public step: string, detail: unknown) {
    super(`${step}: ${detail instanceof Error ? detail.message : JSON.stringify(detail)}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retries short-lived failures (busy database, many logins at the same moment). */
async function retry<T>(step: string, fn: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let i = 0; i < 4; i++) {
    try { return await fn(); } catch (e) { last = e; await sleep(250 * (i + 1) ** 2); }
  }
  throw new StepError(step, last);
}

/**
 * `admin` must only ever do server work. verifyOtp signs the client in as that user, and a client that is signed in
 * sends the user's token instead of the service key, so the next request through it is checked by row-level
 * security and fails. That is why the session is minted on a throwaway client (`makeClient`), never on `admin`.
 */
// deno-lint-ignore no-explicit-any
export async function ensureAccount(admin: SupabaseClient, makeClient: () => SupabaseClient, m: any, hash: string) {
  const email = emailOf(m.userid);

  // generateLink creates the user when missing and returns it when it exists, so this works for new users,
  // returning users and half-created ones alike. (The link from a brand-new user is a sign-up link, so the
  // session below always uses a fresh link made once the user exists.)
  const userId = await retry('user', async () => {
    const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email, options: { data: { userid: m.userid } } });
    if (error || !data?.user) throw error ?? new Error('no user');
    return data.user.id;
  });

  const sex = String(m.sex || m.sexori).includes('자') ? '자매' : '형제';
  const profile = {
    id: userId,
    userid: m.userid,
    name: String(m.username ?? '').trim() || m.userid, // some accounts have no name filled in
    sex,
    church_id: String(m.chid ?? ''),
    birth_md: typeof m.birth === 'string' && m.birth.length >= 10 ? m.birth.slice(5, 10) : null,
    avatar: m.avatar ?? null,
  };
  await retry('profile', async () => {
    const { error } = await admin.from('profiles').upsert(profile, { onConflict: 'id' });
    if (error) throw error;
  });
  await retry('hash', async () => {
    const { error } = await admin.from('private_hashes').upsert({ user_id: userId, hash, updated_at: new Date().toISOString() });
    if (error) throw error;
  });

  const sess = await retry('session', async () => {
    const { data: link, error: le } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
    if (le || !link) throw le ?? new Error('no link');
    const { data, error } = await makeClient().auth.verifyOtp({ type: 'magiclink', token_hash: link.properties.hashed_token });
    if (error || !data.session) throw error ?? new Error('no session');
    return data.session;
  });
  return { access_token: sess.access_token, refresh_token: sess.refresh_token };
}
