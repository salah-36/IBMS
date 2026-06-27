declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      startedAt?: number;
      user?: {
        id: string;
        organizationId: string;
        email: string;
        roles: string[];
        permissions: string[];
        sessionId: string;
      };
    }
  }
}

export {};
