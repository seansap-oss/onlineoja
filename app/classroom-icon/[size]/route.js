import { ImageResponse } from 'next/og';
import { BrandMark } from '../../brand';

export async function GET(_request, { params }) {
  const { size } = await params;
  if (!['192', '512'].includes(size)) return new Response(null, { status: 404 });
  const dimension = Number(size);
  return new ImageResponse(
    <BrandMark size={dimension} />,
    { width: dimension, height: dimension, headers: { 'Cache-Control': 'public, max-age=86400' } }
  );
}
