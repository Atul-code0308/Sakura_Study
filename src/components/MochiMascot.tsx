import React from 'react';
import { MascotMood } from '../types';

interface MochiMascotProps {
  mood?: MascotMood;
  size?: number;
  className?: string;
}

/** Cute hand-crafted SVG Sakura Bunny/Mochi buddy */
export const MochiMascot: React.FC<MochiMascotProps> = ({ mood = 'happy', size = 64, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      className={`mascot-bounce ${className}`}
      aria-label="Mochi bunny mascot"
    >
      {/* Cute ears */}
      <ellipse cx="42" cy="34" rx="11" ry="21" transform="rotate(-12 42 34)" fill="#FFFFFF" stroke="#E4B8C6" strokeWidth="3" />
      <ellipse cx="42" cy="35" rx="5.5" ry="12.5" transform="rotate(-12 42 35)" fill="#FFC6D6" />
      <ellipse cx="78" cy="34" rx="11" ry="21" transform="rotate(12 78 34)" fill="#FFFFFF" stroke="#E4B8C6" strokeWidth="3" />
      <ellipse cx="78" cy="35" rx="5.5" ry="12.5" transform="rotate(12 78 35)" fill="#FFC6D6" />

      {/* Head */}
      <ellipse cx="60" cy="70" rx="37" ry="31" fill="#FFFFFF" stroke="#E4B8C6" strokeWidth="3" />

      {/* Tiny sakura flower accessory */}
      <g transform="translate(83, 45) rotate(14)">
        <circle cx="0" cy="-5.2" r="4.2" fill="#FF9EB5" />
        <circle cx="4.9" cy="-1.6" r="4.2" fill="#FFB8CB" />
        <circle cx="3" cy="4.2" r="4.2" fill="#FF9EB5" />
        <circle cx="-3" cy="4.2" r="4.2" fill="#FFB8CB" />
        <circle cx="-4.9" cy="-1.6" r="4.2" fill="#FF9EB5" />
        <circle cx="0" cy="0" r="2.8" fill="#FFE599" />
      </g>

      {/* Cheeks */}
      <ellipse cx="36" cy="76" rx="7" ry="4.2" fill="#FF9EB5" opacity="0.58" />
      <ellipse cx="84" cy="76" rx="7" ry="4.2" fill="#FF9EB5" opacity="0.58" />

      {/* Eyes depending on mood */}
      {mood === 'sleepy' ? (
        <>
          <path d="M41 69 Q46 73 51 69" fill="none" stroke="#4A3540" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M69 69 Q74 73 79 69" fill="none" stroke="#4A3540" strokeWidth="2.8" strokeLinecap="round" />
          <text x="90" y="32" fontSize="13" fontWeight="700" fill="#A78BFA">z</text>
          <text x="99" y="23" fontSize="10" fontWeight="700" fill="#C8B6FF">z</text>
        </>
      ) : mood === 'cheering' ? (
        <>
          <path d="M41 70 Q46 64 51 70" fill="none" stroke="#4A3540" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M69 70 Q74 64 79 70" fill="none" stroke="#4A3540" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="21" cy="48" r="3" fill="#FFD6A5" />
          <circle cx="100" cy="54" r="3.5" fill="#C8B6FF" />
        </>
      ) : (
        <>
          <circle cx="46" cy="68" r="4.6" fill="#4A3540" />
          <circle cx="47.6" cy="66.3" r="1.6" fill="#FFFFFF" />
          <circle cx="74" cy="68" r="4.6" fill="#4A3540" />
          <circle cx="75.6" cy="66.3" r="1.6" fill="#FFFFFF" />
        </>
      )}

      {/* Study glasses */}
      {mood === 'studying' && (
        <g stroke="#9F85E8" strokeWidth="2.2" fill="rgba(237,228,255,0.22)">
          <circle cx="46" cy="68" r="9.5" />
          <circle cx="74" cy="68" r="9.5" />
          <line x1="55.5" y1="68" x2="64.5" y2="68" />
        </g>
      )}

      {/* Mouth */}
      {mood === 'alert' ? (
        <ellipse cx="60" cy="77" rx="4.5" ry="5" fill="#FF8FAB" />
      ) : (
        <path d="M54 76 Q57 80 60 76 Q63 80 66 76" fill="none" stroke="#4A3540" strokeWidth="2.4" strokeLinecap="round" />
      )}

      {/* Tiny waving paws or study book */}
      {mood === 'studying' ? (
        <g>
          <rect x="40" y="92" width="40" height="15" rx="6" fill="#C8B6FF" stroke="#9F85E8" strokeWidth="2" />
          <line x1="60" y1="93" x2="60" y2="106" stroke="#FFFFFF" strokeWidth="2" />
        </g>
      ) : (
        <>
          <ellipse cx="44" cy="98" rx="7" ry="5" fill="#FFFFFF" stroke="#E4B8C6" strokeWidth="2.4" />
          <ellipse cx="76" cy="98" rx="7" ry="5" fill="#FFFFFF" stroke="#E4B8C6" strokeWidth="2.4" />
        </>
      )}
    </svg>
  );
};
