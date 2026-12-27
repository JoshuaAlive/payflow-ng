import { ConsoleLogger, Injectable } from '@nestjs/common';

/**
 * Structured application logger that formats logs as JSON in production
 * and readable text in development.
 */
@Injectable()
export class AppLogger extends ConsoleLogger {
  private readonly isProduction = process.env.NODE_ENV === 'production';

  override log(message: unknown, context?: string): void {
    if (this.isProduction) {
      this.writeJson('info', message, context);
      return;
    }
    if (context !== undefined) {
      super.log(message, context);
    } else {
      super.log(message);
    }
  }

  override error(message: unknown, stack?: string, context?: string): void {
    if (this.isProduction) {
      this.writeJson('error', message, context, stack);
      return;
    }
    if (context !== undefined) {
      super.error(message, stack, context);
    } else if (stack !== undefined) {
      super.error(message, stack);
    } else {
      super.error(message);
    }
  }

  override warn(message: unknown, context?: string): void {
    if (this.isProduction) {
      this.writeJson('warn', message, context);
      return;
    }
    if (context !== undefined) {
      super.warn(message, context);
    } else {
      super.warn(message);
    }
  }

  private writeJson(
    level: 'info' | 'warn' | 'error',
    message: unknown,
    context?: string,
    stack?: string,
  ): void {
    const entry: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      context: context ?? 'Application',
      message,
    };
    if (stack) {
      entry.stack = stack;
    }
    process.stdout.write(`${JSON.stringify(entry)}\n`);
  }
}
