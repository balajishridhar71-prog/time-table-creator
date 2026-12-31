import type { CSSProperties } from 'react';
import { hexToRgb } from '../utils/scheduler';

interface ShapeIconProps {
  shapeIdx: number;
  color: string;
  size?: number;
}

export function ShapeIcon({ shapeIdx, color, size = 12 }: ShapeIconProps) {
  const s = ((Number(shapeIdx) || 0) % 8 + 8) % 8;
  const c = color || '#3730a3';

  let body = <circle cx="8" cy="8" r="6" fill={c} />;
  switch (s) {
    case 1:
      body = <polygon points="8,1.5 14.5,13.5 1.5,13.5" fill={c} />;
      break;
    case 2:
      body = <rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2" fill={c} />;
      break;
    case 3:
      body = <polygon points="8,1 15,8 8,15 1,8" fill={c} />;
      break;
    case 4:
      body = (
        <polygon
          points="8,1 10.1,5.6 15,6.2 11.4,9.6 12.3,14.5 8,12 3.7,14.5 4.6,9.6 1,6.2 5.9,5.6"
          fill={c}
        />
      );
      break;
    case 5:
      body = <polygon points="8,1.2 14,4.6 14,11.4 8,14.8 2,11.4 2,4.6" fill={c} />;
      break;
    case 6:
      body = <path d="M6.2,1.5 H9.8 V6.2 H14.5 V9.8 H9.8 V14.5 H6.2 V9.8 H1.5 V6.2 H6.2 Z" fill={c} />;
      break;
    case 7:
      body = (
        <>
          <circle cx="8" cy="8" r="5.5" fill="none" stroke={c} strokeWidth="2.6" />
          <circle cx="8" cy="8" r="1.8" fill={c} />
        </>
      );
      break;
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      className="inline-block shrink-0 align-middle"
      aria-hidden="true"
    >
      {body}
    </svg>
  );
}

/**
 * Generates clean, accessible surface pattern + contrast-safe ink CSS for timetable tiles.
 */
export function getPatternTileStyle(hex: string, shapeIdx: number): CSSProperties {
  const { r, g, b } = hexToRgb(hex);
  const s = ((Number(shapeIdx) || 0) % 8 + 8) % 8;
  const ink = `rgb(${Math.round(r * 0.42)}, ${Math.round(g * 0.42)}, ${Math.round(b * 0.42)})`;
  const tint = `rgba(${r},${g},${b},0.10)`;
  const pat = `rgba(${r},${g},${b},0.16)`;
  const brd = `rgba(${r},${g},${b},0.42)`;

  switch (s) {
    case 0:
      return {
        backgroundColor: tint,
        border: `1px solid ${brd}`,
        boxShadow: `inset 3px 0 0 ${hex}`,
        color: ink,
      };
    case 1:
      return {
        backgroundImage: `repeating-linear-gradient(135deg,${tint},${tint} 6px,${pat} 6px,${pat} 11px)`,
        border: `1px solid ${brd}`,
        boxShadow: `inset 3px 0 0 ${hex}`,
        color: ink,
      };
    case 2:
      return {
        backgroundColor: tint,
        backgroundImage: `radial-gradient(rgba(${r},${g},${b},0.26) 1.15px,transparent 1.15px)`,
        backgroundSize: '7px 7px',
        border: `1px solid ${brd}`,
        boxShadow: `inset 3px 0 0 ${hex}`,
        color: ink,
      };
    case 3:
      return {
        backgroundImage: `linear-gradient(225deg,rgba(${r},${g},${b},0.22) 0 10px,${tint} 10px)`,
        border: `1.5px dashed ${hex}`,
        boxShadow: `inset 3px 0 0 ${hex}`,
        color: ink,
      };
    case 4:
      return {
        backgroundImage: `repeating-linear-gradient(90deg,${tint},${tint} 5px,rgba(${r},${g},${b},0.04) 5px,rgba(${r},${g},${b},0.04) 9px)`,
        border: `1px solid ${brd}`,
        boxShadow: `inset 0 2.5px 0 ${hex}, inset 3px 0 0 ${hex}`,
        color: ink,
      };
    case 5:
      return {
        backgroundImage: `linear-gradient(135deg,rgba(${r},${g},${b},0.17),rgba(${r},${g},${b},0.04))`,
        border: `1px solid ${brd}`,
        boxShadow: `inset 4px 0 0 ${hex}`,
        color: ink,
      };
    case 6:
      return {
        backgroundImage: `repeating-linear-gradient(0deg,${tint},${tint} 5px,rgba(${r},${g},${b},0.04) 5px,rgba(${r},${g},${b},0.04) 8px)`,
        borderTop: `1.5px dotted ${hex}`,
        borderBottom: `1.5px dotted ${hex}`,
        borderRight: `1px solid ${brd}`,
        borderLeft: `1px solid ${brd}`,
        boxShadow: `inset 3px 0 0 ${hex}`,
        color: ink,
      };
    case 7:
      return {
        backgroundColor: tint,
        border: `1.5px solid ${hex}`,
        boxShadow: 'inset 0 0 0 2px #fff',
        color: ink,
      };
    default:
      return {
        backgroundColor: tint,
        border: `1px solid ${brd}`,
        color: ink,
      };
  }
}
