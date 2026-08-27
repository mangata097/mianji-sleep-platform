export type Scalar = string | number | boolean;
export type Section = Record<string, Scalar | string[]>;

export interface LogPayload {
  sleep: Section;
  morning: Section;
  daytime: Section;
  bedtime: Section;
  journal: Section;
}

export interface UserIdentity { channel: 'email' | 'phone'; target: string }
export interface User { id: string; displayName: string; identities: UserIdentity[] }
export interface Member { id: string; displayName: string; channel?: string; target?: string; relation: 'self' | 'member' }
export interface Tag { id: string; label: string }
export interface JoinedSpace { id: string; name: string; ownerName: string }
export interface Invitation { id: string; channel: string; target: string; status: string; expires_at: string }
export interface LogRecord { id: string; logDate: string; status: 'draft' | 'completed'; completionPercent: number; payload: LogPayload; createdAt: string; updatedAt: string }

export interface Bootstrap {
  user: User;
  members: Member[];
  tags: Tag[];
  joinedSpaces: JoinedSpace[];
  invitations: Invitation[];
}
