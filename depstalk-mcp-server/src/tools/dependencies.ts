import { z } from "zod";
import type { Record as SFRecord } from "jsforce";
import { getConnection } from "../connection.js";
import type { DependencyRecord, DependencySummary } from "../types.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Run a Tooling API SOQL query and return typed rows.
 */
async function toolingQuery<T extends SFRecord>(
  query: string
): Promise<T[]> {
  const { conn } = getConnection();
  const result = await conn.tooling.query<T>(query);
  return result.records ?? [];
}

function summariseDependant(r: DependencyRecord): DependencySummary {
  return {
    id: r.MetadataComponentId,
    name: r.MetadataComponentName,
    type: r.MetadataComponentType,
    namespace: r.MetadataComponentNamespace ?? null,
  };
}

function summariseReference(r: DependencyRecord): DependencySummary {
  return {
    id: r.RefMetadataComponentId,
    name: r.RefMetadataComponentName,
    type: r.RefMetadataComponentType,
    namespace: r.RefMetadataComponentNamespace ?? null,
  };
}

const DEP_FIELDS = [
  "MetadataComponentId",
  "MetadataComponentName",
  "MetadataComponentType",
  "MetadataComponentNamespace",
  "RefMetadataComponentId",
  "RefMetadataComponentName",
  "RefMetadataComponentType",
  "RefMetadataComponentNamespace",
].join(", ");

// ── Schemas ───────────────────────────────────────────────────────────────────

export const sfFieldDependenciesSchema = z.object({
  objectName: z
    .string()
    .describe("API name of the SObject, e.g. Account or My_Object__c."),
  fieldName: z
    .string()
    .describe(
      "API name of the field, e.g. AnnualRevenue or My_Field__c. Do NOT include the object prefix."
    ),
});

export const sfComponentDependenciesSchema = z.object({
  componentType: z
    .string()
    .describe(
      "Metadata type, e.g. ApexClass, Flow, CustomObject, LightningComponentBundle, etc."
    ),
  componentName: z
    .string()
    .describe("API name of the component, e.g. MyApexClass or My_Flow."),
  direction: z
    .enum(["dependents", "references", "both"])
    .default("both")
    .describe(
      "dependents = what uses this component; references = what this component uses; both = full picture."
    ),
});

export const sfDependencySearchSchema = z.object({
  searchTerm: z
    .string()
    .describe(
      "Partial or full component name to search across all dependency records."
    ),
  componentType: z
    .string()
    .optional()
    .describe("Optional metadata type filter, e.g. CustomField or ApexClass."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(500)
    .default(100)
    .describe("Maximum number of results to return."),
});

// ── Handlers ──────────────────────────────────────────────────────────────────

/**
 * Find every metadata component that directly references a given field.
 * Uses the Tooling API MetadataComponentDependency object.
 */
export async function handleFieldDependencies(
  args: z.infer<typeof sfFieldDependenciesSchema>
) {
  const { objectName, fieldName } = args;
  // Salesforce stores custom field names as ObjectName.FieldName in this object.
  const qualifiedName = `${objectName}.${fieldName}`;

  const rows = await toolingQuery<DependencyRecord>(
    `SELECT ${DEP_FIELDS}
     FROM MetadataComponentDependency
     WHERE RefMetadataComponentName = '${qualifiedName}'
       AND RefMetadataComponentType = 'CustomField'`
  );

  const dependents = rows.map(summariseDependant);

  // Group by type for easier reading.
  const byType: Record<string, DependencySummary[]> = {};
  for (const d of dependents) {
    (byType[d.type] ??= []).push(d);
  }

  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            field: qualifiedName,
            totalDependents: dependents.length,
            byType,
          },
          null,
          2
        ),
      },
    ],
  };
}

/**
 * Get the full dependency picture for any metadata component:
 *   - dependents: things that USE this component
 *   - references: things this component USES
 */
export async function handleComponentDependencies(
  args: z.infer<typeof sfComponentDependenciesSchema>
) {
  const { componentType, componentName, direction } = args;

  const results: {
    dependents?: DependencySummary[];
    references?: DependencySummary[];
  } = {};

  if (direction === "dependents" || direction === "both") {
    const rows = await toolingQuery<DependencyRecord>(
      `SELECT ${DEP_FIELDS}
       FROM MetadataComponentDependency
       WHERE RefMetadataComponentName = '${componentName}'
         AND RefMetadataComponentType = '${componentType}'`
    );
    results.dependents = rows.map(summariseDependant);
  }

  if (direction === "references" || direction === "both") {
    const rows = await toolingQuery<DependencyRecord>(
      `SELECT ${DEP_FIELDS}
       FROM MetadataComponentDependency
       WHERE MetadataComponentName = '${componentName}'
         AND MetadataComponentType = '${componentType}'`
    );
    results.references = rows.map(summariseReference);
  }

  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            component: { type: componentType, name: componentName },
            dependentCount: results.dependents?.length ?? 0,
            referenceCount: results.references?.length ?? 0,
            ...results,
          },
          null,
          2
        ),
      },
    ],
  };
}

/**
 * Search across all MetadataComponentDependency records by name fragment.
 * Useful when you know part of a component name and want to discover its usage.
 */
export async function handleDependencySearch(
  args: z.infer<typeof sfDependencySearchSchema>
) {
  const { searchTerm, componentType, limit } = args;

  const typeFilter = componentType
    ? ` AND RefMetadataComponentType = '${componentType}'`
    : "";

  const rows = await toolingQuery<DependencyRecord>(
    `SELECT ${DEP_FIELDS}
     FROM MetadataComponentDependency
     WHERE RefMetadataComponentName LIKE '%${searchTerm}%'${typeFilter}
     LIMIT ${limit}`
  );

  // Group results by referenced component.
  const grouped: Record<
    string,
    { refType: string; dependents: DependencySummary[] }
  > = {};

  for (const row of rows) {
    const key = `${row.RefMetadataComponentType}::${row.RefMetadataComponentName}`;
    if (!grouped[key]) {
      grouped[key] = {
        refType: row.RefMetadataComponentType,
        dependents: [],
      };
    }
    grouped[key].dependents.push(summariseDependant(row));
  }

  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            searchTerm,
            totalRows: rows.length,
            matchedComponents: Object.keys(grouped).length,
            results: Object.entries(grouped).map(([key, value]) => ({
              component: key.split("::")[1],
              type: value.refType,
              dependentCount: value.dependents.length,
              dependents: value.dependents,
            })),
          },
          null,
          2
        ),
      },
    ],
  };
}
