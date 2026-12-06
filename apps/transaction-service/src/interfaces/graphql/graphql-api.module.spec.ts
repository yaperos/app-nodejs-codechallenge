import { graphqlOptions } from './graphql-api.module.js';

describe('graphqlOptions', () => {
  it('enables introspection and the Sandbox page when the playground is enabled', () => {
    const options = graphqlOptions(true);

    expect(options.introspection).toBe(true);
    expect(options.plugins).toHaveLength(1);
  });

  it('disables introspection and the landing page by default', () => {
    const enabled = graphqlOptions(true);
    const disabled = graphqlOptions(false);

    expect(disabled.introspection).toBe(false);
    expect(disabled.plugins).toHaveLength(1);
    expect(disabled.plugins).not.toEqual(enabled.plugins);
  });

  it('always generates the schema in memory and exposes the request to resolvers', () => {
    const options = graphqlOptions(false);

    expect(options.autoSchemaFile).toBe(true);
    expect(typeof options.context).toBe('function');
  });
});
