import mongoose, { Connection } from 'mongoose';

export const MAX_TENANT_CONNECTIONS = 200;

const tenants = new Map<string, Connection>();
const indexed = new Set<string>();

const releaseOldest = () => {
  const oldest = tenants.keys().next().value as string;

  tenants.delete(oldest);

  const { relatedDbs } = mongoose.connection as unknown as {
    relatedDbs: Record<string, Connection>;
  };

  for (const name of Object.keys(relatedDbs)) {
    if (
      name === oldest ||
      (name.startsWith(`${oldest}_`) && !tenants.has(name))
    ) {
      delete relatedDbs[name];
    }
  }
};

export const getTenantConnection = (dbName: string): Connection => {
  const cached = tenants.get(dbName);

  if (cached) {
    tenants.delete(dbName);
    tenants.set(dbName, cached);

    return cached;
  }

  const connection = mongoose.connection.useDb(dbName, {
    // so that conn.model method can use cached connection
    useCache: true,
    noListener: true,
  });

  if (indexed.has(dbName)) {
    Object.assign(connection.config, { autoIndex: false, autoCreate: false });
  }

  indexed.add(dbName);
  tenants.set(dbName, connection);

  if (tenants.size > MAX_TENANT_CONNECTIONS) {
    releaseOldest();
  }

  return connection;
};
