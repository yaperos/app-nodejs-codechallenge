import {
  GraphQLError,
  Kind,
  type ASTVisitor,
  type SelectionSetNode,
  type ValidationContext,
  type ValidationRule,
} from 'graphql';

/**
 * Root fields allowed per operation. Each `transaction(...)` root field (or alias of it) is a
 * read, so without a limit one request could ask for thousands of transactions and hold the
 * database pool for everyone. 50 covers batched status polling (the stress test asks for 50 per
 * request).
 */
export const MAX_ROOT_FIELDS = 50;

/** Rejects, before execution, any operation with more than `maxRootFields` root fields. */
export function maxRootFieldsRule(maxRootFields: number): ValidationRule {
  return (context: ValidationContext): ASTVisitor => ({
    [Kind.OPERATION_DEFINITION](operation) {
      const rootFields = countFields(operation.selectionSet, context, new Set());
      if (rootFields > maxRootFields) {
        context.reportError(
          new GraphQLError(
            `The operation has ${rootFields} root fields; at most ${maxRootFields} are allowed`,
            { nodes: operation },
          ),
        );
      }
    },
  });
}

/** Counts the fields of a selection set, including those brought in by fragments. */
function countFields(
  selectionSet: SelectionSetNode,
  context: ValidationContext,
  visitedFragments: Set<string>,
): number {
  let count = 0;
  for (const selection of selectionSet.selections) {
    if (selection.kind === Kind.FIELD) {
      count += 1;
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      count += countFields(selection.selectionSet, context, visitedFragments);
    } else {
      // A fragment spread twice adds its fields once; fragment cycles are reported by the
      // standard NoFragmentCycles rule.
      const name = selection.name.value;
      const fragment = context.getFragment(name);
      if (fragment && !visitedFragments.has(name)) {
        visitedFragments.add(name);
        count += countFields(fragment.selectionSet, context, visitedFragments);
      }
    }
  }
  return count;
}
