# Dependency Stalker (depstalk)

MCP server for inspecting Salesforce org dependencies. Connect to any org and get detailed insight into how fields and metadata components are used across Apex, Flows, page layouts, validation rules, and more.

## Requirements

- [Bun](https://bun.sh) v1.x
- A Salesforce org (production, sandbox, or scratch org)

## Setup

```bash
cd depstalk-mcp-server
bun install
```

## Running the server

```bash
bun run index.ts
```

The server communicates over stdio using the MCP protocol.

## MCP client configuration

Add to your MCP client config (e.g. Claude Desktop `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "depstalk": {
      "command": "bun",
      "args": ["run", "C:/path/to/depstalk/depstalk-mcp-server/index.ts"]
    }
  }
}
```

## Tools

### Connection

| Tool | Description |
|---|---|
| `sf_connect_credentials` | Connect with Salesforce username + password (append security token to password if required). Use `loginUrl: https://test.salesforce.com` for sandboxes. |
| `sf_connect_token` | Connect with an existing access token + instance URL (e.g. from `sf org display --json`). |
| `sf_disconnect` | Clear the active connection. |
| `sf_connection_status` | Show current connection details. |

### Dependency Inspection

| Tool | Description |
|---|---|
| `sf_field_dependencies` | Find every metadata component that references a given field (`objectName` + `fieldName`). Uses the Tooling API `MetadataComponentDependency` object. |
| `sf_component_dependencies` | Get dependents (what uses a component) and/or references (what a component uses) for any metadata type. |
| `sf_dependency_search` | Search dependencies by partial name across all metadata types. |

### Metadata Browsing

| Tool | Description |
|---|---|
| `sf_list_objects` | List all SObjects with optional name filter. |
| `sf_describe_object` | Describe an SObject's fields, types, references, and formulas. |
| `sf_list_metadata` | List components of a given metadata type (ApexClass, Flow, LightningComponentBundle, etc.). |
| `sf_query` | Run a read-only SOQL SELECT against the data API or Tooling API. |

## Example workflow

```
1. sf_connect_credentials → connect to the org
2. sf_field_dependencies { objectName: "Opportunity", fieldName: "StageName" }
   → see every Flow, Apex class, validation rule, etc. that references this field
3. sf_component_dependencies { componentType: "ApexClass", componentName: "OpportunityService", direction: "both" }
   → see what OpportunityService depends on AND what depends on it
4. sf_list_metadata { metadataType: "Flow", nameFilter: "Opportunity" }
   → list all Opportunity-related flows
```
