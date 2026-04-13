import { z } from "zod";
import type { Field, Record as SFRecord } from "jsforce";
import { getConnection } from "../connection.js";
import type { FieldInfo, ObjectSummary } from "../types.js";

// ── Schemas ───────────────────────────────────────────────────────────────────

export const sfListObjectsSchema = z.object({
  includeStandard: z
    .boolean()
    .default(true)
    .describe("Include standard (non-custom) objects."),
  includeCustom: z
    .boolean()
    .default(true)
    .describe("Include custom objects."),
  nameFilter: z
    .string()
    .optional()
    .describe("Optional case-insensitive substring filter on the object name."),
});

export const sfDescribeObjectSchema = z.object({
  objectName: z
    .string()
    .describe("API name of the SObject to describe, e.g. Account or Case."),
  includeFormulas: z
    .boolean()
    .default(false)
    .describe("Include formula field expressions in the output."),
});

export const sfListMetadataSchema = z.object({
  metadataType: z
    .string()
    .describe(
      "Salesforce metadata type, e.g. ApexClass, Flow, CustomObject, LightningComponentBundle, ValidationRule, etc."
    ),
  nameFilter: z
    .string()
    .optional()
    .describe("Optional substring filter on the component name."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(2000)
    .default(200)
    .describe("Maximum number of records to return."),
});

export const sfQuerySchema = z.object({
  soql: z
    .string()
    .describe(
      "A valid SOQL query to run against the org. Read-only; SELECT queries only."
    ),
  useToolingApi: z
    .boolean()
    .default(false)
    .describe(
      "Set to true to run the query against the Tooling API instead of the standard data API."
    ),
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function mapField(f: Field): FieldInfo {
  return {
    name: f.name,
    label: f.label,
    type: f.type,
    length: f.length ?? undefined,
    referenceTo: f.referenceTo?.length ? (f.referenceTo as string[]) : undefined,
    required: !f.nillable && f.createable,
    unique: f.unique ?? false,
    externalId: f.externalId ?? false,
    helpText: f.inlineHelpText ?? null,
    calculatedFormula: f.calculatedFormula ?? undefined,
  };
}

// ── Handlers ──────────────────────────────────────────────────────────────────

export async function handleListObjects(
  args: z.infer<typeof sfListObjectsSchema>
) {
  const { conn } = getConnection();
  const { includeStandard, includeCustom, nameFilter } = args;

  const global = await conn.describeGlobal();
  let objects = global.sobjects ?? [];

  if (!includeStandard) objects = objects.filter((o) => o.custom);
  if (!includeCustom) objects = objects.filter((o) => !o.custom);
  if (nameFilter) {
    const lower = nameFilter.toLowerCase();
    objects = objects.filter((o) => o.name.toLowerCase().includes(lower));
  }

  const result = objects.map((o) => ({
    name: o.name,
    label: o.label,
    custom: o.custom,
    queryable: o.queryable,
    keyPrefix: o.keyPrefix ?? null,
  }));

  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ total: result.length, objects: result }, null, 2),
      },
    ],
  };
}

export async function handleDescribeObject(
  args: z.infer<typeof sfDescribeObjectSchema>
) {
  const { conn } = getConnection();
  const { objectName, includeFormulas } = args;

  const meta = await conn.describe(objectName);

  const fields: FieldInfo[] = (meta.fields ?? []).map(mapField);
  const filteredFields = includeFormulas
    ? fields
    : fields.map(({ calculatedFormula: _, ...rest }) => rest);

  const summary: ObjectSummary = {
    name: meta.name,
    label: meta.label,
    labelPlural: meta.labelPlural,
    keyPrefix: meta.keyPrefix ?? null,
    custom: meta.custom,
    customSetting: meta.customSetting ?? false,
    queryable: meta.queryable,
    fields: filteredFields,
  };

  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(summary, null, 2),
      },
    ],
  };
}

export async function handleListMetadata(
  args: z.infer<typeof sfListMetadataSchema>
) {
  const { conn } = getConnection();
  const { metadataType, nameFilter, limit } = args;

  // Use Tooling API for richer types; fall back to Metadata API list for others.
  const toolingTypes = new Set([
    "ApexClass",
    "ApexTrigger",
    "ApexPage",
    "ApexComponent",
    "Flow",
    "FlowDefinition",
    "LightningComponentBundle",
    "AuraDefinitionBundle",
    "ValidationRule",
    "CustomField",
    "CustomObject",
    "StaticResource",
    "EmailTemplate",
    "PermissionSet",
    "Profile",
  ]);

  let records: { id: string; name: string; [key: string]: unknown }[] = [];

  if (toolingTypes.has(metadataType)) {
    const nameClause = nameFilter
      ? ` WHERE DeveloperName LIKE '%${nameFilter}%' OR FullName LIKE '%${nameFilter}%'`
      : "";
    const query = `SELECT Id, DeveloperName, FullName, ApiVersion, NamespacePrefix FROM ${metadataType}${nameClause} LIMIT ${limit}`;

    try {
      const result = await conn.tooling.query<SFRecord & {
        Id: string;
        DeveloperName: string;
        FullName: string;
        ApiVersion?: number;
        NamespacePrefix?: string;
      }>(query);

      records = (result.records ?? []).map((r) => ({
        id: r.Id,
        name: r.FullName ?? r.DeveloperName,
        developerName: r.DeveloperName,
        apiVersion: r.ApiVersion,
        namespace: r.NamespacePrefix ?? null,
      }));
    } catch {
      // Some types don't expose all columns – fall back to minimal query.
      const fallbackQuery = `SELECT Id, DeveloperName FROM ${metadataType}${nameFilter ? ` WHERE DeveloperName LIKE '%${nameFilter}%'` : ""} LIMIT ${limit}`;
      const result = await conn.tooling.query<SFRecord & {
        Id: string;
        DeveloperName: string;
      }>(fallbackQuery);
      records = (result.records ?? []).map((r) => ({
        id: r.Id,
        name: r.DeveloperName,
      }));
    }
  } else {
    // Metadata API list call for non-tooling types.
    const listResult = await conn.metadata.list([{ type: metadataType }]);
    const items = Array.isArray(listResult) ? listResult : listResult ? [listResult] : [];
    records = items
      .filter((i) => !nameFilter || i.fullName.toLowerCase().includes(nameFilter.toLowerCase()))
      .slice(0, limit)
      .map((i) => ({
        id: i.id ?? "",
        name: i.fullName,
        namespace: i.namespacePrefix ?? null,
        lastModifiedDate: i.lastModifiedDate,
        lastModifiedByName: i.lastModifiedByName,
      }));
  }

  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          { metadataType, total: records.length, components: records },
          null,
          2
        ),
      },
    ],
  };
}

export async function handleQuery(args: z.infer<typeof sfQuerySchema>) {
  const { conn } = getConnection();
  const { soql, useToolingApi } = args;

  if (!/^\s*SELECT\b/i.test(soql)) {
    throw new Error("Only SELECT queries are allowed.");
  }

  const result = useToolingApi
    ? await conn.tooling.query(soql)
    : await conn.query(soql);

  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            totalSize: result.totalSize,
            done: result.done,
            records: result.records,
          },
          null,
          2
        ),
      },
    ],
  };
}
