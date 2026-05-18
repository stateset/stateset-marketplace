import { NextResponse } from 'next/server';

export class MarketplaceApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'MarketplaceApiError';
    this.status = status;
  }
}

export function apiErrorResponse(error: unknown, fallback: string) {
  if (error instanceof MarketplaceApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  return NextResponse.json(
    { error: error instanceof Error ? error.message : fallback },
    { status: 500 },
  );
}
