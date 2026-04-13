import { z } from "zod";
import {
  connectWithCredentials,
  connectWithAccessToken,
  disconnect,
  isConnected,
  getConnection,
} from "../connection.js";

// ── Schema definitions ────────────────────────────────────────────────────────

export const sfConnectCredentialsSchema = z.object({
  loginUrl: z
    .string()
    .url()
    .default("https://login.salesforce.com")
    .describe(
      "Salesforce login URL. Use https://test.salesforce.com for sandboxes."
    ),
  username: z.string().describe("Salesforce username (email)."),
  password: z
    .string()
    .describe(
      "Password with security token appended if required, e.g. MyPassword123TOKEN."
    ),
});

export const sfConnectTokenSchema = z.object({
  instanceUrl: z
    .string()
    .url()
    .describe("Salesforce instance URL, e.g. https://yourorg.my.salesforce.com"),
  accessToken: z.string().describe("A valid Salesforce access token."),
});

// ── Tool handlers ─────────────────────────────────────────────────────────────

export async function handleConnectCredentials(
  args: z.infer<typeof sfConnectCredentialsSchema>
) {
  const { loginUrl, username, password } = args;
  const state = await connectWithCredentials(loginUrl, username, password);
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            status: "connected",
            instanceUrl: state.instanceUrl,
            orgId: state.orgId,
            username: state.username,
          },
          null,
          2
        ),
      },
    ],
  };
}

export async function handleConnectToken(
  args: z.infer<typeof sfConnectTokenSchema>
) {
  const { instanceUrl, accessToken } = args;
  const state = await connectWithAccessToken(instanceUrl, accessToken);
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            status: "connected",
            instanceUrl: state.instanceUrl,
            orgId: state.orgId,
            username: state.username,
          },
          null,
          2
        ),
      },
    ],
  };
}

export function handleDisconnect() {
  disconnect();
  return {
    content: [{ type: "text" as const, text: "Disconnected from Salesforce org." }],
  };
}

export function handleConnectionStatus() {
  if (!isConnected()) {
    return {
      content: [{ type: "text" as const, text: JSON.stringify({ connected: false }) }],
    };
  }
  const { instanceUrl, orgId, username } = getConnection();
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ connected: true, instanceUrl, orgId, username }, null, 2),
      },
    ],
  };
}
