import type { Connection, Record as SFRecord } from "jsforce";

/** Represents the active JSForce connection state held in memory. */
export interface ConnectionState {
  conn: Connection;
  instanceUrl: string;
  orgId: string;
  username: string;
}

/** A single row from Tooling API MetadataComponentDependency. */
export type DependencyRecord = SFRecord & {
  MetadataComponentId: string;
  MetadataComponentName: string;
  MetadataComponentType: string;
  MetadataComponentNamespace: string | null;
  RefMetadataComponentId: string;
  RefMetadataComponentName: string;
  RefMetadataComponentType: string;
  RefMetadataComponentNamespace: string | null;
};

/** Summarised dependency as returned to the MCP client. */
export interface DependencySummary {
  id: string;
  name: string;
  type: string;
  namespace: string | null;
}

export interface FieldInfo {
  name: string;
  label: string;
  type: string;
  length?: number;
  referenceTo?: string[];
  required: boolean;
  unique: boolean;
  externalId: boolean;
  formula?: string;
  helpText?: string | null;
  calculatedFormula?: string | null;
}

export interface ObjectSummary {
  name: string;
  label: string;
  labelPlural: string;
  keyPrefix: string | null;
  custom: boolean;
  customSetting: boolean;
  queryable: boolean;
  fields: Omit<FieldInfo, "calculatedFormula">[] | FieldInfo[];
}
