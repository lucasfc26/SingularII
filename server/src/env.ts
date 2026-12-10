export const env = {
  port: Number(process.env.PORT ?? 3333),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  nodeEnv: process.env.NODE_ENV ?? 'development',
};

if (env.nodeEnv === 'production' && env.jwtSecret === 'dev-secret-change-me') {
  console.warn('[singularii] JWT_SECRET não definido — defina uma chave forte em produção.');
}
