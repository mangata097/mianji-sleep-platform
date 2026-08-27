import type { Request } from 'express';

export type Channel = 'email' | 'phone';

export interface SessionUser {
  id: string;
  displayName: string;
  identities: Array<{ channel: Channel; target: string }>;
}

export interface AuthenticatedRequest extends Request {
  user?: SessionUser;
}

export interface LogPayload {
  sleep?: Record<string, unknown>;
  morning?: Record<string, unknown>;
  daytime?: Record<string, unknown>;
  bedtime?: Record<string, unknown>;
  journal?: Record<string, unknown>;
}
