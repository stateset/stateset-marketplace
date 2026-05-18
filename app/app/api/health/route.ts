import { NextResponse } from 'next/server';

const SEQUENCER_URL = process.env.NEXT_PUBLIC_SEQUENCER_URL || 'http://localhost:8080';

export async function GET() {
  let sequencer = false;

  try {
    const res = await fetch(`${SEQUENCER_URL}/health`, {
      signal: AbortSignal.timeout(2000),
    });
    sequencer = res.ok;
  } catch {
    sequencer = false;
  }

  return NextResponse.json({
    status: 'ok',
    sequencer,
    sequencerUrl: SEQUENCER_URL,
    chainId: 84532001,
  });
}
