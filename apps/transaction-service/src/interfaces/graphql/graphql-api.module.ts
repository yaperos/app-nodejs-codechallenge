import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import type { EnvironmentVariables } from '../../config/environment.js';
import { MAX_ROOT_FIELDS, maxRootFieldsRule } from './max-root-fields.rule.js';

/**
 * Second barrier against oversized operations, after the root-field limit: caps the total number
 * of selections Apollo walks, fragments included.
 */
export const MAX_RECURSIVE_SELECTIONS = 1_000;

/**
 * GraphQL server options. Introspection and the Apollo Sandbox page are only enabled with
 * GRAPHQL_PLAYGROUND_ENABLED: docker-compose turns them on so the API can be explored at
 * http://localhost:3000/graphql, and any other deployment gets them off by default (they would
 * publish the full map of the API).
 */
export function graphqlOptions(playgroundEnabled: boolean): Omit<ApolloDriverConfig, 'driver'> {
  return {
    // Code-first: the schema is generated in memory from the decorated classes.
    autoSchemaFile: true,
    sortSchema: true,
    // Exposes the HTTP request to resolvers (e.g. to read the Idempotency-Key header).
    context: ({ req }: { req: unknown }) => ({ req }),
    introspection: playgroundEnabled,
    // Without introspection, error messages must not leak the schema either ("Did you mean…").
    hideSchemaDetailsFromClientErrors: !playgroundEnabled,
    validationRules: [maxRootFieldsRule(MAX_ROOT_FIELDS)],
    maxRecursiveSelections: MAX_RECURSIVE_SELECTIONS,
    plugins: [
      playgroundEnabled
        ? ApolloServerPluginLandingPageLocalDefault()
        : ApolloServerPluginLandingPageDisabled(),
    ],
  };
}

@Module({
  imports: [
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) =>
        graphqlOptions(config.get('GRAPHQL_PLAYGROUND_ENABLED', { infer: true })),
    }),
  ],
})
export class GraphqlApiModule {}
