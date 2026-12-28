import { plainToInstance } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min, validateSync } from 'class-validator';

export enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

class EnvironmentVariables {
  @IsEnum(Environment)
  @IsOptional()
  NODE_ENV: Environment = Environment.Development;

  @IsInt()
  @Min(1)
  @Max(65535)
  @IsOptional()
  PORT: number = 4000;

  @IsString()
  DATABASE_URL!: string;

  @IsString()
  @IsOptional()
  CORS_ORIGIN: string = 'http://localhost:3000';

  @IsString()
  @IsOptional()
  FRONTEND_URL: string = 'http://localhost:3000';

  @IsString()
  @IsOptional()
  LOG_LEVEL: string = 'log';

  @IsString()
  JWT_ACCESS_SECRET!: string;

  @IsString()
  JWT_REFRESH_SECRET!: string;

  @IsString()
  BANK_ENCRYPTION_KEY!: string;

  @IsString()
  @IsOptional()
  PAYMENT_WEBHOOK_SECRET: string = 'dev-sandbox-webhook-secret-change-in-prod';

  @IsString()
  @IsOptional()
  BREVO_API_KEY?: string;

  @IsString()
  @IsOptional()
  EMAIL_FROM_NAME: string = 'PayFlow';

  @IsString()
  @IsOptional()
  EMAIL_FROM_ADDRESS: string = 'noreply@payflow.app';

  @IsInt()
  @Min(60)
  @IsOptional()
  JWT_ACCESS_TTL_SECONDS: number = 900; // 15 minutes

  @IsInt()
  @Min(300)
  @IsOptional()
  JWT_REFRESH_TTL_SECONDS: number = 604800; // 7 days

  @IsInt()
  @Min(5)
  @IsOptional()
  EMAIL_VERIFICATION_TTL_MINUTES: number = 1440; // 24 hours

  @IsInt()
  @Min(5)
  @IsOptional()
  PASSWORD_RESET_TTL_MINUTES: number = 60; // 1 hour

  @IsInt()
  @Min(60)
  @IsOptional()
  INVITATION_TTL_MINUTES: number = 10080; // 7 days
}

export function validateEnv(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(`Environment validation failed:\n${errors.toString()}`);
  }

  return validatedConfig;
}
