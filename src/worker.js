import httpAppModule from './http-app.js';
import d1DatabaseModule from './lib/d1-database.js';
import fileStorageModule from './lib/file-storage.js';
import runtimeContextModule from './lib/runtime-context.js';
import bootstrapModule from './lib/bootstrap.js';
import sensitiveDataModule from './lib/sensitive-data.js';

const { createHttpApp } = httpAppModule;
const { createD1Database } = d1DatabaseModule;
const { createR2Storage } = fileStorageModule;
const { runWithRuntime } = runtimeContextModule;
const { bootstrapAdmin, bootstrapStaticQris } = bootstrapModule;
const { migrateSensitiveData } = sensitiveDataModule;
const app = createHttpApp();
let bootstrapPromise;

export default {
  fetch(request, env, executionContext) {
    const runtime = {
      database: createD1Database(env.DB),
      fileStorage: createR2Storage(env.BUCKET),
      environment: env,
      executionContext
    };
    return runWithRuntime(runtime, async () => {
      if (!bootstrapPromise) {
        const tasks = [];
        tasks.push(migrateSensitiveData());
        if (env.BOOTSTRAP_ADMIN_USERNAME || env.BOOTSTRAP_ADMIN_PASSWORD) {
          tasks.push(bootstrapAdmin(env));
        }
        if (env.STATIC_QRIS) tasks.push(bootstrapStaticQris(env));
        bootstrapPromise = Promise.all(tasks).catch(error => {
          bootstrapPromise = undefined;
          throw error;
        });
      }
      await bootstrapPromise;
      return app.fetch(request, env, executionContext);
    });
  }
};
