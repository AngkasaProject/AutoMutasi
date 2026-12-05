const { AsyncLocalStorage } = require('node:async_hooks');

const requestContext = new AsyncLocalStorage();
let defaultRuntime = {};

function setDefaultRuntime(runtime) {
  defaultRuntime = { ...defaultRuntime, ...runtime };
}

function getRuntime() {
  return requestContext.getStore() || defaultRuntime;
}

function getConfig(name) {
  return getRuntime().environment?.[name] ?? process.env[name];
}

function runWithRuntime(runtime, callback) {
  return requestContext.run(runtime, callback);
}

const db = new Proxy({}, {
  get(_target, property) {
    const database = getRuntime().database;
    if (!database) throw new Error('Database runtime belum dikonfigurasi');
    const value = database[property];
    return typeof value === 'function' ? value.bind(database) : value;
  }
});

module.exports = { db, getConfig, getRuntime, runWithRuntime, setDefaultRuntime };
