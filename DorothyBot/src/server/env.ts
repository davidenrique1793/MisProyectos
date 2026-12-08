function assertServerContext(): void {
  if (typeof window !== 'undefined') {
    throw new Error('Server-only module accessed in browser context.');
  }
}

function readRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export interface PublicEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export interface ServerEnv extends PublicEnv {
  supabaseServiceRoleKey: string;
  telegramBotToken: string;
  telegramWebhookSecret: string;
}

export function getPublicEnv(): PublicEnv {
  return {
    supabaseUrl: readRequiredEnv('NEXT_PUBLIC_SUPABASE_URL'),
    supabaseAnonKey: readRequiredEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  };
}

export function getServerEnv(): ServerEnv {
  assertServerContext();
  return {
    ...getPublicEnv(),
    supabaseServiceRoleKey: readRequiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
    telegramBotToken: readRequiredEnv('TELEGRAM_BOT_TOKEN'),
    telegramWebhookSecret: readRequiredEnv('TELEGRAM_WEBHOOK_SECRET'),
  };
}

export function getSupabaseServerEnv(): Pick<
  ServerEnv,
  'supabaseUrl' | 'supabaseServiceRoleKey'
> {
  assertServerContext();
  return {
    supabaseUrl: readRequiredEnv('NEXT_PUBLIC_SUPABASE_URL'),
    supabaseServiceRoleKey: readRequiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
  };
}
