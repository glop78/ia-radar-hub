/**
 * Types structurels minimaux pour les bindings Cloudflare.
 * Objectif : compiler le worker avec la lib DOM standard (sans conflit de types
 * avec @cloudflare/workers-types) tout en restant compatible runtime Workers.
 */

export interface D1Result<T = unknown> {
  results?: T[];
  success?: boolean;
  meta?: { changes?: number; duration?: number };
}

export interface D1PreparedStatement {
  bind(...params: unknown[]): D1PreparedStatement;
  all<T = unknown>(): Promise<D1Result<T>>;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<D1Result>;
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
  exec(sql: string): Promise<unknown>;
}

export interface Fetcher {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

export interface R2Object {
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string };
}

export interface R2Bucket {
  get(key: string): Promise<R2Object | null>;
  put(key: string, value: ArrayBuffer, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
}

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  AI?: { run: (model: string, input: unknown) => Promise<unknown> };
  SNAPSHOTS?: R2Bucket;
  ALLOWED_ORIGINS?: string;
  RADAR_VERSION?: string;
  RADAR_INGEST_TOKEN?: string;
  IMG_ALLOWED_HOSTS?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ADMIN_AUD?: string;
  GITHUB_REPO?: string;
  GITHUB_DISPATCH_TOKEN?: string;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}
