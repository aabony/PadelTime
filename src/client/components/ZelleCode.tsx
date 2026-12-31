import { useMemo } from "react";
import { encode } from "uqr";

/** The organizer's Zelle QR code, the same link their bank's own code holds. */
export function ZelleCode({ link, className }: { link: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(link, { ecc: "L", border: 2 });
    return { size: qr.size, path: qr.data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("") };
  }, [link]);
  return (
    <svg role="img" aria-label="Zelle QR code" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className={className}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
