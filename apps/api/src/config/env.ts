export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgresql://insurecore_app:change_me_local_pg_password_2026@localhost:5442/insurecore',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6389',
  analyticsServiceUrl: process.env.ANALYTICS_SERVICE_URL ?? 'http://localhost:8012',
  internalServiceToken:
    process.env.INTERNAL_SERVICE_TOKEN ?? 'replace_with_internal_service_shared_secret_0003',
  defaultRuleVersion: process.env.DEFAULT_RATING_RULE_VERSION ?? 'v2.1.0',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET ??
    'replace_with_64_char_random_hex_access_secret_in_production_0001',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ??
    'replace_with_64_char_random_hex_refresh_secret_in_production_0002',
  jwtAccessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
  jwtRefreshTtlDays: Number(process.env.JWT_REFRESH_TTL_DAYS ?? 7),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3012',
  s3Endpoint: process.env.S3_ENDPOINT ?? 'http://localhost:9012',
  s3PublicEndpoint: process.env.S3_PUBLIC_ENDPOINT ?? 'http://localhost:9012',
  s3Region: process.env.S3_REGION ?? 'us-east-1',
  s3Bucket: process.env.S3_BUCKET ?? 'insurecore-evidence',
  s3AccessKey: process.env.S3_ACCESS_KEY ?? 'insurecore_silo_key',
  s3SecretKey: process.env.S3_SECRET_KEY ?? 'insurecore_silo_secret_change_me',
  s3ForcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
  signedUrlTtlSeconds: Number(process.env.SIGNED_URL_TTL_SECONDS ?? 60),
  paymentWebhookSecret:
    process.env.PAYMENT_WEBHOOK_SECRET ?? 'whsec_insurecore_sandbox_signing_secret_2026',
  webhookMaxAgeSeconds: Number(process.env.WEBHOOK_MAX_AGE_SECONDS ?? 300),
  smtpHost: process.env.SMTP_HOST ?? 'localhost',
  smtpPort: Number(process.env.SMTP_PORT ?? 1035),
  smtpFrom: process.env.SMTP_FROM ?? 'notifications@insurecore.local',
};
