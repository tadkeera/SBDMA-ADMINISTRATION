import { ShipmentDetailClient } from './ShipmentDetailClient';

export default async function ShipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ShipmentDetailClient id={id} />;
}
