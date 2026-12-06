import { ImageResponse } from 'next/og';

export async function GET(_request, { params }) {
  const { size } = await params;
  if (!['192', '512'].includes(size)) return new Response(null, { status: 404 });
  const dimension = Number(size);
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: '#c8f2de', background: '#173f34', fontSize: dimension * .58, fontWeight: 800 }}>O</div>,
    { width: dimension, height: dimension, headers: { 'Cache-Control': 'public, max-age=86400' } }
  );
}
