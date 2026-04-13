import { Connection } from "jsforce";
import type { ConnectionState } from "./types.js";

let state: ConnectionState | null = null;

/**
 * Connect via username + password (+ optional security token appended to password).
 * loginUrl defaults to https://login.salesforce.com; use https://test.salesforce.com for sandboxes.
 */
export async function connectWithCredentials(
  loginUrl: string,
  username: string,
  password: string
): Promise<ConnectionState> {
  const conn = new Connection({ loginUrl });
  const result = await conn.login(username, password);

  state = {
    conn,
    instanceUrl: conn.instanceUrl,
    orgId: result.organizationId,
    username: result.id ?? username,
  };

  return state;
}

/**
 * Connect using an already-obtained access token (e.g. from SF CLI or OAuth flow).
 */
export async function connectWithAccessToken(
  instanceUrl: string,
  accessToken: string
): Promise<ConnectionState> {
  const conn = new Connection({ instanceUrl, accessToken });

  // Verify the token works and fetch org identity.
  const identity = await conn.identity();

  state = {
    conn,
    instanceUrl,
    orgId: identity.organization_id,
    username: identity.username,
  };

  return state;
}

/**
 * Returns the active connection or throws if not yet connected.
 */
export function getConnection(): ConnectionState {
  if (!state) {
    throw new Error(
      "Not connected to a Salesforce org. Call sf_connect_credentials or sf_connect_token first."
    );
  }
  return state;
}

/**
 * Disconnect and clear state.
 */
export function disconnect(): void {
  state = null;
}

export function isConnected(): boolean {
  return state !== null;
}
