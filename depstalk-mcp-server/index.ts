import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

// Connection tools
import {
  sfConnectCredentialsSchema,
  sfConnectTokenSchema,
  handleConnectCredentials,
  handleConnectToken,
  handleDisconnect,
  handleConnectionStatus,
} from "./src/tools/connect.js";

// Dependency tools
import {
  sfFieldDependenciesSchema,
  sfComponentDependenciesSchema,
  sfDependencySearchSchema,
  handleFieldDependencies,
  handleComponentDependencies,
  handleDependencySearch,
} from "./src/tools/dependencies.js";

// Metadata / query tools
import {
  sfListObjectsSchema,
  sfDescribeObjectSchema,
  sfListMetadataSchema,
  sfQuerySchema,
  handleListObjects,
  handleDescribeObject,
  handleListMetadata,
  handleQuery,
} from "./src/tools/metadata.js";

// Visualisation tools
import {
  sfDependencyMapSchema,
  handleDependencyMap,
} from "./src/tools/visualize.js";

// ── Tool registry ─────────────────────────────────────────────────────────────

const TOOLS = [
  // -- Connection management --
  {
    name: "sf_connect_credentials",
    description:
      "Connect to a Salesforce org using username and password (with optional security token appended to the password). Use loginUrl https://test.salesforce.com for sandboxes.",
    inputSchema: zodToJsonSchema(sfConnectCredentialsSchema),
  },
  {
    name: "sf_connect_token",
    description:
      "Connect to a Salesforce org using an existing access token and instance URL. Useful when the token was obtained via the SF CLI (`sf org display`) or an OAuth flow.",
    inputSchema: zodToJsonSchema(sfConnectTokenSchema),
  },
  {
    name: "sf_disconnect",
    description: "Disconnect from the current Salesforce org and clear session state.",
    inputSchema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "sf_connection_status",
    description: "Check whether a Salesforce org is currently connected and return basic org details.",
    inputSchema: { type: "object", properties: {}, required: [] },
  },

  // -- Dependency inspection --
  {
    name: "sf_field_dependencies",
    description:
      "Find every metadata component (Apex classes, flows, validation rules, page layouts, etc.) that directly references a given custom field. Uses the Tooling API MetadataComponentDependency object.",
    inputSchema: zodToJsonSchema(sfFieldDependenciesSchema),
  },
  {
    name: "sf_component_dependencies",
    description:
      "Get the full dependency picture for any metadata component: what uses it (dependents) and/or what it uses (references). Supports ApexClass, Flow, LightningComponentBundle, CustomObject, ValidationRule, and any other Tooling API metadata type.",
    inputSchema: zodToJsonSchema(sfComponentDependenciesSchema),
  },
  {
    name: "sf_dependency_search",
    description:
      "Search across MetadataComponentDependency by partial component name. Returns all components that reference any matching name, grouped by the referenced component.",
    inputSchema: zodToJsonSchema(sfDependencySearchSchema),
  },

  // -- Metadata browsing --
  {
    name: "sf_list_objects",
    description:
      "List all SObjects (standard and/or custom) in the org with basic metadata. Supports name filtering.",
    inputSchema: zodToJsonSchema(sfListObjectsSchema),
  },
  {
    name: "sf_describe_object",
    description:
      "Get detailed metadata for a specific SObject including all field definitions, types, references, and optional formula expressions.",
    inputSchema: zodToJsonSchema(sfDescribeObjectSchema),
  },
  {
    name: "sf_list_metadata",
    description:
      "List metadata components of a given type (e.g. ApexClass, Flow, LightningComponentBundle, ValidationRule). Uses the Tooling API for supported types and the Metadata API for others.",
    inputSchema: zodToJsonSchema(sfListMetadataSchema),
  },
  {
    name: "sf_query",
    description:
      "Execute a read-only SOQL SELECT query against the org's data API or Tooling API. Useful for exploring data alongside dependency information.",
    inputSchema: zodToJsonSchema(sfQuerySchema),
  },

  // -- Visualisation --
  {
    name: "sf_dependency_map",
    description:
      "Generate an SVG dependency map from the results of sf_field_dependencies or sf_component_dependencies. Pass the focus component and arrays of dependents/references to produce a hub-and-spoke diagram colour-coded by metadata type. Returns raw SVG markup.",
    inputSchema: zodToJsonSchema(sfDependencyMapSchema),
  },
] as const;

type ToolName = (typeof TOOLS)[number]["name"];

// ── Server setup ──────────────────────────────────────────────────────────────

const server = new Server(
  { name: "depstalk", version: "0.1.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name as ToolName) {
      // Connection
      case "sf_connect_credentials":
        return await handleConnectCredentials(
          sfConnectCredentialsSchema.parse(args)
        );
      case "sf_connect_token":
        return await handleConnectToken(sfConnectTokenSchema.parse(args));
      case "sf_disconnect":
        return handleDisconnect();
      case "sf_connection_status":
        return handleConnectionStatus();

      // Dependencies
      case "sf_field_dependencies":
        return await handleFieldDependencies(
          sfFieldDependenciesSchema.parse(args)
        );
      case "sf_component_dependencies":
        return await handleComponentDependencies(
          sfComponentDependenciesSchema.parse(args)
        );
      case "sf_dependency_search":
        return await handleDependencySearch(
          sfDependencySearchSchema.parse(args)
        );

      // Metadata
      case "sf_list_objects":
        return await handleListObjects(sfListObjectsSchema.parse(args));
      case "sf_describe_object":
        return await handleDescribeObject(sfDescribeObjectSchema.parse(args));
      case "sf_list_metadata":
        return await handleListMetadata(sfListMetadataSchema.parse(args));
      case "sf_query":
        return await handleQuery(sfQuerySchema.parse(args));

      // Visualisation
      case "sf_dependency_map":
        return handleDependencyMap(sfDependencyMapSchema.parse(args));

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: "text", text: `Error: ${message}` }],
      isError: true,
    };
  }
});

// ── Transport ─────────────────────────────────────────────────────────────────

const transport = new StdioServerTransport();
await server.connect(transport);
