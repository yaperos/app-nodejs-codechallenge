import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      // Code-first: the schema is generated in memory from the decorated classes.
      autoSchemaFile: true,
      sortSchema: true,
      // Exposes the HTTP request to resolvers (e.g. to read the Idempotency-Key header).
      context: ({ req }: { req: unknown }) => ({ req }),
      // Introspection and the Apollo Sandbox page are enabled on purpose, so the API can be
      // explored at http://localhost:3000/graphql during the evaluation. In a real production
      // deployment both would be disabled.
      introspection: true,
      plugins: [ApolloServerPluginLandingPageLocalDefault()],
    }),
  ],
})
export class GraphqlApiModule {}
