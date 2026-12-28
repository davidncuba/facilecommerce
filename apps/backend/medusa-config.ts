import { loadEnv, defineConfig } from '@medusajs/framework/utils'
import { validateEnv } from './src/lib/config/env'
import { buildModules } from './src/lib/config/modules'
import { assertProfileMatchesEnv, loadStoreProfile } from './src/lib/store-profile'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

const env = validateEnv(process.env)

// Falha cedo: a instância não sobe sem um perfil válido e da própria loja.
assertProfileMatchesEnv(loadStoreProfile(env.storeProfilePath), env)

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: env.databaseUrl,
    redisUrl: env.redisUrl,
    workerMode: env.workerMode,
    http: {
      storeCors: env.storeCors,
      adminCors: env.adminCors,
      authCors: env.authCors,
      jwtSecret: env.jwtSecret,
      cookieSecret: env.cookieSecret,
    },
  },
  admin: { disable: env.adminDisabled },
  modules: buildModules(env),
})
