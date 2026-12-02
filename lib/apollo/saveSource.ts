import { ApolloLink } from "@apollo/client";
import type { OperationDefinitionNode } from "graphql";
import { Platform } from "react-native";

// Every save the app makes is recorded as coming from mobile (backend SaveSource "mobile"),
// with the platform in source_ref. A save document opts in by declaring $source / $source_ref;
// values a caller passes explicitly are kept.
export const SAVE_SOURCE = "mobile";
export const SAVE_SOURCE_REF: string = Platform.OS;

export function declaredVariables(query: { definitions: readonly unknown[] }): Set<string> {
  const names = new Set<string>();
  for (const def of query.definitions as OperationDefinitionNode[]) {
    if (def.kind !== "OperationDefinition") continue;
    for (const v of def.variableDefinitions ?? []) names.add(v.variable.name.value);
  }
  return names;
}

export function withSaveSource(
  variables: Record<string, unknown>,
  declared: Set<string>
): Record<string, unknown> {
  const next = { ...variables };
  if (declared.has("source") && next.source == null) next.source = SAVE_SOURCE;
  if (declared.has("source_ref") && next.source_ref == null) next.source_ref = SAVE_SOURCE_REF;
  return next;
}

export const saveSourceLink = new ApolloLink((operation, forward) => {
  operation.variables = withSaveSource(operation.variables ?? {}, declaredVariables(operation.query));
  return forward(operation);
});
