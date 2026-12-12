declare namespace Cloudflare {
  interface Env {
    ASSISTANT_DEBUG?: string;
    FINNOTECH_ENV?: 'production'|'sandbox';
    FINNOTECH_CLIENT_ID?: string;
    FINNOTECH_CLIENT_SECRET?: string;
    FINNOTECH_NID?: string;
    FINNOTECH_UNIT?: 'IRR'|'TOMAN';
    TASK_SCHEDULER_TOKEN?: string;
    DB?: D1Database;
    LLM_CONFIG_ENCRYPTION_KEY?: string;
    ATTENDANCE_TPM_ISSUER_CERT?: string;
    TRACE_OWNER_EMAIL?: string;
    PASSWORD_VAULT_KEY?: string;
    INITIAL_ADMIN_PASSWORD?: string;
    BUCKET?: R2Bucket;
  }
}
